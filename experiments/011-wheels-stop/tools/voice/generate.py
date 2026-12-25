#!/usr/bin/env python3
"""Records the spoken lines of src/audio/lines.js and packs them into src/audio/voicebank.js.

    <venv>/bin/python tools/voice/generate.py --voices <dir with en_US-*-medium.onnx>
        [--only regex]     re-record only these ids, keep the rest of the bank
        [--takes 10]       most takes to try per line
        [--noise 7]        listen over wind noise as well, that many dB below the voice
        [--asr small.en]   faster-whisper model used to check every line ('' = no check)
        [--wav <dir>]      also write the finished clips as WAV, and report.json

venv: pip install piper-tts lameenc numpy scipy faster-whisper av
Voices: https://huggingface.co/rhasspy/piper-voices (licences in docs/LICENSES-audio.md).

A synthesiser reads a lone "Fifty." differently every time, sometimes as mush. So each line is recorded several times, put
through the same processing and MP3 round trip the player will hear, transcribed, and the clearest take that fits its slot wins.
"""
import argparse, base64, difflib, hashlib, io, json, os, re, subprocess, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly, lfilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'src', 'audio', 'voicebank.js')
SR = 22050

# voice model, base length scale (lower = faster), bit rate, sample rate of the MP3. Everybody is band-limited below 7.6 kHz, so 16 kHz loses
# nothing and 24 kbit/s there spends as many bits per sample as 33 would at 22 kHz.
CAST = {
    'PLT':    dict(model='en_US-joe-medium',     pace=0.92, kbps=24, sr=16000),
    'CAPCOM': dict(model='en_US-kristin-medium', pace=0.90, kbps=24, sr=16000),
}
LOUDNESS = -16.5   # dB, K-weighted level of the voiced part, the same for everybody
PEAK = 0.80        # leaves room for MP3 overshoot
MAX_PAUSE = 0.17   # s, longest silence kept between two phrases
PROCESSING = 3     # bump when the chain changes, so stale clips show up in the test


# --- signal helpers ----------------------------------------------------------------------------------------------------------------
def filt(x, kind, f, order=2, sr=SR): return sosfilt(butter(order, f, kind, fs=sr, output='sos'), x)

def peak_eq(x, f, gain_db, q, sr=SR):
    a, w = 10 ** (gain_db / 40), 2 * np.pi * f / sr
    al, c = np.sin(w) / (2 * q), np.cos(w)
    b, d = np.array([1 + al * a, -2 * c, 1 - al * a]), np.array([1 + al / a, -2 * c, 1 - al / a])
    return lfilter(b / d[0], d / d[0], x)

def envelope(x, sr=SR, attack=0.004, release=0.09):
    a, r, e, y = np.exp(-1 / (sr * attack)), np.exp(-1 / (sr * release)), 0.0, np.empty(len(x))
    for i, v in enumerate(np.abs(x)):
        k = a if v > e else r
        e = v + (e - v) * k
        y[i] = e
    return y

def compress(x, threshold_db, ratio, sr=SR):
    lev = 20 * np.log10(envelope(x, sr) + 1e-6)
    return x * 10 ** (-np.maximum(0, lev - threshold_db) * (1 - 1 / ratio) / 20)

def loudness(x, sr=SR):
    """K-weighted level of the frames that carry speech."""
    y = filt(peak_eq(x, 3000, 4, 0.7, sr), 'highpass', 60, 2, sr)
    n = int(sr * 0.05)
    p = np.array([np.mean(y[i:i + n] ** 2) for i in range(0, max(1, len(y) - n + 1), n // 2)]) + 1e-12
    p = p[p > p.max() * 10 ** -1.5]
    return 10 * np.log10(p.mean())

def voiced_span(x, sr, floor_db=-36, pre=0.012, post=0.05):
    n = int(sr * 0.006)
    e = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, 'same'))
    on = np.flatnonzero(e > e.max() * 10 ** (floor_db / 20))
    return (max(0, on[0] - int(pre * sr)), min(len(x), on[-1] + int(post * sr))) if len(on) else (0, len(x))

def tighten(x, sr):
    """Cut the pauses a reader makes at full stops down to a pilot's."""
    n = int(sr * 0.008)
    e = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, 'same'))
    quiet = e < e.max() * 10 ** (-38 / 20)
    out, i, keep, f = [], 0, int(MAX_PAUSE * sr), int(0.006 * sr)
    while i < len(x):
        j = i
        while j < len(x) and quiet[j] == quiet[i]: j += 1
        if quiet[i] and j - i > keep:
            a, b = x[i:i + keep // 2].copy(), x[j - keep // 2:j].copy()
            a[-f:] *= np.linspace(1, 0, f); b[:f] *= np.linspace(0, 1, f)
            out += [a, b]
        else: out.append(x[i:j])
        i = j
    return np.concatenate(out)

def fade(x, sr, a=0.004, b=0.018):
    n, m = int(a * sr), int(b * sr)
    x = x.copy(); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 1.5
    return x

def finish(x, sr):
    x = x * 10 ** ((LOUDNESS - loudness(x, sr)) / 20)
    p = np.abs(x).max()
    if p > PEAK:                                       # round the peaks off above a knee, then hold the ceiling
        k = PEAK * 0.6
        over = np.abs(x) > k
        x[over] = np.sign(x[over]) * (k + (PEAK - k) * np.tanh((np.abs(x[over]) - k) / (PEAK - k)))
    return x

def treat(x, who):
    """The crew intercom, or a radio loop from Houston."""
    a, b = voiced_span(x, SR); x = tighten(x[a:b], SR)
    x = x / (np.abs(x).max() + 1e-9)
    x = filt(x, 'highpass', 90)
    if who == 'PLT':
        x = compress(x, -16, 2.6)
        x = peak_eq(filt(filt(x, 'highpass', 230, 2), 'lowpass', 4600, 3), 2300, 4.5, 0.8)
        x = np.tanh(1.7 * x / np.abs(x).max()) / np.tanh(1.7)
        x = filt(filt(x, 'highpass', 200, 2), 'lowpass', 5000, 3)
    else:
        x = compress(x, -22, 4)
        x = peak_eq(filt(filt(x, 'highpass', 400, 4), 'lowpass', 2900, 5), 1750, 5, 0.9)
        x = x / np.abs(x).max()
        x = np.tanh(3.0 * x + 0.12) - np.tanh(0.12)    # slightly lopsided, like a tired output stage
        x = filt(filt(x, 'highpass', 340, 3), 'lowpass', 3100, 5)
    x = finish(x, SR)
    sr = CAST[who]['sr']
    if sr != SR: x = resample_poly(x, 320, 441)        # 22050 -> 16000
    a, b = voiced_span(x, sr, -40)
    return fade(x[a:b], sr), sr


# --- MP3 -----------------------------------------------------------------------------------------------------------------------------
def encode(x, sr, kbps):
    import lameenc
    e = lameenc.Encoder(); e.silence()
    e.set_bit_rate(kbps); e.set_in_sample_rate(sr); e.set_out_sample_rate(sr); e.set_channels(1); e.set_quality(2)
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    return bytes(e.encode(pcm)) + bytes(e.flush())

def decode(mp3):
    import av
    with av.open(io.BytesIO(mp3)) as c:
        s = c.streams.audio[0]
        parts = [f.to_ndarray().astype(np.float32).reshape(-1) for f in c.decode(s)]
        return np.concatenate(parts), s.codec_context.sample_rate


# --- did it say what we asked? ----------------------------------------------------------------------------------------------------------
UNITS = dict(zip('zero one two three four five six seven eight nine ten eleven twelve'.split(), range(13)))
TENS = dict(zip('twenty thirty forty fifty sixty seventy eighty ninety'.split(), range(20, 100, 10)))
SAME = {'shoot': 'chute', 'shoots': 'chute', 'chutes': 'chute', 'mock': 'mach', 'mark': 'mach', 'mac': 'mach', 'hack': 'hac', 'simm': 'sim', 'tyre': 'tire', 'gee': 'g', 'endeavour': 'endeavor',
        'its': "it's", 'im': "i'm", 'oh': '0', 'o': '0', 'hud': 'hud', 'hood': 'hud', 'ok': 'okay', 'navs': 'nav', 'knots': 'knots', 'nots': 'knots', 'stopped': 'stop', 'stops': 'stop', "she'll": 'shell', "we'll": 'will'}

def words(t):
    t = t.lower().replace('’', "'").replace('-', ' ').replace(',', '' if re.search(r'\d,\d', t) else ' ')
    t = re.sub(r'(\d)\.(\d)', r'\1 point \2 ', t); t = re.sub(r"[^a-z0-9' ]", ' ', t)
    t = re.sub(r"\b(gear|brake|speed brake|hud|nav|nose gear) is\b", r'\1', t); t = re.sub(r"\b(gear|brake|speed brake|hud|nav|there|chute)'s\b", r'\1', t)
    out, num, gap = [], None, False
    for w in t.split():
        w = SAME.get(w, w)
        v = UNITS.get(w, TENS.get(w))
        if w.isdigit(): v = int(w)
        if v == 0 and num is not None: num *= 10; gap = True; continue          # two oh five
        if v is not None: num = v if num is None else (num * 10 + v if gap else num + v if num % 10 == 0 and num % 100 >= 20 and 0 < v < 10 else num * 100 + v if num < 10 and v >= 10 else num * 10 + v if v < 10 else num * 100 + v); gap = False; continue
        if num is not None and w == 'hundred': num *= 100; continue
        if num is not None and w == 'thousand': num *= 1000; continue
        if num is not None: out.append(str(num)); num = None
        out.append(w)
    if num is not None: out.append(str(num))
    return ''.join(out).replace("'", '')                # compare letters, not word breaks: "pre flare", "lake bed", "sub sonic"

class Ear:
    def __init__(self, name):
        from faster_whisper import WhisperModel
        self.m = WhisperModel(name, device='cpu', compute_type='int8', cpu_threads=3)
    def hear(self, x, sr):
        x = np.interp(np.arange(0, len(x), sr / 16000), np.arange(len(x)), x).astype(np.float32)
        x = np.concatenate([np.zeros(5600, np.float32), x * 1.4, np.zeros(6400, np.float32)])
        seg, _ = self.m.transcribe(x, language='en', beam_size=3, without_timestamps=True, condition_on_previous_text=False, temperature=0.0)
        seg = list(seg)
        return ' '.join(s.text.strip() for s in seg), (float(np.mean([s.avg_logprob for s in seg])) if seg else -3.0)

def in_wind(x, sr, snr, rng=np.random.default_rng(3)):
    """The same clip over something like the slipstream, `snr` dB below the voice."""
    n = filt(rng.standard_normal(len(x) + sr), 'lowpass', 900, 1, sr)[sr // 2:sr // 2 + len(x)]
    return x + n * 10 ** ((loudness(x, sr) - snr - loudness(n, sr)) / 20)

def pitch(x, sr):
    n, out = int(sr * 0.04), []
    for i in range(0, len(x) - n, n // 2):
        f = x[i:i + n] - x[i:i + n].mean()
        if np.sqrt((f ** 2).mean()) < 0.03: continue
        r = np.correlate(f, f, 'full')[n - 1:]; k = int(sr / 260) + int(np.argmax(r[int(sr / 260):int(sr / 70)]))
        if r[k] > 0.55 * r[0]: out.append(sr / k)
    return float(np.median(out)) if out else 0.0


# --- the session ----------------------------------------------------------------------------------------------------------------------------
def line_hash(line): return hashlib.sha1(f"{PROCESSING}|{line['who']}|{line.get('say') or line['text']}".encode()).hexdigest()[:6]

def load_lines():
    js = "import('file://%s/src/audio/lines.js').then(m=>process.stdout.write(JSON.stringify(m.LINES)))" % ROOT
    return json.loads(subprocess.run(['node', '-e', js], check=True, capture_output=True, text=True).stdout)

def load_bank():
    if not os.path.exists(OUT): return {}
    return {m[1]: (int(m[2]), m[3], m[4]) for m in re.finditer(r'^"([^"]+)":\[(\d+),"(\w*)","([^"]+)"\]', open(OUT).read(), re.M)}

def write_bank(lines, bank):
    ids = [i for i in lines if i in bank]
    with open(OUT, 'w') as f:
        f.write('// GENERATED by tools/voice/generate.py from src/audio/lines.js. Do not edit.\n// id: [milliseconds, hash of the script line, MP3 as base64]. Voices and licences: docs/LICENSES-audio.md\n')
        f.write('export const VOICE = {\n' + ',\n'.join(f'"{i}":[{bank[i][0]},"{bank[i][1]}","{bank[i][2]}"]' for i in ids) + '\n};\n')
    return ids

def reencode(folder, i, ln, bank):
    p, w = os.path.join(folder, 'report.json'), os.path.join(folder, i + '.wav')
    if not (os.path.exists(p) and os.path.exists(w)) or json.load(open(p)).get(i, {}).get('say') != (ln.get('say') or ln['text']): return False
    with wave.open(w) as f: sr, x = f.getframerate(), np.frombuffer(f.readframes(f.getnframes()), '<i2') / 32767
    c = CAST[ln['who']]
    if sr != c['sr']: x = fade(resample_poly(x, 320, 441), c['sr'])
    bank[i] = (round(len(x) / c['sr'] * 1000), line_hash(ln), base64.b64encode(encode(x, c['sr'], c['kbps'])).decode()); return True

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--voices', required=True); ap.add_argument('--only', default=''); ap.add_argument('--takes', type=int, default=10)
    ap.add_argument('--reuse', default='', help='folder written by --wav: encode those takes again instead of recording')
    ap.add_argument('--noise', type=float, help='also listen over wind noise this many dB below the voice, e.g. 7')
    ap.add_argument('--asr', default='small.en'); ap.add_argument('--wav', default=''); ap.add_argument('--stale', action='store_true', help='only lines whose text or processing changed')
    a = ap.parse_args()
    import onnxruntime; onnxruntime.set_default_logger_severity(4); onnxruntime.set_seed(41)
    from piper_tts import PiperVoice, SynthesisConfig
    lines, bank = load_lines(), load_bank()
    todo = [i for i in lines if (not a.only or re.search(a.only, i)) and not (a.stale and i in bank and bank[i][1] == line_hash(lines[i]))]
    ear = Ear(a.asr) if a.asr else None
    voices, f0ref, report = {}, {}, {}
    if a.wav: os.makedirs(a.wav, exist_ok=True)
    for n, i in enumerate(todo):
        ln = lines[i]
        if a.reuse and reencode(a.reuse, i, ln, bank): continue
        c = CAST[ln['who']]; say = ln.get('say') or ln['text']; want = words(say); limit = ln.get('max', 3.0)
        if ln['who'] not in voices: voices[ln['who']] = PiperVoice.load(os.path.join(a.voices, c['model'] + '.onnx'))
        v, takes, clean = voices[ln['who']], [], 0
        pace = ln.get('pace', c['pace'])
        for k in range(a.takes):
            cfg = SynthesisConfig(length_scale=pace, noise_scale=[0.55, 0.667, 0.45, 0.6][k % 4], noise_w_scale=[0.6, 0.8, 0.4, 0.7][k % 4])
            raw = np.concatenate([ch.audio_float_array for ch in v.synthesize(say, cfg)]).astype(np.float64)
            if np.abs(raw).max() < 0.05: continue
            x, sr = treat(raw, ln['who']); dur = len(x) / sr
            if dur > limit: pace *= 0.95; 
            mp3 = encode(x, sr, c['kbps']); y, ysr = decode(mp3)
            heard, conf = ear.hear(y, ysr) if ear else ('', 0.0)
            match = difflib.SequenceMatcher(None, want, words(heard)).ratio() if ear else 1.0
            noisy, _ = ear.hear(in_wind(y, ysr, a.noise), ysr) if ear and a.noise is not None else (heard, 0); rough = difflib.SequenceMatcher(None, want, words(noisy)).ratio() if ear else 1.0
            f0 = pitch(x, sr); ref = f0ref.get(ln['who'])
            score = 3 * match + 2 * rough + (0.6 if match == 1 else 0) + 0.8 * conf - 2.5 * max(0, dur - limit) / limit - 0.15 * dur / limit - (0.8 * abs(np.log2(f0 / ref)) if ref and f0 else 0)
            takes.append(dict(score=score, x=x, sr=sr, dur=dur, mp3=mp3, heard=heard, noisy=noisy, rough=rough, conf=conf, match=match, f0=f0, clip=float(np.abs(y).max()), loud=loudness(x, sr)))
            clean += match == 1 and rough == 1 and dur <= limit and conf > -0.75
            if clean >= 3 or (not ear and dur <= limit): break
        best = max(takes, key=lambda t: t['score'])
        if best['f0'] and ln['who'] not in f0ref and len(takes): f0ref[ln['who']] = best['f0']
        elif best['f0']: f0ref[ln['who']] += 0.1 * (best['f0'] - f0ref[ln['who']])
        bank[i] = (round(best['dur'] * 1000), line_hash(ln), base64.b64encode(best['mp3']).decode())
        report[i] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in best.items() if k not in ('x', 'mp3')} | dict(who=ln['who'], say=say, takes=len(takes), limit=limit, bytes=len(best['mp3']))
        flag = '' if best['match'] == 1 and best['rough'] == 1 and best['dur'] <= limit else '   <<<'
        print(f"{n + 1}/{len(todo)} {i:20s} {best['dur']:.2f}/{limit:.2f}s f0 {best['f0']:3.0f} peak {best['clip']:.2f} takes {len(takes)} conf {best['conf']:.2f}  {say!r} -> {best['heard']!r}{'' if best['noisy'] == best['heard'] else ' in wind ' + repr(best['noisy'])}{flag}", flush=True)
        if a.wav:
            with wave.open(os.path.join(a.wav, i + '.wav'), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(best['sr']); w.writeframes((best['x'] * 32767).astype('<i2').tobytes())
    done = {i: bank[i] for i in todo}
    bank = {**load_bank(), **done}                     # another session may have finished meanwhile
    ids = write_bank(lines, bank)
    if a.wav:
        p = os.path.join(a.wav, 'report.json'); old = json.load(open(p)) if os.path.exists(p) else {}
        json.dump({**old, **report}, open(p, 'w'), indent=1)
    missing = [i for i in lines if i not in bank]
    print(f"{len(ids)} clips, {sum(bank[i][0] for i in ids) / 1000:.0f} s, {os.path.getsize(OUT) / 1024:.0f} KB on disk" + (f"; MISSING {missing}" if missing else ''))

if __name__ == '__main__': main()
