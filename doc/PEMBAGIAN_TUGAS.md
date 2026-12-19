# autoXai — Pembagian Tugas (`v1.3.0` – `v1.5.0`)

Dokumen pembagian tugas lengkap **11 peran** — **Arsitek & Skema Data**, **Riset & Referensi (Web/URL/GitHub)**, **Tampilan (UI/UX & Visual)**, **Animasi & Motion**, **Frontend / Implementasi**, **Backend / Logic**, **API Koneksi / Integrasi**, **Security / Keamanan**, **Error, Bug & QA**, **Tester / Verifikasi Kesesuaian**, dan **DevOps, Build, Rilis & Dokumentasi** — untuk pengembangan **Multi-Model, Multimodal & Multi-Agent Kondisional** pada **autoXai**, fleksibel untuk proyek **Web**, **Android / Mobile**, maupun **Aplikasi Komputer / Desktop**.

> Terkait roadmap fitur lengkap, lihat [PLANNING.md](./PLANNING.md).

---

## 0. Cakupan Multi-Platform (Target Proyek yang Dibantu `autoXai`)

Pembagian peran **Frontend / UI**, **Backend / Logic**, dan **API Koneksi** di `autoXai` **tidak terbatas pada aplikasi web saja**, melainkan mencakup semua jenis aplikasi saat `autoXai` menjalankan **Smart Routing**, **Screenshot Review (`/ui-review`)**, maupun **Multi-Agent Orchestrator (`/team`)**:

| Platform | **Arsitek & Skema Data** | **Riset & Referensi (Web/URL/GitHub)** | **Tampilan (UI/UX & Visual)** | **Animasi & Motion** | **Frontend / Implementasi** | **Backend / Logic** | **API Koneksi / Integrasi** | **Security / Keamanan** | **Error, Bug & QA** | **Tester / Verifikasi Kesesuaian** | **DevOps, Build, Rilis & Dokumentasi** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Web** | Struktur folder, arsitektur frontend/backend, skema SQL/NoSQL, kontrak REST/GraphQL | Baca dokumentasi framework, repo GitHub, isu/PR, contoh UI/API, & referensi standar web | Design system, warna/kontras, tipografi, spacing, dark/light mode, visual hierarchy, aksesibilitas, screenshot browser | GSAP, Motion/Framer, CSS transitions, Lenis scroll, Three.js/WebGL/WebGPU, performa 60fps & `prefers-reduced-motion` | HTML/CSS, React, Vue, Nuxt, Tailwind, state UI, komponen responsif | Business logic, server/API route, database, auth | REST/GraphQL, SSE/WebSocket, SDK pihak ketiga, retry | OWASP (XSS, CSRF, SQLi), CSP ketat, CORS, cookie/JWT aman, sanitasi input | Error boundary, status HTTP/console log, reproduksi & perbaikan bug | Cek seluruh fitur vs requirement, uji alur pengguna end-to-end, bandingkan tampilan aktual vs desain/screenshot, cek lintas browser/ukuran layar | Build produksi, deploy/CI-CD, domain/env, Git tag/release, `README.md` & `CHANGELOG.md` |
| **Android / Mobile** | Arsitektur MVVM/Clean, struktur modul, skema Room/SQLite, kontrak sync API | Baca docs Android/Kotlin/Flutter/RN, release notes, library GitHub, isu kompatibilitas SDK | Material 3 / Human Interface, ukuran sentuh, layout HP/tablet, kontras layar, dark theme, screenshot emulator/device | Compose Animation, MotionLayout, Flutter Hero/Implicit/Explicit animations, RN Reanimated, gesture & transisi layar mulus | Jetpack Compose / XML, Flutter, React Native / Expo, navigasi, binding data UI | State/ViewModel, local storage (Room/SQLite), background service, permission | Retrofit/OkHttp/Dio/Fetch, push notification, sync offline-first | Keystore/EncryptedPrefs, SSL pinning, validasi intent/deep link, izin minimal | Crashlytics/Logcat, ANR/memory leak, reproduksi & perbaikan crash | Uji skenario penuh di emulator/HP fisik, cek permission/notifikasi/offline, bandingkan UI aktual vs target, cek kesesuaian APK rilis | Gradle build, signing keystore, APK/AAB release, versioning, catatan rilis & panduan instal |
| **Aplikasi Komputer / Desktop** | Struktur app/IPC, skema SQLite/config lokal, batas proses main vs renderer | Baca docs Electron/Tauri/.NET/Qt, panduan packaging OS, repo GitHub contoh integrasi | Layout jendela/resizable, density desktop, tema OS terang/gelap, ikon/tray, hierarki menu, screenshot desktop | Transisi panel/modal halus, micro-interaction tombol/tab, efek loading/skeleton, GPU acceleration tanpa boros CPU/RAM | Electron, Tauri, WPF/WinUI (.NET), PyQt/Tkinter, SwiftUI/AppKit, window/menu/tray wiring | File system lokal, proses background, OS integration, SQLite/local DB, packaging | HTTP/WebSocket, IPC/CLI/SSH, integrasi hardware/perangkat lokal | Credential Manager/Keychain OS, izin file ketat (`0o600`), validasi path traversal, cegah command injection | Stack trace/crash dump, perbaikan file terkunci/permission | Uji instal/uninstall & pembaruan, cek semua fitur & shortcut dari awal sampai akhir, bandingkan UI jendela vs target, verifikasi lintas OS | Packaging `.exe`/`.dmg`/`.AppImage`/`.vsix`, auto-update, Git tag/release, `README.md` & `CHANGELOG.md` |

> Dengan begitu, fitur baca screenshot (`/ui-review`), baca URL/GitHub referensi, dan orkestrator (`/team`) berlaku universal untuk **tampilan web, layar Android, maupun jendela aplikasi komputer**, lengkap dengan peran **riset, design visual, animasi/motion, audit keamanan, pelacakan bug, dan tester verifikasi kesesuaian akhir**.

---

## 1. Pembagian Tugas Internal `autoXai` per Area

| Area | Fokus Utama | File / Modul `autoXai` |
| --- | --- | --- |
| **API Koneksi** *(Adapter & Payload)* | • Format multimodal gambar di 4 adapter (`openai-compatible`, `gemini`, `anthropic`, `ollama`)<br>• Deteksi error jika model menolak gambar/video (`unsupported`)<br>• Auto-detect capability dasar dari model/endpoint (mis. Gemini → `video` + `vision`)<br>• *(v1.5.0)* Upload/endpoint native video Gemini | `src/providers/openaiCompatibleAdapter.ts`<br>`src/providers/geminiAdapter.ts`<br>`src/providers/anthropicAdapter.ts`<br>`src/providers/ollamaAdapter.ts`<br>`src/providers/streamHelpers.ts` |
| **Backend** *(Logic, Routing & Orkestrator)* | • Kontrak tipe bersama (`capabilities`, `role`, `attachments[]`, `agentTrace`)<br>• Simpan & migrasi capability/role di `ApiConfigManager`<br>• `ModelRouter` kondisional (`text` / `code` / `vision` / `video` / `reasoning`)<br>• Filter `ModelFailoverManager` berbasis capability<br>• Quick Action `/ui-review`<br>• *(v1.4.0)* `Orchestrator` (Planner → Workers → Synthesizer + cancel paralel)<br>• *(v1.5.0)* Validator video & fallback ekstrak frame `ffmpeg` | `src/shared/providers.ts`<br>`src/shared/chat.ts`<br>`src/shared/protocol.ts`<br>`src/config/apiConfigManager.ts`<br>`src/providers/modelRouter.ts` *(baru)*<br>`src/providers/failoverManager.ts`<br>`src/chat/chatController.ts`<br>`src/chat/quickActions.ts`<br>`src/agents/orchestrator.ts` *(v1.4.0)* |
| **Arsitek & Skema Data** | • Merancang struktur folder, pemisahan modul, skema data/database, serta kontrak tipe/API *sebelum* implementasi dimulai<br>• Menjaga konsistensi arsitektur antar fitur agar minim bongkar ulang | `src/shared/*`<br>`doc/PLANNING.md`<br>`doc/PEMBAGIAN_TUGAS.md` |
| **Riset & Referensi** *(Web / URL / GitHub)* | • Mengambil & meringkas isi **URL web publik** (dokumentasi, artikel teknis, spesifikasi API) maupun **repositori/file GitHub** yang relevan dengan tugas yang sedang dikerjakan<br>• Mendukung pembacaan URL langsung dari chat (mis. `@url` atau perintah `/research <topik/url>`) dan menyimpannya ke konteks *Smart Memory* bila berguna<br>• **Keamanan SSRF & Prompt Injection:** hanya `https://` publik (blokir `localhost`, IP privat/internal, `file://`), batas ukuran halaman, dan ekstrak teks bersih (tidak mengeksekusi script) | `src/context/urlReader.ts` *(rencana)*<br>`src/chat/chatController.ts`<br>`src/memory/taskMemoryStore.ts` |
| **Tampilan (UI/UX & Visual)** | • Design tokens, warna tema (`--vscode-*`), spacing, tipografi, kontras, kerapian kartu/tab/form & preview screenshot<br>• Memastikan tampilan sidebar tetap rapi di lebar sempit maupun lebar<br>• Dipadukan dengan skill `ui-ux-pro-max`, `design-system`, `taste-skill`, `designer-skills` untuk `/ui-review` | `src/webview/styles.css`<br>`src/webview/ChatTab.tsx`<br>`src/webview/ProvidersTab.tsx` |
| **Animasi & Motion** | • Transisi halus tab/modal/panel lipat `<details>` **"Proses Tim Agent"**, micro-interaction tombol/chip, indikator streaming/loading halus<br>• Menghormati `prefers-reduced-motion` agar tetap ringan dan nyaman<br>• Dipadukan dengan skill `gsap-*`, `motion-*`, `threejs-*` saat membantu proyek animasi/3D pengguna | `src/webview/styles.css`<br>`src/webview/ChatTab.tsx`<br>`src/webview/MarkdownContent.tsx` |
| **Frontend** *(Implementasi)* | • Logika komponen React, badge & editor **Capability Tags** + **Role** (`orchestrator` / `worker`)<br>• Input screenshot (`Ctrl+V`, drag & drop, tombol 📎), validasi & kompresi ringan di browser, state preview thumbnail<br>• Chip Quick Action `/ui-review` & tampilan thumbnail pada gelembung pesan user<br>• *(v1.4.0)* Pemilih mode `Single` / `Auto` / `Multi-Agent`<br>• *(v1.5.0)* Input & badge status video | `src/webview/ProvidersTab.tsx`<br>`src/webview/ChatTab.tsx`<br>`src/webview/App.tsx` |
| **Security / Keamanan** | • Validasi tipe MIME & ukuran lampiran gambar/video (tolak payload berbahaya / path traversal)<br>• Pastikan rahasia (API key, token, private key SSH, file `.env`) tidak pernah bocor ke prompt/memori/log/backup plaintext<br>• Audit CSP Webview (izinkan `img-src data:` secukupnya), tanpa `dangerouslySetInnerHTML`, `execFile` aman, enkripsi `.axbk` (`AES-256-GCM` + `scrypt`)<br>• Integrasi skill keamanan (`owasp-security`, `security-audit`) untuk worker review | `src/memory/privacy.ts`<br>`src/context/fileMentions.ts`<br>`src/backup/crypto.ts`<br>`src/github/deployKeyManager.ts`<br>`src/ui/mainViewProvider.ts` |
| **Error, Bug & QA** | • Klasifikasi error jelas & ramah pengguna (model tidak dukung `vision`/`video`, file kebesaran, rate limit, timeout, worker gagal parsial)<br>• Fallback aman & pencegahan state macet (`try ... finally` pada stream/abort paralel)<br>• Reproduksi & perbaikan bug nyata dari pengujian `F5`/`.vsix`<br>• Unit test lengkap + cek `npm run verify` (`typecheck`, `lint`, `test`, `build:prod`) | `src/providers/errors.ts`<br>`src/providers/failoverManager.ts`<br>`src/chat/chatController.ts`<br>`tests/*.test.ts` |
| **Tester / Verifikasi Kesesuaian** | • Memeriksa **seluruh hasil kerja vs checklist & kebutuhan pengguna** (*acceptance criteria / UAT*)<br>• Menguji alur nyata end-to-end: kirim teks, `/ui-review` + screenshot, failover antar model, mode `/team`, backup & restore `.axbk`, serta instal/uninstall `.vsix`<br>• Membandingkan hasil tampilan & animasi aktual dengan target sebelum dinyatakan selesai/rilis<br>• Memberikan keputusan akhir: **Sesuai / Perlu Revisi** beserta daftar temuan ringkas | `doc/PLANNING.md`<br>`doc/PEMBAGIAN_TUGAS.md`<br>`CHANGELOG.md`<br>`autoxai-X.Y.Z.vsix` |
| **DevOps, Build, Rilis & Dokumentasi** | • Mengelola script build, packaging `.vsix` / rilis lintas platform, versi SemVer (`package.json`), annotated Git tag (`vX.Y.Z`), dan push GitHub via Deploy Key<br>• Memastikan `README.md`, `CHANGELOG.md`, `doc/PLANNING.md`, dan `.vscodeignore` selalu sinkron sebelum rilis | `package.json`<br>`esbuild.js`<br>`.vscodeignore`<br>`README.md`<br>`CHANGELOG.md` |

---

## 1B. Tugas Umum, Kreatif & Quick Fix *(Ringan — Tidak Perlu Multi-Agent)*

Selain 8 peran proyek di atas, `autoXai` tetap ringan dan kondisional untuk tugas sehari-hari di luar pekerjaan proyek besar:

| Jenis Tugas | Cara Penanganan Kondisional | Capability / Skill yang Dipakai |
| --- | --- | --- |
| **Pertanyaan Umum & Diskusi** | Langsung dijawab **1 model cepat/hemat** (tidak memanggil tim agent) | `text` |
| **Tugas Kecil / Quick Fix** *(typo, copywriting, ubah 1 fungsi, rapikan 1 bagian layout)* | Langsung dikerjakan **1 model** yang cocok tanpa overhead Planner/Synthesizer | `text` / `code` |
| **Pembuatan Ikon & Aset Vektor (SVG)** | Dibuat langsung sebagai kode SVG siap pakai (tajam, ringan, bisa langsung disimpan ke proyek) | `code` + skill `design`, `brand`, `banner-design` |
| **Pembuatan Gambar / Ilustrasi** | Kondisional: jika ada provider/model yang mendukung **image generation**, arahkan ke model tersebut; jika tidak ada, beri info jelas atau tawarkan alternatif SVG/prompt siap pakai | `image-gen` *(opsional)* / `text` |
| **Video** *(batasan jujur)* | **Tidak membuat/generate video** dari `autoXai`. Dukungan video (`v1.5.0`) khusus untuk **membaca/menganalisis** video saja | `video` *(analisis saja, bukan generate)* |

---

## 1C. Aturan Koordinasi Antar Agent *(Orchestrator Rules)*

Agar kolaborasi banyak peran tetap rapi, hemat kuota, dan aman saat mode **Multi-Agent (`v1.4.0`)** aktif:

1. **Prioritas Resolusi Konflik:**  
   Jika terjadi bentrok antar usulan agent, urutan prioritasnya selalu:  
   **`Security`** → **`Kebenaran / Bug`** → **`Performa & Aksesibilitas`** → **`Tampilan & Animasi`**.  
   *(Contoh: efek animasi berat tidak boleh mengorbankan performa, aksesibilitas, atau keamanan.)*
2. **Format *Handoff* Seragam:**  
   Setiap worker mengirim ringkasan terstruktur ke *Orchestrator / Synthesizer*:
   - `Ringkasan` (1–3 baris inti hasil kerja)
   - `Perubahan / Usulan` (kode, desain, atau langkah konkret)
   - `Risiko / Catatan` (potensi bug, batas, atau asumsi penting)
   - `Cara Verifikasi` (langkah singkat untuk *Tester*)
3. **Batas *Budget* & Jumlah Worker (*Budget Guard*):**  
   Walaupun tersedia **11 peran** di katalog, untuk 1 tugas `/team` orkestrator default hanya memilih **3–4 peran paling relevan** (maks. 5) agar waktu respons tetap cepat dan kuota API tidak boros.
4. **Gerbang Persetujuan Manusia (*Human-in-the-Loop*):**  
   Untuk aksi berisiko tinggi — seperti menghapus file penting, migrasi database, `git push`, rotasi/hapus SSH key, atau perubahan konfigurasi keamanan/credential — orkestrator **wajib berhenti dan meminta konfirmasi pengguna** terlebih dahulu.

---

## 2. Urutan Eksekusi (*Contract-First*)

Supaya setiap area berjalan paralel tanpa bentrok dan minim *rework*:

1. **Kontrak Data (`src/shared/*`)**  
   Kunci struktur `ProviderCapability`, `ProviderRole`, dan `ChatAttachment` (`image` / `video`) sebagai fondasi semua area.
2. **Backend Inti (`ApiConfigManager` + `ModelRouter` + `ModelFailoverManager`)**  
   Implementasi penyimpanan capability/role, routing kondisional, filter failover berbasis capability, serta unit test.
3. **API Koneksi (4 Adapter Native)**  
   Perluas `streamChat()` agar menerima `attachments[]` (gambar base64) tanpa mengganggu alur chat teks biasa.
4. **Frontend (`ProvidersTab` → `ChatTab`)**  
   Tambahkan editor capability/role di `ProvidersTab`, lalu input screenshot (`Ctrl+V`, drag & drop, 📎), preview thumbnail, dan chip `/ui-review` di `ChatTab`.
5. **Verifikasi & Rilis `v1.3.0`**  
   Jalankan `npm run verify`, kemas `autoxai-1.3.0.vsix`, commit, tag `v1.3.0`, dan push ke GitHub.

> Setelah `v1.3.0` stabil, gunakan pola eksekusi yang sama untuk **`v1.4.0` (Multi-Agent Orchestrator)**, lalu **`v1.5.0` (Dukungan Video Kondisional)**.
>
> **Quick Action `/ui-review`** dibuat netral lintas platform (tidak hanya mengasumsikan CSS web — otomatis menyesuaikan konteks file/framework: **Web**, **Android/Mobile**, atau **Desktop**).

---

## 3. Rekomendasi Pembagian Peran Model

- **Router / Model Cloud Cepat** *(mis. BangunWeb Router)* → `orchestrator` + `text`, `code` *(centang `vision` hanya jika model yang dipilih mendukung gambar)*.
- **Ollama Lokal (`qwen3:8b`)** → `worker` + `text`, `code`, `reasoning` *(**jangan** centang `vision`/`video` agar screenshot tidak salah dikirim ke `qwen3:8b`)*.
- **Gemini Native** *(jika ditambahkan)* → `text`, `code`, `vision`, `video` *(paling lengkap untuk tugas multimodal gambar & video)*.
- **Worker Security & Bug/Error Audit** *(pada mode Multi-Agent `v1.4.0`)* → gunakan model dengan `reasoning` + `code` (dipadukan skill bawaan seperti `owasp-security`, `security-audit`, `security`, dan skill debug sesuai stack proyek).
- **Worker Tampilan & Animasi/Motion** *(saat review UI atau membuat interaksi)* → gunakan model `vision` (untuk baca screenshot) + `code`, dipadukan skill bawaan (`ui-ux-pro-max`, `design-system`, `taste-skill`, `designer-skills`, `gsap-*`, `motion-*`, `threejs-*`).
- **Worker Tester / Verifikasi Kesesuaian** *(tahap akhir sebelum sintesis orkestrator)* → gunakan model `reasoning` + `vision` (jika memeriksa hasil screenshot) untuk mencocokkan **semua hasil worker vs permintaan awal pengguna** dan menandai jika masih ada kekurangan sebelum diklaim selesai.
- **Worker Riset & Referensi (Web / URL / GitHub)** → gunakan model `text` / `reasoning` yang bagus untuk merangkum dokumentasi panjang dan mengekstrak poin relevan sesuai tujuan proyek saat ini (hasil ringkasan disimpan ke `Smart Memory` jika diminta).

---

## 4. Checklist Status per Tahap

### `v1.3.0` — Multimodal Gambar/Screenshot & Smart Routing
- [x] Kontrak data (`src/shared/*`)
- [x] Backend inti (`ApiConfigManager`, `ModelRouter`, `ModelFailoverManager`, `/ui-review`)
- [x] API Koneksi (4 adapter multimodal gambar + deteksi error `unsupported`)
- [x] Frontend (`ProvidersTab` capability/role + `ChatTab` input screenshot & `/ui-review`)
- [x] Security (validasi MIME/ukuran gambar, audit CSP & sanitasi)
- [x] Error, Bug & QA (pesan error jelas saat model tidak dukung `vision`, unit test routing & validasi)
- [ ] Tester (uji end-to-end `Ctrl+V` / drag & drop / 📎, `/ui-review`, & pastikan semua sesuai target sebelum rilis) *(siap diuji manual oleh pengguna)*
- [x] Verify, package `autoxai-1.3.0.vsix`

### `v1.4.0` — Multi-Agent Orchestrator Mode
- [x] Kontrak data mode eksekusi & `agentTrace`
- [x] Backend `Orchestrator` (Planner → Workers paralel/berurutan → Synthesizer + abort paralel)
- [x] Frontend selector `Single` / `Auto` / `Multi-Agent`, `/team`, & panel `<details>` **"Proses Tim Agent"**
- [x] Security (worker reviewer + filter rahasia antar agent & anti-SSRF URL reader)
- [x] Error, Bug & QA (penanganan gagal parsial 1 worker, batas timeout/putaran, unit test orkestrator)
- [x] Tester (verifikasi pembagian tugas 11 peran, 4 aturan koordinasi, & hasil sintesis akhir vs permintaan awal pengguna)
- [x] Riset & Referensi (`src/context/urlReader.ts`: baca URL web/GitHub publik dengan blokir SSRF/IP privat, batas ukuran, & sanitasi teks)
- [x] Verify, package `autoxai-1.4.0.vsix`

### `v1.5.0` — Dukungan Video Kondisional
- [x] Validator video (`mp4`, `webm`, `mov`) + batas ukuran/durasi
- [x] API Koneksi native video (Gemini) & fallback ekstrak frame `ffmpeg` *(opsional)*
- [x] Frontend input video & badge status kemampuan
- [x] Security (validasi path/file video & argumen `execFile` aman jika pakai `ffmpeg`)
- [x] Error, Bug & QA (fallback rapi jika `ffmpeg`/model `video` tidak tersedia + unit test)
- [ ] Tester (uji skenario video didukung vs fallback frame vs ditolak dengan pesan jelas) *(siap diuji manual oleh pengguna)*
- [x] Verify, package `autoxai-1.5.0.vsix`, tag & push
