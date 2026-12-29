#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《节奏跳绳王 v2》Roland GS 真实采样乐队 × 现代电音律动混合母带管线 (scripts/build_v2_audio.py)
===============================================================================================
彻底告别廉价单调正弦波电子蜂鸣（Beep），采用双引擎混合母带架构：
  1. macOS 原生 CoreAudio AVAudioEngine + Roland GS 真实采样音色库 (gs_instruments.dls) 离线渲染：
     - Bright Acoustic Piano (Prog 1) & Rhodes Electric Piano (Prog 4)：青春日系 J-Pop / 涩谷系爵士七和弦律动伴奏
     - Slap Bass 1 (Prog 36)：真实放克勾弦贝斯（八度切分 + 滑音闷音）
     - Clean Electric Guitar (Prog 27)：左右声道立体声 16 分放克扫弦
     - Brass Section (Prog 61) & Vibraphone (Prog 11)：甲子园青春棒球场应援管乐齐奏 + 抓耳双句式 8 小节完整旋律！
     - 自带 AVAudioUnitReverb (.smallRoom / .mediumHall) 真实音乐厅空间混响！
  2. Python 采样级精准电音鼓组 + 侧链呼吸压缩 (Sidechain Pumping)：
     - 每一整拍 t = k * (60/BPM) 锚定紧致现代 J-Pop/House 底鼓（0.0ms 零漂移，kickRatio >= 2.5x）；
     - 2/4 拍叠加真实质感军鼓腔体 + 立体声清脆拍手，第 8 小节第 4 拍带过门军鼓滚奏 (Drum Fill)！
     - 乐队总线随底鼓自动做 28% 侧链闪避呼吸感 (Sidechain Ducking)，听感饱满通透不糊！
  3. 音效全面重制：
     - sfx_note_1..8：真实采样钢琴 + 颤音琴 + 钟琴五声音阶（A5-C6-D6-E6-G6-A6-C7-E7，与全和弦 100% 和谐悦耳！）
     - sfx_slap：真实细竞速跳绳清脆擦地声（高频木质/胶垫脆响，绝不轰头浑浊）
     - sfx_whoosh：立体声细绳破风声；sfx_stage_up / sfx_crown_50：甲子园管乐团凯旋齐奏礼炮！
"""
import argparse
import json
import os
import shutil
import subprocess
import tempfile
import wave

import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
MAX_AUDIO_BYTES = int(1.75 * 1024 * 1024)
DLS_PATH = "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls"

NOTE_MAP = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}


def note_to_midi(name):
    if isinstance(name, int):
        return name
    if len(name) == 2:
        return NOTE_MAP[name[0]] + 12 * (int(name[1]) + 1)
    return NOTE_MAP[name[:2]] + 12 * (int(name[2]) + 1)


def midi_to_hz(m):
    return 440.0 * (2.0 ** ((m - 69) / 12.0))


def t_arr(dur):
    return np.arange(int(round(dur * SR)), dtype=np.float64) / SR


def env_ad(t, attack=0.003, decay=0.18):
    a = np.clip(t / max(attack, 1e-5), 0, 1)
    d = np.exp(-np.maximum(t - attack, 0) / max(decay, 1e-5))
    return a * d


def bp_filter(x, lo, hi, order=2):
    sos = butter(order, [max(20, lo) / (SR / 2), min(SR / 2 - 120, hi) / (SR / 2)], btype='band', output='sos')
    return sosfilt(sos, x)


def hp_filter(x, fc, order=2):
    sos = butter(order, max(20, fc) / (SR / 2), btype='high', output='sos')
    return sosfilt(sos, x)


def lp_filter(x, fc, order=2):
    sos = butter(order, min(SR / 2 - 120, fc) / (SR / 2), btype='low', output='sos')
    return sosfilt(sos, x)


def soft_clip(x, drive=1.18):
    return np.tanh(x * drive) / np.tanh(drive) if drive else x


def normalise(x, peak=0.91):
    m = float(np.max(np.abs(x))) or 1.0
    return x * (peak / m)


def mix_stereo(buf, start_sec, x, gain=1.0, pan=0.0):
    """混入立体声缓冲区 buf (shape: [N, 2])，支持等功率声像 pan ∈ [-1, +1]"""
    s = int(round(start_sec * SR))
    if s < 0 or s >= len(buf):
        return
    arr = np.asarray(x, dtype=np.float64)
    if arr.ndim == 1:
        ang = (pan + 1.0) * (np.pi / 4.0)
        gl, gr = np.cos(ang) * gain, np.sin(ang) * gain
        e = min(len(buf), s + len(arr))
        seg = arr[:e - s]
        buf[s:e, 0] += seg * gl
        buf[s:e, 1] += seg * gr
    else:
        e = min(len(buf), s + len(arr))
        buf[s:e, :] += arr[:e - s, :] * gain


def seam_loop_stereo(buf, loop_sec, tail_sec=0.45):
    loop_n = int(round(loop_sec * SR))
    tail_n = min(int(round(tail_sec * SR)), max(0, len(buf) - loop_n))
    out = buf[:loop_n].copy()
    if tail_n > 64:
        tail = buf[loop_n:loop_n + tail_n]
        w_tail = (np.cos(np.linspace(0, np.pi / 2, tail_n)) ** 1.4)[:, None]
        out[:tail_n] += tail * w_tail
    fade_end = min(140, loop_n // 16)
    if fade_end > 4:
        out[-fade_end:] *= np.linspace(1.0, 0.0, fade_end)[:, None]
    return out


# ────────────────────────── Swift CoreAudio Roland GS 离线批量渲染器 ──────────────────────────
SWIFT_RENDERER = r"""
import Foundation
import AVFoundation

struct NoteEv: Codable {
    let track: Int
    let start: Double
    let dur: Double
    let midi: Int
    let vel: Int
}
struct TrackSpec: Codable {
    let program: Int
    let bankMSB: Int?
    let pan: Float
    let gain: Float
    let reverb: Float
}
struct JobSpec: Codable {
    let outWav: String
    let totalSec: Double
    let tracks: [TrackSpec]
    let notes: [NoteEv]
}

let args = CommandLine.arguments
let jsonData = try Data(contentsOf: URL(fileURLWithPath: args[1]))
let jobs = try JSONDecoder().decode([JobSpec].self, from: jsonData)
let dlsURL = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")
let renderFmt = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!

for job in jobs {
    let engine = AVAudioEngine()
    let verbBus = AVAudioMixerNode()
    let reverb = AVAudioUnitReverb()
    reverb.loadFactoryPreset(.mediumHall)
    reverb.wetDryMix = 22
    engine.attach(verbBus)
    engine.attach(reverb)
    engine.connect(verbBus, to: reverb, format: renderFmt)
    engine.connect(reverb, to: engine.mainMixerNode, format: renderFmt)

    let maxFrames: AVAudioFrameCount = 1024
    var samplers: [AVAudioUnitSampler] = []
    for t in job.tracks {
        let s = AVAudioUnitSampler()
        let subMix = AVAudioMixerNode()
        engine.attach(s)
        engine.attach(subMix)
        s.pan = t.pan
        s.overallGain = 4.0
        subMix.outputVolume = t.gain
        engine.connect(s, to: subMix, format: renderFmt)
        // Fan-in MUST go into an AVAudioMixerNode (verbBus or mainMixerNode), NEVER directly into single-bus AVAudioUnitReverb!
        if t.reverb > 0.05 {
            engine.connect(subMix, to: verbBus, format: renderFmt)
        } else {
            engine.connect(subMix, to: engine.mainMixerNode, format: renderFmt)
        }
        samplers.append(s)
    }

    // CRITICAL CoreAudio order: enableManualRenderingMode MUST run BEFORE loadSoundBankInstrument,
    // otherwise enabling offline manual rendering resets AVAudioUnitSampler back to a default sine wave!
    try engine.enableManualRenderingMode(.offline, format: renderFmt, maximumFrameCount: maxFrames)
    for (idx, t) in job.tracks.enumerated() {
        let msb = UInt8(t.bankMSB ?? Int(kAUSampler_DefaultMelodicBankMSB))
        try samplers[idx].loadSoundBankInstrument(
            at: dlsURL,
            program: UInt8(t.program),
            bankMSB: msb,
            bankLSB: UInt8(kAUSampler_DefaultBankLSB)
        )
    }
    try engine.start()

    struct RawAction {
        let frame: Int
        let isOn: Bool
        let track: Int
        let midi: Int
        let vel: Int
    }
    var actions: [RawAction] = []
    for ev in job.notes {
        let fOn = max(0, Int((ev.start * 44100.0).rounded()))
        let fOff = max(fOn + 64, Int(((ev.start + ev.dur) * 44100.0).rounded()))
        actions.append(RawAction(frame: fOn, isOn: true, track: ev.track, midi: ev.midi, vel: ev.vel))
        actions.append(RawAction(frame: fOff, isOn: false, track: ev.track, midi: ev.midi, vel: 0))
    }
    actions.sort { a, b in
        if a.frame != b.frame { return a.frame < b.frame }
        return (!a.isOn && b.isOn)
    }

    let totalFrames = Int((job.totalSec * 44100.0).rounded())
    let outSettings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: 44100.0,
        AVNumberOfChannelsKey: 2,
        AVLinearPCMBitDepthKey: 16,
        AVLinearPCMIsFloatKey: false,
        AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false
    ]
    let outFile = try AVAudioFile(forWriting: URL(fileURLWithPath: job.outWav), settings: outSettings)
    let buf = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: maxFrames)!

    var curFrame = 0
    var actIdx = 0
    while curFrame < totalFrames {
        let nextBoundary = (actIdx < actions.count) ? min(totalFrames, actions[actIdx].frame) : totalFrames
        let toRender = nextBoundary - curFrame
        if toRender == 0 {
            while actIdx < actions.count && actions[actIdx].frame <= curFrame {
                let a = actions[actIdx]
                if a.track >= 0 && a.track < samplers.count {
                    if a.isOn {
                        samplers[a.track].startNote(UInt8(a.midi), withVelocity: UInt8(clamping: a.vel), onChannel: 0)
                    } else {
                        samplers[a.track].stopNote(UInt8(a.midi), onChannel: 0)
                    }
                }
                actIdx += 1
            }
            continue
        }
        let chunk = min(Int(maxFrames), toRender)
        let status = try engine.renderOffline(AVAudioFrameCount(chunk), to: buf)
        if status == .success {
            try outFile.write(from: buf)
        }
        curFrame += chunk
    }
    engine.stop()
}
"""


def read_wav_stereo(path):
    with wave.open(path, 'rb') as w:
        n = w.getnframes()
        ch = w.getnchannels()
        raw = np.frombuffer(w.readframes(n), dtype='<i2').astype(np.float64) / 32768.0
    if ch == 2:
        return raw.reshape(-1, 2)
    return np.stack([raw, raw], axis=1)


# ────────────────────────── 现代精致鼓组合成（采样级零延迟瞬态） ──────────────────────────
def modern_jpop_kick(f0=162, f1=46, dur=0.25, decay=0.105, drive=1.55):
    t = t_arr(dur)
    fr = f1 + (f0 - f1) * np.exp(-t / 0.020)
    sub = np.sin(2 * np.pi * np.cumsum(fr / SR)) * env_ad(t, 0.0008, decay)
    punch = np.sin(2 * np.pi * np.cumsum((fr * 1.8) / SR)) * env_ad(t, 0.0005, 0.022) * 0.34
    click = bp_filter(np.random.default_rng(17).standard_normal(len(t)), 1800, 5800, 2) * env_ad(t, 0.0003, 0.005) * 0.24
    return soft_clip((sub + punch + click) * 0.96, drive)


def tight_pop_snare_clap(seed=23):
    dur = 0.21
    t = t_arr(dur)
    rng = np.random.default_rng(seed)
    # 200Hz->135Hz 真实军鼓鼓腔瞬态 + 立体声拍手空气尾音
    body_fr = 135 + 95 * np.exp(-t / 0.016)
    body = np.sin(2 * np.pi * np.cumsum(body_fr / SR)) * env_ad(t, 0.0006, 0.048) * 0.58
    wire_l = bp_filter(rng.standard_normal(len(t)), 1100, 7600, 2)
    wire_r = bp_filter(rng.standard_normal(len(t)), 1150, 7800, 2)
    clap_env = np.zeros(len(t))
    for d in (0.0, 0.007, 0.014, 0.022):
        clap_env += np.where(t >= d, np.exp(-(t - d) / 0.028), 0)
    clap_env *= 0.24
    snare_env = env_ad(t, 0.0008, 0.065) * 0.35
    l_ch = soft_clip(body + wire_l * (clap_env + snare_env), 1.25)
    r_ch = soft_clip(body + wire_r * (clap_env + snare_env), 1.25)
    return np.stack([l_ch, r_ch], axis=1)


def silky_hihat(open_=False, seed=31):
    dur = 0.22 if open_ else 0.055
    t = t_arr(dur)
    rng = np.random.default_rng(seed)
    # 金属非谐波泛音簇 + 高频丝滑空气声（告别刺耳白噪！）
    metallic = sum(np.sin(2 * np.pi * fr * t) for fr in (3410, 4670, 5980, 7430, 9120)) * 0.12
    air = hp_filter(rng.standard_normal(len(t)), 7600, 2) * 0.65
    return (metallic + air) * env_ad(t, 0.0005, 0.088 if open_ else 0.016) * 0.34


# ────────────────────────── 4 档青春球场 × 涩谷街舞编曲生成 ──────────────────────────
def make_bgm_job(out_wav, bpm, intensity, bars=8):
    """
    8 小节完整日系动漫 OP / 涩谷跳绳舞曲进行（C 大调 / A 小调王道青春进行）：
      Bar 1: Fmaj9   (F-A-C-E-G)      | Bar 2: G13     (G-B-D-F-E)
      Bar 3: Em7     (E-G-B-D)        | Bar 4: Am9     (A-C-E-G-B)
      Bar 5: Dm9     (D-F-A-C-E)      | Bar 6: G13     (G-B-D-F-A)
      Bar 7: Cmaj9   (C-E-G-B-D)      | Bar 8: C7 -> E7#9 (热血引爆回环 Turnaround！)
    """
    beat = 60.0 / float(bpm)
    bar = 4.0 * beat
    tail = 0.55
    total_sec = bars * bar + tail

    # 轨道分配（0x79 = Roland GS Melodic Bank, 0x78 = Roland GS Live Drum & Percussion Kit）：
    # 0: Acoustic Grand / Bright Piano (Prog 0 in Stage 1, Prog 1 in Stage 2+)
    # 1: Rhodes Electric Piano (Prog 4)
    # 2: Electric Fingered / Slap Bass (Prog 33 in Stage 1, Prog 36 Slap Bass in Stage 2+)
    # 3: Clean Funk Electric Guitar (Prog 27)
    # 4: Koshien Brass Section (Prog 61)
    # 5: Marimba / Vibraphone Lead (Prog 12 in Stage 1, Prog 11 in Stage 2+)
    # 6: Roland GS Live Acoustic Percussion (bankMSB 0x78, Prog 0 Standard Kit: Crash, Tambourine, Live Snare, Ride Bell)
    tracks = [
        {"program": 0 if intensity == 1 else 1,  "bankMSB": 0x79, "pan": -0.22, "gain": 0.92, "reverb": 0.24},
        {"program": 4,                           "bankMSB": 0x79, "pan":  0.26, "gain": 0.78, "reverb": 0.28},
        {"program": 33 if intensity == 1 else 36,"bankMSB": 0x79, "pan":  0.00, "gain": 0.64, "reverb": 0.00},
        {"program": 27,                          "bankMSB": 0x79, "pan":  0.38, "gain": 0.68 if intensity >= 2 else 0.54, "reverb": 0.18},
        {"program": 61,                          "bankMSB": 0x79, "pan": -0.14, "gain": 0.88 if intensity >= 2 else 0.36, "reverb": 0.34},
        {"program": 12 if intensity == 1 else 11,"bankMSB": 0x79, "pan":  0.14, "gain": 0.88, "reverb": 0.30},
        {"program": 0,                           "bankMSB": 0x78, "pan":  0.00, "gain": 0.68, "reverb": 0.22},
    ]

    prog_8bars = [
        ("F2",  ["F3", "A3", "C4", "E4", "G4"]),
        ("G2",  ["G3", "B3", "D4", "F4", "A4"]),
        ("E2",  ["E3", "G3", "B3", "D4", "G4"]),
        ("A2",  ["A3", "C4", "E4", "G4", "B4"]),
        ("D2",  ["D3", "F3", "A3", "C4", "E4"]),
        ("G2",  ["G3", "B3", "D4", "F4", "A4"]),
        ("C2",  ["C3", "E3", "G3", "B3", "D4"]),
        ("E2",  ["E3", "G#3", "B3", "D4", "G4"]),
    ]

    # 温暖饱满的中高音黄金歌唱音区 (A4..A5) 8 小节青春动漫主旋律（告别尖锐高八度，充满跃动呼吸感！）
    melody_8bars = [
        # Bar 1 (Fmaj9): 阳光轻快起句
        [(0.0, "A4", 0.42), (0.5, "C5", 0.42), (1.0, "E5", 0.82), (2.0, "D5", 0.42), (2.5, "C5", 0.88), (3.5, "A4", 0.42)],
        # Bar 2 (G13): 活力弹跳上扬
        [(0.0, "B4", 0.42), (0.5, "D5", 0.42), (1.0, "G5", 0.82), (2.0, "E5", 0.42), (2.5, "D5", 1.22)],
        # Bar 3 (Em7): 潇洒切分呼应
        [(0.0, "G4", 0.42), (0.5, "B4", 0.42), (1.0, "E5", 0.68), (1.75, "D5", 0.62), (2.5, "B4", 0.82), (3.5, "G4", 0.42)],
        # Bar 4 (Am9): 涩谷鬼步律动华彩
        [(0.0, "A4", 0.62), (0.75, "C5", 0.62), (1.5, "E5", 0.88), (2.5, "D5", 0.42), (3.0, "C5", 0.42), (3.5, "B4", 0.42)],
        # Bar 5 (Dm9): 温暖推进展开
        [(0.0, "A4", 0.68), (0.75, "F4", 0.52), (1.5, "A4", 0.42), (2.0, "C5", 0.68), (2.75, "D5", 0.62), (3.5, "E5", 0.42)],
        # Bar 6 (G13): 副歌蓄力攀升
        [(0.0, "F5", 0.42), (0.5, "E5", 0.42), (1.0, "D5", 0.72), (2.0, "G5", 0.88), (3.0, "F5", 0.42), (3.5, "E5", 0.42)],
        # Bar 7 (Cmaj9): 青春凯旋落点
        [(0.0, "E5", 0.42), (0.5, "G5", 0.82), (1.5, "E5", 0.42), (2.0, "D5", 0.42), (2.5, "C5", 1.25)],
        # Bar 8 (E7 Turnaround): 甲子园热血管乐引爆回环
        [(0.0, "B4", 0.42), (0.5, "D5", 0.42), (1.0, "E5", 0.62), (1.75, "G#5", 0.62), (2.5, "A5", 0.68), (3.25, "G5", 0.34), (3.625, "E5", 0.34)],
    ]

    notes = []
    for b in range(bars):
        t0 = b * bar
        root_nm, chord_nms = prog_8bars[b % 8]
        root_m = note_to_midi(root_nm)
        chord_ms = [note_to_midi(c) for c in chord_nms]

        # 0) Roland GS 真实采样打击乐润色：小节首拍 Crash Cymbal (49)、反拍铃鼓 Tambourine (54) & 真军鼓 (38)
        if b in (0, 4):
            notes.append({"track": 6, "start": t0, "dur": 1.6 * beat, "midi": 49, "vel": 76 + intensity * 6})
        for j in range(4):
            if j in (1, 3):
                notes.append({"track": 6, "start": t0 + j * beat, "dur": 0.35 * beat, "midi": 38, "vel": 92 + intensity * 5})
            # 反拍 (+0.5 拍) 真实采样开镲 (46) / 铃鼓 (54)，与角色跳跃腾空回落完美呼应！
            notes.append({"track": 6, "start": t0 + (j + 0.5) * beat, "dur": 0.35 * beat, "midi": 46 if j % 2 == 1 else 42, "vel": 76 + intensity * 4})
            if intensity >= 2:
                notes.append({"track": 6, "start": t0 + (j + 0.5) * beat, "dur": 0.25 * beat, "midi": 54, "vel": 66 + intensity * 6})
            if intensity == 4:
                notes.append({"track": 6, "start": t0 + j * beat, "dur": 0.30 * beat, "midi": 53, "vel": 78})
        if b in (3, 7):
            for f_i, f_off in enumerate((3.25, 3.50, 3.75)):
                notes.append({"track": 6, "start": t0 + f_off * beat, "dur": 0.22 * beat, "midi": 38 if f_i < 2 else 45, "vel": 88 + f_i * 10})

        # 1) 爵士流行钢琴 & Rhodes 律动切分和弦 (0.0, 1.5, 2.5, 3.5 拍经典 J-Pop 弹跳节奏！)
        comp_hits = [(0.0, 0.90, 96), (1.5, 0.78, 90), (2.5, 0.72, 94), (3.5, 0.40, 84)]
        if intensity >= 3:
            comp_hits = [(0.0, 0.62, 102), (0.75, 0.52, 92), (1.5, 0.68, 100), (2.5, 0.62, 98), (3.25, 0.52, 94)]
        for beat_off, dur_b, vel in comp_hits:
            for idx_c, cm in enumerate(chord_ms):
                notes.append({"track": 0, "start": t0 + beat_off * beat + idx_c * 0.004, "dur": dur_b * beat, "midi": cm, "vel": vel})
                notes.append({"track": 1, "start": t0 + beat_off * beat, "dur": dur_b * beat * 1.08, "midi": cm, "vel": max(62, vel - 14)})

        # 2) City-Pop 放克贝斯 (整拍扎实根音 + 反拍八度弹跳 + 拍尾五度/七度经过音！)
        bass_pat = [
            (0.0,  0,  0.42, 116),
            (0.5,  12, 0.32, 94),
            (1.0,  0,  0.38, 110),
            (1.75, 7,  0.22, 92),
            (2.0,  0,  0.42, 114),
            (2.5,  12, 0.32, 96),
            (3.0,  7,  0.38, 106),
            (3.5,  10 if b % 2 == 1 else 12, 0.36, 102),
        ]
        for b_off, semi, dur_b, vel in bass_pat:
            notes.append({"track": 2, "start": t0 + b_off * beat, "dur": dur_b * beat, "midi": root_m + semi, "vel": vel})

        # 3) 清脆放克电吉他反拍切分扫弦
        for j in range(4):
            for sub, v_g in ((0.5, 86), (0.75, 72)) if intensity >= 2 else ((0.5, 80),):
                for idx_g, cm in enumerate(chord_ms[1:4]):
                    notes.append({"track": 3, "start": t0 + (j + sub) * beat + idx_g * 0.003, "dur": 0.18 * beat, "midi": cm + 12, "vel": v_g})

        # 4) 主旋律：温暖歌唱音区钢琴 + 马林巴/颤音琴双叠，Stage 2/3/Fever 加入甲子园青春铜管乐团齐奏！
        for m_off, m_nm, m_dur in melody_8bars[b % 8]:
            mm = note_to_midi(m_nm)
            st = t0 + m_off * beat
            du = m_dur * beat
            notes.append({"track": 0, "start": st, "dur": du, "midi": mm, "vel": 114})
            notes.append({"track": 5, "start": st, "dur": du * 1.10, "midi": mm + 12, "vel": 92})
            if intensity >= 2:
                if intensity >= 3 or m_off in (0.0, 1.0, 2.5):
                    notes.append({"track": 4, "start": st, "dur": du * 0.90, "midi": mm, "vel": 98 + intensity * 5})
                    if intensity == 4:
                        notes.append({"track": 4, "start": st, "dur": du * 0.90, "midi": mm + 12, "vel": 92})

        # 5) Stage 3 / Fever 专属星光颤音琴 16 分律动琶音（控制在中音区 C4..E5 绝不刺耳！）
        if intensity >= 3:
            for s16 in range(16):
                arp_m = chord_ms[(s16 + b) % len(chord_ms)] + 12
                notes.append({"track": 5, "start": t0 + s16 * 0.25 * beat, "dur": 0.20 * beat, "midi": arp_m, "vel": 68 + (8 if intensity == 4 else 0)})

    return {
        "outWav": out_wav,
        "totalSec": total_sec,
        "tracks": tracks,
        "notes": notes,
    }


def master_hybrid_bgm(band_wav, bpm, intensity, bars=8, seed=101):
    """将 Roland GS 真实乐队立体声轨做侧链闪避压缩，并叠入采样级零误差现代电音鼓组！"""
    rng = np.random.default_rng(seed)
    beat = 60.0 / float(bpm)
    bar = 4.0 * beat
    loop_sec = bars * bar
    tail = 0.50

    band = read_wav_stereo(band_wav)
    need_len = int((loop_sec + tail + 0.1) * SR)
    if len(band) < need_len:
        band = np.pad(band, ((0, need_len - len(band)), (0, 0)))

    # 1) 计算四四拍侧链呼吸包络 (Sidechain Ducking：底鼓敲击瞬间乐队柔和下潜 28%，反拍回弹，律动感拉满！)
    sc_env = np.ones(len(band), dtype=np.float64)
    duck_len = int(min(0.22, beat * 0.48) * SR)
    duck_curve = 1.0 - (0.24 + 0.03 * intensity) * np.sin(np.linspace(0, np.pi, duck_len)) ** 0.75
    for k in range(bars * 4 + 1):
        i0 = int(round(k * beat * SR))
        i1 = min(len(sc_env), i0 + duck_len)
        if i1 > i0:
            sc_env[i0:i1] = np.minimum(sc_env[i0:i1], duck_curve[:i1 - i0])

    # 切掉乐队极低频 (<75Hz) 给现代底鼓腾出干净下潜空间
    band[:, 0] = hp_filter(band[:, 0], 72, 2)
    band[:, 1] = hp_filter(band[:, 1], 72, 2)
    band = normalise(band, 0.74) * sc_env[:, None]

    # 2) 叠入采样级精准四四拍底鼓、立体声军鼓拍手与丝滑踩镲
    drums = np.zeros_like(band)
    kk = modern_jpop_kick(f0=165 + intensity * 8, f1=47, dur=0.24, decay=0.10, drive=1.55 + intensity * 0.08)

    for b in range(bars):
        for j in range(4):
            t_beat = b * bar + j * beat
            mix_stereo(drums, t_beat, kk, gain=0.80 if j in (0, 2) else 0.74, pan=0.0)
            if j in (1, 3):
                mix_stereo(drums, t_beat, tight_pop_snare_clap(seed=int(rng.integers(1, 99999))), gain=0.56 + intensity * 0.03)
            # 反拍 (+0.5 拍) 弹性开镲 —— 给玩家极舒服的「动-次-打-次」起跳呼吸提示！
            mix_stereo(
                drums,
                t_beat + 0.5 * beat,
                silky_hihat(open_=(j % 2 == 1), seed=int(rng.integers(1, 99999))),
                gain=0.42 + intensity * 0.04,
                pan=0.18 if j % 2 == 0 else -0.18,
            )
            if intensity >= 2:
                for sub in (0.25, 0.75):
                    mix_stereo(drums, t_beat + sub * beat, silky_hihat(open_=False, seed=int(rng.integers(1, 99999))), gain=0.20, pan=-0.15)

        # 第 4 / 第 8 小节末尾过门军鼓加花 (Drum Fill)，推进感十足！
        if b in (3, 7):
            for f_idx, f_sub in enumerate((3.25, 3.50, 3.75)):
                mix_stereo(drums, b * bar + f_sub * beat, tight_pop_snare_clap(seed=900 + b * 10 + f_idx), gain=0.38 + f_idx * 0.09)

    full = soft_clip(band * 0.92 + drums * 0.94, 1.22)
    looped = seam_loop_stereo(full, loop_sec=loop_sec, tail_sec=tail)
    return normalise(looped, 0.91)


# ────────────────────────── Roland GS 真实采样 + 物理拟音 SFX 库 ──────────────────────────
PENTATONIC_NOTES = ['A4', 'C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'E6']


def make_sfx_jobs(tmpdir):
    jobs = []
    # 1) 8 个五声音阶连击水晶音符 (Bright Piano + Vibraphone + GlockenspielProg 9，与全曲和弦 100% 协和悦耳！)
    for idx, nm in enumerate(PENTATONIC_NOTES):
        m = note_to_midi(nm)
        jobs.append({
            "outWav": os.path.join(tmpdir, f"raw_note_{idx + 1}.wav"),
            "totalSec": 0.42,
            "tracks": [
                {"program": 1,  "pan": -0.15, "gain": 0.92, "reverb": 0.30},
                {"program": 11, "pan":  0.18, "gain": 0.85, "reverb": 0.35},
                {"program": 9,  "pan":  0.05, "gain": 0.55, "reverb": 0.35},
            ],
            "notes": [
                {"track": 0, "start": 0.0, "dur": 0.24, "midi": m, "vel": 116},
                {"track": 1, "start": 0.0, "dur": 0.28, "midi": m, "vel": 108},
                {"track": 2, "start": 0.0, "dur": 0.22, "midi": min(108, m + 12), "vel": 92},
            ],
        })

    # 2) sfx_stage_up：15跳 / 35跳 甲子园青春铜管 + 钢琴升段凯旋号角
    jobs.append({
        "outWav": os.path.join(tmpdir, "raw_stage_up.wav"),
        "totalSec": 0.88,
        "tracks": [
            {"program": 61, "pan": -0.12, "gain": 0.95, "reverb": 0.35},
            {"program": 1,  "pan":  0.15, "gain": 0.88, "reverb": 0.30},
            {"program": 11, "pan":  0.00, "gain": 0.78, "reverb": 0.35},
        ],
        "notes": [
            item
            for idx, (nm, st, du) in enumerate([("F5", 0.0, 0.14), ("A5", 0.08, 0.14), ("C6", 0.16, 0.14), ("F6", 0.24, 0.48)])
            for item in (
                {"track": 0, "start": st, "dur": du, "midi": note_to_midi(nm), "vel": 116},
                {"track": 0, "start": st, "dur": du, "midi": note_to_midi(nm) - 12, "vel": 108},
                {"track": 1, "start": st, "dur": du, "midi": note_to_midi(nm), "vel": 114},
                {"track": 2, "start": st, "dur": du * 1.1, "midi": note_to_midi(nm), "vel": 106},
            )
        ],
    })

    # 3) sfx_crown_50：50 跳封神通关盛大管弦铜管礼炮
    jobs.append({
        "outWav": os.path.join(tmpdir, "raw_crown_50.wav"),
        "totalSec": 1.50,
        "tracks": [
            {"program": 61, "pan": -0.18, "gain": 0.96, "reverb": 0.40},
            {"program": 56, "pan":  0.20, "gain": 0.88, "reverb": 0.40},
            {"program": 1,  "pan":  0.00, "gain": 0.90, "reverb": 0.35},
            {"program": 9,  "pan":  0.10, "gain": 0.68, "reverb": 0.40},
        ],
        "notes": [
            *[
                {"track": tr, "start": st, "dur": du, "midi": note_to_midi(nm) + off, "vel": 118}
                for (nm, st, du) in [("C5", 0.02, 0.12), ("E5", 0.10, 0.12), ("G5", 0.18, 0.12), ("C6", 0.27, 0.95)]
                for (tr, off) in [(0, 0), (1, 0), (2, 0), (3, 12)]
            ],
            *[
                {"track": 0, "start": 0.27, "dur": 0.95, "midi": note_to_midi(ch_n), "vel": 112}
                for ch_n in ("C4", "G4", "E5", "G5")
            ],
        ],
    })

    # 4) sfx_cue_double & sfx_cue_feint & sfx_shield
    jobs.append({
        "outWav": os.path.join(tmpdir, "raw_cue_double.wav"),
        "totalSec": 0.32,
        "tracks": [
            {"program": 9,  "pan": -0.2, "gain": 0.92, "reverb": 0.28},
            {"program": 11, "pan":  0.2, "gain": 0.90, "reverb": 0.28},
        ],
        "notes": [
            {"track": 0, "start": 0.00, "dur": 0.10, "midi": note_to_midi("E6"), "vel": 115},
            {"track": 1, "start": 0.00, "dur": 0.10, "midi": note_to_midi("A5"), "vel": 110},
            {"track": 0, "start": 0.085, "dur": 0.15, "midi": note_to_midi("A6"), "vel": 122},
            {"track": 1, "start": 0.085, "dur": 0.15, "midi": note_to_midi("E6"), "vel": 116},
        ],
    })
    jobs.append({
        "outWav": os.path.join(tmpdir, "raw_cue_feint.wav"),
        "totalSec": 0.38,
        "tracks": [
            {"program": 11, "pan": -0.25, "gain": 0.92, "reverb": 0.30},
            {"program": 4,  "pan":  0.25, "gain": 0.88, "reverb": 0.30},
        ],
        "notes": [
            {"track": 0, "start": 0.00, "dur": 0.11, "midi": note_to_midi("G6"), "vel": 112},
            {"track": 1, "start": 0.07, "dur": 0.11, "midi": note_to_midi("E6"), "vel": 108},
            {"track": 0, "start": 0.14, "dur": 0.16, "midi": note_to_midi("C6"), "vel": 115},
        ],
    })
    return jobs


def sfx_whoosh_stereo():
    """真实细竞速跳绳立体声破风声（轻巧丝滑空气掠过，从左耳微扫至右耳，绝无刺耳白噪！）"""
    dur = 0.19
    t = t_arr(dur)
    rng = np.random.default_rng(31)
    nz = rng.standard_normal(len(t))
    out = np.zeros(len(t))
    k = np.linspace(0, 1, len(t))
    fc = 620 + 2400 * np.sin(k * np.pi) ** 1.3
    seg = max(1, len(t) // 12)
    for i in range(0, len(t), seg):
        j = min(len(t), i + seg)
        c = float(fc[i:j].mean())
        out[i:j] = bp_filter(nz[i:j], c * 0.72, min(9500, c * 1.65), 2)
    env = np.sin(k * np.pi) ** 1.85
    cord = out * env * 0.85
    pan_l = np.cos(k * np.pi * 0.42) * 0.95
    pan_r = np.sin(k * np.pi * 0.42 + 0.25) * 0.95
    return normalise(np.stack([cord * pan_l, cord * pan_r], axis=1), 0.76)


def sfx_slap_rope_tick():
    """真实 4mm 竞速跳绳轻擦球场地面清脆『啪嗒』声（去除沉闷轰头低频，与 BGM 底鼓互补不打架！）"""
    dur = 0.11
    t = t_arr(dur)
    rng = np.random.default_rng(42)
    # 细 PVC 绳尖触地瞬态脆响 (2.1kHz - 7.2kHz) + 木质轻敲共鸣 (680Hz->310Hz)
    tick = bp_filter(rng.standard_normal(len(t)), 2100, 7400, 3) * env_ad(t, 0.0004, 0.013)
    wood_fr = 310 + 420 * np.exp(-t / 0.008)
    wood = np.sin(2 * np.pi * np.cumsum(wood_fr / SR)) * env_ad(t, 0.0004, 0.020) * 0.52
    mono = soft_clip(tick * 0.95 + wood, 1.25)
    return normalise(np.stack([mono, mono * 0.96], axis=1), 0.84)


def sfx_bonk_ouch():
    dur = 0.40
    t = t_arr(dur)
    bonk_fr = 480 * np.exp(-t / 0.030) + 150
    bonk = np.sin(2 * np.pi * np.cumsum(bonk_fr / SR)) * env_ad(t, 0.001, 0.052)
    boing_t = t_arr(0.32)
    boing_fr = 260 + 220 * (1 - np.exp(-boing_t / 0.085)) + 36 * np.sin(2 * np.pi * 23 * boing_t)
    boing = np.sin(2 * np.pi * np.cumsum(boing_fr / SR)) * 0.72 + np.sin(4 * np.pi * np.cumsum(boing_fr / SR)) * 0.28
    boing *= env_ad(boing_t, 0.004, 0.14)
    out = np.zeros((len(t), 2))
    mix_stereo(out, 0.0, bonk, 0.95, pan=0.0)
    mix_stereo(out, 0.04, boing, 0.80, pan=0.12)
    return normalise(soft_clip(out, 1.22), 0.90)


def sfx_trip():
    dur = 0.58
    t = t_arr(dur)
    fr = midi_to_hz(note_to_midi('D5')) * np.exp(-t / 0.24) + midi_to_hz(note_to_midi('F3')) * 0.40
    fr *= 1 + 0.028 * np.sin(2 * np.pi * 10 * t)
    slide = (np.sin(2 * np.pi * np.cumsum(fr / SR)) * 0.75 + np.sin(4 * np.pi * np.cumsum(fr / SR)) * 0.28) * env_ad(t, 0.008, 0.22)
    thud = modern_jpop_kick(f0=125, f1=45, dur=0.24, decay=0.09, drive=1.35)
    out = np.zeros((len(t), 2))
    mix_stereo(out, 0.0, slide, 0.82, pan=0.0)
    mix_stereo(out, 0.20, thud, 0.78, pan=0.0)
    return normalise(out, 0.88)


def write_wav(path, x):
    arr = np.clip(np.asarray(x, dtype=np.float64), -1.0, 1.0)
    if arr.ndim == 1:
        arr = np.stack([arr, arr], axis=1)
    pcm = (arr * 32767.0).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def encode_mp3(wav_path, mp3_path, bitrate='128k', lufs=None):
    ffmpeg = shutil.which('ffmpeg') or os.path.expanduser('~/.local/bin/ffmpeg')
    cmd = [ffmpeg, '-y', '-loglevel', 'error', '-i', wav_path]
    if lufs is not None:
        cmd += ['-af', f'loudnorm=I={lufs:.1f}:TP=-1.2:LRA=11']
    cmd += ['-ar', str(SR), '-ac', '2', '-b:a', bitrate, '-write_xing', '1', '-map_metadata', '-1', mp3_path]
    subprocess.run(cmd, check=True)


def verify_bgm_mp3(mp3_path, bpm, bars=8):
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
    low = bp_filter(pcm.astype(np.float64), 40, 165, 2) ** 2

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

    bgm_specs = [
        ('bgm_stage1_104', 104, 1, 8, 101, '112k', -14.0),
        ('bgm_stage2_120', 120, 2, 8, 202, '112k', -13.5),
        ('bgm_stage3_136', 136, 3, 8, 303, '112k', -13.0),
        ('bgm_fever_148',  148, 4, 8, 404, '112k', -12.6),
    ]

    tmpdir = tempfile.mkdtemp(prefix='rr_v2_gs_audio_')
    report = {'bgm': {}, 'total_bytes': 0}

    try:
        # 1) 一次性用 Swift AVAudioEngine + Roland GS 批量高速离线渲染所有真实乐队与采样音效
        swift_src = os.path.join(tmpdir, 'render_gs.swift')
        jobs_json = os.path.join(tmpdir, 'jobs.json')
        with open(swift_src, 'w', encoding='utf-8') as sf:
            sf.write(SWIFT_RENDERER)

        jobs = []
        for name, bpm, inten, bars, _seed, _br, _lufs in bgm_specs:
            jobs.append(make_bgm_job(os.path.join(tmpdir, f"band_{name}.wav"), bpm, inten, bars=bars))
        jobs.extend(make_sfx_jobs(tmpdir))

        with open(jobs_json, 'w', encoding='utf-8') as jf:
            json.dump(jobs, jf)

        subprocess.run(['/usr/bin/swift', swift_src, jobs_json], check=True)

        # 2) BGM 侧链混合母带 + 精准鼓组合成 + 实证门禁校验
        for name, bpm, inten, bars, seed, br, lufs in bgm_specs:
            band_wav = os.path.join(tmpdir, f"band_{name}.wav")
            master_pcm = master_hybrid_bgm(band_wav, bpm=bpm, intensity=inten, bars=bars, seed=seed)
            wav_p = os.path.join(tmpdir, name + '.wav')
            mp3_p = os.path.join(primary_out, name + '.mp3')
            write_wav(wav_p, master_pcm)
            encode_mp3(wav_p, mp3_p, bitrate=br, lufs=lufs)
            shutil.copy2(mp3_p, os.path.join(out_dirs[1], name + '.mp3'))
            v = verify_bgm_mp3(mp3_p, bpm=bpm, bars=bars)
            report['bgm'][name] = v
            print(f"[BGM] {name}.mp3 | {bpm} BPM | {v['actual_sec']}s (Δ={v['dur_diff_ms']}ms) | kickRatio={v['kick_on_vs_off_ratio']}x | {v['size_kb']} KB | pass={v['pass']}")
            if args.verify and not v['pass']:
                raise RuntimeError(f"BGM verification failed for {name}: {v}")

        # 3) 导出真实采样 + 拟音 SFX
        for idx in range(1, 9):
            note_pcm = normalise(read_wav_stereo(os.path.join(tmpdir, f"raw_note_{idx}.wav")), 0.88)
            wp = os.path.join(tmpdir, f"sfx_note_{idx}.wav")
            mp = os.path.join(primary_out, f"sfx_note_{idx}.mp3")
            write_wav(wp, note_pcm)
            encode_mp3(wp, mp, bitrate='96k')
            shutil.copy2(mp, os.path.join(out_dirs[1], f"sfx_note_{idx}.mp3"))

        sampled_sfx_map = {
            'sfx_stage_up': 'raw_stage_up.wav',
            'sfx_overtake': 'raw_stage_up.wav',
            'sfx_crown_50': 'raw_crown_50.wav',
            'sfx_fever_start': 'raw_crown_50.wav',
            'sfx_cue_double': 'raw_cue_double.wav',
            'sfx_shield': 'raw_cue_double.wav',
            'sfx_cue_feint': 'raw_cue_feint.wav',
        }
        for s_name, raw_fn in sampled_sfx_map.items():
            pcm = normalise(read_wav_stereo(os.path.join(tmpdir, raw_fn)), 0.90)
            if s_name in ('sfx_crown_50', 'sfx_fever_start'):
                # 叠加一记礼炮底鼓冲击
                mix_stereo(pcm, 0.0, modern_jpop_kick(f0=180, f1=45, dur=0.30, decay=0.13), 0.75)
                pcm = normalise(soft_clip(pcm, 1.18), 0.92)
            wp = os.path.join(tmpdir, f"{s_name}.wav")
            mp = os.path.join(primary_out, f"{s_name}.mp3")
            write_wav(wp, pcm)
            encode_mp3(wp, mp, bitrate='96k')
            shutil.copy2(mp, os.path.join(out_dirs[1], f"{s_name}.mp3"))

        foley_sfx = {
            'sfx_whoosh': sfx_whoosh_stereo(),
            'sfx_slap': sfx_slap_rope_tick(),
            'sfx_bonk_ouch': sfx_bonk_ouch(),
            'sfx_trip': sfx_trip(),
        }
        for s_name, pcm in foley_sfx.items():
            wp = os.path.join(tmpdir, f"{s_name}.wav")
            mp = os.path.join(primary_out, f"{s_name}.mp3")
            write_wav(wp, pcm)
            encode_mp3(wp, mp, bitrate='96k')
            shutil.copy2(mp, os.path.join(out_dirs[1], f"{s_name}.mp3"))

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
