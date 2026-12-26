#!/usr/bin/env python3
"""
Semantic-Zone Perspective Evaluator for BlockSlice Photo-to-Blueprint Pipeline.

Upgrades beyond orthographic Silhouette-only IoU:
  1. True pinhole PERSPECTIVE projection matching real camera FOV, yaw & pitch.
  2. Automatic 4-class Semantic Zone classification (Dark Roof/Trim, Light Wall/Plaster,
     Mid Stone/Masonry/Wood, Vivid Accent/Glow/Roof-Color) in CIE-Lab space for BOTH
     the reference photo and the 3D blueprint — catching internal facade mismatches
     (e.g. white walls too tall, eaves too high, windows misplaced) that outer-contour
     Silhouette IoU misses.
  3. Native 1-photo OR multi-photo (--view repeatable) scoring in ~30-60ms per eval
     for fast numerical optimization.
"""

import argparse
import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw

# Zone IDs: 0=bg, 1=dark_roof, 2=light_wall, 3=mid_stone, 4=vivid_accent
ZONE_NAMES = {
    1: 'dark_roof',
    2: 'light_wall',
    3: 'mid_stone',
    4: 'vivid_accent',
}
ZONE_COLORS = np.array([
    [28, 32, 42],    # 0: background
    [52, 56, 76],    # 1: dark_roof (slate indigo)
    [232, 236, 242], # 2: light_wall (bright white)
    [138, 146, 138], # 3: mid_stone (stone grey)
    [216, 70, 239],  # 4: vivid_accent (magenta/glow/accent)
], dtype=np.uint8)


def hex_rgb(hx: str):
    hx = hx.lstrip('#')
    return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16))


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    arr = np.clip(rgb.astype(np.float32), 0.0, 255.0) / 255.0
    lin = np.where(arr > 0.04045, ((arr + 0.055) / 1.055) ** 2.4, arr / 12.92)
    x = lin[..., 0] * 0.4124564 + lin[..., 1] * 0.3575761 + lin[..., 2] * 0.1804375
    y = lin[..., 0] * 0.2126729 + lin[..., 1] * 0.7151522 + lin[..., 2] * 0.0721750
    z = lin[..., 0] * 0.0193339 + lin[..., 1] * 0.1191920 + lin[..., 2] * 0.9503041
    xyz = np.stack([x / 0.95047, y / 1.00000, z / 1.08883], axis=-1)
    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    f = np.where(xyz > eps, np.cbrt(np.maximum(xyz, 0.0)), (kappa * xyz + 16.0) / 116.0)
    return np.stack([116.0 * f[..., 1] - 16.0, 500.0 * (f[..., 0] - f[..., 1]), 200.0 * (f[..., 1] - f[..., 2])], axis=-1)


def refine_vignette_mask(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """
    Strip smooth studio radial-vignette / spotlight halos from reference masks while preserving
    every crisp Minecraft voxel & glowing smoke pixel (100% automatic across any studio backdrop).
    """
    from collections import deque

    h, w = mask.shape
    lab = rgb_to_lab(rgb)
    # Border median Lab represents the true studio backdrop hue (e.g. lavender-grey / slate)
    border = np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]], axis=0)
    bg_lab = np.median(border, axis=0)

    # Local spatial gradient magnitude (Minecraft voxels have crisp edges; studio vignettes are smooth!)
    gx = np.abs(np.diff(lab[..., 0], axis=1, prepend=lab[:, :1, 0]))
    gy = np.abs(np.diff(lab[..., 0], axis=0, prepend=lab[:1, :, 0]))
    grad = gx + gy

    # Hue/chroma distance from studio backdrop (ignores smooth brightness vignette along L axis!)
    ab_dist = np.sqrt((lab[..., 1] - bg_lab[1]) ** 2 + (lab[..., 2] - bg_lab[2]) ** 2)
    l_diff = np.abs(lab[..., 0] - bg_lab[0])

    # A pixel is studio vignette background if: low local texture gradient AND close to backdrop hue & lightness
    is_vignette_bg = (grad < 2.2) & (ab_dist < 8.5) & (l_diff < 18.0)

    # Flood-fill inward from image borders through any background or vignette-halo pixels
    outside = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if (not mask[y, x] or is_vignette_bg[y, x]) and not outside[y, x]:
                outside[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if (not mask[y, x] or is_vignette_bg[y, x]) and not outside[y, x]:
                outside[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not outside[ny, nx]:
                if (not mask[ny, nx]) or is_vignette_bg[ny, nx]:
                    outside[ny, nx] = True
                    q.append((ny, nx))

    refined = mask & (~outside)
    # Keep refined mask only if it preserves a substantial building foreground
    return refined if refined.sum() > mask.sum() * 0.30 else mask


def classify_photo_zones(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Segment foreground photo pixels into 4 architectural semantic zones via CIE-Lab."""
    lab = rgb_to_lab(rgb)
    L = lab[..., 0]
    chroma = np.sqrt(lab[..., 1] ** 2 + lab[..., 2] ** 2)

    zones = np.zeros(mask.shape, dtype=np.uint8)
    fg = mask
    fg_L = L[fg]
    if fg_L.size < 20:
        return zones
    low_t = float(np.percentile(fg_L, 38))
    high_t = float(np.percentile(fg_L, 76))
    low_t = max(24.0, min(42.0, low_t))
    high_t = max(56.0, min(72.0, high_t))

    zones[fg] = 3  # mid_stone / masonry / wood
    zones[fg & (L < low_t)] = 1  # dark roof / dark trim
    zones[fg & (L > high_t)] = 2  # bright plaster / white stone
    zones[fg & (chroma > 22.0)] = 4  # vivid accent / glowing glass / smoke / crimson roof
    return zones


def classify_block_zone(block_id: str, bdef: dict) -> int:
    """Classify canonical Minecraft block ID directly into the matching semantic zone."""
    bid = block_id.replace('minecraft:', '')
    # Vivid glow / accent / stained glass / magenta / purple / red / foliage
    if any(k in bid for k in (
        'magenta', 'purple', 'pink', 'lantern', 'torch', 'glowstone', 'shroomlight',
        'froglight', 'amethyst', 'crying_obsidian', 'crimson', 'nether_wart', 'red_mushroom',
        'red_nether', 'red_wool', 'red_concrete', 'leaves', 'moss', 'vine', 'flower', 'poppy',
    )):
        return 4
    # Bright white plaster / light stone
    if any(k in bid for k in (
        'calcite', 'diorite', 'quartz', 'white_concrete', 'white_wool', 'snow', 'bone_block',
        'pale_oak', 'birch_planks', 'sandstone', 'mushroom_stem',
    )):
        return 2
    # Dark slate / roof / dark timber / iron
    if any(k in bid for k in (
        'deepslate', 'blackstone', 'obsidian', 'dark_oak', 'basalt', 'black_', 'gray_concrete',
        'iron_bars', 'chain', 'nether_brick',
    )):
        return 1
    # Mid stone / cobble / tuff / bricks / neutral wood
    return 3


def extract_surface_voxels(bp: dict, cat: dict):
    """Extract only exposed outer voxels (2x-3x faster rendering) with colors & semantic zone."""
    pal = bp['palette']
    occ = set()
    parsed = []
    for v in bp['voxels']:
        x, y, z, pid = v[0], v[1], v[2], v[3]
        bid = pal[pid]
        bdef = cat[bid]
        is_solid = bdef['shape'] in ('cube', 'pillar') and not bdef['texture'].get('transparent')
        if is_solid:
            occ.add((x, y, z))
        parsed.append((x, y, z, bid, bdef, is_solid))

    coords = []
    colors = []
    zones = []
    sizes = []
    for x, y, z, bid, bdef, is_solid in parsed:
        if is_solid:
            if (
                (x + 1, y, z) in occ and (x - 1, y, z) in occ and
                (x, y + 1, z) in occ and (x, y - 1, z) in occ and
                (x, y, z + 1) in occ and (x, y, z - 1) in occ
            ):
                continue
        c_main = hex_rgb(bdef['texture']['color'])
        c_acc = hex_rgb(bdef['texture']['accent'])
        mix = (
            int(c_main[0] * 0.85 + c_acc[0] * 0.15),
            int(c_main[1] * 0.85 + c_acc[1] * 0.15),
            int(c_main[2] * 0.85 + c_acc[2] * 0.15),
        )
        shape = bdef['shape']
        sz = 0.55 if shape in ('pane', 'iron_bars', 'chain', 'fence', 'wall', 'lantern', 'torch') else (0.72 if shape == 'carpet' else 1.0)
        coords.append((x + 0.5, y + 0.5, z + 0.5))
        colors.append(mix)
        zones.append(classify_block_zone(bid, bdef))
        sizes.append(sz)

    return (
        np.array(coords, dtype=np.float32),
        np.array(colors, dtype=np.uint8),
        np.array(zones, dtype=np.uint8),
        np.array(sizes, dtype=np.float32),
    )


def render_perspective_zones(
    coords: np.ndarray,
    colors: np.ndarray,
    zones: np.ndarray,
    sizes: np.ndarray,
    dims: tuple,
    yaw_deg: float,
    pitch_deg: float,
    fov_deg: float = 34.0,
    out_h: int = 320,
    out_w: int = 320,
    bg=(64, 60, 88),
):
    """Ultra-fast vectorized pinhole-perspective Z-buffer rasterizer (~20ms)."""
    W, H, D = dims
    cx, cy, cz = W * 0.5, H * 0.48, D * 0.5
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    fov = math.radians(fov_deg)

    # Camera position in world space looking at (cx, cy, cz)
    max_dim = max(W, H, D, 8.0)
    cam_dist = (max_dim * 1.15) / (2.0 * math.tan(fov * 0.5)) * 1.35
    cam_pos = np.array([
        cx + math.sin(yaw) * math.cos(pitch) * cam_dist,
        cy + math.sin(pitch) * cam_dist,
        cz + math.cos(yaw) * math.cos(pitch) * cam_dist,
    ], dtype=np.float32)

    forward = np.array([cx, cy, cz], dtype=np.float32) - cam_pos
    forward /= np.linalg.norm(forward)
    world_up = np.array([0.0, 1.0, 0.0], dtype=np.float32)
    right = np.cross(forward, world_up)
    r_norm = np.linalg.norm(right)
    right = right / r_norm if r_norm > 1e-6 else np.array([1.0, 0.0, 0.0], dtype=np.float32)
    up = np.cross(right, forward)

    rel = coords - cam_pos
    vx = rel @ right
    vy = rel @ up
    vz = rel @ forward  # depth > 0 in front of camera

    valid = vz > 1.0
    vx, vy, vz = vx[valid], vy[valid], vz[valid]
    cols = colors[valid]
    zns = zones[valid]
    szs = sizes[valid]

    focal = (out_h * 0.5) / math.tan(fov * 0.5)
    px = (out_w * 0.5) + (vx / vz) * focal
    py = (out_h * 0.5) - (vy / vz) * focal
    half_pix = np.maximum(1.0, (szs * 0.62 * focal) / vz)

    # Painter's algorithm back-to-front (vectorized bounding rects)
    order = np.argsort(-vz)
    img = np.full((out_h, out_w, 3), bg, dtype=np.uint8)
    zmap = np.zeros((out_h, out_w), dtype=np.uint8)

    x0s = np.clip(np.floor(px[order] - half_pix[order]).astype(np.int32), 0, out_w)
    x1s = np.clip(np.ceil(px[order] + half_pix[order]).astype(np.int32), 0, out_w)
    y0s = np.clip(np.floor(py[order] - half_pix[order]).astype(np.int32), 0, out_h)
    y1s = np.clip(np.ceil(py[order] + half_pix[order]).astype(np.int32), 0, out_h)
    cols_o = cols[order]
    zns_o = zns[order]

    for i in range(len(order)):
        x0, x1, y0, y1 = int(x0s[i]), int(x1s[i]), int(y0s[i]), int(y1s[i])
        if x1 <= x0 or y1 <= y0:
            continue
        img[y0:y1, x0:x1] = cols_o[i]
        zmap[y0:y1, x0:x1] = zns_o[i]

    return img, zmap


def evaluate_view(
    bp: dict,
    cat: dict,
    ref_crop_path: str,
    ref_mask_path: str,
    yaw_deg: float,
    pitch_deg: float,
    fov_deg: float = 34.0,
    eval_h: int = 260,
    precomputed_ref=None,
    precomputed_surface=None,
):
    dims = (bp['dimensions']['x'], bp['dimensions']['y'], bp['dimensions']['z'])
    if precomputed_surface is None:
        coords, colors, zones, sizes = extract_surface_voxels(bp, cat)
    else:
        coords, colors, zones, sizes = precomputed_surface

    scene_bg_hex = (bp.get('scene') or {}).get('skyHorizon')
    bg = hex_rgb(scene_bg_hex) if scene_bg_hex else (74, 72, 92)

    if precomputed_ref is None:
        ref_im = Image.open(ref_crop_path).convert('RGB')
        ref_m_im = Image.open(ref_mask_path).convert('L')
        ref_w = int(round(ref_im.width * eval_h / max(1, ref_im.height)))
        ref_rgb = np.array(ref_im.resize((ref_w, eval_h), Image.Resampling.BILINEAR))
        raw_mask = np.array(ref_m_im.resize((ref_w, eval_h), Image.Resampling.NEAREST)) > 127
        ref_mask = refine_vignette_mask(ref_rgb, raw_mask)
        # Re-crop tightly around the vignette-refined mask!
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
    else:
        ref_rgb, ref_mask, ref_zones, ref_aspect = precomputed_ref
        ref_w = ref_rgb.shape[1]

    ren_raw, ren_z_raw = render_perspective_zones(
        coords, colors, zones, sizes, dims,
        yaw_deg=yaw_deg, pitch_deg=pitch_deg, fov_deg=fov_deg,
        out_h=int(eval_h * 1.25), out_w=int(max(eval_h, ref_w) * 1.35), bg=bg,
    )
    ren_m_raw = ren_z_raw > 0
    ys, xs = np.where(ren_m_raw)
    if len(xs) == 0:
        return {'compositeScore': 0.0, 'silhouetteIoU': 0.0, 'aspectRatioErrorPct': 100.0, 'zoneIoU': {}}

    rx0, rx1, ry0, ry1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
    ren_crop_rgb = Image.fromarray(ren_raw[ry0:ry1, rx0:rx1], 'RGB')
    ren_crop_z = Image.fromarray(ren_z_raw[ry0:ry1, rx0:rx1], 'L')
    ren_aspect = (ry1 - ry0) / max(1.0, rx1 - rx0)

    ren_w = int(round(ren_crop_rgb.width * eval_h / max(1, ren_crop_rgb.height)))
    canvas_w = max(ref_w, ren_w)

    def center_np(arr, fill):
        h, w = arr.shape[:2]
        if arr.ndim == 3:
            c = np.full((h, canvas_w, 3), fill, dtype=arr.dtype)
            c[:, (canvas_w - w) // 2 : (canvas_w - w) // 2 + w] = arr
        else:
            c = np.full((h, canvas_w), fill, dtype=arr.dtype)
            c[:, (canvas_w - w) // 2 : (canvas_w - w) // 2 + w] = arr
        return c

    ref_rgb_c = center_np(ref_rgb, bg)
    ref_m_c = center_np(ref_mask.astype(np.uint8), 0) > 0
    ref_z_c = center_np(ref_zones, 0)

    ren_rgb_r = np.array(ren_crop_rgb.resize((ren_w, eval_h), Image.Resampling.NEAREST))
    ren_z_r = np.array(ren_crop_z.resize((ren_w, eval_h), Image.Resampling.NEAREST))
    ren_rgb_c = center_np(ren_rgb_r, bg)
    ren_z_c = center_np(ren_z_r, 0)
    ren_m_c = ren_z_c > 0

    inter = ref_m_c & ren_m_c
    union = ref_m_c | ren_m_c
    sil_iou = float(inter.sum()) / max(1.0, float(union.sum()))
    aspect_err = abs(ren_aspect - ref_aspect) / max(0.01, ref_aspect)

    zone_ious = {}
    weighted_sum = 0.0
    weight_total = 0.0
    for zid, zname in ZONE_NAMES.items():
        rm = ref_z_c == zid
        nm = ren_z_c == zid
        u = float((rm | nm).sum())
        if u < 25.0:
            continue
        ziou = float((rm & nm).sum()) / u
        zone_ious[zname] = round(ziou * 100.0, 2)
        # Weight vivid accents & light walls slightly higher since they define interior facade likeness!
        w = 1.35 if zid in (2, 4) else 1.0
        weighted_sum += ziou * w
        weight_total += w

    mean_zone_iou = weighted_sum / max(1e-6, weight_total)
    # Composite score: outer silhouette + interior semantic zones - aspect penalty
    composite = (0.38 * sil_iou + 0.62 * mean_zone_iou) * 100.0 - min(15.0, aspect_err * 35.0)

    return {
        'compositeScore': round(composite, 2),
        'silhouetteIoU': round(sil_iou * 100.0, 2),
        'meanZoneIoU': round(mean_zone_iou * 100.0, 2),
        'aspectRatioErrorPct': round(aspect_err * 100.0, 2),
        'zoneIoU': zone_ious,
        'camera': {'yaw': round(yaw_deg, 2), 'pitch': round(pitch_deg, 2), 'fov': round(fov_deg, 1)},
        '_vis': (ref_rgb_c, ren_rgb_c, ref_m_c, ren_m_c, ref_z_c, ren_z_c),
    }


def save_zone_diagnostic(res: dict, out_path: str):
    ref_rgb, ren_rgb, ref_m, ren_m, ref_z, ren_z = res['_vis']
    h, w = ref_rgb.shape[:2]

    # Panel 3: Silhouette diff
    diff = np.full((h, w, 3), (34, 38, 46), dtype=np.uint8)
    diff[ref_m & ren_m] = (46, 185, 115)
    diff[ref_m & ~ren_m] = (235, 68, 78)
    diff[~ref_m & ren_m] = (56, 189, 248)

    # Panel 4 & 5: Semantic Zone maps (Photo Zones vs 3D Model Zones)
    ref_z_vis = ZONE_COLORS[ref_z]
    ren_z_vis = ZONE_COLORS[ren_z]

    scale = 2
    panels = [
        Image.fromarray(ref_rgb, 'RGB').resize((w * scale, h * scale), Image.Resampling.NEAREST),
        Image.fromarray(ren_rgb, 'RGB').resize((w * scale, h * scale), Image.Resampling.NEAREST),
        Image.fromarray(diff, 'RGB').resize((w * scale, h * scale), Image.Resampling.NEAREST),
        Image.fromarray(ref_z_vis, 'RGB').resize((w * scale, h * scale), Image.Resampling.NEAREST),
        Image.fromarray(ren_z_vis, 'RGB').resize((w * scale, h * scale), Image.Resampling.NEAREST),
    ]
    labels = [
        '1. Photo',
        f"2. Persp 3D ({res['camera']['yaw']}°/{res['camera']['pitch']}° FOV {res['camera']['fov']}°)",
        f"3. Silhouette IoU {res['silhouetteIoU']:.1f}% | Asp {res['aspectRatioErrorPct']:.1f}%",
        '4. Photo Zones (Roof/Wall/Stone/Glow)',
        f"5. 3D Zones | ZoneIoU {res['meanZoneIoU']:.1f}% | Score {res['compositeScore']:.1f}",
    ]
    pw, ph = w * scale, h * scale
    gap = 8
    header_h = 30
    canvas = Image.new('RGB', (pw * 5 + gap * 4, ph + header_h), (18, 22, 30))
    draw = ImageDraw.Draw(canvas)
    for idx, (im, lbl) in enumerate(zip(panels, labels)):
        x = idx * (pw + gap)
        draw.text((x + 8, 8), lbl, fill=(230, 240, 255))
        canvas.paste(im, (x, header_h))

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    canvas.save(out_path)


def main():
    default_cat = os.path.abspath(
        os.path.join(os.path.dirname(__file__), '..', '..', 'shared', 'block-catalog.json')
    )
    parser = argparse.ArgumentParser(description='Perspective Semantic-Zone evaluator for BlockSlice blueprints.')
    parser.add_argument('--blueprint', required=True)
    parser.add_argument('--ref-crop', required=True)
    parser.add_argument('--ref-mask', required=True)
    parser.add_argument('--catalog', default=default_cat)
    parser.add_argument('--yaw', type=float, default=-23.0)
    parser.add_argument('--pitch', type=float, default=9.0)
    parser.add_argument('--fov', type=float, default=34.0)
    parser.add_argument('--out', default=None, help='Optional 5-panel semantic-zone diagnostic PNG')
    args = parser.parse_args()

    bp = json.load(open(args.blueprint, encoding='utf-8'))
    cat = {b['id']: b for b in json.load(open(args.catalog, encoding='utf-8'))['blocks']}
    res = evaluate_view(bp, cat, args.ref_crop, args.ref_mask, args.yaw, args.pitch, args.fov)
    if args.out:
        save_zone_diagnostic(res, args.out)
    out = {k: v for k, v in res.items() if k != '_vis'}
    if args.out:
        out['diagnosticPng'] = os.path.abspath(args.out)
    print(json.dumps(out, indent=2))


if __name__ == '__main__':
    main()
