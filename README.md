# autoXai

**autoXai** adalah ekstensi Visual Studio Code untuk penggunaan pribadi/internal yang menggabungkan **manajemen otomatis API AI**, **AI Chat terintegrasi**, **Smart Memory & internal scan proyek**, **Skill AI**, serta **koneksi GitHub berbasis Deploy Key**.

> **Status:** Rilis **`v1.4.0`** — termasuk **Multi-Agent Orchestrator (11 peran, `/team`, `Single`/`Auto`/`Multi-Agent`)**, **Riset URL/GitHub (`/research`)**, **Multimodal Screenshot**, **240 skill bawaan**, dan **Backup `.axbk`**.  
> Detail arsitektur, roadmap, dan keputusan teknis ada di [doc/PLANNING.md](./doc/PLANNING.md).

---

## ✨ Fitur Utama

### 1. Pengaturan Otomatis API AI & Auto Pindah Model
- **CRUD Provider AI** — tambah, lihat, ubah, aktif/nonaktifkan, dan hapus profil provider AI.
- **Dukungan Multi-Provider (Adapter Native)** — OpenAI-compatible (termasuk xAI/Grok, OpenAI, dll.), Google Gemini, Anthropic, dan Ollama (lokal).
- **Tombol Test Koneksi API** — cek endpoint & validitas API key dalam satu klik beserta waktu respons (`ms`), pesan error yang jelas, dan auto-fetch daftar model.
- **Penyimpanan Aman** — API key disimpan di `SecretStorage` VS Code (tidak pernah ditulis plaintext ke `settings.json`).
- **Auto Pindah Model (Failover)** — langsung berpindah otomatis ke model/provider cadangan saat terjadi kendala (`429`, kuota habis, `5xx`, timeout, atau koneksi putus) lalu menampilkan notifikasi beserta alasannya.

### 2. AI Chat Terintegrasi & Multimodal Screenshot
- Antarmuka sidebar **React + TypeScript** yang otomatis mengikuti tema terang/gelap/high contrast VS Code.
- Streaming response real-time dengan rendering Markdown dan aksi cepat pada blok kode (*Copy*, *Insert*, *Replace*).
- **Baca screenshot UI** (`Ctrl+V`, drag & drop, atau tombol `📎 Gambar`) lintas **Web**, **Android/Mobile**, dan **Desktop**, lengkap dengan Quick Action `/ui-review` dan *Smart Conditional Routing* berbasis kemampuan model (`text`, `code`, `vision`, `video`, `reasoning`).
- Riwayat percakapan lokal dan konteks kerja dari file aktif / seleksi kode / `@file`.

### 3. Smart Memory & Internal Scan Workspace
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
- Otomatis memperbarui/memisahkan memori saat berganti pekerjaan atau berpindah proyek.
- Secara default `.autoxai/memory/` ditambahkan ke `.gitignore` (pribadi).

### 4. Skill AI
- **240 skill dasar bawaan** otomatis tersedia di Global Skills saat instalasi pertama (desain UI/UX, web builder, Three.js/WebGPU, GSAP, Motion, Nuxt, Vue, CodeIgniter/CI4, OWASP/Security Audit, dll.).
- Mendukung instruksi dan alur kerja khusus berbasis Markdown dengan frontmatter YAML (`SKILL.md` atau `.autoxai/skills/*.md`).
- Dilengkapi kotak pencarian, filter (`Semua` / `Aktif` / `Proyek` / `Global`), Skill Builder, dan tombol **Pulihkan Dasar**.

### 5. Koneksi GitHub (Deploy Key Only)
- Autentikasi murni menggunakan **SSH Deploy Key** (tanpa PAT maupun OAuth akun penuh).
- Private key disimpan di `~/.ssh/` dengan prefix `autoxai_*` (tetap aman saat ekstensi di-uninstall/install ulang dan terisolasi dari kunci SSH lain).
- Manajemen kunci penuh: buat kunci baru (`ed25519`), impor, salin public key, uji koneksi, rotasi, dan hapus.
- Mendukung `clone`, `fetch`, `pull`, serta **`push` dengan konfirmasi wajib** dari pengguna.

---

## 📦 Instalasi & Uninstall (`.vsix`)

`autoXai` didistribusikan secara pribadi/internal dalam bentuk file `.vsix` yang dirilis melalui **GitHub Releases** (sesuai Git tag `vX.Y.Z`).

### Instal melalui VS Code UI
1. Unduh file `autoxai-X.Y.Z.vsix` dari halaman Releases repositori ini.
2. Buka **Extensions** di VS Code (`Ctrl+Shift+X`).
3. Klik menu `...` (kanan atas panel Extensions) → **Install from VSIX...**.
4. Pilih file `autoxai-X.Y.Z.vsix`.

### Instal melalui Terminal (CLI)
```bash
code --install-extension autoxai-1.4.0.vsix
```

### Uninstall
- Lewat VS Code UI: buka **Extensions** → cari `autoXai` → klik **Uninstall**.
- Lewat Terminal:
  ```bash
  code --uninstall-extension mitracreativeenvironment-oss.autoxai
  ```

---

## 💻 Pengembangan Lokal

```bash
npm install
npm test         # 13 unit test otomatis (node:test + esbuild)
npm run verify   # typecheck (extension + webview), eslint, test, build production
npm run package  # build + kemas file autoxai-X.Y.Z.vsix
npm run watch    # mode watch saat coding
```

Tekan **`F5`** di VS Code pada folder proyek ini untuk membuka *Extension Development Host* dan mencoba panel `autoXai` di Activity Bar maupun Status Bar.

---

## 🏷️ Versi, Tag & Release

`autoXai` mengikuti **Semantic Versioning (`MAJOR.MINOR.PATCH`)**:
- Versi manifest (`package.json`): `X.Y.Z`
- Annotated Git tag: `vX.Y.Z`
- File rilis: `autoxai-X.Y.Z.vsix`
- Catatan perubahan dicatat di `CHANGELOG.md` dan dilampirkan bersama file `.vsix` pada setiap Release.

---

## 🔒 Keamanan & Privasi

- **API key & private Deploy Key** tidak pernah disimpan di workspace, `.autoxai/`, memori pekerjaan, `.vscode/settings.json`, maupun dikirim ke endpoint AI.
- **Deploy Key saja** untuk GitHub — tidak meminta/menyimpan PAT atau token OAuth.
- **Isolasi SSH lokal** menggunakan `core.sshCommand` / `GIT_SSH_COMMAND` tanpa menimpa konfigurasi SSH global.
- **Konfirmasi wajib** sebelum aksi tulis/perubahan kode penting atau `git push`.
- **Tanpa telemetri** — data hanya dikirim ke endpoint AI yang dikonfigurasi pengguna.
- **Backup & Restore terenkripsi (`.axbk`)** — file ekspor lintas perangkat dienkripsi dengan `AES-256-GCM` + `scrypt` + passphrase pengguna sehingga API key dan private key SSH tetap aman.

---

## 📚 Dokumentasi

- [doc/PLANNING.md](./doc/PLANNING.md) — Dokumen perencanaan lengkap, arsitektur, struktur proyek, roadmap Fase 1–7, dan daftar keputusan teknis.
- [CHANGELOG.md](./CHANGELOG.md) — Catatan perubahan per versi.
- Repositori: https://github.com/mitracreativeenvironment-oss/autoXai

---

## 📝 Lisensi

Free License by MCY — lihat [LICENSE](./LICENSE).
