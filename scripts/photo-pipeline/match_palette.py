#!/usr/bin/env python3
"""
Stage 2 of BlockSlice Photo-to-Blueprint Pipeline:
Matches sampled pixel regions from a reference Minecraft photo against the official
BlockSlice canonical vanilla catalog using perceptual CIE-Lab color distance (DeltaE),
with optional shader white-balance anchor calibration.
"""

import argparse
import json
import os
import numpy as np
from PIL import Image


def hex_to_rgb(hx: str) -> np.ndarray:
    hx = hx.lstrip('#')
    return np.array([int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)], dtype=np.float64)


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    arr = np.clip(rgb.astype(np.float64), 0.0, 255.0) / 255.0
    lin = np.where(arr > 0.04045, ((arr + 0.055) / 1.055) ** 2.4, arr / 12.92)
    x = lin[..., 0] * 0.4124564 + lin[..., 1] * 0.3575761 + lin[..., 2] * 0.1804375
    y = lin[..., 0] * 0.2126729 + lin[..., 1] * 0.7151522 + lin[..., 2] * 0.0721750
    z = lin[..., 0] * 0.0193339 + lin[..., 1] * 0.1191920 + lin[..., 2] * 0.9503041
    xyz = np.stack([x / 0.95047, y / 1.00000, z / 1.08883], axis=-1)
    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    f = np.where(xyz > eps, np.cbrt(np.maximum(xyz, 0.0)), (kappa * xyz + 16.0) / 116.0)
    L = 116.0 * f[..., 1] - 16.0
    a = 500.0 * (f[..., 0] - f[..., 1])
    b = 200.0 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], axis=-1)


def load_catalog_signatures(catalog_path: str):
    data = json.load(open(catalog_path, encoding='utf-8'))
    entries = []
    for b in data['blocks']:
        if b['shape'] not in ('cube', 'pillar'):
            continue
        if b['texture'].get('transparent'):
            continue
        c_main = hex_to_rgb(b['texture']['color'])
        c_acc = hex_to_rgb(b['texture']['accent'])
        # Weighted perceptual face mean (75% primary, 25% accent detail)
        mean_rgb = c_main * 0.78 + c_acc * 0.22
        lab = rgb_to_lab(mean_rgb)
        entries.append({
            'id': b['id'],
            'namePt': b['namePt'],
            'category': b['category'],
            'rgb': mean_rgb,
            'lab': lab,
        })
    return entries


def parse_box(box_str: str):
    parts = [int(v) for v in box_str.split(',')]
    if len(parts) != 4:
        raise ValueError(f'Box must be x0,y0,x1,y1, got: {box_str}')
    return parts


def main():
    default_cat = os.path.abspath(
        os.path.join(os.path.dirname(__file__), '..', '..', 'shared', 'block-catalog.json')
    )
    parser = argparse.ArgumentParser(description='CIE-Lab Minecraft block palette matcher.')
    parser.add_argument('--image', required=True, help='Reference photo path')
    parser.add_argument('--catalog', default=default_cat, help='Path to block-catalog.json')
    parser.add_argument(
        '--anchor',
        default=None,
        help='Optional shader white-balance anchor: x0,y0,x1,y1=minecraft:block_id',
    )
    parser.add_argument(
        '--zone',
        action='append',
        required=True,
        help='Zone spec: name:x0,y0,x1,y1[:cat1,cat2] (repeatable)',
    )
    parser.add_argument('--top', type=int, default=5, help='Top N candidate blocks per zone')
    args = parser.parse_args()

    img = np.array(Image.open(args.image).convert('RGB'), dtype=np.float64)
    catalog = load_catalog_signatures(args.catalog)
    cat_by_id = {c['id']: c for c in catalog}

    # Optional shader white-balance correction (RGB gain vector clamped conservatively)
    gain = np.array([1.0, 1.0, 1.0], dtype=np.float64)
    if args.anchor:
        box_part, block_id = args.anchor.split('=')
        x0, y0, x1, y1 = parse_box(box_part)
        if block_id not in cat_by_id:
            raise SystemExit(f'Anchor block not in catalog: {block_id}')
        sample_rgb = np.median(img[y0:y1, x0:x1].reshape(-1, 3), axis=0)
        target_rgb = cat_by_id[block_id]['rgb']
        gain = np.clip(target_rgb / np.maximum(sample_rgb, 1.0), 0.72, 1.38)

    report = {'shaderGainRgb': [round(float(g), 3) for g in gain], 'zones': {}}

    for spec in args.zone:
        parts = spec.split(':')
        name = parts[0]
        x0, y0, x1, y1 = parse_box(parts[1])
        cats = set(parts[2].split(',')) if len(parts) >= 3 and parts[2] else None

        patch = np.clip(img[y0:y1, x0:x1].reshape(-1, 3) * gain, 0.0, 255.0)
        patch_lab = rgb_to_lab(patch)

        # Evaluate 3 brightness bands (shadow p20, median p50, sunlit p80) so gradients are captured cleanly!
        lum = patch_lab[:, 0]
        order = np.argsort(lum)
        n = len(order)
        bands = {
            'shadow_p20': np.median(patch_lab[order[:max(1, n // 3)]], axis=0),
            'median_p50': np.median(patch_lab, axis=0),
            'lit_p80': np.median(patch_lab[order[max(0, (2 * n) // 3):]], axis=0),
        }

        candidates = [c for c in catalog if cats is None or c['category'] in cats]
        zone_out = {}
        for band_name, target_lab in bands.items():
            ranked = sorted(
                candidates,
                key=lambda c: float(np.linalg.norm(c['lab'] - target_lab)),
            )[:args.top]
            zone_out[band_name] = [
                {
                    'id': c['id'],
                    'namePt': c['namePt'],
                    'deltaE': round(float(np.linalg.norm(c['lab'] - target_lab)), 2),
                }
                for c in ranked
            ]
        report['zones'][name] = zone_out

    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
