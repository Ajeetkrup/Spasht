"""Thread-safe QuickJS-NG bridge to the bundled `hindi_frontend.js` normalizer and G2P."""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any, Literal

from ._vendor import ensure_vendor_libs, package_dir

ensure_vendor_libs()

NormalizeMode = Literal["utterance", "char"]


def resolve_frontend_bundle_path(explicit_path: str | Path | None = None) -> Path | None:
    """Locate the bundled `hindi_frontend.js` asset (or explicit/env override)."""
    candidates: list[Path] = []
    if explicit_path is not None:
        candidates.append(Path(explicit_path))
    env_path = os.environ.get("SPASHT_FRONTEND_PATH", "").strip()
    if env_path:
        candidates.append(Path(env_path))
    candidates.append(package_dir() / "assets" / "hindi_frontend.js")
    for p in candidates:
        if p.is_file():
            return p
    return None


class AddonHindiFrontend:
    """Thread-safe wrapper around the single-codebase JS Hindi frontend via `python-quickjs-ng`."""

    def __init__(self, bundle_path: str | Path | None = None) -> None:
        ensure_vendor_libs()
        import quickjs  # type: ignore[import-not-found]

        resolved = resolve_frontend_bundle_path(bundle_path)
        if resolved is None:
            raise FileNotFoundError(
                "Bundled Hindi frontend not found. Expected `assets/hindi_frontend.js` inside the add-on."
            )
        self._bundle_path = resolved
        self._lock = threading.Lock()
        self._ctx = quickjs.Context()
        self._ctx.eval(resolved.read_text(encoding="utf-8"))
        if not self._ctx.eval("typeof HindiTTSFrontend === 'object'"):
            raise RuntimeError("HindiTTSFrontend global not initialized from bundle")

    @property
    def bundle_path(self) -> Path:
        return self._bundle_path

    def _call(self, expr: str) -> Any:
        with self._lock:
            raw = self._ctx.eval(expr)
        if isinstance(raw, str):
            return json.loads(raw)
        return raw

    def version(self) -> str:
        with self._lock:
            return str(self._ctx.eval("HindiTTSFrontend.VERSION"))

    def phoneme_list(self) -> list[str]:
        return self._call("JSON.stringify(HindiTTSFrontend.PHONEME_LIST)")

    def normalize(self, text: str, mode: NormalizeMode | None = None) -> dict[str, Any]:
        t_json = json.dumps(text, ensure_ascii=False)
        m_json = "undefined" if mode is None else json.dumps(mode)
        return self._call(f"JSON.stringify(HindiTTSFrontend.normalize({t_json}, {m_json}))")

    def phonemize(self, text: str, mode: NormalizeMode | None = None) -> dict[str, Any]:
        t_json = json.dumps(text, ensure_ascii=False)
        m_json = "undefined" if mode is None else json.dumps(mode)
        return self._call(f"JSON.stringify(HindiTTSFrontend.phonemize({t_json}, {m_json}))")

    def chunk_and_phonemize(self, text: str, max_words: int = 15) -> list[dict[str, Any]]:
        t_json = json.dumps(text, ensure_ascii=False)
        return self._call(
            f"JSON.stringify(HindiTTSFrontend.chunkAndPhonemize({t_json}, {int(max_words)}))"
        )
