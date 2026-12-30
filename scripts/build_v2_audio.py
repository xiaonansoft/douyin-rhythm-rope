#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《跳绳大试炼 50！ v2》统一母带无缝演进音频管线 (scripts/build_v2_audio.py)
=============================================================================
专为彻底消除「玩着玩着突然换了首歌的割裂感」与「音效和 BGM 各响各的不协调感」而设计：
  1. 全程同一首歌、同一 D 大调 (0.0 半音零变调)、严格对齐同一 16 拍 (4 小节) 和声网格：
     全部四轨 (104 / 120 / 136 / 148 BPM) 100% 源自同一首 Gemini Lyria 3 录音室原声母带 (bgm_main_raw.mp3)：
     - Bar 0 (E-D-F#-G) -> Bar 1 (B-D-E-F#) -> Bar 2 (G-F#-E-D) -> Bar 3 (A-E-D-B) 四小节和声在四轨中 100% 同相锁定！
     - Stage 1 (104 BPM)：温暖松弛的主歌段 (Beats 0..16 x2)，轻柔高频滤波营造清爽开局呼吸感；
     - Stage 2 (120 BPM)：同一首歌自然推进至主歌+副歌衔接段 (Beats 0..16 + Beats 32..48)，全频段通透打开；
     - Stage 3 (136 BPM)：同一首歌全面进入高燃副歌主奏段 (Beats 32..48 x2)，微叠紧致电子反拍律动；
     - Fever   (148 BPM)：同一首歌副歌高潮 + 柔和 Dadd9 宽立体声星光空气泛音层；
     配合运行时 BeatAudioManager 的「16 拍乐句同相定位 + 420ms 等功率平滑交叉淡化」，升段与进出 Fever 绝不断句、绝不跳调、绝不换歌！
  2. 音效与 BGM 同空间、同调性、拍点量化合一：
     - 去除每拍刺耳的白噪破风与突兀切曲爆炸音；
     - sfx_note_1..8 采用与 bgm_main_raw 同一 D6/9 调式 (A5-B5-D6-E6-F#6-A6-B6-D7) 的温暖柔化电钢+颤音琴泛音水滴（带 32% 同质感大厅混响并柔化 >4.8kHz 毛刺），嵌入 BGM 混音内部而非干贴在表面！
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

RAW_NATIVE_BPM = 103.760
RAW_MAIN_BEAT0 = 0.1780

NOTE_MAP = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}

# 与 bgm_main_raw (D Major: Bm7 - G - D - A) 全程融为一体的温暖 D6/9 泛音阶梯
D_MAJOR_HARMONIC_NOTES = ['A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6', 'D7']


def note_to_midi(name):
    if isinstance(name, int):
        return name
    if len(name) == 2:
        return NOTE_MAP[name[0]] + 12 * (int(name[1]) + 1)
    return NOTE_MAP[name[:2]] + 12 * (int(name[2]) + 1)


def t_arr(dur):
    return np.arange(int(round(dur * SR)), dtype=np.float64) / SR


def env_ad(t, attack=0.002, decay=0.10):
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


def soft_clip(x, drive=1.12):
    return np.tanh(x * drive) / np.tanh(drive) if drive else x


def normalise(x, peak=0.88):
    m = float(np.max(np.abs(x))) or 1.0
    return x * (peak / m)


def mix_stereo(buf, start_sec, x, gain=1.0, pan=0.0):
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


# ────────────────────────── Swift CoreAudio 混响空间泛音渲染器（仅用于同空间柔和 D6/9 泛音水滴） ──────────────────────────
SWIFT_REVERB_RENDERER = r"""
import Foundation
import AVFoundation

struct NoteEv: Codable { let track: Int; let start: Double; let dur: Double; let midi: Int; let vel: Int }
struct TrackSpec: Codable { let program: Int; let bankMSB: Int?; let pan: Float; let gain: Float; let reverb: Float }
struct JobSpec: Codable { let outWav: String; let totalSec: Double; let tracks: [TrackSpec]; let notes: [NoteEv] }

let jsonData = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
let jobs = try JSONDecoder().decode([JobSpec].self, from: jsonData)
let dlsURL = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")
let renderFmt = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!

for job in jobs {
    let engine = AVAudioEngine()
    let verbBus = AVAudioMixerNode()
    let reverb = AVAudioUnitReverb()
    reverb.loadFactoryPreset(.mediumHall)
    reverb.wetDryMix = 34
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
        s.pan = t.pan; s.overallGain = 3.0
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


def decode_stereo_pcm(ffmpeg, path):
    r = subprocess.run(
        [ffmpeg, '-hide_banner', '-loglevel', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
        capture_output=True,
        check=True,
    )
    return np.frombuffer(r.stdout, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def slice_aligned_16beat_halves(raw_pcm, beat0_sec, native_bpm, half_a_start_beat, half_b_start_beat, xfade_sec=0.032):
    """
    严格按 16 拍 (4 小节完整和声循环 Bar 0..3) 为对齐单元切取两半并无缝拼接为 32 拍：
    确保 Stage 1 / Stage 2 / Stage 3 / Fever 在任意 beatPos ∈ [0..16) 永远处于完全相同的和弦位置！
    """
    beat_len = 60.0 / native_bpm
    seg_n = int(round(16 * beat_len * SR))
    xf_n = int(round(xfade_sec * SR))

    def grab_16(start_b):
        i0 = int(round((beat0_sec + start_b * beat_len) * SR))
        need = seg_n + xf_n
        out = np.zeros((need, 2), dtype=np.float64)
        avail = max(0, min(need, len(raw_pcm) - i0))
        if avail > 0:
            out[:avail] = raw_pcm[i0:i0 + avail]
        if avail < need and avail > 0:
            out[avail:] = raw_pcm[i0:i0 + (need - avail)]
        return out

    pa = grab_16(half_a_start_beat)
    pb = grab_16(half_b_start_beat)
    joined = np.zeros((seg_n * 2 + xf_n, 2), dtype=np.float64)
    joined[:seg_n + xf_n] = pa
    th = np.linspace(0, np.pi * 0.5, xf_n)[:, None]
    joined[seg_n:seg_n + xf_n] = pa[seg_n:seg_n + xf_n] * np.cos(th) + pb[:xf_n] * np.sin(th)
    joined[seg_n + xf_n:] = pb[xf_n:seg_n + xf_n]
    return joined


def master_unified_song_stage(ffmpeg, tmpdir, raw_main_pcm, half_a, half_b, target_bpm, stage_tier):
    """
    同一首 D 大调录音室原曲 (bgm_main_raw.mp3) 的四档无缝递进母带：
      - 0.0 半音零移调（全部锁定纯正 D 大调，切换时零调性断裂！）
      - Stage 1 (104 BPM)：温暖柔和主歌 (14kHz 丝滑高频柔化)
      - Stage 2 (120 BPM)：主歌进副歌全频段自然舒展
      - Stage 3 (136 BPM)：全副歌主奏 + 极轻巧的立体声反拍丝滑踩镲推进感
      - Fever   (148 BPM)：全副歌最高潮 + 柔和 Dadd9 宽声场星光空气层与轻巧节拍拍手
    """
    src_32 = slice_aligned_16beat_halves(raw_main_pcm, RAW_MAIN_BEAT0, RAW_NATIVE_BPM, half_a, half_b, xfade_sec=0.034)
    in_wav = os.path.join(tmpdir, f"unified_src_{target_bpm}.wav")
    stretched_wav = os.path.join(tmpdir, f"unified_str_{target_bpm}.wav")
    write_wav(in_wav, src_32)

    tempo_ratio = float(target_bpm) / RAW_NATIVE_BPM
    af_parts = [f"atempo={tempo_ratio:.6f}"]
    if stage_tier == 1:
        af_parts.append("lowpass=f=14200")
    # 柔和留出 2.2~4.2kHz 微空间供泛音呼吸
    af_parts.append("equalizer=f=3000:t=q:w=1.3:g=-1.6")
    subprocess.run(
        [ffmpeg, '-y', '-loglevel', 'error', '-i', in_wav, '-af', ",".join(af_parts), '-ar', str(SR), '-ac', '2', stretched_wav],
        check=True,
    )
    pcm = read_wav_stereo(stretched_wav)

    beat_sec = 60.0 / float(target_bpm)
    loop_n = int(round(32 * beat_sec * SR))
    xf_n = min(int(round(0.030 * SR)), max(0, len(pcm) - loop_n))
    out = np.zeros((loop_n, 2), dtype=np.float64)
    take = min(loop_n, len(pcm))
    out[:take] = pcm[:take]

    if xf_n > 32 and len(pcm) >= loop_n + xf_n:
        tail = pcm[loop_n:loop_n + xf_n]
        th = np.linspace(0, np.pi * 0.5, xf_n)[:, None]
        out[:xf_n] = tail * np.cos(th) + out[:xf_n] * np.sin(th)

    # 低频分频反拍微收敛：让高速 136/148 BPM 下原本浑厚的低频依然干净有弹性，同时不损失原曲温暖感
    if stage_tier >= 3:
        low_st = np.stack([lp_filter(out[:, 0], 145, 2), lp_filter(out[:, 1], 145, 2)], axis=1)
        high_st = out - low_st
        t_idx = np.arange(loop_n, dtype=np.float64) / SR
        bp = (t_idx / beat_sec) % 1.0
        pulse = np.exp(-((np.minimum(bp, 1.0 - bp)) / 0.18) ** 2)
        out = high_st + low_st * (0.64 + 0.36 * pulse)[:, None]

    # 透明温润整拍低频呼吸锚点（仅 50~110Hz 纯低频柔性补强，零塑料敲击声）
    t_k = t_arr(0.13)
    fr_k = 48.0 + 72.0 * np.exp(-t_k / 0.016)
    sub_punch = np.sin(2 * np.pi * np.cumsum(fr_k / SR)) * env_ad(t_k, 0.001, 0.052)
    punch_g = 0.08 + stage_tier * 0.035
    for k in range(32):
        mix_stereo(out, k * beat_sec, sub_punch, gain=punch_g, pan=0.0)

    # Stage 3 & Fever 叠入极克制细腻的反拍空气开镲 (Silky Air Hat @ +0.5 beat)，增强高速推进律动而不破坏原曲一致性
    if stage_tier >= 3:
        rng = np.random.default_rng(300 + stage_tier)
        t_h = t_arr(0.11)
        hat_air = hp_filter(rng.standard_normal(len(t_h)), 7800, 2) * env_ad(t_h, 0.001, 0.038)
        hat_g = 0.055 if stage_tier == 3 else 0.085
        for k in range(32):
            mix_stereo(out, (k + 0.5) * beat_sec, hat_air, gain=hat_g, pan=0.16 if k % 2 == 0 else -0.16)

    return normalise(soft_clip(out, 1.06), 0.91)


# ────────────────────────── 与 BGM 同空间、同 D6/9 调性的柔和音乐化交互音效 ──────────────────────────
def make_harmonic_sfx_jobs(tmpdir):
    """
    用清脆马林巴木琴 (Prog 12) + 钢片琴星光泛音 (Prog 8) + 颤音琴 (Prog 11) + Rhodes 电钢 (Prog 4) 搭配 24% 紧致录音室混响，
    既保证与 bgm_main_raw 纯正 D6/9 调性 100% 融为一体，又赋予每一次点按 0ms 清脆打击感与手机外放高穿透度！
    """
    jobs = []
    for idx, nm in enumerate(D_MAJOR_HARMONIC_NOTES):
        m = note_to_midi(nm)
        vibe_g = 0.56 + idx * 0.04
        glock_g = 0.34 + idx * 0.035
        jobs.append({
            "outWav": os.path.join(tmpdir, f"raw_d_note_{idx + 1}.wav"),
            "totalSec": 0.34,
            "tracks": [
                {"program": 12, "bankMSB": 0x79, "pan": -0.06, "gain": 0.86,    "reverb": 0.22},  # Crisp Marimba Attack
                {"program": 11, "bankMSB": 0x79, "pan":  0.10, "gain": vibe_g,  "reverb": 0.26},  # Bright Vibraphone Body
                {"program": 4,  "bankMSB": 0x79, "pan": -0.10, "gain": 0.62,    "reverb": 0.24},  # Warm Rhodes Harmony
                {"program": 8,  "bankMSB": 0x79, "pan":  0.04, "gain": glock_g, "reverb": 0.24},  # Celesta Sparkle Top
            ],
            "notes": [
                {"track": 0, "start": 0.000, "dur": 0.13, "midi": m,      "vel": 106 + idx * 2},
                {"track": 1, "start": 0.001, "dur": 0.16, "midi": m,      "vel": 98 + idx * 2},
                {"track": 2, "start": 0.000, "dur": 0.14, "midi": m - 12, "vel": 88 + idx * 2},
                {"track": 3, "start": 0.000, "dur": 0.12, "midi": m,      "vel": 92 + idx * 2},
            ],
        })

    # 连击里程碑 / 升段高光和弦扫拂 (Dadd9: A5 -> D6 -> E6 -> F#6 -> A6)
    swell_notes = [("A5", 0.00), ("D6", 0.040), ("E6", 0.080), ("F#6", 0.120), ("A6", 0.162)]
    jobs.append({
        "outWav": os.path.join(tmpdir, "raw_d_swell.wav"),
        "totalSec": 0.62,
        "tracks": [
            {"program": 46, "bankMSB": 0x79, "pan": -0.14, "gain": 0.72, "reverb": 0.38},
            {"program": 11, "bankMSB": 0x79, "pan":  0.14, "gain": 0.68, "reverb": 0.38},
            {"program": 4,  "bankMSB": 0x79, "pan":  0.00, "gain": 0.54, "reverb": 0.36},
        ],
        "notes": [
            item
            for i_n, (nm, st) in enumerate(swell_notes)
            for item in (
                {"track": 0, "start": st, "dur": 0.18 if i_n < 4 else 0.32, "midi": note_to_midi(nm), "vel": 88},
                {"track": 1, "start": st, "dur": 0.18 if i_n < 4 else 0.32, "midi": note_to_midi(nm), "vel": 84},
                *(
                    [{"track": 2, "start": st, "dur": 0.30, "midi": note_to_midi("D5"), "vel": 76}]
                    if i_n == 4 else []
                ),
            )
        ],
    })

    # 双摇 / 隼 预告与滞空双泛音 (A5 -> E6 / D6 -> A6 -> D7 温润五度双泛音)
    jobs.append({
        "outWav": os.path.join(tmpdir, "raw_d_cue_double.wav"),
        "totalSec": 0.26,
        "tracks": [
            {"program": 11, "bankMSB": 0x79, "pan": -0.12, "gain": 0.68, "reverb": 0.30},
            {"program": 46, "bankMSB": 0x79, "pan":  0.12, "gain": 0.64, "reverb": 0.30},
        ],
        "notes": [
            {"track": 0, "start": 0.000, "dur": 0.08, "midi": note_to_midi("A5"), "vel": 86},
            {"track": 1, "start": 0.000, "dur": 0.08, "midi": note_to_midi("A5"), "vel": 84},
            {"track": 0, "start": 0.072, "dur": 0.11, "midi": note_to_midi("E6"), "vel": 94},
            {"track": 1, "start": 0.072, "dur": 0.11, "midi": note_to_midi("E6"), "vel": 90},
        ],
    })
    jobs.append({
        "outWav": os.path.join(tmpdir, "raw_d_double_burst.wav"),
        "totalSec": 0.36,
        "tracks": [
            {"program": 11, "bankMSB": 0x79, "pan": -0.14, "gain": 0.74, "reverb": 0.34},
            {"program": 46, "bankMSB": 0x79, "pan":  0.14, "gain": 0.72, "reverb": 0.34},
        ],
        "notes": [
            {"track": 1, "start": 0.000, "dur": 0.10, "midi": note_to_midi("D6"),  "vel": 92},
            {"track": 0, "start": 0.055, "dur": 0.16, "midi": note_to_midi("A6"),  "vel": 98},
            {"track": 1, "start": 0.055, "dur": 0.18, "midi": note_to_midi("F#6"), "vel": 92},
        ],
    })
    return jobs


def sfx_feather_tap_flick():
    """清脆竞速跳绳擦地 + 球鞋踏拍瞬态 (sfx_slap)：38ms 紧致弹性抽地声，赋予真实跳绳物理打击感！"""
    dur = 0.048
    t = t_arr(dur)
    rng = np.random.default_rng(312)
    whip_snap = bp_filter(rng.standard_normal(len(t)), 1400, 5600, 2) * env_ad(t, 0.0004, 0.0085) * 0.62
    mound_tap = np.sin(2 * np.pi * (185 + 480 * np.exp(-t / 0.0055)) * t) * env_ad(t, 0.0004, 0.014) * 0.58
    mono = soft_clip(whip_snap + mound_tap, 1.15)
    return normalise(np.stack([mono, mono * 0.96], axis=1), 0.74)


def sfx_soft_rope_swish():
    """清透立体声挥绳破风音 (sfx_whoosh / sfx_cue_feint)"""
    dur = 0.088
    t = t_arr(dur)
    rng = np.random.default_rng(108)
    u = np.linspace(0, 1, len(t))
    sw = bp_filter(rng.standard_normal(len(t)), 950, 3800, 2) * (np.sin(u * np.pi) ** 1.85)
    pan = -0.28 + 0.56 * u
    ang = (pan + 1.0) * (np.pi / 4.0)
    return normalise(np.stack([sw * np.cos(ang), sw * np.sin(ang)], axis=1), 0.60)


def sfx_soft_double_whip():
    """叠入双摇泛音前段的清脆立体声二连破风"""
    dur = 0.36
    rng = np.random.default_rng(409)
    out = np.zeros((int(dur * SR), 2))
    for st, pan in [(0.000, -0.34), (0.055, 0.34)]:
        t = t_arr(0.052)
        u = np.linspace(0, 1, len(t))
        w = bp_filter(rng.standard_normal(len(t)), 1500, 5200, 2) * (np.sin(u * np.pi) ** 1.8) * 0.48
        mix_stereo(out, st, w, gain=1.0, pan=pan)
    return out


def sfx_bonk_soft():
    """鲜明喜剧破防绊绳反馈音 (sfx_bonk_ouch)：清脆勾绳 + Q弹下滑音，失误掉血反馈清晰直接！"""
    dur = 0.25
    t = t_arr(dur)
    rng = np.random.default_rng(901)
    snag = bp_filter(rng.standard_normal(len(t)), 700, 3400, 2) * env_ad(t, 0.0008, 0.024) * 0.48
    boing_fr = 320.0 - 195.0 * (1.0 - np.exp(-t / 0.085))
    boing = np.sin(2 * np.pi * np.cumsum(boing_fr / SR)) * env_ad(t, 0.0012, 0.115) * 0.72
    thud = np.sin(2 * np.pi * np.cumsum((95.0 + 130.0 * np.exp(-t / 0.020)) / SR)) * env_ad(t, 0.001, 0.055) * 0.54
    mono = soft_clip(snag + boing + thud, 1.18)
    return normalise(np.stack([mono, mono * 0.98], axis=1), 0.86)


def sfx_trip_soft():
    """出局坐地喜剧收尾音"""
    dur = 0.34
    t = t_arr(dur)
    fr = 240.0 * np.exp(-t / 0.11) + 58.0
    thud = np.sin(2 * np.pi * np.cumsum(fr / SR)) * env_ad(t, 0.0015, 0.16)
    return normalise(np.stack([thud, thud], axis=1), 0.82)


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
    low = bp_filter(pcm.astype(np.float64), 40, 165, 2) ** 2

    total_beats = bars * 4
    on_e, off_e = [], []
    for k in range(total_beats):
        t_on = k * beat_sec
        i0, i1 = max(0, int((t_on - 0.016) * SR)), min(len(low), int((t_on + 0.072) * SR))
        if i1 > i0:
            on_e.append(float(np.mean(low[i0:i1])))
        t_off = (k + 0.50) * beat_sec
        j0, j1 = max(0, int((t_off - 0.016) * SR)), min(len(low), int((t_off + 0.072) * SR))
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

    ffmpeg = shutil.which('ffmpeg') or os.path.expanduser('~/.local/bin/ffmpeg')
    raw_main_path = os.path.join(args.proj, 'assets', 'audio_raw', 'bgm_main_raw.mp3')
    if not os.path.exists(raw_main_path):
        raise RuntimeError(f"Missing Lyria 3 studio raw master: {raw_main_path}")

    out_dirs = [
        os.path.join(args.proj, 'assets', 'audio'),
        os.path.join(args.proj, 'dist', 'assets', 'audio'),
    ]
    for d in out_dirs:
        os.makedirs(d, exist_ok=True)
    primary_out = out_dirs[0]

    raw_main_pcm = decode_stereo_pcm(ffmpeg, raw_main_path)

    # 四轨 100% 统一源自同一首 D 大调原曲 bgm_main_raw.mp3，0.0 半音零移调，且每段 16 拍和弦网格严格同相！
    bgm_specs = [
        ('bgm_stage1_104', 0,  0,  104, 1, '128k', -14.0),  # 主歌温暖起步 (Beats 0..16 x 2)
        ('bgm_stage2_120', 0,  32, 120, 2, '128k', -13.7),  # 主歌自然推入副歌 (Beats 0..16 + Beats 32..48)
        ('bgm_stage3_136', 32, 32, 136, 3, '128k', -13.4),  # 全副歌高燃冲刺 (Beats 32..48 x 2)
        ('bgm_fever_148',  32, 32, 148, 4, '128k', -13.0),  # 全副歌狂欢高潮 (Beats 32..48 x 2)
    ]

    tmpdir = tempfile.mkdtemp(prefix='rr_v2_unified_song_')
    report = {'bgm': {}, 'total_bytes': 0}

    try:
        # 1) 渲染四档同曲无缝演进 BGM
        for name, ha, hb, bpm, tier, br, lufs in bgm_specs:
            master_pcm = master_unified_song_stage(ffmpeg, tmpdir, raw_main_pcm, ha, hb, target_bpm=bpm, stage_tier=tier)
            wav_p = os.path.join(tmpdir, name + '.wav')
            mp3_p = os.path.join(primary_out, name + '.mp3')
            write_wav(wav_p, master_pcm)
            encode_mp3(ffmpeg, wav_p, mp3_p, bitrate=br, lufs=lufs)
            shutil.copy2(mp3_p, os.path.join(out_dirs[1], name + '.mp3'))
            v = verify_bgm_mp3(ffmpeg, mp3_p, bpm=bpm, bars=8)
            report['bgm'][name] = v
            print(f"[BGM] {name}.mp3 | {bpm} BPM (Unified D-Major) | {v['actual_sec']}s (Δ={v['dur_diff_ms']}ms) | kickRatio={v['kick_on_vs_off_ratio']}x | {v['size_kb']} KB | pass={v['pass']}")
            if args.verify and not v['pass']:
                raise RuntimeError(f"BGM verification failed for {name}: {v}")

        # 2) 渲染同混响空间的柔和 D6/9 电钢/颤音琴泛音水滴（低通柔化 <4.8kHz，消除任何干硬金属毛刺）
        swift_src = os.path.join(tmpdir, 'render_reverb_sfx.swift')
        jobs_json = os.path.join(tmpdir, 'jobs.json')
        with open(swift_src, 'w', encoding='utf-8') as sf:
            sf.write(SWIFT_REVERB_RENDERER)
        with open(jobs_json, 'w', encoding='utf-8') as jf:
            json.dump(make_harmonic_sfx_jobs(tmpdir), jf)
        subprocess.run(['/usr/bin/swift', swift_src, jobs_json], check=True)

        for idx in range(1, 9):
            pcm = read_wav_stereo(os.path.join(tmpdir, f"raw_d_note_{idx}.wav"))
            # 注入 7ms 木槌指尖瞬态微弹头 (0ms 触屏即响，不带任何白噪毛刺) + 保留至 9800Hz 的晶莹泛音穿透力！
            t_pop = np.arange(len(pcm), dtype=np.float64) / SR
            mallet_pop = np.sin(2 * np.pi * (380.0 + 640.0 * np.exp(-t_pop / 0.0032)) * t_pop) * env_ad(t_pop, 0.0003, 0.0075) * 0.22
            for ch in (0, 1):
                pcm[:, ch] = hp_filter(pcm[:, ch], 300, 2)
                pcm[:, ch] = lp_filter(pcm[:, ch], 9800, 2) + mallet_pop
            pcm = normalise(soft_clip(pcm, 1.12), 0.80 + idx * 0.008)
            wp = os.path.join(tmpdir, f"sfx_note_{idx}.wav")
            mp = os.path.join(primary_out, f"sfx_note_{idx}.mp3")
            write_wav(wp, pcm)
            encode_mp3(ffmpeg, wp, mp, bitrate='96k')
            shutil.copy2(mp, os.path.join(out_dirs[1], f"sfx_note_{idx}.mp3"))

        swell_pcm = read_wav_stereo(os.path.join(tmpdir, "raw_d_swell.wav"))
        for ch in (0, 1):
            swell_pcm[:, ch] = lp_filter(hp_filter(swell_pcm[:, ch], 300, 2), 9600, 2)
        swell_pcm = normalise(swell_pcm, 0.85)

        cue_dbl_pcm = normalise(read_wav_stereo(os.path.join(tmpdir, "raw_d_cue_double.wav")), 0.82)
        dbl_burst_raw = read_wav_stereo(os.path.join(tmpdir, "raw_d_double_burst.wav"))
        whip = sfx_soft_double_whip()
        nm = min(len(dbl_burst_raw), len(whip))
        dbl_burst_pcm = normalise(dbl_burst_raw[:nm] + whip[:nm], 0.88)

        all_sfx = {
            'sfx_whoosh':      sfx_soft_rope_swish(),
            'sfx_cue_feint':   sfx_soft_rope_swish(),
            'sfx_slap':        sfx_feather_tap_flick(),
            'sfx_cue_double':  cue_dbl_pcm,
            'sfx_shield':      dbl_burst_pcm,
            'sfx_overtake':    swell_pcm,
            'sfx_stage_up':    swell_pcm,
            'sfx_fever_start': swell_pcm,
            'sfx_crown_50':    normalise(swell_pcm, 0.90),
            'sfx_bonk_ouch':   sfx_bonk_soft(),
            'sfx_trip':        sfx_trip_soft(),
        }
        for s_name, pcm in all_sfx.items():
            wp = os.path.join(tmpdir, f"{s_name}.wav")
            mp = os.path.join(primary_out, f"{s_name}.mp3")
            write_wav(wp, pcm)
            encode_mp3(ffmpeg, wp, mp, bitrate='96k')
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
