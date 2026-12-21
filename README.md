# autoXai

**autoXai** adalah ekstensi Visual Studio Code untuk penggunaan pribadi/internal yang menggabungkan **manajemen otomatis API AI**, **AI Chat multimodal**, **Multi-Agent Orchestrator**, **Smart Memory & internal scan proyek**, **240+ Skill AI**, **Backup terenkripsi (`.axbk`)**, serta **koneksi GitHub berbasis Deploy Key**.

<!-- AUTOXAI_STATUS:START -->
> **Versi / Tag Terbaru:** [`v1.7.2`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.7.2) · **Paket Rilis:** `autoxai-1.7.2.vsix`
> Detail arsitektur, roadmap, dan pembagian tugas ada di [doc/PLANNING.md](./doc/PLANNING.md) & [doc/PEMBAGIAN_TUGAS.md](./doc/PEMBAGIAN_TUGAS.md).
<!-- AUTOXAI_STATUS:END -->

---

## ✨ Fitur Utama

### 1. Pengaturan Otomatis API AI, Capability Tags & Auto Pindah Model
- **CRUD Provider AI** — tambah, lihat, ubah, aktif/nonaktifkan, dan hapus profil provider AI.
- **Dukungan Multi-Provider (Adapter Native)** — OpenAI-compatible (termasuk xAI/Grok, OpenAI, OpenRouter, DeepSeek, router kustom), Google Gemini, Anthropic, dan Ollama (lokal, termasuk dukungan *thinking* `qwen3:8b`).
- **Capability Tags & Role** — tandai kemampuan (`text`, `code`, `vision`, `video`, `reasoning`) dan peran (`orchestrator` / `worker`) per provider untuk *Smart Conditional Routing*.
- **Tombol Test Koneksi API** — cek endpoint & validitas API key dalam satu klik beserta waktu respons (`ms`), pesan error jelas, auto-fetch daftar model, dropdown pilih cepat, dan peringatan jika model tidak tersedia.
- **Auto Pindah Model (Failover)** — berpindah otomatis ke model/provider cadangan yang berkemampuan sama saat terjadi kendala (`429`, kuota habis, `5xx`, timeout, koneksi putus) lalu menampilkan notifikasi + log & statistik reliabilitas.
- **Penyimpanan Aman** — API key disimpan di `SecretStorage` VS Code (tidak pernah ditulis plaintext ke `settings.json`).

### 2. AI Chat Terintegrasi & Multimodal Screenshot
- Antarmuka sidebar **React + TypeScript** yang otomatis mengikuti tema terang/gelap/high contrast VS Code.
- Streaming response real-time (*idle timeout* otomatis reset tiap chunk) dengan renderer Markdown aman, blok lipat **Proses berpikir** (`<think>` / Ollama `thinking`), serta aksi cepat pada blok kode (*Copy*, *Insert*, *Replace*).
- **Baca screenshot UI** (`Ctrl+V`, drag & drop, atau tombol `📎 Gambar`) lintas **Web**, **Android/Mobile**, dan **Desktop**, lengkap dengan kompresi otomatis, preview thumbnail, Quick Action **`/ui-review`**, dan routing otomatis ke model `vision`.
- Quick Actions (`/explain`, `/refactor`, `/fix`, `/test`, `/doc`, `/ui-review`, `/research`, `/team`), submenu klik kanan editor **`autoXai`**, riwayat percakapan lokal per-workspace, konteks seleksi/file aktif (memblokir file sensitif), dan **`@file`** autocomplete.
- Jawaban default bersih (tidak menyebut VS Code, nama provider, maupun model kecuali diminta).

### 3. Multi-Agent Orchestrator & Riset URL/GitHub
- **Mode Eksekusi (`Single` | `Auto` | `Multi-Agent`)** dan perintah **`/team <tugas>`**.
- **Katalog 11 peran lintas platform** (*Arsitek & Skema Data*, *Riset & Referensi*, *Tampilan/UI-UX*, *Animasi & Motion*, *Frontend*, *Backend*, *API Koneksi*, *Security*, *Error/Bug & QA*, *Tester*, *DevOps/Rilis*).
- **Alur 3 tahap:** Planner → Workers paralel (tersebar ke semua model aktif sesuai capability) → Synthesizer (1 jawaban akhir rapi), dengan **panel lipat "Proses Tim Agent"**, *Budget Guard*, prioritas konflik (`Security → Bug → Performa → Visual`), dan *Human-in-the-Loop*.
- **Riset Referensi URL / GitHub (`/research`)** — membaca URL publik `https://` dan file GitHub (`blob` → `raw`) dengan perlindungan anti-SSRF, batas `120 KB`, dan sanitasi teks.

### 4. Smart Memory & Internal Scan Workspace
- Otomatis memindai folder proyek saat dibuka untuk memeriksa **memory**, **skill**, dan **koneksi GitHub**.
- Jika belum tersedia, otomatis menyiapkan folder `.autoxai/` di dalam folder proyek:
  ```text
  <folder-proyek>/
  └── .autoxai/
      ├── memory/
      │   ├── memory.md        # Memori utama & ringkasan proyek
      │   └── active-task.md   # Konteks pekerjaan yang sedang berjalan
      ├── skills/              # Skill AI khusus proyek
      └── github.json          # Metadata repo & referensi Deploy Key (tanpa private key)
  ```
- Auto-update memori per-proyek, catatan disematkan (*pinned*), filter sanitasi rahasia, pause/resume, reset, dan **Ringkas Chat → Memori**.
- Secara default `.autoxai/memory/` ditambahkan ke `.gitignore` (pribadi).

### 5. Skill AI
- **241 skill dasar bawaan** (`assets/default-skills/`) otomatis tersedia di Global Skills saat instalasi pertama (UI/UX, design system, taste skill, web builder, Three.js/WebGPU, GSAP, Motion, Nuxt, Vue, CodeIgniter/CI4, OWASP/Security Audit, dll.).
- Format Markdown + frontmatter YAML (`SKILL.md` / `.autoxai/skills/*.md`) untuk cakupan proyek maupun global.
- Dilengkapi kotak pencarian, filter (`Semua` / `Aktif` / `Proyek` / `Global`), pagination, Skill Builder, `/skill <nama>`, saran otomatis, dan tombol **Pulihkan Dasar**.

### 6. Koneksi GitHub (Deploy Key Only)
- Autentikasi murni menggunakan **SSH Deploy Key** (tanpa PAT maupun OAuth akun penuh).
- Private key disimpan di `~/.ssh/` dengan prefix `autoxai_*` (tetap aman saat ekstensi di-uninstall/install ulang dan terisolasi dari kunci SSH lain).
- Manajemen kunci penuh: buat kunci baru (`ed25519`), impor, pindai `~/.ssh/autoxai_*`, salin public key, uji koneksi, rotasi, dan hapus.
- Mendukung `clone`, `fetch`, `pull`, serta **`push` dengan konfirmasi wajib** dari pengguna.

### 7. Backup & Restore Terenkripsi (`.axbk`)
- Ekspor & pulihkan **seluruh data** lintas perangkat: provider + **API key**, **Smart Memory**, **Skill AI** (global & proyek), serta koneksi **GitHub Deploy Key** (+ passphrase & isi file kunci SSH).
- Enkripsi **`AES-256-GCM` + `scrypt`** dengan format biner khusus `AXBK` dan passphrase wajib (minimal 8 karakter).

### 8. Output Media & Penyiapan Folder
- Perintah gambar/video/lagu terdeteksi otomatis (`/image`, `/video`, `/lagu`, `/song`), atau dengan kata kunci seperti "buatkan gambar", "buatkan video", "nyanyi lagu".
- Folder output relatif workspace, default `autoXai-outputs/YYYY-MM-DD/...`, dikonfigurasi lewat **`autoxai.outputDir`**.
- Setiap job memakai `manifest.json` dan `request.txt`; path final yang diharapkan `final.png`, `final.mp4`, atau `final.mp3`. Untuk video ComfyUI, nama final mengikuti ekstensi output provider (mis. `final.mp4`, `final.webm`, `final.mov`, atau `final.mkv`).
- Penyiapan memakai API file system VS Code (`vscode.workspace.fs`), bukan terminal, sehingga otomatis mengikuti Workspace Trust, workspace aktif, dan izin file system yang ada. Jika ditolak, pesan error ditampilkan dan tidak ada fallback ke lokasi lain.
- Adapter ComfyUI untuk gambar memakai `autoxai.media.comfyui.checkpoint`; adapter video memakai workflow API JSON pada **`autoxai.media.video.workflowPath`**, dan adapter lagu/audio memakai **`autoxai.media.audio.workflowPath`**. Workflow video dapat memakai penanda `{{prompt}}`, `{{negative_prompt}}`, `{{seed}}`, `{{width}}`, `{{height}}`, `{{duration}}`, dan/atau `{{fps}}`; workflow audio dapat memakai `{{prompt}}`, `{{negative_prompt}}`, `{{seed}}`, `{{duration}}`, `{{sample_rate}}`, `{{steps}}`, dan/atau `{{cfg}}`.
- **Paket support media otomatis:** pada aktivasi pertama di folder workspace, autoXai menyalin file pendukung kecil ke `.autoxai/media-support/` (panduan, skrip `setup-media.ps1`, contoh workflow gambar, dan blueprint kebutuhan audio/video). Ini **bukan** menginstal ComfyUI, custom node, model AI, atau kredensial. Perintah manual: **autoXai: Open Media Support Pack** dan **autoXai: Install/Refresh Media Support Pack**. Workflow audio/video yang dipakai tetap harus dibuat/di-export oleh pengguna karena bergantung pada model dan custom node.
- Model teks seperti LM Studio tidak bisa menghasilkan gambar/video/audio oleh sendirinya. Jika belum ada backend yang mendukung kemampuan tersebut, job tetap tercatat dengan status `blocked_no_backend` dan folder job disimpan.

### 9. Media Studio (Tab Video & Tab Audio)
- **Prompt dari Chat atau prompt langsung**: tab mengambil pesan chat terbaru yang meminta media, atau menerima prompt manual. Chat mendukung `/video`, `/lagu`, `/song`, `/audio`, serta kata kunci seperti "buatkan video" dan "nyanyi lagu".
- **Tab Video**: preview/player native hasil video (`<video>`), tombol **Buka Video**/**Buka Folder**, histori job (status, prompt, path output, ukuran, error/note), durasi/FPS/resolusi/seed/negative prompt, dan cancel.
- **Tab Audio (Lagu/Music)**: preview native `<audio>` untuk hasil MP3/WAV/FLAC/OGG/M4A, tombol **Buka Audio**/**Buka Folder**, histori job, durasi/sample rate/steps/CFG/seed/negative prompt, dan cancel.
- **Histori job** untuk keduanya memakai pipeline `manifest.json` + `request.txt` yang sama dengan gambar, sehingga output konsisten di `autoXai-outputs/YYYY-MM-DD/...`.
- **Cancel** dikirim ke provider/backend; status ditinjau ulang setelah permintaan cancel.
- Generasi ditahan bila backend jenis media belum tersedia; job tetap tercatat dengan status `blocked_no_backend` dan tidak membuat file final.
- Fitur ini adalah *preview/control/history*, bukan timeline editor penuh; panel webview berjalan di dalam sidebar VS Code dan jalur preview memakai `vscode.asWebviewUri` plus `localResourceRoots` workspace.
- Jalur preview tidak mempublikasikan folder workspace; file di dalam workspace cukup dipakai oleh webview.

#### Pengaturan Video
- `autoxai.media.video.enabled` — aktif/nonaktifkan adaptor video ComfyUI.
- `autoxai.media.video.workflowPath` — path relatif workspace ke file API workflow JSON ComfyUI. Jika kosong, tab Video akan menunjukkan status `blocked_no_backend` dan job tetap tercatat, tetapi file final tidak dibuat.
- `autoxai.media.comfyui.baseUrl` dan `autoxai.media.comfyui.enabled` mengatur koneksi/aktivasi server ComfyUI yang dipakai gambar, video, dan audio.

#### Pengaturan Audio / Lagu
- `autoxai.media.audio.enabled` — aktif/nonaktifkan adaptor audio ComfyUI.
- `autoxai.media.audio.workflowPath` — path relatif workspace ke file API workflow JSON ComfyUI untuk audio. Jika kosong, tab Audio akan menunjukkan status `blocked_no_backend` dan job tetap tercatat, tetapi file final tidak dibuat.
- Workflow audio harus mendukung penanda di atas (umumnya `{{prompt}}`, `{{negative_prompt}}`, `{{seed}}`, `{{duration}}`, `{{sample_rate}}`, `{{steps}}`, dan/atau `{{cfg}}`). Jika placeholder tidak terpakai, nilai yang bersangkutan tetap tidak diganti; pastikan node dalam workflow menerima parameter yang relevan.
- File output audio dinamakan berdasarkan ekstensi ComfyUI: `final.mp3`, `final.wav`, `final.flac`, `final.ogg`, atau `final.m4a`.

#### Catatan Fitur
- Tab Audio adalah fitur pembuatan lagu/musik instrumental sesuai workflow ComfyUI. Penulisan lirik hanya teks di chat; autoXai tidak menjamin generated audio memuat lirik kecuali workflow ComfyUI memang dirancang untuk itu.
- Untuk hasil yang lebih kaya (instrumen, BPM, genre), sesuaikan prompt dan workflow ComfyUI; UI menyediakan kontrol dasar, bukan pencarian/penyuntingan korpus musik.
---

## 📦 Instalasi & Uninstall (`.vsix`)

`autoXai` didistribusikan secara pribadi/internal dalam bentuk file `.vsix` yang dirilis melalui **GitHub Releases** (sesuai Git tag `vX.Y.Z`).

> **Catatan penting:** file `.zip` atau source code dari halaman repository **bukan** VSIX dan tidak bisa dipasang langsung. Paket yang dipakai adalah file `.vsix` yang ter-attach pada halaman Releases; workflow otomatis membangunnya saat tag atau release dibuat.

<!-- AUTOXAI_INSTALL:START -->
### Instal melalui VS Code UI
1. Unduh file `autoxai-1.7.2.vsix` dari [halaman Releases tag `v1.7.2`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.7.2).
2. Buka **Extensions** di VS Code (`Ctrl+Shift+X`).
3. Klik menu `...` (kanan atas panel Extensions) → **Install from VSIX...**.
4. Pilih file `autoxai-1.7.2.vsix`.

### Instal / Update melalui Terminal (CLI)
```bash
code --install-extension autoxai-1.7.2.vsix --force
```
<!-- AUTOXAI_INSTALL:END -->

### Uninstall
- Lewat VS Code UI: buka **Extensions** → cari `autoXai` → klik **Uninstall**.
- Lewat Terminal:
  ```bash
  code --uninstall-extension mitracreativeenvironment-oss.autoxai
  ```

---

## 🏷️ Versi, Tag & Riwayat Release

`autoXai` mengikuti **Semantic Versioning (`MAJOR.MINOR.PATCH`)** — versi di `package.json` (`X.Y.Z`), *annotated Git tag* (`vX.Y.Z`), paket rilis (`autoxai-X.Y.Z.vsix`), dan ringkasan di bawah ini disinkronkan otomatis lewat `npm run sync:readme` (dan ikut berjalan saat `npm run package`):

<!-- AUTOXAI_RELEASES:START -->
| Tag / Release | Tanggal | Paket `.vsix` | Ringkasan |
| --- | --- | --- | --- |
| [`v1.7.2`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.7.2) *(terbaru)* | 2026-12-21 | `autoxai-1.7.2.vsix` | Pemasangan ComfyUI otomatis, Pemeriksaan model otomatis |
| [`v1.7.1`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.7.1) | 2026-12-21 | `autoxai-1.7.1.vsix` | Lihat CHANGELOG.md |
| [`v1.7.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.7.0) | 2026-12-21 | `autoxai-1.7.0.vsix` | Paket support media otomatis (`src/media/mediaSupport.ts`, `media/support/`), Perintah manual |
| [`v1.6.1`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.6.1) | 2026-12-21 | `autoxai-1.6.1.vsix` | Lihat CHANGELOG.md |
| [`v1.6.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.6.0) | 2026-12-21 | `autoxai-1.6.0.vsix` | Tab Audio / Musik (`AudioTab.tsx`, `ComfyUiAudioProvider`, pipeline media existing), ComfyUI audio adapter |
| [`v1.5.3`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.5.3) | 2026-12-21 | `autoxai-1.5.3.vsix` | Lihat CHANGELOG.md |
| [`v1.5.2`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.5.2) | 2026-12-21 | `autoxai-1.5.2.vsix` | Auto-detect yang lebih lengkap (`src/config/autoDetect.ts`), Orkestra memakai model spesifik (`src/agents/orchestrator.ts`) |
| [`v1.5.1`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.5.1) | 2026-12-19 | `autoxai-1.5.1.vsix` | Tombol `Aktifkan Semua` & `Nonaktifkan Semua` di Tab Skills (`SkillsTab.tsx`, `SkillManager.setAllActive()`), Smart Prompt Budget Guard (`selectRelevantSkillsForPrompt()`) |
| [`v1.5.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.5.0) | 2026-12-19 | `autoxai-1.5.0.vsix` | Dukungan Video Kondisional — Analisis Video Pendek (`src/chat/videoHandler.ts`), Native Video Adapter (Gemini) |
| [`v1.4.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.4.0) | 2026-12-19 | `autoxai-1.4.0.vsix` | Multi-Agent Orchestrator Mode (`src/agents/roles.ts`, `src/agents/orchestrator.ts`), Riset & Pembaca Referensi URL / GitHub (`src/context/urlReader.ts`, `/research`) |
| [`v1.3.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.3.0) | 2026-12-19 | `autoxai-1.3.0.vsix` | Multimodal Gambar / Screenshot di Chat (`ChatTab.tsx` + 4 Adapter Native), Capability Tags, Role & Smart Conditional Routing (`modelRouter.ts`) |
| [`v1.2.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.2.0) | 2026-12-19 | `autoxai-1.2.0.vsix` | 240 Skill Dasar Bawaan (`assets/default-skills/`), Pencarian, Filter, & Pagination di Tab Skills |
| [`v1.1.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.1.0) | 2026-12-19 | `autoxai-1.1.0.vsix` | Backup & Restore Terenkripsi Khusus `autoXai` (`.axbk`), Jawaban default AI lebih netral & rapi |
| [`v1.0.1`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.0.1) | 2026-12-19 | `autoxai-1.0.1.vsix` | Keandalan chat & diagnostik error |
| [`v1.0.0`](https://github.com/mitracreativeenvironment-oss/autoXai/releases/tag/v1.0.0) | 2026-12-19 | `autoxai-1.0.0.vsix` | Fase 1 — Setup & Fondasi Proyek, Fase 2 — Pengaturan Otomatis API AI & Auto Pindah Model |
<!-- AUTOXAI_RELEASES:END -->

---

## 💻 Pengembangan Lokal

```bash
npm install
npm test         # 70 unit test otomatis (node:test + esbuild)
npm run sync:readme  # sinkronkan versi, tag, & tabel release di README.md
npm run verify   # typecheck (extension + webview), eslint, test, build production
npm run package  # sync README + verify + kemas file autoxai-X.Y.Z.vsix
npm run watch    # mode watch saat coding
```

Catatan pengembang lengkap: [doc/DEVELOPMENT.md](./doc/DEVELOPMENT.md) — termasuk cara menambah provider/model, cara orkestra memilih model, build/rilis VSIX, dan troubleshooting.

Tekan **`F5`** di VS Code pada folder proyek ini untuk membuka *Extension Development Host* dan mencoba panel `autoXai` di Activity Bar maupun Status Bar.

---

## 🔒 Keamanan & Privasi

- **API key & private Deploy Key** tidak pernah disimpan di workspace, `.autoxai/`, memori pekerjaan, `.vscode/settings.json`, maupun dikirim ke endpoint AI.
- **Deploy Key saja** untuk GitHub — tidak meminta/menyimpan PAT atau token OAuth.
- **Isolasi SSH lokal** menggunakan `core.sshCommand` / `GIT_SSH_COMMAND` tanpa menimpa konfigurasi SSH global.
- **Anti-SSRF & sanitasi teks** pada pembaca URL/GitHub (`https://` publik saja), blokir file sensitif (`.env`, `*.pem`, `*.key`, `id_*`, `autoxai_*`, `node_modules/`), dan filter rahasia pada memori.
- **Konfirmasi wajib** sebelum aksi tulis/perubahan kode penting atau `git push`.
- **Backup & Restore terenkripsi (`.axbk`)** menggunakan `AES-256-GCM` + `scrypt` + passphrase pengguna.
- **Tanpa telemetri** — data hanya dikirim ke endpoint AI yang dikonfigurasi pengguna.

---

## 📚 Dokumentasi

- [doc/PLANNING.md](./doc/PLANNING.md) — Dokumen perencanaan lengkap, arsitektur, roadmap, dan log progres.
- [doc/PEMBAGIAN_TUGAS.md](./doc/PEMBAGIAN_TUGAS.md) — Pembagian 11 peran lintas Web/Android/Desktop & 4 aturan koordinasi agent.
- [doc/DEVELOPMENT.md](./doc/DEVELOPMENT.md) — Catatan pengembang: provider/model, orkestra, build/rilis VSIX, troubleshooting.
- [CHANGELOG.md](./CHANGELOG.md) — Catatan perubahan detail tiap versi.
- Repositori: https://github.com/mitracreativeenvironment-oss/autoXai

---

## 📝 Lisensi

Free License by MCY — lihat [LICENSE](./LICENSE).
