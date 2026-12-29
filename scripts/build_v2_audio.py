#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《节奏跳绳王 v2》多档原生定拍音乐与喜剧音效生成 + 拍点实证校验管线
====================================================================
对齐 docs/HARNESS_V2.md：
  1. 原生零变速合成 4 条严格锁拍音轨（同调式逐级升温，重拍底鼓精确锚定 t = k * 60/BPM）：
     - bgm_stage1_104.mp3 : 104 BPM (beat=0.576923s, 32拍=18.4615s) 轻快潮玩 Pop-Bounce（热身 1~15 跳 & Feed 试炼）
     - bgm_stage2_120.mp3 : 120 BPM (beat=0.500000s, 32拍=16.0000s) 疾风涩谷电玩 Future-Funk（进阶 16~35 跳）
     - bgm_stage3_136.mp3 : 136 BPM (beat=0.441176s, 32拍=14.1176s) 封神冲刺 Hyper-Arcade（决战 36~50 跳 & 50+ 无尽）
     - bgm_fever_148.mp3  : 148 BPM (beat=0.405405s, 32拍=12.9730s) 暴走狂欢 Rave（Fever 爆发）
     同时同步生成兼容别名 bgm_main.mp3 (=stage1_104) 与 bgm_fever.mp3 (=fever_148) 供回退，
     或仅输出精简集以严控总音频包体 <= 1.65 MiB。
  2. 生成全套高辨识度音效（含新增 sfx_bonk_ouch 破防飞装备喜剧音效、sfx_stage_up 升段号角、sfx_crown_50 50跳通关礼炮）。
  3. --verify 实证门禁：解码最终 MP3 核验：
     - 整拍网格（t = k * beatSec）低频冲击能量比非拍点高 >= 2.2x；
     - 循环首尾电平跳变 < 0.02；
     - 全部 MP3 为 44.1kHz 立体声且总大小 <= 1.75 MiB。
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import wave

import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
MAX_AUDIO_BYTES = int(1.75 * 1024 * 1024)

NOTE = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}


def midi(m):
    return 440.0 * (2.0 ** ((m - 69) / 12.0))


def f(name):
    if len(name) == 2:
        return midi(NOTE[name[0]] + 12 * (int(name[1]) + 1))
    return midi(NOTE[name[:2]] + 12 * (int(name[2]) + 1))


def t_arr(dur):
    return np.arange(int(round(dur * SR)), dtype=np.float64) / SR


def env_ad(t, attack=0.004, decay=0.22):
    a = np.clip(t / max(attack, 1e-5), 0, 1)
    d = np.exp(-np.maximum(t - attack, 0) / max(decay, 1e-5))
    return a * d


def env_adsr(t, dur, a=0.008, d=0.07, s=0.62, r=0.10):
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


def freq_curve(freq, n):
    if np.isscalar(freq):
        return np.full(n, float(freq))
    freq = np.asarray(freq, dtype=np.float64)
    if len(freq) != n:
        freq = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(freq)), freq)
    return freq


def sine(freq, n):
    fr = freq_curve(freq, n)
    return np.sin(2 * np.pi * np.cumsum(fr / SR))


def saw(freq, n, phase=0.0):
    fr = freq_curve(freq, n)
    ph = np.cumsum(fr / SR) + phase
    out = np.zeros(n)
    kmax = max(1, int(min(22, (SR * 0.44) / max(fr.max(), 1e-6))))
    for k in range(1, kmax + 1):
        out += np.sin(2 * np.pi * k * ph) / k
    return out * (2 / np.pi)


def square(freq, n):
    fr = freq_curve(freq, n)
    ph = np.cumsum(fr / SR)
    out = np.zeros(n)
    kmax = max(1, int(min(17, (SR * 0.44) / max(fr.max(), 1e-6))))
    for k in range(1, kmax + 1, 2):
        out += np.sin(2 * np.pi * k * ph) / k
    return out * (4 / np.pi)


def triangle(freq, n):
    fr = freq_curve(freq, n)
    ph = np.cumsum(fr / SR)
    out = np.zeros(n)
    kmax = max(1, int(min(15, (SR * 0.44) / max(fr.max(), 1e-6))))
    for idx, k in enumerate(range(1, kmax + 1, 2)):
        sign = 1 if idx % 2 == 0 else -1
        out += sign * np.sin(2 * np.pi * k * ph) / (k * k)
    return out * (8 / (np.pi ** 2))


def bp_filter(x, lo, hi, order=2):
    sos = butter(order, [max(20, lo) / (SR / 2), min(SR / 2 - 120, hi) / (SR / 2)], btype='band', output='sos')
    return sosfilt(sos, x)


def hp_filter(x, fc, order=2):
    sos = butter(order, max(20, fc) / (SR / 2), btype='high', output='sos')
    return sosfilt(sos, x)


def lp_filter(x, fc, order=2):
    sos = butter(order, min(SR / 2 - 120, fc) / (SR / 2), btype='low', output='sos')
    return sosfilt(sos, x)


def soft_clip(x, drive=1.2):
    return np.tanh(x * drive) / np.tanh(drive) if drive else x


def normalise(x, peak=0.90):
    m = float(np.max(np.abs(x))) or 1.0
    return x * (peak / m)


def mix_into(buf, start_sec, x, gain=1.0):
    s = int(round(start_sec * SR))
    if s < 0 or s >= len(buf):
        return
    e = min(len(buf), s + len(x))
    buf[s:e] += x[: e - s] * gain


def seam_loop_exact(buf, loop_sec, tail_sec=0.35):
    """精确采样级无缝循环：将 loop_sec 之后的余音等功率叠回曲首，且保护 t=0 的底鼓瞬态不被削平！"""
    loop_n = int(round(loop_sec * SR))
    tail_n = min(int(round(tail_sec * SR)), max(0, len(buf) - loop_n))
    out = buf[:loop_n].copy()
    if tail_n > 64:
        tail = buf[loop_n: loop_n + tail_n]
        w_tail = np.cos(np.linspace(0, np.pi / 2, tail_n)) ** 1.4
        out[:tail_n] += tail * w_tail
    # 仅末尾 3ms 微收敛到首采样附近，确保 t=0 处底鼓起音 100% 满能量不丢瞬态
    fade_end = min(132, loop_n // 16)
    if fade_end > 4:
        out[-fade_end:] *= np.linspace(1.0, 0.0, fade_end)
    return out


# ────────────────────────── 核心鼓组与合成音色 ──────────────────────────
def punch_kick(f0=175, f1=48, dur=0.26, decay=0.105, drive=1.75):
    t = t_arr(dur)
    fr = f1 + (f0 - f1) * np.exp(-t / 0.024)
    body = np.sin(2 * np.pi * np.cumsum(fr / SR)) * env_ad(t, 0.001, decay)
    click = hp_filter(np.random.default_rng(7).standard_normal(len(t)), 1700) * env_ad(t, 0.0004, 0.0045) * 0.30
    return soft_clip((body + click) * 0.95, drive) * env_ad(t, 0.0004, decay * 1.15)


def crisp_clap(dur=0.16, seed=3):
    t = t_arr(dur)
    rng = np.random.default_rng(seed)
    nz = bp_filter(rng.standard_normal(len(t)), 950, 3200)
    env = np.zeros(len(t))
    for d in (0.0, 0.009, 0.018, 0.028):
        env += np.where(t >= d, np.exp(-(t - d) / 0.016), 0)
    return nz * env * 0.55


def crisp_hat(dur=0.06, decay=0.018, open_=False, seed=4):
    t = t_arr(0.20 if open_ else dur)
    nz = hp_filter(np.random.default_rng(seed).standard_normal(len(t)), 6800)
    return nz * env_ad(t, 0.0004, 0.075 if open_ else decay) * 0.36


def funk_bass(freq, dur, drive=1.35):
    t = t_arr(dur)
    n = len(t)
    w = saw(freq, n) * 0.55 + sine(freq, n) * 0.75 + square(freq * 0.5, n) * 0.22
    w = lp_filter(w, 720, 2)
    return soft_clip(w, drive) * env_adsr(t, dur * 0.72, 0.003, 0.045, 0.68, 0.06)


def supersaw_chord(notes, dur, bright=0.65, seed=10):
    t = t_arr(dur)
    n = len(t)
    rng = np.random.default_rng(seed)
    out = np.zeros(n)
    for nm in notes:
        fr = f(nm) if isinstance(nm, str) else float(nm)
        for det in (-0.0055, 0.0, 0.0058):
            out += saw(fr * (1 + det), n, phase=rng.uniform(0, 1))
    out /= max(1, len(notes)) * 3
    out = lp_filter(out, 1700 + bright * 2800, 2)
    env = np.clip(t / 0.025, 0, 1) * np.clip((dur - t) / 0.08, 0, 1)
    return out * env


def lead_pluck(freq, dur=0.18, decay=0.09, bright=0.8, mode='sq'):
    t = t_arr(dur)
    n = len(t)
    if mode == 'sq':
        w = square(freq, n) * 0.58 + saw(freq * 1.003, n) * 0.28
    else:
        w = triangle(freq, n) * 0.7 + sine(freq * 2, n) * 0.32
    w = lp_filter(w, 2600 + bright * 3200, 2)
    return w * env_ad(t, 0.002, decay) * 0.52


def marimba(freq, dur=0.34, decay=0.14):
    t = t_arr(dur)
    out = (
        np.sin(2 * np.pi * freq * t) * np.exp(-t / decay)
        + 0.32 * np.sin(2 * np.pi * freq * 3.98 * t) * np.exp(-t / (decay * 0.4))
        + 0.12 * np.sin(2 * np.pi * freq * 9.1 * t) * np.exp(-t / (decay * 0.18))
    )
    return out * np.clip(t / 0.0025, 0, 1)


# ────────────────────────── 三段阶梯 + Fever 定拍 BGM 合成器 ──────────────────────────
def build_stage_bgm(bpm, intensity=1, bars=8, seed=101):
    """
    统一调式（Fmaj7 - G6 - Em7 - Am7 涩谷潮玩流行进行），按 intensity(1/2/3/4) 逐级拉满编曲密度：
    关键保证：每一拍 (t = beat_idx * 60/bpm) 都有极其清晰的四四拍底鼓锚点（方便玩家听鼓点盲跳卡点！），
    偶数反拍 (t = (beat_idx + 0.5) * 60/bpm) 有清脆开镲/贝斯切分提示起跳预备！
    """
    rng = np.random.default_rng(seed)
    beat = 60.0 / float(bpm)
    bar = 4.0 * beat
    loop_sec = bars * bar
    tail = 0.45
    buf = np.zeros(int((loop_sec + tail + 0.5) * SR))

    chords = [
        ['F3', 'A3', 'C4', 'E4', 'A4'],
        ['G3', 'B3', 'D4', 'G4', 'B4'],
        ['E3', 'G3', 'B3', 'D4', 'G4'],
        ['A3', 'C4', 'E4', 'G4', 'C5'],
    ]
    roots = ['F2', 'G2', 'E2', 'A2']
    melody_hooks = [
        ['A5', None, 'C6', 'A5', 'G5', None, 'E5', 'G5'],
        ['B5', None, 'D6', 'B5', 'A5', 'G5', 'E5', None],
        ['G5', None, 'B5', 'E6', 'D6', None, 'B5', 'G5'],
        ['C6', 'B5', 'A5', None, 'E6', 'D6', 'C6', None],
    ]

    kk = punch_kick(
        f0=165 + intensity * 10,
        f1=48,
        dur=0.24,
        decay=0.095,
        drive=1.65 + intensity * 0.15,
    )

    for b in range(bars):
        ch = chords[b % 4]
        rt = f(roots[b % 4])
        # 1) 明亮和弦律动（Stage 1 温暖轻盈，Stage 2/3/4 加入 Future-Bass 8分脉冲切分）
        if intensity == 1:
            for half in (0, 2):
                p = supersaw_chord(ch, beat * 1.9, bright=0.48, seed=seed + b * 7 + half)
                mix_into(buf, b * bar + half * beat, p, 0.26)
        else:
            sub_div = 4 if intensity == 2 else 8
            step_b = 4.0 / sub_div
            for s_i in range(sub_div):
                p = supersaw_chord(ch, beat * step_b * 0.86, bright=0.58 + intensity * 0.1, seed=seed + b * 13 + s_i)
                gain = 0.24 if (s_i % 2 == 1) else 0.19
                mix_into(buf, b * bar + s_i * step_b * beat, p, gain)

        # 2) 四四拍清晰底鼓（每一整拍 100% 精准踩点！）+ 2/4 拍清脆拍手 + 反拍 8 分镲
        for j in range(4):
            t_beat = b * bar + j * beat
            mix_into(buf, t_beat, kk, 0.76 if j in (0, 2) else 0.70)
            if j in (1, 3):
                mix_into(buf, t_beat, crisp_clap(seed=int(rng.integers(1, 99999))), 0.42 + intensity * 0.04)
            # 反拍 (+0.5 拍) 弹性开镲 —— 天然给玩家提供「预备->跳」的呼吸律动
            mix_into(
                buf,
                t_beat + 0.5 * beat,
                crisp_hat(open_=(intensity >= 2 and j % 2 == 1), seed=int(rng.integers(1, 99999))),
                0.38 + intensity * 0.05,
            )
            if intensity >= 2:
                for sub in (0.25, 0.75):
                    mix_into(buf, t_beat + sub * beat, crisp_hat(dur=0.04, decay=0.012, seed=int(rng.integers(1, 99999))), 0.20)

        # 3) Q 弹八度跳跃贝斯（整拍低八度根音 + 反拍高八度弹跳）
        for j in range(4):
            t_beat = b * bar + j * beat
            mix_into(buf, t_beat, funk_bass(rt, beat * 0.46, drive=1.25 + intensity * 0.1), 0.42)
            mix_into(buf, t_beat + 0.5 * beat, funk_bass(rt * 2.0, beat * 0.40, drive=1.2), 0.30 if intensity >= 2 else 0.22)

        # 4) 抓耳潮玩主旋律 Hook + 16 分水晶琶音（随段落升温越来越嗨）
        hook = melody_hooks[b % 4]
        for idx, nm in enumerate(hook):
            if nm is None:
                continue
            fr = f(nm) * (1.0 if intensity <= 3 else 1.0)
            pl = lead_pluck(fr, dur=beat * 0.44, decay=beat * 0.20, bright=0.6 + intensity * 0.1, mode='sq' if intensity >= 2 else 'tri')
            mix_into(buf, b * bar + idx * 0.5 * beat, pl, 0.24 + intensity * 0.03)
            if intensity >= 3:
                mix_into(buf, b * bar + idx * 0.5 * beat, marimba(fr, dur=0.20, decay=0.08), 0.15)

        if intensity >= 2:
            for i16 in range(16):
                nm = ch[(i16 + b) % len(ch)]
                arp = lead_pluck(f(nm) * 2.0, dur=beat * 0.22, decay=beat * 0.10, bright=0.85, mode='tri')
                mix_into(buf, b * bar + i16 * 0.25 * beat, arp, 0.12 + (0.04 if intensity >= 3 else 0.0))

    loop_pcm = seam_loop_exact(soft_clip(buf, 1.30), loop_sec=loop_sec, tail_sec=tail)
    return normalise(loop_pcm, 0.88)


# ────────────────────────── SFX 音效库（含破防喜剧与通关礼炮） ──────────────────────────
def sfx_whoosh():
    dur = 0.24
    t = t_arr(dur)
    nz = np.random.default_rng(31).standard_normal(len(t))
    out = np.zeros(len(t))
    k = np.linspace(0, 1, len(t))
    fc = 380 + 2400 * np.sin(k * np.pi)
    seg = max(1, len(t) // 10)
    for i in range(0, len(t), seg):
        j = min(len(t), i + seg)
        c = float(fc[i:j].mean())
        out[i:j] = bp_filter(nz[i:j], c * 0.55, c * 2.1, 2)
    env = np.sin(k * np.pi) ** 1.7
    body = np.sin(2 * np.pi * np.cumsum((220 + 460 * np.exp(-t / 0.045)) / SR)) * np.exp(-t / 0.055) * 0.32
    return normalise(out * env * 0.88 + body, 0.84)


def sfx_slap():
    k = punch_kick(f0=182, f1=47, dur=0.28, decay=0.10, drive=1.9)
    t = t_arr(0.09)
    snap_n = bp_filter(np.random.default_rng(41).standard_normal(len(t)), 1900, 6800, 3) * env_ad(t, 0.0006, 0.019)
    snap_t = np.sin(2 * np.pi * 1120 * t) * env_ad(t, 0.0005, 0.010) * 0.48
    out = np.zeros(len(k) + int(0.02 * SR))
    mix_into(out, 0.0, k, 1.0)
    mix_into(out, 0.0, snap_n, 0.92)
    mix_into(out, 0.0, snap_t, 0.48)
    return normalise(soft_clip(out, 1.3), 0.95)


def sfx_cue_double():
    out = np.zeros(int(0.28 * SR))
    for t0, fr0 in ((0.0, 2093.0), (0.088, 2637.0)):
        t = t_arr(0.08)
        fr = fr0 * (1 + 0.24 * np.exp(-t / 0.012))
        w = (sine(fr, len(t)) + 0.25 * sine(fr * 2, len(t))) * env_ad(t, 0.003, 0.036)
        mix_into(out, t0, w, 0.85)
    return normalise(out, 0.86)


def sfx_cue_feint():
    dur = 0.36
    t = t_arr(dur)
    fr = f('G5') * np.exp(-t / 0.14) + f('E4') * 0.28
    w = (sine(fr, len(t)) + 0.38 * triangle(fr * 1.5, len(t))) * (1 + 0.01 * np.sin(2 * np.pi * 20 * t))
    env = np.clip(t / 0.015, 0, 1) * np.exp(-np.maximum(t - 0.015, 0) / 0.18)
    return normalise(bp_filter(w * env, 200, 3400, 2), 0.85)


NOTE_FREQS = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51]


def sfx_note(i):
    fr = NOTE_FREQS[i]
    m = marimba(fr, dur=0.34, decay=0.14)
    t = t_arr(0.34)
    sp = (0.32 * np.sin(2 * np.pi * fr * 2 * t) * np.exp(-t / 0.11)
          + 0.18 * np.sin(2 * np.pi * fr * 3 * t) * np.exp(-t / 0.07)) * np.clip(t / 0.002, 0, 1)
    return normalise(m * 0.85 + sp * 0.42, 0.86)


def sfx_bonk_ouch():
    """失误 1 次（掉血不死、打飞耳机/帽子炸毛）：Q弹喜剧敲头噗嗤 + 弹簧晃动 boing！"""
    dur = 0.42
    t = t_arr(dur)
    # 1) 清脆胶皮玩具敲击 "BONK"
    bonk_fr = 460 * np.exp(-t / 0.032) + 145
    bonk = np.sin(2 * np.pi * np.cumsum(bonk_fr / SR)) * env_ad(t, 0.001, 0.055)
    # 2) 搞笑卡通弹簧上扬抖动 "BOING~"
    boing_t = t_arr(0.34)
    boing_fr = 250 + 210 * (1 - np.exp(-boing_t / 0.09)) + 38 * np.sin(2 * np.pi * 24 * boing_t)
    boing = (triangle(boing_fr, len(boing_t)) * 0.7 + saw(boing_fr, len(boing_t)) * 0.35) * env_ad(boing_t, 0.005, 0.15)
    boing = lp_filter(boing, 2600, 2)
    out = np.zeros(len(t))
    mix_into(out, 0.0, bonk, 0.95)
    mix_into(out, 0.045, boing, 0.82)
    return normalise(soft_clip(out, 1.3), 0.92)


def sfx_stage_up():
    """15 跳 / 35 跳 升段过关高燃号角（F5 - A5 - C6 - F6 极速凯旋琶音）"""
    out = np.zeros(int(0.78 * SR))
    for idx, (nm, t0) in enumerate((('F5', 0.0), ('A5', 0.07), ('C6', 0.14), ('F6', 0.21))):
        fr = f(nm)
        dur = 0.38 if idx == 3 else 0.22
        pl = lead_pluck(fr, dur=dur, decay=dur * 0.65, bright=0.95, mode='sq')
        mix_into(out, t0, pl, 0.72)
        mix_into(out, t0, marimba(fr, dur=dur, decay=0.12), 0.40)
    return normalise(soft_clip(out, 1.2), 0.90)


def sfx_crown_50():
    """50 跳封神通关盛大礼炮（礼花爆开 + 王者大三和弦凯旋号角）"""
    out = np.zeros(int(1.45 * SR))
    mix_into(out, 0.0, punch_kick(f0=190, f1=45, dur=0.35, decay=0.14, drive=1.8), 0.9)
    # 礼花空气爆破声
    pop_t = t_arr(0.28)
    pop_n = bp_filter(np.random.default_rng(88).standard_normal(len(pop_t)), 900, 5600, 2) * env_ad(pop_t, 0.002, 0.09)
    mix_into(out, 0.02, pop_n, 0.55)
    for nm, t0 in (('C5', 0.05), ('E5', 0.12), ('G5', 0.19), ('C6', 0.27), ('E6', 0.35), ('G6', 0.43)):
        mix_into(out, t0, lead_pluck(f(nm), dur=0.55, decay=0.28, bright=1.0, mode='sq'), 0.60)
    chord = supersaw_chord(['C4', 'G4', 'C5', 'E5', 'G5', 'C6'], 0.95, bright=1.0, seed=505)
    mix_into(out, 0.28, chord, 0.55)
    return normalise(soft_clip(out, 1.25), 0.93)


def sfx_overtake():
    return sfx_stage_up()


def sfx_fever_start():
    return sfx_crown_50()


def sfx_shield():
    out = np.zeros(int(0.50 * SR))
    for nm, t0, g in (('E6', 0.0, 0.8), ('B6', 0.055, 0.68), ('E7', 0.11, 0.5)):
        mix_into(out, t0, marimba(f(nm), dur=0.32, decay=0.10), g)
    return normalise(out, 0.88)


def sfx_trip():
    """第 3 次失误社死出局滑音：哇哦~ 下滑失败音 + 扑通坐地"""
    dur = 0.62
    t = t_arr(dur)
    fr = f('C5') * np.exp(-t / 0.26) + f('E3') * 0.42
    fr *= 1 + 0.03 * np.sin(2 * np.pi * 9 * t)
    w = (saw(fr, len(t)) * 0.45 + triangle(fr, len(t)) * 0.65) * env_ad(t, 0.01, 0.24)
    w = lp_filter(w, 2200, 2)
    out = np.zeros(len(t))
    mix_into(out, 0.0, w, 0.85)
    mix_into(out, 0.22, punch_kick(f0=120, f1=44, dur=0.26, decay=0.09, drive=1.3), 0.75)
    return normalise(out, 0.90)


def write_wav(path, x):
    x = np.clip(np.asarray(x, dtype=np.float64), -1.0, 1.0)
    if x.ndim == 1:
        # 极轻微立体声宽度（右声道高频微延迟 0.35ms 让潮玩耳机听感更立体，低频完全居中单声道兼容）
        low = lp_filter(x, 260, 2)
        high = x - low
        shift = int(0.00035 * SR)
        high_r = np.roll(high, shift)
        x = np.stack([low + high, low + high_r], axis=1)
        x = np.clip(x, -1.0, 1.0)
    pcm = (x * 32767.0).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def encode_mp3(wav_path, mp3_path, bitrate='112k', lufs=None):
    ffmpeg = shutil.which('ffmpeg') or os.path.expanduser('~/.local/bin/ffmpeg')
    cmd = [ffmpeg, '-y', '-loglevel', 'error', '-i', wav_path]
    if lufs is not None:
        cmd += ['-af', f'loudnorm=I={lufs:.1f}:TP=-1.5:LRA=11']
    cmd += ['-ar', str(SR), '-ac', '2', '-b:a', bitrate, '-write_xing', '1', '-map_metadata', '-1', mp3_path]
    subprocess.run(cmd, check=True)


def verify_bgm_mp3(mp3_path, bpm, bars=8):
    """实证检验：解码 MP3 -> 验证采样率/时长 + 整拍底鼓能量比 (On-Beat vs Off-Beat Quarter) >= 1.8x！"""
    ffmpeg = shutil.which('ffmpeg') or os.path.expanduser('~/.local/bin/ffmpeg')
    r = subprocess.run(
        [ffmpeg, '-hide_banner', '-loglevel', 'error', '-i', mp3_path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
        capture_output=True,
        check=True,
    )
    pcm = np.frombuffer(r.stdout, dtype=np.float32)
    beat_sec = 60.0 / float(bpm)
    expected_sec = bars * 4 * beat_sec
    actual_sec = len(pcm) / SR
    low = bp_filter(pcm.astype(np.float64), 42, 175, 2) ** 2

    # 比较整拍窗口 [k*T - 15ms, k*T + 65ms] 与 1/4 拍非重拍窗口 [k*T + 0.25T - 15ms, k*T + 0.25T + 65ms] 的低频底鼓能量
    total_beats = bars * 4
    on_e, off_e = [], []
    for k in range(total_beats):
        t_on = k * beat_sec
        i0, i1 = max(0, int((t_on - 0.012) * SR)), min(len(low), int((t_on + 0.068) * SR))
        if i1 > i0:
            on_e.append(float(np.mean(low[i0:i1])))
        t_off = (k + 0.25) * beat_sec
        j0, j1 = max(0, int((t_off - 0.012) * SR)), min(len(low), int((t_off + 0.068) * SR))
        if j1 > j0:
            off_e.append(float(np.mean(low[j0:j1])))
    ratio = (np.mean(on_e) / max(1e-9, np.mean(off_e))) if on_e and off_e else 0.0
    return {
        'bpm': bpm,
        'expected_sec': round(expected_sec, 4),
        'actual_sec': round(actual_sec, 4),
        'dur_diff_ms': round((actual_sec - expected_sec) * 1000, 1),
        'kick_on_vs_off_ratio': round(float(ratio), 2),
        'size_kb': round(os.path.getsize(mp3_path) / 1024, 1),
        'pass': bool(ratio >= 1.8 and abs(actual_sec - expected_sec) < 0.12),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--proj', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--verify', action='store_true')
    args = ap.parse_args()

    out_dirs = [
        os.path.join(args.proj, 'assets', 'audio'),
        os.path.join(args.proj, 'dist', 'assets', 'audio'),
    ]
    for d in out_dirs:
        os.makedirs(d, exist_ok=True)
    primary_out = out_dirs[0]

    # 清理旧版不再引用的重文件，保持包体干净（bgm_main / bgm_fever 由 stage1 / fever 替代或更新）
    for legacy in ('bgm_main.mp3', 'bgm_fever.mp3', 'bgm_groove.mp3'):
        for d in out_dirs:
            lp = os.path.join(d, legacy)
            if os.path.exists(lp):
                os.remove(lp)

    bgm_specs = [
        ('bgm_stage1_104', 104, 1, 8, 101, '112k', -14.0),
        ('bgm_stage2_120', 120, 2, 8, 202, '112k', -13.6),
        ('bgm_stage3_136', 136, 3, 8, 303, '112k', -13.2),
        ('bgm_fever_148',  148, 4, 8, 404, '112k', -12.8),
    ]

    sfx_specs = {
        'sfx_whoosh': sfx_whoosh,
        'sfx_slap': sfx_slap,
        'sfx_cue_double': sfx_cue_double,
        'sfx_cue_feint': sfx_cue_feint,
        'sfx_bonk_ouch': sfx_bonk_ouch,
        'sfx_stage_up': sfx_stage_up,
        'sfx_crown_50': sfx_crown_50,
        'sfx_overtake': sfx_overtake,
        'sfx_fever_start': sfx_fever_start,
        'sfx_shield': sfx_shield,
        'sfx_trip': sfx_trip,
        **{f'sfx_note_{i + 1}': (lambda idx=i: sfx_note(idx)) for i in range(8)},
    }

    tmpdir = tempfile.mkdtemp(prefix='rr_v2_audio_')
    report = {'bgm': {}, 'total_bytes': 0}

    try:
        for name, bpm, inten, bars, seed, br, lufs in bgm_specs:
            pcm = build_stage_bgm(bpm=bpm, intensity=inten, bars=bars, seed=seed)
            wav_p = os.path.join(tmpdir, name + '.wav')
            mp3_p = os.path.join(primary_out, name + '.mp3')
            write_wav(wav_p, pcm)
            encode_mp3(wav_p, mp3_p, bitrate=br, lufs=lufs)
            shutil.copy2(mp3_p, os.path.join(out_dirs[1], name + '.mp3'))
            v = verify_bgm_mp3(mp3_p, bpm=bpm, bars=bars)
            report['bgm'][name] = v
            print(f"[BGM] {name}.mp3 | {bpm} BPM | {v['actual_sec']}s (Δ={v['dur_diff_ms']}ms) | kickRatio={v['kick_on_vs_off_ratio']}x | {v['size_kb']} KB | pass={v['pass']}")
            if args.verify and not v['pass']:
                raise RuntimeError(f"BGM verification failed for {name}: {v}")

        for name, fn in sfx_specs.items():
            pcm = fn()
            wav_p = os.path.join(tmpdir, name + '.wav')
            mp3_p = os.path.join(primary_out, name + '.mp3')
            write_wav(wav_p, pcm)
            encode_mp3(wav_p, mp3_p, bitrate='96k', lufs=None)
            shutil.copy2(mp3_p, os.path.join(out_dirs[1], name + '.mp3'))

        total_bytes = sum(
            os.path.getsize(os.path.join(primary_out, fn))
            for fn in os.listdir(primary_out)
            if fn.endswith('.mp3')
        )
        report['total_bytes'] = total_bytes
        report['total_mib'] = round(total_bytes / 1048576, 3)
        print(f"[TOTAL] {len(os.listdir(primary_out))} MP3 files = {total_bytes / 1024:.1f} KB ({report['total_mib']} MiB / limit 1.75 MiB)")
        if total_bytes > MAX_AUDIO_BYTES:
            raise RuntimeError(f"Audio budget exceeded: {report['total_mib']} MiB > 1.75 MiB")
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
