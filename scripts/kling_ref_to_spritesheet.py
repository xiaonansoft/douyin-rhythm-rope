#!/usr/bin/env python3
"""
过渡期工具：把可灵「定妆图」(纯绿幕 PNG) 转成带微动效的透明序列帧图集（占位动画）。
当可灵图生视频的绿幕 mp4 到位后，改用 kling_to_spritesheet.py 替换即可（帧数与命名完全一致）。

用法：
  python scripts/kling_ref_to_spritesheet.py --batch
"""
import os, json, argparse
import cv2
import numpy as np
from PIL import Image

P = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(P, "assets", "raw_kling")
OUT = os.path.join(P, "assets", "sprites")

def cutout(bgr):
    """绿幕 -> BGRA：复用 kling_to_spritesheet v2 的两步法（防深色衣物穿孔）"""
    try:
        from kling_to_spritesheet import remove_green_screen
    except Exception:
        import importlib.util, os as _os
        spec = importlib.util.spec_from_file_location(
            "kts2", _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "kling_to_spritesheet.py"))
        mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        remove_green_screen = mod.remove_green_screen
    rgba = remove_green_screen(bgr)  # BGRA
    return rgba

def bbox_union(frames, thr=24):
    mnx, mny, mxx, mxy = 10**9, 10**9, 0, 0
    for f in frames:
        ys, xs = np.where(f[:, :, 3] > thr)
        if len(xs) == 0: continue
        mnx, mxx = min(mnx, xs.min()), max(mxx, xs.max())
        mny, mxy = min(mny, ys.min()), max(mxy, ys.max())
    return mnx, mny, mxx, mxy

def affine_warp(rgba, cx, cy, sx, sy, rot_deg, tx, ty):
    """围绕身体中心 (cx,cy) 做缩放/旋转/平移"""
    h, w = rgba.shape[:2]
    M = cv2.getRotationMatrix2D((cx, cy), rot_deg, 1.0)
    M[0, 0] *= sx; M[0, 1] *= sx
    M[1, 0] *= sy; M[1, 1] *= sy
    M[0, 2] += tx; M[1, 2] += ty
    return cv2.warpAffine(rgba, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))

def make_sheet(base_rgba, name, frames, frame_size=512, transform_fn=None, align="bottom"):
    """base_rgba: 单张定妆 RGBA；transform_fn(i, frames) -> (sx, sy, rot, tx, ty) 相对于脚底锚点"""
    h, w = base_rgba.shape[:2]
    # 先抠出主体包围盒并裁到正方形画布（锚点=底部中心）
    ys, xs = np.where(base_rgba[:, :, 3] > 24)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    pad = 10
    x0 = max(0, x0 - pad); x1 = min(w, x1 + pad)
    y0 = max(0, y0 - pad); y1 = min(h, y1 + pad)
    crop = base_rgba[y0:y1, x0:x1]
    cw, ch = x1 - x0, y1 - y0
    # 统一到 frame_size 的中间画布：脚底贴底边(y = size-8)，水平居中
    usable_w = frame_size - 40
    scale = min(usable_w / cw, (frame_size - 30) / ch)
    nw, nh = int(cw * scale), int(ch * scale)
    canvas = np.zeros((frame_size, frame_size, 4), np.uint8)
    rs = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_AREA)
    px = (frame_size - nw) // 2
    py = frame_size - nh - 8
    canvas[py:py + nh, px:px + nw] = rs
    # 主体中心（身体中部）用于变形
    bs_ys, bs_xs = np.where(canvas[:, :, 3] > 24)
    body_cx = float((bs_xs.min() + bs_xs.max()) / 2)
    body_cy = float((bs_ys.min() + bs_ys.max()) / 2)
    foot_y = float(bs_ys.max())
    frames_rgba = []
    for i in range(frames):
        p = (i / frames) * 2 * np.pi
        if transform_fn:
            v = transform_fn(i, frames, p)
        else:
            v = (1.0, 1.0, 0.0, 0.0, 0.0)
        sx, sy, rot, tx, ty = v
        # 以脚底为锚点做垂直缩放（保持脚底不动）
        M = cv2.getRotationMatrix2D((body_cx, foot_y), rot, 1.0)
        M[0, 0] *= sx; M[0, 1] *= sx
        M[1, 0] *= sy; M[1, 1] *= sy
        # 脚底锚点不动：先平移到原点缩放再平移回来
        M2 = np.array([[sx, 0, body_cx - body_cx * sx + tx],
                       [0, sy, foot_y - foot_y * sy + ty + (body_cy*(1-sy) if False else 0)]], dtype=np.float32)
        # 旋转在外
        R = cv2.getRotationMatrix2D((body_cx, foot_y - (body_cy-foot_y)*(sy-1)), rot, 1.0)
        R[0,0]*=sx; R[0,1]*=sx; R[1,0]*=sy; R[1,1]*=sy
        # 简化：直接以脚底锚点做 sx/sy 缩放 + 旋转
        R = cv2.getRotationMatrix2D((body_cx, foot_y), rot, 1.0)
        S = np.array([[sx, 0, body_cx*(1-sx)+tx], [0, sy, foot_y*(1-sy)+ty]], np.float32)
        # 先缩放后旋转： R @ [S; 0 0 1]
        R3 = np.vstack([R, [0,0,1]])
        S3 = np.vstack([S, [0,0,1]])
        M3 = (R3 @ S3)[:2]
        out = cv2.warpAffine(canvas, M3, (frame_size, frame_size), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0,0,0,0))
        frames_rgba.append(out)
    sheet = np.zeros((frame_size, frame_size * frames, 4), np.uint8)
    for i, f in enumerate(frames_rgba):
        sheet[:, i * frame_size:(i + 1) * frame_size] = f
    os.makedirs(OUT, exist_ok=True)
    png = os.path.join(OUT, f"{name}.png")
    Image.fromarray(cv2.cvtColor(sheet, cv2.COLOR_BGRA2RGBA), "RGBA").save(png, "PNG", optimize=True)
    meta = {"name": name, "image": f"{name}.png", "frameWidth": frame_size, "frameHeight": frame_size,
            "frameCount": frames, "anchor": {"x": 0.5, "y": round((frame_size - 8) / frame_size, 4)},
            "source": "reference-image placeholder animation"}
    with open(os.path.join(OUT, f"{name}.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f"[OK] {name}: {frames} 帧 {frame_size}x{frame_size} -> {png}")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--batch", action="store_true")
    a = ap.parse_args()
    hero = cutout(cv2.imread(os.path.join(RAW, "hero_ref.png"))[:, :, :3])
    shiba = cutout(cv2.imread(os.path.join(RAW, "turner_left_ref.png"))[:, :, :3])

    # hero_idle 8帧：沿节拍做轻微下蹲律动（脚底不动）
    make_sheet(hero, "hero_idle", 8, 384, lambda i, n, p: (1 + 0.02*np.sin(p), 1 - 0.04*(0.5 - 0.5*np.cos(p*2)), 0.0, 0.0, 0.0))
    # hero_jump 6帧：原地收腿（整体抬升 + 轻度上缩）
    make_sheet(hero, "hero_jump", 6, 384, lambda i, n, p: (0.97, 0.95 + 0.02*np.cos(p), 0.0, 0.0, -18*np.sin(p*0.5)))
    # hero_double 8帧：凌空转体（左右扭转）
    make_sheet(hero, "hero_double", 8, 384, lambda i, n, p: (0.96 + 0.03*np.cos(p), 0.97, 7*np.sin(p), 0.0, -10.0))
    # hero_trip 6帧：前倾踉跄（前 3 帧倾斜增加，后 3 帧保持）
    def trip(i, n, p):
        q = min(1.0, i / (n - 1) / 0.55)
        return (1.0, 1 - 0.14*q, -16*q, 0.0, 0.0)
    make_sheet(hero, "hero_trip", 6, 384, trip)
    # turner_left 8帧：摇绳手臂小幅起伏（整体轻微上下弹动）
    make_sheet(shiba, "turner_left", 8, 384, lambda i, n, p: (1.0, 1 + 0.018*np.sin(p*2), 0.0, 0.0, 0.0))
    # turner_right：水平镜像
    def mir(i, n, p):
        return (1.0, 1 + 0.018*np.sin(p*2), 0.0, 0.0, 0.0)
    # 镜像 shiba（左右翻转）
    mirrored = cv2.flip(shiba, 1)
    make_sheet(mirrored, "turner_right", 8, 384, mir)

if __name__ == "__main__":
    main()
