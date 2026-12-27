import os
import glob
import json
import argparse
import cv2
import numpy as np
from PIL import Image


def remove_green_floodfill(frame_bgr: np.ndarray) -> np.ndarray:
    """外边界连通域绿幕剥离：彻底保护角色身体内部深色/中性色衣物不被误抠穿孔"""
    h, w = frame_bgr.shape[:2]
    b, g, r = cv2.split(frame_bgr)
    b_i, g_i, r_i = b.astype(np.int16), g.astype(np.int16), r.astype(np.int16)

    # 1. 高置信纯绿像素候选：(G 明显高于 R 与 B)
    rb_max = np.maximum(r_i, b_i)
    green_cand = ((g_i > 85) & ((g_i - rb_max) > 28)).astype(np.uint8)

    # 2. 连通域分析：仅剥离与画布四条边界相连的外部背景绿幕，以及面积 > 180px 的高亮闭合绿洞（如双腿/腋下缝隙）
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(green_cand, connectivity=8)
    border_labels = set(labels[0, :]) | set(labels[h - 1, :]) | set(labels[:, 0]) | set(labels[:, w - 1])
    border_labels.discard(0)

    bg_mask = np.zeros((h, w), dtype=np.uint8)
    for lbl in range(1, num_labels):
        if lbl in border_labels:
            bg_mask[labels == lbl] = 255
        else:
            # 腋下或双腿之间的纯亮绿闭合孔洞
            area = stats[lbl, cv2.CC_STAT_AREA]
            if area > 180:
                region_g_diff = (g_i - rb_max)[labels == lbl].mean()
                if region_g_diff > 55:
                    bg_mask[labels == lbl] = 255

    # 3. 边缘 1px 轻度腐蚀 + 高斯羽化消除白边/绿锯齿
    kernel = np.ones((3, 3), np.uint8)
    bg_mask = cv2.dilate(bg_mask, kernel, iterations=1)
    alpha = 255 - cv2.GaussianBlur(bg_mask, (3, 3), 0)

    # 4. 边缘去绿溢色 (Despill)：抑制半透明边缘的绿光反射
    edge_zone = (alpha > 0) & (alpha < 252)
    g_clean = g.copy()
    rb_avg = ((r_i + b_i) // 2).astype(np.uint8)
    g_clean = np.where(edge_zone & (g > rb_max), rb_avg, g_clean)

    return cv2.merge([r, g_clean, b, alpha])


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
            frames_rgba.append(remove_green_floodfill(bgr))
    cap.release()

    if not frames_rgba:
        raise RuntimeError(f"视频无有效帧: {video_path}")

    # 联合包围盒裁切，锁死角色脚底基准线不抖动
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
    nw, nh = int(cw * scale), int(ch * scale)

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
    # RGBA 256 色自适应量化，大幅压缩抖音小站包体
    quantized = sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    quantized.save(png_path, "PNG", optimize=True)

    meta = {
        "name": name,
        "image": f"{name}.png",
        "frameWidth": frame_size,
        "frameHeight": frame_size,
        "frameCount": len(frames_rgba),
        "anchor": {"x": 0.5, "y": 0.984},
    }
    with open(os.path.join(out_dir, f"{name}.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f"[OK] 导出优化图集: {png_path} ({os.path.getsize(png_path) // 1024} KB)")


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
    else:
        convert_video(args.video, args.out, args.name, args.frames, args.size)
