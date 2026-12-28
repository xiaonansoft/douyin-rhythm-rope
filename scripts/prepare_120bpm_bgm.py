#!/usr/bin/env python3
"""《节奏跳绳王》120 BPM 伴奏管线。

用法：
  python3 scripts/prepare_120bpm_bgm.py [源音频] [原曲BPM]
  - 源音频默认 assets/audio_raw/origin_song.mp3（已 AI 去人声）
  - 原曲 BPM 默认 105.8

流程：atempo 无变调对齐 120.000 BPM → 定位副歌(能量最高) / 主歌(前半明快) 32 拍窗口
      → 各裁 16.000s，30ms 首尾淡入淡出做无缝循环 → loudnorm 归一 → 128kbps 立体声 MP3。
"""
import subprocess, sys, os, array, math

WS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(WS, 'assets/audio_raw/origin_song.mp3')
ORIG_BPM = float(sys.argv[2]) if len(sys.argv) > 2 else 105.8
TARGET = 120.0
BEAT = 60.0 / TARGET
BARS = 32
DUR = BARS * BEAT
OUT_DIR = os.path.join(WS, 'assets/audio')
TMP = '/tmp/audio_work'
os.makedirs(TMP, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit('error: ' + ' '.join(cmd[:3]) + '\n' + (r.stderr or '')[-500:])
    return r.stdout


def atempo_chain(ratio):
    parts = []
    while ratio > 2.0:
        parts.append('atempo=2.0'); ratio /= 2.0
    while ratio < 0.5:
        parts.append('atempo=0.5'); ratio *= 2.0
    parts.append('atempo=%.6f' % ratio)
    return ','.join(parts)


def main():
    ratio = TARGET / ORIG_BPM
    master = os.path.join(TMP, 'master_120.wav')
    print('[1/4] atempo 无变调对齐 %.1f -> 120.0 BPM (ratio=%.4f)' % (ORIG_BPM, ratio))
    run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', SRC,
         '-af', atempo_chain(ratio), '-ar', '44100', '-ac', '2', '-c:a', 'pcm_s16le', master])
    print('[2/4] 母带:', master)

    mono = os.path.join(TMP, 'm_mono.f32')
    run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', master, '-ac', '1', '-ar', '11025', '-f', 'f32le', mono])
    d = array.array('f')
    with open(mono, 'rb') as fh:
        d.fromfile(fh, os.path.getsize(mono) // 4)
    SR = 11025
    total = len(d) / SR
    win = int(SR * 0.5)
    env = []
    for i in range(0, len(d) - win, win):
        s = 0.0
        for j in range(i, i + win):
            s += d[j] * d[j]
        env.append(math.sqrt(s / win))

    def win_energy(t0):
        a = max(0, int(t0 / 0.5)); b = min(len(env), int((t0 + DUR) / 0.5))
        if b <= a: return 0
        return sum(env[a:b]) / (b - a)

    # 副歌：后半能量最高 32 拍
    best_f = (None, -1)
    t = 20.0
    while t + DUR + 1 < total:
        e = win_energy(t)
        if e > best_f[1]: best_f = (t, e)
        t += 1.0
    # 主歌：前半最明快 32 拍
    best_m = (None, -1)
    t = 6.0
    while t < 20.0 and t + DUR < total:
        e = win_energy(t)
        if e > best_m[1]: best_m = (t, e)
        t += 1.0
    print('[3/4] 主歌窗口 %.1fs (rms %.3f) | 副歌窗口 %.1fs (rms %.3f)' % (best_m[0], best_m[1], best_f[0], best_f[1]))

    def cut(start, dur, out, lufs):
        flt = ('atrim=start=%.3f:duration=%.3f,asetpts=PTS-STARTPTS,'
               'afade=t=in:st=0:d=0.03,afade=t=out:st=%.3f:d=0.03,'
               'loudnorm=I=%.1f:TP=-1.5:LRA=11') % (start, dur, dur - 0.03, lufs)
        run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', master, '-af', flt,
             '-ar', '44100', '-ac', '2', '-b:a', '128k', '-t', '%.3f' % dur, out])
        return out

    output_main = os.path.join(OUT_DIR, 'bgm_main_120.mp3')
    output_fever = os.path.join(OUT_DIR, 'bgm_fever_120.mp3')
    # 峰值对齐：把第一个重底鼓峰（相对 0.5s 拍网格偏移的峰值）对齐到窗口首拍
    def first_peak_offset(t0):
        # 低频包络近似：用 10ms 帧 RMS 找窗口起 1.5s 内最强峰相对网格偏移
        a = int(t0 * SR); b = min(len(d), int((t0 + 1.5) * SR))
        w10 = int(SR * 0.01)
        fe = []
        for i in range(a, b - w10, w10):
            acc = 0.0
            for j in range(i, i + w10): acc += d[j]
            fe.append(abs(acc / w10))
        if not fe: return 0.0
        idx = max(range(len(fe)), key=lambda i: fe[i])
        return (idx * 0.01) % 0.5
    off_m = first_peak_offset(best_m[0])
    off_f = first_peak_offset(best_f[0])
    print('[3.5/4] 峰值对齐偏移 main=+%.0fms fever=+%.0fms' % (off_m * 1000, off_f * 1000))
    cut(best_m[0] + off_m, DUR, output_main, -14.0)
    cut(best_f[0] + off_f, DUR, output_fever, -13.0)
    print('[4/4] 已输出:')
    for p in (output_main, output_fever):
        print('   ', p, os.path.getsize(p), 'bytes')


if __name__ == '__main__':
    main()
