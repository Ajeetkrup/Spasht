![Spasht — Offline Hindi Screen-Reader Voices](docs/assets/spasht-banner.jpg)

# Spasht (स्पष्ट)

**Spasht** is a **100% offline**, multi-voice Hindi and Hinglish screen-reader synthesizer for **64-bit NVDA 2026.1+** and offline browsers (`ONNX Runtime Web`).

In **`v0.2.0`**, Spasht introduces two **studio-quality `10.29M`-parameter (`39.57 MiB` ONNX) Vocos-iSTFT voices** — **Hindi Female (Studio)** and **Hindi Male (Studio)** — alongside the original **`6.12M`-parameter (`23.90 MiB`) compact voice**, all sharing the exact same single-codebase Hindi/Hinglish frontend (`hindi_frontend.js`), opset-14 ONNX graph contract, instant clause streaming/cancel, dedicated `"char"` vs `"utterance"` navigation, and consonant-protected high-speed reading (`0.5×` to `6.0×` with Sonic Rate Boost).

- **Model Card & Full Metrics:** [MODEL_CARD.md](MODEL_CARD.md)
- **Model Weights, Inline Audio Players & NVDA Add-on (Hugging Face):** [huggingface.co/Ajeet-001/Spasht](https://huggingface.co/Ajeet-001/Spasht)
- **Tags:** [github.com/Ajeetkrup/Spasht/tags](https://github.com/Ajeetkrup/Spasht/tags)

---

## Included Voices (`24 kHz` Mono, Opset-14 ONNX)

| Voice | ONNX Model | Architecture | Params / Size | 1-Thread CPU Speed | Browser WASM Speed |
| --- | --- | --- | --- | ---: | ---: |
| **Hindi Female (Studio)** (`v0.2.0`, default) | `spasht_hi_f_studio.onnx` | Vocos-Hybrid iSTFT (Track B) | `10.29M` · `39.57 MiB` (`42` ops) | **`27.9×–28.8× RT`** | **`8.3×–8.9× RT`** |
| **Hindi Male (Studio)** (`v0.2.0`) | `spasht_hi_m_studio.onnx` | Vocos-Hybrid iSTFT (Track B) | `10.29M` · `39.57 MiB` (`42` ops) | **`42.4×–49.6× RT`** | **`8.8×–10.6× RT`** |
| **Hindi Female (Compact Rasa)** (`v0.1.0`) | `spasht_hi_f_rasa.onnx` / `hindi_tts.onnx` | Cepstral Source-Filter DSP | `6.12M` · `23.90 MiB` (`45` ops) | **`27.5×–37.4× RT`** | **`13.1× RT`** |

---

## Audio Demos (`24 kHz` Mono CPU)

Synthesized directly on 1 CPU thread with the released opset-14 ONNX models + `hindi_frontend.js` (for inline browser players, see the [Hugging Face Model Card](https://huggingface.co/Ajeet-001/Spasht)):

### Studio Voices (`v0.2.0` — Female & Male)

| Category | Text | Rate | Female Studio | Male Studio |
| --- | --- | ---: | --- | --- |
| **Hindi — News / Prose** | आज सुबह दिल्ली और उत्तर भारत के कई हिस्सों में हल्की बारिश के बाद मौसम सुहावना हो गया है। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_01_hindi_weather_news.wav) | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_01_hindi_weather_news.wav) |
| **Hindi — Accessibility Intro** | स्पष्ट, एक तेज़ और पूरी तरह ऑफ़लाइन हिंदी आवाज़ है, जो बिना इंटरनेट के भी साफ़ और सहज सुनाई देती है। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_02_hindi_spasht_intro.wav) | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_02_hindi_spasht_intro.wav) |
| **Hindi — 4-Way Stops & Geminates** | कल खल गल घल, पता और पत्ता, कॉल और काल, सभी ध्वनियाँ साफ़ सुनाई देती हैं। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_03_hindi_phonetic_pairs.wav) | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_03_hindi_phonetic_pairs.wav) |
| **Hinglish — Banking, ₹ & OTP** | आपका OTP 482910 है। ₹1,250.50 UPI द्वारा ट्रांसफ़र किए गए हैं, कृपया इसे किसी के साथ शेयर न करें। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_04_hinglish_upi_otp.wav) | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_04_hinglish_upi_otp.wav) |
| **English — Screen-Reader UI** | Open Wi-Fi settings to enable offline mode, check new notifications, or download the latest update. | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_05_english_ui.wav) | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_05_english_ui.wav) |
| **Hindi — Fast Screen-Reader Mode** | आज सुबह दिल्ली और उत्तर भारत के कई हिस्सों में हल्की बारिश के बाद मौसम सुहावना हो गया है। बैटरी 85% बची है और फ़ोन ऑफ़लाइन है। | 2.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_06_hindi_fast_2x.wav) | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_06_hindi_fast_2x.wav) |

*(Original `v0.1.0` Compact Rasa voice samples remain available under `samples/` on Hugging Face.)*

---

## Repository Layout

| Directory / File | Purpose |
| --- | --- |
| `frontend/` | Single-codebase TypeScript/JS Devanagari + Hinglish normalizer, clean-room schwa deletion, CMUdict Indian-English Devanagari respeller, and G2P (`frontend/dist/hindi_frontend.js`). |
| `frontend/demo/` | Zero-dependency multi-voice offline streaming browser demo (`ONNX Runtime Web` + Cache API + `Sonic WASM`, clause chunking, character-echo test mode, instant cancel). |
| `nvda_addon/` | **64-bit NVDA 2026.1+ (Python 3.13)** multi-voice synthesizer driver add-on (`synthDrivers/spasht/`, atomic lazy voice switching, `manifest.ini`, localized English & Hindi accessible docs). |
| `MODEL_CARD.md` | Full architecture, training corpora, measured evaluation metrics, honest limitations, and attributions. |

---

## Quick Start

### 1. Install in 64-bit NVDA 2026.1+ (Windows x64)
Download the self-contained [`spasht-0.2.0.nvda-addon`](https://huggingface.co/Ajeet-001/Spasht/resolve/main/spasht-0.2.0.nvda-addon) (`121.62 MiB`, bundles all 3 offline ONNX voices, the JS frontend, and 64-bit Python 3.13 runtime libraries) from [huggingface.co/Ajeet-001/Spasht](https://huggingface.co/Ajeet-001/Spasht):
1. Open `spasht-0.2.0.nvda-addon` (or install via **NVDA Menu → Tools → Add-on Store → Install from external source**) and restart NVDA.
2. Press `NVDA+Ctrl+S` and choose **Spasht (Offline Hindi Screen-Reader Voices)**.
3. Switch **Voice** (`Hindi Female (Studio)`, `Hindi Male (Studio)`, `Hindi Female (Compact Rasa)`), **Rate**, and **Rate Boost** (`0.5×` to `6.0×`) via `NVDA+Ctrl+V` or the Synth Settings Ring (`NVDA+Ctrl+Left/Right/Up/Down`). Only the active voice stays loaded in RAM.

### 2. Run the Multi-Voice Offline Browser Demo
Download any combination of `spasht_hi_f_studio.onnx`, `spasht_hi_m_studio.onnx`, and `hindi_tts.onnx` from [huggingface.co/Ajeet-001/Spasht](https://huggingface.co/Ajeet-001/Spasht) into `frontend/demo/models/`, then start the zero-dependency local server:

```powershell
node frontend\demo\serve.mjs
# Open http://127.0.0.1:8765/demo/
```

### 3. Build the Shared Frontend Bundle

```powershell
cd frontend
npm.cmd run typecheck
npm.cmd run build
```

---

## Licenses & Attribution

- **Source code:** [Apache License 2.0](LICENSE) (written from scratch; acoustic & Vocos-iSTFT / cepstral DSP architecture builds on [FastSpeech 2](https://arxiv.org/abs/2006.04558), [Vocos](https://arxiv.org/abs/2306.00814), [DDSP](https://arxiv.org/abs/2001.04643), [Neural Homomorphic Vocoder (NHV)](https://www.isca-archive.org/interspeech_2020/liu20_interspeech.html), [HiFi-GAN](https://arxiv.org/abs/2010.05646), and [UnivNet](https://arxiv.org/abs/2106.07889)).
- **Trained model weights & derived corpora:** **CC-BY-4.0**, built using text prompts and studio data from **AI4Bharat Rasa** (CC-BY-4.0), synthetic studio teacher data from **OpenBMB VoxCPM2** (Apache-2.0), and UI/character supplementation from **AI4Bharat IndicF5** (MIT). See [MODEL_CARD.md](MODEL_CARD.md) for full attributions and third-party notices.
