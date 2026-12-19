# Changelog

Semua perubahan penting pada **autoXai** dicatat di file ini.

Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) dan penomoran versi menggunakan [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- **Fase 1 — Setup & Fondasi Proyek**:
  - Inisialisasi manifest ekstensi (`package.json`), TypeScript (`tsconfig.json` & `tsconfig.webview.json`), bundler `esbuild` dual-target (extension host + React webview), dan ESLint flat config.
  - Registrasi Activity Bar container (`autoXai`), ikon SVG (`media/autoxai-icon.svg`), view Webview (`autoxai.mainView`), Status Bar item, dan perintah dasar (`Open Panel`, `Show Quick Menu`, `Rescan Workspace`).
  - Shell Webview **React + TypeScript** bertema `--vscode-*` dengan tab: `Chat`, `Providers`, `Memory`, `Skills`, dan `GitHub`.
  - Konfigurasi *Extension Development Host* (`F5`) di `.vscode/launch.json` dan `.vscode/tasks.json`.
- **Fase 2 — Pengaturan Otomatis API AI & Auto Pindah Model**:
  - `ApiConfigManager` berbasis `SecretStorage` untuk penyimpanan API key terenkripsi (metadata non-rahasia di `globalState`).
  - Auto-detect konfigurasi aman dari environment variable, workspace `.env` (read-only), dan server Ollama lokal dengan alur impor ke `SecretStorage`.
  - 4 adapter native (`openai-compatible` termasuk xAI/Grok/OpenAI/OpenRouter/DeepSeek, `gemini`, `anthropic`, dan `ollama`) lengkap dengan **Test Koneksi API** (`latency ms`, klasifikasi error jelas, dan auto-fetch daftar model).
  - `ModelFailoverManager` dengan rantai prioritas (*fallback chain*), cooldown/circuit breaker, auto pindah model dengan notifikasi otomatis, serta log failover non-sensitif.
  - Tab Webview **Providers** lengkap dengan CRUD, preset, tombol Test Koneksi di form maupun daftar, reorder prioritas, status cooldown, dan perintah cepat dari Status Bar (`Switch Active Provider / Model`, `Quick Setup`, `Test Active Provider Connection`).
- **Fase 3 — AI Chat (MVP)**:
  - Streaming response nyata (`SSE` / `NDJSON`) pada ke-4 adapter native (`openai-compatible`, `gemini`, `anthropic`, `ollama`) dengan dukungan tombol **Hentikan** (`AbortController`).
  - Integrasi penuh dengan `ModelFailoverManager` (otomatis pindah provider/model saat kendala sebelum selesai + reset chunk parsial agar jawaban tidak tercampur + badge `Fallback dari ...`).
  - Tab Webview **Chat** bertema `--vscode-*` dengan renderer Markdown aman tanpa `dangerouslySetInnerHTML`, serta tombol aksi cepat pada blok kode (*Copy*, *Insert* di kursor, *Replace* seleksi dengan konfirmasi modal).
  - Penyimpanan riwayat percakapan lokal per-workspace (`ChatStore`), *New Chat*, pindah/hapus sesi, dan opsi lampirkan seleksi kode aktif.
