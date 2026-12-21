# Changelog

Semua perubahan penting pada **autoXai** dicatat di file ini.

Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) dan penomoran versi menggunakan [Semantic Versioning](https://semver.org/).

## [1.7.2] - 2026-12-21

### Added
- **Pemasangan ComfyUI otomatis:** saat aktivasi, autoXai memasang ComfyUI di `%USERPROFILE%\.autoxai\comfyui` lewat `scripts/install-comfyui.ps1` (idempoten, virtualenv, torch CUDA, requirements ComfyUI) bila belum ada dan `autoxai.media.comfyui.autoInstall` aktif. Kesalahan instalasi dijeda 6 jam agar tidak mengulang unduh besar.
- **Pemeriksaan model otomatis:** scanner membaca `/system_stats`, `/models/checkpoints`, `/models/diffusion_models`, dan `/models/vae`, lalu mengklasifikasi gambar/video dan format (safetensors/gguf/ckpt), sekaligus mencocokkan dengan checkpoint yang dikonfigurasi atau kebutuhan video workflow.
- **Notifikasi aksi:** bila konfigurasi gambar/video ada tetapi model cocok tidak ditemukan, muncul pilihan "Koneksikan model", "Unduh model", dan "Nanti", dengan pencegahan pengulangan untuk susunan model yang sama.
- **Perintah baru:** Install/Update ComfyUI, Scan Model ComfyUI, dan Koneksikan Model Lokal ke ComfyUI (salin ke checkpoints atau diffusion_models).
- Unit test scanner dan status instalasi; total **91/91 lulus**.

### Changed
- Deteksi otomatis tidak lagi sekadar "ComfyUI hidup": sekarang memastikan ada model yang benar-benar cocok untuk tugas dan checkpoint yang dipakai.

## [1.7.1] - 2026-12-21

### Fixed
- Paket support media tidak lagi bisa berhenti dengan folder yang tampak siap tapi belum lengkap. `installMediaSupportPack` kini menverifikasi setiap file setelah menulis, memperlakukan file 0 byte sebagai belum lengkap, dan melaporkan path target yang hilang serta path sumber yang gagal dibaca.
- "Open Media Support Pack" kini memastikan paket lengkap lebih dulu (hanya file yang hilang yang disalin, edit user tetap) lalu membuka `README.md`, bukan folder yang mungkin kosong.
- Unit test tambahan untuk paket sumber hilang, file 0 byte, pembagian file hilang/dilewati, dan pembukaan README; total **79/79 lulus**.
- Versi paket internal naik ke 2, sehingga aktivasi berikutnya akan memperbaiki folder workspace yang belum lengkap tanpa perintah manual.

## [1.7.0] - 2026-12-21

### Added
- **Paket support media otomatis (`src/media/mediaSupport.ts`, `media/support/`):** pada aktivasi pertama di folder workspace, autoXai menyalin panduan, skrip `setup-media.ps1`, contoh workflow gambar API, dan blueprint kebutuhan audio/video ke `.autoxai/media-support/`. Proses ini hanya menyalin file pendukung kecil; tidak mengunduh/menginstal ComfyUI, custom node, model AI, atau kredensial.
- **Perintah manual:** `autoxai.openMediaSupport` (Open Media Support Pack) dan `autoxai.installMediaSupport` (Install/Refresh Media Support Pack), keduanya terdaftar di `package.json`.
- **Skrip pemeriksaan PowerShell:** memeriksa file support, JSON workflow/blueprint, dan koneksi `http://127.0.0.1:8188/system_stats` tanpa mengubah sistem.
- **Unit test:** `tests/mediaSupport.test.ts` untuk salin file, preservasi file existing, dan refresh paksa; total **74/74 lulus**.

### Changed
- README diperbarui dengan penjelasan batas paket support media dan alasan ComfyUI/model tidak dipasang otomatis. Versi extension naik ke 1.7.0.

## [1.6.1] - 2026-12-21

### Fixed
- Tab Audio dan Tab Video tidak lagi tampilan kosong saat belum ada job atau hasil preview. Kondisi itu memicu akses `selected.note` tanpa pemeriksaan null; sekarang memakai `selected?.note` dan komponen dapat merender state empty dengan aman.
- Ditambahkan regresi test `tests/audioTabRender.test.tsx` untuk state kosong dan job berhasil tanpa preview.

## [1.6.0] - 2026-12-21

### Added
- **Tab Audio / Musik (`AudioTab.tsx`, `ComfyUiAudioProvider`, pipeline media existing)**: prompt dari Chat (`/lagu`, `/song`, `/audio`) atau prompt manual; preview `<audio>` native; histori job; durasi, sample rate, steps, CFG, seed, dan negative prompt; cancel; tombol Buka Audio/Buka Folder.
- **ComfyUI audio adapter**: placeholder `{{prompt}}`, `{{negative_prompt}}`, `{{seed}}`, `{{duration}}`, `{{sample_rate}}`, `{{steps}}`, dan `{{cfg}}`; polling `/history`, download `/view`, dan penamaan output `final.mp3`/`final.wav`/`final.flac`/`final.ogg`/`final.m4a`. Workflow diaktifkan lewat `autoxai.media.audio.enabled` + `autoxai.media.audio.workflowPath`.
- **Perluasan pipeline media**: `MediaGenerationService` kini menerima `audio` secara generik dengan status/ pesan yang benar; `MediaGenerateOptions` mendukung `sampleRate`; `ChatController` memandu ke Tab Audio; `App`/`MainViewProvider` memproses `audio:load/generate/cancel/open/openFolder/preview/fromChat`.
- **Unit test**: `tests/comfyUiAudioProvider.test.ts` (placeholder + download MP3) dan kasus audio di `tests/mediaGenerationService.test.ts`; total **70/70 lulus**.

### Changed
- README diperbarui dengan Tab Audio/Music, pengaturan ComfyUI audio, dan catatan batasan lirik; versi extension naik ke 1.6.0.

## [1.5.3] - 2026-12-21

### Added
- Chat Auto kini membaca provider/model aktif, menyaring model non-chat (image/audio/embedding), dan memilih model yang sesuai tugas.
- Orkestra baru untuk prompt kreatif (lagu/lirik/konten) dengan peran **Kreatif & Lirik** dan **Produser & Produksi**.
- Model selector dengan tes filter model dan pemilihan model chat untuk permintaan sederhana maupun kompleks.
- Unit test: `tests/modelSelector.test.ts` dan kasus orkestra untuk prompt kreatif; total **43/43 lulus**.

### Changed
- Mode Auto di UI kini merujuk tugas kompleks atau kreatif, bukan hanya tugas kompleks.

## [1.5.2] - 2026-12-21

### Added
- **Auto-detect yang lebih lengkap (`src/config/autoDetect.ts`)**:
  - Memperbarui model semua provider tersimpan, bukan hanya model default; model lama dan
    baru digabung, unik, diurut, dan model default tetap dipertahankan.
  - Memeriksa endpoint lokal LM Studio (`127.0.0.1:1234/v1`), llama.cpp (`8080/v1`),
    vLLM (`8000/v1`), dan Ollama (`11434`), plus `OPENAI_BASE_URL` lokal/kustom.
  - Membaca key/base URL dari environment variable dan `.env` akar workspace untuk xAI,
    OpenAI, OpenRouter, DeepSeek, Gemini, dan Anthropic; kandidat dibersihkan API key
    sebelum dikirim ke webview.
  - Kandidat yang sudah ada tetap `alreadyExists`/`providerId`; import memperbarui
    konfigurasi tanpa menghapus API key yang tersimpan.
- **Orkestra memakai model spesifik (`src/agents/orchestrator.ts`)**:
  - Plan boleh memuat `providerId` dan `model`; `resolveWorkerTarget` memvalidasi
    keduanya, memakai model valid, lalu fallback ke provider/model cadangan.
  - Prompt planner memuat katalog provider/model aktif; `buildPlannerCatalog` menampilkan
    model chat dan menyensor model non-chat.
  - Pemilihan worker sekarang mengirim `model` eksplisit ke adapter dan menyaring model
    gambar/video/audio/embedding/generasi untuk tugas chat. Ini mencegah planner memilih
    model seperti Qwen-Image untuk tugas teks/kode; model tetap tersimpan dan bisa
    dipilih manual.
- **Unit test**: ditambahkan `tests/autoDetect.test.ts` (2 skenario: lokal baru &
  refresh provider tersimpan) serta memperluas test orkestra untuk model eksplisit,
  model non-chat, dan fallback. Total **36/36 lulus**.

### Changed
- Dokumentasi pengembang baru: `doc/DEVELOPMENT.md` (cara tambah provider/model, orkestra,
  build/rilis VSIX, troubleshooting). README diperbarui dengan link dan jumlah test.

## [Unreleased]

## [1.5.1] - 2026-12-19

### Added
- **Tombol `Aktifkan Semua` & `Nonaktifkan Semua` di Tab Skills (`SkillsTab.tsx`, `SkillManager.setAllActive()`)**:
  - Memungkinkan mengaktifkan seluruh skill (241 skill) atau menonaktifkan semuanya dalam 1 klik.
  - **Smart Prompt Budget Guard (`selectRelevantSkillsForPrompt()`)**: saat banyak skill aktif sekaligus (> 5 skill / > 18 KB), `autoXai` otomatis memilih maks. 5 skill yang paling relevan dengan pesan pengguna (plus skill dari `/skill <nama>`) agar tetap cepat, hemat token, dan tidak memicu limit konteks model.
  - Chip skill aktif di atas composer Chat diringkas (maks. 5 chip + badge `+N skill aktif` menuju tab Skills).
- Ditambahkan 2 unit test baru di `tests/skillsPrompt.test.ts` (total **33/33 lulus**).

## [1.5.0] - 2026-12-19

### Added
- **Dukungan Video Kondisional — Analisis Video Pendek (`src/chat/videoHandler.ts`)**:
  - Input video pendek lewat tombol **`🎬 Video`** di tab Chat (`MP4`, `WebM`, `MOV`, maks. `20 MB`, 1 video per pesan) dengan validasi ekstensi, keberadaan file, dan ukuran yang aman.
  - **Native Video Adapter (Gemini)**: `LlmVideoPart` dikirim langsung via `inlineData` ketika ada provider aktif berkemampuan `video`, dengan routing kondisional `detectRouteRequirement({ hasVideos: true })` yang memfilter ketat model non-video.
  - **Fallback Ekstrak Frame (`ffmpeg` + `vision`)**: jika belum ada provider `video` aktif tetapi `ffmpeg` terpasang di OS dan ada provider `vision` aktif, `autoXai` mengekstrak hingga 4 frame kunci (`execFile` aman, folder temp dibersihkan di `finally`) untuk dianalisis oleh provider `vision`.
  - Metadata video disimpan ringan tanpa base64 di `workspaceState` / `TaskMemoryStore`, dilengkapi badge status rute (`Route: Video Native` / `Route: Ekstrak Frame (ffmpeg)` / `Butuh Video / Vision + ffmpeg`).
  - Catatan batasan: `autoXai` hanya mendukung **analisis** video, bukan pembuatan video.
- **Penambahan skill dasar `ui-ux` (`assets/default-skills/ui-ux/SKILL.md`)** — ditemukan 1 skill lokal bersarang di `ui-ux-pro-max/ui-ux/SKILL.md` yang sebelumnya belum ikut terbundel (total skill dasar bawaan kini **241**; `DEFAULT_SKILLS_SEED_VERSION` dinaikkan ke `1.5.0-241skills`).
- Ditambahkan 4 unit test baru di `tests/video.test.ts` (total **31/31 lulus**).

## [1.4.0] - 2026-12-19

### Added
- **Multi-Agent Orchestrator Mode (`src/agents/roles.ts`, `src/agents/orchestrator.ts`)**:
  - Katalog **11 peran** universal (lintas Web, Android/Mobile, dan Aplikasi Komputer/Desktop): `Arsitek & Skema Data`, `Riset & Referensi`, `Tampilan (UI/UX)`, `Animasi & Motion`, `Frontend / Implementasi`, `Backend / Logic`, `API Koneksi / Integrasi`, `Security / Keamanan`, `Error, Bug & QA`, `Tester / Verifikasi`, dan `DevOps, Build & Rilis`.
  - 4 aturan koordinasi aktif: prioritas resolusi konflik (`Security → Bug → Performa → Visual`), format *handoff* seragam, *Budget Guard* (maks. 4 worker default), dan catatan konfirmasi manusia (*Human-in-the-Loop*).
  - Alur 3 tahap: **Planner** → **Workers paralel** (membagi beban ke semua model aktif sesuai capability) → **Synthesizer** (1 jawaban akhir rapi), dengan toleransi gagal parsial & tombol **Hentikan** paralel.
  - Mode eksekusi di Chat (`Single` | `Auto` | `Multi-Agent`) dan perintah **`/team <tugas>`** dengan fallback aman ke `Single` jika hanya 1 provider aktif.
  - Panel lipat `<details>` **"Proses Tim Agent"** menampilkan progres & hasil tiap worker secara langsung.
- **Riset & Pembaca Referensi URL / GitHub (`src/context/urlReader.ts`, `/research`)**:
  - Membaca isi URL publik **`https://`** (dan otomatis mengonversi link `github.com/.../blob/...` ke raw) langsung dari chat atau via `/research <url/topik>`.
  - Dilindungi filter anti-SSRF ketat (blokir `http://`, `file://`, `localhost`, IP privat/loopback/metadata), batas ukuran `120 KB`, dan sanitasi rahasia.
- Ditambahkan 5 unit test baru di `tests/orchestrator.test.ts` (total **27/27 lulus**).

## [1.3.0] - 2026-12-19

### Added
- **Multimodal Gambar / Screenshot di Chat (`ChatTab.tsx` + 4 Adapter Native)**:
  - Input screenshot lewat **paste `Ctrl+V`**, **drag & drop**, dan tombol **`📎 Gambar`** (`png`, `jpg`, `webp`, `gif`, maks. 4 gambar / 4 MB per pesan) dengan kompresi otomatis gambar besar di browser (`imageUtils.ts`) serta validasi ketat di backend (`imageValidation.ts`).
  - Preview thumbnail di atas composer (bisa dihapus sebelum kirim) dan tampilan thumbnail di dalam gelembung pesan user.
  - Payload multimodal native di ke-4 adapter: `openai-compatible` (`image_url` data URI), `gemini` (`inlineData`), `anthropic` (`image` base64 source), dan `ollama` (`images[]`).
- **Capability Tags, Role & Smart Conditional Routing (`modelRouter.ts`)**:
  - Setiap provider memiliki **kemampuan** (`text`, `code`, `vision`, `video`, `reasoning`) dan **peran** (`orchestrator` / `worker`) yang terisi otomatis dari tipe/model (serta migrasi otomatis untuk provider lama) dan bisa diubah manual di tab **Providers**.
  - Routing & failover kondisional: pesan bergambar otomatis **melewati** model teks-saja (seperti `qwen3:8b`) dan memprioritaskan model `vision`; tugas kode memprioritaskan `code`; chat umum memakai `text`.
  - Pesan error yang jelas jika belum ada provider `vision` aktif atau jika model mengembalikan error `400` tidak mendukung gambar.
- **Quick Action `/ui-review`** lintas platform (**Web**, **Android/Mobile**, & **Aplikasi Komputer/Desktop**) — mengirim screenshot tanpa teks pun otomatis memicu `/ui-review`.
- Ditambahkan 5 unit test baru di `tests/routing.test.ts` + skenario `/ui-review` (total **22/22 lulus**).

## [1.2.0] - 2026-12-19

### Added
- **240 Skill Dasar Bawaan (`assets/default-skills/`)**:
  - Seluruh 240 skill (`8` dari `.agents/skills` + `232` dari koleksi `.gemini/*`) kini otomatis dibundel ke dalam ekstensi dan disiapkan ke Global Skills saat instalasi pertama (`seedDefaultSkills()`, tidak pernah menimpa skill yang sudah diedit user dan tidak membuat ulang skill yang sengaja dihapus).
  - Tombol **`Pulihkan Dasar`** di tab **Skills** untuk memulihkan skill dasar yang terhapus kapan saja.
- **Pencarian, Filter, & Pagination di Tab Skills**:
  - Kotak pencarian (nama, slug, deskripsi, tag), filter cepat (`Semua`, `Aktif`, `Proyek`, `Global`), serta tombol `Tampilkan lebih banyak` (40 item per halaman) agar daftar ratusan skill tetap ringan dan cepat.

## [1.1.0] - 2026-12-19

### Added
- **Backup & Restore Terenkripsi Khusus `autoXai` (`.axbk`)**:
  - Format biner khusus `AXBK` terenkripsi **`AES-256-GCM`** dengan derivasi kunci **`scrypt`** (`domain context` + salt acak 32 byte + IV 12 byte + authTag 16 byte) dan passphrase wajib (minimal 8 karakter).
  - Mencakup **seluruh data**: profil provider + **API key** (`SecretStorage`), **Smart Memory** (`memory.md`, `active-task.md`, pinned notes, status pause), **Skill AI** (global & proyek), serta koneksi **GitHub Deploy Key** (+ passphrase & isi file private/public key SSH).
  - Saat *restore* di perangkat lain, file SSH key otomatis diarahkan ke folder `~/.ssh/` perangkat tujuan (dengan perlindungan agar tidak menimpa file kunci berbeda yang sudah ada).
  - Tersedia di tab **Providers**, **Quick Menu**, dan Command Palette (`Backup Data` / `Restore Data`).
  - Ditambahkan 4 unit test enkripsi/dekripsi backup (`tests/backup.test.ts` — total 17/17 lulus).

### Changed
- **Jawaban default AI lebih netral & rapi**: system prompt diperbarui agar tidak menyebut VS Code, nama provider, maupun nama model kecuali pengguna memintanya; label header pesan chat & footer composer disederhanakan (info provider/model tetap tersedia lewat tooltip saat di-hover).

## [1.0.1] - 2026-12-19

### Fixed
- **Dukungan Ollama lokal & model *thinking* (`qwen3:8b`)**:
  - Ubah timeout streaming menjadi *idle/inactivity timeout* (reset otomatis di setiap chunk yang masuk) pada ke-4 adapter agar respons panjang tidak terputus di tengah jalan.
  - Naikkan timeout minimum chat Ollama menjadi `180` detik (batas maksimum konfigurasi `600` detik) sehingga model lokal besar (`5+ GB`) tidak timeout saat *cold-load* / berpikir.
  - Dukung streaming field `message.thinking` dari Ollama `qwen3:8b` dan tampilkan sebagai blok `<details>` **"Proses berpikir"** di panel Chat (`MarkdownContent.tsx`).
- **Keandalan chat & diagnostik error**:
  - Tambahkan fallback pembacaan JSON non-streaming dan tangkap error tersembunyi di dalam payload SSE/NDJSON pada ke-4 adapter.
  - Pastikan `activeAbort` selalu direset lewat `try ... finally` di `ChatController` serta tambahkan `.catch()` pada handler `chat:send`.
  - Tambahkan dropdown pilih cepat model dari hasil `Test Koneksi`, peringatan jika `defaultModel` tidak tersedia di API, dan perbarui preset Anthropic ke `claude-sonnet-4-20250514`.

## [1.0.0] - 2026-12-19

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
- **Fase 4 — Smart Memory, Internal Scan (`.autoxai/`), & Skill AI**:
  - `WorkspaceScanner` otomatis memindai folder proyek saat dibuka (atau *Rescan*), memeriksa **memory**, **skills**, dan metadata **GitHub**, serta otomatis membuat struktur `.autoxai/` dan menambahkan `.autoxai/memory/` ke `.gitignore` (default).
  - `TaskMemoryStore` menyimpan & memperbarui memori aktif per-proyek (`memory.md` & `active-task.md`), menyaring pola rahasia sebelum disimpan/disuntikkan (`privacy.ts`), mendukung catatan disematkan (*pinned*), pause/resume, reset, edit manual, serta **Ringkas Chat → Memori** via AI.
  - `SkillManager` berbasis Markdown + YAML frontmatter (`SKILL.md` / `*.md`) untuk cakupan proyek (`.autoxai/skills/`) dan global, dukungan multi-skill, perintah `/skill <nama>` di chat, saran skill otomatis berdasarkan bahasa file aktif, dan tab **Skills** dengan Skill Builder.
- **Fase 5 — Koneksi GitHub (Deploy Key Only)**:
  - `GitHubDeployKeyManager` (`execFile` aman tanpa shell injection, mempertahankan verifikasi host key SSH) untuk generate `ed25519` di `~/.ssh/autoxai_*`, impor kunci eksisting, pindai `~/.ssh/autoxai_*`, salin public key, rotasi kunci, edit mapping, dan hapus (dengan pilihan hapus file kunci untuk kunci terkelola).
  - Passphrase opsional disimpan hanya di `SecretStorage`; `.autoxai/github.json` hanya menyimpan metadata aman (`repoUrl`, `keyLabel`, `keyPathRef`, `fingerprint`, `accessMode`).
  - Uji koneksi (`git ls-remote`), isolasi SSH lokal (`core.sshCommand` / `GIT_SSH_COMMAND`), serta operasi `clone`, `fetch`, `pull`, dan **`push` dengan konfirmasi modal wajib**.
  - Tab Webview **GitHub** lengkap — seluruh 5 tab utama (`Chat`, `Providers`, `Memory`, `Skills`, `GitHub`) kini aktif.
- **Fase 6 — Produktivitas Kerja Lanjutan**:
  - Quick Actions (`/explain`, `/refactor`, `/fix`, `/test`, `/doc`) sebagai perintah chat, chip cepat di atas composer, dan **submenu klik kanan editor (`autoXai`)** untuk seleksi kode.
  - Dukungan `@file` dari workspace (`fileMentions.ts`) lengkap dengan autocomplete saat mengetik `@...`, sanitasi rahasia, batas ukuran file, dan blokir otomatis path luar workspace serta file sensitif (`.env`, `*.pem`, `*.key`, `id_*`, `autoxai_*`).
  - Perlindungan file sensitif saat melampirkan konteks seleksi/file aktif dari editor secara otomatis.
  - Statistik reliabilitas & latensi per-provider (`successCount`, `failureCount`, `failoverOutCount`, `avgLatencyMs`) di tab **Providers** beserta tombol *Reset Statistik*.
- **Fase 7 — Pengujian, Audit Keamanan, Packaging `.vsix`, Tag & Release**:
  - 13 unit test otomatis (`npm test` berbasis `node:test` + `esbuild`) mencakup sanitasi rahasia memori, Quick Actions, klasifikasi error HTTP & cooldown, normalisasi URL GitHub SSH, serta pemblokiran file sensitif.
  - Perbaikan pemblokiran path root `node_modules/` pada `isSensitiveFilePath` yang tertangkap oleh unit test.
  - Audit keamanan kode sumber (bebas `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `exec`, dan `StrictHostKeyChecking=no`; CSP nonce ketat; passphrase & API key hanya di `SecretStorage`).
  - Packaging rilis `autoxai-1.0.0.vsix` & Git tag `v1.0.0`.
