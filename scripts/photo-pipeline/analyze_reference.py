#!/usr/bin/env python3
"""
Stage 1 of BlockSlice Photo-to-Blueprint Pipeline:
Segments the reference Minecraft build from its background, extracts the foreground
silhouette mask, calibrates pixels-per-block (PPB), and overlays a 1-block numbered
(X, Y) coordinate ruler directly onto the reference image.
"""

from collections import deque
import argparse
import json
import os
import numpy as np
from PIL import Image, ImageDraw


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """Convert uint8 RGB (..., 3) to perceptual CIE-Lab (D65)."""
    arr = rgb.astype(np.float64) / 255.0
    mask = arr > 0.04045
    lin = np.where(mask, ((arr + 0.055) / 1.055) ** 2.4, arr / 12.92)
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


def segment_foreground(crop_arr: np.ndarray, threshold: float = 10.5) -> np.ndarray:
    """Segment foreground build from uniform or gradient background using border CIE-Lab samples."""
    h, w, _ = crop_arr.shape
    lab = rgb_to_lab(crop_arr)
    # Sample top, left, and right border pixels as background reference
    borders = np.concatenate([
        lab[0, :, :],
        lab[min(2, h - 1), :, :],
        lab[:, 0, :],
        lab[:, w - 1, :],
    ], axis=0)
    bg_med = np.median(borders, axis=0)
    delta_e = np.linalg.norm(lab - bg_med, axis=-1)
    mask = delta_e > threshold

    # Remove tiny isolated noise flecks (simple 3x3 neighbor count)
    padded = np.pad(mask.astype(np.uint8), 1, mode='constant')
    neigh = (
        padded[:-2, :-2] + padded[:-2, 1:-1] + padded[:-2, 2:] +
        padded[1:-1, :-2] + padded[1:-1, 1:-1] + padded[1:-1, 2:] +
        padded[2:, :-2] + padded[2:, 1:-1] + padded[2:, 2:]
    )
    cleaned = neigh >= 4

    # Keep only the largest connected foreground component (auto-strips floating title badges/watermarks!)
    visited = np.zeros((h, w), dtype=bool)
    best_comp = []
    for sy in range(h):
        for sx in range(w):
            if not cleaned[sy, sx] or visited[sy, sx]:
                continue
            q = deque([(sy, sx)])
            visited[sy, sx] = True
            comp = []
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and cleaned[ny, nx] and not visited[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) > len(best_comp):
                best_comp = comp

    main_mask = np.zeros((h, w), dtype=bool)
    for cy, cx in best_comp:
        main_mask[cy, cx] = True

    # Flood-fill exterior background from image edges to cleanly fill interior shadow/window holes
    ext_bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not main_mask[y, x] and not ext_bg[y, x]:
                ext_bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if not main_mask[y, x] and not ext_bg[y, x]:
                ext_bg[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not main_mask[ny, nx] and not ext_bg[ny, nx]:
                ext_bg[ny, nx] = True
                q.append((ny, nx))

    return ~ext_bg


def estimate_ppb_autocorr(crop_arr: np.ndarray, mask: np.ndarray) -> float:
    """Estimate dominant Minecraft block pixel period via vertical/horizontal edge autocorrelation."""
    gray = crop_arr.mean(axis=2)
    # Strong edges inside foreground
    gx = np.abs(np.diff(gray, axis=1)) * mask[:, :-1]
    gy = np.abs(np.diff(gray, axis=0)) * mask[:-1, :]
    prof_x = gx.mean(axis=0)
    prof_y = gy.mean(axis=1)

    def dominant_lag(prof: np.ndarray, min_lag: int = 5, max_lag: int = 24) -> float:
        p = prof - prof.mean()
        if np.std(p) < 1e-6:
            return 8.0
        ac = np.correlate(p, p, mode='full')[len(p) - 1:]
        hi = min(max_lag, len(ac) - 1)
        if hi <= min_lag:
            return 8.0
        best = min_lag + int(np.argmax(ac[min_lag:hi + 1]))
        return float(best)

    lx = dominant_lag(prof_x)
    ly = dominant_lag(prof_y)
    return round((lx + ly) / 2.0, 2)


def main():
    parser = argparse.ArgumentParser(description='Calibrate photo block grid and extract silhouette mask.')
    parser.add_argument('--image', required=True, help='Path to reference Minecraft build image')
    parser.add_argument('--out-dir', required=True, help='Output directory for grid & mask artifacts')
    parser.add_argument('--crop', default=None, help='Optional crop box x0,y0,x1,y1 in original pixels')
    parser.add_argument('--ppb', type=float, default=None, help='Known pixels-per-block override (e.g. 8.0)')
    parser.add_argument('--bg-threshold', type=float, default=10.5, help='CIE-Lab deltaE background threshold')
    args = parser.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    img = Image.open(args.image).convert('RGB')
    w, h = img.size

    if args.crop:
        x0, y0, x1, y1 = [int(v) for v in args.crop.split(',')]
        crop = img.crop((x0, y0, x1, y1))
    else:
        x0, y0, x1, y1 = 0, 0, w, h
        crop = img

    crop_arr = np.array(crop)
    mask = segment_foreground(crop_arr, threshold=args.bg_threshold)

    ys, xs = np.where(mask)
    if len(xs) == 0:
        raise SystemExit('ERROR: Could not detect foreground build. Try adjusting --crop or --bg-threshold.')

    bx0, bx1 = int(xs.min()), int(xs.max())
    by0, by1 = int(ys.min()), int(ys.max())
    tight_crop = crop.crop((bx0, by0, bx1 + 1, by1 + 1))
    tight_mask = mask[by0:by1 + 1, bx0:bx1 + 1]

    tight_w, tight_h = tight_crop.size
    ppb = args.ppb if args.ppb and args.ppb > 0 else estimate_ppb_autocorr(np.array(tight_crop), tight_mask)
    est_w = max(3, int(round(tight_w / ppb)))
    est_h = max(3, int(round(tight_h / ppb)))

    tight_crop.save(os.path.join(args.out_dir, 'ref_crop.png'))
    Image.fromarray((tight_mask.astype(np.uint8) * 255), mode='L').save(os.path.join(args.out_dir, 'ref_mask.png'))

    # Draw 1-block numbered blueprint grid over upscaled crop
    scale = max(2, int(round(20.0 / max(ppb, 1.0))))
    grid_img = tight_crop.resize((tight_w * scale, tight_h * scale), Image.NEAREST)
    draw = ImageDraw.Draw(grid_img)
    gw, gh = grid_img.size

    step_px = ppb * scale
    for bx in range(est_w + 1):
        px = int(round(bx * step_px))
        if px >= gw:
            break
        major = bx % 5 == 0
        col = (255, 220, 40) if major else (60, 210, 255)
        draw.line([(px, 0), (px, gh)], fill=col, width=2 if major else 1)
        if major:
            draw.text((px + 3, 4), f'X{bx}', fill=(255, 240, 80))
            draw.text((px + 3, gh - 16), f'X{bx}', fill=(255, 240, 80))

    for by in range(est_h + 1):
        # Y=0 at bottom ground, rising upwards!
        py = int(round(gh - by * step_px))
        if py < 0:
            break
        major = by % 5 == 0
        col = (255, 220, 40) if major else (60, 210, 255)
        draw.line([(0, py), (gw, py)], fill=col, width=2 if major else 1)
        if major:
            draw.text((4, max(0, py - 14)), f'Y{by}', fill=(255, 240, 80))

    grid_img.save(os.path.join(args.out_dir, 'ref_block_grid.png'))

    meta = {
        'sourceImage': os.path.abspath(args.image),
        'originalSize': {'w': w, 'h': h},
        'tightCropBoxInOriginal': {'x0': x0 + bx0, 'y0': y0 + by0, 'x1': x0 + bx1 + 1, 'y1': y0 + by1 + 1},
        'tightCropSizePx': {'w': tight_w, 'h': tight_h},
        'pixelsPerBlock': ppb,
        'estimatedBlocks': {'w': est_w, 'h': est_h},
        'aspectRatioHOverW': round(tight_h / max(1, tight_w), 3),
        'foregroundCoverage': round(float(tight_mask.mean()), 3),
    }
    with open(os.path.join(args.out_dir, 'ref_calibration.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2)
    print(json.dumps(meta, indent=2))


if __name__ == '__main__':
    main()
