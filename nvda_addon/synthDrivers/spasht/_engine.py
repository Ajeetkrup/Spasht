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


def resolve_model_path(explicit_path: str | Path | None = None) -> Path | None:
    """Locate the bundled `hindi_tts.onnx` model file (or explicit/env override)."""
    candidates: list[Path] = []
    if explicit_path is not None:
        candidates.append(Path(explicit_path))
    env_path = os.environ.get("SPASHT_MODEL_PATH", "").strip()
    if env_path:
        candidates.append(Path(env_path))
    candidates.append(package_dir() / "models" / "hindi_tts.onnx")
    for p in candidates:
        if p.is_file():
            return p
    return None


@dataclass(frozen=True)
class SynthesisResult:
    wav: np.ndarray
    durations: np.ndarray
    plan: SpeedPlan
    infer_ms: float


class HindiTTSOnnxEngine:
    """Single-session CPU ONNX Runtime synthesizer for `hindi_tts.onnx` (24 kHz mono)."""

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
                "Bundled ONNX model not found. Expected `models/hindi_tts.onnx` inside the add-on."
            )
        self._model_path = resolved
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = max(1, int(intra_op_threads))
        opts.inter_op_num_threads = 1
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        opts.log_severity_level = 3

        self._session = ort.InferenceSession(
            str(resolved),
            sess_options=opts,
            providers=["CPUExecutionProvider"],
        )
        self._lock = threading.Lock()
        self._rng = np.random.default_rng()

    @property
    def model_path(self) -> Path:
        return self._model_path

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
