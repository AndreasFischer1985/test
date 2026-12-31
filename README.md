---
title: TinyASR
emoji: 🎙️
colorFrom: green
colorTo: yellow
sdk: static
app_file: index.html
pinned: false
license: gpl-3.0
short_description: Live speech to text in 70+ languages, in your browser
models:
  - TelegramMessenger/TinyASR
custom_headers:
  cross-origin-embedder-policy: require-corp
  cross-origin-opener-policy: same-origin
  cross-origin-resource-policy: cross-origin
---

In-browser speech recognition with [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR):
small 4-bit models, 30 to 40 MB per language group, with live transcription, punctuation, word timings
and automatic language detection.

- Everything runs in the page with WebAssembly on the CPU. No audio is uploaded.
- Models come straight from the original repository, download once and stay in the browser cache.
- Recording shows text while you speak. Files use the more accurate full-context mode.
- Automatic detection can confuse close or less common languages. If it guesses wrong, pick the language yourself.

The files in `wasm/` are the unmodified builds from the dkaraush's library,
[dkaraush/tinyasr](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b) (GPL-3.0),
where the full source is available. This Space is under the same license, see `LICENSE`.

Example clips: JFK inaugural address (public domain) and
[FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0, converted to FLAC).
