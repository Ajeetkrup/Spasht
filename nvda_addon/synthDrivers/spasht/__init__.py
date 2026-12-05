"""NVDA 2026.1+ (64-bit Python 3.13) offline Hindi screen-reader synthesizer driver (`spasht`)."""

from __future__ import annotations

import builtins
import importlib.util
from collections import OrderedDict
from typing import Any

from ._vendor import ensure_vendor_libs

# Bootstrap bundled cp313-win_amd64 wheels before any third-party imports.
ensure_vendor_libs()

_ = getattr(builtins, "_", lambda text: text)

try:
    import addonHandler  # type: ignore[import-not-found]

    addonHandler.initTranslation()
except Exception:
    pass

try:
    import config  # type: ignore[import-not-found]
    import nvwave  # type: ignore[import-not-found]
    from logHandler import log  # type: ignore[import-not-found]
    from speech.commands import (  # type: ignore[import-not-found]
        BreakCommand,
        CharacterModeCommand,
        IndexCommand,
        PitchCommand,
        RateCommand,
        VolumeCommand,
    )
    from synthDriverHandler import (  # type: ignore[import-not-found]
        SynthDriver as _NVDASynthDriver,
        VoiceInfo,
        synthDoneSpeaking,
        synthIndexReached,
    )

    _NVDA_AVAILABLE = True
except ModuleNotFoundError:
    _NVDA_AVAILABLE = False

if _NVDA_AVAILABLE:
    from ._engine import HindiTTSOnnxEngine, VoiceSpec, discover_voices
    from ._frontend import AddonHindiFrontend, resolve_frontend_bundle_path
    from ._sequence import ProsodyState
    from ._speed import SAMPLE_RATE
    from ._worker import SpeechWorker

    class SynthDriver(_NVDASynthDriver):
        """Spasht — offline multi-voice Hindi + Hinglish neural synthesizer tuned for fast screen reading."""

        name = "spasht"
        # Translators: Display name of the Spasht offline speech synthesizer in NVDA.
        description = _("Spasht (Offline Hindi Screen-Reader Voices)")

        supportedSettings = (
            _NVDASynthDriver.VoiceSetting(),
            _NVDASynthDriver.RateSetting(),
            _NVDASynthDriver.RateBoostSetting(),
            _NVDASynthDriver.PitchSetting(),
            _NVDASynthDriver.VolumeSetting(),
        )
        supportedCommands = {
            IndexCommand,
            CharacterModeCommand,
            BreakCommand,
            RateCommand,
            PitchCommand,
            VolumeCommand,
        }
        supportedNotifications = {synthIndexReached, synthDoneSpeaking}

        @classmethod
        def check(cls) -> bool:
            """Fast, side-effect-free availability check called by NVDA's synthesizer list."""
            ensure_vendor_libs()
            if not discover_voices():
                return False
            if resolve_frontend_bundle_path() is None:
                return False
            for pkg in ("onnxruntime", "numpy", "quickjs"):
                if importlib.util.find_spec(pkg) is None:
                    return False
            return True

        def __init__(self) -> None:
            super().__init__()
            discovered = discover_voices()
            if not discovered:
                raise RuntimeError("No bundled Spasht ONNX voices found under models/.")
            self._voices_by_id: OrderedDict[str, VoiceSpec] = OrderedDict(
                (spec.voice_id, spec) for spec in discovered
            )
            self._voice: str = discovered[0].voice_id
            self._rate: int = 50
            self._rateBoost: bool = False
            self._pitch: int = 50
            self._volume: int = 100
            self._terminated: bool = False

            self._frontend = AddonHindiFrontend()
            self._engine = HindiTTSOnnxEngine(
                model_path=discovered[0].model_path,
                intra_op_threads=1,
            )
            self._player = nvwave.WavePlayer(
                channels=1,
                samplesPerSec=SAMPLE_RATE,
                bitsPerSample=16,
                outputDevice=config.conf["audio"]["outputDevice"],
                wantDucking=True,
            )
            self._worker = SpeechWorker(
                frontend=self._frontend,
                engine=self._engine,
                player=self._player,
                on_index=lambda idx: synthIndexReached.notify(synth=self, index=idx),
                on_done=lambda: synthDoneSpeaking.notify(synth=self),
                logger=log,
                max_words_per_chunk=15,
            )

        def _getAvailableVoices(self) -> OrderedDict[str, Any]:
            voices: OrderedDict[str, Any] = OrderedDict()
            for spec in self._voices_by_id.values():
                voices[spec.voice_id] = VoiceInfo(
                    spec.voice_id,
                    _(spec.display_name),
                    language=spec.language,
                )
            return voices

        def _get_voice(self) -> str:
            return self._voice

        def _set_voice(self, value: str) -> None:
            if value in self._voices_by_id:
                self._voice = value

        def _get_rate(self) -> int:
            return self._rate

        def _set_rate(self, value: int) -> None:
            self._rate = max(0, min(100, int(value)))

        def _get_rateBoost(self) -> bool:
            return self._rateBoost

        def _set_rateBoost(self, enable: bool) -> None:
            self._rateBoost = bool(enable)

        def _get_pitch(self) -> int:
            return self._pitch

        def _set_pitch(self, value: int) -> None:
            self._pitch = max(0, min(100, int(value)))

        def _get_volume(self) -> int:
            return self._volume

        def _set_volume(self, value: int) -> None:
            self._volume = max(0, min(100, int(value)))

        def speak(self, speechSequence: Any) -> None:
            if self._terminated:
                return
            prosody = ProsodyState(
                rate_pct=self._rate,
                rate_boost=self._rateBoost,
                pitch_pct=self._pitch,
                volume_pct=self._volume,
            )
            voice_spec = self._voices_by_id[self._voice]
            self._worker.enqueue(speechSequence, prosody, model_path=voice_spec.model_path)

        def cancel(self) -> None:
            if self._terminated:
                return
            self._worker.cancel()

        def pause(self, switch: bool) -> None:
            if self._terminated:
                return
            self._worker.pause(switch)

        def terminate(self) -> None:
            if self._terminated:
                return
            self._terminated = True
            try:
                self._worker.shutdown()
            finally:
                super().terminate()
