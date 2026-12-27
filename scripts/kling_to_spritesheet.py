#!/usr/bin/env python3
"""
可灵图生视频(纯绿幕 mp4) -> 32-bit 真彩无损 RGBA 透明序列帧图集 (v4 无损防破洞精修版)

核心修复：
1. 删除 v3 中全局执行的 `bg[green_hue & (green_excess > 14)] = 255` —— 该行曾绕过连通域保护，
   把角色嘴角、发丝暗部、浅蓝百褶裙/薄荷绿衣饰中轻微偏绿的像素误判为背景，并在 Despill 后染成灰斑。
2. 严格连通域外轮廓抠像：
   - 宽容候选集涵盖亮绿背景与脚底暗绿接触阴影，但【仅剔除与画面四边连通的外部区域】；
   - 身体内部闭合洞（如双腿间、腋下）必须同时满足高纯度亮绿（mean(G - max(R,B)) > 58 且 mean(G) > 105）才剔除；
   - 角色脸部、五官、衣服内部的不透明像素 100% 原样保留，零灰斑、零穿孔。
3. 边缘 1.6px 连续色差软抗锯齿 + 仅针对半透明边缘环做去绿溢色（Despill），输出 32-bit 真彩无损 PNG。
"""
import os
import glob
import json
import argparse
import cv2
import numpy as np
from PIL import Image

HUE_LO, HUE_HI = 34, 96   # 收紧上限至 96，避开浅天蓝裙子(H≈98~110)
SAT_MIN = 30
VAL_MIN = 18
SOFT_BAND = 1.6


def soft_chroma_key(frame_bgr: np.ndarray) -> np.ndarray:
    """返回 RGBA (uint8) 真彩透明帧，严格保护人物轮廓内部像素不被误抠或染色。"""
    h, w = frame_bgr.shape[:2]
    bgr_f = frame_bgr.astype(np.float32)
    b, g, r = bgr_f[:, :, 0], bgr_f[:, :, 1], bgr_f[:, :, 2]
    rb_max = np.maximum(r, b)
    green_excess = g - rb_max

    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    Hc, Sc, Vc = [hsv[:, :, i].astype(np.float32) for i in range(3)]

    # 1) 候选绿幕像素：包含亮绿幕 + 底部暗绿地面接触阴影（但不直接全局挖空，必须过连通域筛选！）
    is_main_green = (Hc >= HUE_LO) & (Hc <= HUE_HI) & (Sc > SAT_MIN) & (Vc > VAL_MIN) & (green_excess > 16)

    # 底部 16% 区域允许更暗的低饱和绿灰接触阴影并入外部候选集
    bottom_band = np.zeros((h, w), dtype=bool)
    bottom_band[int(h * 0.84):, :] = True
    is_foot_shadow = bottom_band & (Hc >= 30) & (Hc <= 100) & (Sc > 22) & (Vc > 15) & (green_excess > 7)

    candidate = (is_main_green | is_foot_shadow).astype(np.uint8)

    # 2) 连通域筛选：仅剔除与画面四边相连的外部绿幕，或身体围住的高纯度亮绿大闭合区（腿缝/臂缝）
    num, labels, stats, _ = cv2.connectedComponentsWithStats(candidate, connectivity=8)
    border_labels = (
        set(labels[0, :].tolist())
        | set(labels[h - 1, :].tolist())
        | set(labels[:, 0].tolist())
        | set(labels[:, w - 1].tolist())
    )
    border_labels.discard(0)

    bg = np.zeros((h, w), dtype=np.uint8)
    for lbl in range(1, num):
        mask = labels == lbl
        if lbl in border_labels:
            bg[mask] = 255
        else:
            area = stats[lbl, cv2.CC_STAT_AREA]
            # 内部闭合绿洞必须足够大且是真正的高纯度亮绿幕，绝不误伤五官/发丝/浅蓝裙褶
            if area > 140 and green_excess[mask].mean() > 58 and g[mask].mean() > 105:
                bg[mask] = 255

    # 轻微闭运算平滑锯齿，并向内微收 1px 消除绿边残影
    k3 = np.ones((3, 3), np.uint8)
    bg = cv2.morphologyEx(bg, cv2.MORPH_CLOSE, k3)
    bg = cv2.dilate(bg, k3, iterations=1)

    # 3) 填洞保护：对前景蒙版内部面积 < 140px 的孤立小孔强制填实，确保脸部/衣服零麻点
    fg = 255 - bg
    f_num, f_labels, f_stats, _ = cv2.connectedComponentsWithStats((fg == 0).astype(np.uint8), connectivity=8)
    f_border = (
        set(f_labels[0, :].tolist())
        | set(f_labels[h - 1, :].tolist())
        | set(f_labels[:, 0].tolist())
        | set(f_labels[:, w - 1].tolist())
    )
    f_border.discard(0)
    for lbl in range(1, f_num):
        if lbl not in f_border and f_stats[lbl, cv2.CC_STAT_AREA] <= 140:
            bg[f_labels == lbl] = 0

    # 4) 边缘 1.6px 连续软 Alpha 抗锯齿
    greenscore = np.clip(green_excess / 85.0, 0.0, 1.0)
    seed = bg.astype(np.float32) / 255.0
    blur = cv2.GaussianBlur(seed, (0, 0), SOFT_BAND)
    alpha = 1.0 - blur
    soft_zone = (blur > 0.02) & (blur < 0.98)
    alpha = np.where(soft_zone, np.clip(1.0 - blur * np.clip(0.72 + greenscore * 0.55, 0.0, 1.08), 0.0, 1.0), alpha)
    alpha[seed > 0.5] = 0.0
    alpha = np.clip(alpha, 0.0, 1.0)
    a255 = alpha * 255.0

    # 5) 严格边缘环 Despill：只修正半透明外轮廓环 (0 < alpha < 246)，内部不透明像素 100% 不动
    edge_ring = (a255 > 0.0) & (a255 < 246.0)
    g_clean = np.where(edge_ring & (g > rb_max), (r + b) * 0.5, g)

    alpha[a255 < 4.0] = 0.0
    out_a = (alpha * 255.0 + 0.5).astype(np.uint8)

    return np.dstack([
        np.clip(r, 0, 255).astype(np.uint8),
        np.clip(g_clean, 0, 255).astype(np.uint8),
        np.clip(b, 0, 255).astype(np.uint8),
        out_a,
    ])


def convert_video(video_path: str, out_dir: str, name: str, num_frames: int = 8, frame_size: int = 384):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"无法读取视频: {video_path}")

    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    indices = np.linspace(0, max(0, total - 1), num_frames, dtype=int)
    frames_rgba = []

    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, bgr = cap.read()
        if ok:
            frames_rgba.append(soft_chroma_key(bgr))
    cap.release()

    if not frames_rgba:
        raise RuntimeError(f"视频无有效帧: {video_path}")

    min_x, min_y, max_x, max_y = 10**9, 10**9, 0, 0
    for rgba in frames_rgba:
        ys, xs = np.where(rgba[:, :, 3] > 24)
        if len(xs):
            min_x, max_x = min(min_x, int(xs.min())), max(max_x, int(xs.max()))
            min_y, max_y = min(min_y, int(ys.min())), max(max_y, int(ys.max()))

    pad = 10
    h0, w0 = frames_rgba[0].shape[:2]
    min_x, min_y = max(0, min_x - pad), max(0, min_y - pad)
    max_x, max_y = min(w0, max_x + pad), min(h0, max_y + pad)

    cw, ch = max(1, max_x - min_x), max(1, max_y - min_y)
    scale = min((frame_size - 16) / cw, (frame_size - 16) / ch)
    nw, nh = max(1, int(cw * scale)), max(1, int(ch * scale))

    sheet = Image.new("RGBA", (frame_size * len(frames_rgba), frame_size), (0, 0, 0, 0))
    for i, rgba in enumerate(frames_rgba):
        crop = Image.fromarray(rgba[min_y:max_y, min_x:max_x], mode="RGBA").resize(
            (nw, nh), Image.Resampling.LANCZOS
        )
        px = i * frame_size + (frame_size - nw) // 2
        py = frame_size - nh - 6
        sheet.paste(crop, (px, py), crop)

    os.makedirs(out_dir, exist_ok=True)
    png_path = os.path.join(out_dir, f"{name}.png")
    sheet.save(png_path, "PNG", optimize=True)

    meta = {
        "name": name,
        "image": f"{name}.png",
        "frameWidth": frame_size,
        "frameHeight": frame_size,
        "frameCount": len(frames_rgba),
        "anchor": {"x": 0.5, "y": 0.984},
        "colorMode": "32bit-rgba-lossless-v4",
    }
    with open(os.path.join(out_dir, f"{name}.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f"[OK] 导出 v4 无损图集: {png_path} ({os.path.getsize(png_path) // 1024} KB)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch", action="store_true", help="批量转换 assets/raw_kling 下所有 mp4")
    parser.add_argument("--video", type=str)
    parser.add_argument("--name", type=str)
    parser.add_argument("--frames", type=int, default=8)
    parser.add_argument("--size", type=int, default=384)
    parser.add_argument("--out", type=str, default="assets/sprites")
    args = parser.parse_args()

    if args.batch:
        for mp4 in sorted(glob.glob("assets/raw_kling/*.mp4")):
            stem = os.path.splitext(os.path.basename(mp4))[0]
            f_cnt = 6 if stem.endswith(("_jump", "_trip")) else 8
            convert_video(mp4, args.out, stem, num_frames=f_cnt, frame_size=args.size)
        # 若存在 turner_left.png 且无 turner_right.mp4，自动水平镜像同步更新 turner_right.png
        tl_png = os.path.join(args.out, "turner_left.png")
        tr_mp4 = os.path.join("assets/raw_kling", "turner_right.mp4")
        if os.path.exists(tl_png) and not os.path.exists(tr_mp4):
            src = Image.open(tl_png).convert("RGBA")
            fw = args.size
            cnt = src.width // fw
            dst = Image.new("RGBA", (src.width, src.height), (0, 0, 0, 0))
            for i in range(cnt):
                tile = src.crop((i * fw, 0, (i + 1) * fw, fw)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                dst.paste(tile, (i * fw, 0))
            tr_png = os.path.join(args.out, "turner_right.png")
            dst.save(tr_png, "PNG", optimize=True)
            print(f"[OK] 已同步水平镜像生成: {tr_png}")
    elif args.video and args.name:
        convert_video(args.video, args.out, args.name, args.frames, args.size)
    else:
        parser.print_help()
