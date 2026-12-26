#!/usr/bin/env python3
"""
Fast Parametric Build Optimizer for BlockSlice (1-Photo OR Multi-Photo).

Given a parameterized Node generator script that accepts `--params '<json>' --out <bp.json>`,
an initial parameter config JSON (`{ "params": {...}, "bounds": {...} }`), and one or more
reference views (`--view ref_crop.png:ref_mask.png:yaw:pitch:fov`), this optimizer:
  1. Auto-calibrates each view's perspective camera (yaw, pitch, fov) if `--fit-camera` is set.
  2. Runs fast multi-pass coordinate descent over architectural parameters (roof heights,
     wing widths, eave drops, plaster band heights, chimney X/height, dormer positions),
     maximizing Silhouette + Semantic Zone IoU across ALL supplied views simultaneously!
  3. Writes the winning `best_params.json`, winning blueprint JSON, and 5-panel zone diff PNG.
"""

import argparse
import json
import os
import subprocess
import tempfile
import time
import numpy as np
from PIL import Image

from zone_eval import (
    classify_photo_zones,
    evaluate_view,
    extract_surface_voxels,
    refine_vignette_mask,
    save_zone_diagnostic,
)


def parse_view_spec(spec: str):
    parts = spec.split(':')
    if len(parts) < 2:
        raise ValueError(f'Invalid --view spec (expected crop:mask[:yaw:pitch:fov]): {spec}')
    crop = parts[0]
    mask = parts[1]
    yaw = float(parts[2]) if len(parts) > 2 else -23.0
    pitch = float(parts[3]) if len(parts) > 3 else 9.0
    fov = float(parts[4]) if len(parts) > 4 else 34.0
    return {'crop': crop, 'mask': mask, 'yaw': yaw, 'pitch': pitch, 'fov': fov}


def preload_ref(view: dict, eval_h: int):
    ref_im = Image.open(view['crop']).convert('RGB')
    ref_m_im = Image.open(view['mask']).convert('L')
    ref_w = int(round(ref_im.width * eval_h / max(1, ref_im.height)))
    ref_rgb = np.array(ref_im.resize((ref_w, eval_h), Image.Resampling.BILINEAR))
    raw_mask = np.array(ref_m_im.resize((ref_w, eval_h), Image.Resampling.NEAREST)) > 127
    ref_mask = refine_vignette_mask(ref_rgb, raw_mask)
    rys, rxs = np.where(ref_mask)
    if len(rxs) > 20:
        rx0, rx1, ry0, ry1 = int(rxs.min()), int(rxs.max()) + 1, int(rys.min()), int(rys.max()) + 1
        ref_rgb_c0 = Image.fromarray(ref_rgb[ry0:ry1, rx0:rx1], 'RGB')
        ref_m_c0 = Image.fromarray((ref_mask[ry0:ry1, rx0:rx1].astype(np.uint8) * 255), 'L')
        ref_aspect = (ry1 - ry0) / max(1.0, rx1 - rx0)
        ref_w = int(round(ref_rgb_c0.width * eval_h / max(1, ref_rgb_c0.height)))
        ref_rgb = np.array(ref_rgb_c0.resize((ref_w, eval_h), Image.Resampling.BILINEAR))
        ref_mask = np.array(ref_m_c0.resize((ref_w, eval_h), Image.Resampling.NEAREST)) > 127
    else:
        ref_aspect = ref_im.height / max(1.0, ref_im.width)
    ref_zones = classify_photo_zones(ref_rgb, ref_mask)
    return (ref_rgb, ref_mask, ref_zones, ref_aspect)


def generate_bp(generator: str, params: dict, tmp_bp_path: str):
    subprocess.run(
        ['node', generator, '--params', json.dumps(params), '--out', tmp_bp_path],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    return json.load(open(tmp_bp_path, encoding='utf-8'))


def score_blueprint(bp: dict, cat: dict, views: list, pre_refs: list, eval_h: int):
    surface = extract_surface_voxels(bp, cat)
    results = []
    for v, pref in zip(views, pre_refs):
        r = evaluate_view(
            bp, cat, v['crop'], v['mask'],
            yaw_deg=v['yaw'], pitch_deg=v['pitch'], fov_deg=v['fov'],
            eval_h=eval_h, precomputed_ref=pref, precomputed_surface=surface,
        )
        results.append(r)
    avg_score = float(np.mean([r['compositeScore'] for r in results]))
    return avg_score, results


def fit_cameras(bp: dict, cat: dict, views: list, pre_refs: list, eval_h: int):
    surface = extract_surface_voxels(bp, cat)
    for idx, (v, pref) in enumerate(zip(views, pre_refs)):
        best = evaluate_view(
            bp, cat, v['crop'], v['mask'],
            v['yaw'], v['pitch'], v['fov'],
            eval_h=eval_h, precomputed_ref=pref, precomputed_surface=surface,
        )
        for step_y, step_p, step_f in ((4.0, 3.0, 4.0), (1.5, 1.5, 2.0)):
            improved = True
            while improved:
                improved = False
                for dy, dp, df in (
                    (step_y, 0, 0), (-step_y, 0, 0),
                    (0, step_p, 0), (0, -step_p, 0),
                    (0, 0, step_f), (0, 0, -step_f),
                ):
                    ny = v['yaw'] + dy
                    np_ = max(-10.0, min(40.0, v['pitch'] + dp))
                    nf = max(20.0, min(52.0, v['fov'] + df))
                    cand = evaluate_view(
                        bp, cat, v['crop'], v['mask'],
                        ny, np_, nf,
                        eval_h=eval_h, precomputed_ref=pref, precomputed_surface=surface,
                    )
                    if cand['compositeScore'] > best['compositeScore'] + 0.05:
                        best = cand
                        v['yaw'], v['pitch'], v['fov'] = ny, np_, nf
                        improved = True


def main():
    default_cat = os.path.abspath(
        os.path.join(os.path.dirname(__file__), '..', '..', 'shared', 'block-catalog.json')
    )
    parser = argparse.ArgumentParser(description='Fast parametric optimizer for BlockSlice blueprints.')
    parser.add_argument('--generator', required=True, help='Parameterized Node build script')
    parser.add_argument('--config', required=True, help='JSON with initial params and bounds/steps')
    parser.add_argument('--view', action='append', required=True, help='crop:mask[:yaw:pitch:fov] (repeatable)')
    parser.add_argument('--out-blueprint', required=True, help='Winning blueprint JSON output path')
    parser.add_argument('--out-params', required=True, help='Winning params JSON output path')
    parser.add_argument('--out-diagnostic', default=None, help='Optional 5-panel semantic zone diagnostic PNG')
    parser.add_argument('--catalog', default=default_cat)
    parser.add_argument('--fit-camera', action='store_true', help='Auto-fit perspective yaw/pitch/fov')
    parser.add_argument('--rounds', type=int, default=2, help='Coordinate-descent rounds')
    parser.add_argument('--eval-height', type=int, default=220, help='Evaluation image height')
    args = parser.parse_args()

    t0 = time.time()
    cat = {b['id']: b for b in json.load(open(args.catalog, encoding='utf-8'))['blocks']}
    cfg = json.load(open(args.config, encoding='utf-8'))
    params = dict(cfg['params'])
    specs = cfg.get('search', {})
    views = [parse_view_spec(s) for s in args.view]
    pre_refs = [preload_ref(v, args.eval_height) for v in views]

    with tempfile.NamedTemporaryFile(suffix='.json', delete=False) as tf:
        tmp_bp = tf.name

    try:
        bp = generate_bp(args.generator, params, tmp_bp)
        if args.fit_camera:
            fit_cameras(bp, cat, views, pre_refs, args.eval_height)

        init_score, init_res = score_blueprint(bp, cat, views, pre_refs, args.eval_height)
        best_score, best_res, best_params = init_score, init_res, dict(params)
        evals = 1

        for rnd in range(args.rounds):
            improved_any = False
            for key, spec in specs.items():
                lo, hi, step = spec['min'], spec['max'], spec.get('step', 1)
                cur = best_params[key]
                for delta in (-step, step, -step * 2, step * 2) if rnd == 0 else (-step, step):
                    cand_val = cur + delta
                    if isinstance(cur, int) and isinstance(step, int):
                        cand_val = int(round(cand_val))
                    if cand_val < lo or cand_val > hi or cand_val == best_params[key]:
                        continue
                    cand_params = dict(best_params)
                    cand_params[key] = cand_val
                    cand_bp = generate_bp(args.generator, cand_params, tmp_bp)
                    cand_score, cand_res = score_blueprint(cand_bp, cat, views, pre_refs, args.eval_height)
                    evals += 1
                    if cand_score > best_score + 0.05:
                        best_score = cand_score
                        best_res = cand_res
                        best_params = cand_params
                        improved_any = True
            if not improved_any:
                break

        # Final pass: re-fit camera cleanly if enabled and write final winning blueprint
        final_bp = generate_bp(args.generator, best_params, args.out_blueprint)
        if args.fit_camera:
            fit_cameras(final_bp, cat, views, pre_refs, args.eval_height)
        best_score, best_res = score_blueprint(final_bp, cat, views, pre_refs, args.eval_height)

        # Inject calibrated camera yaw/pitch into winning blueprint's scene preset if present
        if isinstance(final_bp.get('scene'), dict) and views:
            final_bp['scene']['cameraYawDeg'] = round(views[0]['yaw'], 1)
            final_bp['scene']['cameraPitchDeg'] = round(views[0]['pitch'], 1)
            with open(args.out_blueprint, 'w', encoding='utf-8') as f:
                json.dump(final_bp, f)

        if args.out_diagnostic and best_res:
            save_zone_diagnostic(best_res[0], args.out_diagnostic)

        summary = {
            'elapsedSec': round(time.time() - t0, 2),
            'evaluations': evals,
            'initialCompositeScore': round(init_score, 2),
            'bestCompositeScore': round(best_score, 2),
            'gain': round(best_score - init_score, 2),
            'bestParams': best_params,
            'views': [{k: v for k, v in r.items() if k != '_vis'} for r in best_res],
        }
        os.makedirs(os.path.dirname(os.path.abspath(args.out_params)), exist_ok=True)
        with open(args.out_params, 'w', encoding='utf-8') as f:
            json.dump(summary, f, indent=2)
        print(json.dumps(summary, indent=2))
    finally:
        if os.path.exists(tmp_bp):
            os.remove(tmp_bp)


if __name__ == '__main__':
    main()
