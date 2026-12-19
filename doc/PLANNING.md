# autoXai — Planning Document

Dokumen perencanaan, arsitektur, roadmap, dan keputusan teknis untuk pengembangan ekstensi VS Code **autoXai**.

> Untuk ringkasan proyek dan panduan penggunaan, lihat [README.md](../README.md).
>
> **Status:** Rilis **`v1.4.0`** selesai (Multi-Agent Orchestrator 11 peran + Riset URL/GitHub `/research`).

---

## 🎯 Tujuan Proyek

`autoXai` dirancang untuk menyederhanakan dan menjaga kelancaran penggunaan berbagai layanan AI di dalam VS Code melalui lima pilar utama:

1. **Pengaturan Otomatis API AI & Auto Pindah Model**  
   Mengurangi konfigurasi manual dengan manajemen CRUD multi-provider, tombol uji koneksi API, deteksi otomatis, penyimpanan kunci yang aman, serta perpindahan model/provider otomatis ketika terjadi kendala.
2. **AI Chat untuk Pekerjaan**  
   Menyediakan panel chat langsung di sidebar VS Code untuk membantu coding, debugging, review kode, penulisan dokumentasi, dan tugas kerja harian tanpa berpindah aplikasi.
3. **Smart Memory & Internal Scan Workspace**  
   Menjaga konteks tugas aktif sekaligus memperbarui/berpindah memori secara otomatis saat berganti pekerjaan atau proyek. Melalui *internal scan*, `autoXai` memeriksa folder proyek saat ini (memori, skill, dan koneksi GitHub) dan otomatis menyiapkan folder khusus proyek jika belum tersedia.
4. **Skill AI**  
   Mendukung paket instruksi, alur kerja, dan keahlian khusus (*reusable skills*) yang bisa diaktifkan sesuai kebutuhan pekerjaan atau standar proyek.
5. **Koneksi GitHub (Deploy Key Only)**  
   Menghubungkan repositori GitHub secara aman dan terbatas per-repo hanya menggunakan SSH *Deploy Key* (tanpa PAT/OAuth akun penuh), dengan manajemen kunci penuh oleh pengguna.

---

## ✨ Rencana Fitur

### 1. Pengaturan Otomatis API AI
- [ ] **Penyimpanan Aman (`SecretStorage`)** — Menyimpan API key secara terenkripsi menggunakan penyimpanan bawaan VS Code (tidak disimpan sebagai plaintext di `settings.json`).
- [ ] **CRUD Provider AI oleh Pengguna** — Pengguna dapat mengelola daftar provider AI secara penuh dari panel pengaturan:
  - **Create (Tambah)** — Menambahkan provider bawaan maupun custom (mis. OpenAI-compatible, xAI/Grok, Gemini, Anthropic, atau Ollama lokal) dengan nama/label, tipe protokol, Base URL, API key, model default, header kustom opsional, dan timeout.
  - **Read (Lihat)** — Menampilkan daftar provider tersimpan beserta status koneksi terakhir, model aktif, dan urutan prioritas *fallback* (API key tetap tersamarkan).
  - **Update (Ubah)** — Mengedit detail provider, mengganti API key/model default, mengatur urutan prioritas, atau mengaktifkan/menonaktifkan provider.
  - **Delete (Hapus)** — Menghapus profil provider (dengan konfirmasi) sekaligus membersihkan API key terkait dari `SecretStorage` dan memperbarui *fallback chain* otomatis.
- [ ] **Tombol Test Koneksi API** — Tersedia langsung pada form tambah/edit maupun di setiap baris daftar provider:
  - Menguji jangkauan endpoint dan validitas API key dalam satu klik.
  - Menampilkan status jelas (*Terhubung* / *Gagal*), waktu respons (*latency* dalam `ms`), dan alasan error yang mudah dipahami (mis. key tidak valid `401`, kuota habis/rate limit `429`, timeout, atau endpoint salah).
  - Opsional sekaligus mengambil dan menyegarkan daftar model yang tersedia (*auto-fetch model*) saat koneksi berhasil.
- [ ] **Auto-Detect & Quick Setup** — Mendeteksi konfigurasi yang tersedia (environment variable / profil tersimpan) dan menyediakan wizard pengaturan satu klik lewat Command Palette.
- [ ] **Preset Konfigurasi** — Menyimpan profil pengaturan (mis. *Kerja*, *Lokal*, *Cepat*, *Analisis*) agar mudah berpindah.
- [ ] **Auto Pindah Model (Failover / Fallback)** — Otomatis berpindah ke model/provider cadangan ketika model utama mengalami kendala:
  - Deteksi error seperti rate limit (`429`), kuota habis, server error (`5xx`), timeout, model tidak tersedia, atau koneksi terputus.
  - **Rantai Prioritas (Fallback Chain)** yang dapat diatur pengguna (mis. `Model Utama → Cadangan 1 → Cadangan 2 → Model Lokal`).
  - **Cooldown & Pemulihan Otomatis** — Menandai sementara model yang sedang bermasalah agar tidak terus dicoba berulang kali, lalu kembali ke model utama setelah jeda cooldown berakhir.
  - **Transparansi di UI** — Menampilkan notifikasi/badge jelas saat model berpindah (beserta alasan perpindahan) dan opsi untuk mengunci model secara manual bila diinginkan.
  - **Riwayat Kegagalan Ringkas** — Log lokal non-sensitif untuk membantu diagnosis kenapa model sering gagal.
- [ ] **Indikator Status Bar** — Menampilkan provider/model aktif, status koneksi, serta penanda jika sedang berada dalam mode *fallback*.

### 2. AI Chat untuk Pekerjaan
- [ ] **Panel Chat di Sidebar / Activity Bar** — Antarmuka Webview yang ringan dan mengikuti tema terang/gelap VS Code.
- [ ] **Streaming Response** — Menampilkan jawaban secara bertahap real-time agar terasa responsif (serta dukungan lanjut/ulang otomatis jika terputus saat failover).
- [ ] **Konteks Kode Otomatis** — Melampirkan teks yang sedang diseleksi, file aktif, atau konteks tambahan sesuai kebutuhan pengguna.
- [ ] **Aksi Cepat pada Blok Kode** — Tombol *Copy*, *Insert ke Cursor*, dan *Replace Selection* langsung dari jawaban AI.
- [ ] **Riwayat Percakapan** — Membuat sesi chat baru, mengganti judul/menghapus sesi, dan menyimpan riwayat secara lokal.
- [ ] **Quick Actions / Mode Kerja** — Perintah singkat lewat context menu atau slash command (mis. `/explain`, `/refactor`, `/fix`, `/test`, `/doc`).
- [ ] **Dukungan Referensi File (`@file`)** *(lanjutan)* — Menyebut file tertentu di workspace sebagai konteks percakapan.

### 3. Smart Memory & Internal Scan Workspace
- [ ] **Konteks Tugas Per-Proyek (Smart Memory)** — Menyimpan informasi pekerjaan yang sedang berlangsung (judul tugas, tujuan, daftar langkah/progres, keputusan teknis, dan file terkait) secara terpisah untuk tiap proyek/folder.
- [ ] **Auto-Update Saat Berganti Pekerjaan / Proyek** — Otomatis mendeteksi perubahan pekerjaan maupun perpindahan folder/workspace agar memori selalu relevan dan konteks antar proyek tidak tercampur.
- [ ] **Internal Scan Folder Pekerjaan Saat Ini** — Memindai otomatis saat workspace dibuka (maupun saat perintah *Rescan* dijalankan) untuk memeriksa tiga komponen utama proyek:
  1. **Memory** — Apakah file memori pekerjaan & riwayat ringkasan proyek sudah tersedia.
  2. **Skill** — Skill AI apa saja yang tersedia dan aktif digunakan pada proyek tersebut.
  3. **GitHub** — Metadata repositori GitHub / referensi Deploy Key yang terhubung ke proyek tersebut (hanya metadata aman, **tanpa** private key).
- [ ] **Auto-Buat Folder Khusus Proyek (`.autoxai/`)** — Jika hasil *internal scan* mendeteksi folder atau file belum ada, `autoXai` otomatis membuat struktur folder khusus di dalam folder pekerjaan saat ini:
  ```text
  <folder-proyek>/
  └── .autoxai/
      ├── memory/
      │   ├── memory.md        # Memori utama & ringkasan proyek
      │   └── active-task.md   # Konteks pekerjaan yang sedang berlangsung
      ├── skills/              # Daftar/file skill AI yang dipakai proyek ini
      └── github.json          # Metadata koneksi GitHub (URL repo, label/ID key, fingerprint)
  ```
- [ ] **Ringkasan Otomatis Percakapan** — Meringkas sesi panjang agar konteks pekerjaan tetap terjaga tanpa melebihi batas token atau membuat biaya membengkak.
- [ ] **Kontinuitas Lintas Sesi & Model** — Ketika berpindah sesi chat, membuka ulang VS Code, atau saat *auto pindah model* terjadi, ringkasan memori tetap disuntikkan sehingga model pengganti langsung memahami progres kerja.
- [ ] **Panel / Tampilan Manajemen Memori** — Pengguna bisa melihat, mengedit, menyematkan (*pin*), memicu *update/rescan*, mengekspor, atau menghapus item memori kapan saja.
- [ ] **Filter Privasi, `.gitignore` & Kontrol Aktif/Nonaktif** — Tombol cepat untuk menjeda memori (*pause*), secara default otomatis menambahkan `.autoxai/memory/` ke `.gitignore` (pribadi), serta pencegahan otomatis agar data sensitif (API key, token, private key) tidak pernah tersimpan di dalam folder `.autoxai/`.

### 4. Skill AI (*Reusable Skills*)
- [ ] **Perpustakaan Skill** — Menyimpan dan mengelola kumpulan instruksi khusus / *workflow* kerja (mis. *Code Review*, *Bug Hunter*, *Unit Test Writer*, *API Designer*, *Commit & PR Writer*).
- [ ] **Aktivasi Manual & Multi-Skill** — Memilih skill aktif lewat dropdown di panel chat atau perintah `/skill <nama>`, termasuk menggabungkan lebih dari satu skill bila relevan.
- [ ] **Skill Global & Per-Workspace** — Mendukung skill pribadi yang berlaku di semua proyek serta skill khusus repositori (mis. di folder `.autoxai/skills/`) yang mengikuti standar tim.
- [ ] **Saran Skill Otomatis** *(lanjutan)* — Menyarankan skill yang cocok berdasarkan jenis file, perintah, atau kata kunci pada permintaan pengguna.
- [ ] **Format Sederhana & Portabel** — Berbasis file Markdown terstruktur (nama, deskripsi, aturan/prompt, contoh) agar mudah dibuat, dibagikan, dan di-version-control.
- [ ] **Skill Builder Sederhana** — Form/wizard di VS Code untuk membuat, mengedit, duplikasi, atau mengimpor skill baru.

### 5. Koneksi GitHub (Deploy Key Only)
- [ ] **Deploy Key Saja (Tanpa PAT / OAuth)** — Autentikasi ke GitHub murni menggunakan SSH *Deploy Key* yang terikat ke masing-masing repositori sehingga akses tetap terbatas (prinsip *least privilege*).
- [ ] **Manajemen Kunci Penuh oleh Pengguna** — Wizard & panel kelola deploy key:
  - **Buat Kunci Baru** (`ed25519` sebagai default) beserta opsi *passphrase* (disimpan aman di `SecretStorage`).
  - **Impor Kunci yang Sudah Ada** — Mendaftarkan path file private key lokal untuk repositori tertentu.
  - **Salin Public Key** — Tombol satu klik untuk menyalin public key beserta panduan singkat menempelkannya di *GitHub Repo → Settings → Deploy keys*.
  - **Ganti / Rotasi Kunci (*Rotate Key*)** — Membuat pasangan kunci baru, menguji koneksi baru, lalu menghapus referensi kunci lama.
  - **Putuskan / Hapus Kunci** — Menonaktifkan koneksi atau menghapus kunci yang dikelola `autoXai` dengan konfirmasi pengguna.
- [ ] **Mapping Per-Repositori & Info Status** — Menyimpan daftar koneksi repo (URL SSH `git@github.com:owner/repo.git`, nama/label kunci, fingerprint SHA-256, mode *read-only* / *read-write*, dan waktu uji terakhir).
- [ ] **Uji Koneksi Otomatis** — Mengecek akses repo melalui koneksi SSH (`git ls-remote` / uji handshake SSH) tanpa mengubah isi repositori.
- [ ] **Isolasi Konfigurasi Git** — Menggunakan `GIT_SSH_COMMAND` atau konfigurasi lokal repo (`core.sshCommand`) sehingga tidak menimpa konfigurasi SSH global pengguna.
- [ ] **Operasi Git Berbasis Deploy Key** — Mendukung `clone`, `fetch`, `pull`, serta `push` (jika *Allow write access* diaktifkan di GitHub) dengan **konfirmasi wajib** dari pengguna sebelum setiap aksi tulis/`push`.

---

## 🛠️ Rencana Teknologi & Arsitektur

| Komponen | Rencana Pilihan | Catatan |
| --- | --- | --- |
| Platform | VS Code Extension API | Target VS Code terbaru yang umum digunakan |
| Bahasa | TypeScript | Type-safe & standar ekosistem VS Code |
| Bundler | `esbuild` *(usulan)* | Build cepat dan ukuran bundle kecil |
| UI Webview | React + TypeScript + CSS tema VS Code (`--vscode-*`) | Di-bundle dengan `esbuild`, otomatis selaras tema terang/gelap/high contrast |
| Penyimpanan Key | `context.secrets` (`SecretStorage`) + `~/.ssh/autoxai_*` berizin ketat | API key & passphrase terenkripsi; private key Deploy Key di luar workspace |
| Penyimpanan Data | `globalState` / `workspaceState` (opsional file `.autoxai/`) | Preferensi, riwayat chat, memori pekerjaan, skill, & metadata repo |
| Klien API | Native `fetch` + SSE streaming | Ringan, mudah kontrol timeout & failover per request |
| Integrasi GitHub | OpenSSH (`ssh-keygen`/`ssh`) + Git CLI | Koneksi Deploy Key terisolasi via `GIT_SSH_COMMAND` / `core.sshCommand` |
| Testing | VS Code Test CLI / Vitest *(usulan)* | Unit test logic (termasuk failover/memori/skill) + uji integrasi |

### Alur Kerja Singkat

```text
Pengguna (Sidebar Chat / Command Palette / Status Bar)
        │
        ▼
  autoXai Extension Host
  ├── ApiConfigManager     ──► SecretStorage (API Key) & Preset Profil
  ├── ProviderRegistry     ──► Validasi, Auto-Fetch Model, Adapter API
  ├── ModelFailoverManager ──► Fallback Chain, Deteksi Kendala, Cooldown
  ├── ChatController       ──► Riwayat Sesi & Streaming Response
  ├── TaskMemoryStore        ──► Smart Memory, Auto-Update Tugas/Proyek & Ringkasan
  ├── WorkspaceScanner       ──► Internal Scan (.autoxai/: memory, skills, github) & Auto-Init
  ├── SkillManager           ──► Loader, Matcher & Aktivasi Skill AI
  ├── GitHubDeployKeyManager ──► Generate/Import/Rotate/Test Deploy Key per Repo
  └── WorkspaceContext       ──► Seleksi Kode, File Aktif, Aksi Editor
        │
        ├──► Provider AI (Utama ──► Cadangan ──► Lokal)
        ├──► Folder Proyek (.autoxai/: memory/, skills/, github.json)
        └──► GitHub SSH (Deploy Key Only)
```

---

## 📁 Rencana Struktur Proyek

```text
autoXai/
├── .vscode/
│   ├── launch.json           # Konfigurasi Extension Development Host (F5)
│   └── tasks.json            # Task build & watch
├── .gitignore                # Mengabaikan node_modules/, dist/, *.vsix, .autoxai/memory/
├── .vscodeignore             # Daftar pengecualian saat packaging .vsix
├── package.json              # Manifest ekstensi (commands, views, settings)
├── package-lock.json         # Lockfile dependensi npm
├── tsconfig.json             # Konfigurasi TypeScript (Extension Host)
├── tsconfig.webview.json     # Konfigurasi TypeScript (Webview React)
├── esbuild.js                # Script bundling dual-target (extension + webview)
├── eslint.config.mjs         # Konfigurasi ESLint 9 flat config
├── README.md                 # Ringkasan produk, instalasi, & panduan pengguna
├── CHANGELOG.md              # Catatan perubahan tiap versi rilis
├── doc/
│   └── PLANNING.md           # Dokumen perencanaan, arsitektur, & roadmap
├── media/
│   └── autoxai-icon.svg      # Ikon monokrom Activity Bar autoXai
└── src/
    ├── extension.ts          # Entry point (activate / deactivate)
    ├── shared/
    │   └── protocol.ts       # Kontrak pesan bertipe Extension Host ↔ Webview
    ├── commands/             # Command Palette (Open Panel, Quick Menu, Rescan)
    ├── config/               # ApiConfigManager, SecretStorage, auto-detect, preset (Fase 2)
    ├── providers/            # Adapter provider AI, auto-fetch model, & failover (Fase 2)
    ├── chat/                 # Controller percakapan, riwayat, & streaming (Fase 3)
    ├── memory/               # Smart memory, auto-update antar tugas/proyek (Fase 4)
    ├── scanner/              # Internal scan folder pekerjaan & auto-init .autoxai/ (Fase 4)
    ├── skills/               # Registry, parser Markdown skill, & aktivasi skill (Fase 4)
    ├── github/               # Deploy Key manager per-repo (Fase 5)
    ├── context/              # Pengambil konteks editor (Fase 6)
    ├── ui/                   # Status bar item & MainViewProvider (Webview CSP nonce)
    └── webview/              # Frontend Webview (React + TypeScript: Chat, Provider, Memory, Skill, GitHub)
```

---

## 🗺️ Roadmap Pengembangan

### Fase 1 — Setup & Fondasi Proyek
- [x] Inisialisasi proyek ekstensi VS Code (`package.json`, TypeScript dual-config, `esbuild` dual-target, ESLint 9, `.gitignore`, `.vscodeignore`, `CHANGELOG.md`)
- [x] Daftarkan Activity Bar container, ikon `media/autoxai-icon.svg`, view Webview (`autoxai.mainView`), Status Bar item, dan command dasar (`Open Panel`, `Show Quick Menu`, `Rescan Workspace`)
- [x] Buat shell Webview React + TypeScript bertema `--vscode-*` dengan 5 tab (`Chat`, `Providers`, `Memory`, `Skills`, `GitHub`), CSP berbasis nonce, dan jembatan `postMessage` bertipe (`src/shared/protocol.ts`)
- [x] Verifikasi `npm run verify` (`tsc --noEmit` extension + webview, `eslint`, dan `esbuild --production`) lulus tanpa error/warning
- [x] Siapkan konfigurasi *Extension Development Host* (`.vscode/launch.json` & `.vscode/tasks.json`)
- [ ] Pastikan ekstensi berjalan mulus di *Extension Development Host* (`F5`) *(siap diuji manual oleh pengguna)*

### Fase 2 — Pengaturan Otomatis API AI & Auto Pindah Model (MVP)
- [x] Implementasi `ApiConfigManager` berbasis `SecretStorage`
- [x] UI & perintah **CRUD Provider AI** (tambah, lihat, edit, hapus, aktif/nonaktif) dengan adapter native untuk **OpenAI-compatible (termasuk xAI/Grok), Gemini, Anthropic, dan Ollama**
- [x] Tombol **Test Koneksi API** (status berhasil/gagal, latency `ms`, pesan error jelas) & auto-fetch daftar model
- [x] Wizard *Quick Setup* untuk deteksi awal konfigurasi (env var / `.env` / Ollama lokal)
- [x] Implementasi `ModelFailoverManager` (fallback chain, deteksi `429`/`5xx`/timeout, cooldown, notifikasi)
- [x] Perpindahan profil/model cepat dari Status Bar dan Command Palette

### Fase 3 — AI Chat (MVP)
- [x] Bangun Webview panel AI Chat yang mengikuti tema VS Code
- [x] Hubungkan Webview ke Extension Host melalui `postMessage`
- [x] Implementasi streaming response (`SSE` / `NDJSON` di 4 adapter native) + integrasi failover saat request gagal (beserta tombol *Hentikan*)
- [x] Rendering Markdown aman & blok kode + tombol aksi cepat (*Copy*, *Insert*, *Replace* dengan konfirmasi modal)
- [x] Penyimpanan riwayat percakapan lokal per-workspace & tombol *New Chat* / pindah / hapus sesi

### Fase 4 — Smart Memory, Internal Scan & Skill AI
- [x] Implementasi `WorkspaceScanner` untuk memindai folder pekerjaan saat ini (cek memory, skill, & koneksi GitHub)
- [x] Auto-init folder khusus `.autoxai/` (`memory/`, `skills/`, `github.json`) secara otomatis bila belum ada & masukkan `.autoxai/memory/` ke `.gitignore` secara default
- [x] Implementasi `TaskMemoryStore` (memori aktif, auto-update saat ganti tugas/proyek, isolasi per-proyek, sanitasi rahasia)
- [x] Ringkasan otomatis percakapan panjang (**Ringkas Chat → Memori**) & injeksi konteks memori saat lanjut sesi / pindah model
- [x] UI manajemen memori (lihat, edit, pin, rescan, pause, reset, buka file di editor)
- [x] Implementasi `SkillManager` berbasis file Markdown (`SKILL.md` / `*.md`, skill global & `.autoxai/skills/`)
- [x] UI pemilihan skill (multi-skill), perintah `/skill <nama>` di chat, dan wizard buat/edit skill
- [x] Saran skill otomatis berdasarkan konteks bahasa file aktif

### Fase 5 — Koneksi GitHub (Deploy Key Only)
- [x] Implementasi `GitHubDeployKeyManager` (generate `ed25519` di `~/.ssh/autoxai_*`, impor kunci, pindai `~/.ssh/`, hapus, rotasi, passphrase opsional di `SecretStorage`)
- [x] Panel / perintah kelola Deploy Key per-repositori (fingerprint, status, salin public key, buka GitHub Deploy Keys, ubah mapping, terapkan ke repo)
- [x] Uji koneksi otomatis (`git ls-remote` dengan verifikasi host key SSH ketat)
- [x] Isolasi SSH via `GIT_SSH_COMMAND` / `core.sshCommand` tanpa mengubah config global
- [x] Operasi Git dasar berbasis Deploy Key (`clone`/`fetch`/`pull` & `push` dengan konfirmasi modal wajib)

### Fase 6 — Produktivitas Kerja Lanjutan
- [x] Lampirkan konteks seleksi kode / file aktif secara otomatis (dengan pemblokiran otomatis file sensitif seperti `.env` / private key)
- [x] Tambah Quick Actions (`/explain`, `/refactor`, `/fix`, `/test`, `/doc`) & submenu klik kanan editor (`autoXai`)
- [x] Dukungan `@file` dari workspace (autocomplete, batas ukuran, sanitasi rahasia, blokir traversal & file sensitif)
- [x] Statistik ringan & riwayat kejadian failover untuk optimasi urutan model (dengan tombol *Reset*)

### Fase 7 — Pengujian, Keamanan & Rilis
- [x] Audit keamanan (CSP Webview nonce ketat, Markdown pure React tanpa `dangerouslySetInnerHTML`, filter rahasia di memori, izin `0o600` POSIX private key, verifikasi host key SSH ketat, `execFile` tanpa shell injection)
- [x] Automated unit test (`npm test`, 13/13 lulus: sanitasi memori, Quick Actions, klasifikasi error HTTP & cooldown, URL GitHub SSH, file sensitif)
- [ ] Uji manual menyeluruh lintas OS (Windows/macOS/Linux) untuk failover & Deploy Key GitHub *(Windows lokal siap diuji via `F5` / `.vsix`)*
- [x] Packaging menjadi file `autoxai-1.0.0.vsix` (pemakaian pribadi/internal) beserta panduan instal & uninstall mandiri (`Install from VSIX` / `code --install-extension` & `code --uninstall-extension`)
- [x] Pembuatan Git tag (`v1.0.0`) dan catatan rilis di `CHANGELOG.md` *(lampiran `.vsix` siap diunggah ke GitHub Releases)*

---

## 🏷️ Sistem Versi, Tag & Release

`autoXai` menggunakan **Semantic Versioning (`MAJOR.MINOR.PATCH`)** agar setiap rilis mudah dilacak, diinstal ulang, atau di-*rollback*.

### Format Versi & Git Tag
- **Versi di `package.json`:** `X.Y.Z` (mis. `0.1.0`, `0.2.0`, `1.0.0`)
- **Git Tag (annotated):** `vX.Y.Z` (mis. `v0.1.0`), atau pre-release bila diperlukan (`v0.1.0-beta.1`)
- **Artefak `.vsix`:** `autoxai-X.Y.Z.vsix` (selalu selaras dengan `package.json` dan Git tag)

| Bagian | Kapan Dinaikkan | Contoh |
| --- | --- | --- |
| `MAJOR` | Perubahan besar / *breaking change* (mis. format `.autoxai/` atau skema config berubah drastis) | `v1.0.0` → `v2.0.0` |
| `MINOR` | Penambahan fitur baru yang kompatibel dengan versi sebelumnya | `v0.1.0` → `v0.2.0` |
| `PATCH` | Perbaikan bug, penyesuaian keamanan, atau penyempurnaan kecil | `v0.2.0` → `v0.2.1` |

### Alur Rilis (Tag → Release `.vsix`)
1. Pastikan seluruh perubahan fitur/perbaikan sudah diuji dan *build* bersih.
2. Perbarui `"version"` di `package.json` dan tambahkan ringkasan perubahan di `CHANGELOG.md`.
3. Build dan kemas file `.vsix` (`autoxai-X.Y.Z.vsix`).
4. Buat commit rilis dan *annotated tag*:
   ```bash
   git tag -a v0.1.0 -m "Release v0.1.0"
   git push origin main --tags
   ```
5. Buat **Release** sesuai tag tersebut (mis. di GitHub Releases atau arsip rilis internal) berisi *release notes* dan lampiran file `.vsix` agar siap diinstal/uninstall mandiri (`code --install-extension autoxai-X.Y.Z.vsix`).

### Target Milestone Versi Awal
| Versi / Tag | Cakupan Utama |
| --- | --- |
| `v0.1.0` | Fondasi proyek, CRUD Provider AI (4 adapter native) + Test Koneksi, Auto Pindah Model, & AI Chat MVP (Fase 1–3) |
| `v0.2.0` | Smart Memory, Internal Scan (`.autoxai/`), & Skill AI Markdown (Fase 4) |
| `v0.3.0` | Koneksi GitHub Deploy Key Only (`~/.ssh/autoxai_*` + `read/write` konfirmasi) (Fase 5) |
| `v0.4.0` | Produktivitas kerja lanjutan: konteks otomatis, quick actions, `@file`, statistik failover (Fase 6) |
| `v1.0.0` | Rilis stabil setelah audit keamanan & pengujian lintas OS (Fase 7) |
| `v1.1.0` | Jawaban default bersih + **Backup & Restore Terenkripsi (`.axbk`)** |
| `v1.2.0` | **240 Skill Dasar Bawaan** (`assets/default-skills/`) + pencarian/filter/pagination di tab `Skills` |
| `v1.3.0` | **Multimodal Gambar/Screenshot** + **Capability Tags & Smart Conditional Routing** |
| `v1.4.0` | **Multi-Agent Orchestrator Mode** (1 orkestrator + worker spesialis paralel/berurutan) |
| `v1.5.0` | **Dukungan Video Kondisional** (Gemini native video + fallback potongan frame gambar) |

---

## 🚀 Roadmap Lanjutan — Multi-Model, Multimodal & Multi-Agent Kondisional

> Pembagian kerja detail **11 peran** (**Arsitek & Skema Data**, **Riset & Referensi**, **Tampilan/UI-UX**, **Animasi & Motion**, **Frontend**, **Backend**, **API Koneksi**, **Security**, **Error/Bug & QA**, **Tester**, dan **DevOps/Rilis**) + **4 aturan koordinasi antar agent** (lintas **Web**, **Android/Mobile**, & **Desktop**) tersimpan di [PEMBAGIAN_TUGAS.md](./PEMBAGIAN_TUGAS.md).

Tujuan pengembangan berikutnya adalah membuat seluruh model aktif yang terdaftar di `autoXai` bekerja **sesuai kemampuannya secara kondisional** — ringan & cepat untuk chat biasa, dan saling berkolaborasi lewat **1 model orkestrator** saat menangani pekerjaan kompleks (teks, kode, gambar/screenshot, hingga video).

### Prinsip Desain Utama
- **Kondisional (hemat token & tetap cepat):** chat ringan cukup memakai 1 model `text`, tidak otomatis memanggil semua agent.
- **Berbasis Kemampuan (*Capability-Aware*):** failover & routing hanya memilih model yang memang memiliki kemampuan sesuai input (mis. pesan bergambar tidak dikirim ke model teks-saja seperti `qwen3:8b`).
- **Transparan & Terkontrol:** pengguna dapat memilih mode (`Single` / `Auto` / `Multi-Agent`) dan mengedit label kemampuan maupun peran tiap provider/model secara manual.

### Tahap A — `v1.3.0`: Multimodal Gambar/Screenshot & Smart Conditional Routing
- [x] **Capability Tags & Role per Provider/Model (`src/shared/providers.ts`, `ApiConfigManager`, `ProvidersTab.tsx`)**
  - Tambah field `capabilities`: `text`, `code`, `vision`, `video`, `reasoning` (default otomatis dari preset/nama model + bisa diedit manual).
  - Tambah field `role`: `orchestrator` atau `worker` (plus opsi `preferFast`).
  - Tampilkan badge capability di kartu provider tab `Providers`.
- [x] **Input Gambar/Screenshot di Chat (`ChatTab.tsx`, `protocol.ts`, `chat.ts`)**
  - Paste langsung dari clipboard (`Ctrl+V`, mis. hasil `Win+Shift+S`).
  - Drag-and-drop file gambar & tombol **📎 Lampirkan Gambar** (`png`, `jpg`, `webp`, `gif`).
  - Preview thumbnail sebelum kirim + tombol hapus `×` + batas ukuran/kompresi otomatis agar tetap ringan di riwayat chat.
- [x] **Dukungan Multimodal di Ke-4 Adapter Native**
  - `openai-compatible` (xAI/Grok, OpenAI, OpenRouter, BangunWeb Router, dll.) → `content: [{ type: 'text' }, { type: 'image_url' }]`.
  - `gemini` → `parts: [{ text }, { inlineData: { mimeType, data } }]`.
  - `anthropic` → `content: [{ type: 'image', source: { type: 'base64', ... } }, { type: 'text' }]`.
  - `ollama` → field `images: [base64]` di `/api/chat`.
- [x] **Smart Conditional Router (`src/providers/modelRouter.ts`)**
  - Chat umum → model `text` (prioritas cepat/hemat).
  - Tugas coding (`/fix`, `/refactor`, `/test`, `/doc`, `@file`, blok kode) → model `code`.
  - Ada lampiran gambar/screenshot → wajib model `vision` (lewati model teks-saja; tampilkan pesan jelas jika belum ada model `vision` aktif).
  - Terintegrasi dengan `ModelFailoverManager` sehingga saat failover tetap memprioritaskan cadangan **berkemampuan sama**.
- [x] **Quick Action `/ui-review`**
  - Prompt khusus review tampilan UI dari screenshot lintas platform (**Web, Android/Mobile, maupun Aplikasi Komputer/Desktop** — alignment, spacing, kontras, tipografi, responsivitas) + usulan perbaikan sesuai stack proyek.
- [x] **Unit Test**
  - Test routing kondisional (`text`/`code`/`vision`/`video`), filter failover berbasis capability, dan validasi lampiran gambar.

### Tahap B — `v1.4.0`: Multi-Agent Orchestrator Mode
- [x] **Mode Eksekusi di Chat (`Single` / `Auto` / `Multi-Agent`)**
  - `Single`: selalu pakai 1 model aktif seperti sebelumnya.
  - `Auto`: pakai 1 model terbaik sesuai capability; otomatis menawarkan/menjalankan orkestrator saat tugas terdeteksi kompleks.
  - `Multi-Agent` (atau perintah `/team <tugas>`): selalu aktifkan tim model terdaftar yang relevan.
- [x] **Engine Orkestrator (`src/agents/orchestrator.ts`)**
  - **Tahap 1 — Planner (Orchestrator):** 1 model berlabel `orchestrator` memecah tugas kompleks menjadi daftar sub-tugas terstruktur (maks. 2–5 sub-tugas) lengkap dengan target capability tiap sub-tugas.
  - **Tahap 2 — Workers (Saling Membantu):** menjalankan worker aktif yang cocok secara paralel/berurutan (mis. *Worker Vision* analisa screenshot → *Worker Code* tulis perbaikan → *Worker Review* audit bug/keamanan).
  - **Tahap 3 — Synthesizer (Orchestrator):** menggabungkan seluruh hasil worker menjadi satu jawaban akhir yang rapi, konsisten, dan siap pakai (tetap menjaga aturan jawaban default bersih).
- [x] **Transparansi & Kontrol Pengguna di UI (`ChatTab.tsx`)**
  - Panel lipat `<details>` **"Proses Tim Agent"** agar pengguna bisa meninjau siapa mengerjakan sub-tugas apa tanpa mengganggu jawaban utama.
  - Batas keamanan & efisiensi: batas jumlah sub-tugas/putaran, timeout per worker, dan tombol **Hentikan** yang membatalkan seluruh worker aktif sekaligus.
  - Fallback aman: jika hanya ada 1 model aktif, otomatis berjalan dalam mode `Single`.
- [x] **Unit Test**
  - Test parser rencana sub-tugas JSON, penugasan worker berbasis capability, penanganan gagal parsial 1 worker, dan pembatalan paralel.

### Tahap C — `v1.5.0`: Dukungan Video Kondisional
- [x] **Input & Validasi Video di Chat**
  - Lampirkan file video pendek (`mp4`, `webm`, `mov`) dengan batas ukuran & durasi yang aman.
- [x] **Native Video Provider (`video` capability)**
  - Implementasi dukungan analisis video pada adapter **Gemini** (endpoint multimodal native yang mendukung video).
- [x] **Fallback Potongan Frame untuk Model `vision`-only** *(opsional bila `ffmpeg` tersedia di OS)*
  - Ekstrak beberapa keyframe penting menjadi gambar → teruskan ke model `vision`.
  - Jika belum ada model `video` maupun `ffmpeg`, tampilkan panduan jelas tanpa mengirim payload yang gagal.

---

## 🔒 Prinsip Keamanan

- **API key & private Deploy Key tidak pernah ditulis ke source code, memori pekerjaan, `.vscode/settings.json`, atau dikirim ke endpoint AI.**
- **Koneksi GitHub hanya memakai Deploy Key** — tidak meminta atau menyimpan Personal Access Token (PAT) maupun token OAuth akun GitHub penuh.
- **Izin file & verifikasi host SSH ketat** — private key disimpan di luar folder workspace dengan izin file terbatas (hanya pemilik akun OS), serta mempertahankan verifikasi host key SSH (mis. `known_hosts` GitHub) secara default.
- **Webview menggunakan Content Security Policy (CSP) ketat** dan sanitasi output Markdown sebelum dirender.
- **Konfirmasi pengguna** sebelum mengubah file di workspace (mis. *Apply/Replace*), menjalankan `git push` (jika *read-write*), atau mengirim konten file sensitif seperti `.env`.
- **Folder `.autoxai/` hanya berisi metadata & konteks non-sensitif** — `github.json` hanya menyimpan URL repo, label/ID referensi kunci, dan fingerprint SHA-256 (bukan private key atau passphrase).
- **Memori & Skill dari workspace bersifat transparan** — pengguna dapat meninjau isi memori dan skill lokal (`.autoxai/`) sebelum disuntikkan ke prompt, termasuk mencegah injeksi instruksi yang tidak diinginkan dari repo asing.
- **Folder `.autoxai/` dibuat otomatis dengan pengaturan opsional** — secara default langsung dibuat di setiap proyek yang dibuka (berisi metadata/template non-sensitif), dan pengguna dapat menonaktifkan atau memasukkannya ke `.gitignore` lewat pengaturan bila perlu.
- **Tidak mengirim telemetri** atau data workspace ke luar selain ke endpoint AI yang dikonfigurasi pengguna (termasuk saat failover hanya berpindah ke provider yang sudah diizinkan pengguna).

---

## ✅ Keputusan yang Sudah Ditetapkan

- **Perilaku auto pindah model** — langsung pindah otomatis ke model/provider cadangan lalu tampilkan notifikasi (beserta alasan perpindahan).
- **Perilaku auto-buat folder `.autoxai/`** — langsung dibuat otomatis di setiap proyek yang dibuka (tanpa prompt izin awal).
- **Target penggunaan & rilis** — pemakaian pribadi/internal berbasis file `.vsix` yang dapat diinstal dan di-uninstall sendiri oleh pengguna.
- **Cakupan pengaturan otomatis API AI** — khusus internal `autoXai` (auto-detect `.env`/env var, CRUD provider, test koneksi, auto-fetch model, dan auto pindah model/failover) tanpa mengubah konfigurasi ekstensi/aplikasi lain.
- **Provider AI v0.1** — langsung mendukung adapter native untuk **OpenAI-compatible (termasuk xAI/Grok, OpenAI, dll.), Gemini, Anthropic, dan Ollama** sejak versi pertama.
- **Status Git untuk `.autoxai/memory/`** — default-nya otomatis dimasukkan ke `.gitignore` (pribadi).
- **Format Skill AI** — menggunakan file Markdown dengan metadata/frontmatter YAML (`SKILL.md` atau `.autoxai/skills/*.md`) agar mudah dibaca, diedit, dibagikan, dan kompatibel dengan standar skill yang umum.
- **Deploy Key GitHub** — private key disimpan di `~/.ssh/` dengan prefix `autoxai_*` (aman meski ekstensi di-uninstall/install ulang dan tidak mengganggu kunci SSH lain), serta mendukung `read/fetch/pull` dan **`write/push` dengan konfirmasi wajib**.
- **UI Webview** — menggunakan **React + TypeScript** dengan CSS variabel tema VS Code (`--vscode-*`), di-bundle dengan `esbuild` agar rapi untuk multi-panel dan tetap ringan.
- **Sistem versi, tag & release** — menggunakan **Semantic Versioning (`X.Y.Z`)** dengan *annotated Git tag* (`vX.Y.Z`), `CHANGELOG.md`, dan **Release** berisi lampiran file `.vsix` (`autoxai-X.Y.Z.vsix`).

---

## 📌 Log Progres

### 2026-12-19
- **Perencanaan selesai**: 5 pilar fitur, arsitektur, keamanan, sistem versi (`X.Y.Z`, annotated tag, Release `.vsix`), dan seluruh keputusan teknis dikunci.
- **Koneksi GitHub (Deploy Key Only)**: dibuat key `ed25519` di `~/.ssh/autoxai_ed25519`, terpasang di GitHub dengan label `Rumah` (*Read/write*, fingerprint `SHA256:GuIjkv3BsU76e/Vv3O/S+htPRU8F6SxrcOibj+WFwxE`), `core.sshCommand` lokal terkonfigurasi (`-o IdentitiesOnly=yes`), dan koneksi terverifikasi.
- **Dokumentasi dipisahkan & dipush**: `README.md` khusus produk/instalasi dan `doc/PLANNING.md` khusus perencanaan (commit awal `aed9ad8` di branch `main`).
- **Fase 1 selesai**: seluruh konfigurasi, struktur `src/`, ikon SVG, Extension Host, dan Webview React + TypeScript selesai dibuat. `npm run verify` lulus tanpa error/warning dengan hasil bundle produksi:
  - `dist/extension.js` (`5.8 KB`)
  - `dist/webview.css` (`3.3 KB`)
  - `dist/webview.js` (`227.9 KB`)
- **Langkah berikutnya**: uji manual lewat `F5` (opsional), lalu mulai **Fase 2 — CRUD Provider AI, Test Koneksi API, 4 adapter native, dan `ModelFailoverManager`**.
- **Fase 2 selesai**: `ApiConfigManager` (`SecretStorage`), `autoDetect` (env var, `.env` read-only, Ollama lokal), 4 adapter native (`openai-compatible`, `gemini`, `anthropic`, `ollama`), `ModelFailoverManager` (fallback chain, cooldown, notifikasi otomatis, log non-sensitif), command cepat Status Bar/Palette, dan tab Webview **Providers** (CRUD + Test Koneksi + Quick Setup). `npm run verify` lulus tanpa error/warning.
- **Langkah berikutnya**: uji manual CRUD & Test Koneksi lewat `F5` (opsional), lalu mulai **Fase 3 — AI Chat (MVP) dengan streaming response & integrasi failover**.
- **Fase 3 selesai**: streaming `SSE`/`NDJSON` pada ke-4 adapter native, `ChatStore` (riwayat per-workspace), `ChatController` terintegrasi `ModelFailoverManager` (+ `reset` chunk parsial saat failover & dukungan cancel), `editorContext` (*Copy*, *Insert*, *Replace* dengan konfirmasi modal + lampirkan seleksi aktif), `MarkdownContent.tsx` aman (tanpa `dangerouslySetInnerHTML`), dan `ChatTab.tsx`. `npm run verify` lulus tanpa error/warning (`dist/extension.js` `43.9 KB`, `dist/webview.css` `11.0 KB`, `dist/webview.js` `251.2 KB`).
- **Langkah berikutnya**: lanjut **Fase 4 — Smart Memory, Internal Scan (`.autoxai/`), dan Skill AI (Markdown)**.
- **Fase 4 selesai**: `WorkspaceScanner` (scan + auto-init `.autoxai/` + auto `.gitignore`), `privacy.ts` (sanitasi rahasia), `TaskMemoryStore` (memori aktif per-proyek, auto-update dari chat, pinned notes, pause/resume, reset, **Ringkas Chat → Memori**), `SkillManager` (Markdown + YAML frontmatter global & proyek, multi-skill, `/skill <nama>`, saran otomatis), tab Webview **Memory** & **Skills**, serta chip konteks memori/skill di tab **Chat**. `npm run verify` lulus tanpa error/warning (`dist/extension.js` `64.8 KB`, `dist/webview.css` `12.1 KB`, `dist/webview.js` `262.3 KB`).
- **Langkah berikutnya**: lanjut **Fase 5 — Koneksi GitHub (Deploy Key Only di `~/.ssh/autoxai_*` + `read/write` dengan konfirmasi wajib)**.
- **Fase 5 selesai**: `GitHubDeployKeyManager` (`execFile` aman, generate/import/scan/rotate/delete/test `~/.ssh/autoxai_*`, passphrase di `SecretStorage`, `core.sshCommand` lokal + sinkronisasi metadata aman `.autoxai/github.json`, `clone`/`fetch`/`pull` + `push` dengan konfirmasi modal wajib), dan tab Webview **GitHub** (`GitHubTab.tsx`). `npm run verify` lulus tanpa error/warning (`dist/extension.js` `81.1 KB`, `dist/webview.css` `12.1 KB`, `dist/webview.js` `270.0 KB`).
- **Langkah berikutnya**: lanjut **Fase 6 — Produktivitas Kerja Lanjutan (konteks file otomatis, Quick Actions `/explain`/`/refactor`/`/fix`/`/test`, `@file`, dan statistik failover)**.
- **Fase 6 selesai**: `quickActions.ts` (`/explain`, `/refactor`, `/fix`, `/test`, `/doc` + submenu klik kanan editor `autoXai`), `fileMentions.ts` (`@file` autocomplete, blokir traversal & file sensitif, batas ukuran, sanitasi), perlindungan file sensitif pada konteks editor otomatis, serta statistik reliabilitas & latensi di `ModelFailoverManager` dan `ProvidersTab.tsx`. `npm run verify` lulus tanpa error/warning (`dist/extension.js` `87.6 KB`, `dist/webview.css` `12.9 KB`, `dist/webview.js` `272.0 KB`).
- **Langkah berikutnya**: lanjut **Fase 7 — Pengujian, Audit Keamanan, Packaging `.vsix`, Tag & Release**.
- **Fase 7 & rilis `v1.0.0` selesai**: 13/13 unit test otomatis lulus (`node:test` + `esbuild`, sekaligus memperbaiki bug `startsWith('node_modules/')` pada `isSensitiveFilePath`), audit keamanan kode sumber bersih, `package.json` naik ke `1.0.0`, `CHANGELOG.md` & `README.md` diperbarui, `.vscodeignore` mengecualikan `tests/` & `.autoxai/`, serta tag `v1.0.0` + paket `autoxai-1.0.0.vsix` dibuat.
- **Rilis `v1.0.1`**: idle timeout streaming di 4 adapter, timeout minimum Ollama `180s`, dukungan `message.thinking` (`qwen3:8b`), fallback JSON non-stream, deteksi error di SSE/NDJSON, dan dropdown pilih model hasil Test Koneksi.
- **Rilis `v1.1.0`**: jawaban default AI & UI chat dibuat bersih (tidak menyebut VS Code/provider/model kecuali diminta), serta fitur **Backup & Restore Terenkripsi (`.axbk`)** (`AES-256-GCM` + `scrypt` + passphrase wajib) mencakup provider, API key, memory, skill, dan koneksi/key SSH GitHub (17/17 unit test lulus).
- **Rilis `v1.2.0`**: 240 skill pribadi dibundel sebagai skill dasar bawaan di `assets/default-skills/` (auto-seed sekali per versi saat instalasi pertama tanpa menimpa edit user, tombol `Pulihkan Dasar`), serta kotak pencarian, filter (`Semua`/`Aktif`/`Proyek`/`Global`), dan pagination di `SkillsTab.tsx`.
- **Perencanaan lanjutan dicatat (`v1.3.0` – `v1.5.0`)**: roadmap terurai untuk **Multimodal Gambar/Screenshot + Capability Tags & Smart Conditional Routing (`v1.3.0`)**, **Multi-Agent Orchestrator Mode (`v1.4.0`)**, dan **Dukungan Video Kondisional (`v1.5.0`)**.
- **Rilis `v1.3.0` selesai**: Capability Tags (`text`/`code`/`vision`/`video`/`reasoning`) + Role (`orchestrator`/`worker`), migrasi otomatis `ApiConfigManager`, `ModelRouter` kondisional + filter failover berbasis kemampuan, dukungan multimodal gambar di 4 adapter native, input screenshot (`Ctrl+V`, drag & drop, `📎 Gambar`, kompresi otomatis), preview thumbnail, Quick Action `/ui-review` lintas Web/Android/Desktop, dan 22/22 unit test lulus.
- **Rilis `v1.4.0` selesai**: Multi-Agent Orchestrator (`src/agents/roles.ts` 11 peran + `orchestrator.ts` Planner → Workers paralel → Synthesizer + 4 aturan koordinasi), mode `Single`/`Auto`/`Multi-Agent` & `/team`, panel `<details>` **"Proses Tim Agent"**, pembaca URL/GitHub anti-SSRF (`src/context/urlReader.ts` + `/research`), serta 27/27 unit test lulus.
- **Rilis `v1.5.0` selesai**: Dukungan Video Kondisional khusus **analisis** video pendek (`MP4`/`WebM`/`MOV`, maks. `20 MB`, 1 video per pesan) via `src/chat/videoHandler.ts`, payload native `inlineData` di `GeminiAdapter`, routing `hasVideos` di `modelRouter.ts`, fallback ekstrak keyframe aman via `ffmpeg` (`execFile`) untuk provider `vision`, tombol `🎬 Video` + badge status rute di `ChatTab.tsx`, penambahan 1 skill dasar `ui-ux` (total **241** di `assets/default-skills/`), serta 31/31 unit test lulus.

---

## 📝 Lisensi

Free License by MCY — lihat [LICENSE](../LICENSE).
