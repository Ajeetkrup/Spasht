"""Background chunked synthesis and WavePlayer playback worker for NVDA HindiTTS."""

from __future__ import annotations

import collections
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Sequence

from ._engine import HindiTTSOnnxEngine
from ._frontend import AddonHindiFrontend
from ._sequence import (
    BreakEvent,
    IndexEvent,
    ProsodyState,
    SpeakChunk,
    compile_speech_sequence,
)
from ._speed import SAMPLE_RATE, nvda_rate_to_multiplier


@dataclass(frozen=True)
class _SpeakJob:
    generation: int
    speech_sequence: list[Any]
    base_prosody: ProsodyState
    model_path: Path | None = None


class SpeechWorker:
    """Single-worker pipelined synthesizer feeding `nvwave.WavePlayer`.

    Design guarantees:
    - `enqueue()` and `cancel()` never block on ONNX inference or audio playback.
    - `cancel()` bumps a monotonic generation counter, clears queued jobs, and stops
      `WavePlayer` immediately so stale audio and stale `synthIndexReached` callbacks
      are suppressed without deadlocking.
    - `IndexCommand` markers attach to the `WavePlayer.feed(..., onDone=...)` boundary
      immediately preceding them (or fire immediately on empty utterances so Say All
      never stalls on blank lines).
    - `synthDoneSpeaking` fires only once all queued chunks finish playing and no new
      job arrived while synchronizing.
    """

    def __init__(
        self,
        frontend: AddonHindiFrontend,
        engine: HindiTTSOnnxEngine,
        player: Any,
        on_index: Callable[[int], None],
        on_done: Callable[[], None],
        logger: Any | None = None,
        max_words_per_chunk: int = 15,
    ) -> None:
        self._frontend = frontend
        self._engine = engine
        self._player = player
        self._on_index = on_index
        self._on_done = on_done
        self._log = logger or logging.getLogger("spasht")
        self._max_words = max(4, int(max_words_per_chunk))

        self._lock = threading.Lock()
        self._cond = threading.Condition(self._lock)
        self._queue: collections.deque[_SpeakJob] = collections.deque()
        self._generation = 0
        self._stopping = False

        self._thread = threading.Thread(
            target=self._run_loop,
            name="SpashtSpeakWorker",
            daemon=True,
        )
        self._thread.start()

    def enqueue(
        self,
        speech_sequence: Sequence[Any],
        base_prosody: ProsodyState,
        model_path: Path | None = None,
    ) -> None:
        with self._cond:
            if self._stopping:
                return
            job = _SpeakJob(
                generation=self._generation,
                speech_sequence=list(speech_sequence),
                base_prosody=base_prosody,
                model_path=model_path,
            )
            self._queue.append(job)
            self._cond.notify()

    def cancel(self) -> None:
        with self._cond:
            self._generation += 1
            self._queue.clear()
            self._cond.notify_all()
        try:
            self._player.stop()
        except Exception:
            self._log.debug("WavePlayer.stop() error during cancel", exc_info=True)

    def pause(self, switch: bool) -> None:
        try:
            self._player.pause(bool(switch))
        except Exception:
            self._log.debug("WavePlayer.pause() error", exc_info=True)

    def shutdown(self, timeout: float = 3.0) -> None:
        with self._cond:
            if self._stopping:
                return
            self._stopping = True
            self._generation += 1
            self._queue.clear()
            self._cond.notify_all()
        try:
            self._player.stop()
        except Exception:
            pass
        if self._thread.is_alive():
            self._thread.join(timeout=timeout)
        try:
            self._player.close()
        except Exception:
            pass

    def _is_current(self, generation: int) -> bool:
        return not self._stopping and self._generation == generation

    def _make_index_callback(self, indexes: list[int], generation: int) -> Callable[[], None] | None:
        if not indexes:
            return None
        captured = tuple(indexes)

        def _fire() -> None:
            if not self._is_current(generation):
                return
            for idx in captured:
                if not self._is_current(generation):
                    return
                try:
                    self._on_index(idx)
                except Exception:
                    self._log.error("Error notifying synthIndexReached(%s)", idx, exc_info=True)

        return _fire

    def _feed_audio_safe(
        self,
        pcm_bytes: bytes | None,
        indexes: list[int],
        generation: int,
    ) -> bool:
        """Feed PCM (or zero-byte marker) to WavePlayer; returns False if cancelled before/during feed."""
        if not self._is_current(generation):
            return False
        on_done = self._make_index_callback(indexes, generation)
        if pcm_bytes is None:
            self._player.feed(None, 0, onDone=on_done)
        else:
            self._player.feed(pcm_bytes, onDone=on_done)
        if not self._is_current(generation):
            # Guard the race window where cancel() ran right after our pre-check and before feed().
            try:
                self._player.stop()
            except Exception:
                pass
            return False
        return True

    def _emit_audio_and_indexes(
        self,
        audio_bytes: bytes,
        indexes: list[int],
        generation: int,
        has_fed_audio: bool,
    ) -> tuple[bool, bool]:
        """Feed audio bytes and/or attach index callbacks; returns `(ok, updated_has_fed_audio)`."""
        if audio_bytes:
            if not self._feed_audio_safe(audio_bytes, indexes, generation):
                return False, False
            return True, True
        if indexes:
            if has_fed_audio:
                if not self._feed_audio_safe(None, indexes, generation):
                    return False, False
            else:
                cb = self._make_index_callback(indexes, generation)
                if cb is not None:
                    cb()
        return True, has_fed_audio

    @staticmethod
    def _collect_indexes(events: Sequence[Any], start: int) -> tuple[list[int], int]:
        indexes: list[int] = []
        j = start
        n = len(events)
        while j < n and isinstance(events[j], IndexEvent):
            indexes.append(events[j].index)
            j += 1
        return indexes, j

    def _process_job(self, job: _SpeakJob, has_fed_audio: bool) -> bool:
        if not self._is_current(job.generation):
            return False

        if job.model_path is not None:
            self._engine.switch_model(job.model_path)
            if not self._is_current(job.generation):
                return False

        events = compile_speech_sequence(
            job.speech_sequence,
            self._frontend,
            job.base_prosody,
            max_words=self._max_words,
        )

        i = 0
        n = len(events)
        while i < n:
            if not self._is_current(job.generation):
                return False

            ev = events[i]
            if isinstance(ev, SpeakChunk):
                eff_rate = nvda_rate_to_multiplier(ev.prosody.rate_pct, ev.prosody.rate_boost)
                audio_bytes = self._engine.synthesize_pcm16(
                    ev.phoneme_ids,
                    rate=eff_rate,
                    pitch_pct=ev.prosody.pitch_pct,
                    volume_pct=ev.prosody.volume_pct,
                )
                if not self._is_current(job.generation):
                    return False
                trailing_indexes, i = self._collect_indexes(events, i + 1)
                ok, has_fed_audio = self._emit_audio_and_indexes(
                    audio_bytes, trailing_indexes, job.generation, has_fed_audio
                )
                if not ok:
                    return False
            elif isinstance(ev, BreakEvent):
                n_samples = int(round(ev.duration_ms * SAMPLE_RATE / 1000.0))
                silence_bytes = bytes(n_samples * 2)
                trailing_indexes, i = self._collect_indexes(events, i + 1)
                ok, has_fed_audio = self._emit_audio_and_indexes(
                    silence_bytes, trailing_indexes, job.generation, has_fed_audio
                )
                if not ok:
                    return False
            elif isinstance(ev, IndexEvent):
                indexes, i = self._collect_indexes(events, i)
                ok, has_fed_audio = self._emit_audio_and_indexes(
                    b"", indexes, job.generation, has_fed_audio
                )
                if not ok:
                    return False
            else:
                i += 1

        return has_fed_audio

    def _run_loop(self) -> None:
        has_fed_audio = False
        while True:
            with self._cond:
                while not self._stopping and not self._queue:
                    self._cond.wait()
                if self._stopping:
                    return
                job = self._queue.popleft()

            if not self._is_current(job.generation):
                has_fed_audio = False
                continue

            try:
                has_fed_audio = self._process_job(job, has_fed_audio)
            except Exception:
                self._log.error("Spasht worker error while synthesizing speech", exc_info=True)
                has_fed_audio = False
                continue

            if not self._is_current(job.generation):
                has_fed_audio = False
                continue

            with self._cond:
                queue_empty = not self._queue

            if not queue_empty:
                continue

            if has_fed_audio:
                try:
                    self._player.sync()
                except Exception:
                    self._log.debug("WavePlayer.sync() error", exc_info=True)

            with self._cond:
                still_done = (
                    not self._stopping
                    and self._generation == job.generation
                    and not self._queue
                )

            if still_done:
                if has_fed_audio:
                    try:
                        self._player.idle()
                    except Exception:
                        self._log.debug("WavePlayer.idle() error", exc_info=True)
                    has_fed_audio = False
                try:
                    self._on_done()
                except Exception:
                    self._log.error("Error notifying synthDoneSpeaking", exc_info=True)
            elif not self._is_current(job.generation):
                has_fed_audio = False
