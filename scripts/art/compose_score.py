"""Compose warm, non-fatiguing dark-parlor chamber scores for 拨灯见鬼 (TURN THE WICK).

Generates two studio-mastered stereo MP3 tracks matching juice_timings.json contracts:
  1. apps/client/public/sound/halfmoon.mp3 (105.0s, featureAt 66s)
     Intimate felt piano, velvet solo cello, and damped gut-harp harmonics in D Dorian.
  2. apps/client/public/sound/intrigue.mp3 (54.0s, featureAt 28s)
     Four poised chamber vignettes aligned exactly to score.phrases:
       - invitation   [0.58, 13.10]
       - secrets      [13.85, 26.55]
       - counteroffer [28.03, 41.46]  (elegant plucked chamber waltz-noir)
       - verdict      [42.24, 54.00]  (solemn distant bronze chime & velvet strings)
"""
from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

ROOT = Path(__file__).resolve().parents[2]
SOUND_DIR = ROOT / "apps" / "client" / "public" / "sound"
SR = 44100


def find_ffmpeg() -> str:
    for cand in [
        shutil.which("ffmpeg"),
        "/opt/homebrew/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
    ]:
        if cand and Path(cand).exists():
            return str(cand)
    raise RuntimeError("No ffmpeg binary with libmp3lame found")


def midi_hz(note: float) -> float:
    return 440.0 * (2.0 ** ((note - 69.0) / 12.0))


def note_num(name: str) -> int:
    table = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
             "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}
    if len(name) == 3:
        pc, octv = table[name[:2]], int(name[2])
    else:
        pc, octv = table[name[0]], int(name[1])
    return (octv + 1) * 12 + pc


def pan_stereo(mono: np.ndarray, pan: float) -> np.ndarray:
    """Constant-power pan in [-1, 1]."""
    angle = (pan + 1.0) * math.pi * 0.25
    out = np.empty((len(mono), 2), dtype=np.float32)
    out[:, 0] = mono * math.cos(angle)
    out[:, 1] = mono * math.sin(angle)
    return out


def add_stereo(buf: np.ndarray, sig: np.ndarray, start_s: float, pan: float = 0.0, gain: float = 1.0) -> None:
    i0 = max(0, int(round(start_s * SR)))
    if i0 >= len(buf):
        return
    n = min(len(sig), len(buf) - i0)
    if n <= 0:
        return
    st = pan_stereo(sig[:n], pan)
    buf[i0 : i0 + n] += st * gain


def felt_piano_note(midi: float, dur: float, vel: float = 0.6, rng: np.random.Generator | None = None) -> np.ndarray:
    """Warm, intimate felt-hammer piano tone (Nils Frahm / dark parlor aesthetic)."""
    if rng is None:
        rng = np.random.default_rng(int(midi * 100))
    f0 = midi_hz(midi)
    tail = max(1.6, min(4.8, dur + 2.2 * (60.0 / max(36.0, midi))))
    n = int(tail * SR)
    t = np.arange(n, dtype=np.float64) / SR

    # Felt hammer softens upper harmonics dramatically; subtle unison detune adds organic wooden warmth
    B = 0.00018 * ((f0 / 261.63) ** 1.2)
    sig = np.zeros(n, dtype=np.float64)
    max_h = min(10, int(3400.0 / max(40.0, f0)))
    for h in range(1, max_h + 1):
        fh = f0 * h * math.sqrt(1.0 + B * h * h)
        if fh > 3600.0:
            break
        # Felt hammer harmonic rolloff: very warm fundamental & 2nd/3rd, gentle upper shimmer
        amp = (1.0 / (h ** (1.72 - 0.18 * vel))) * math.exp(-((fh / (1150.0 + 900.0 * vel)) ** 1.6))
        decay = (0.36 + 0.16 * (h ** 1.35)) * (f0 / 220.0) ** 0.28
        env = np.exp(-t * decay)
        # Soft hammer attack (12-18ms)
        atk = 1.0 - np.exp(-t / (0.011 + 0.003 * h))
        detune = 1.0 + (0.00055 if h % 2 == 0 else -0.00042)
        ph1 = rng.uniform(0, math.tau)
        ph2 = rng.uniform(0, math.tau)
        sig += amp * atk * env * (0.62 * np.sin(math.tau * fh * t + ph1) + 0.38 * np.sin(math.tau * fh * detune * t + ph2))

    # Subtle soft felt thump at onset (lowpassed soft mechanical contact, zero harsh click)
    thump_n = min(n, int(0.045 * SR))
    thump = rng.normal(0.0, 1.0, thump_n) * np.exp(-np.arange(thump_n) / (0.009 * SR))
    sos_t = butter(2, 340.0, btype="low", fs=SR, output="sos")
    thump = sosfilt(sos_t, thump)
    sig[:thump_n] += thump * (0.055 * vel)

    # Smooth damper release after note duration
    rel_start = int(dur * SR)
    if rel_start < n:
        rt = np.arange(n - rel_start, dtype=np.float64) / SR
        sig[rel_start:] *= np.exp(-rt * 2.1)

    # Fade end cleanly
    fade = min(int(0.08 * SR), n)
    sig[-fade:] *= np.linspace(1.0, 0.0, fade)
    return (sig * vel * 0.42).astype(np.float32)


def velvet_cello_note(midi: float, dur: float, vel: float = 0.5, rng: np.random.Generator | None = None) -> np.ndarray:
    """Warm, bowed dark-parlor cello with organic bow swell and subtle low-register vibrato."""
    if rng is None:
        rng = np.random.default_rng(int(midi * 77))
    f0 = midi_hz(midi)
    tail = dur + 0.9
    n = int(tail * SR)
    t = np.arange(n, dtype=np.float64) / SR

    # Slow human vibrato blooming softly after bow settles
    vib_depth = 0.0038 * np.clip((t - 0.35) / 0.85, 0.0, 1.0)
    vib_rate = 4.6 + rng.uniform(-0.25, 0.25)
    inst_f = f0 * (1.0 + vib_depth * np.sin(math.tau * vib_rate * t))
    phase = np.cumsum(math.tau * inst_f / SR)

    # Bowed string harmonics shaped through warm wooden cello body (strong 1-4, silky rolloff above 1.3kHz)
    sig = np.zeros(n, dtype=np.float64)
    weights = [1.0, 0.62, 0.36, 0.20, 0.10, 0.05, 0.025]
    for h, w in enumerate(weights, start=1):
        if f0 * h > 2200.0:
            break
        # Slight ensemble chorus richness (two gentle voices)
        ph_off = rng.uniform(0, math.tau)
        sig += w * np.sin(h * phase + ph_off)
        sig += (w * 0.22) * np.sin(h * phase * 1.0012 + ph_off + 1.1)

    # Soft cello body wood formant filter (gentle lowpass @ 1350Hz)
    sos = butter(3, min(1450.0, max(520.0, f0 * 5.2)), btype="low", fs=SR, output="sos")
    sig = sosfilt(sos, sig)

    # Expressive bow envelope (slow lush swell + natural release)
    atk_s = min(0.55, dur * 0.38)
    rel_s = 0.75
    env = np.ones(n, dtype=np.float64)
    atk_n = max(1, int(atk_s * SR))
    env[:atk_n] = 0.5 - 0.5 * np.cos(math.pi * np.linspace(0.0, 1.0, atk_n))
    # Gentle breathing arch during sustain
    env *= 0.88 + 0.12 * np.sin(math.pi * np.clip(t / max(0.2, dur), 0.0, 1.0))
    rel_i = min(n - 1, int(dur * SR))
    rt = np.arange(n - rel_i, dtype=np.float64) / SR
    env[rel_i:] *= np.exp(-rt / (rel_s * 0.42))
    fade = min(int(0.08 * SR), n)
    env[-fade:] *= np.linspace(1.0, 0.0, fade)

    return (sig * env * vel * 0.24).astype(np.float32)


def gut_pluck_note(midi: float, dur: float, vel: float = 0.45, warm: float = 0.5, rng: np.random.Generator | None = None) -> np.ndarray:
    """Damped Karplus-Strong wooden gut-harp / cello-pizzicato pluck (velvety, never harsh)."""
    if rng is None:
        rng = np.random.default_rng(int(midi * 53))
    f0 = midi_hz(midi)
    n = int((dur + 1.4) * SR)
    delay = max(16, int(round(SR / f0)))

    # Soft lowpassed noise burst for gentle finger pluck (zero metallic twang)
    exc = rng.normal(0.0, 1.0, delay)
    exc -= np.mean(exc)
    cutoff = 650.0 + (1.0 - warm) * 900.0
    sos_e = butter(2, min(cutoff, SR * 0.4), btype="low", fs=SR, output="sos")
    exc = sosfilt(sos_e, exc)

    # Karplus-Strong waveguide with warm damping factor
    y = np.zeros(n, dtype=np.float64)
    y[:delay] = exc
    damp = 0.9945 - 0.004 * warm
    b0 = 0.44 + 0.12 * warm
    b1 = 1.0 - b0
    # Fast vectorized block propagation (each block of `delay` samples depends only on previous block)
    pos = delay
    while pos < n:
        end = min(n, pos + delay)
        prev = y[pos - delay : end - delay]
        prev_shift = np.empty_like(prev)
        prev_shift[0] = y[pos - delay - 1] if pos - delay - 1 >= 0 else prev[0]
        prev_shift[1:] = prev[:-1]
        y[pos:end] = damp * (b0 * prev + b1 * prev_shift)
        pos = end

    # Add pure warm fundamental body resonance for acoustic cello-pizz / harp fullness
    t = np.arange(n, dtype=np.float64) / SR
    body = 0.35 * np.sin(math.tau * f0 * t) * np.exp(-t * (1.8 + 1.2 * warm))
    sig = y * 0.72 + body
    # Smooth micro-attack (5ms) so there is zero click
    atk = min(n, int(0.005 * SR))
    sig[:atk] *= np.linspace(0.0, 1.0, atk)
    env = np.exp(-t * (1.15 + 0.9 * warm))
    fade = min(int(0.08 * SR), n)
    sig *= env
    sig[-fade:] *= np.linspace(1.0, 0.0, fade)

    sos_out = butter(2, 1950.0 - 650.0 * warm, btype="low", fs=SR, output="sos")
    sig = sosfilt(sos_out, sig)
    return (sig * vel * 0.58).astype(np.float32)


def bronze_bell_note(midi: float, dur: float, vel: float = 0.32) -> np.ndarray:
    """Distant warm temple/parlor bronze bell resonance (pure mellow overtones, zero shrillness)."""
    f0 = midi_hz(midi)
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    sig = np.zeros(n, dtype=np.float64)
    # Soft dark antique bronze ratios (sub-octave hum + prime + soft tierce + warm fifth)
    partials = [(0.5, 0.55, 0.45), (1.0, 1.0, 0.62), (1.19, 0.24, 1.1), (1.5, 0.35, 0.95), (2.0, 0.16, 1.5)]
    for ratio, amp, decay in partials:
        if f0 * ratio > 1800.0:
            continue
        atk = 1.0 - np.exp(-t / 0.025)
        sig += amp * atk * np.exp(-t * decay) * np.sin(math.tau * f0 * ratio * t)
    fade = min(int(0.25 * SR), n)
    sig[-fade:] *= np.linspace(1.0, 0.0, fade)
    return (sig * vel * 0.22).astype(np.float32)


def dark_hall_reverb(stereo: np.ndarray, decay_s: float = 2.4, wet: float = 0.34, seed: int = 42) -> np.ndarray:
    """Lush, velvety dark wood-chamber stereo convolution reverb."""
    rng = np.random.default_rng(seed)
    ir_len = int(decay_s * SR)
    t = np.arange(ir_len, dtype=np.float64) / SR
    ir = np.zeros((ir_len, 2), dtype=np.float64)

    # Pre-delay (18ms) + warm dark early wood reflections
    for ch in range(2):
        noise = rng.normal(0.0, 1.0, ir_len)
        # Steep high-frequency damping over time (warm wooden parlor tail!)
        sos_dark = butter(2, 1650.0, btype="low", fs=SR, output="sos")
        tail = sosfilt(sos_dark, noise) * np.exp(-t / (decay_s * 0.30))
        # Smooth pre-delay fade-in
        pd = int((0.018 + ch * 0.0023) * SR)
        tail[:pd] = 0.0
        ramp = int(0.035 * SR)
        tail[pd : pd + ramp] *= np.linspace(0.0, 1.0, ramp)
        # Early reflections from paneled walls
        for ms, g in [(14.0, 0.26), (23.5, 0.20), (34.2, 0.16), (47.8, 0.12), (63.1, 0.09)]:
            idx = int((ms + ch * 1.9) * SR / 1000.0)
            if idx < ir_len:
                tail[idx] += g * (1 if ch == 0 else -1) * 0.35
        # Normalize IR energy
        norm = math.sqrt(float(np.sum(tail * tail)) + 1e-12)
        ir[:, ch] = tail / norm

    out = np.empty_like(stereo, dtype=np.float64)
    for ch in range(2):
        conv = fftconvolve(stereo[:, ch].astype(np.float64), ir[:, ch], mode="full")[: len(stereo)]
        out[:, ch] = stereo[:, ch] * (1.0 - wet * 0.35) + conv * wet
    return out.astype(np.float32)


def master_polish(stereo: np.ndarray, target_rms_db: float = -17.5, fade_in_s: float = 0.35, fade_out_s: float = 1.6) -> np.ndarray:
    """Velvet mastering: gentle sub-rumble cut, warm high-shelf rolloff, soft analog saturation, polite RMS."""
    x = stereo.astype(np.float64)
    # Remove DC / sub-34Hz rumble
    sos_hp = butter(2, 34.0, btype="high", fs=SR, output="sos")
    # Warm velvet rolloff above 5.2kHz — zero sibilance or ear fatigue!
    sos_lp = butter(2, 5200.0, btype="low", fs=SR, output="sos")
    for ch in range(2):
        x[:, ch] = sosfiltfilt(sos_hp, x[:, ch])
        x[:, ch] = sosfiltfilt(sos_lp, x[:, ch])

    # Polite RMS loudness normalization (comfortable background level for friend voice chat)
    rms = math.sqrt(float(np.mean(x * x)) + 1e-12)
    target_rms = 10.0 ** (target_rms_db / 20.0)
    x *= target_rms / rms

    # Gentle soft-clip analog ceiling at -1.5 dBFS
    x = np.tanh(x * 0.92) / 0.92 * 0.84

    # Clean edge fades
    fi = min(len(x), int(fade_in_s * SR))
    fo = min(len(x), int(fade_out_s * SR))
    if fi > 0:
        w = 0.5 - 0.5 * np.cos(math.pi * np.linspace(0.0, 1.0, fi))
        x[:fi] *= w[:, None]
    if fo > 0:
        w = 0.5 + 0.5 * np.cos(math.pi * np.linspace(0.0, 1.0, fo))
        x[-fo:] *= w[:, None]
    return np.clip(x, -0.95, 0.95).astype(np.float32)


def compose_halfmoon() -> np.ndarray:
    """105.0s candlelit dark-parlor overture in D Dorian (featureAt: 66.0s ensemble bloom)."""
    dur = 105.0
    buf = np.zeros((int(dur * SR), 2), dtype=np.float32)
    rng = np.random.default_rng(2026)

    # 3/4 nocturnal waltz-ballad tempo: 1 beat = 0.88s (68.2 BPM), 1 bar = 2.64s -> ~39 bars in 105s
    beat = 0.88
    bar = beat * 3.0

    # Hypnotic dark-parlor harmonic cycle (8 bars each): Dm9 -> Bbmaj7 -> Gm9 -> A7sus4 -> Fmaj7 -> C6 -> Gm9 -> Asus4/A
    chords = [
        ("D2", ["A2", "F3", "A3", "E4"]),
        ("D2", ["A2", "E3", "F3", "C4"]),
        ("Bb1", ["F2", "D3", "A3", "C4"]),
        ("G2", ["D3", "Bb3", "F3", "A3"]),
        ("F2", ["C3", "A3", "E4", "G3"]),
        ("C2", ["G2", "E3", "A3", "D4"]),
        ("G2", ["D3", "A3", "Bb3", "F4"]),
        ("A1", ["E2", "A2", "D3", "E3"]),
    ]

    # Section A (bars 0..9, 0..26.4s): Intimate solo felt piano in candlelight
    # Section B (bars 10..24, 26.4..66.0s): Velvet solo cello enters + soft gut-harp shimmer
    # Section C (bars 25..34, 66.0..92.4s): FEATURE ENSEMBLE BLOOM (featureAt = 66s!)
    # Section D (bars 35..38, 92.4..103.5s): Quiet candlelit resolution
    melody_a = [
        (0, 0.5, "A4", 2.0), (1, 0.0, "G4", 1.2), (1, 1.5, "F4", 1.6),
        (2, 0.0, "E4", 2.2), (3, 1.0, "D4", 2.4),
        (4, 0.0, "C4", 1.4), (4, 1.5, "E4", 1.4), (5, 0.0, "G4", 2.2),
        (6, 0.0, "F4", 1.5), (6, 1.5, "E4", 1.4), (7, 0.0, "D4", 2.8),
    ]
    cello_b = [
        (10, 0.0, "D3", 4.4), (12, 0.0, "F3", 2.4), (13, 0.0, "G3", 2.4),
        (14, 0.0, "A3", 4.2), (16, 0.0, "F3", 2.5), (17, 0.0, "E3", 2.5),
        (18, 0.0, "D3", 4.6), (20, 0.0, "C3", 2.4), (21, 0.0, "D3", 2.4),
        (22, 0.0, "E3", 4.2), (24, 0.0, "D3", 3.6),
    ]
    # Lush ensemble cello + high singing piano motif starting right at bar 25 (66.0s!)
    cello_c = [
        (25, 0.0, "A3", 3.6), (26, 1.5, "G3", 1.6), (27, 0.0, "F3", 2.5), (28, 0.0, "D3", 2.6),
        (29, 0.0, "C4", 3.4), (30, 1.5, "A3", 1.6), (31, 0.0, "G3", 2.5), (32, 0.0, "E3", 2.6),
        (33, 0.0, "F3", 2.6), (34, 0.0, "E3", 2.6), (35, 0.0, "D3", 5.2),
    ]
    piano_c = [
        (25, 0.0, "D5", 1.8), (25, 2.0, "C5", 1.1), (26, 0.0, "A4", 2.4),
        (27, 0.0, "Bb4", 1.6), (27, 1.5, "A4", 1.2), (28, 0.0, "G4", 2.4),
        (29, 0.0, "A4", 1.8), (29, 2.0, "G4", 1.1), (30, 0.0, "E4", 2.4),
        (31, 0.0, "F4", 1.6), (31, 1.5, "G4", 1.2), (32, 0.0, "A4", 2.5),
        (33, 0.0, "G4", 1.6), (33, 1.5, "F4", 1.2), (34, 0.0, "E4", 2.5),
        (35, 0.0, "D4", 3.8),
    ]

    for b in range(38):
        t0 = b * bar + 0.4
        if t0 > 100.0:
            break
        bass, voices = chords[b % len(chords)]
        # Gentle organic rubato & dynamic breath
        in_c = 25 <= b <= 34
        in_d = b >= 35
        dyn = 0.50 if b < 10 else (0.58 if b < 25 else (0.72 if in_c else 0.42))

        # Felt piano bass note on beat 1
        add_stereo(buf, felt_piano_note(note_num(bass), bar * 1.15, dyn * 0.85, rng), t0, pan=-0.18)
        # Warm broken waltz voicing on beats 1.5, 2, 3
        pattern = [0.5, 1.0, 2.0] if not in_d else [1.0, 2.0]
        for idx, offset in enumerate(pattern):
            v_note = voices[(idx + b) % len(voices)]
            jitter_t = float(rng.uniform(-0.014, 0.014))
            add_stereo(
                buf,
                felt_piano_note(note_num(v_note), beat * 1.85, dyn * (0.52 + 0.08 * idx), rng),
                t0 + offset * beat + jitter_t,
                pan=-0.08 + 0.14 * idx,
            )

        # Deep cello pedal drone in Sections B & C (velvet foundation)
        if 10 <= b <= 35 and b % 2 == 0:
            add_stereo(buf, velvet_cello_note(note_num(bass), bar * 1.95, 0.48 if in_c else 0.34, rng), t0 + 0.06, pan=-0.28)

        # Delicate gut-harp arpeggio sparkles in Sections B & C
        if 12 <= b <= 34:
            harp_notes = [voices[0], voices[2], voices[3]]
            for k, hn in enumerate(harp_notes):
                if b < 25 and k == 2:
                    continue
                add_stereo(
                    buf,
                    gut_pluck_note(note_num(hn) + (12 if in_c and k == 2 else 0), 1.4, 0.34 if in_c else 0.24, warm=0.65, rng=rng),
                    t0 + (k * 0.75 + 0.25) * beat,
                    pan=0.32 if k % 2 == 0 else -0.32,
                )

    # Layer lyrical themes
    for b, off, nname, d_beats in melody_a:
        add_stereo(buf, felt_piano_note(note_num(nname), d_beats * beat, 0.56, rng), (b * 3 + off) * beat + 0.4, pan=0.14)
    for b, off, nname, d_beats in cello_b:
        add_stereo(buf, velvet_cello_note(note_num(nname), d_beats * beat, 0.52, rng), (b * 3 + off) * beat + 0.4, pan=-0.16)
    for b, off, nname, d_beats in cello_c:
        add_stereo(buf, velvet_cello_note(note_num(nname), d_beats * beat, 0.64, rng), (b * 3 + off) * beat + 0.4, pan=-0.20)
    for b, off, nname, d_beats in piano_c:
        add_stereo(buf, felt_piano_note(note_num(nname), d_beats * beat, 0.58, rng), (b * 3 + off) * beat + 0.4, pan=0.22)

    # Distant warm parlor chime marking the 1:06 ensemble bloom & final cadence
    add_stereo(buf, bronze_bell_note(note_num("D4"), 4.2, 0.22), 66.0, pan=0.08)
    add_stereo(buf, felt_piano_note(note_num("D2"), 5.5, 0.46, rng), 98.2, pan=-0.1)
    add_stereo(buf, felt_piano_note(note_num("A3"), 5.2, 0.38, rng), 98.45, pan=0.1)
    add_stereo(buf, felt_piano_note(note_num("E4"), 5.0, 0.34, rng), 98.7, pan=0.18)

    buf = dark_hall_reverb(buf, decay_s=2.6, wet=0.36, seed=105)
    return master_polish(buf, target_rms_db=-18.0, fade_in_s=0.45, fade_out_s=2.2)


def compose_intrigue() -> np.ndarray:
    """54.0s dark-chamber suite with 4 cleanly framed vignettes aligned to score.phrases."""
    dur = 54.0
    buf = np.zeros((int(dur * SR), 2), dtype=np.float32)
    rng = np.random.default_rng(7713)

    # Helper to fade a phrase window cleanly so adjacent cues never bleed across slice boundaries
    def render_phrase(start_s: float, end_s: float, build_fn) -> None:
        span = end_s - start_s
        local = np.zeros((int(round((span + 0.4) * SR)), 2), dtype=np.float32)
        build_fn(local, span)
        local = dark_hall_reverb(local, decay_s=1.85, wet=0.32, seed=int(start_s * 100) + 7)
        # Clean edge window inside [start_s, end_s]
        n_win = int(round(span * SR))
        clip = local[:n_win].copy()
        fi = min(n_win // 4, int(0.18 * SR))
        fo = min(n_win // 3, int(0.65 * SR))
        clip[:fi] *= (0.5 - 0.5 * np.cos(math.pi * np.linspace(0.0, 1.0, fi)))[:, None]
        clip[-fo:] *= (0.5 + 0.5 * np.cos(math.pi * np.linspace(0.0, 1.0, fo)))[:, None]
        i0 = int(round(start_s * SR))
        buf[i0 : i0 + n_win] += clip

    # ── Phrase 1: invitation [0.58, 13.10] — Poised candlelit opening ("请君入局")
    def build_invitation(local: np.ndarray, span: float) -> None:
        step = 0.72
        # Soft muffled low-cello pulse + poised felt-piano Dorian invitation
        chords = [("D2", "A2", "F3", "E4"), ("Bb1", "F2", "D3", "C4"), ("G2", "D3", "Bb3", "A3"), ("A1", "E2", "A2", "E3")]
        for k, (b, m1, m2, hi) in enumerate(chords):
            t = k * 4 * step + 0.12
            add_stereo(local, gut_pluck_note(note_num(b), 1.2, 0.52, warm=0.82, rng=rng), t, pan=-0.24)
            add_stereo(local, felt_piano_note(note_num(m1), 2.4, 0.48, rng), t + 0.04, pan=-0.10)
            add_stereo(local, felt_piano_note(note_num(m2), 2.2, 0.44, rng), t + step, pan=0.08)
            add_stereo(local, felt_piano_note(note_num(hi), 2.2, 0.50, rng), t + 2 * step, pan=0.22)
            add_stereo(local, gut_pluck_note(note_num(m1), 1.0, 0.34, warm=0.72, rng=rng), t + 3 * step, pan=0.28)
        add_stereo(local, velvet_cello_note(note_num("D3"), 4.2, 0.45, rng), 0.3, pan=-0.18)
        add_stereo(local, velvet_cello_note(note_num("F3"), 3.2, 0.46, rng), 5.6, pan=-0.18)
        add_stereo(local, velvet_cello_note(note_num("E3"), 3.2, 0.42, rng), 8.9, pan=-0.18)

    # ── Phrase 2: secrets [13.85, 26.55] — Quiet midnight tension ("暗流涌动")
    def build_secrets(local: np.ndarray, span: float) -> None:
        add_stereo(local, velvet_cello_note(note_num("D2"), 5.8, 0.48, rng), 0.15, pan=-0.22)
        add_stereo(local, velvet_cello_note(note_num("Eb2"), 3.8, 0.46, rng), 5.6, pan=-0.22)
        add_stereo(local, velvet_cello_note(note_num("A1"), 3.4, 0.44, rng), 9.0, pan=-0.22)
        drops = [
            (0.25, "A4", 0.42), (1.35, "F4", 0.38), (2.75, "E4", 0.40), (4.10, "D4", 0.44),
            (5.75, "G4", 0.44), (7.10, "F4", 0.38), (8.40, "Eb4", 0.42), (9.65, "D4", 0.45),
        ]
        for t, nname, v in drops:
            add_stereo(local, felt_piano_note(note_num(nname), 2.1, v, rng), t, pan=0.16)
            add_stereo(local, gut_pluck_note(note_num(nname) - 12, 1.2, v * 0.65, warm=0.75, rng=rng), t + 0.45, pan=-0.30)

    # ── Phrase 3: counteroffer [28.03, 41.46] — FEATURE "拨弦 0:28" (Velvet plucked chamber waltz-noir)
    def build_counteroffer(local: np.ndarray, span: float) -> None:
        # Elegant, sly, silky 3/4 chamber plucked dialogue (cello pizz + warm gut harp + felt piano chords)
        step = 0.54
        prog = [
            ("D2", ["A3", "F3", "D3", "E4", "F4", "A3"]),
            ("G2", ["Bb3", "G3", "D3", "F4", "E4", "D4"]),
            ("C2", ["G3", "E3", "C3", "D4", "E4", "G3"]),
            ("A1", ["E3", "A3", "C#4", "E4", "D4", "A3"]),
        ]
        for k, (bass, figs) in enumerate(prog):
            t0 = k * 6 * step + 0.08
            # Warm wooden bass pizzicato on beats 1 and 4
            add_stereo(local, gut_pluck_note(note_num(bass), 1.3, 0.62, warm=0.84, rng=rng), t0, pan=-0.26)
            add_stereo(local, gut_pluck_note(note_num(bass) + 7, 1.0, 0.48, warm=0.80, rng=rng), t0 + 3 * step, pan=-0.20)
            # Soft felt piano chord cushion on beat 1
            add_stereo(local, felt_piano_note(note_num(figs[0]), 2.0, 0.36, rng), t0 + 0.02, pan=0.05)
            # Graceful undulating gut-harp melody
            for i, fn in enumerate(figs):
                vel = 0.52 if i in (0, 3) else 0.38
                pan = 0.28 if i % 2 == 0 else -0.14
                add_stereo(local, gut_pluck_note(note_num(fn), 1.15, vel, warm=0.62, rng=rng), t0 + i * step, pan=pan)
        # Concluding open D pluck
        add_stereo(local, gut_pluck_note(note_num("D2"), 1.6, 0.50, warm=0.82, rng=rng), 12.1, pan=-0.22)
        add_stereo(local, gut_pluck_note(note_num("A3"), 1.6, 0.40, warm=0.68, rng=rng), 12.18, pan=0.18)

    # ── Phrase 4: verdict [42.24, 54.00] — Solemn bronze chime & velvet strings ("落槌见鬼")
    def build_verdict(local: np.ndarray, span: float) -> None:
        add_stereo(local, bronze_bell_note(note_num("D4"), 5.5, 0.30), 0.12, pan=0.0)
        add_stereo(local, velvet_cello_note(note_num("D2"), 9.8, 0.56, rng), 0.25, pan=-0.24)
        add_stereo(local, velvet_cello_note(note_num("A2"), 9.2, 0.44, rng), 0.55, pan=0.20)
        cadence = [
            (0.6, "F4", 2.8, 0.52), (3.0, "E4", 2.4, 0.48), (5.2, "D4", 4.5, 0.54),
            (5.45, "A3", 4.2, 0.42), (5.7, "D3", 4.2, 0.44),
        ]
        for t, nname, d, v in cadence:
            add_stereo(local, felt_piano_note(note_num(nname), d, v, rng), t, pan=0.12)
        add_stereo(local, bronze_bell_note(note_num("A3"), 4.6, 0.22), 5.3, pan=-0.08)

    render_phrase(0.58, 13.10, build_invitation)
    render_phrase(13.85, 26.55, build_secrets)
    render_phrase(28.03, 41.46, build_counteroffer)
    render_phrase(42.24, 54.00, build_verdict)

    return master_polish(buf, target_rms_db=-18.0, fade_in_s=0.1, fade_out_s=0.9)


def write_mp3(stereo: np.ndarray, out_mp3: Path, ffmpeg_bin: str) -> None:
    pcm = np.clip(np.round(stereo * 32767.0), -32768, 32767).astype("<i2")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp:
        with wave.open(tmp.name, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            [
                ffmpeg_bin, "-y", "-hide_banner", "-loglevel", "error",
                "-i", tmp.name,
                "-c:a", "libmp3lame", "-b:a", "160k", "-ar", str(SR), "-ac", "2",
                str(out_mp3),
            ],
            check=True,
        )
    print(f"Composed & encoded -> {out_mp3} ({out_mp3.stat().st_size:,} bytes)")


if __name__ == "__main__":
    ffmpeg_bin = find_ffmpeg()
    SOUND_DIR.mkdir(parents=True, exist_ok=True)
    write_mp3(compose_halfmoon(), SOUND_DIR / "halfmoon.mp3", ffmpeg_bin)
    write_mp3(compose_intrigue(), SOUND_DIR / "intrigue.mp3", ffmpeg_bin)
