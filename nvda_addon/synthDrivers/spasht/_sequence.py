"""Compile NVDA speech sequences into ordered char/utterance synthesis chunks, breaks, and indexes."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Any, Literal, Protocol, Sequence

ModeT = Literal["char", "utterance"]

# Group Devanagari consonant + optional nukta + conjuncts + trailing matras/diacritics as one cluster.
_CHAR_UNIT_RE = re.compile(
    r"[\u0915-\u0939\u0958-\u095F]\u093C?(?:\u094D[\u0915-\u0939\u0958-\u095F]\u093C?)*"
    r"[\u0901-\u0903\u093C\u093E-\u094D\u0951-\u0957\u0962-\u0963]*"
    r"|.",
    re.DOTALL,
)


class FrontendLike(Protocol):
    def normalize(self, text: str, mode: ModeT | None = None) -> dict[str, Any]: ...
    def phonemize(self, text: str, mode: ModeT | None = None) -> dict[str, Any]: ...
    def chunk_and_phonemize(self, text: str, max_words: int = 15) -> list[dict[str, Any]]: ...


@dataclass(frozen=True)
class ProsodyState:
    rate_pct: int
    rate_boost: bool
    pitch_pct: int
    volume_pct: int


@dataclass(frozen=True)
class SpeakChunk:
    text: str
    normalized_text: str
    mode: ModeT
    phoneme_ids: list[int]
    prosody: ProsodyState


@dataclass(frozen=True)
class BreakEvent:
    duration_ms: int


@dataclass(frozen=True)
class IndexEvent:
    index: int


SequenceItem = SpeakChunk | BreakEvent | IndexEvent


def _clamp_pct(value: float) -> int:
    return max(0, min(100, int(round(value))))


def _apply_prosody_command(base_val: int, cmd: Any) -> int:
    """Resolve an NVDA BaseProsodyCommand against `base_val` without touching `config.conf`."""
    if getattr(cmd, "isDefault", False):
        return _clamp_pct(base_val)
    offset = getattr(cmd, "_offset", None)
    multiplier = getattr(cmd, "_multiplier", None)
    if offset is not None and offset != 0:
        return _clamp_pct(base_val + offset)
    if multiplier is not None and multiplier != 1:
        return _clamp_pct(base_val * float(multiplier))
    # Fallback for custom/mocked prosody commands exposing `.multiplier` / `.offset`
    if hasattr(cmd, "multiplier"):
        return _clamp_pct(base_val * float(cmd.multiplier))
    return _clamp_pct(base_val)


def _split_char_units(text: str) -> list[str]:
    """Split text inside `CharacterModeCommand(True)` into speakable single-char / Devanagari grapheme units."""
    if not text:
        return []
    if text in (" ", "\t", "\n"):
        return [text]
    nfc = unicodedata.normalize("NFC", text)
    units = _CHAR_UNIT_RE.findall(nfc)
    return units if units else [nfc]


def _command_kind(item: Any) -> str:
    return type(item).__name__


def compile_speech_sequence(
    speech_sequence: Sequence[Any],
    frontend: FrontendLike,
    base_prosody: ProsodyState,
    max_words: int = 15,
) -> list[SequenceItem]:
    """Convert an NVDA `SpeechSequence` into an ordered list of `SpeakChunk`, `BreakEvent`, and `IndexEvent`.

    - Adjacent non-character-mode strings with unchanged prosody are coalesced before clause chunking.
    - Explicit `CharacterModeCommand(True)` routes each character/grapheme through `mode="char"`.
    - When the entire sequence contains only a single text span and the frontend auto-detects `"char"`
      mode (isolated consonant, nukta consonant, matra, or punctuation/symbol), it routes through
      `mode="char"` even without `CharacterModeCommand`.
    - All `IndexCommand` markers are preserved in exact relative order, including on empty utterances.
    """
    raw_spans: list[tuple[str, bool, ProsodyState] | BreakEvent | IndexEvent] = []

    char_mode = False
    cur_rate = _clamp_pct(base_prosody.rate_pct)
    cur_pitch = _clamp_pct(base_prosody.pitch_pct)
    cur_vol = _clamp_pct(base_prosody.volume_pct)
    text_buf: list[str] = []

    def cur_prosody() -> ProsodyState:
        return ProsodyState(
            rate_pct=cur_rate,
            rate_boost=base_prosody.rate_boost,
            pitch_pct=cur_pitch,
            volume_pct=cur_vol,
        )

    def flush_text() -> None:
        if not text_buf:
            return
        joined = "".join(text_buf)
        text_buf.clear()
        if joined:
            raw_spans.append((joined, char_mode, cur_prosody()))

    for item in speech_sequence:
        if isinstance(item, str):
            text_buf.append(item)
            continue

        kind = _command_kind(item)
        if kind == "IndexCommand":
            flush_text()
            raw_spans.append(IndexEvent(index=int(item.index)))
        elif kind == "CharacterModeCommand":
            new_state = bool(item.state)
            if new_state != char_mode:
                flush_text()
                char_mode = new_state
        elif kind == "BreakCommand":
            flush_text()
            ms = max(0, min(5000, int(getattr(item, "time", 0))))
            if ms > 0:
                raw_spans.append(BreakEvent(duration_ms=ms))
        elif kind == "PitchCommand":
            flush_text()
            cur_pitch = _apply_prosody_command(base_prosody.pitch_pct, item)
        elif kind == "RateCommand":
            flush_text()
            cur_rate = _apply_prosody_command(base_prosody.rate_pct, item)
        elif kind == "VolumeCommand":
            flush_text()
            cur_vol = _apply_prosody_command(base_prosody.volume_pct, item)
        else:
            # Unknown or unsupported SynthCommand: ignore cleanly without losing surrounding text.
            continue

    flush_text()

    non_empty_text_spans = [
        s for s in raw_spans if isinstance(s, tuple) and (s[1] or s[0].strip() != "")
    ]
    single_span_utterance = len(non_empty_text_spans) == 1

    events: list[SequenceItem] = []
    for entry in raw_spans:
        if isinstance(entry, (BreakEvent, IndexEvent)):
            events.append(entry)
            continue

        text, is_char_mode, prosody = entry
        if is_char_mode:
            for unit in _split_char_units(text):
                res = frontend.phonemize(unit, mode="char")
                pids = [int(x) for x in res.get("phonemeIds", [])]
                if pids:
                    events.append(
                        SpeakChunk(
                            text=unit,
                            normalized_text=str(res.get("normalizedText", "")),
                            mode="char",
                            phoneme_ids=pids,
                            prosody=prosody,
                        )
                    )
            continue

        stripped = text.strip()
        if not stripped:
            continue

        # Implicit single-character/matra/symbol navigation (e.g. cursor echo without CharacterModeCommand)
        if single_span_utterance:
            auto_norm = frontend.normalize(stripped, mode=None)
            if auto_norm.get("mode") == "char":
                res = frontend.phonemize(stripped, mode="char")
                pids = [int(x) for x in res.get("phonemeIds", [])]
                if pids:
                    events.append(
                        SpeakChunk(
                            text=stripped,
                            normalized_text=str(res.get("normalizedText", "")),
                            mode="char",
                            phoneme_ids=pids,
                            prosody=prosody,
                        )
                    )
                continue

        chunks = frontend.chunk_and_phonemize(stripped, max_words=max_words)
        for ch in chunks:
            pids = [int(x) for x in ch.get("phonemeIds", [])]
            if pids:
                events.append(
                    SpeakChunk(
                        text=str(ch.get("text", "")),
                        normalized_text=str(ch.get("normalizedText", "")),
                        mode="utterance",
                        phoneme_ids=pids,
                        prosody=prosody,
                    )
                )

    return events
