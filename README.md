![Spasht — Offline Hindi Screen-Reader Voice](docs/assets/spasht-banner.jpg)

# Spasht (स्पष्ट)

**Spasht** is a **6.12M-parameter (~23.9 MiB ONNX)**, **100% offline** Hindi and Hinglish screen-reader voice: fast single-thread CPU synthesis (`27×–37×` real time), instant clause streaming and cancellation, dedicated `"char"` vs `"utterance"` navigation, and consonant-protected high-speed reading (`0.5×` to `6.0×` with Sonic Rate Boost).

- **Model Card & Full Metrics:** [MODEL_CARD.md](MODEL_CARD.md)
- **Model Weights, Inline Audio Players & NVDA Add-on (Hugging Face):** [huggingface.co/Ajeet-001/Spasht](https://huggingface.co/Ajeet-001/Spasht)
- **Tags:** [github.com/Ajeetkrup/Spasht/tags](https://github.com/Ajeetkrup/Spasht/tags)

---

## Audio Demos (`hindi_tts.onnx`, 24 kHz Mono CPU)

Synthesized directly on CPU with the released `hindi_tts.onnx` + `hindi_frontend.js` pipeline (for inline browser players, see the [Hugging Face Model Card](https://huggingface.co/Ajeet-001/Spasht)):

| Category | Text | Rate | Demo |
| --- | --- | ---: | --- |
| **Hindi — News / Prose** | आज सुबह दिल्ली और उत्तर भारत के कई हिस्सों में हल्की बारिश के बाद मौसम सुहावना हो गया है। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/01_hindi_weather_news.wav) |
| **Hindi — Narrative** | किताबें हमें न केवल नई जानकारी देती हैं, बल्कि दुनिया को देखने का एक नया नज़रिया भी सिखाती हैं। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/02_hindi_books_narrative.wav) |
| **Hindi — Announcement & Numbers** | यात्रीगण कृपया ध्यान दें, गाड़ी संख्या 12302 राजधानी एक्सप्रेस सुबह 08:30 पर प्लेटफॉर्म नंबर 4 पर आने वाली है। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/03_hindi_train_numbers.wav) |
| **Hindi — Conversational** | अगर आपको कोई भी कठिनाई हो, तो बेझिझक हमें संदेश भेजें, हम आपकी पूरी सहायता करेंगे। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/04_hindi_conversation.wav) |
| **Hindi — Accessibility Intro** | स्पष्ट, एक तेज़ और पूरी तरह ऑफ़लाइन हिंदी आवाज़ है, जो बिना इंटरनेट के भी साफ़ और सहज सुनाई देती है। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/05_hindi_spasht_intro.wav) |
| **Hindi — 4-Way Stops & Geminates** | कल खल गल घल, पता और पत्ता, कॉल और काल, सभी ध्वनियाँ साफ़ सुनाई देती हैं। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/06_hindi_phonetic_pairs.wav) |
| **Hinglish — Banking, ₹ & OTP** | आपका OTP 482910 है। ₹1,250.50 UPI द्वारा ट्रांसफ़र किए गए हैं, कृपया इसे किसी के साथ शेयर न करें। | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/07_hinglish_upi_otp.wav) |
| **English — Screen-Reader UI** | Open Wi-Fi settings to enable offline mode, check new notifications, or download the latest update. | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/08_english_ui.wav) |
| **English — Accessibility Intro** | This lightweight offline voice is built for clear, fast, and responsive screen reading on everyday laptops. | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/10_english_voice_intro.wav) |
| **English — Messages & Calendar** | You have two unread messages and a team meeting tomorrow morning. Press enter to open your inbox. | 1.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/11_english_workspace_alerts.wav) |
| **Hindi — Fast Screen-Reader Mode** | आज सुबह दिल्ली और उत्तर भारत के कई हिस्सों में हल्की बारिश के बाद मौसम सुहावना हो गया है। बैटरी 85% बची है और फ़ोन ऑफ़लाइन है। | 2.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/09_hindi_fast_2x.wav) |
| **English — Fast Screen-Reader Mode** | Open Wi-Fi settings to enable offline mode, check new notifications, or download the latest update. | 2.0× | [Listen (.wav)](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/12_english_fast_2x.wav) |

---

## Repository Layout

| Directory / File | Purpose |
| --- | --- |
| `frontend/` | Single-codebase TypeScript/JS Devanagari + Hinglish normalizer, clean-room schwa deletion, CMUdict Indian-English Devanagari respeller, and G2P (`frontend/dist/hindi_frontend.js`). |
| `frontend/demo/` | Zero-dependency offline streaming browser demo (`ONNX Runtime Web` + `Sonic WASM`, clause chunking, character-echo test mode, instant cancel). |
| `nvda_addon/` | **64-bit NVDA 2026.1+ (Python 3.13)** synthesizer driver add-on (`synthDrivers/spasht/`, `manifest.ini`, localized English & Hindi accessible docs). |
| `MODEL_CARD.md` | Full architecture, training corpus, measured evaluation metrics, honest limitations, and attributions. |

---

## Quick Start

### 1. Install in 64-bit NVDA 2026.1+ (Windows x64)
Download the self-contained [`spasht-0.1.0.nvda-addon`](https://huggingface.co/Ajeet-001/Spasht/resolve/main/spasht-0.1.0.nvda-addon) (`48.72 MiB`, bundles the ONNX model, JS frontend, and 64-bit Python 3.13 runtime libraries) from [huggingface.co/Ajeet-001/Spasht](https://huggingface.co/Ajeet-001/Spasht):
1. Open `spasht-0.1.0.nvda-addon` (or install via **NVDA Menu → Tools → Add-on Store → Install from external source**) and restart NVDA.
2. Press `NVDA+Ctrl+S` and choose **Spasht (Offline Hindi Screen-Reader Voice)**.
3. Toggle **Rate Boost** via `NVDA+Ctrl+V` or the Synth Settings Ring (`NVDA+Ctrl+Left/Right/Up/Down`) for speeds from `2.0×` up to `6.0×`.

### 2. Run the Offline Browser Demo
Download [`hindi_tts.onnx`](https://huggingface.co/Ajeet-001/Spasht/resolve/main/hindi_tts.onnx) (`23.90 MiB`) from [huggingface.co/Ajeet-001/Spasht](https://huggingface.co/Ajeet-001/Spasht) and place it at `frontend/demo/models/hindi_tts.onnx`, then start the zero-dependency local server:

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

## Key Measured Metrics (`50k clean` Release)

- **Model size:** `6,115,813` params (`23.90 MiB` FP32 opset-14 ONNX, 45 ops)
- **Self-contained `.nvda-addon` size:** `48.72 MiB` (ONNX model + JS frontend + 64-bit Python 3.13 `onnxruntime` / `numpy` / `python-quickjs-ng` wheels)
- **Validation CER (612 clips, IndicConformer):** `2.042%` overall / `1.817%` multi-word (`1.774%` ground truth)
- **Voiced `1–4 kHz` HNR:** `+14.17 dB` (clean harmonic voice)
- **Speaker Seam (Rasa studio vs IndicF5 UI):** `0.9826` WavLM centroid cosine (`0.0038` median gap)
- **1-Thread CPU Speed:** `27.5×–37.4×` real time (`13.8 ms` for isolated `क`, `56.2 ms` for a 2.1 s UI phrase)

---

## Licenses & Attribution

- **Source code:** [Apache License 2.0](LICENSE) (written from scratch; acoustic & cepstral DSP architecture builds on [FastSpeech 2](https://arxiv.org/abs/2006.04558), [DDSP](https://arxiv.org/abs/2001.04643), [Neural Homomorphic Vocoder (NHV)](https://www.isca-archive.org/interspeech_2020/liu20_interspeech.html), [HiFi-GAN](https://arxiv.org/abs/2010.05646), and [UnivNet](https://arxiv.org/abs/2106.07889)).
- **Trained model weights & derived corpus:** **CC-BY-4.0**, trained on a single-speaker Hindi subset of **AI4Bharat Rasa** (CC-BY-4.0) supplemented with **AI4Bharat IndicF5** (MIT). See [MODEL_CARD.md](MODEL_CARD.md) for full attributions and third-party notices.
