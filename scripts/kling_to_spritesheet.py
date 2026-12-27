#!/usr/bin/env python3
"""
可灵 AI 绿幕视频 -> 透明游戏序列帧图集 (SpriteSheet PNG + JSON) 自动化处理脚本  v2

升级要点（解决深色衣物被抠穿洞 / 绿边残留 / 序号体积过大）：
1. 两步法抠像，不再用全局低阈值 HSV 直接挖空整张图：
   a) 高置信「纯绿像素」判定：G > 100 且 G - max(R, B) > 35
   b) 只剔除「与图像四边连通的背景」+ 双腿/手臂之间面积够大的高纯度亮绿闭合区；
      人物身体*内部*的深色衣物（沾绿光的裤子、鞋子）保持不透明，不会被抠出洞。
2. 边缘处理：1~2px alpha 羽化 + 去绿溢色（Despill）+ 去绿边溢色溢出。
3. 默认单帧 384x384，PNG 体积压缩（默认 optimize + 必要时调色板量化），保证多角色总包体 < 50MiB。
4. 可选 --use-rembg（若本机装了 rembg 库则优先用它出蒙版，失败自动回退两步法）。

用法示例：
  python scripts/kling_to_spritesheet.py --video assets/raw_kling/hero_jump.mp4 --name hero_jump --frames 6
  python scripts/kling_to_spritesheet.py --batch
  python scripts/kling_to_spritesheet.py --video hero.mp4 --name hero_jump --use-rembg
"""

import os
import json
import argparse
import cv2
import numpy as np
from PIL import Image


DEFAULT_SPECS = {
    "hero_idle": {"frames": 8, "size": 384},
    "hero_jump": {"frames": 6, "size": 384},
    "hero_double": {"frames": 8, "size": 384},
    "hero_trip": {"frames": 6, "size": 384},
    "turner_left": {"frames": 8, "size": 384},
    "turner_right": {"frames": 8, "size": 384},
}

DEFAULT_SIZE = 384


# ──────────────────────────────────────────────────────────────
#  抠像核心
# ──────────────────────────────────────────────────────────────

def _high_conf_green(bgr: np.ndarray, green_min: int = 100, diff_min: int = 35) -> np.ndarray:
    """高置信纯绿像素（uint8 0/255）：G 明显高于 R、B 的亮绿。"""
    b, g, r = cv2.split(bgr.astype(np.int16))
    rb_max = np.maximum(r, b)
    mask = (g > green_min) & ((g - rb_max) > diff_min)
    return (mask.astype(np.uint8)) * 255


def _border_connected(mask: np.ndarray) -> np.ndarray:
    """只保留与图像四条边界连通的 mask 区域（背景）。"""
    h, w = mask.shape[:2]
    num, labels = cv2.connectedComponents(mask, connectivity=8)
    if num <= 1:
        return np.zeros_like(mask)
    border_labels = set()
    border_labels.update(labels[0, :].tolist())
    border_labels.update(labels[h - 1, :].tolist())
    border_labels.update(labels[:, 0].tolist())
    border_labels.update(labels[:, w - 1].tolist())
    border_labels.discard(0)
    out = np.zeros_like(mask)
    for lb in border_labels:
        out[labels == lb] = 255
    return out


def _bright_enclosed_green(bgr: np.ndarray, min_area: int, harsh: bool = True) -> np.ndarray:
    """双腿/手臂之间被人物围住的亮绿闭合区（面积达标才剔除，避免把裤子高光当背景）。"""
    b, g, r = cv2.split(bgr.astype(np.int16))
    rb = np.maximum(r, b)
    if harsh:
        # 比一般判定更严格：非常纯的亮绿（#00FF00 附近的背景）
        m = ((g > 140) & ((g - rb) > 80)).astype(np.uint8) * 255
    else:
        m = _high_conf_green(bgr, 120, 50)
    num, labels, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    out = np.zeros_like(m)
    for i in range(1, num):
        if stats[i, cv2.CC_STAT_AREA] >= min_area:
            out[labels == i] = 255
    return out


def remove_green_screen(
    frame_bgr: np.ndarray,
    hue_low: int = 35,       # 保留兼容旧参数（v2 中实际不使用 HSV 全局阈值）
    hue_high: int = 85,
    sat_min: int = 45,
    val_min: int = 45,
    erode_px: int = 1,
    green_min: int = 100,
    diff_min: int = 35,
    min_island_area: int = 480,
    feather_px: int = 2,
) -> np.ndarray:
    """将 BGR 帧转为 BGRA（OpenCV 通道顺序）。

    两步法：
      1) 高置信纯绿像素
      2) 只剔除「边界连通背景」+「围住的高纯度亮绿闭合区」
    人物内部深色衣物（沾了环境绿光）绝不会被挖洞。
    """
    h, w = frame_bgr.shape[:2]
    green = _high_conf_green(frame_bgr, green_min, diff_min)

    # 1) 亮绿闭合区（腿缝/臂弯）：只有面积达到阈值才当作背景，且必须是极高纯度亮绿
    enclosed = _bright_enclosed_green(frame_bgr, min_island_area, harsh=True)

    # 2) 与边界连通的绿幕（真正的外部背景）
    border = _border_connected(green)

    bg_mask = cv2.bitwise_or(border, enclosed)

    # 3) 边缘收缩（去绿边）：仅对与背景交界处做 1~2px 腐蚀，不用全局膨胀
    if erode_px > 0:
        kernel = np.ones((3, 3), np.uint8)
        bg_mask = cv2.morphologyEx(bg_mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))  # 弥合背景内的小缝
        bg_mask = cv2.dilate(bg_mask, kernel, iterations=erode_px)

    # 4) 羽化 alpha 边缘 1~2px
    if feather_px > 0:
        k = feather_px * 2 + 1
        alpha = 255 - cv2.GaussianBlur(bg_mask, (k, k), 0)
    else:
        alpha = 255 - bg_mask

    # 5) Despill：绿通道不得高于 max(R,B)，边缘区压低绿溢色
    b, g, r = cv2.split(frame_bgr.astype(np.int16))
    rb_max = np.maximum(r, b)
    edge_zone = (alpha > 0) & (alpha < 252)
    excess = g - rb_max
    g_new = g.copy()
    # 边缘 & 内部偏绿高光：把 G 压到不超过 rb_max + 少量容差
    g_new = np.where(edge_zone & (excess > 0), rb_max + np.round(excess * 0.1), g_new)
    g_new = np.where((~edge_zone) & (alpha >= 252) & (excess > 28), rb_max + 24, g_new)
    g_new = np.clip(g_new, 0, 255).astype(np.uint8)

    out = cv2.merge([b.astype(np.uint8), g_new, r.astype(np.uint8), alpha.astype(np.uint8)])
    return out


def _rembg_cutout(frame_bgr: np.ndarray):
    """可选：使用 rembg 直接得到 alpha 蒙版。失败返回 None。"""
    try:
        from rembg import remove  # type: ignore
        from PIL import Image as _Image
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        res = remove(_Image.fromarray(rgb))
        alpha = np.array(res)[:, :, 3]
        # 非绿幕区域保留原像素 + rembg alpha，再套用 despill
        b, g, r = cv2.split(frame_bgr.astype(np.int16))
        rb = np.maximum(r, b)
        excess = g - rb
        a = alpha.astype(np.float32) / 255.0
        edge_zone = (alpha > 0) & (alpha < 252)
        g_new = np.where(edge_zone & (excess > 0), rb + excess * 0.1, g).astype(np.uint8)
        return cv2.merge([b.astype(np.uint8), g_new, r.astype(np.uint8), np.clip(alpha, 0, 255).astype(np.uint8)])
    except Exception:
        return None


# ──────────────────────────────────────────────────────────────
#  图集生成
# ──────────────────────────────────────────────────────────────

def _compress_png(pil_img: Image.Image, png_path: str):
    """保存 PNG：先 optimize 压缩；体积仍过大且画质允许时做量化。"""
    pil_img.save(png_path, "PNG", optimize=True)
    size = os.path.getsize(png_path)
    # 单张图集目标 < 8MB（六组 < 48MB）
    if size > 8 * 1024 * 1024:
        q = pil_img.quantize(colors=256, method=Image.MEDIANCUT).convert("RGBA")
        q.save(png_path, "PNG", optimize=True)


def video_to_spritesheet(
    video_path: str,
    out_dir: str,
    name: str,
    num_frames: int = 8,
    frame_size: int = DEFAULT_SIZE,
    start_sec: float = 0.0,
    end_sec: float = None,
    use_rembg: bool = False,
    **kw,
):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"无法打开视频: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    start_idx = max(0, int(start_sec * fps))
    end_idx = int(end_sec * fps) if end_sec is not None else total_frames - 1
    end_idx = min(max(start_idx + 1, end_idx), max(total_frames - 1, 1))

    indices = np.linspace(start_idx, end_idx, num_frames, dtype=int)
    raw_rgba_frames = []

    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ret, frame = cap.read()
        if not ret:
            continue
        rgba = None
        if use_rembg:
            rgba = _rembg_cutout(frame)
        if rgba is None:
            rgba = remove_green_screen(frame, **kw)
        raw_rgba_frames.append(rgba)
    cap.release()

    if not raw_rgba_frames:
        raise RuntimeError(f"未从视频提取到有效帧: {video_path}")

    # 联合非透明包围盒（保持整段动作连贯不抖）
    min_x, min_y = 10**9, 10**9
    max_x, max_y = 0, 0
    for rgba in raw_rgba_frames:
        ys, xs = np.where(rgba[:, :, 3] > 24)
        if len(xs) == 0:
            continue
        min_x = min(min_x, int(xs.min()))
        max_x = max(max_x, int(xs.max()))
        min_y = min(min_y, int(ys.min()))
        max_y = max(max_y, int(ys.max()))

    if max_x <= min_x or max_y <= min_y:
        raise RuntimeError(f"绿幕抠图后未检测到前景人物，请调整阈值参数: {video_path}")

    pad = 12
    h_orig, w_orig = raw_rgba_frames[0].shape[:2]
    min_x = max(0, min_x - pad)
    min_y = max(0, min_y - pad)
    max_x = min(w_orig, max_x + pad)
    max_y = min(h_orig, max_y + pad)

    crop_w = max_x - min_x
    crop_h = max_y - min_y
    usable = frame_size - 16
    scale = min(usable / crop_w, usable / crop_h)
    new_w, new_h = max(1, int(crop_w * scale)), max(1, int(crop_h * scale))

    sheet = Image.new("RGBA", (frame_size * len(raw_rgba_frames), frame_size), (0, 0, 0, 0))

    for i, rgba in enumerate(raw_rgba_frames):
        cropped = cv2.cvtColor(rgba[min_y:max_y, min_x:max_x], cv2.COLOR_BGRA2RGBA)
        pil_img = Image.fromarray(cropped, mode="RGBA").resize((new_w, new_h), Image.Resampling.LANCZOS)
        paste_x = i * frame_size + (frame_size - new_w) // 2
        paste_y = frame_size - new_h - 8
        sheet.paste(pil_img, (paste_x, paste_y), pil_img)

    os.makedirs(out_dir, exist_ok=True)
    png_path = os.path.join(out_dir, f"{name}.png")
    meta_path = os.path.join(out_dir, f"{name}.json")
    _compress_png(sheet, png_path)

    meta = {
        "name": name,
        "image": f"{name}.png",
        "frameWidth": frame_size,
        "frameHeight": frame_size,
        "frameCount": len(raw_rgba_frames),
        "anchor": {"x": 0.5, "y": round((frame_size - 8) / frame_size, 4)},
        "sourceVideo": os.path.basename(video_path),
    }
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

    print(f"[OK] {name}: {png_path} ({len(raw_rgba_frames)} 帧, 单帧 {frame_size}x{frame_size}, {os.path.getsize(png_path)//1024} KB)")


def run_batch(raw_dir: str, out_dir: str, args):
    if not os.path.isdir(raw_dir):
        print(f"[WARN] 目录不存在: {raw_dir}")
        return
    videos = [f for f in sorted(os.listdir(raw_dir)) if f.lower().endswith((".mp4", ".mov", ".webm"))]
    if not videos:
        print(f"[INFO] {raw_dir} 中暂无视频文件。请放入 hero_idle.mp4 / hero_jump.mp4 等文件后重试。")
        return
    for filename in videos:
        name = os.path.splitext(filename)[0]
        spec = DEFAULT_SPECS.get(name, {"frames": args.frames, "size": args.size})
        video_to_spritesheet(
            video_path=os.path.join(raw_dir, filename),
            out_dir=out_dir,
            name=name,
            num_frames=spec["frames"],
            frame_size=spec["size"],
            start_sec=args.start,
            end_sec=args.end,
            use_rembg=args.use_rembg,
            hue_low=args.hue_low,
            hue_high=args.hue_high,
            sat_min=args.sat_min,
            val_min=args.val_min,
            erode_px=args.erode,
            green_min=args.green_min,
            diff_min=args.diff_min,
            min_island_area=args.min_island_area,
            feather_px=args.feather_px,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="将可灵 AI 绿幕视频转为透明游戏序列帧图集（v2 两步法抠像）")
    parser.add_argument("--batch", action="store_true", help="批量处理 assets/raw_kling/ 下的所有视频")
    parser.add_argument("--raw-dir", default="assets/raw_kling", help="批量模式的原始视频目录")
    parser.add_argument("--video", help="单文件模式：输入视频路径")
    parser.add_argument("--out", default="assets/sprites", help="输出目录")
    parser.add_argument("--name", help="单文件模式：输出资源名（如 hero_jump）")
    parser.add_argument("--frames", type=int, default=8, help="抽帧数量")
    parser.add_argument("--size", type=int, default=DEFAULT_SIZE, help="单帧正方形尺寸（默认 384）")
    parser.add_argument("--start", type=float, default=0.0, help="截取起始秒数")
    parser.add_argument("--end", type=float, default=None, help="截取结束秒数")
    parser.add_argument("--use-rembg", action="store_true", help="优先使用 rembg 库抠像（失败自动回退两步法）")
    parser.add_argument("--green-min", type=int, default=100, help="高置信纯绿判定：G 下限")
    parser.add_argument("--diff-min", type=int, default=35, help="高置信纯绿判定：G - max(R,B) 下限")
    parser.add_argument("--min-island-area", type=int, default=480, help="围住的亮绿闭合区最小面积（px）")
    parser.add_argument("--feather-px", type=int, default=2, help="alpha 边缘羽化像素")
    # 兼容旧参数
    parser.add_argument("--hue-low", type=int, default=35)
    parser.add_argument("--hue-high", type=int, default=85)
    parser.add_argument("--sat-min", type=int, default=45)
    parser.add_argument("--val-min", type=int, default=45)
    parser.add_argument("--erode", type=int, default=1, help="前景边缘收缩像素(去绿边)")
    args = parser.parse_args()

    if args.batch:
        run_batch(args.raw_dir, args.out, args)
    elif args.video and args.name:
        video_to_spritesheet(
            video_path=args.video,
            out_dir=args.out,
            name=args.name,
            num_frames=args.frames,
            frame_size=args.size,
            start_sec=args.start,
            end_sec=args.end,
            use_rembg=args.use_rembg,
            hue_low=args.hue_low,
            hue_high=args.hue_high,
            sat_min=args.sat_min,
            val_min=args.val_min,
            erode_px=args.erode,
            green_min=args.green_min,
            diff_min=args.diff_min,
            min_island_area=args.min_island_area,
            feather_px=args.feather_px,
        )
    else:
        parser.print_help()
