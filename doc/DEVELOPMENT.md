# autoXai — Catatan Pengembang

> Versi **1.5.3** · 21 Desember 2026
>
> Dokumen ini untuk pengembang dan kontributor. Isi fokus pada tiga hal: cara menambah
> provider/model, cara orkestra memilih model, serta cara membangun dan merilis VSIX yang
> siap pasang. Struktur proyek sengaja dipertahankan seperti sekarang; dokumen ini ditambahkan
> tanpa memindahkan atau mengubah nama file yang ada.

---

## 0. Ringkasan upgrade ini

Upgrade kemampuan autoXai menambahkan/perbaiki:

1. **Auto-detect yang lebih lengkap**
   - Membaca ulang model semua provider tersimpan (bukan hanya model default).
   - Memeriksa endpoint lokal LM Studio (`127.0.0.1:1234/v1`), llama.cpp (`8080/v1`),
     vLLM (`8000/v1`), dan Ollama (`11434`).
   - Membaca key/base URL dari environment variable dan `.env` akar workspace untuk
     xAI, OpenAI, OpenRouter, DeepSeek, Gemini, dan Anthropic.
   - Menggabungkan model lama + model baru, mempertahankan model default, dan tetap
     menunjukkan kandidat yang sudah ada. API key tidak dikirim ke webview; kandidat
     dibersihkan lewat `stripSecretFromCandidate`.
2. **Orkestra memakai model spesifik dari plan**
   - Plan boleh memuat `providerId` dan `model`. `resolveWorkerTarget` memvalidasi
     keduanya, memakai model yang diminta bila valid, lalu fallback ke provider/model
     cadangan bila tidak valid.
   - Prompt planner kini memuat katalog provider/model aktif, sehingga planner tidak
     lagi menebak model.
3. **Saringan model non-chat untuk tugas chat**
   - Model gambar/video/audio/embedding/generasi disensor dari katalog orkestra dan
     tidak dipilih otomatis untuk tugas teks. Model tetap tersimpan di provider dan
     masih bisa dipilih manual di tab Providers.
   - Ini menjaga kasus seperti Qwen-Image/GGUF tidak otomatis dipanggil untuk tugas
     kode/teks. Error `llama_model_loader` tetap berasal dari LM Studio/llama.cpp,
     bukan dari autoXai.

Cara verifikasi cepat:

```bash
npm run verify
npm test          # 43 unit test
npm run package   # membaut autoxai-1.5.3.vsix
```

---

## 1. Mulai cepat

Prasyarat:

- Node.js 20+ (target build `node20`) dan npm.
- VS Code yang mendukung Extension API yang dipakai proyek.
- Dependencies: `npm ci`.

Perintah dasar:

```bash
npm ci                 # install dari package-lock.json
npm run typecheck      # tsc extension + webview, tanpa output
npm run lint           # eslint src esbuild.js
npm test               # bundle test + node:test
npm run build          # dev build (dist/extension.js, dist/webview.js + map)
npm run build:prod     # build production/minified
npm run verify         # typecheck + lint + test + build:prod
npm run package        # sync README + verify + vsce package
npm run watch          # rebuild saat file berubah
```

- `npm run package` menjalankan `scripts/sync-readme-version.js` terlebih dahulu, lalu
  `verify`, lalu `npx @vscode/vsce package --no-dependencies`.
- Output default: `autoxai-<version>.vsix` di root proyek.
- Untuk mencoba tanpa memasang: buka folder proyek di VS Code, tekan **F5**, dan gunakan
  *Extension Development Host*; panel autoXai ada di Activity Bar/Status Bar.
- `dist/` dan `dist-test/` adalah hasil build; jangan di-commit sebagai sumber.

---

## 2. Struktur proyek (jangan dipindahkan)

Struktur ini sengaja dipakai konsisten. Penambahan file baru boleh, tetapi pemindahan/
penggantian nama file akan memutus import, entry esbuild, `tsconfig`, `.vscodeignore`,
dan tes.

```text
autoXai/
├─ src/
│  ├─ agents/
│  │  ├─ orchestrator.ts      # planner, pemilihan worker, sinkrisi, trace
│  │  └─ roles.ts             # katalog 11 peran, handoff, prioritas koordinasi
│  ├─ config/
│  │  ├─ apiConfigManager.ts  # CRUD provider, SecretStorage, prioritas/active
│  │  └─ autoDetect.ts        # deteksi env/.env + lokal + refresh model
│  ├─ providers/
│  │  ├─ registry.ts          # peta ProviderType -> adapter
│  │  ├─ types.ts             # ProviderAdapter, AdapterProfile, payload chat
│  │  ├─ openaiCompatibleAdapter.ts
│  │  ├─ geminiAdapter.ts
│  │  ├─ anthropicAdapter.ts
│  │  ├─ ollamaAdapter.ts
│  │  ├─ modelRouter.ts
│  │  └─ failoverManager.ts
│  ├─ ui/mainViewProvider.ts  # host webview, command, deteksi/import
│  ├─ webview/                # React UI: ChatTab, ProvidersTab, App, styles
│  ├─ shared/
│  │  ├─ providers.ts         # tipe ProviderProfile/Input, capability, preset
│  │  └─ chat.ts              # tipe chat/role/mode/plan
│  └─ ...
├─ tests/                     # unit test node:test + esbuild bundle
├─ doc/
│  ├─ PLANNING.md
│  ├─ PEMBAGIAN_TUGAS.md
│  └─ DEVELOPMENT.md          # dokumen ini
├─ dist/                      # output build (extension.js, webview.js, css, map)
├─ package.json               # manifest extension (nama/version/commands/kontribusi)
├─ esbuild.js                 # entry build extension + webview
├─ .vscodeignore              # isi VSIX (src/tests/doc tidak ikut)
└─ .github/workflows/release-vsix.yml
```

Catatan penting:

- `package.json` root adalah manifest extension, bukan hanya package npm.
- `src/**`, `tests/**`, `scripts/**`, dan `doc/**` sengaja tidak ikut VSIX via
  `.vscodeignore`; pengguna memerlukan file `.vsix` yang sudah ter-build, bukan folder
  `dist` yang ditekuk/manual.
- `dist/extension.js` dan `dist/webview.js` adalah bundle esbuild; jangan mengedit hasil
  build secara manual.
- Jika menambah file baru di `src/`, pastikan import relatif/alias benar dan entry build
  sudah mencakupnya (esbuild bundle otomatis mengikuti import; entry tetap
  `src/extension.ts` dan `src/webview/index.tsx`).
- Jika menambah file baru di `tests/`, daftarkan di `tests/run.js` agar ikut `npm test`.

---

## 3. Menambah provider dan model

### 3.1 Model provider

`ProviderProfile` di `src/shared/providers.ts` memuat:

- `id`, `label`, `type` (`openai-compatible`, `gemini`, `anthropic`, `ollama`).
- `baseUrl`, `defaultModel`, `models` (semua model yang diketahui), `enabled`.
- `priority` (urut fallback), `timeoutMs`, `customHeaders`.
- `capabilities` (`text`, `code`, `vision`, `video`, `reasoning`).
- `role` (`orchestrator` atau `worker`).
- `hasApiKey`, `apiKeyHint`, `lastTest`, `createdAt`, `updatedAt`.
- API key asli tidak disimpan di sini; `hasApiKey` hanya penanda dan key disimpan di
  `SecretStorage` (`context.secrets`), dengan `apiKeyHint` untuk tampilan aman.

`ProviderInput` adalah bentuk input untuk `ApiConfigManager.save()`. Bila `id` ada, save
memperbarui provider tersebut; bila kosong, save membuat provider baru. Field opsional
yang tidak dikirim umumnya dipertahankan saat update; `apiKey`/`clearApiKey` hanya yang
secara eksplisit mengubah key.

### 3.2 Menambah provider lewat UI

1. Buka panel autoXai → tab **Providers** (atau Command Palette →
   `autoXai: Quick Setup (Auto-Detect API)` untuk deteksi otomatis).
2. Klik tambah/edit provider. Isi label, type, base URL, model default, API key bila
   diperlukan, dan daftar model.
3. Klik **Test** untuk memeriksa koneksi dan, bila didukung, menguji/mengambil daftar
   model. Hasil test dapat menggabungkan model ke form.
4. Simpan. Provider baru dibuat enabled dan masuk prioritas terakhir; aktifkan/ubah
   provider aktif bila perlu.
5. Untuk provider dengan banyak model, tambahkan **satu** provider dan daftar semua
   modelnya. Jangan membuat satu provider per model kecuali base URL/key benar-benar
   berbeda.

Aturan praktis:

- Model default harus salah satu model yang tersedia; `ApiConfigManager.save` menormalkan
  daftar model dengan default.
- `capabilities` dan `role` bisa ditegakkan manual. Bila dikosongkan saat update, nilai
  lama dipertahankan; saat dibuat baru, diinferensi dari tipe/model
  (`inferDefaultCapabilities`/`inferDefaultRole`).
- Base URL OpenAI-compatible umumnya berakhir `/v1`; untuk Ollama gunakan type `ollama`
  dan base URL `http://127.0.0.1:11434` (atau host:port Ollama Anda).
- Provider lokal tanpa API key bisa dibuat dengan `hasApiKey: false`; key tidak wajib.

### 3.3 Cara kerja auto-detect

`detectProviderConfigs` di `src/config/autoDetect.ts` melakukan:

1. **Provider tersimpan** — untuk setiap provider, memanggil adapter `listModels` dengan
   timeout maksimal 8 detik. Hasil digabung dengan model yang tersimpan; model default
   selalu ada. Bila gagal, model tersimpan tetap dipakai dan sumber menandakan
   "model tersimpan".
2. **Environment variable / `.env`** — aturan di `ENV_RULES` mendukung:
   - xAI: `XAI_API_KEY`, `XAI_BASE_URL`
   - OpenAI: `OPENAI_API_KEY`, `OPENAI_BASE_URL`
   - OpenRouter: `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`
   - DeepSeek: `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`
   - Gemini: `GEMINI_API_KEY`/`GOOGLE_API_KEY`, `GEMINI_BASE_URL`/`GOOGLE_GENAI_BASE_URL`
   - Anthropic: `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL`
   `.env` dibaca dari folder workspace pertama (`.env` di root workspace), bukan rekursif
   ke subfolder. Parser mengabaikan baris komentar/kosong, mendukung `export`, quotes,
   dan nilai sederhana. Key dan base URL tidak dicetak ke webview; kandidat dibersihkan
   sebelum dikirim.
3. **Server lokal** — memproyeksikan LM Studio, llama.cpp, vLLM, dan Ollama; juga
   `OPENAI_BASE_URL` lokal/kustom bila ada. Endpoint OpenAI-compatible diuji via
   `GET /models`; Ollama via `GET /api/tags`. Hanya endpoint yang mengembalikan model
   yang menjadi kandidat.
4. **Penggabungan** — kandidat diklasifikasikan oleh `type + baseUrl`. Model lama dan
   baru digabung, unik dan diurut; model default dipertahankan. Kandidat yang sudah ada
   tetap `alreadyExists` dan membawa `providerId`; kandidat baru tidak punya `providerId`.
5. **Import** — `candidateToProviderInput` memetakan kandidat ke `ProviderInput`:
   - Kandidat lama: memuat `id`, label, tipe, base URL, model, enabled; API key lama
     dipertahankan oleh `ApiConfigManager.save` karena `apiKey` tidak dikirim.
   - Kandidat baru dengan key: key dimasukkan dan disimpan ke `SecretStorage`.
   - Kandidat lokal tanpa key: dibuat tanpa key.

Yang **tidak** dilakukan auto-detect: tidak memindai seluruh disk, proses berjalan, atau
aplikasi lain. Ia hanya membaca provider tersimpan, environment variable/.env yang dikenali,
dan endpoint lokal yang dikonfigurasi/diketahui. Ini disengaja untuk keamanan dan kecepatan.

### 3.4 Banyak model dalam satu provider

Saat provider berhasil ditambahkan/diperbarui, biasanya ada banyak model. AutoXai menyimpan
semuanya di `models`, bukan hanya default. Orkestra dapat memilih model mana pun yang
tercatat dan valid, sesuai tugas. Tab Providers menampilkan jumlah model dan sebagian
daftar (misalnya 3 pertama + `+n`), sedangkan form provider memilih dari seluruh daftar.

Contoh alur:

1. LM Studio menyimpan 7 model: beberapa teks, satu gambar, beberapa embedding/music/video.
2. Auto-detect memperbarui provider LM Studio dan menyimpan semuanya.
3. Orkestra membangun katalog dengan model chat saja; model gambar/video/embedding
   ditandai sebagai non-chat dan disensor dari pilihan otomatis.
4. Untuk tugas teks/kode, orkestra memilih model chat (mis. Qwen3) dan mengirim `model`
   eksplisit ke adapter.
5. Pengguna tetap dapat memilih model gambarnya manual di tab Providers untuk tugas
   gambar/multimodal yang memang membutuhkannya.

### 3.5 Menambah adapter provider baru (bila perlu)

Alur bila ingin menambah tipe provider baru (mis. protokol khusus):

1. Buat adapter mengimplementasikan `ProviderAdapter` di `src/providers/types.ts`:
   `testConnection`, `listModels`, `streamChat`; normalisasi error, timeout, streaming,
   dan multimodal sesuai adapter existing.
2. Daftarkan di `src/providers/registry.ts` pada objek `adapters` berdasarkan `ProviderType`.
3. Tambah tipe baru ke `ProviderType` di `src/shared/providers.ts` dan preset/UI bila
   diperlukan. Perubahan tipe akan memicu typecheck; perbarui switch/case yang relevan.
4. Tambahkan unit test untuk listModels/streamChat/error mapping dan uji manual ke endpoint.
5. Jangan mengubah struktur folder yang ada; file adapter baru boleh ditambahkan di
   `src/providers/`, lalu daftarkan di registry.

---

## 4. Orkestra dan pemilihan model

### 4.1 Plan tugas

`MultiAgentOrchestrator` meminta planner menghasilkan JSON array 2–4 sub-tugas. Setiap
sub-tugas memuat:

```json
{
  "role": "frontend",
  "title": "Perbaikan UI",
  "instruction": "Ubah CSS dan tata letak...",
  "needsVision": false,
  "providerId": "provider-id",
  "model": "nama-model"
}
```

- `role` harus ada di `AGENT_ROLE_CATALOG` (`src/agents/roles.ts`); planner dipaksa memilih
  peran itu.
- `needsVision` hanya benar bila ada lampiran gambar; parser menormalkannya.
- `providerId`/`model` opsional. Bila dikosongkan, orkestra memilih otomatis.
- Parser membaca fenced JSON, membuang peran invalid, memotong string, membatasi
  `DEFAULT_MAX_WORKERS = 4` (hard 5), dan fallback ke rencana bila hasil bukan JSON/
  kurang dari 2 sub-tugas valid.
- Rencana default memakai peran arsitek/security/bug_qa (tanpa gambar) atau ui_ux/frontend/
  tester (dengan gambar). Urutan koordinasi: security → kebenaran/bug → performa/
  aksesibilitas → tampilan/animasi.

### 4.2 Seleksi worker

`resolveWorkerTarget` (`src/agents/orchestrator.ts`) melakukan:

1. Jika `subtask.providerId` ada dan provider itu mendukung kebutuhan (`vision` bila
   `needsVision`, atau text/vision untuk teks) dan punya model chat, pakai provider itu.
2. Pilih model: model diminta bila ada di daftar provider dan bersifat chat; bila model
   diminta tidak ada/ bukan chat, pakai model default chat provider (bukan model non-chat).
3. Jika provider diminta tidak valid/tidak mendukung/tidak punya model chat, pilih provider
   terbaik lewat `pickBestWorkerProvider`: filter enabled, kebutuhan capability, dan
   ada model chat; skor memakai peran, capability preferensi, dan pemakaian (round-robin
   ringan).
4. Kirim `model` eksplisit ke `adapter.streamChat` (bukan default provider), lalu catat
   trace. Bila gagal, mekanisme failover/fallback tetap berjalan.

`buildPlannerCatalog` membangun daftar model untuk prompt planner. Ia hanya menampilkan
model chat per provider; model non-chat ditandai jumlahnya dan disensor. Provider tanpa
model chat ditampilkan sebagai "tanpa model chat" agar planner tidak memilihnya.

### 4.3 Saringan model non-chat (Qwen-Image dan sejenisnya)

`isChatModel` memakai pola nama:

- Dianggap chat bila mengandung penanda vision: `vision`, `visual`, `llava`, `gpt-4o`,
  `gpt-4.1`, `qwen-vl`, `instructable`, dan sejenisnya.
- Disensor bila mengandung `image`, `diffusion`, `flux`, `wan`, `video`, `music`, `audio`,
  `tts`, `stt`, `embedding`, `embed`, `clip`, `generate`, `generation`, dan sejenisnya.

Contoh pada LM Studio di laptop ini:

- `qwen3-...` → chat (dipakai untuk tugas teks/kode).
- `qwen-image-2.1`, `flux.1-dev`, `wan2.1-t2v`, `ace-music-*`, `minimax-music3`,
  `text-embedding-...` → non-chat; tidak dipilih orkestra untuk tugas chat, meski tetap
  tersimpan dan terlihat di tab Providers.

Ini mencegah kasus planner memilih model gambar untuk tugas teks. Catatan: saringan ini
berbasis nama model, bukan metadata per-model. Bila nama model menyesatkan (mis. model
teks yang memang mengandung kata "image" untuk keperluan lain), beri nama/model yang
jelas atau sesuaikan pola setelah diverifikasi. Perbaikan lanjutan: metadata capability
per-model dari provider/registry.

### 4.4 Menambah peran agent

1. Tambah id ke union `AgentRoleId` di `src/shared/chat.ts`.
2. Tambahkan definisi di `AGENT_ROLE_CATALOG` di `src/agents/roles.ts` dengan `label`,
   `focus`, dan `preferredCapabilities`.
3. `VALID_AGENT_ROLE_IDS` dihasilkan otomatis dari katalog; parser planner menerima peran
   baru.
4. Tambahkan sub-tugas/default plan bila peran itu perlu dipakai otomatis, dan uji
   `parseOrchestratorPlan`/`shouldUseMultiAgent`.
5. Perbarui `doc/PEMBAGIAN_TUGAS.md`/dokumen lain bila peran itu punya tanggung jawab
   spesifik; jangan mengubah struktur folder yang ada.

---

## 5. Build, test, dan rilis VSIX

### 5.1 Build lokal

```bash
npm run verify
npm run package
```

- `npm run verify` = `typecheck` (extension + webview) + `lint` + `test` + `build:prod`.
- `npm run package` = `sync:readme` + `verify` + `vsce package --no-dependencies`.
- VSIX dihasilkan dengan nama `autoxai-<version>.vsix` dari `package.json`.
- Isi VSIX mengikuti `.vscodeignore`: `dist/**`, `media/**`, `package.json`, `README.md`,
  dan file extension lain yang diperlukan; `src/**`, `tests/**`, `scripts/**`, `doc/**`,
  `node_modules/**`, map, dan file dev tidak ikut.
- Cek isi/unzip:

```bash
unzip -l autoxai-1.5.3.vsix | grep -E 'extension.js|webview.js|package.json|media/'
unzip -t autoxai-1.5.3.vsix
```

- Pasang lokal:

```bash
code --install-extension autoxai-1.5.3.vsix --force
```

atau VS Code → Extensions → `...` → **Install from VSIX...**. Untuk update, pakai `--force`
atau buka lagi file VSIX yang sama. Uninstall versi lama bila diperlukan. Jangan mencoba
memasang folder `dist/` atau file JS terpisah sebagai extension; VS Code butuh `.vsix`
(manifest `extensionKind`/`main` dan bundle lengkap).

### 5.2 Release lewat GitHub

Workflow `.github/workflows/release-vsix.yml`:

- Trigger: push tag `v*.*.*`, `release: published`, dan `workflow_dispatch` (input `tag`).
- Checkout tag, `npm ci`, validasi format tag dan kesamaan dengan `package.json`.
- `npm run package` (sync README + verify + vsce).
- Verifikasi file `.vsix` ada, bukan kosong, dan `unzip -t` berhasil.
- Upload sebagai asset release atau buat release baru; upload artifact
  `autoxai-<version>-vsix`.
- Catatan: tag `vX.Y.Z` harus sama dengan `version` di `package.json`. Workflow tidak
  otomatis menaikkan versi. Sebelum tag: perbarui `package.json`, `CHANGELOG.md`, jalankan
  `npm run sync:readme` (agar tabel release/versi README sinkron), commit, lalu buat/push
  tag. Untuk memperbarui asset pada tag/release yang sudah ada, workflow dapat dijalankan
  ulang (manual dengan input tag) dan upload dengan `--clobber`.

Alur rekomendasi:

1. Ubah kode/test/dokumen.
2. `npm run verify` dan `npm run package`.
3. Pasang VSIX hasil build di Extension Development Host/profesi VS Code lain; uji panel,
   provider lokal/remote, dan `/team`.
4. Perbarui versi + CHANGELOG + README (sync).
5. Commit dan push; buat tag `vX.Y.Z`; workflow membangun/mengunggah VSIX.
6. Unduh VSIX dari release/artifact dan pasang di mesin target untuk UAT.

### 5.3 Uji VSIX yang dihasilkan

- Pastikan VSIX terasa "siap install": `unzip -t` lolos, `package.json` ada, `dist/extension.js`
  dan `dist/webview.js` ada, assets/media ada.
- Pasang di profil VS Code bersih/Development Host; buka panel; buat provider lokal/remote;
  jalankan chat tunggal dan `/team`; uji failover dan deteksi.
- Bila VSIX gagal dengan "extension is not compatible" atau file kosong, periksa versi
  VS Code/Node, `package.json` engines, dan hasil `unzip -l`; jangan memakai file `.vsix`
  yang terpotong/download gagal.

---

## 6. Uji otomatis

`tests/run.js` men-bundle test TS dengan esbuild ke `dist-test` lalu menjalankan
`node --test`. Test ditambahkan ke array `testFiles` di `tests/run.js`.

Coba tambah test saat mengubah perilaku:

- `tests/orchestrator.test.ts` — `makeProvider` sebagai fixture; uji
  `parseOrchestratorPlan`, `resolveWorkerTarget` (model eksplisit, invalid, non-chat,
  fallback vision), dan `shouldUseMultiAgent`.
- `tests/autoDetect.test.ts` — mock `global.fetch`; uji deteksi lokal baru dan refresh
  provider tersimpan; bersihkan/restore environment variable yang terpengaruh. Test ini
  memastikan semua model hasil `/models` ikut masuk kandidat dan model default tetap ada.
- Test lain: privacy, quick actions, errors, GitHub URL, routing, video, skills prompt.

Polama penting:

- Fixture provider pakai `makeProvider` dengan field lengkap; jangan mengasumsikan model
  hanya default.
- Untuk auto-detect, mock hanya endpoint yang diuji; endpoint lain 404 agar hasil deterministik.
- Setelah menambah test, jalankan `npm test` dan pastikan jumlah pass sesuai ekspektasi;
  `npm run verify` menjalankan seluruh rangkaian.

---

## 7. Troubleshooting

### 7.1 `llama_model_loader: failed to load model from ... .gguf`

Pesan ini berasal dari LM Studio/llama.cpp saat engine memuat file GGUF, bukan dari
autoXai. autoXai hanya mengirim nama model ke API; ia tidak membaca/memuat GGUF.

Cek:

1. Pastikan server lokal benar-benar aktif dan port benar: LM Studio biasanya
   `http://127.0.0.1:1234/v1` (matikan/nyalakan *Serve HTTP* / local server di LM Studio).
2. Di LM Studio, buka Models, cari nama model, dan **Load** model; pastikan file GGUF
   tersedia, tidak terpotong, dan path di log sesuai. Jika file hilang/rusak, unduh/impor
   ulang; periksa ruang disk dan izin file.
3. Periksa kebutuhan sumber daya: model besar/bimodal bisa butuh RAM/GPU; coba quant
   yang lebih ringan atau model lain.
4. Qwen-Image dan sejenisnya adalah model gambar/generasi, bukan model teks/kode. Untuk
   tugas kode/teks, gunakan model chat (mis. Qwen3) dan jangan panggil model gambar.
   AutoXai kini menyensor model non-chat di katalog orkestra, tetapi pemilihan manual
   tetap memungkinkan.
5. Uji koneksi/auto-detect di autoXai; lihat daftar model dan hasil test. Bila model
   muncul di `/v1/models` tapi gagal dimuat, masalahnya di LM Studio/engine, bukan daftar
   model autoXai.
6. Bila autoXai tetap memilih model yang salah, periksa trace/plan dan provider aktif;
   matikan provider/model gambar, pilih model chat secara eksplisit, atau perbaiki
   katalog/nama model. Fallback seharusnya berpindah ke provider/model chat bila ada.

### 7.2 Auto-detect tidak menemukan apa pun

- Pastikan environment variable/.env benar dan tidak terpotong; `.env` dibaca di root
  workspace pertama, bukan subfolder. `OPENAI_BASE_URL` lokal/kustom hanya dipakai untuk
  endpoint lokal OpenAI-compatible.
- Nyalakan server lokal dan port yang benar (LM Studio 1234, llama.cpp 8080, vLLM 8000,
  Ollama 11434). Ollama bisa diakses via `OLLAMA_HOST` bila tidak di 11434.
- Provider tersimpan tetap diuji; bila offline, model tersimpan tetap muncul dengan
  keterangan "model tersimpan".
- Bila key tersedia tetapi endpoint menolak list models, kandidat masih dibuat dengan
  model default + keterangan "daftar model belum diambil"; impor/manual lalu uji.
- Jangan berharap auto-detect menemukan key di aplikasi/proses lain; gunakan env/.env
  atau tambah provider manual.

### 7.3 Model tidak muncul atau tidak lengkap

- Provider sedang offline/limit; refresh lagi setelah server normal.
- Endpoint `/models` tidak mendukung daftar model; gunakan model default/manual dan
  perhatikan keterangan. Provider OpenAI-compatible butuh `GET /models`; Ollama butuh
  `/api/tags`; adapter Gemini/Anthropic punya jalur masing-masing.
- Model yang sudah tersimpan tidak hilang hanya karena refresh gagal; digabung dengan
  model baru bila berhasil.
- Tab Providers menampilkan preview 3 model + `+n`; seluruh daftar ada di form provider.
- Bila model baru tidak muncul, pastikan base URL/provider benar dan jalankan Refresh/
  Test; periksa log/dev tools untuk error endpoint.

### 7.4 Orkestra memilih model/role yang kurang tepat

- Set provider/model default di tab Providers; matikan provider yang tidak relevan.
- Plan/gambar/URL memengaruhi peran dan kebutuhan vision; sesuaikan instruksi atau pilih
  mode manual.
- Katalog orkestra memakai model chat; model non-chat disensor. Bila tetap salah, periksa
  nama model, capabilities provider (bukan per-model), dan trace.
- Bila provider hanya punya model non-chat, orkestra akan fallback ke provider lain yang
  punya model chat; bila tidak ada, ia memakai default dan tugas bisa gagal — tambah
  provider/model chat.
- Perbaikan lanjutan: metadata capability per-model dan preview plan/model di UI.

### 7.5 VSIX tidak terpasang / rusak

- Gunakan file `.vsix` dari release/artifact atau hasil `npm run package`; jangan pakai
  folder `dist` atau file JS terpisah.
- Pastikan download tidak terpotong; `unzip -t` harus lolos.
- `code --install-extension <file>.vsix --force`; uninstall versi lama bila perlu.
- Periksa compatibility VS Code/engines dan versi versi di `package.json`; VSIX harus
  dibuat dari tag/commit yang sesuai.
- Bila muncul error manifest, periksa `package.json`/`main` dan isi VSIX; jangan mengedit
  `dist` secara manual.

---

## 8. Batasan dan lanjutan

- **Capability provider-level, bukan per-model.** Provider dapat menandai `text`/`code`/
  `vision`/`video`/`reasoning`; model individual belum punya metadata capability terpisah.
  Saringan nama model adalah mitigasi praktis, bukan jaminan mutlak. Namai model jelas
  dan tambah metadata per-model bila tersedia.
- **Auto-detect terbatas pada sumber yang diketahui**: provider tersimpan, env/.env
  terdaftar, endpoint lokal yang diketahui. Ini bukan pemindaian seluruh komputer.
- **Orkestra bukan engine workflow penuh**: maksimal 4 worker (hard 5), plan 2–4, dan
  bergantung kualitas planner/provider; failover dan sinkrisi menangani sebagian kendala.
- **VSIX dev docs tidak ikut**: `doc/**` dan `src/**` diexclude; rilis untuk pengguna
  memakai bundle + manifest. Catatan pengembang hanya untuk repo.
- **Versi/tag harus manual**: workflow memvalidasi kesamaan, tidak menaikkan versi.
- **Lanjutan yang disarankan**: metadata capability per-model, preview plan/model di UI,
  filter model non-chat yang lebih canggih (mis. daftar model per tugas), dan uji
  integrasi VSIX di CI.

---

## 9. Catatan perubahan struktur

Upgrade ini tidak memindahkan/mengganti nama file yang ada. Yang ditambah:

- `doc/DEVELOPMENT.md` — dokumen ini.
- `tests/autoDetect.test.ts` — unit test auto-detect (daftarkan di `tests/run.js`).
- Penambahan logika di `src/config/autoDetect.ts`, `src/agents/orchestrator.ts`, dan test
  terkait; struktur folder dan entry build tetap.

Bila pengembang berikutnya menambah/memindahi file, perbarui: import, `esbuild.js`
(entry), `tsconfig*.json`, `.vscodeignore`, `tests/run.js`, dan dokumen ini bila perlu.