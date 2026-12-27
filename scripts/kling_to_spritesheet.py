#!/usr/bin/env python3
"""
可灵 AI 绿幕视频 -> 透明游戏序列帧图集 (SpriteSheet PNG + JSON) 自动化处理脚本

功能：
1. 均匀抽帧（支持指定起止时间段，截取动作最丝滑的循环片段）
2. HSV 绿幕抠像 + 边缘柔化 + 绿边溢色抑制 (Despill)
3. 整个动作片段计算“联合非透明包围盒”，保证角色在序列帧中绝不左右乱抖
4. 统一底部居中对齐（锚点 x=0.5, y=0.985），方便引擎按脚底精准贴地
5. 支持单文件模式与 --batch 批量扫描 assets/raw_kling/ 模式

用法示例：
  python scripts/kling_to_spritesheet.py --video assets/raw_kling/hero_jump.mp4 --name hero_jump --frames 6
  python scripts/kling_to_spritesheet.py --batch
"""

import os
import json
import argparse
import cv2
import numpy as np
from PIL import Image


DEFAULT_SPECS = {
    "hero_idle": {"frames": 8, "size": 512},
    "hero_jump": {"frames": 6, "size": 512},
    "hero_double": {"frames": 8, "size": 512},
    "hero_trip": {"frames": 6, "size": 512},
    "turner_left": {"frames": 8, "size": 512},
    "turner_right": {"frames": 8, "size": 512},
}


def remove_green_screen(
    frame_bgr: np.ndarray,
    hue_low: int = 35,
    hue_high: int = 85,
    sat_min: int = 45,
    val_min: int = 45,
    erode_px: int = 1,
) -> np.ndarray:
    """将 BGR 帧转为带透明通道 RGBA，去除绿幕并抑制边缘绿溢色(Despill)"""
    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    lower_green = np.array([hue_low, sat_min, val_min])
    upper_green = np.array([hue_high, 255, 255])

    bg_mask = cv2.inRange(hsv, lower_green, upper_green)

    # 轻微膨胀背景遮罩（相当于轻微收缩前景边缘 1px），有效清除外圈绿边
    if erode_px > 0:
        kernel = np.ones((erode_px * 2 + 1, erode_px * 2 + 1), np.uint8)
        bg_mask = cv2.dilate(bg_mask, kernel, iterations=1)

    bg_mask = cv2.GaussianBlur(bg_mask, (3, 3), 0)
    alpha = 255 - bg_mask

    b, g, r = cv2.split(frame_bgr)
    # 溢色抑制：边缘及偏绿高光区域，将绿色通道钳制在红蓝通道最大值附近
    rb_max = np.maximum(r, b)
    edge_zone = (alpha > 0) & (alpha < 252)
    g_despill = np.where((g > rb_max) & edge_zone, rb_max, g)
    # 对轻微沾绿的内部反光做温和抑制
    excess_green = g.astype(np.int16) - rb_max.astype(np.int16)
    g_despill = np.where((excess_green > 25) & (alpha >= 252), np.clip(rb_max.astype(np.int16) + 20, 0, 255).astype(np.uint8), g_despill)

    rgba = cv2.merge([r, g_despill, b, alpha])
    return rgba


def video_to_spritesheet(
    video_path: str,
    out_dir: str,
    name: str,
    num_frames: int = 8,
    frame_size: int = 512,
    start_sec: float = 0.0,
    end_sec: float = None,
    hue_low: int = 35,
    hue_high: int = 85,
    sat_min: int = 45,
    val_min: int = 45,
    erode_px: int = 1,
):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"无法打开视频: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    start_idx = max(0, int(start_sec * fps))
    end_idx = int(end_sec * fps) if end_sec is not None else total_frames - 1
    end_idx = min(max(start_idx + 1, end_idx), total_frames - 1)

    indices = np.linspace(start_idx, end_idx, num_frames, dtype=int)
    raw_rgba_frames = []

    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ret, frame = cap.read()
        if not ret:
            continue
        raw_rgba_frames.append(
            remove_green_screen(frame, hue_low, hue_high, sat_min, val_min, erode_px)
        )
    cap.release()

    if not raw_rgba_frames:
        raise RuntimeError(f"未从视频提取到有效帧: {video_path}")

    # 计算联合非透明包围盒，确保动作连贯无抖动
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
        raise RuntimeError(f"绿幕抠图后未检测到前景人物，请调整 HSV 阈值: {video_path}")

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
        cropped = rgba[min_y:max_y, min_x:max_x]
        pil_img = Image.fromarray(cropped, mode="RGBA").resize((new_w, new_h), Image.Resampling.LANCZOS)
        # 水平居中，脚底紧贴 frame_size - 8
        paste_x = i * frame_size + (frame_size - new_w) // 2
        paste_y = frame_size - new_h - 8
        sheet.paste(pil_img, (paste_x, paste_y), pil_img)

    os.makedirs(out_dir, exist_ok=True)
    png_path = os.path.join(out_dir, f"{name}.png")
    meta_path = os.path.join(out_dir, f"{name}.json")
    sheet.save(png_path, "PNG", optimize=True)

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

    print(f"[OK] {name}: {png_path} ({len(raw_rgba_frames)} 帧, 单帧 {frame_size}x{frame_size})")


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
            hue_low=args.hue_low,
            hue_high=args.hue_high,
            sat_min=args.sat_min,
            val_min=args.val_min,
            erode_px=args.erode,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="将可灵 AI 绿幕视频转为透明游戏序列帧图集")
    parser.add_argument("--batch", action="store_true", help="批量处理 assets/raw_kling/ 下的所有视频")
    parser.add_argument("--raw-dir", default="assets/raw_kling", help="批量模式的原始视频目录")
    parser.add_argument("--video", help="单文件模式：输入视频路径")
    parser.add_argument("--out", default="assets/sprites", help="输出目录")
    parser.add_argument("--name", help="单文件模式：输出资源名（如 hero_jump）")
    parser.add_argument("--frames", type=int, default=8, help="抽帧数量")
    parser.add_argument("--size", type=int, default=512, help="单帧正方形尺寸")
    parser.add_argument("--start", type=float, default=0.0, help="截取起始秒数")
    parser.add_argument("--end", type=float, default=None, help="截取结束秒数")
    parser.add_argument("--hue-low", type=int, default=35, help="绿幕色相下限 (HSV)")
    parser.add_argument("--hue-high", type=int, default=85, help="绿幕色相上限 (HSV)")
    parser.add_argument("--sat-min", type=int, default=45, help="绿幕饱和度下限")
    parser.add_argument("--val-min", type=int, default=45, help="绿幕明度下限")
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
            hue_low=args.hue_low,
            hue_high=args.hue_high,
            sat_min=args.sat_min,
            val_min=args.val_min,
            erode_px=args.erode,
        )
    else:
        parser.print_help()
