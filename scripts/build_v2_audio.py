#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《跳绳大试炼 50！ v5》「青春甲子园真乐队伴奏留白 × 玩家主奏合奏」原创互动配乐与同源音效管线
===========================================================================================
设计核心（彻底解决 BGM 与动作音效割裂、抢戏或电子单薄感）：
  1. 彻底替换旧版满编抢戏的电子长笛/锯齿波背景曲，采用 AVAudioEngine 真实采样乐队 + 44.1kHz 录音棚母带处理，
     原生零变速录制三档速度 (104 / 120 / 136 BPM) + 同速分层 Fever 狂欢轨的日系青春球场 City-Pop / Shibuya-kei 律动伴奏：
     - 配器：原声三角钢琴 (Grand Piano) + 温暖 Rhodes 电钢 + 清音 Funk 电吉他反拍切分扫弦 + 真实指弹/击勾电贝斯
       + 录音棚分层真鼓组 + Stage 2/3/Fever 递进弦乐铺底与甲子园铜管乐队喝彩！
     - 留白互补编曲 (Call & Response Pocket Arrangement)：
       伴奏乐队的钢琴与吉他重点在反拍 (+0.5 / +0.75 / +1.5 / +2.5) 切分律动（「乐队呼唤 Call」），
       在每一整拍正拍底鼓上主动腾出中央 440~1200Hz 主奏席位，等待玩家起跳落音（「玩家应答 Response」）。
  2. 动作音效与 BGM 100% 出自同一支乐队、同一间录音室混响、同一温暖歌唱音区 (A4..D6, 440~1174Hz)：
     - sfx_note_1..8 由与 BGM 完全同源的「三角钢琴右手颗粒跳音 + 温暖颤音琴 + 清音吉他泛音 + 轻巧铃鼓拍点」合奏录制，
       彻底告别旧版刺耳的 D7(2349Hz) 玩具钟琴与电子哔哔声；玩家每跳一下，就像亲自在乐队里弹响主旋律并敲响手铃！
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

NOTE_MAP = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}

# 温暖悦耳歌唱级中音区 D6/9 和弦内音阶梯 (440Hz..1174Hz，比旧版高音钟琴温暖整整一个八度！)
D_MAJOR_BAND_NOTES = ['A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6']

SWIFT_BAND_RENDERER = r"""
import Foundation
import AVFoundation

struct NoteEv: Codable { let track: Int; let start: Double; let dur: Double; let midi: Int; let vel: Int }
struct TrackSpec: Codable { let program: Int; let bankMSB: Int?; let pan: Float; let gain: Float; let reverb: Float }
struct JobSpec: Codable { let outWav: String; let totalSec: Double; let wetMix: Float; let tracks: [TrackSpec]; let notes: [NoteEv] }

let jsonData = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
let jobs = try JSONDecoder().decode([JobSpec].self, from: jsonData)
let dlsURL = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")
let renderFmt = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!

for job in jobs {
    let engine = AVAudioEngine()
    let verbBus = AVAudioMixerNode()
    let reverb = AVAudioUnitReverb()
    reverb.loadFactoryPreset(.mediumRoom)
    reverb.wetDryMix = job.wetMix
    engine.attach(verbBus)
    engine.attach(reverb)
    engine.connect(verbBus, to: reverb, format: renderFmt)
    engine.connect(reverb, to: engine.mainMixerNode, format: renderFmt)

    let maxFrames: AVAudioFrameCount = 1024
    var samplers: [AVAudioUnitSampler] = []
    for t in job.tracks {
        let s = AVAudioUnitSampler()
        let subMix = AVAudioMixerNode()
        engine.attach(s); engine.attach(subMix)
        s.pan = t.pan; s.overallGain = 3.5
        subMix.outputVolume = t.gain
        engine.connect(s, to: subMix, format: renderFmt)
        engine.connect(subMix, to: (t.reverb > 0.05 ? verbBus : engine.mainMixerNode), format: renderFmt)
        samplers.append(s)
    }

    try engine.enableManualRenderingMode(.offline, format: renderFmt, maximumFrameCount: maxFrames)
    for (idx, t) in job.tracks.enumerated() {
        let msb = UInt8(t.bankMSB ?? Int(kAUSampler_DefaultMelodicBankMSB))
        try samplers[idx].loadSoundBankInstrument(at: dlsURL, program: UInt8(t.program), bankMSB: msb, bankLSB: UInt8(kAUSampler_DefaultBankLSB))
    }
    try engine.start()

    struct RawAction { let frame: Int; let isOn: Bool; let track: Int; let midi: Int; let vel: Int }
    var actions: [RawAction] = []
    for ev in job.notes {
        let fOn = max(0, Int((ev.start * 44100.0).rounded()))
        let fOff = max(fOn + 64, Int(((ev.start + ev.dur) * 44100.0).rounded()))
        actions.append(RawAction(frame: fOn, isOn: true, track: ev.track, midi: ev.midi, vel: ev.vel))
        actions.append(RawAction(frame: fOff, isOn: false, track: ev.track, midi: ev.midi, vel: 0))
    }
    actions.sort { a, b in a.frame != b.frame ? a.frame < b.frame : (!a.isOn && b.isOn) }

    let totalFrames = Int((job.totalSec * 44100.0).rounded())
    let outSettings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 44100.0, AVNumberOfChannelsKey: 2,
        AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false
    ]
    let outFile = try AVAudioFile(forWriting: URL(fileURLWithPath: job.outWav), settings: outSettings)
    let buf = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: maxFrames)!

    var curFrame = 0; var actIdx = 0
    while curFrame < totalFrames {
        let nextBoundary = (actIdx < actions.count) ? min(totalFrames, actions[actIdx].frame) : totalFrames
        let toRender = nextBoundary - curFrame
        if toRender == 0 {
            while actIdx < actions.count && actions[actIdx].frame <= curFrame {
                let a = actions[actIdx]
                if a.isOn { samplers[a.track].startNote(UInt8(a.midi), withVelocity: UInt8(clamping: a.vel), onChannel: 0) }
                else { samplers[a.track].stopNote(UInt8(a.midi), onChannel: 0) }
                actIdx += 1
            }
            continue
        }
        let chunk = min(Int(maxFrames), toRender)
        if try engine.renderOffline(AVAudioFrameCount(chunk), to: buf) == .success { try outFile.write(from: buf) }
        curFrame += chunk
    }
    engine.stop()
}
"""


def m_id(name):
    if isinstance(name, int):
        return name
    if len(name) == 2:
        return NOTE_MAP[name[0]] + 12 * (int(name[1]) + 1)
    return NOTE_MAP[name[:2]] + 12 * (int(name[2]) + 1)


def t_arr(dur):
    return np.arange(max(1, int(round(dur * SR))), dtype=np.float64) / SR


def env_ad(t, attack=0.002, decay=0.10):
    a = np.clip(t / max(attack, 1e-5), 0.0, 1.0)
    d = np.exp(-np.maximum(t - attack, 0.0) / max(decay, 1e-5))
    return a * d


def bp_filter(x, lo, hi, order=2):
    sos = butter(order, [max(20.0, lo) / (SR / 2.0), min(SR / 2.0 - 120.0, hi) / (SR / 2.0)], btype='band', output='sos')
    return sosfilt(sos, x)


def hp_filter(x, fc, order=2):
    sos = butter(order, max(20.0, fc) / (SR / 2.0), btype='high', output='sos')
    return sosfilt(sos, x)


def lp_filter(x, fc, order=2):
    sos = butter(order, min(SR / 2.0 - 120.0, fc) / (SR / 2.0), btype='low', output='sos')
    return sosfilt(sos, x)


def soft_clip(x, drive=1.14):
    return np.tanh(x * drive) / np.tanh(drive) if drive else x


def normalise(x, peak=0.89):
    m = float(np.max(np.abs(x))) or 1.0
    return x * (peak / m)


def mix_stereo(buf, start_sec, x, gain=1.0, pan=0.0, wrap_loop=False):
    arr = np.asarray(x, dtype=np.float64)
    if arr.ndim == 1:
        ang = (np.clip(pan, -1.0, 1.0) + 1.0) * (np.pi / 4.0)
        st_arr = np.stack([arr * np.cos(ang), arr * np.sin(ang)], axis=1) * gain
    else:
        st_arr = arr * gain
    s = int(round(start_sec * SR))
    L = len(buf)
    n = len(st_arr)
    if not wrap_loop:
        if s < 0 or s >= L:
            return
        e = min(L, s + n)
        buf[s:e, :] += st_arr[:e - s, :]
        return
    cur = s % L
    rem = n
    src_i = 0
    while rem > 0:
        chunk = min(rem, L - cur)
        buf[cur:cur + chunk, :] += st_arr[src_i:src_i + chunk, :]
        rem -= chunk
        src_i += chunk
        cur = 0


def read_wav_stereo(path):
    with wave.open(path, 'rb') as w:
        n = w.getnframes()
        ch = w.getnchannels()
        raw = np.frombuffer(w.readframes(n), dtype='<i2').astype(np.float64) / 32768.0
    return raw.reshape(-1, 2) if ch == 2 else np.stack([raw, raw], axis=1)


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


# ────────────────────────── 青春甲子园真乐队 4 档递进编曲 (留白反拍切分 × 玩家正拍主奏) ──────────────────────────
def make_bgm_band_job(out_wav, bpm, tier, fever=False, n_bars=8):
    """
    8 小节 (32 拍，Fever 同速分层为 4 小节 16 拍) 无缝循环真乐队编配（额外多渲 2 拍供无缝循环尾音叠化！）：
      Track 0: Acoustic Grand Piano (Prog 0, pan -0.28) — 轻快反拍切分和弦跳跃
      Track 1: Fender Rhodes EP     (Prog 4, pan +0.26) — 温暖中低频和声衬垫
      Track 2: Clean Funk Guitar    (Prog 27, pan +0.38)— 反拍清脆扫弦切分 ("恰、恰")
      Track 3: Finger/Slap Bass     (Prog 33/36, pan 0) — 饱满跳跃根音+八度律动
      Track 4: Warm Strings Pad     (Prog 48, pan 0)    — Stage 2+ 青春开阔呼吸弦乐
      Track 5: Koshien Brass Section(Prog 61, pan -0.18)— 乐句末尾转身喝彩与 Fever 庆典铜管
      Track 6: Live Studio Drum Kit (Bank 0x78, Prog 0) — 真鼓底鼓/边击/军鼓/手拍/反拍开镲/铃鼓
      Track 7 (仅 fever=True): Trumpet Lead (Prog 56, pan +0.12) — 同速热血小号主旋律叠加层
    """
    b_sec = 60.0 / float(bpm)
    total_sec = (n_bars * 4 + 2) * b_sec
    sw = 0.022 if tier <= 2 else 0.012  # 轻快日系 City-Pop 16分微摇摆

    strings_gain = 0.0 if tier == 1 else (0.28 + 0.08 * tier)
    if fever:
        strings_gain = max(0.52, strings_gain)

    tracks = [
        {"program": 0,  "bankMSB": 0x79, "pan": -0.28, "gain": 0.72, "reverb": 0.25},
        {"program": 4,  "bankMSB": 0x79, "pan":  0.26, "gain": 0.68, "reverb": 0.28},
        {"program": 27, "bankMSB": 0x79, "pan":  0.38, "gain": 0.58 if tier >= 2 else 0.44, "reverb": 0.20},
        {"program": 36 if tier >= 2 else 33, "bankMSB": 0x79, "pan": 0.0, "gain": 0.90, "reverb": 0.0},
        {"program": 48, "bankMSB": 0x79, "pan":  0.00, "gain": strings_gain, "reverb": 0.35},
        {"program": 61, "bankMSB": 0x79, "pan": -0.16, "gain": (0.38 if tier == 1 else (0.50 + 0.08 * tier)), "reverb": 0.30},
        {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.88, "reverb": 0.16},
    ]
    if fever:
        tracks.append({"program": 56, "bankMSB": 0x79, "pan": 0.12, "gain": 0.62, "reverb": 0.28})

    # 四小节王道青春和声进行：Bar 0: Gmaj9 | Bar 1: Dadd9/F# | Bar 2: Em9 -> Bm7 | Bar 3: A13sus4 -> A6
    # 注意所有伴奏和弦最高音严格封顶在 A4 (440Hz)，将 A4..D6 中央高光频段留给玩家的起跳音符！
    bars_cfg = [
        {
            "bass": ("G1", "D2", "G2"),
            "rhodes": ("G3", "B3", "D4", "F#4"),
            "piano":  ("B3", "D4", "F#4", "A4"),
            "gtr":    ("D4", "G4", "B4"),
            "str":    ("G3", "D4", "B4"),
            "turn":   None,
        },
        {
            "bass": ("F#1", "C#2", "F#2"),
            "rhodes": ("F#3", "A3", "D4", "E4"),
            "piano":  ("A3", "D4", "E4", "F#4"),
            "gtr":    ("D4", "F#4", "A4"),
            "str":    ("F#3", "D4", "A4"),
            "turn":   None,
        },
        {
            "bass": ("B1", "F#2", "B2"),
            "rhodes": ("A3", "D4", "F#4"),
            "piano":  ("B3", "D4", "F#4", "A4"),
            "gtr":    ("D4", "F#4", "B4"),
            "str":    ("B3", "F#4", "A4"),
            "turn":   None,
        },
        {
            "bass": ("A1", "E2", "A2"),
            "rhodes": ("G3", "B3", "C#4", "E4"),
            "piano":  ("A3", "C#4", "E4", "F#4"),
            "gtr":    ("C#4", "E4", "A4"),
            "str":    ("A3", "E4", "A4"),
            "turn":   [("E5", 0.50), ("F#5", 0.50), ("A5", 0.50)],
        },
    ]

    notes = []

    def add(trk, beat_pos, dur_beats, midi_n, vel):
        notes.append({
            "track": trk,
            "start": max(0.0, beat_pos * b_sec),
            "dur": max(0.04, dur_beats * b_sec),
            "midi": m_id(midi_n),
            "vel": int(max(1, min(127, round(vel)))),
        })

    # 渲染 n_bars 小节（额外 2 拍混响尾音在母带阶段叠回首拍实现 0.0ms 无缝循环）
    fever_brass_chords = [
        ("G4", "B4", "D5"),
        ("F#4", "A4", "D5"),
        ("F#4", "B4", "D5"),
        ("E4", "A4", "C#5"),
    ]
    fever_trumpet_melody = [
        [("B4", 0.0, 1.0, 88), ("D5", 1.0, 1.0, 92), ("F#5", 2.0, 0.5, 94), ("E5", 2.5, 0.5, 88), ("D5", 3.0, 1.0, 90)],
        [("A4", 0.0, 1.0, 86), ("D5", 1.0, 1.0, 90), ("F#5", 2.0, 1.0, 94), ("A5", 3.0, 1.0, 96)],
        [("B4", 0.0, 1.0, 88), ("D5", 1.0, 1.0, 92), ("F#5", 2.0, 0.5, 94), ("A5", 2.5, 0.5, 94), ("B5", 3.0, 1.0, 96)],
        [("E5", 0.0, 1.0, 90), ("F#5", 1.0, 1.0, 92), ("A5", 2.0, 2.0, 94)],
    ]

    for bar_i in range(n_bars):
        b0 = bar_i * 4.0
        cfg = bars_cfg[bar_i % 4]
        b_low, b_fifth, b_oct = cfg["bass"]

        # ── A. 真鼓组 (Track 6) ──
        if fever and bar_i == 0:
            add(6, b0, 1.5, 49, 80)  # Fever 开局吊镲
        elif tier >= 3 and bar_i in (0, 4):
            add(6, b0, 1.4, 49, 74 if tier == 3 else 84)  # 柔和开句吊镲

        for sub_b in range(4):
            bt = b0 + sub_b
            # 1) 四四拍整拍清晰真底鼓 (MIDI 36) —— Fever 与常规轨位置完全一致，保障 PLL 锁拍零抖动！
            add(6, bt, 0.25, 36, 108 + tier * 3)
            if tier >= 2 and sub_b == 2 and bar_i % 2 == 1:
                add(6, bt + 0.75 + sw, 0.20, 36, 74)

            # 2) 2 & 4 拍背拍：Stage 1 清爽木边击+轻军鼓，Stage 2+ 活力真军鼓+拍手+铃鼓
            if sub_b in (1, 3):
                if fever:
                    add(6, bt, 0.24, 38, 96 + tier * 4)
                    add(6, bt, 0.22, 39, 108)  # Fever 强劲拍手
                    add(6, bt, 0.20, 54, 72)
                elif tier == 1:
                    add(6, bt, 0.22, 37, 94)  # Side Stick
                    add(6, bt, 0.22, 38, 72)  # Light Snare
                else:
                    add(6, bt, 0.24, 38, 96 + tier * 4)  # Crisp Acoustic Snare
                    add(6, bt, 0.22, 39, 80 + tier * 4)  # Hand Clap
                    if tier >= 3:
                        add(6, bt, 0.20, 54, 68)         # Tambourine

            # 3) 反拍 (+0.5 beat) 鲜明开镲 = 跳绳挥过头顶的天然节拍器！
            add(6, bt + 0.00, 0.14, 42, 68)
            add(6, bt + 0.50, 0.24, 46, 84 + tier * 3)   # Open Hi-Hat on every "&"!
            if fever:
                for sixteenth in (0.00, 0.25, 0.50, 0.75):
                    add(6, bt + sixteenth, 0.10, 54, 60 if sixteenth in (0.00, 0.50) else 52)
            if tier >= 2:
                add(6, bt + 0.25 + sw, 0.12, 42, 54)
                add(6, bt + 0.75 + sw, 0.12, 42, 60)
                add(6, bt + 0.50, 0.14, 70, 52 + tier * 4)  # Shaker

        # 第 4 / 第 8 小节末尾真鼓过门加花 (Tom/Snare Fill)
        if bar_i in (3, 7):
            add(6, b0 + 3.25 + sw, 0.18, 38, 84)
            add(6, b0 + 3.50,      0.18, 45, 92)
            add(6, b0 + 3.75 + sw, 0.18, 38, 102)

        # ── B. 青春律动电贝斯 (Track 3) ──
        if tier == 1:
            bass_seq = [
                (0.00, b_low, 0.42, 100), (0.75 + sw, b_oct, 0.22, 86),
                (1.50, b_low, 0.42, 94),  (2.00, b_low, 0.44, 100),
                (2.75 + sw, b_fifth, 0.22, 84), (3.50, b_oct, 0.36, 92),
            ]
        elif tier == 2:
            bass_seq = [
                (0.00, b_low, 0.38, 104), (0.50, b_oct, 0.22, 88),
                (1.25 + sw, b_low, 0.22, 86), (1.50, b_oct, 0.28, 94),
                (2.00, b_low, 0.38, 104), (2.50, b_oct, 0.22, 88),
                (3.00, b_fifth, 0.34, 96),(3.50, b_oct, 0.32, 96),
            ]
        else:
            bass_seq = [
                (0.00, b_low, 0.36, 108), (0.50, b_oct, 0.24, 94),
                (1.00, b_low, 0.36, 100), (1.50, b_oct, 0.26, 96),
                (2.00, b_low, 0.36, 108), (2.50, b_oct, 0.24, 94),
                (3.00, b_fifth, 0.34, 102),(3.50, b_oct, 0.30, 98),
            ]
        for off_b, bn, bd, bv in bass_seq:
            add(3, b0 + off_b, bd, bn, bv)

        # ── C. 温暖 Rhodes 电钢和声托底 (Track 1) ──
        for r_off, r_dur, r_vel in [(0.00, 1.40, 74), (1.50, 1.35, 78), (3.00, 0.90, 72)]:
            for rn in cfg["rhodes"]:
                add(1, b0 + r_off, r_dur, rn, r_vel)

        # ── D. 原声三角钢琴反拍切分律动 ("The Call" — 专走 0.75 / 1.50 / 2.50 / 3.50 反拍，正拍留白给玩家！) (Track 0) ──
        piano_hits = [
            (0.00,      0.24, 68),  # 轻柔正拍和弦根基
            (0.75 + sw, 0.26, 86),  # 反拍灵动跳跃！
            (1.50,      0.34, 88),  # 反拍切分高光！
            (2.50,      0.26, 84),  # 反拍呼应！
            (3.25 + sw, 0.24, 78),
        ]
        for p_off, p_dur, p_vel in piano_hits:
            for pn in cfg["piano"]:
                add(0, b0 + p_off, p_dur, pn, p_vel + tier * 2)

        # ── E. 清音 Funk 电吉他反拍切分扫弦 (Track 2 — 每一记 "&" 清脆卡点，让曲子自带抓耳青春活力！) ──
        gtr_hits = [(0.50, 0.16, 76), (1.75 + sw, 0.14, 72), (2.50, 0.16, 78), (3.50, 0.16, 74)]
        for g_off, g_dur, g_vel in gtr_hits:
            for i_g, gn in enumerate(cfg["gtr"]):
                # 8ms 真实吉他拨片扫弦微琶音
                add(2, b0 + g_off + i_g * 0.012, g_dur, gn, g_vel + tier * 3)

        # ── F. 青春开阔弦乐长音呼吸垫 (Track 4) ──
        if fever or tier >= 2:
            for sn in cfg["str"]:
                add(4, b0 + 0.05, 3.80, sn, 68 if fever else (58 + tier * 5))

        # ── G. 乐句末尾甲子园铜管 + 钢琴呼应短句 / Fever 满编铜管齐奏 + 小号主旋律 ──
        if fever:
            for br_off in (0.0, 1.5, 3.5):
                for bn_c in fever_brass_chords[bar_i % 4]:
                    add(5, b0 + br_off, 0.35, bn_c, 88)
            for nm, t_off, t_dur, t_vel in fever_trumpet_melody[bar_i % 4]:
                add(7, b0 + t_off, t_dur, nm, t_vel)
        elif bar_i in (3, 7):
            phrase = [("E5", 2.50, 0.42), ("F#5", 3.00, 0.42), ("A5", 3.50, 0.45)] if bar_i == 3 else [("F#5", 2.50, 0.42), ("A5", 3.00, 0.42), ("B5", 3.50, 0.45)]
            for nm, t_off, t_dur in phrase:
                add(0, b0 + t_off, t_dur, nm, 84)
                add(5, b0 + t_off, t_dur, nm, 72 + tier * 5)

    return {
        "outWav": out_wav,
        "totalSec": total_sec,
        "wetMix": 22.0,
        "tracks": tracks,
        "notes": notes,
    }


def post_master_bgm(raw_wav_path, bpm, tier, loop_beats=32):
    """
    44.1kHz 录音棚母带精修：
      1) 将末尾 2 拍的自然混响/乐器尾音无缝叠回第 0..2 拍，实现 0.0ms 绝对无痕无限循环！
      2) 叠加紧致录音棚 52Hz 柔性底鼓下潜锚点 + 轻柔整拍侧链律动呼吸，确保手机小喇叭也能清晰感受每一拍起跳点！
    """
    pcm = read_wav_stereo(raw_wav_path)
    b_sec = 60.0 / float(bpm)
    loop_n = int(round(float(loop_beats) * b_sec * SR))
    out = np.zeros((loop_n, 2), dtype=np.float64)
    take = min(loop_n, len(pcm))
    out[:take] = pcm[:take]

    # 无缝尾音环回叠化
    if len(pcm) > loop_n:
        tail = pcm[loop_n:]
        t_len = min(loop_n // 4, len(tail))
        fade = np.linspace(1.0, 0.0, t_len)[:, None]
        out[:t_len] += tail[:t_len] * fade

    # 现代 Pop 紧致 54Hz 底鼓胸腔弹性补强（与真鼓 MIDI 36 同相咬合，让 kickRatio 稳定 > 3.5x）
    tk = t_arr(0.14)
    fk = 52.0 + 95.0 * np.exp(-tk / 0.016)
    sub_kick = np.sin(2.0 * np.pi * np.cumsum(fk / SR)) * env_ad(tk, 0.0008, 0.062)
    for b in range(loop_beats):
        mix_stereo(out, b * b_sec, sub_kick, gain=0.22 + 0.02 * tier, pan=0.0, wrap_loop=True)

    # 中央主奏窗口 (850~2600Hz) 轻柔留出 -1.4dB 声学口袋，让玩家的钢琴+颤音琴跳跃音符丝滑嵌入乐队 C 位！
    for ch in (0, 1):
        out[:, ch] = hp_filter(out[:, ch], 36.0, 2)
        out[:, ch] -= bp_filter(out[:, ch], 850.0, 2600.0, 2) * 0.14

    return normalise(soft_clip(out, 1.15), 0.90)


# ────────────────────────── 与 BGM 100% 同支乐队、同混响空间的互补动作音效组 ──────────────────────────
def make_band_sfx_jobs(tmpdir):
    """
    玩家的每一次起跳 = 这支甲子园青春乐队的「右手三角钢琴颗粒跳音 + 温暖颤音琴 + 清音吉他泛音 + 轻巧铃鼓拍点」！
    音域严格处在温暖悦耳的 A4..D6 (440~1174Hz)，与 BGM 的反拍伴奏天然形成一唱一和的完整乐曲！
    """
    jobs = []
    for idx, nm in enumerate(D_MAJOR_BAND_NOTES):
        m = m_id(nm)
        # 越往高音区力度越温润收敛 (vel 88 -> 80)，并用温暖 Fender Rhodes 电钢取代金属颤音琴高音，彻底消除高把位钢琴“叮当敲击感”！
        pno_vel = int(round(90 - idx * 1.4))
        rho_vel = int(round(94 - idx * 1.0))
        gtr_vel = int(round(84 - idx * 1.0))
        jobs.append({
            "outWav": os.path.join(tmpdir, f"band_note_{idx + 1}.wav"),
            "totalSec": 0.30,
            "wetMix": 27.0,  # 27% 共享木质录音棚混响，让每次起跳自然融进乐队声场内部而非干贴在表面！
            "tracks": [
                {"program": 4,  "bankMSB": 0x79, "pan": -0.08, "gain": 0.88, "reverb": 0.28},  # Warm Fender Rhodes Lead Body
                {"program": 0,  "bankMSB": 0x79, "pan":  0.06, "gain": 0.68, "reverb": 0.28},  # Soft Acoustic Piano Articulation
                {"program": 27, "bankMSB": 0x79, "pan":  0.14, "gain": 0.54, "reverb": 0.24},  # Clean Funk Guitar Pluck Lock
                {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.44, "reverb": 0.20},  # Tight Drum-Kit Groove Lock (Sidestick + Tambourine)
            ],
            "notes": [
                {"track": 0, "start": 0.000, "dur": 0.17, "midi": m,  "vel": rho_vel},
                {"track": 1, "start": 0.000, "dur": 0.15, "midi": m,  "vel": pno_vel},
                {"track": 2, "start": 0.000, "dur": 0.13, "midi": m,  "vel": gtr_vel},
                {"track": 3, "start": 0.000, "dur": 0.08, "midi": 37, "vel": 64},  # Warm Wooden Rim-Tap
                {"track": 3, "start": 0.000, "dur": 0.09, "midi": 54, "vel": 52},  # Soft Tambourine Shimmer
            ],
        })

    # 极速双摇预告 (sfx_cue_double)：同支乐队清脆 16 分音符五度双点提示 (A4 -> E5 + Hi-Hat/Tambourine)
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_cue_double.wav"),
        "totalSec": 0.25,
        "wetMix": 22.0,
        "tracks": [
            {"program": 0,  "bankMSB": 0x79, "pan": -0.15, "gain": 0.85, "reverb": 0.22},
            {"program": 11, "bankMSB": 0x79, "pan":  0.15, "gain": 0.72, "reverb": 0.24},
            {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.45, "reverb": 0.16},
        ],
        "notes": [
            {"track": 0, "start": 0.000, "dur": 0.07, "midi": m_id("A4"), "vel": 94},
            {"track": 1, "start": 0.000, "dur": 0.07, "midi": m_id("A4"), "vel": 88},
            {"track": 2, "start": 0.000, "dur": 0.06, "midi": 42,         "vel": 76},
            {"track": 0, "start": 0.068, "dur": 0.12, "midi": m_id("E5"), "vel": 108},
            {"track": 1, "start": 0.068, "dur": 0.13, "midi": m_id("E5"), "vel": 100},
            {"track": 2, "start": 0.068, "dur": 0.09, "midi": 54,         "vel": 82},
        ],
    })

    # 八字侧甩假动作预告 (sfx_cue_feint)：Funk 电吉他俏皮切分双滑弦提示
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_cue_feint.wav"),
        "totalSec": 0.25,
        "wetMix": 22.0,
        "tracks": [
            {"program": 27, "bankMSB": 0x79, "pan": -0.20, "gain": 0.88, "reverb": 0.22},
            {"program": 4,  "bankMSB": 0x79, "pan":  0.20, "gain": 0.76, "reverb": 0.24},
            {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.45, "reverb": 0.15},
        ],
        "notes": [
            {"track": 0, "start": 0.000, "dur": 0.07, "midi": m_id("F#5"), "vel": 96},
            {"track": 1, "start": 0.000, "dur": 0.07, "midi": m_id("A4"),  "vel": 86},
            {"track": 2, "start": 0.000, "dur": 0.06, "midi": 37,          "vel": 78},
            {"track": 0, "start": 0.078, "dur": 0.11, "midi": m_id("D5"),  "vel": 92},
            {"track": 1, "start": 0.078, "dur": 0.11, "midi": m_id("F#4"), "vel": 84},
        ],
    })

    # 双摇 / 隼 空中二段爆发 (sfx_shield)：乐队钢琴+铜管+拍手齐奏 Dadd9 高光重音！
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_double_burst.wav"),
        "totalSec": 0.34,
        "wetMix": 24.0,
        "tracks": [
            {"program": 0,  "bankMSB": 0x79, "pan": -0.16, "gain": 0.86, "reverb": 0.24},
            {"program": 61, "bankMSB": 0x79, "pan":  0.16, "gain": 0.70, "reverb": 0.26},
            {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.65, "reverb": 0.18},
        ],
        "notes": [
            {"track": 0, "start": 0.000, "dur": 0.20, "midi": m_id("D5"),  "vel": 108},
            {"track": 0, "start": 0.000, "dur": 0.20, "midi": m_id("F#5"), "vel": 102},
            {"track": 0, "start": 0.000, "dur": 0.20, "midi": m_id("A5"),  "vel": 106},
            {"track": 1, "start": 0.000, "dur": 0.18, "midi": m_id("D5"),  "vel": 92},
            {"track": 1, "start": 0.000, "dur": 0.18, "midi": m_id("A5"),  "vel": 94},
            {"track": 2, "start": 0.000, "dur": 0.16, "midi": 39,          "vel": 98},
            {"track": 2, "start": 0.000, "dur": 0.16, "midi": 54,          "vel": 86},
        ],
    })

    # 1) 连击里程碑 / 超越好友墓碑 (sfx_overtake)：清亮 Fender Rhodes + 三角钢琴 A4-D5-F#5-A5 灵动琶音
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_overtake.wav"),
        "totalSec": 0.48,
        "wetMix": 26.0,
        "tracks": [
            {"program": 4,  "bankMSB": 0x79, "pan": -0.18, "gain": 0.84, "reverb": 0.26},
            {"program": 0,  "bankMSB": 0x79, "pan":  0.18, "gain": 0.76, "reverb": 0.26},
            {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.38, "reverb": 0.18},
        ],
        "notes": [
            {"track": 0, "start": 0.000, "dur": 0.32, "midi": m_id("D4"),  "vel": 82},
            {"track": 0, "start": 0.000, "dur": 0.32, "midi": m_id("F#4"), "vel": 80},
            {"track": 1, "start": 0.000, "dur": 0.14, "midi": m_id("A4"),  "vel": 90},
            {"track": 1, "start": 0.038, "dur": 0.16, "midi": m_id("D5"),  "vel": 95},
            {"track": 1, "start": 0.076, "dur": 0.18, "midi": m_id("F#5"), "vel": 99},
            {"track": 1, "start": 0.114, "dur": 0.24, "midi": m_id("A5"),  "vel": 103},
            {"track": 2, "start": 0.114, "dur": 0.10, "midi": 54,          "vel": 68},
        ],
    })

    # 2) 120 / 136 BPM 升段号角 (sfx_stage_up)：三角钢琴 + 青春弦乐 + 轻铜管 Gmaj7 -> Asus4 -> D 递进上扬
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_stage_up.wav"),
        "totalSec": 0.56,
        "wetMix": 28.0,
        "tracks": [
            {"program": 0,  "bankMSB": 0x79, "pan": -0.16, "gain": 0.80, "reverb": 0.28},
            {"program": 48, "bankMSB": 0x79, "pan":  0.14, "gain": 0.58, "reverb": 0.32},
            {"program": 61, "bankMSB": 0x79, "pan":  0.00, "gain": 0.58, "reverb": 0.28},
            {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.46, "reverb": 0.18},
        ],
        "notes": [
            {"track": 1, "start": 0.000, "dur": 0.42, "midi": m_id("G4"),  "vel": 80},
            {"track": 1, "start": 0.000, "dur": 0.42, "midi": m_id("B4"),  "vel": 82},
            {"track": 0, "start": 0.000, "dur": 0.14, "midi": m_id("B4"),  "vel": 92},
            {"track": 0, "start": 0.052, "dur": 0.16, "midi": m_id("D5"),  "vel": 96},
            {"track": 0, "start": 0.104, "dur": 0.18, "midi": m_id("G5"),  "vel": 100},
            {"track": 0, "start": 0.156, "dur": 0.28, "midi": m_id("B5"),  "vel": 104},
            {"track": 2, "start": 0.156, "dur": 0.26, "midi": m_id("D5"),  "vel": 86},
            {"track": 2, "start": 0.156, "dur": 0.26, "midi": m_id("G5"),  "vel": 88},
            {"track": 3, "start": 0.156, "dur": 0.14, "midi": 38,          "vel": 78},
            {"track": 3, "start": 0.156, "dur": 0.16, "midi": 54,          "vel": 74},
        ],
    })

    # 3) 同速 Fever 暴走舞台开启 (sfx_fever_start)：甲子园铜管齐奏 + Funk 吉他扫弦 + 击掌欢呼爆发
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_fever_start.wav"),
        "totalSec": 0.62,
        "wetMix": 29.0,
        "tracks": [
            {"program": 61, "bankMSB": 0x79, "pan": -0.14, "gain": 0.78, "reverb": 0.30},
            {"program": 27, "bankMSB": 0x79, "pan":  0.18, "gain": 0.70, "reverb": 0.25},
            {"program": 4,  "bankMSB": 0x79, "pan":  0.00, "gain": 0.74, "reverb": 0.28},
            {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.58, "reverb": 0.20},
        ],
        "notes": [
            {"track": 2, "start": 0.000, "dur": 0.44, "midi": m_id("D4"),  "vel": 92},
            {"track": 2, "start": 0.000, "dur": 0.44, "midi": m_id("A4"),  "vel": 92},
            {"track": 1, "start": 0.000, "dur": 0.24, "midi": m_id("D5"),  "vel": 96},
            {"track": 1, "start": 0.014, "dur": 0.24, "midi": m_id("F#5"), "vel": 98},
            {"track": 1, "start": 0.028, "dur": 0.26, "midi": m_id("A5"),  "vel": 100},
            {"track": 0, "start": 0.030, "dur": 0.38, "midi": m_id("D5"),  "vel": 98},
            {"track": 0, "start": 0.030, "dur": 0.38, "midi": m_id("F#5"), "vel": 96},
            {"track": 0, "start": 0.085, "dur": 0.36, "midi": m_id("D6"),  "vel": 102},
            {"track": 3, "start": 0.000, "dur": 0.18, "midi": 39,          "vel": 96},
            {"track": 3, "start": 0.030, "dur": 0.36, "midi": 49,          "vel": 72},
        ],
    })

    # 4) 50 跳试炼大满贯通关礼赞 (sfx_crown_50)：全乐队华丽 Dmaj9 胜利凯旋和弦
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_crown_50.wav"),
        "totalSec": 0.72,
        "wetMix": 30.0,
        "tracks": [
            {"program": 0,  "bankMSB": 0x79, "pan": -0.18, "gain": 0.82, "reverb": 0.30},
            {"program": 61, "bankMSB": 0x79, "pan":  0.16, "gain": 0.74, "reverb": 0.30},
            {"program": 48, "bankMSB": 0x79, "pan":  0.00, "gain": 0.64, "reverb": 0.34},
            {"program": 0,  "bankMSB": 0x78, "pan":  0.00, "gain": 0.56, "reverb": 0.22},
        ],
        "notes": [
            {"track": 2, "start": 0.000, "dur": 0.56, "midi": m_id("D4"),  "vel": 88},
            {"track": 2, "start": 0.000, "dur": 0.56, "midi": m_id("A4"),  "vel": 88},
            {"track": 2, "start": 0.000, "dur": 0.56, "midi": m_id("E5"),  "vel": 86},
            {"track": 0, "start": 0.000, "dur": 0.16, "midi": m_id("D5"),  "vel": 96},
            {"track": 0, "start": 0.045, "dur": 0.18, "midi": m_id("F#5"), "vel": 100},
            {"track": 0, "start": 0.090, "dur": 0.22, "midi": m_id("A5"),  "vel": 104},
            {"track": 0, "start": 0.145, "dur": 0.42, "midi": m_id("D6"),  "vel": 108},
            {"track": 1, "start": 0.145, "dur": 0.40, "midi": m_id("F#5"), "vel": 94},
            {"track": 1, "start": 0.145, "dur": 0.40, "midi": m_id("A5"),  "vel": 96},
            {"track": 1, "start": 0.145, "dur": 0.40, "midi": m_id("D6"),  "vel": 98},
            {"track": 3, "start": 0.145, "dur": 0.36, "midi": 49,          "vel": 78},
            {"track": 3, "start": 0.145, "dur": 0.20, "midi": 39,          "vel": 94},
        ],
    })

    # 5) Fever 狂点纯打击乐拍手 (sfx_fever_clap)：无音高，和任何和弦零冲突，对齐 8 分音符格！
    jobs.append({
        "outWav": os.path.join(tmpdir, "band_fever_clap.wav"),
        "totalSec": 0.20,
        "wetMix": 22.0,
        "tracks": [
            {"program": 0, "bankMSB": 0x78, "pan": 0.00, "gain": 0.85, "reverb": 0.22},
        ],
        "notes": [
            {"track": 0, "start": 0.000, "dur": 0.16, "midi": 39, "vel": 100},
            {"track": 0, "start": 0.000, "dur": 0.14, "midi": 54, "vel": 80},
            {"track": 0, "start": 0.000, "dur": 0.10, "midi": 42, "vel": 60},
        ],
    })
    return jobs


def sfx_velvet_rope_tick():
    """融入真鼓组质感的轻柔球鞋踏地+细绳微擦瞬态 (sfx_slap)"""
    dur = 0.040
    t = t_arr(dur)
    rng = np.random.default_rng(512)
    tick = bp_filter(rng.standard_normal(len(t)), 1600.0, 4800.0, 2) * env_ad(t, 0.0004, 0.007) * 0.36
    low = np.sin(2.0 * np.pi * (140.0 + 240.0 * np.exp(-t / 0.005)) * t) * env_ad(t, 0.0004, 0.013) * 0.58
    mono = soft_clip(tick + low, 1.12)
    return normalise(np.stack([mono, mono * 0.95], axis=1), 0.66)


def sfx_silky_swish():
    """轻柔丝滑立体声挥绳空气声 (仅盲跳与交叉跳微点缀)"""
    dur = 0.080
    t = t_arr(dur)
    rng = np.random.default_rng(618)
    u = np.linspace(0.0, 1.0, len(t))
    sw = bp_filter(rng.standard_normal(len(t)), 900.0, 3100.0, 2) * (np.sin(u * np.pi) ** 2.0)
    ang = ((-0.24 + 0.48 * u) + 1.0) * (np.pi / 4.0)
    return normalise(np.stack([sw * np.cos(ang), sw * np.sin(ang)], axis=1), 0.50)


def sfx_bonk_comedy():
    """乐队喜剧绊绳滑音反馈"""
    dur = 0.24
    t = t_arr(dur)
    rng = np.random.default_rng(901)
    snag = bp_filter(rng.standard_normal(len(t)), 700.0, 2800.0, 2) * env_ad(t, 0.0008, 0.020) * 0.36
    boing_f = 285.0 - 170.0 * (1.0 - np.exp(-t / 0.08))
    boing = np.sin(2.0 * np.pi * np.cumsum(boing_f / SR)) * env_ad(t, 0.0012, 0.11) * 0.72
    thud = np.sin(2.0 * np.pi * np.cumsum((90.0 + 120.0 * np.exp(-t / 0.02)) / SR)) * env_ad(t, 0.001, 0.055) * 0.50
    mono = soft_clip(snag + boing + thud, 1.15)
    return normalise(np.stack([mono, mono * 0.98], axis=1), 0.82)


def sfx_trip_end():
    dur = 0.32
    t = t_arr(dur)
    fr = 210.0 * np.exp(-t / 0.11) + 55.0
    thud = np.sin(2.0 * np.pi * np.cumsum(fr / SR)) * env_ad(t, 0.0015, 0.15)
    return normalise(np.stack([thud, thud], axis=1), 0.78)


def encode_mp3(ffmpeg, wav_path, mp3_path, bitrate='128k', lufs=None):
    cmd = [ffmpeg, '-y', '-loglevel', 'error', '-i', wav_path]
    if lufs is not None:
        cmd += ['-af', f'loudnorm=I={lufs:.1f}:TP=-1.2:LRA=11']
    cmd += ['-ar', str(SR), '-ac', '2', '-b:a', bitrate, '-write_xing', '1', '-map_metadata', '-1', mp3_path]
    subprocess.run(cmd, check=True)


def verify_bgm_mp3(ffmpeg, mp3_path, bpm, bars=8):
    r = subprocess.run(
        [ffmpeg, '-hide_banner', '-loglevel', 'error', '-i', mp3_path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
        capture_output=True,
        check=True,
    )
    pcm = np.frombuffer(r.stdout, dtype=np.float32)
    beat_sec = 60.0 / float(bpm)
    expected_sec = bars * 4 * beat_sec
    actual_sec = len(pcm) / SR
    low = bp_filter(pcm.astype(np.float64), 40, 155, 2) ** 2

    total_beats = bars * 4
    on_e, off_e = [], []
    for k in range(total_beats):
        t_on = k * beat_sec
        i0, i1 = max(0, int((t_on - 0.014) * SR)), min(len(low), int((t_on + 0.070) * SR))
        if i1 > i0:
            on_e.append(float(np.mean(low[i0:i1])))
        t_off = (k + 0.50) * beat_sec
        j0, j1 = max(0, int((t_off - 0.014) * SR)), min(len(low), int((t_off + 0.070) * SR))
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
    ap.add_argument('--audit-out', default='')
    args = ap.parse_args()

    ffmpeg = shutil.which('ffmpeg') or os.path.expanduser('~/.local/bin/ffmpeg')
    out_dirs = [
        os.path.join(args.proj, 'assets', 'audio'),
        os.path.join(args.proj, 'dist', 'assets', 'audio'),
    ]
    for d in out_dirs:
        os.makedirs(d, exist_ok=True)
    primary_out = out_dirs[0]

    bgm_specs = [
        ('bgm_stage1_104', 104, 1, '128k', -14.2, False, 8),
        ('bgm_stage2_120', 120, 2, '128k', -13.8, False, 8),
        ('bgm_stage3_136', 136, 3, '128k', -13.4, False, 8),
        ('bgm_fever_104',  104, 1, '128k', -13.6, True,  4),
        ('bgm_fever_120',  120, 2, '128k', -13.2, True,  4),
        ('bgm_fever_136',  136, 3, '128k', -12.8, True,  4),
    ]

    # 清理废弃的 148 BPM 异速 Fever 轨
    for d in out_dirs:
        old_p = os.path.join(d, 'bgm_fever_148.mp3')
        if os.path.exists(old_p):
            os.remove(old_p)

    tmpdir = tempfile.mkdtemp(prefix='rr_v7_same_tempo_')
    report = {'bgm': {}, 'total_bytes': 0}

    try:
        # 一次性批量通过 AVAudioEngine 离线渲染全部 6 档原生真乐队同速分层 BGM + 同乐队动作音效！
        all_jobs = []
        for name, bpm, tier, _, _, is_fever, n_bars in bgm_specs:
            all_jobs.append(make_bgm_band_job(os.path.join(tmpdir, f"raw_{name}.wav"), bpm, tier, fever=is_fever, n_bars=n_bars))
        all_jobs.extend(make_band_sfx_jobs(tmpdir))

        swift_src = os.path.join(tmpdir, 'render_band.swift')
        jobs_json = os.path.join(tmpdir, 'jobs.json')
        with open(swift_src, 'w', encoding='utf-8') as sf:
            sf.write(SWIFT_BAND_RENDERER)
        with open(jobs_json, 'w', encoding='utf-8') as jf:
            json.dump(all_jobs, jf)
        subprocess.run(['/usr/bin/swift', swift_src, jobs_json], check=True)

        rendered_bgms = {}
        for name, bpm, tier, br, lufs, is_fever, n_bars in bgm_specs:
            master_pcm = post_master_bgm(os.path.join(tmpdir, f"raw_{name}.wav"), bpm, tier, loop_beats=n_bars * 4)
            rendered_bgms[name] = master_pcm
            wav_p = os.path.join(tmpdir, name + '.wav')
            mp3_p = os.path.join(primary_out, name + '.mp3')
            write_wav(wav_p, master_pcm)
            encode_mp3(ffmpeg, wav_p, mp3_p, bitrate=br, lufs=lufs)
            shutil.copy2(mp3_p, os.path.join(out_dirs[1], name + '.mp3'))
            v = verify_bgm_mp3(ffmpeg, mp3_p, bpm=bpm, bars=n_bars)
            report['bgm'][name] = v
            tag = 'FEVER-LAYER' if is_fever else 'STAGE'
            print(f"[BGM] {name}.mp3 | {bpm} BPM ({tag} {n_bars}bars) | {v['actual_sec']}s (Δ={v['dur_diff_ms']}ms) | kickRatio={v['kick_on_vs_off_ratio']}x | {v['size_kb']} KB | pass={v['pass']}")
            if args.verify and not v['pass']:
                raise RuntimeError(f"BGM verification failed for {name}: {v}")

        all_sfx = {}
        for idx in range(1, 9):
            pcm = read_wav_stereo(os.path.join(tmpdir, f"band_note_{idx}.wav"))
            cutoff = 4700.0 - idx * 110.0  # 高把位丝绒磁带柔化，温暖圆润绝不刺耳！
            for ch in (0, 1):
                pcm[:, ch] = lp_filter(hp_filter(pcm[:, ch], 180.0, 2), cutoff, 2)
            all_sfx[f"sfx_note_{idx}"] = normalise(soft_clip(pcm, 1.08), 0.78)

        all_sfx['sfx_cue_double']  = normalise(read_wav_stereo(os.path.join(tmpdir, "band_cue_double.wav")), 0.78)
        all_sfx['sfx_cue_feint']   = normalise(read_wav_stereo(os.path.join(tmpdir, "band_cue_feint.wav")), 0.74)
        all_sfx['sfx_shield']      = normalise(read_wav_stereo(os.path.join(tmpdir, "band_double_burst.wav")), 0.86)
        all_sfx['sfx_overtake']    = normalise(read_wav_stereo(os.path.join(tmpdir, "band_overtake.wav")), 0.82)
        all_sfx['sfx_stage_up']    = normalise(read_wav_stereo(os.path.join(tmpdir, "band_stage_up.wav")), 0.85)
        all_sfx['sfx_fever_start'] = normalise(read_wav_stereo(os.path.join(tmpdir, "band_fever_start.wav")), 0.88)
        all_sfx['sfx_crown_50']    = normalise(read_wav_stereo(os.path.join(tmpdir, "band_crown_50.wav")), 0.90)
        all_sfx['sfx_fever_clap']  = normalise(read_wav_stereo(os.path.join(tmpdir, "band_fever_clap.wav")), 0.70)
        all_sfx['sfx_slap']        = sfx_velvet_rope_tick()
        all_sfx['sfx_whoosh']      = sfx_silky_swish()
        all_sfx['sfx_bonk_ouch']   = sfx_bonk_comedy()
        all_sfx['sfx_trip']        = sfx_trip_end()

        for s_name, pcm in all_sfx.items():
            wp = os.path.join(tmpdir, f"{s_name}.wav")
            mp = os.path.join(primary_out, f"{s_name}.mp3")
            write_wav(wp, pcm)
            encode_mp3(ffmpeg, wp, mp, bitrate='96k')
            shutil.copy2(mp, os.path.join(out_dirs[1], f"{s_name}.mp3"))

        if args.audit_out:
            # 试听序列：stage2 8 小节 (含玩家音符) -> 同速交叉淡化入 fever_120 4 小节 (纯打击乐 8 分音符拍手) -> 同速回 stage2 4 小节！
            b120 = 60.0 / 120.0
            s2 = rendered_bgms['bgm_stage2_120']
            f2 = rendered_bgms['bgm_fever_120']
            loop16_n = int(round(16 * b120 * SR))  # 4 小节 16 拍 = 8.0s
            seg1_n = len(s2)                       # 8 小节 32 拍 = 16.0s
            seg2_n = len(f2)                       # 4 小节 16 拍 = 8.0s
            seg3_n = loop16_n                      # 4 小节 16 拍 = 8.0s
            xf_n = int(round(0.208 * SR))          # 8 steps * 26ms 同速等功率交叉淡化
            total_n = seg1_n + seg2_n + seg3_n
            audit_buf = np.zeros((total_n, 2), dtype=np.float64)

            # 1) stage2 8 小节
            audit_buf[:seg1_n] = s2 * 0.66
            rng_h = np.random.default_rng(77)
            bar_pools = [
                [0, 1, 2, 3, 4, 5, 7],
                [0, 1, 2, 3, 4, 5, 6],
                [1, 2, 3, 4, 5, 6, 7],
                [0, 1, 3, 4, 5, 6],
            ]
            motif = [0, 1, 2, 1]
            combo = 0
            for beat_i in range(4, 32):
                combo += 1
                bar_idx = (beat_i // 4) % 4
                pool = bar_pools[bar_idx]
                tier_c = min(max(0, len(pool) - 3), (combo - 1) // 4)
                n_idx = pool[min(len(pool) - 1, tier_c + motif[(combo - 1) % 4])]
                h_idx = pool[min(len(pool) - 1, tier_c + motif[(combo - 1) % 4] + 2)]
                hit_t = beat_i * b120 + float(rng_h.uniform(-0.012, 0.012))
                hs = max(0, int(hit_t * SR))
                he = min(seg1_n, hs + int(0.088 * SR))
                if he > hs:
                    audit_buf[hs:he] *= (1.0 - 0.11 * np.sin(np.linspace(0, np.pi, he - hs))[:, None])
                is_perfect = (combo % 3 != 2)
                mix_stereo(audit_buf, hit_t, all_sfx[f"sfx_note_{n_idx + 1}"], gain=(0.39 if is_perfect else 0.33))
                if is_perfect and h_idx != n_idx:
                    mix_stereo(audit_buf, hit_t, all_sfx[f"sfx_note_{h_idx + 1}"], gain=0.16)
                mix_stereo(audit_buf, beat_i * b120, all_sfx['sfx_slap'], gain=0.08)

            # 2) 同速无缝切入 fever_120 4 小节（起点 = stageT mod 16 拍 = 0）+ 卡拍开场号角 + 每 8 分音符格至多 1 次拍手
            p2 = seg1_n
            f2_start = (p2 % loop16_n)
            f2_rolled = np.roll(f2, -f2_start, axis=0) * 0.70
            u_xf = np.linspace(0, np.pi * 0.5, xf_n)[:, None]
            audit_buf[p2:p2 + xf_n] = audit_buf[p2 - xf_n:p2] * np.cos(u_xf) + f2_rolled[:xf_n] * np.sin(u_xf)
            audit_buf[p2 + xf_n:p2 + seg2_n] = f2_rolled[xf_n:]
            mix_stereo(audit_buf, p2 / SR, all_sfx['sfx_fever_start'], gain=0.35)
            for slot in range(32):  # 4 小节 = 32 个 8 分音符格
                if rng_h.random() < 0.65:
                    mix_stereo(audit_buf, (p2 / SR) + slot * (b120 * 0.5), all_sfx['sfx_fever_clap'], gain=0.28)

            # 3) 同速无缝退回 stage2 4 小节（起点 = stageT mod 16 拍 = 0），继续演奏玩家音符
            p3 = p2 + seg2_n
            s2_back = s2[:seg3_n] * 0.66
            audit_buf[p3:p3 + xf_n] = audit_buf[p3 - xf_n:p3] * np.cos(u_xf) + s2_back[:xf_n] * np.sin(u_xf)
            audit_buf[p3 + xf_n:p3 + seg3_n] = s2_back[xf_n:]
            for beat_i in range(1, 15):
                combo += 1
                bar_idx = (beat_i // 4) % 4
                pool = bar_pools[bar_idx]
                tier_c = min(max(0, len(pool) - 3), (combo - 1) // 4)
                n_idx = pool[min(len(pool) - 1, tier_c + motif[(combo - 1) % 4])]
                h_idx = pool[min(len(pool) - 1, tier_c + motif[(combo - 1) % 4] + 2)]
                hit_t = (p3 / SR) + beat_i * b120 + float(rng_h.uniform(-0.010, 0.010))
                mix_stereo(audit_buf, hit_t, all_sfx[f"sfx_note_{n_idx + 1}"], gain=0.38)
                if h_idx != n_idx:
                    mix_stereo(audit_buf, hit_t, all_sfx[f"sfx_note_{h_idx + 1}"], gain=0.15)
                mix_stereo(audit_buf, (p3 / SR) + beat_i * b120, all_sfx['sfx_slap'], gain=0.08)

            audit_wav = os.path.join(tmpdir, 'audit_mix.wav')
            write_wav(audit_wav, normalise(soft_clip(audit_buf, 1.12), 0.90))
            encode_mp3(ffmpeg, audit_wav, args.audit_out, bitrate='160k')
            print(f"[AUDIT] Wrote same-tempo layered Fever mix: {args.audit_out}")

        total_bytes = sum(
            os.path.getsize(os.path.join(primary_out, fn))
            for fn in os.listdir(primary_out)
            if fn.endswith('.mp3')
        )
        hashes = {}
        for fn in sorted(os.listdir(primary_out)):
            if fn.endswith('.mp3'):
                import hashlib
                h = hashlib.sha256(open(os.path.join(primary_out, fn), 'rb').read()).hexdigest()
                hashes.setdefault(h, []).append(fn)
        dups = [v for v in hashes.values() if len(v) > 1]
        if dups:
            raise RuntimeError(f"Duplicate audio hashes detected: {dups}")
        report['duplicate_groups'] = len(dups)
        report['total_bytes'] = total_bytes
        report['total_mib'] = round(total_bytes / 1048576, 3)
        print(f"[TOTAL] {len([f for f in os.listdir(primary_out) if f.endswith('.mp3')])} MP3 files = {total_bytes / 1024:.1f} KB ({report['total_mib']} MiB / limit 1.75 MiB) | dups=0")
        if total_bytes > MAX_AUDIO_BYTES:
            raise RuntimeError(f"Audio budget exceeded: {report['total_mib']} MiB > 1.75 MiB")
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
