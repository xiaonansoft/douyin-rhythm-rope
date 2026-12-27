"""
可灵图生视频(纯绿幕 mp4) -> 32-bit 真彩无损 RGBA 透明序列帧图集
v3 精修版：
  1. 取消 256 色 quantize，直接输出全彩无损 PNG（保留 3D 盲盒细腻肤色）
  2. 软抠像 Soft Chroma Key：整个绿色色相区（含视频底部暗绿地面阴影，HSV H 35~90 S>32 V>20）
     全部纳入背景剔除；边缘 1.5~2px 用色差连续过渡计算柔和 Alpha，不再硬二值
  3. Despill 严格限制在边缘 3px 半透明轮廓环（0 < alpha < 245），不改脸部/嘴巴/衣服内部
  4. 脚底软阴影残留块清理：底部区域的低饱和绿灰连通块一并剔除
"""
import os
import glob
import json
import argparse
import cv2
import numpy as np
from PIL import Image

# ---------------- 可调参数 ----------------
HUE_LO, HUE_HI = 35, 105     # OpenCV HSV H（0~179），含暗绿阴影色相(~53~60)
SAT_MIN = 32
VAL_MIN = 20
SOFT_BAND = 1.8              # 边缘柔和抗锯齿带宽度（px，1.5~2px）


def soft_chroma_key(frame_bgr: np.ndarray) -> np.ndarray:
    """返回 BGRA（uint8）真彩透明帧。顺序：先蒙版后去溢色，内部像素原样保留。"""
    h, w = frame_bgr.shape[:2]
    bgr_f = frame_bgr.astype(np.float32)
    b, g, r = bgr_f[:, :, 0], bgr_f[:, :, 1], bgr_f[:, :, 2]
    rb_max = np.maximum(r, b)

    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    Hc, Sc, Vc = [hsv[:, :, i].astype(np.float32) for i in range(3)]
    green_hue = (Hc >= HUE_LO) & (Hc <= HUE_HI) & (Sc > SAT_MIN) & (Vc > VAL_MIN)
    green_excess = g - rb_max                       # >0 偏绿（色差）

    # 1) 强背景种子：外部连通纯绿 + 被身体围住的闭合亮绿洞（腿缝/腋下）+ 暗绿阴影
    strong = (green_excess > 26) & (g > 80) & green_hue
    num, labels, stats, _ = cv2.connectedComponentsWithStats(strong.astype(np.uint8), connectivity=8)
    border = set(labels[0].tolist()) | set(labels[h - 1].tolist()) | set(labels[:, 0].tolist()) | set(labels[:, w - 1].tolist())
    border.discard(0)
    bg = np.zeros((h, w), np.uint8)
    for lbl in range(1, num):
        if lbl in border:
            bg[labels == lbl] = 255
        else:
            if stats[lbl, cv2.CC_STAT_AREA] > 180 and green_excess[labels == lbl].mean() > 55:
                bg[labels == lbl] = 255
    bg[green_hue & (green_excess > 14)] = 255      # 暗绿地面阴影

    # 2) 底部区域：低饱和绿灰影（鞋底倒角/软阴影）连通块
    band_y = int(h * 0.86)
    hb, sb, vb = hsv[band_y:, :, 0], hsv[band_y:, :, 1], hsv[band_y:, :, 2]
    bottom_greenish = ((hb >= 28) & (hb <= 110) & (sb > 28) & (vb > 18) & (green_excess[band_y:] > 8)).astype(np.uint8)
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(bottom_greenish, connectivity=8)
    bh, bw = bottom_greenish.shape
    for lbl in range(1, n2):
        x0, yy0 = st2[lbl, cv2.CC_STAT_LEFT], st2[lbl, cv2.CC_STAT_TOP]
        ww, hh = st2[lbl, cv2.CC_STAT_WIDTH], st2[lbl, cv2.CC_STAT_HEIGHT]
        area2 = st2[lbl, cv2.CC_STAT_AREA]
        touches = x0 <= 2 or yy0 + hh >= bh - 2 or x0 + ww >= bw - 2
        if area2 > 60 and (touches or area2 > 200):
            bg[band_y:][lab2 == lbl] = 255
    # 鞋底最底 3px 残留的绿灰半透明边：若其色相偏绿且饱和不低 → 直接归背景
    tail = np.zeros((h, w), bool)
    tail[h - 40:, :] = True
    tail &= ((Hc >= 35) & (Hc <= 110) & (Sc > 26) & (Vc > 18) & (green_excess > 6))
    bg[tail] = 255

    bg = cv2.morphologyEx(bg, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    bg = cv2.dilate(bg, np.ones((3, 3), np.uint8), iterations=1)   # 1px 内收盖住绿边

    # 3) 软 Alpha：在未去溢色的原像素上，按绿度连续过渡（高斯羽化 + 色差调制）
    greenscore = np.clip(green_excess / 90.0, 0, 1)
    seed = bg.astype(np.float32) / 255.0
    blur = cv2.GaussianBlur(seed, (0, 0), SOFT_BAND)             # 0..1 背景概率（~1.8px 羽化）
    alpha = 1.0 - blur
    far_edge = (blur > 0.02) & (blur < 0.98)
    alpha = np.where(far_edge, np.clip(1.0 - blur * np.clip(0.7 + greenscore * 0.6, 0, 1.1), 0, 1), alpha)
    alpha[seed > 0.5] = 0.0
    alpha = np.clip(alpha, 0, 1)
    a255 = alpha * 255.0

    # 4) Despill：仅对边缘 3px 半透明轮廓环（0 < alpha < 245）做去绿，绝不改内部不透明像素
    edge_ring = (a255 > 0) & (a255 < 245)
    ring = cv2.dilate(edge_ring.astype(np.uint8), np.ones((7, 7), np.uint8), iterations=1).astype(bool) & edge_ring
    g_clean = g.copy()
    rb_avg = (r + b) * 0.5
    g_clean = np.where(ring & (g > rb_avg), rb_avg, g_clean)

    # 5) 极小半透明噪点归零
    alpha[a255 < 3.0] = 0.0
    out_a = (alpha * 255.0 + 0.5).astype(np.uint8)
    return np.dstack([bgr_f[:, :, 0].astype(np.uint8), np.clip(g_clean, 0, 255).astype(np.uint8),
                      bgr_f[:, :, 2].astype(np.uint8), out_a])


def _fix_bgra_order(rgba: np.ndarray) -> np.ndarray:
    """本函数输出 BGRA；PIL 需要 RGBA → 这里统一做一次通道交换"""
    return cv2.cvtColor(rgba, cv2.COLOR_BGRA2RGBA) if False else np.dstack([rgba[:, :, 2], rgba[:, :, 1], rgba[:, :, 0], rgba[:, :, 3]])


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
            frames_rgba.append(_fix_bgra_order(soft_chroma_key(bgr)))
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
    # 直接输出 32-bit 真彩无损 RGBA（不量化）
    sheet.save(png_path, "PNG", optimize=True)

    meta = {
        "name": name,
        "image": f"{name}.png",
        "frameWidth": frame_size,
        "frameHeight": frame_size,
        "frameCount": len(frames_rgba),
        "anchor": {"x": 0.5, "y": 0.984},
        "colorMode": "32bit-rgba-lossless",
    }
    with open(os.path.join(out_dir, f"{name}.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f"[OK] 导出无损图集: {png_path} ({os.path.getsize(png_path) // 1024} KB)")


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
