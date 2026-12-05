---
language:
- hi
- en
license: cc-by-4.0
tags:
- text-to-speech
- tts
- hindi
- hinglish
- screen-reader
- nvda
- onnx
- offline
- accessibility
- vocos
- istft
- dsp
- fastspeech2
- spasht
datasets:
- ai4bharat/Rasa
metrics:
- cer
---

![Spasht — Offline Hindi Screen-Reader Voices](docs/assets/spasht-banner.jpg)

# Model Card: Spasht (स्पष्ट) — `v0.2.0`

## Model Summary

**Spasht** (स्पष्ट, *"clear / crisp"*) is a **100% offline**, multi-voice Hindi and Hinglish synthesizer built specifically for **screen-reader accessibility** (64-bit NVDA 2026.1+ on Windows and offline browsers via ONNX Runtime Web).

**`v0.2.0`** introduces two studio-quality **`10.29M`-parameter (`39.57 MiB` FP32 opset-14 ONNX)** voices — **Hindi Female (Studio)** and **Hindi Male (Studio)** — powered by a clean-room **Vocos-Hybrid iSTFT head** (`ConvNeXt1D` conditioned on continuous harmonic F0 phase + stochastic noise branch → single opset-14 real Cooley-Tukey iFFT), eliminating the low-pitch mechanical buzz of pure minimum-phase pulse-train DSP while running **28×–49× faster than real time on a single CPU thread**. The original `6.12M`-parameter (`23.90 MiB`) `v0.1.0` compact female voice remains included for ultra-low-footprint deployments.

- **Studio Female ONNX (`v0.2.0`, default):** `spasht_hi_f_studio.onnx` (`10,291,241` params, opset 14, `42` ops, `39.566 MiB`)
- **Studio Male ONNX (`v0.2.0`):** `spasht_hi_m_studio.onnx` (`10,291,241` params, opset 14, `42` ops, `39.566 MiB`)
- **Compact Female ONNX (`v0.1.0`):** `spasht_hi_f_rasa.onnx` / `hindi_tts.onnx` (`6,115,813` params, opset 14, `45` ops, `23.901 MiB`)
- **NVDA 2026.1+ Multi-Voice Add-on:** `spasht-0.2.0.nvda-addon` (`121.62 MiB`, self-contained 64-bit Windows x64, bundles all 3 voices + `hindi_frontend.js` + Python 3.13 runtime wheels)
- **Source repository:** [github.com/Ajeetkrup/Spasht](https://github.com/Ajeetkrup/Spasht)
- **Model repository:** [huggingface.co/Ajeet-001/Spasht](https://huggingface.co/Ajeet-001/Spasht)
- **Code license:** Apache License 2.0 (clean-room implementation from scratch)
- **Model weights & derived corpora license:** CC-BY-4.0 (with required attribution to **AI4Bharat Rasa** and **OpenBMB VoxCPM2**)

---

## Audio Demos (`24 kHz` Mono CPU)

All samples below were synthesized directly on 1 CPU thread with the released opset-14 ONNX models + `hindi_frontend.js` pipeline (no post-hoc studio mastering):

### Studio Female (`spasht_hi_f_studio.onnx`) & Studio Male (`spasht_hi_m_studio.onnx`)

| Category | Text | Rate | Female Studio | Male Studio |
| --- | --- | ---: | --- | --- |
| **Hindi — News / Prose** | आज सुबह दिल्ली और उत्तर भारत के कई हिस्सों में हल्की बारिश के बाद मौसम सुहावना हो गया है। | 1.0× | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_01_hindi_weather_news.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_01_hindi_weather_news.wav) | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_01_hindi_weather_news.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_01_hindi_weather_news.wav) |
| **Hindi — Accessibility Intro** | स्पष्ट, एक तेज़ और पूरी तरह ऑफ़लाइन हिंदी आवाज़ है, जो बिना इंटरनेट के भी साफ़ और सहज सुनाई देती है। | 1.0× | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_02_hindi_spasht_intro.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_02_hindi_spasht_intro.wav) | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_02_hindi_spasht_intro.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_02_hindi_spasht_intro.wav) |
| **Hindi — 4-Way Stops & Geminates** | कल खल गल घल, पता और पत्ता, कॉल और काल, सभी ध्वनियाँ साफ़ सुनाई देती हैं। | 1.0× | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_03_hindi_phonetic_pairs.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_03_hindi_phonetic_pairs.wav) | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_03_hindi_phonetic_pairs.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_03_hindi_phonetic_pairs.wav) |
| **Hinglish — Banking, ₹ & OTP** | आपका OTP 482910 है। ₹1,250.50 UPI द्वारा ट्रांसफ़र किए गए हैं, कृपया इसे किसी के साथ शेयर न करें। | 1.0× | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_04_hinglish_upi_otp.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_04_hinglish_upi_otp.wav) | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_04_hinglish_upi_otp.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_04_hinglish_upi_otp.wav) |
| **English — Screen-Reader UI** | Open Wi-Fi settings to enable offline mode, check new notifications, or download the latest update. | 1.0× | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_05_english_ui.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_05_english_ui.wav) | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_05_english_ui.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_05_english_ui.wav) |
| **Hindi — Fast Screen-Reader Mode** | आज सुबह दिल्ली और उत्तर भारत के कई हिस्सों में हल्की बारिश के बाद मौसम सुहावना हो गया है। बैटरी 85% बची है और फ़ोन ऑफ़लाइन है। | 2.0× | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_06_hindi_fast_2x.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/female_studio_06_hindi_fast_2x.wav) | <audio controls preload="none" src="https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_06_hindi_fast_2x.wav"></audio> [WAV](https://huggingface.co/Ajeet-001/Spasht/resolve/main/samples/v02/male_studio_06_hindi_fast_2x.wav) |

---

## Intended Use

### Primary Uses
- Daily offline Hindi and Hinglish screen reading in **64-bit NVDA 2026.1+** (`spasht-0.2.0.nvda-addon`) with instant switching between **Hindi Female (Studio)**, **Hindi Male (Studio)**, and **Hindi Female (Compact Rasa)**, plus offline browser applications.
- Fast navigation across UI labels, banking/OTP messages, Indian numbers, dates, rupees (`₹`), and character-by-character cursor review (single Devanagari consonants with preserved schwa, isolated matras, halant, and symbols).
- High-speed listening: consonant- and geminate-protected neural duration scaling up to `2.0×`, with pitch flattening above `1.6×` and Apache-2.0 `waywardgeek/sonic` time-stretching from `2.0×` up to `6.0×` (NVDA Rate Boost).

### Out-of-Scope Uses
- Expressive theatrical voice acting or singing.
- Voice cloning, speaker impersonation, or deceptive synthetic media.
- Languages other than Hindi and Indian-English loanwords/Hinglish.

---

## Architecture & Inference Contract

- **Shared Deterministic Frontend (`frontend/dist/hindi_frontend.js`, 1.01 MiB):**
  - Single zero-dependency TypeScript/JS bundle executed identically in browsers, Node, and Python 3.13 / NVDA (`python-quickjs-ng`).
  - Explicit `mode: "utterance" | "char"` separation across a canonical **69-token** IPA/pause inventory.
- **v0.2.0 Studio Voices — `VocosHybridISTFTHead` (`10,291,241` total parameters):**
  - Shares the 11-layer non-autoregressive phoneme/frame acoustic backbone + duration/F0/voicing/energy predictors (`6.09M` params).
  - Replaces the minimum-phase Dirichlet pulse train with a **6-layer `ConvNeXt1D` (`d=320, ff=896, k=7`, `RMSNorm` + `SiLU`) Vocos-Hybrid iSTFT head** conditioned on 8 continuous cumulative F0 harmonic sin/cos pairs + `log_f0` + `voicing`, predicting unconstrained 513-bin complex tonal spectra plus a stochastic white-noise branch for Hindi fricatives/aspirates, synthesized via a single opset-14 `32×32` Cooley-Tukey real iFFT + COLA overlap-add (`24 kHz`, `hop=240`, `win=960`).
- **v0.1.0 Compact Voice — `CepstralDSPHead` (`6,115,813` total parameters):**
  - 64-order harmonic & noise cepstral source-filter DSP head (`23.90 MiB`).
- **Identical ONNX Graph Contract Across All 3 Voices (`batch_size = 1`, opset 14, zero `DFT`/complex ops):**
  - Inputs: `phoneme_ids` (`int64 [1, L]`), `dur_scales` (`float32 [1, L]`), `min_durs` (`int64 [1, L]`), `pitch_scale` (`float32 [1]`), `noise` (`float32 [1, N]` unit Gaussian, `N >= T * 240`).
  - Outputs: `wav` (`float32 [1, T * 240]` in `[-0.99, 0.99]`), `durations` (`int64 [1, L]` frames).

---

## Training Data & Procedure (`v0.2.0` Studio Voices)

Each studio voice was distilled independently **from scratch** (zero cross-voice weight sharing) from **`openbmb/VoxCPM2`** (`Apache-2.0`, `48 kHz` → exact `2:1` polyphase decimation to `24 kHz`), anchored on a single locked synthetic persona over a unified **12,823-prompt** corpus (`7,725` AI4Bharat Rasa Hindi prose prompts + `4,774` screen-reader UI/number/char prompts + `324` v0.2 Hinglish/tech & rare-phoneme prompts; `100%` coverage of all 64 spoken Hindi phonemes, `0 <unk>`), filtered by an independent 5-gate GPU QC pipeline (`WavLM-base-plus-sv`, gender-scoped `torchfcpe`, `IndicConformer` Hindi CTC CER, `wav2vec2-lv-60-espeak-cv-ft` acoustic IPA, and early-EOS tail-clip guard) and aligned from scratch with **Montreal Forced Aligner (MFA)**:

| Voice | Gender-Scoped F0 | Clean Clips Kept | Aligned Train / Val Hours | QC Medians (WavLM / F0 / CER) | Final Step / Best Val Mel / Val STFT |
| --- | --- | ---: | --- | --- | --- |
| **Hindi Female (Studio)** | `95–520 Hz` | `11,061 / 12,823` (`86.3%`) | `9.52 h` / `0.51 h` (`11,060` aligned, `131/133` chars) | `0.9795` / `195.5 Hz` / `0.000%` | `40k` EMA · `0.3261` / `0.8466` (`dur_mae = 1.15f`, `vuv = 96.73%`) |
| **Hindi Male (Studio)** | `55–320 Hz` | `10,878 / 12,823` (`84.8%`) | `9.88 h` / `0.51 h` (`10,866` aligned, `128/133` chars) | `0.9716` / `141.9 Hz` / `0.000%` | `40k` EMA · `0.3149` / `0.9577` (`dur_mae = 1.29f`, `vuv = 93.80%`) |
| **Hindi Female (Compact)** | `60–500 Hz` | `12,264 / 12,507` (`98.1%`) | `12.58 h` / `0.67 h` (`Rasa + IndicF5`) | `0.9826` / `223.9 Hz` / `1.817%` | `50k` EMA · `0.4802` / `1.0409` (`dur_mae = 1.80f`, `vuv = 96.02%`) |

---

## Measured CPU & Browser WASM Benchmarks (`i5-13420H`)

### 1-Thread CPU ONNX Runtime Parity & Speed (`threads = 1`, NVDA Runtime Mode)

| Voice | Case | Audio (s) | Median CPU (ms) | RTF | Speed (× RT) | Max Abs Diff vs PyTorch | Fixed-Noise Mel L1 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Female Studio** | `short_1x` (`क`) | 0.53 s | **18.7 ms** | 0.0353 | **28.3×** | `9.37e-6` | `0.00000` |
| **Female Studio** | `medium_1x` | 1.14 s | **39.5 ms** | 0.0347 | **28.8×** | `6.12e-6` | `0.00000` |
| **Female Studio** | `medium_2x` | 0.53 s | **22.4 ms** | 0.0422 | **23.7×** | `1.02e-5` | `0.00000` |
| **Female Studio** | `long_1x` | 3.41 s | **122.1 ms** | 0.0358 | **27.9×** | `9.25e-5` | `0.00001` |
| **Male Studio** | `short_1x` (`क`) | 0.37 s | **24.5 ms** | 0.0662 | **15.1×** | `2.35e-5` | `0.00000` |
| **Male Studio** | `medium_1x` | 1.34 s | **27.0 ms** | 0.0201 | **49.6×** | `5.85e-5` | `0.00000` |
| **Male Studio** | `medium_2x` | 0.58 s | **13.7 ms** | 0.0236 | **42.4×** | `1.00e-5` | `0.00000` |
| **Male Studio** | `long_1x` | 3.61 s | **76.5 ms** | 0.0212 | **47.2×** | `6.77e-5` | `0.00001` |

### Offline Browser WASM (`ONNX Runtime Web SIMD` + `Sonic WASM`)

- **Female Studio (`spasht_hi_f_studio.onnx`):** `1.0×` utterance `RTF = 0.121` (**`8.3× RT`**, `TTFA = 288 ms`), `3.0×` Sonic `RTF = 0.165` (`TTFA = 123 ms`), `char` mode `"क"` `TTFA = 67 ms` (`8.9× RT`).
- **Male Studio (`spasht_hi_m_studio.onnx`):** `1.0×` utterance `RTF = 0.095` (**`10.6× RT`**, `TTFA = 207 ms`), `3.0×` Sonic `RTF = 0.152` (`TTFA = 119 ms`), `char` mode `"क"` `TTFA = 50 ms` (`8.8× RT`).
- **Compact Female (`hindi_tts.onnx`):** `1.0×` utterance `RTF = 0.076` (**`13.1× RT`**, `TTFA = 183 ms`).

---

## Honest Limitations & Known Failure Modes

1. **Rare proper nouns & OOV English words:** Unseen English words outside the pruned Indian-English CMUdict lexicon fall back to a deterministic rule-based Devanagari transliterator.
2. **Add-on footprint:** Bundling all 3 offline FP32 voices + 64-bit Python 3.13 wheels results in a `121.62 MiB` `.nvda-addon` archive (`~80 MB` runtime RAM since only the active voice stays loaded in memory).
3. **Platform scope:** The NVDA add-on targets **64-bit Windows NVDA 2026.1+** (`Python 3.13`, `x86-64`) and does not support legacy 32-bit NVDA 2025.x.

---

## Attributions & Licensing

- **AI4Bharat Rasa** ([huggingface.co/datasets/ai4bharat/Rasa](https://huggingface.co/datasets/ai4bharat/Rasa)) — **CC-BY-4.0**. Text prompts for v0.2.0 studio voices and base studio audio for the v0.1.0 compact voice. Attribution to AI4Bharat is required on derived datasets, weights, and documentation.
- **OpenBMB VoxCPM2** ([huggingface.co/openbmb/VoxCPM2](https://huggingface.co/openbmb/VoxCPM2)) — **Apache-2.0**. Synthetic studio teacher model used to generate the v0.2.0 Female and Male single-speaker Hindi/Hinglish distillation corpora.
- **AI4Bharat IndicF5** ([huggingface.co/ai4bharat/IndicF5](https://huggingface.co/ai4bharat/IndicF5)) — **MIT License**. Used for the v0.1.0 compact voice UI/character/Hinglish supplement.
- **Architectural foundations:** Implemented from scratch for Hindi/Hinglish screen-reader use, building on [FastSpeech 2](https://arxiv.org/abs/2006.04558), [Vocos](https://arxiv.org/abs/2306.00814), [DDSP](https://arxiv.org/abs/2001.04643), [Neural Homomorphic Vocoder (NHV)](https://www.isca-archive.org/interspeech_2020/liu20_interspeech.html), and [HiFi-GAN](https://arxiv.org/abs/2010.05646) / [UnivNet](https://arxiv.org/abs/2106.07889).
- **CMU Pronouncing Dictionary (CMUdict)** — **BSD-style permissive license**. Pruned and mapped via Indian-English rules into Devanagari phonetic respellings.
- **waywardgeek/sonic** ([github.com/waywardgeek/sonic](https://github.com/waywardgeek/sonic)) — **Apache License 2.0**. Used for `>2.0×` time-stretching (via WASM in the browser demo and NVDA's bundled 64-bit `sonic.dll` in the NVDA add-on).
- **Runtime libraries:** ONNX Runtime (MIT), NumPy (BSD-3-Clause), `python-quickjs-ng` (MIT).
