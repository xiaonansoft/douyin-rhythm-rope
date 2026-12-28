#!/usr/bin/env python3
"""《节奏跳绳王》原生 104 BPM 零变速精准切拍管线（严禁 atempo/变速）。

用法：python3 scripts/prepare_104bpm_bgm.py [project_dir]
输入：<project>/assets/audio_raw/bgm_main_raw.(mp3|wav)  与  bgm_fever_raw.(mp3|wav)
输出：<project>/assets/audio/bgm_main.mp3（-14 LUFS）、bgm_fever.mp3（-13 LUFS）
      并同步到 <project>/dist/assets/audio/ ；打印 BGM_BPM=104 元信息。

算法：
  1) 解码 44.1k 立体声 PCM（不变速、不重采样音高）。
  2) 40~180Hz 带通 → 平方能量包络（RMS，5ms 帧）+ 正向 spectral flux。
  3) 在 [0, T) 内以 2ms 步长搜索整拍网格，使 beat 网格处 flux/RMS 加权和最大；
     再折叠 4 拍（1 小节 = 4T），能量最强一拍定为 Downbeat（小节第 1 拍）。
  4) 从 Downbeat 起按 8 小节（32 拍 = 32*60/104 = 18.4615s）逐窗口评分：
     均值高 + 波动小 + 无能量低谷，取最优连续 8 小节，记录起点 t0。
  5) 裁 [t0, t0+DUR)；首尾 25ms 等功率交叉淡化（尾部 nx 帧与头部 nx 帧 cos/sin 混合，无缝循环）；
     响度归一 loudnorm（main -14 / fever -13 LUFS，TP -1.5）；128kbps 立体声 MP3。
"""
import subprocess, sys, os, math, array

BGM_BPM = 104.0
BEAT = 60.0 / BGM_BPM
BAR = 4 * BEAT
BARS = 8
DUR = BARS * BAR              # 18.461538s
XFADE = 0.025
SR_AN = 11025
SR_OUT = 44100
TMP = '/tmp/audio104'

proj = sys.argv[1] if len(sys.argv) > 1 else '/Users/yanwenqing/Downloads/douyin-rhythm-rope'
RAW_DIR = os.path.join(proj, 'assets/audio_raw')


def find_raw(base):
    for ext in ('.mp3', '.wav', '.m4a', '.flac'):
        p = os.path.join(RAW_DIR, base + ext)
        if os.path.exists(p):
            return p
    raise SystemExit('missing raw file: ' + base)


def decode_mono(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', path,
                        '-ac', '1', '-ar', str(SR_AN), '-f', 'f32le', '-'], capture_output=True)
    if r.returncode != 0:
        raise SystemExit('decode fail: ' + r.stderr.decode()[-300:])
    a = array.array('f'); a.frombytes(r.stdout)
    return a


def lowband_rms(x, sr, lo=40, hi=180, hop=55):
    """40~180Hz 低频带通后的平方能量包络（RMS）。用滑动平均近似带通（去直流/高频）：
    先一阶低通两次（去 >180Hz）+ 一阶高通两次（去 <40Hz），O(n) 精确且零依赖。"""
    a1 = 1.0 - math.exp(-2 * math.pi * hi / sr)     # 低通系数
    a2 = 1.0 - math.exp(-2 * math.pi * lo / sr)     # 高通泄漏系数
    y = [0.0] * len(x)
    lp1 = lp2 = 0.0
    hp1 = hp2 = 0.0
    for i, v in enumerate(x):
        lp1 += a1 * (v - lp1); lp2 += a1 * (lp1 - lp2)
        hp1 += a2 * (lp2 - hp1); hp2 += a2 * (hp1 - hp2)
        y[i] = lp2 - hp2
    env = []
    for i in range(0, len(y) - hop, hop):
        s = 0.0
        for j in range(i, i + hop):
            v = y[j]; s += v * v
        env.append(math.sqrt(s / hop))
    return env


def analyze(path, name):
    x = decode_mono(path)
    total = len(x) / SR_AN
    hop_s = 55 / SR_AN           # 5ms
    env = lowband_rms(x, SR_AN)
    flux = [max(0.0, env[i] - env[i - 1]) if i > 0 else 0.0 for i in range(len(env))]
    # 1) 搜索整拍网格相位（2ms 步长）
    steps = int(round(BEAT / 0.002))
    best = (-1.0, 0.0)
    for k in range(steps):
        off = k * 0.002
        s = 0.0
        p = off
        while p < total - 0.05:
            fi = int(p / hop_s)
            for d in (-1, 0, 1, 2):
                if 0 <= fi + d < len(env):
                    s += (env[fi + d] * 1.0 + flux[fi + d] * 0.8) * (1.0 if d == 0 else 0.5)
            p += BEAT
        if s > best[0]:
            best = (s, off)
    grid = best[1]
    # 2) 折叠 4 拍：最强拍 = Downbeat
    scores4 = []
    for j in range(4):
        s = 0.0
        p = grid + j * BEAT
        while p < total - 0.05:
            fi = int(p / hop_s)
            s += env[fi] + 0.6 * flux[fi]
            p += BAR
        scores4.append(s)
    down = grid + max(range(4), key=lambda i: scores4[i]) * BEAT
    # 3) 逐小节能量，选出最优连续 8 小节窗口
    bars = []
    p = down
    while p + BAR <= total + 1e-6:
        i0 = int(p * SR_AN); i1 = min(len(x), int((p + BAR) * SR_AN))
        seg = x[i0:i1]
        bars.append(math.sqrt(sum(v * v for v in seg) / max(1, len(seg))))
        p += BAR
    best_win = None
    for s in range(0, max(1, len(bars) - BARS + 1)):
        seg = bars[s:s + BARS]
        if not seg:
            continue
        m = sum(seg) / len(seg)
        sd = math.sqrt(sum((v - m) ** 2 for v in seg) / len(seg))
        low_seg = min(seg) / max(1e-6, m)
        score = m - 0.8 * sd + (0.0 if low_seg < 0.8 else 0.05)
        if best_win is None or score > best_win[0]:
            best_win = (score, s, m, sd)
    win_start = best_win[1] if best_win else 0
    t0 = down + win_start * BAR
    while t0 + DUR > total - 0.005 and win_start > 0:
        win_start -= 1
        t0 = down + win_start * BAR
    print('[%s] total=%.3fs grid=%.3fs beats4=%s -> downbeat=%.3fs; bars=%s; window bar#%d t0=%.3fs (mean=%.3f sd=%.4f)'
          % (name, total, grid, [round(v, 2) for v in scores4], down, [round(v, 2) for v in bars],
             win_start, t0, best_win[2] if best_win else 0, best_win[3] if best_win else 0))
    return t0


def cut(src, t0, out_name, lufs, name):
    os.makedirs(TMP, exist_ok=True)
    n = int(round(DUR * SR_OUT))
    nx = int(round(XFADE * SR_OUT))
    rawf = os.path.join(TMP, '_seg_%s.f32' % name)
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-ss', '%.6f' % t0, '-i', src,
                    '-t', '%.6f' % ((n + nx) / SR_OUT + 0.02), '-ac', '2', '-ar', str(SR_OUT), '-f', 'f32le', rawf], check=True)
    a = array.array('f')
    with open(rawf, 'rb') as fh:
        a.frombytes(fh.read())
    chan = len(a) // 2
    out = [0.0] * (n * 2)
    for i in range(min(n, chan)):
        out[i * 2] = a[i * 2]; out[i * 2 + 1] = a[i * 2 + 1]
    # 等功率交叉淡化：尾部 nx 帧 = A尾*cos + A头(下一圈起点)*sin → 循环点 end→start 连续
    for k in range(nx):
        w_in = math.sin(k / max(1, nx - 1) * math.pi / 2)
        w_out = math.cos(k / max(1, nx - 1) * math.pi / 2)
        it = n - nx + k
        if k < chan:
            out[it * 2] = out[it * 2] * w_out + a[k * 2] * w_in
            out[it * 2 + 1] = out[it * 2 + 1] * w_out + a[k * 2 + 1] * w_in
    pcm_f = os.path.join(TMP, '_pcm_%s.f32' % name)
    with open(pcm_f, 'wb') as fh:
        fh.write(array.array('f', out).tobytes())
    for d in (os.path.join(proj, 'assets/audio'), os.path.join(proj, 'dist/assets/audio')):
        os.makedirs(d, exist_ok=True)
        out_path = os.path.join(d, out_name)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR_OUT), '-ac', '2',
                        '-i', pcm_f, '-af', 'loudnorm=I=%.1f:TP=-1.5:LRA=11' % lufs,
                        '-ar', str(SR_OUT), '-ac', '2', '-b:a', '128k', out_path], check=True)
        print('   ->', out_path, os.path.getsize(out_path), 'bytes')


def main():
    print('BGM_BPM=%.0f BEAT=%.6fs DUR=%.6fs (8 bars / 32 beats)' % (BGM_BPM, BEAT, DUR))
    for base, out_name, lufs in (('bgm_main_raw', 'bgm_main.mp3', -14.0), ('bgm_fever_raw', 'bgm_fever.mp3', -13.0)):
        src = find_raw(base)
        t0 = analyze(src, base)
        cut(src, t0, out_name, lufs, base)
    print('done.')


if __name__ == '__main__':
    main()
