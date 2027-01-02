"""Records every line of the game in Nepali, each person with a voice of their own.

    pip install piper-tts soundfile
    node scripts/voices/lines.mjs > lines.json
    python scripts/voices/speak.py lines.json <folder with the two voice models> public/assets/voices
Add `<part> <parts>` to share the work out over several processes, then run it with `join` in their place.

Models: https://huggingface.co/rhasspy/piper-voices (ne_NP google medium, 18 women, from OpenSLR 43, CC BY-SA 4.0;
ne_NP chitwan medium, one man, CC0), saved as google.onnx and chitwan.onnx with their .json files.
"""
import io, json, os, struct, sys, wave
import numpy as np, soundfile
from piper import PiperVoice, SynthesisConfig

# model and speaker, pitch, size of the throat (below 1 is a bigger person), pace
G, C = 'google', 'chitwan'
CAST = {
    'Bibek': (C, 0, 1.0, 1.0, 0.95), 'Asan Sauji': (C, 0, 0.86, 0.95, 1.05), 'Surya Sauji': (G, 8, 0.6, 0.86, 1.0), 'Kanchhi Didi': (G, 4, 0.95, 0.98, 1.0), 'Dipika': (G, 9, 1.04, 1.03, 0.94), 'Yomari Bajyai': (G, 16, 0.8, 0.95, 1.22),
    'Saraswati Aama': (G, 12, 0.84, 0.96, 1.15), 'Sabina': (G, 2, 1.0, 1.02, 0.94), 'Bishnu Kaka': (C, 0, 0.92, 0.91, 1.12), 'Narayan Baje': (C, 0, 0.8, 0.94, 1.3), 'Prakash': (G, 7, 0.68, 0.9, 0.92), 'Gita Didi': (G, 13, 0.92, 1.0, 1.0),
    'Kiran': (C, 0, 1.14, 1.05, 0.9), 'Ram Dai': (G, 0, 0.56, 0.84, 1.02), 'Anisha': (G, 11, 1.08, 1.05, 0.92), 'Aarav': (G, 3, 1.06, 1.14, 0.95), 'Mina Phupu': (G, 6, 0.86, 0.97, 1.08), 'Nabin Kaka': (C, 0, 0.84, 0.89, 1.15),
    'm1': (C, 0, 1.05, 0.98, 0.9), 'm2': (C, 0, 0.9, 1.02, 0.94), 'm3': (G, 5, 0.6, 0.85, 0.92), 'm4': (G, 14, 0.66, 0.89, 0.95), 'm5': (C, 0, 1.18, 1.0, 0.88), 'm6': (G, 10, 0.54, 0.83, 1.0),
    'w1': (G, 0, 1.0, 1.0, 0.92), 'w2': (G, 1, 0.94, 0.99, 0.95), 'w3': (G, 5, 1.06, 1.03, 0.9), 'w4': (G, 10, 0.9, 0.98, 0.98), 'w5': (G, 14, 1.03, 1.02, 0.92), 'w6': (G, 15, 0.97, 1.0, 0.95), 'w7': (G, 17, 1.1, 1.05, 0.9), 'w8': (G, 7, 0.88, 0.97, 0.98),
    'em1': (C, 0, 0.78, 0.92, 1.28), 'em2': (C, 0, 1.1, 0.93, 1.32), 'em3': (G, 12, 0.56, 0.86, 1.25), 'ew1': (G, 8, 0.8, 0.95, 1.22), 'ew2': (G, 16, 0.9, 0.93, 1.3), 'ew3': (G, 6, 0.76, 0.96, 1.2),
    'k1': (G, 11, 1.18, 1.2, 0.95), 'k2': (G, 3, 1.3, 1.24, 0.92), 'k3': (G, 2, 1.1, 1.17, 1.0), 'k4': (G, 13, 1.36, 1.28, 0.98), 'k5': (G, 9, 1.24, 1.18, 0.9), 'k6': (G, 17, 1.14, 1.22, 0.96),
}
AGED = {'Yomari Bajyai', 'Saraswati Aama', 'Narayan Baje', 'em1', 'em2', 'em3', 'ew1', 'ew2', 'ew3'}
MEN = {'Bibek', 'Asan Sauji', 'Surya Sauji', 'Bishnu Kaka', 'Narayan Baje', 'Prakash', 'Kiran', 'Ram Dai', 'Nabin Kaka', 'Aarav'}


def key(text):
    """Same as keyOf in src/audio/recorded.ts"""
    h = 2166136261
    b = text.encode('utf-16-le')
    for i in range(0, len(b), 2): h = ((h ^ (b[i] | b[i + 1] << 8)) * 16777619) & 0xffffffff
    return format(h, '08x')


def pitch_track(a, sr):
    """Fundamental every 5 ms by autocorrelation, 0 where there is none"""
    step, n = sr // 200, 1024
    pad = np.pad(a, (n // 2, n)); m = len(a) // step + 1
    fr = np.stack([pad[i * step:i * step + n] for i in range(m)]); fr = fr - fr.mean(1, keepdims=True); e = (fr ** 2).mean(1)
    c = np.fft.irfft(np.abs(np.fft.rfft(fr * np.hanning(n), 2 * n)) ** 2)[:, :n] / np.correlate(np.hanning(n), np.hanning(n), 'full')[n - 1:].clip(1e-3)
    lo, hi = sr // 420, sr // 75; k = lo + c[:, lo:hi].argmax(1); strong = c[np.arange(m), k] / (c[:, 0] + 1e-12)
    f = np.where((strong > 0.45) & (e > e.max() * 2e-3), sr / k, 0.0)
    for i in range(m):
        w = f[max(0, i - 4):i + 5]; w = w[w > 0]
        if f[i] and len(w) > 2: f[i] = np.median(w)
    return f, step


def shape(a, sr, pitch, size, aged, seed):
    """Pitch by moving single waves of the voice closer or further apart; the throat by playing the result faster or slower"""
    f, step = pitch_track(a, sr); ratio = pitch / size
    at = lambda i: f[min(len(f) - 1, int(i // step))]
    marks, i = [], 0
    while i < len(a):
        v = at(i); T = int(sr / v) if v else sr // 125
        if v:
            lo, hi = max(0, i - T // 4), min(len(a), i + T // 4 + 1)
            if hi > lo: i = lo + int(a[lo:hi].argmax())
        marks.append((i, T, v > 0)); i += T
    out = np.zeros(len(a) + sr); norm = np.zeros_like(out); t = 0.0; q = 0
    while t < len(a):
        while q + 1 < len(marks) and abs(marks[q + 1][0] - t) <= abs(marks[q][0] - t): q += 1
        m, T, voiced = marks[q]; lo = max(0, m - T); g = a[lo:m + T]; w = np.hanning(2 * T + 1)[lo - m + T:][:len(g)]
        o = int(t) - (m - lo)
        if o < 0: g, w, o = g[-o:], w[-o:], 0
        out[o:o + len(g)] += g * w; norm[o:o + len(g)] += w
        wob = 1 + 0.022 * np.sin(2 * np.pi * 5.2 * t / sr + seed) if aged else 1
        t += T / (ratio * wob) if voiced else T
    out = (out / np.maximum(norm, 0.35))[:len(a)]
    if aged: out = out + np.random.default_rng(seed).normal(0, 1, len(out)) * np.abs(out) * 0.05
    return np.interp(np.arange(0, len(out) - 1, size), np.arange(len(out)), out) if size != 1 else out


def main():
    if 'join' in sys.argv:
        out = sys.argv[3]; all_ = {}
        for f in sorted(os.listdir(out)):
            if f.startswith('part'): all_.update(json.load(open(f'{out}/{f}', encoding='utf-8'))); os.remove(f'{out}/{f}')
        json.dump(all_, open(f'{out}/index.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); print(len(all_), 'voices,', sum(len(v['clips']) for v in all_.values()), 'clips'); return
    lines = json.load(open(sys.argv[1], encoding='utf-8')); models, out = sys.argv[2], sys.argv[3]; os.makedirs(out, exist_ok=True)
    part, parts = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (0, 1)
    # Work is shared out by number of lines
    load = [0] * parts; mine = []
    for v in sorted(lines, key=lambda v: -len(lines[v])):
        k = load.index(min(load)); load[k] += len(lines[v])
        if k == part: mine.append(v)
    say = {}; index = {}; secs = 0
    for v in mine:
        model, speaker, pitch, size, pace = CAST[v]
        if model not in say: say[model] = PiperVoice.load(f'{models}/{model}.onnx', f'{models}/{model}.onnx.json')
        blob, clips = bytearray(), {}
        for i, text in enumerate(lines[v]):
            buf = io.BytesIO()
            with wave.open(buf, 'wb') as w: say[model].synthesize_wav(text, w, syn_config=SynthesisConfig(speaker_id=speaker if model == G else None, length_scale=pace * size, noise_scale=0.55, noise_w_scale=0.5))
            buf.seek(0); a, sr = soundfile.read(buf, dtype='float64')
            a = shape(a, sr, pitch, size, v in AGED, i)
            loud = np.nonzero(np.abs(a) > 0.012)[0]
            if not len(loud): print('silent:', v, text); continue
            a = a[max(0, loud[0] - 400):loud[-1] + 1600]
            a = a * (0.11 / np.sqrt((a ** 2).mean())); a = np.tanh(a * 1.1) / 1.1
            a[-800:] *= np.linspace(1, 0, 800); secs += len(a) / sr
            enc = io.BytesIO(); soundfile.write(enc, a, sr, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=0.72)
            clips[key(text)] = [len(blob), enc.tell()]; blob += enc.getvalue()
        name = v.lower().replace(' ', '-'); open(f'{out}/{name}.bin', 'wb').write(blob)
        index[v] = {'file': name, 'g': 'm' if v in MEN or v[0] == 'm' or v[:2] == 'em' else 'f', 'age': 'child' if v[0] == 'k' and v[1:].isdigit() else 'elder' if v in AGED else 'adult', 'clips': clips}
    json.dump(index, open(f'{out}/' + ('index.json' if parts == 1 else f'part{part}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(part, len(mine), 'voices', round(secs), 's of speech')


if __name__ == '__main__': main()
