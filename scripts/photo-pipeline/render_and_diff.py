#!/usr/bin/env python3
"""
Stage 4 of BlockSlice Photo-to-Blueprint Pipeline:
Renders any BlockSlice blueprint JSON using true 3D Minecraft shapes (auto-corner stairs,
open vertical trapdoors, walls, fences, iron bars, buttons, slabs, ladders, signs) +
3D Voxel Ambient Occlusion shading, compares directly against the reference crop &
foreground mask, computes quantitative Silhouette IoU (%) and Lab Color DeltaE, and
saves a 4-panel visual diagnostic sheet:
  [1: Reference Photo] [2: 3D AO Render] [3: Silhouette Diff Map] [4: Rear 3/4 View]
"""

import argparse
import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw

OPAQUE_OCCLUDERS = {'cube', 'pillar', 'stairs', 'slab'}
FACING_DELTAS = {
    'n': (0, -1, 'w', 'e'),
    'e': (1, 0, 'n', 's'),
    's': (0, 1, 'e', 'w'),
    'w': (-1, 0, 's', 'n'),
}


def hex_rgb(hx: str):
    hx = hx.lstrip('#')
    return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16))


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
    return np.stack([116.0 * f[..., 1] - 16.0, 500.0 * (f[..., 0] - f[..., 1]), 200.0 * (f[..., 1] - f[..., 2])], axis=-1)


def compute_ao(grid, cat, x, y, z):
    def is_solid(nx, ny, nz):
        item = grid.get((nx, ny, nz))
        if not item:
            return False
        bdef = cat[item[0]]
        if bdef['texture'].get('transparent'):
            return False
        return bdef['shape'] in OPAQUE_OCCLUDERS

    shade = 1.0
    if is_solid(x, y + 1, z):
        shade -= 0.025
    cardinal = 0
    overhangs = 0
    for dx, dz in ((0, -1), (0, 1), (1, 0), (-1, 0)):
        if is_solid(x + dx, y, z + dz):
            cardinal += 1
            if is_solid(x + dx, y + 1, z + dz):
                shade -= 0.015
        elif is_solid(x + dx, y + 1, z + dz):
            overhangs += 1
            shade -= 0.11
    if cardinal >= 3:
        shade -= 0.14 if cardinal == 4 else 0.08
    diag_oh = sum(
        1 for dx, dz in ((-1, -1), (1, -1), (-1, 1), (1, 1))
        if not is_solid(x + dx, y, z + dz) and is_solid(x + dx, y + 1, z + dz)
    )
    if diag_oh > 0 and overhangs > 0:
        shade -= min(0.08, diag_oh * 0.025)
    return max(0.66, min(1.0, shade))


def compute_stair_shape(grid, cat, x, y, z, st):
    facing = st.get('facing', 'n')
    self_half = 'top' if st.get('half') == 'top' else 'bottom'
    dx, dz, left_d, right_d = FACING_DELTAS.get(facing, FACING_DELTAS['n'])

    def matching_facing(nx, nz):
        item = grid.get((nx, y, nz))
        if not item:
            return None
        if cat[item[0]]['shape'] != 'stairs':
            return None
        oh = 'top' if item[1].get('half') == 'top' else 'bottom'
        return item[1].get('facing', 'n') if oh == self_half else None

    ff = matching_facing(x + dx, z + dz)
    if ff == left_d:
        return 'outer_left'
    if ff == right_d:
        return 'outer_right'
    bf = matching_facing(x - dx, z - dz)
    if bf == left_d:
        return 'inner_left'
    if bf == right_d:
        return 'inner_right'
    return 'straight'


def render_blueprint(bp, cat, yaw_deg=16.0, pitch_deg=5.0, img_w=640, img_h=960, bg=(80, 83, 88)):
    W, H, D = bp['dimensions']['x'], bp['dimensions']['y'], bp['dimensions']['z']
    pal = bp['palette']

    grid = {}
    voxels = []
    for v in bp['voxels']:
        x, y, z, pid = v[0], v[1], v[2], v[3]
        st = v[4] if len(v) > 4 else {}
        bid = pal[pid]
        grid[(x, y, z)] = (bid, st)
        bdef = cat[bid]
        c_main = hex_rgb(bdef['texture']['color'])
        c_acc = hex_rgb(bdef['texture']['accent'])
        # Slight realistic surface mix matching BlockSlice procedural textures
        mix = tuple(int(c_main[i] * 0.85 + c_acc[i] * 0.15) for i in range(3))
        voxels.append((x, y, z, bid, bdef['shape'], mix, st))

    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    cy, sy = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)

    def proj(x, y, z):
        rx = x - W / 2.0
        ry = y - H / 2.0
        rz = z - D / 2.0
        x1 = rx * cy - rz * sy
        z1 = rx * sy + rz * cy
        y2 = ry * cp - z1 * sp
        z2 = ry * sp + z1 * cp
        return x1, y2, z2

    # Auto-fit scale cleanly inside img_w x img_h
    xs_all, ys_all = [], []
    for cx in (0, W):
        for cy_ in (0, H):
            for cz in (0, D):
                px, py, _ = proj(cx, cy_, cz)
                xs_all.append(px)
                ys_all.append(py)
    span_x = max(1.0, max(xs_all) - min(xs_all))
    span_y = max(1.0, max(ys_all) - min(ys_all))
    scale = min((img_w * 0.90) / span_x, (img_h * 0.92) / span_y)
    ox = img_w * 0.5 - ((max(xs_all) + min(xs_all)) / 2.0) * scale
    oy = img_h * 0.5 + ((max(ys_all) + min(ys_all)) / 2.0) * scale

    img = Image.new('RGB', (img_w, img_h), bg)
    mask_img = Image.new('L', (img_w, img_h), 0)
    draw = ImageDraw.Draw(img)
    mdraw = ImageDraw.Draw(mask_img)

    vox_sorted = sorted([(proj(v[0] + 0.5, v[1] + 0.5, v[2] + 0.5)[2], v) for v in voxels], key=lambda t: t[0])
    cam_x, cam_y, cam_z = sy * cp, sp, cy * cp

    def shade_col(c, factor, emissive=False):
        if emissive:
            return (
                max(0, min(255, int(c[0] * 1.18 + 18))),
                max(0, min(255, int(c[1] * 1.12 + 10))),
                max(0, min(255, int(c[2] * 1.18 + 18))),
            )
        return (
            max(0, min(255, int(c[0] * factor))),
            max(0, min(255, int(c[1] * factor))),
            max(0, min(255, int(c[2] * factor))),
        )

    EMISSIVE_IDS = {
        'minecraft:lantern', 'minecraft:soul_lantern', 'minecraft:torch', 'minecraft:campfire',
        'minecraft:glowstone', 'minecraft:shroomlight', 'minecraft:sea_lantern',
        'minecraft:magenta_glazed_terracotta', 'minecraft:magenta_stained_glass',
        'minecraft:magenta_stained_glass_pane', 'minecraft:pink_stained_glass',
        'minecraft:pink_stained_glass_pane', 'minecraft:purple_stained_glass',
        'minecraft:purple_stained_glass_pane',
    }
    is_moody = (bp.get('scene') or {}).get('atmosphere') in ('gothic', 'night')

    def draw_box(x0, y0, z0, x1, y1, z1, col, ao=1.0, outline=True, emissive=False):
        def pt(x, y, z):
            px, py, _ = proj(x, y, z)
            return (ox + px * scale, oy - py * scale)

        if cam_x > 0:
            p = [pt(x1, y0, z1), pt(x1, y0, z0), pt(x1, y1, z0), pt(x1, y1, z1)]
            draw.polygon(p, fill=shade_col(col, 0.70 * ao, emissive))
            mdraw.polygon(p, fill=255)
        else:
            p = [pt(x0, y0, z0), pt(x0, y0, z1), pt(x0, y1, z1), pt(x0, y1, z0)]
            draw.polygon(p, fill=shade_col(col, 0.84 * ao, emissive))
            mdraw.polygon(p, fill=255)
        if cam_y > 0:
            p = [pt(x0, y1, z1), pt(x1, y1, z1), pt(x1, y1, z0), pt(x0, y1, z0)]
            draw.polygon(p, fill=shade_col(col, 1.06 * ao, emissive))
            mdraw.polygon(p, fill=255)
        if cam_z > 0:
            p = [pt(x0, y0, z1), pt(x1, y0, z1), pt(x1, y1, z1), pt(x0, y1, z1)]
            draw.polygon(p, fill=shade_col(col, 0.96 * ao, emissive))
            mdraw.polygon(p, fill=255)
            if outline and not emissive:
                draw.line(p + [p[0]], fill=shade_col(col, 0.80 * ao), width=1)
        else:
            p = [pt(x1, y0, z0), pt(x0, y0, z0), pt(x0, y1, z0), pt(x1, y1, z0)]
            draw.polygon(p, fill=shade_col(col, 0.90 * ao, emissive))
            mdraw.polygon(p, fill=255)
            if outline and not emissive:
                draw.line(p + [p[0]], fill=shade_col(col, 0.76 * ao), width=1)

    def draw_local_box(cx, cy_, cz, lx0, ly0, lz0, lx1, ly1, lz1, facing, col, ao, outline=True):
        # Transform local box around block center (0.5, 0.5, 0.5) by Minecraft facing yaw
        pts = [(lx0, lz0), (lx1, lz1)]
        if facing == 'e':
            pts = [(-z, x) for x, z in pts]
        elif facing == 's':
            pts = [(-x, -z) for x, z in pts]
        elif facing == 'w':
            pts = [(z, -x) for x, z in pts]
        xs_ = [p[0] for p in pts]
        zs_ = [p[1] for p in pts]
        draw_box(
            cx + 0.5 + min(xs_), cy_ + 0.5 + ly0, cz + 0.5 + min(zs_),
            cx + 0.5 + max(xs_), cy_ + 0.5 + ly1, cz + 0.5 + max(zs_),
            col, ao, outline,
        )

    for _, (x, y, z, bid, shape, col, st) in vox_sorted:
        ao = compute_ao(grid, cat, x, y, z)
        em = is_moody and (bid in EMISSIVE_IDS)
        f = st.get('facing', 'n')
        if shape == 'slab':
            half = st.get('half', 'bottom')
            if half == 'top':
                draw_box(x, y + 0.5, z, x + 1, y + 1, z + 1, col, ao)
            elif half == 'double':
                draw_box(x, y, z, x + 1, y + 1, z + 1, col, ao)
            else:
                draw_box(x, y, z, x + 1, y + 0.5, z + 1, col, ao)
        elif shape == 'stairs':
            is_top = st.get('half') == 'top'
            by0, by1 = (0.0, 0.5) if is_top else (-0.5, 0.0)
            sy0, sy1 = (-0.5, 0.0) if is_top else (0.0, 0.5)
            draw_box(x, y + 0.5 + by0, z, x + 1, y + 0.5 + by1, z + 1, col, ao)
            s_shape = compute_stair_shape(grid, cat, x, y, z, st)
            if s_shape == 'outer_left':
                draw_local_box(x, y, z, -0.5, sy0, -0.5, 0.0, sy1, 0.0, f, col, ao)
            elif s_shape == 'outer_right':
                draw_local_box(x, y, z, 0.0, sy0, -0.5, 0.5, sy1, 0.0, f, col, ao)
            elif s_shape == 'inner_left':
                draw_local_box(x, y, z, -0.5, sy0, -0.5, 0.5, sy1, 0.0, f, col, ao)
                draw_local_box(x, y, z, -0.5, sy0, 0.0, 0.0, sy1, 0.5, f, col, ao)
            elif s_shape == 'inner_right':
                draw_local_box(x, y, z, -0.5, sy0, -0.5, 0.5, sy1, 0.0, f, col, ao)
                draw_local_box(x, y, z, 0.0, sy0, 0.0, 0.5, sy1, 0.5, f, col, ao)
            else:
                draw_local_box(x, y, z, -0.5, sy0, -0.5, 0.5, sy1, 0.0, f, col, ao)
        elif shape == 'trapdoor':
            if st.get('open'):
                draw_local_box(x, y, z, -0.5, -0.5, 0.32, 0.5, 0.5, 0.5, f, col, ao)
            elif st.get('half') == 'top':
                draw_box(x, y + 0.82, z, x + 1, y + 1, z + 1, col, ao)
            else:
                draw_box(x, y, z, x + 1, y + 0.18, z + 1, col, ao)
        elif shape == 'button':
            draw_local_box(x, y, z, -0.19, -0.125, 0.36, 0.19, 0.125, 0.5, f, col, ao, outline=False)
        elif shape in ('wall', 'fence'):
            r = 0.25 if shape == 'wall' else 0.14
            draw_box(x + 0.5 - r, y, z + 0.5 - r, x + 0.5 + r, y + 1, z + 0.5 + r, col, ao, outline=False)
        elif shape == 'pane':
            draw_box(x + 0.42, y, z + 0.42, x + 0.58, y + 1, z + 0.58, col, ao, outline=False, emissive=em)
        elif shape == 'sign':
            draw_local_box(x, y, z, -0.44, -0.20, 0.41, 0.44, 0.28, 0.5, f, col, ao, outline=False)
        elif shape == 'ladder':
            draw_local_box(x, y, z, -0.42, -0.5, 0.42, 0.42, 0.5, 0.5, f, col, ao, outline=False)
        elif shape == 'chain':
            draw_box(x + 0.43, y, z + 0.43, x + 0.57, y + 1, z + 0.57, col, ao, outline=False)
        elif shape == 'flower_pot':
            draw_box(x + 0.31, y, z + 0.31, x + 0.69, y + 0.38, z + 0.69, col, ao, outline=False)
        elif shape == 'lantern':
            draw_box(x + 0.31, y + 0.2, z + 0.31, x + 0.69, y + 0.72, z + 0.69, col, ao, outline=False, emissive=True)
        elif shape == 'carpet':
            draw_box(x, y, z, x + 1, y + 0.08, z + 1, col, ao, outline=False)
        else:
            draw_box(x, y, z, x + 1, y + 1, z + 1, col, ao, emissive=em)

    return img, np.array(mask_img) > 127


def tight_crop_pair(img: Image.Image, mask: np.ndarray):
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return img, mask
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
    return img.crop((x0, y0, x1, y1)), mask[y0:y1, x0:x1]


def main():
    default_cat = os.path.abspath(
        os.path.join(os.path.dirname(__file__), '..', '..', 'shared', 'block-catalog.json')
    )
    parser = argparse.ArgumentParser(description='Render blueprint with 3D AO and compute Silhouette IoU diff.')
    parser.add_argument('--blueprint', required=True, help='Blueprint JSON path')
    parser.add_argument('--ref-crop', required=True, help='Tight cropped reference image (ref_crop.png)')
    parser.add_argument('--ref-mask', required=True, help='Reference silhouette mask (ref_mask.png)')
    parser.add_argument('--out', required=True, help='Output 4-panel diagnostic PNG path')
    parser.add_argument('--catalog', default=default_cat, help='Path to block-catalog.json')
    parser.add_argument('--yaw', type=float, default=15.0, help='Front camera yaw degrees')
    parser.add_argument('--pitch', type=float, default=5.0, help='Front camera pitch degrees')
    args = parser.parse_args()

    bp = json.load(open(args.blueprint, encoding='utf-8'))
    cat = {b['id']: b for b in json.load(open(args.catalog, encoding='utf-8'))['blocks']}

    scene_bg_hex = (bp.get('scene') or {}).get('fogColor')
    bg_col = hex_rgb(scene_bg_hex) if scene_bg_hex else (80, 83, 88)
    front_raw, front_mask_raw = render_blueprint(bp, cat, yaw_deg=args.yaw, pitch_deg=args.pitch, bg=bg_col)
    rear_raw, _ = render_blueprint(bp, cat, yaw_deg=args.yaw + 180.0, pitch_deg=14.0, bg=bg_col)

    front_crop, front_mask = tight_crop_pair(front_raw, front_mask_raw)

    ref_img = Image.open(args.ref_crop).convert('RGB')
    ref_mask_img = Image.open(args.ref_mask).convert('L')

    # Normalize both onto the same aspect-preserving canvas (aligned by height & horizontal center)
    panel_h = 880
    ref_w = int(round(ref_img.width * panel_h / max(1, ref_img.height)))
    ren_w = int(round(front_crop.width * panel_h / max(1, front_crop.height)))
    canvas_w = max(ref_w, ren_w)

    def center_paste(im, fill, target_w):
        c = Image.new(im.mode, (canvas_w, panel_h), fill)
        resized = im.resize((target_w, panel_h), Image.NEAREST)
        c.paste(resized, ((canvas_w - target_w) // 2, 0))
        return c

    ref_panel = center_paste(ref_img, (80, 83, 88), ref_w)
    ren_panel = center_paste(front_crop, (80, 83, 88), ren_w)
    ref_m = np.array(center_paste(ref_mask_img, 0, ref_w)) > 127
    ren_m = np.array(center_paste(Image.fromarray((front_mask.astype(np.uint8) * 255), 'L'), 0, ren_w)) > 127

    inter = np.logical_and(ref_m, ren_m)
    union = np.logical_or(ref_m, ren_m)
    iou = float(inter.sum()) / max(1.0, float(union.sum()))

    ref_aspect = ref_img.height / max(1.0, ref_img.width)
    ren_aspect = front_crop.height / max(1.0, front_crop.width)
    aspect_err = abs(ren_aspect - ref_aspect) / max(0.01, ref_aspect)

    # Mean CIE-Lab color delta + interior luminance correlation (structural facade likeness beyond outer contour!)
    ref_lab = rgb_to_lab(np.array(ref_panel))
    ren_lab = rgb_to_lab(np.array(ren_panel))
    mean_de = float(np.linalg.norm(ref_lab[inter] - ren_lab[inter], axis=-1).mean()) if inter.any() else 99.0
    if inter.sum() > 20:
        rl = ref_lab[inter, 0]
        nl = ren_lab[inter, 0]
        r_std = float(rl.std())
        n_std = float(nl.std())
        lum_corr = float(((rl - rl.mean()) * (nl - nl.mean())).mean() / (r_std * n_std)) if (r_std > 1e-4 and n_std > 1e-4) else 0.0
    else:
        lum_corr = 0.0

    # Build visual silhouette diff map: Green = match, Red = missing (in ref only), Cyan = extra (in render only)
    diff_arr = np.full((panel_h, canvas_w, 3), (38, 42, 50), dtype=np.uint8)
    diff_arr[inter] = (46, 185, 115)
    diff_arr[np.logical_and(ref_m, ~ren_m)] = (235, 68, 78)
    diff_arr[np.logical_and(~ref_m, ren_m)] = (56, 189, 248)
    diff_panel = Image.fromarray(diff_arr, 'RGB')
    ddraw = ImageDraw.Draw(diff_panel)
    ddraw.rectangle([(8, 8), (canvas_w - 8, 56)], fill=(15, 18, 26))
    ddraw.text((16, 14), f'IoU: {iou * 100:.1f}% | Aspect Err: {aspect_err * 100:.1f}% | LumCorr: {lum_corr:.2f}', fill=(240, 248, 255))
    ddraw.text((16, 34), f'Green=Match  Red=Missing  Cyan=Extra  |  Lab dE={mean_de:.1f}', fill=(180, 200, 220))

    rear_panel = rear_raw.resize((int(round(rear_raw.width * panel_h / max(1, rear_raw.height))), panel_h), Image.NEAREST)

    gap = 12
    total_w = canvas_w * 3 + rear_panel.width + gap * 3
    out_img = Image.new('RGB', (total_w, panel_h), (24, 28, 36))
    out_img.paste(ref_panel, (0, 0))
    out_img.paste(ren_panel, (canvas_w + gap, 0))
    out_img.paste(diff_panel, (canvas_w * 2 + gap * 2, 0))
    out_img.paste(rear_panel, (canvas_w * 3 + gap * 3, 0))

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    out_img.save(args.out)

    metrics = {
        'silhouetteIoU': round(iou * 100.0, 2),
        'aspectRatioErrorPct': round(aspect_err * 100.0, 2),
        'interiorLuminanceCorr': round(lum_corr, 3),
        'meanLabDeltaE': round(mean_de, 2),
        'refAspectHOverW': round(ref_aspect, 3),
        'renderAspectHOverW': round(ren_aspect, 3),
        'outputDiagnostic': os.path.abspath(args.out),
    }
    print(json.dumps(metrics, indent=2))


if __name__ == '__main__':
    main()
