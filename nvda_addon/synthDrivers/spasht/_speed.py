"""Speed planning, Hindi stop/aspirate/geminate duration floors, Sonic >2x/pitch DSP, and PCM16 export.

Clean-room self-contained module for the NVDA 2026.1+ Spasht add-on.
Reuses NVDA's built-in 64-bit `synthDrivers/sonic.dll` (Apache 2.0 `waywardgeek/sonic`)
when running inside NVDA, with a pure-NumPy WSOLA fallback for standalone testing.
"""

from __future__ import annotations

import ctypes
import math
import os
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from ._vendor import ensure_vendor_libs, package_dir

ensure_vendor_libs()

import numpy as np  # noqa: E402

SAMPLE_RATE: int = 24000
HOP_LENGTH: int = 240

# Canonical 69-token phoneme inventory (exact match with frontend/src/phonemes.ts)
PHONEME_LIST: tuple[str, ...] = (
    "<pad>", "<bos>", "<eos>", "<unk>", "SIL", ",", ".", "?", "!",
    "ə", "aː", "ɪ", "iː", "ʊ", "uː", "eː", "ɛː", "æ", "oː", "ɔː",
    "ə̃", "ãː", "ɪ̃", "ĩː", "ʊ̃", "ũː", "ẽː", "ɛ̃ː", "õː", "ɔ̃ː",
    "k", "kʰ", "ɡ", "ɡʱ", "ŋ",
    "tʃ", "tʃʰ", "dʒ", "dʒʱ", "ɲ",
    "ʈ", "ʈʰ", "ɖ", "ɖʱ", "ɳ",
    "t̪", "t̪ʰ", "d̪", "d̪ʱ", "n",
    "p", "pʰ", "b", "bʱ", "m",
    "j", "ɾ", "l", "ʋ", "ɽ", "ɽʱ",
    "ʃ", "s", "ɦ", "q", "x", "ɣ", "z", "f",
)
PHONEME_TO_ID: dict[str, int] = {p: i for i, p in enumerate(PHONEME_LIST)}

SIL_ID: int = 4
PAUSE_ID_SET: frozenset[int] = frozenset({4, 5, 6, 7, 8})

ASPIRATE_STOP_IDS: frozenset[int] = frozenset(
    PHONEME_TO_ID[p]
    for p in ("kʰ", "ɡʱ", "tʃʰ", "dʒʱ", "ʈʰ", "ɖʱ", "t̪ʰ", "d̪ʱ", "pʰ", "bʱ", "ɽʱ")
)
UNASPIRATED_STOP_IDS: frozenset[int] = frozenset(
    PHONEME_TO_ID[p]
    for p in ("k", "ɡ", "tʃ", "dʒ", "ʈ", "ɖ", "t̪", "d̪", "p", "b", "q")
)
FLAP_IDS: frozenset[int] = frozenset(PHONEME_TO_ID[p] for p in ("ɽ", "ɾ"))
FRICATIVE_IDS: frozenset[int] = frozenset(PHONEME_TO_ID[p] for p in ("s", "ʃ", "f", "z", "x", "ɣ", "ɦ"))
LONG_VOWEL_IDS: frozenset[int] = frozenset(
    PHONEME_TO_ID[p]
    for p in ("aː", "iː", "uː", "eː", "ɛː", "æ", "oː", "ɔː", "ãː", "ĩː", "ũː", "ẽː", "ɛ̃ː", "õː", "ɔ̃ː")
)


@dataclass(frozen=True)
class SpeedPlan:
    requested_rate: float
    neural_speed: float
    sonic_speed: float
    pitch_scale: float
    pause_speed: float


def nvda_rate_to_multiplier(rate_pct: int | float, rate_boost: bool = False) -> float:
    """Map NVDA 0..100 rate slider (+ optional rateBoost) to effective speech rate multiplier.

    - `rate_boost=False`: 0 -> 0.5x, 50 -> 1.0x, 100 -> 2.0x (pure neural duration scaling).
    - `rate_boost=True`:  0 -> 1.0x, 50 -> 2.5x, 100 -> 6.0x (neural up to 2.0x + Sonic above 2.0x).
    """
    r = max(0.0, min(100.0, float(rate_pct)))
    if not rate_boost:
        if r <= 50.0:
            return 0.5 + (r / 50.0) * 0.5
        return 1.0 + ((r - 50.0) / 50.0) * 1.0
    if r <= 50.0:
        return 1.0 + (r / 50.0) * 1.5
    return 2.5 + ((r - 50.0) / 50.0) * 3.5


def nvda_percent_to_pitch_factor(pitch_pct: int | float) -> float:
    """Map NVDA 0..100 pitch setting (default 50, cap pitch +30 -> 80) to Sonic pitch multiplier."""
    p = max(0.0, min(100.0, float(pitch_pct)))
    if p <= 50.0:
        return 0.75 + (p / 50.0) * 0.25
    return 1.0 + ((p - 50.0) / 50.0) * 0.5


def prepare_inference_phoneme_ids(phoneme_ids: Iterable[int]) -> list[int]:
    """Ensure SIL framing at sequence boundaries matching training and ONNX inference."""
    ids = [int(x) for x in phoneme_ids]
    if not ids:
        return [SIL_ID]
    if ids[0] != SIL_ID:
        ids.insert(0, SIL_ID)
    if ids[-1] not in PAUSE_ID_SET:
        ids.append(SIL_ID)
    return ids


def compute_speed_plan(rate: float) -> SpeedPlan:
    """Split requested playback rate into neural duration scaling (<=2.0x), Sonic (>2.0x), and pitch flattening."""
    r = max(0.5, min(6.0, float(rate)))
    neural_speed = min(r, 2.0)
    sonic_speed = r / neural_speed

    if r <= 1.6:
        pitch_scale = 1.0
    elif r <= 2.0:
        alpha = (r - 1.6) / 0.4
        pitch_scale = 1.0 - 0.35 * alpha
    else:
        pitch_scale = 0.60

    pause_speed = (neural_speed ** 1.35) if neural_speed > 1.4 else neural_speed
    return SpeedPlan(
        requested_rate=r,
        neural_speed=neural_speed,
        sonic_speed=sonic_speed,
        pitch_scale=round(pitch_scale, 4),
        pause_speed=pause_speed,
    )


def compute_token_duration_controls(
    phoneme_ids: Iterable[int],
    rate: float,
) -> tuple[np.ndarray, np.ndarray, SpeedPlan]:
    """Compute per-token `(dur_scales [L], min_durs [L], plan)` protecting stops, aspirates, and geminates."""
    plan = compute_speed_plan(rate)
    ids = [int(x) for x in phoneme_ids]
    n = len(ids)

    dur_scales = np.empty((n,), dtype=np.float32)
    min_durs = np.ones((n,), dtype=np.int64)

    fast_mode = plan.neural_speed >= 1.5
    speech_scale = 1.0 / plan.neural_speed
    pause_scale = 1.0 / plan.pause_speed

    for i, pid in enumerate(ids):
        if pid == 0:
            dur_scales[i] = 0.0
            min_durs[i] = 0
            continue

        if pid in PAUSE_ID_SET:
            dur_scales[i] = pause_scale
            if pid == SIL_ID:
                min_durs[i] = 1 if fast_mode else 2
            else:
                min_durs[i] = 3 if fast_mode else 5
            continue

        dur_scales[i] = speech_scale
        is_gem_half = (i > 0 and ids[i - 1] == pid) or (i + 1 < n and ids[i + 1] == pid)

        if pid in ASPIRATE_STOP_IDS:
            min_durs[i] = 3
        elif pid in UNASPIRATED_STOP_IDS:
            min_durs[i] = 3 if (is_gem_half and not fast_mode) else 2
        elif pid in FLAP_IDS:
            min_durs[i] = 2
        elif pid in FRICATIVE_IDS:
            min_durs[i] = 3
        elif pid in LONG_VOWEL_IDS:
            min_durs[i] = 3 if plan.neural_speed <= 1.8 else 2
        else:
            min_durs[i] = 2 if (is_gem_half or fast_mode) else 1

    return dur_scales, min_durs, plan


_SONIC_LOCK = threading.Lock()
_SONIC_LIB: ctypes.CDLL | None = None
_SONIC_CHECKED = False


def _find_sonic_dll() -> Path | None:
    for env_key in ("SPASHT_SONIC_DLL", "LIBSONIC_PATH"):
        val = os.environ.get(env_key, "").strip()
        if val and Path(val).is_file():
            return Path(val)

    # Prefer NVDA 2026.1+'s built-in 64-bit sonic.dll (Apache 2.0) when running inside NVDA.
    try:
        import globalVars  # type: ignore[import-not-found]

        app_dir = getattr(globalVars, "appDir", None)
        if app_dir:
            nvda_sonic = Path(app_dir) / "synthDrivers" / "sonic.dll"
            if nvda_sonic.is_file():
                return nvda_sonic
    except Exception:
        pass

    local_dll = package_dir() / "bin" / "sonic.dll"
    if local_dll.is_file():
        return local_dll
    return None


def _load_sonic_lib() -> ctypes.CDLL | None:
    global _SONIC_LIB, _SONIC_CHECKED
    with _SONIC_LOCK:
        if _SONIC_CHECKED:
            return _SONIC_LIB
        _SONIC_CHECKED = True
        dll_path = _find_sonic_dll()
        if dll_path is None:
            return None
        try:
            lib = ctypes.CDLL(str(dll_path))
            lib.sonicCreateStream.argtypes = [ctypes.c_int, ctypes.c_int]
            lib.sonicCreateStream.restype = ctypes.c_void_p
            lib.sonicDestroyStream.argtypes = [ctypes.c_void_p]
            lib.sonicDestroyStream.restype = None
            lib.sonicSetSpeed.argtypes = [ctypes.c_void_p, ctypes.c_float]
            lib.sonicSetSpeed.restype = None
            lib.sonicSetPitch.argtypes = [ctypes.c_void_p, ctypes.c_float]
            lib.sonicSetPitch.restype = None
            lib.sonicWriteFloatToStream.argtypes = [
                ctypes.c_void_p,
                ctypes.POINTER(ctypes.c_float),
                ctypes.c_int,
            ]
            lib.sonicWriteFloatToStream.restype = ctypes.c_int
            lib.sonicFlushStream.argtypes = [ctypes.c_void_p]
            lib.sonicFlushStream.restype = ctypes.c_int
            lib.sonicSamplesAvailable.argtypes = [ctypes.c_void_p]
            lib.sonicSamplesAvailable.restype = ctypes.c_int
            lib.sonicReadFloatFromStream.argtypes = [
                ctypes.c_void_p,
                ctypes.POINTER(ctypes.c_float),
                ctypes.c_int,
            ]
            lib.sonicReadFloatFromStream.restype = ctypes.c_int
            _SONIC_LIB = lib
        except OSError:
            _SONIC_LIB = None
        return _SONIC_LIB


def _run_sonic_dll(
    wav: np.ndarray,
    sonic_speed: float,
    pitch_factor: float,
    sample_rate: int,
    lib: ctypes.CDLL,
) -> np.ndarray:
    x = np.ascontiguousarray(wav, dtype=np.float32)
    if x.size == 0:
        return x
    stream = lib.sonicCreateStream(int(sample_rate), 1)
    if not stream:
        raise RuntimeError("sonicCreateStream returned NULL")
    try:
        lib.sonicSetSpeed(stream, float(sonic_speed))
        lib.sonicSetPitch(stream, float(pitch_factor))
        ok = lib.sonicWriteFloatToStream(
            stream,
            x.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
            int(x.size),
        )
        if not ok:
            raise RuntimeError("sonicWriteFloatToStream failed")
        lib.sonicFlushStream(stream)
        chunks: list[np.ndarray] = []
        while True:
            avail = int(lib.sonicSamplesAvailable(stream))
            if avail <= 0:
                break
            buf = np.empty((avail,), dtype=np.float32)
            got = int(
                lib.sonicReadFloatFromStream(
                    stream,
                    buf.ctypes.data_as(ctypes.POINTER(ctypes.c_float)),
                    avail,
                )
            )
            if got <= 0:
                break
            chunks.append(buf[:got])
        if not chunks:
            return np.zeros((0,), dtype=np.float32)
        return np.clip(np.concatenate(chunks, axis=0), -0.99, 0.99).astype(np.float32)
    finally:
        lib.sonicDestroyStream(stream)


def _wsola_time_stretch(wav: np.ndarray, speed: float, sample_rate: int) -> np.ndarray:
    """Clean-room pitch-preserving WSOLA fallback used only when native sonic.dll is unavailable."""
    x = np.asarray(wav, dtype=np.float32).reshape(-1)
    if x.size == 0 or abs(speed - 1.0) < 1e-3:
        return x.copy()
    win_len = int(round(0.024 * sample_rate))
    if win_len % 2 == 1:
        win_len += 1
    half = win_len // 2
    if x.size <= win_len:
        return x.copy()
    hann = np.hanning(win_len).astype(np.float32)
    syn_hop = half
    ana_hop = max(1, int(round(syn_hop * speed)))
    search = max(8, int(round(0.006 * sample_rate)))

    est_len = int(math.ceil(x.size / speed)) + win_len
    out = np.zeros((est_len,), dtype=np.float32)
    norm = np.zeros((est_len,), dtype=np.float32)

    out[:win_len] += x[:win_len] * hann
    norm[:win_len] += hann
    prev_pos = 0
    out_pos = syn_hop
    ana_pos = ana_hop

    while ana_pos + win_len <= x.size:
        target_pos = prev_pos + syn_hop
        ref = x[target_pos : target_pos + half]
        lo = max(0, ana_pos - search)
        hi = min(x.size - win_len, ana_pos + search)
        best_pos = ana_pos
        best_corr = -1e30
        if ref.size == half and hi >= lo:
            for cand in range(lo, hi + 1, 2):
                seg = x[cand : cand + half]
                c = float(np.dot(ref, seg))
                if c > best_corr:
                    best_corr = c
                    best_pos = cand
        if out_pos + win_len > out.size:
            pad = out_pos + win_len - out.size + win_len
            out = np.pad(out, (0, pad))
            norm = np.pad(norm, (0, pad))
        out[out_pos : out_pos + win_len] += x[best_pos : best_pos + win_len] * hann
        norm[out_pos : out_pos + win_len] += hann
        prev_pos = best_pos
        out_pos += syn_hop
        ana_pos += ana_hop

    valid = out_pos + half
    out = out[:valid]
    norm = np.maximum(norm[:valid], 1e-4)
    return np.clip(out / norm, -0.99, 0.99).astype(np.float32)


def _fallback_pitch_and_speed(
    wav: np.ndarray,
    sonic_speed: float,
    pitch_factor: float,
    sample_rate: int,
) -> np.ndarray:
    """Fallback speed/pitch processor when native sonic.dll is not present."""
    x = np.asarray(wav, dtype=np.float32).reshape(-1)
    if x.size == 0:
        return x
    # Pitch shift via time-stretch by (1 / pitch_factor) followed by linear resampling by pitch_factor.
    if abs(pitch_factor - 1.0) >= 1e-3:
        combined_stretch = sonic_speed / pitch_factor
        stretched = _wsola_time_stretch(x, combined_stretch, sample_rate)
        if stretched.size < 2:
            return stretched
        new_len = max(1, int(round(stretched.size / pitch_factor)))
        src_idx = np.linspace(0.0, float(stretched.size - 1), new_len, dtype=np.float64)
        return np.interp(src_idx, np.arange(stretched.size, dtype=np.float64), stretched).astype(np.float32)
    return _wsola_time_stretch(x, sonic_speed, sample_rate)


def apply_sonic_effects(
    wav: np.ndarray,
    sonic_speed: float = 1.0,
    pitch_factor: float = 1.0,
    sample_rate: int = SAMPLE_RATE,
) -> np.ndarray:
    """Apply >2x time-stretch and/or pitch shift via NVDA's `sonic.dll` (or WSOLA fallback)."""
    x = np.asarray(wav, dtype=np.float32).reshape(-1)
    if x.size == 0:
        return x
    if abs(float(sonic_speed) - 1.0) < 1e-3 and abs(float(pitch_factor) - 1.0) < 1e-3:
        return x
    lib = _load_sonic_lib()
    if lib is not None:
        return _run_sonic_dll(x, float(sonic_speed), float(pitch_factor), int(sample_rate), lib)
    return _fallback_pitch_and_speed(x, float(sonic_speed), float(pitch_factor), int(sample_rate))


def process_audio_to_pcm16(
    wav: np.ndarray,
    sonic_speed: float = 1.0,
    pitch_factor: float = 1.0,
    volume_pct: int | float = 100,
    sample_rate: int = SAMPLE_RATE,
) -> bytes:
    """Convert float32 mono waveform into 16-bit signed little-endian PCM bytes for `nvwave.WavePlayer`."""
    x = np.asarray(wav, dtype=np.float32).reshape(-1)
    if x.size == 0:
        return b""
    x = np.nan_to_num(x, nan=0.0, posinf=0.0, neginf=0.0)
    x = apply_sonic_effects(x, sonic_speed=sonic_speed, pitch_factor=pitch_factor, sample_rate=sample_rate)
    gain = max(0.0, min(100.0, float(volume_pct))) / 100.0
    if gain <= 0.0:
        return bytes(x.size * 2)
    scaled = np.clip(x * gain, -1.0, 1.0)
    pcm16 = np.round(scaled * 32767.0).astype("<i2")
    return pcm16.tobytes()
