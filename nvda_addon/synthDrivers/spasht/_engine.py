"""ONNX Runtime CPU inference wrapper for the Spasht opset-14 model."""

from __future__ import annotations

import math
import os
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from ._speed import (
    HOP_LENGTH,
    SAMPLE_RATE,
    SpeedPlan,
    compute_token_duration_controls,
    nvda_percent_to_pitch_factor,
    prepare_inference_phoneme_ids,
    process_audio_to_pcm16,
)
from ._vendor import ensure_vendor_libs, package_dir

ensure_vendor_libs()

import numpy as np  # noqa: E402


@dataclass(frozen=True)
class VoiceSpec:
    """Metadata and model path for an offline Spasht voice."""

    voice_id: str
    display_name: str
    model_path: Path
    language: str = "hi_IN"


# Ordered canonical voice registry (first available becomes the default voice).
_CANONICAL_VOICES: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("hi_in_studio_f", "Hindi Female (Studio)", ("spasht_hi_f_studio.onnx",)),
    ("hi_in_studio_m", "Hindi Male (Studio)", ("spasht_hi_m_studio.onnx",)),
    ("hi_in_rasa_f", "Hindi Female (Compact Rasa)", ("spasht_hi_f_rasa.onnx", "hindi_tts.onnx")),
)


def _match_canonical_voice(model_file: Path) -> tuple[str, str]:
    fname = model_file.name.lower()
    for vid, dname, candidates in _CANONICAL_VOICES:
        if fname in candidates:
            return vid, dname
    stem = model_file.stem
    label = stem.replace("_", " ").replace("-", " ").strip().title()
    return stem, f"Hindi ({label})"


def discover_voices(
    models_dir: str | Path | None = None,
    explicit_model_path: str | Path | None = None,
) -> list[VoiceSpec]:
    """Discover available offline `.onnx` voices in deterministic priority order.

    Backward-compatibility rules:
    - If `explicit_model_path` or `SPASHT_MODEL_PATH` is set (and `models_dir`/`SPASHT_MODELS_DIR`
      is not set), return only that voice (or an empty list if the file does not exist).
    - Otherwise scan `models_dir` / `SPASHT_MODELS_DIR` / `<addon>/models/` for canonical
      Spasht voices plus any extra drop-in `.onnx` models.
    """
    env_models_dir = os.environ.get("SPASHT_MODELS_DIR", "").strip()
    env_model_path = os.environ.get("SPASHT_MODEL_PATH", "").strip()

    if models_dir is None and not env_models_dir and (explicit_model_path is not None or env_model_path):
        target = Path(explicit_model_path) if explicit_model_path is not None else Path(env_model_path)
        if not target.is_file():
            return []
        vid, dname = _match_canonical_voice(target)
        return [VoiceSpec(voice_id=vid, display_name=dname, model_path=target)]

    scan_dir = (
        Path(models_dir)
        if models_dir is not None
        else (Path(env_models_dir) if env_models_dir else (package_dir() / "models"))
    )
    if not scan_dir.is_dir():
        return []

    found: list[VoiceSpec] = []
    claimed_files: set[str] = set()
    for vid, dname, candidates in _CANONICAL_VOICES:
        for fname in candidates:
            cand = scan_dir / fname
            if cand.is_file():
                found.append(VoiceSpec(voice_id=vid, display_name=dname, model_path=cand))
                claimed_files.add(fname.lower())
                break

    # Also expose any user drop-in `.onnx` voice files placed in `models/`.
    for extra in sorted(scan_dir.glob("*.onnx")):
        if extra.name.lower() in claimed_files:
            continue
        vid, dname = _match_canonical_voice(extra)
        if any(v.voice_id == vid for v in found):
            continue
        found.append(VoiceSpec(voice_id=vid, display_name=dname, model_path=extra))
        claimed_files.add(extra.name.lower())

    return found


def resolve_model_path(explicit_path: str | Path | None = None) -> Path | None:
    """Locate the primary ONNX model file (explicit override, env var, or first discovered voice)."""
    voices = discover_voices(explicit_model_path=explicit_path)
    if voices:
        return voices[0].model_path
    return None


@dataclass(frozen=True)
class SynthesisResult:
    wav: np.ndarray
    durations: np.ndarray
    plan: SpeedPlan
    infer_ms: float


class HindiTTSOnnxEngine:
    """CPU ONNX Runtime synthesizer supporting atomic lazy voice-model switching (24 kHz mono)."""

    def __init__(
        self,
        model_path: str | Path | None = None,
        intra_op_threads: int = 1,
    ) -> None:
        ensure_vendor_libs()
        import onnxruntime as ort  # type: ignore[import-not-found]

        resolved = resolve_model_path(model_path)
        if resolved is None:
            raise FileNotFoundError(
                "Bundled ONNX model not found. Expected voice `.onnx` model(s) under `models/` inside the add-on."
            )
        self._ort = ort
        self._intra_op_threads = max(1, int(intra_op_threads))
        self._lock = threading.Lock()
        self._rng = np.random.default_rng()
        self._model_path = resolved
        self._session = self._create_session(resolved)

    def _create_session(self, path: Path):
        opts = self._ort.SessionOptions()
        opts.intra_op_num_threads = self._intra_op_threads
        opts.inter_op_num_threads = 1
        opts.graph_optimization_level = self._ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        opts.log_severity_level = 3
        return self._ort.InferenceSession(
            str(path),
            sess_options=opts,
            providers=["CPUExecutionProvider"],
        )

    @property
    def model_path(self) -> Path:
        return self._model_path

    def switch_model(self, model_path: str | Path) -> bool:
        """Atomically switch to another voice `.onnx` model if different (keeps only 1 session in RAM)."""
        target = Path(model_path)
        if not target.is_file():
            raise FileNotFoundError(f"Voice ONNX model not found: {target}")
        with self._lock:
            if target.resolve() == self._model_path.resolve():
                return False
            # Release previous session first to avoid doubling peak RAM during voice switch
            prev_path = self._model_path
            old_session = self._session
            self._session = None
            del old_session
            try:
                self._session = self._create_session(target)
                self._model_path = target
                return True
            except Exception:
                # Restore previous working voice if the new model fails to initialize
                self._session = self._create_session(prev_path)
                self._model_path = prev_path
                raise

    def _run_session(
        self,
        pids_arr: np.ndarray,
        dur_scales_arr: np.ndarray,
        min_durs_arr: np.ndarray,
        pitch_scale_arr: np.ndarray,
        noise_frames: int,
        rng: np.random.Generator,
    ) -> tuple[np.ndarray, np.ndarray]:
        noise = rng.standard_normal((1, noise_frames * HOP_LENGTH), dtype=np.float32)
        feeds = {
            "phoneme_ids": pids_arr,
            "dur_scales": dur_scales_arr,
            "min_durs": min_durs_arr,
            "pitch_scale": pitch_scale_arr,
            "noise": noise,
        }
        wav_out, durs_out = self._session.run(["wav", "durations"], feeds)
        return (
            np.asarray(wav_out[0], dtype=np.float32),
            np.asarray(durs_out[0], dtype=np.int64),
        )

    def synthesize_phoneme_ids(
        self,
        raw_phoneme_ids: Iterable[int],
        rate: float = 1.0,
        seed: int | None = None,
    ) -> SynthesisResult:
        """Synthesize 24 kHz float32 waveform from canonical phoneme IDs."""
        pids = prepare_inference_phoneme_ids(raw_phoneme_ids)
        dur_scales, min_durs, plan = compute_token_duration_controls(pids, rate=rate)

        pids_arr = np.asarray([pids], dtype=np.int64)
        dur_scales_arr = dur_scales[None, :].astype(np.float32, copy=False)
        min_durs_arr = min_durs[None, :].astype(np.int64, copy=False)
        pitch_scale_arr = np.asarray([plan.pitch_scale], dtype=np.float32)

        max_scale = float(np.max(dur_scales)) if dur_scales.size > 0 else 1.0
        noise_frames = max(int(math.ceil(len(pids) * 45.0 * max(1.0, max_scale))), 500)
        rng = np.random.default_rng(seed) if seed is not None else self._rng

        t0 = time.perf_counter()
        with self._lock:
            try:
                wav, durations = self._run_session(
                    pids_arr,
                    dur_scales_arr,
                    min_durs_arr,
                    pitch_scale_arr,
                    noise_frames,
                    rng,
                )
            except Exception:
                # Retry once with a 4x larger noise pool in case of an unusually slow utterance.
                wav, durations = self._run_session(
                    pids_arr,
                    dur_scales_arr,
                    min_durs_arr,
                    pitch_scale_arr,
                    noise_frames * 4,
                    rng,
                )
        infer_ms = (time.perf_counter() - t0) * 1000.0
        return SynthesisResult(wav=wav, durations=durations, plan=plan, infer_ms=infer_ms)

    def synthesize_pcm16(
        self,
        raw_phoneme_ids: Iterable[int],
        rate: float = 1.0,
        pitch_pct: int | float = 50,
        volume_pct: int | float = 100,
        seed: int | None = None,
    ) -> bytes:
        """Synthesize and post-process directly to 24 kHz mono 16-bit PCM bytes for NVDA `WavePlayer`."""
        res = self.synthesize_phoneme_ids(raw_phoneme_ids, rate=rate, seed=seed)
        pitch_factor = nvda_percent_to_pitch_factor(pitch_pct)
        return process_audio_to_pcm16(
            res.wav,
            sonic_speed=res.plan.sonic_speed,
            pitch_factor=pitch_factor,
            volume_pct=volume_pct,
            sample_rate=SAMPLE_RATE,
        )
