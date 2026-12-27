#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《节奏跳绳王 Rhythm Rope》离线街机音频生成器
================================================
用 numpy/scipy 合成全部音色，再由 ffmpeg 编码为 128kbps / 44100Hz 静态 MP3。
零运行时合成：小站里只放静态 MP3（dy.createInnerAudioContext + 多实例轮询池播放）。

用法:
    python3 scripts/build_arcade_audio.py [--out assets/audio] [--only bgm|sfx|all]

规则:
  - 若输出目录里已经有外部放入的同名 bgm_*.mp3（例如 AI 生成的曲目），默认保留不覆盖；
    传 --force 才会重新合成覆盖。
  - 全部文件控制在 1.8 MiB 以内；bgm_groove 约 21.8s（无缝循环），bgm_fever 11s。
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import wave

import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
TARGET_TOTAL = int(1.8 * 1024 * 1024)


# ────────────────────────── 基础工具 ──────────────────────────
def midi(m):
    """MIDI 音高 -> Hz"""
    return 440.0 * (2.0 ** ((m - 69) / 12.0))


NOTE = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}


def f(name):
    """'F4' / 'G#3' -> Hz"""
    if len(name) == 2:
        return midi(NOTE[name[0]] + 12 * (int(name[1]) + 1))
    return midi(NOTE[name[:2]] + 12 * (int(name[2]) + 1))


def t_arr(dur):
    return np.arange(int(round(dur * SR)), dtype=np.float64) / SR


def env_ad(t, attack=0.005, decay=0.25, curve=0.0):
    """attack-release 包络；decay 为指数衰减时间常数"""
    a = np.clip(t / max(attack, 1e-5), 0, 1)
    d = np.exp(-np.maximum(t - attack, 0) / max(decay, 1e-5))
    return a * d


def env_adsr(t, dur, a=0.01, d=0.08, s=0.6, r=0.12):
    """标准 ADSR，dur 后 release"""
    e = np.zeros_like(t)
    att = t < a
    e[att] = t[att] / max(a, 1e-5)
    dec = (t >= a) & (t < a + d)
    e[dec] = 1.0 - (1.0 - s) * (t[dec] - a) / max(d, 1e-5)
    hold = (t >= a + d) & (t < dur)
    e[hold] = s
    rel = t >= dur
    e[rel] = s * np.clip(1.0 - (t[rel] - dur) / max(r, 1e-5), 0, 1)
    return e


def freq_curve(freq, n, sr=SR):
    if np.isscalar(freq):
        return np.full(n, float(freq))
    freq = np.asarray(freq, dtype=np.float64)
    if len(freq) != n:
        x = np.linspace(0, 1, len(freq))
        freq = np.interp(np.linspace(0, 1, n), x, freq)
    return freq


def saw(freq, n, sr=SR, phase=0.0):
    """有限谐波锯齿波（带限）"""
    fr = freq_curve(freq, n, sr)
    ph = np.cumsum(fr / sr) + phase
    out = np.zeros(n)
    # 最多 24 个谐波，随频率上限收窄避免混叠
    kmax = max(1, int(min(24, (sr * 0.45) / max(fr.max(), 1e-6))))
    for k in range(1, kmax + 1):
        out += np.sin(2 * np.pi * k * ph) / k
    return out * (2 / np.pi)


def square(freq, n, sr=SR, pw=0.5):
    fr = freq_curve(freq, n, sr)
    ph = np.cumsum(fr / sr)
    out = np.zeros(n)
    kmax = max(1, int(min(18, (sr * 0.45) / max(fr.max(), 1e-6))))
    for k in range(1, kmax + 1):
        if k % 2 == 0:
            continue  # 方波只含奇次谐波
        out += np.sin(2 * np.pi * k * ph) / k
    return out * (4 / np.pi)


def triangle(freq, n, sr=SR, phase=0.0):
    fr = freq_curve(freq, n, sr)
    ph = np.cumsum(fr / sr) + phase
    out = np.zeros(n)
    kmax = max(1, int(min(16, (sr * 0.45) / max(fr.max(), 1e-6))))
    for i, k in enumerate(range(1, kmax + 1, 2)):
        sign = 1 if i % 2 == 0 else -1
        out += sign * np.sin(2 * np.pi * k * ph) / (k * k)
    return out * (8 / (np.pi ** 2))


def bp_filter(x, lo, hi, order=2):
    sos = butter(order, [max(20, lo) / (SR / 2), min(SR / 2 - 100, hi) / (SR / 2)], btype='band', output='sos')
    return sosfilt(sos, x)


def hp_filter(x, fc, order=2):
    sos = butter(order, fc / (SR / 2), btype='high', output='sos')
    return sosfilt(sos, x)


def lp_filter(x, fc, order=2):
    sos = butter(order, min(SR / 2 - 100, fc) / (SR / 2), btype='low', output='sos')
    return sosfilt(sos, x)


def soft_clip(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive) if drive else x


def normalise(x, peak=0.92):
    m = np.max(np.abs(x)) or 1.0
    return x * (peak / m)


def mix_into(buf, start_sec, x, gain=1.0):
    s = int(round(start_sec * SR))
    if s >= len(buf):
        return
    e = min(len(buf), s + len(x))
    buf[s:e] += x[: e - s] * gain


def reverb_tail(x, decay=0.25, length=0.6, mix=0.18):
    """简单反馈延迟混响（3 条梳状 + 轻微扩散，开销小）"""
    n = len(x) + int(length * SR)
    out = np.zeros(n)
    out[: len(x)] = x
    outs = np.zeros(n)
    src = np.zeros(n)
    src[: len(x)] = x
    for d_ms, g in ((29, decay * 0.7), (37, decay * 0.55), (53, decay * 0.45)):
        d = int(d_ms * SR / 1000)
        if d >= n:
            continue
        buf = np.zeros(n)
        buf[d:] = src[: n - d] * g
        for _ in range(3):
            buf[d:] += buf[: n - d] * (g * 0.5)
        outs += buf
    out += outs * mix
    return out


def write_wav(path, x):
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = np.clip(x, -1, 1)
    pcm = (x * 32767.0).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def encode_mp3(wav_path, mp3_path, bitrate='128k'):
    """ffmpeg 编码静态 MP3, 44100Hz"""
    ffmpeg = shutil.which('ffmpeg') or os.path.expanduser('~/.local/bin/ffmpeg')
    cmd = [ffmpeg, '-y', '-loglevel', 'error', '-i', wav_path,
           '-ar', str(SR), '-ac', '2', '-b:a', bitrate, '-map_metadata', '-1', mp3_path]
    subprocess.run(cmd, check=True)


def seam_loop(x, tail_sec=0.55, loop_sec=None):
    """
    无缝循环处理：把曲尾的 tail_sec 段与曲首做等功率交叉淡化，
    使输出长度 = loop 长度，接缝处首尾能量与相位连续，避免循环爆音。
    """
    n = len(x)
    tail_n = int(tail_sec * SR)
    if loop_sec is None:
        loop_n = n - tail_n
    else:
        loop_n = int(loop_sec * SR)
    head = x[:loop_n].copy()
    tail = x[loop_n: loop_n + tail_n].copy()
    if len(tail) < tail_n:
        tail = np.pad(tail, (0, tail_n - len(tail)))
    t = np.linspace(0, 1, tail_n)
    # 等功率交叉淡化
    w_in = np.sin(t * np.pi / 2)
    w_out = np.cos(t * np.pi / 2)
    head[:tail_n] = head[:tail_n] * w_in + tail * w_out
    # 尾部补一点点淡出余量，避免接缝处最后一个采样突变
    fade = int(0.004 * SR)
    head[-fade:] *= np.linspace(1, 0, fade)
    head[:fade] *= np.linspace(0, 1, fade) ** 0.5
    return head


# ────────────────────────── 音色乐器 ──────────────────────────
def kick(freq_start=150, freq_end=48, dur=0.32, decay=0.12, drive=1.6):
    t = t_arr(dur)
    fr = freq_end + (freq_start - freq_end) * np.exp(-t / 0.028)
    body = np.sin(2 * np.pi * np.cumsum(fr / SR)) * env_ad(t, 0.0015, decay)
    click = np.random.default_rng(1).standard_normal(len(t)) * env_ad(t, 0.0005, 0.004) * 0.25
    click = hp_filter(click, 1500)
    return soft_clip((body + click) * 0.9, drive) * env_ad(t, 0.0005, decay * 1.2)


def snare(dur=0.22, decay=0.075, seed=2):
    t = t_arr(dur)
    rng = np.random.default_rng(seed)
    nz = rng.standard_normal(len(t))
    nz = bp_filter(nz, 1200, 5200) * env_ad(t, 0.001, decay)
    tone = np.sin(2 * np.pi * 185 * t) * env_ad(t, 0.001, 0.035) * 0.45
    return nz + tone


def clap(dur=0.18, seed=3):
    t = t_arr(dur)
    rng = np.random.default_rng(seed)
    nz = bp_filter(rng.standard_normal(len(t)), 900, 2600)
    env = np.zeros(len(t))
    for d in (0.0, 0.012, 0.024, 0.036):
        env += np.where(t >= d, np.exp(-(t - d) / 0.018), 0)
    return nz * env * 0.55


def hat(dur=0.07, decay=0.022, seed=4, open_=False):
    t = t_arr(dur if not open_ else 0.25)
    rng = np.random.default_rng(seed)
    nz = rng.standard_normal(len(t))
    nz = hp_filter(nz, 7000, 2)
    return nz * env_ad(t, 0.0005, decay if not open_ else 0.09) * 0.34


def shaker(dur=0.09, decay=0.028, seed=5):
    t = t_arr(dur)
    rng = np.random.default_rng(seed)
    nz = bp_filter(rng.standard_normal(len(t)), 4200, 9500)
    # 沙锤：前 8ms 微微起音再衰减
    a = np.clip(t / 0.008, 0, 1)
    d = np.exp(-np.maximum(t - 0.008, 0) / decay)
    return nz * a * d * 0.30


def bass_note(freq, dur, decay=0.22, drive=1.2):
    t = t_arr(dur)
    fr = freq_curve(freq, len(t))
    ph = np.cumsum(fr / SR)
    body = np.sin(2 * np.pi * ph) + 0.35 * np.sin(2 * np.pi * 2 * ph) + 0.18 * np.sin(2 * np.pi * 3 * ph)
    return soft_clip(body, drive) * env_adsr(t, dur * 0.68, 0.004, 0.05, 0.7, 0.09)


def pad_chord(notes, dur, bright=0.5, seed=0):
    """明亮潮玩 Future Bass 和弦垫音：多锯齿微失谐 + 慢起音 + 低通"""
    t = t_arr(dur)
    out = np.zeros(len(t))
    rng = np.random.default_rng(seed)
    for n in notes:
        fr = f(n) if isinstance(n, str) else float(n)
        for det in (-0.006, 0.0, 0.0065):
            out += saw(fr * (1 + det), len(t), SR, phase=rng.uniform(0, 1))
    out /= max(1, len(notes)) * 3
    cut = 1600 + bright * 2600
    out = lp_filter(out, cut, 2)
    env = np.zeros(len(t))
    a = 0.09
    r = 0.16
    env[:] = np.clip(t / a, 0, 1) * np.clip((dur - t) / r, 0, 1)
    # 轻微 LFO 颤音
    env *= 0.9 + 0.1 * np.sin(2 * np.pi * 0.5 * t)
    return out * env


def pluck_arp(freq, dur=0.16, decay=0.075, wave_='sine', bright=0.5):
    t = t_arr(dur)
    n = len(t)
    if wave_ == 'sq':
        w = square(freq, n) * 0.6
    else:
        w = sine(freq, n) * 0.8 + 0.35 * sine(2 * freq, n) + 0.15 * sine(3 * freq, n)
    env = env_ad(t, 0.002, decay)
    return lp_filter(w, 3000 + bright * 3000) * env * 0.5


def sine(freq_, n, sr=SR):
    fr = freq_curve(freq_, n, sr)
    return np.sin(2 * np.pi * np.cumsum(fr / sr))


def marimba(freq, dur=0.34, decay=0.16):
    """木琴：1 + 4 + 9.2 倍频，快衰减"""
    t = t_arr(dur)
    n = len(t)
    out = np.zeros(n)
    for mult, amp, dec in ((1, 1.0, decay), (3.98, 0.34, decay * 0.42), (9.2, 0.13, decay * 0.2)):
        out += amp * np.sin(2 * np.pi * freq * mult * t) * np.exp(-t / dec)
    out += sine(freq * 2.0, n) * 0.10 * np.exp(-t / (decay * 0.5))
    return out * np.clip(t / 0.003, 0, 1)


def crystal(freq, dur=0.5):
    """水晶泛音"""
    t = t_arr(dur)
    out = np.zeros(len(t))
    for mult, amp, dec in ((2.0, 0.35, 0.14), (3.0, 0.22, 0.10), (4.0, 0.12, 0.07), (6.0, 0.08, 0.045)):
        out += amp * np.sin(2 * np.pi * freq * mult * t) * np.exp(-t / dec)
    return out * np.clip(t / 0.002, 0, 1) * 0.9


def whistle(freq, dur=0.12, decay=0.045, bend=0.0):
    t = t_arr(dur)
    n = len(t)
    fr = freq * (1 + bend * np.exp(-t / 0.01))
    w = sine(fr, n) + 0.25 * sine(fr * 2, n)
    return w * env_ad(t, 0.004, decay)


def sweep_noise(dur=0.28, f0=400, f1=3200, seed=7, shape='updown'):
    """扫频噪声（挥绳破风）"""
    t = t_arr(dur)
    n = len(t)
    rng = np.random.default_rng(seed)
    nz = rng.standard_normal(n)
    # 时变带通：用一个包络控制噪声色彩 + 共振滤波近似
    k = np.linspace(0, 1, n)
    if shape == 'updown':
        fc = f0 + (f1 - f0) * np.sin(k * np.pi)
    else:
        fc = f0 + (f1 - f0) * k
    # 分段滤波：把噪声分成 8 段，每段按目标截止频率滤波后拼接（避免 scipy 没有 time-varying filter 的麻烦）
    out = np.zeros(n)
    seg = max(1, n // 12)
    for i in range(0, n, seg):
        j = min(n, i + seg)
        c = fc[i:j].mean()
        band = bp_filter(nz[i:j], c * 0.55, c * 2.2, 2)
        out[i:j] = band
    # 包络：中段最强
    env = np.sin(k * np.pi) ** 1.6
    return out * env


# ────────────────────────── BGM 1：bgm_groove ──────────────────────────
def build_bgm_groove():
    """
    明亮潮玩 Future Bass：F - G - Em - Am，BPM 92，4 和弦 × 4 拍 × 2 轮 = 32 拍 ≈ 20.87s
    16 分音符清脆琶音 + 沙锤律动；鼓用轻 kick + 沙锤 + 边击，弱化固定整拍重底鼓（避免与动态 BPM 跳绳抢拍）。
    """
    rng = np.random.default_rng(11)
    bpm = 92.0
    beat = 60.0 / bpm
    bar = 4 * beat
    chords = [
        ['F3', 'A3', 'C4', 'F4', 'A4'],        # Fmaj7
        ['G3', 'B3', 'D4', 'G4', 'B4'],        # G
        ['E3', 'G3', 'B3', 'E4', 'G4'],        # Em
        ['A3', 'C4', 'E4', 'A4', 'C5'],        # Am7
    ]
    roots = ['F2', 'G2', 'E2', 'A2']
    loop_bars = 8  # 两轮和弦进行
    tail = 0.55
    total = loop_bars * bar + tail
    buf = np.zeros(int(total * SR) + SR)

    # 1) 和弦垫音（每小节一次，Future Bass 明亮 supersaw）
    for b in range(loop_bars):
        ch = chords[b % 4]
        p = pad_chord(ch, bar * 0.98, bright=0.62, seed=100 + b)
        mix_into(buf, b * bar, p, 0.36)

    # 2) 低音：每小节根音在拍点轻点（sub bass，音量克制）
    for b in range(loop_bars):
        r = f(roots[b % 4]) * 2
        for beat_i in (0, 1.5, 2.5):
            x = bass_note(r if beat_i == 0 else r * 1.5 if beat_i == 1.5 else r * 2.0, beat * 0.9, decay=0.16, drive=0.9)
            mix_into(buf, b * bar + beat_i * beat, x, 0.28)

    # 3) 16 分音符清脆合成器琶音（Future Bass 标志，音域 C5~C6）
    arp_patterns = [
        [0, 2, 4, 2, 1, 3, 4, 3, 0, 2, 4, 2, 1, 3, 2, 4],
        [0, 2, 3, 2, 1, 2, 4, 3, 0, 2, 4, 3, 2, 1, 3, 2],
    ]
    for b in range(loop_bars):
        ch = chords[b % 4]
        seq = arp_patterns[b % 2]
        for i, idx in enumerate(seq):
            note = ch[idx] if idx < len(ch) else ch[-1]
            fr = f(note) * 2  # 高八度更清脆
            x = pluck_arp(fr, dur=beat * 0.24, decay=beat * 0.16, wave_='sq' if i % 4 == 2 else 'sine', bright=0.7)
            mix_into(buf, b * bar + i * beat * 0.25, x, 0.20 if i % 4 else 0.26)
        # 小节末尾加一个亮闪闪的装饰高音
        if b % 2 == 1:
            x = pluck_arp(f(ch[-1]) * 4, dur=beat * 0.6, decay=beat * 0.4, wave_='sine', bright=0.9)
            mix_into(buf, b * bar + bar - beat * 0.5, x, 0.10)

    # 4) 沙锤 16 分律动 + 轻边击 + 极淡 kick
    for b in range(loop_bars):
        for i in range(16):
            tpos = b * bar + i * beat * 0.25
            if i % 4 == 0:
                mi = 1.0
            elif i % 4 == 2:
                mi = 0.72
            else:
                mi = 0.42
            sh = shaker(dur=0.085, decay=0.024, seed=int(rng.integers(0, 1 << 30)))
            mix_into(buf, tpos, sh, 0.34 * mi)
            # 拍手/边击在第 2、4 拍
            if i in (4, 12):
                mix_into(buf, tpos, clap(seed=int(rng.integers(0, 1 << 30))), 0.28)
            # 轻 kick 只在 1、3 拍，音量很低（避免与动态 BPM 抢拍）
            if i in (0, 8):
                mix_into(buf, tpos, kick(freq_start=120, freq_end=50, dur=0.26, decay=0.09, drive=1.0), 0.34)
            # 开镲在拍末
            if i == 14:
                mix_into(buf, tpos, hat(dur=0.2, decay=0.07, open_=True, seed=int(rng.integers(0, 1 << 30))), 0.35)

    # 5) 空灵点缀：每 2 小节一个小钟声
    for b in range(0, loop_bars, 2):
        ch = chords[b % 4]
        x = pluck_arp(f(ch[-1]) * 2, dur=bar * 0.9, decay=0.4, wave_='sine', bright=0.5)
        mix_into(buf, b * bar + beat * 2, x, 0.06)

    out = buf[: int(total * SR)]
    out = soft_clip(out, 1.25)
    out = seam_loop(out, tail_sec=tail, loop_sec=loop_bars * bar)
    return normalise(out, 0.80)


# ────────────────────────── BGM 2：bgm_fever ──────────────────────────
def build_bgm_fever():
    """
    11s 高燃循环：Hyper-Pop 庆典副歌，BPM 152，C 大调高八度和弦 + 密集电音律动
    和弦进行 C - G - Am - F (每和弦 2 拍)，共 2 轮 × 2*2 拍… 用 4 拍一个小节:
      小节 1: C | 小节 2: G | 小节 3: Am | 小节 4: F  -> 4 小节 = 16 拍
      循环两轮 = 32 拍 @152bpm = 12.6s，稍微超 11s；改用 BPM 174:
      32 beats @ 174 = 11.03s ≈ 11s ✔
    """
    rng = np.random.default_rng(22)
    bpm = 174.0
    beat = 60.0 / bpm
    bar = 4 * beat
    chords = [
        ['C4', 'E4', 'G4', 'C5', 'E5', 'G5'],   # C 高八度
        ['G4', 'B4', 'D5', 'G5', 'B5', 'D6'],   # G
        ['A4', 'C5', 'E5', 'A5', 'C6', 'E6'],   # Am
        ['F4', 'A4', 'C5', 'F5', 'A5', 'C6'],   # F
    ]
    roots = ['C2', 'G2', 'A2', 'F2']
    loop_bars = 8  # 两轮 4 小节 = 32 拍
    total_beats = loop_bars * 4
    loop_sec = total_beats * beat
    tail = 0.5
    buf = np.zeros(int((loop_sec + tail) * SR) + SR)

    # 1) 明亮 Hyper-Pop 副歌和弦（高八度双 supersaw，非常明快）
    for b in range(loop_bars):
        ch = chords[b % 4]
        p = pad_chord(ch, bar * 0.96, bright=0.9, seed=200 + b)
        mix_into(buf, b * bar, p, 0.30)
        # 高八度第二层更亮
        p2 = pad_chord([f(n) * 2 for n in ch[:4]], bar * 0.9, bright=1.0, seed=300 + b)
        mix_into(buf, b * bar, p2, 0.14)

    # 2) 密集电音律动：4/4 强 kick（每拍）+ 拍手 + 16 分踩镲
    for b in range(loop_bars):
        for i in range(16):
            tpos = b * bar + i * beat * 0.25
            if i % 4 == 0:
                mix_into(buf, tpos, kick(freq_start=165, freq_end=52, dur=0.24, decay=0.085, drive=1.5), 0.62)
                mix_into(buf, tpos, clap(seed=int(rng.integers(0, 1 << 30))), 0.30)
            elif i % 4 == 2:
                mix_into(buf, tpos, hat(dur=0.06, decay=0.018, seed=int(rng.integers(0, 1 << 30))), 0.50)
            else:
                mix_into(buf, tpos, hat(dur=0.04, decay=0.012, seed=int(rng.integers(0, 1 << 30))), 0.30)
        # 小节开头滚奏
        for k in (1, 2, 3):
            mix_into(buf, b * bar + k * beat * 0.25, snare(dur=0.1, decay=0.03, seed=900 + b * 3 + k), 0.14)
        # 空拍开镲
        mix_into(buf, b * bar + 3.5 * beat, hat(dur=0.2, decay=0.07, open_=True, seed=777 + b), 0.40)

    # 3) 高能合成器 arp 16 分（C 大调五声，超亮）
    pent = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6']
    for b in range(loop_bars):
        ch = chords[b % 4]
        for i in range(16):
            n = ch[min(len(ch) - 1, (i * 3 + b) % len(ch))]
            fr = f(n) * 2
            x = pluck_arp(fr, dur=beat * 0.2, decay=beat * 0.12, wave_='sq', bright=0.95)
            mix_into(buf, b * bar + i * beat * 0.25, x, 0.16 if i % 2 else 0.22)
        # 4) 电音主旋律：每小节 4 个跳跃音头（Hyper-Pop 副歌 hook）
        hook = [f(ch[2]) * 2, f(ch[3]) * 2, f(ch[4]) * 2, f(ch[3]) * 2]
        for j, fr in enumerate(hook):
            x = pluck_arp(fr, dur=beat * 0.85, decay=beat * 0.32, wave_='sq', bright=0.85)
            mix_into(buf, b * bar + j * beat, x, 0.20)

    # 5) 高频铃铛点缀
    for b in range(0, loop_bars, 2):
        x = pluck_arp(f('E6') * 2, dur=beat * 1.5, decay=0.25, wave_='sine', bright=0.8)
        mix_into(buf, b * bar + beat * 3, x, 0.07)

    out = buf[: int((loop_sec + tail) * SR)]
    out = soft_clip(out, 1.35)
    out = seam_loop(out, tail_sec=tail, loop_sec=loop_sec)
    return normalise(out, 0.86)


# ────────────────────────── SFX ──────────────────────────
def sfx_whoosh():
    """挥绳破风扫频声（phase 0.26 触发）"""
    x = sweep_noise(dur=0.30, f0=350, f1=2600, seed=31)
    # 叠一点低频 body 让它有“挥过去”的实感
    t = t_arr(0.30)
    body = np.sin(2 * np.pi * np.cumsum((240 + 500 * np.exp(-t / 0.05)) / SR)) * np.exp(-t / 0.06) * 0.35
    x = x * 0.9 + body
    x = np.pad(x, (0, int(0.06 * SR)))
    return normalise(x, 0.86)


def sfx_slap():
    """饱满街机底鼓 Kick + 清脆绳抽地面声（phase 0.50 毫秒级对齐）"""
    k = kick(freq_start=175, freq_end=46, dur=0.34, decay=0.115, drive=1.9)
    # 绳抽地面的高频“啪”
    t = t_arr(0.10)
    rng = np.random.default_rng(41)
    snap_n = bp_filter(rng.standard_normal(len(t)), 1800, 6500, 3) * env_ad(t, 0.0008, 0.022)
    snap_tone = np.sin(2 * np.pi * 1050 * t) * env_ad(t, 0.0006, 0.012) * 0.5
    length = max(len(k), len(snap_n)) + int(0.04 * SR)
    out = np.zeros(length)
    mix_into(out, 0.0, k, 1.0)
    mix_into(out, 0.0, snap_n, 0.95)
    mix_into(out, 0.0, snap_tone, 0.5)
    return normalise(soft_clip(out, 1.3), 0.96)


def sfx_cue_double():
    """金绳双摇清脆双哨预警（两声快速上滑哨音）"""
    out = np.zeros(int(0.3 * SR))
    mix_into(out, 0.0, whistle(freq=2093, dur=0.075, decay=0.035, bend=0.22), 0.8)
    mix_into(out, 0.095, whistle(freq=2637, dur=0.085, decay=0.04, bend=0.26), 0.9)
    return normalise(out, 0.85)


def sfx_cue_feint():
    """紫绳鬼步降调慢放预警（下行梦幻降调，带轻微颤音）"""
    dur = 0.42
    t = t_arr(dur)
    # 从 G5 滑到 D#4，指数降调
    fr = f('G5') * np.exp(-t / 0.16) + f('D#4') * 0.25
    w = sine(fr, len(t)) + 0.4 * sine(fr * 1.5, len(t)) + 0.2 * sine(fr * 0.5, len(t))
    vib = 1 + 0.008 * np.sin(2 * np.pi * 18 * t)
    w = bp_filter(w * vib, 180, 3200, 2)
    env = np.clip(t / 0.02, 0, 1) * np.exp(-np.maximum(t - 0.02, 0) / 0.22)
    return normalise(w * env, 0.86)


# 五声音阶 C5~E6 八阶（用于连续 PERFECT 与 Fever 狂点逐级升调）
NOTE_FREQS = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51]  # C5 D5 E5 G5 A5 C6 D6 E6


def sfx_note(i):
    """木琴 + 水晶泛音，第 i 阶（0..7）"""
    fr = NOTE_FREQS[i]
    body = marimba(fr, dur=0.42, decay=0.15)
    spark = crystal(fr * 2, dur=0.42)
    length = max(len(body), len(spark))
    out = np.zeros(length)
    mix_into(out, 0, body, 0.85)
    mix_into(out, 0, spark, 0.35)
    # 加一点点短促高频噪声让它更“清脆”
    t = t_arr(0.02)
    tk = hp_filter(np.random.default_rng(50 + i).standard_normal(len(t)), 5000) * env_ad(t, 0.0004, 0.004) * 0.12
    mix_into(out, 0, tk, 0.5)
    out = reverb_tail(out, decay=0.12, length=0.22, mix=0.10)
    return normalise(out, 0.86)


def sfx_overtake():
    """超车凯旋四音琶音号角：C5-E5-G5-C6 上行 + 号角泛音"""
    out = np.zeros(int(1.1 * SR))
    notes = [('C5', 0.0), ('E5', 0.085), ('G5', 0.17), ('C6', 0.255)]
    for name, t0 in notes:
        fr = f(name)
        dur = 0.42
        t = t_arr(dur)
        w = saw(fr, len(t)) * 0.5 + square(fr, len(t)) * 0.3 + sine(fr * 2, len(t)) * 0.2
        w = lp_filter(w, 3400, 2)
        env = env_adsr(t, dur * 0.62, 0.008, 0.05, 0.72, 0.16)
        mix_into(out, t0, w * env, 0.55)
    out = reverb_tail(out, decay=0.2, length=0.4, mix=0.14)
    return normalise(out, 0.9)


def sfx_fever_start():
    """进入 Fever 的爆发闪耀和弦：上行 gliss + 高密度闪烁泛音 + 冲击"""
    dur = 1.6
    out = np.zeros(int(dur * SR))
    # 上行快速琶音（C5 E5 G5 C6 E6 G6 C7）
    arp = ['C5', 'E5', 'G5', 'C6', 'E6', 'G6']
    for i, name in enumerate(arp):
        fr = f(name)
        x = pluck_arp(fr, dur=0.5, decay=0.18, wave_='sq', bright=1.0)
        mix_into(out, i * 0.032, x, 0.42)
    # 明亮大和弦 pad（C 大调）
    p = pad_chord(['C4', 'E4', 'G4', 'C5', 'E5', 'G5'], 1.1, bright=1.0, seed=700)
    mix_into(out, 0.10, p, 0.55)
    # 水晶闪烁颗粒
    rng = np.random.default_rng(71)
    for k in range(14):
        name = rng.choice(['E6', 'G6', 'C7', 'D6', 'A6'])
        t0 = 0.12 + rng.uniform(0, 0.75)
        cr = crystal(f(name), dur=0.4) * 0.3
        mix_into(out, t0, cr, 0.4)
    # 冲击 rise（噪声 sweep）
    sw = sweep_noise(dur=0.35, f0=300, f1=5200, seed=72) * 0.5
    mix_into(out, 0.0, sw, 0.6)
    mix_into(out, 0.13, kick(freq_start=170, freq_end=48, dur=0.4, decay=0.14, drive=1.6), 0.8)
    out = reverb_tail(out, decay=0.3, length=0.6, mix=0.16)
    return normalise(out, 0.92)


def sfx_shield():
    """护盾救场清脆晶盾音：双音清脆玻璃钟 + 上升泛音"""
    out = np.zeros(int(0.6 * SR))
    for i, (name, t0, g) in enumerate((('E6', 0.0, 0.8), ('B6', 0.05, 0.65), ('E7', 0.10, 0.45))):
        fr = f(name)
        cr = crystal(fr, dur=0.5)
        mix_into(out, t0, cr, g * 0.7)
        mix_into(out, t0, marimba(fr, dur=0.3, decay=0.09), 0.3 * g)
    # 晶盾“震”一下的低频
    t = t_arr(0.12)
    low = np.sin(2 * np.pi * 220 * t) * env_ad(t, 0.002, 0.04) * 0.35
    mix_into(out, 0.0, low, 0.6)
    out = reverb_tail(out, decay=0.2, length=0.35, mix=0.14)
    return normalise(out, 0.87)


def sfx_trip():
    """失误绊倒可爱滑音（下行 boing + 小“咚”）"""
    dur = 0.5
    t = t_arr(dur)
    # 下行滑音：从 A4 跌到 F3，带一点 wobble
    fr = f('A4') * np.exp(-t / 0.22) + f('F3') * 0.35
    fr = fr * (1 + 0.02 * np.sin(2 * np.pi * 7 * t) * np.clip(t / 0.2, 0, 1))
    w = sine(fr, len(t)) + 0.45 * sine(fr * 2, len(t)) + 0.2 * triangle(fr * 0.5, len(t))
    w = lp_filter(w, 2600, 2)
    env = np.clip(t / 0.01, 0, 1) * np.exp(-np.maximum(t - 0.01, 0) / 0.16)
    out = w * env * 0.8
    # 落地“咚”
    th = kick(freq_start=110, freq_end=55, dur=0.22, decay=0.08, drive=1.0)
    mix_into(out, 0.02, th, 0.5)
    return normalise(out, 0.86)


# ────────────────────────── 输出调度 ──────────────────────────
JOBS = {
    'bgm_groove': build_bgm_groove,
    'bgm_fever': build_bgm_fever,
    'sfx_whoosh': sfx_whoosh,
    'sfx_slap': sfx_slap,
    'sfx_cue_double': sfx_cue_double,
    'sfx_cue_feint': sfx_cue_feint,
    'sfx_note_1': lambda: sfx_note(0),
    'sfx_note_2': lambda: sfx_note(1),
    'sfx_note_3': lambda: sfx_note(2),
    'sfx_note_4': lambda: sfx_note(3),
    'sfx_note_5': lambda: sfx_note(4),
    'sfx_note_6': lambda: sfx_note(5),
    'sfx_note_7': lambda: sfx_note(6),
    'sfx_note_8': lambda: sfx_note(7),
    'sfx_overtake': sfx_overtake,
    'sfx_fever_start': sfx_fever_start,
    'sfx_shield': sfx_shield,
    'sfx_trip': sfx_trip,
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'audio'))
    ap.add_argument('--only', choices=['all', 'bgm', 'sfx'], default='all')
    ap.add_argument('--force', action='store_true', help='覆盖已存在的外部同名 bgm_*.mp3')
    ap.add_argument('--bitrate', default='128k')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    tmpdir = tempfile.mkdtemp(prefix='rraudio_')
    total = 0
    for name, fn in JOBS.items():
        is_bgm = name.startswith('bgm_')
        if args.only == 'bgm' and not is_bgm:
            continue
        if args.only == 'sfx' and is_bgm:
            continue
        dst = os.path.join(args.out, name + '.mp3')
        if is_bgm and os.path.exists(dst) and not args.force:
            sz = os.path.getsize(dst)
            total += sz
            print(f'[keep] {name}.mp3（外部曲目保留）{sz/1024:.1f} KB')
            continue
        x = fn()
        wav = os.path.join(tmpdir, name + '.wav')
        write_wav(wav, x)
        encode_mp3(wav, dst, args.bitrate)
        sz = os.path.getsize(dst)
        total += sz
        dur = len(x) / SR
        print(f'[done] {name}.mp3  {dur:.2f}s  {sz/1024:.1f} KB')

    shutil.rmtree(tmpdir, ignore_errors=True)
    print(f'---- 合计 {total/1024:.1f} KB = {total/1048576:.2f} MiB（目标 < 1.80 MiB）----')
    if total > TARGET_TOTAL:
        print('⚠️ 超出 1.8MiB 预算，请调低 bitrate 或缩短曲目', file=sys.stderr)
        sys.exit(2)


if __name__ == '__main__':
    main()
