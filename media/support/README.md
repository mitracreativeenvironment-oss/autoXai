# Paket Support Media autoXai

Folder ini disalin otomatis ke workspace pengguna saat autoXai pertama kali dijalankan:

```text
.autoxai/media-support/
├── README.md
├── setup-media.ps1
└── workflows/
    ├── image-basic.json
    ├── audio-requirements.json
    └── video-requirements.json
```

## Apa yang disalin, dan apa yang tidak disalin

Yang disalin hanya **file pendukung kecil**:

- panduan setup;
- skrip pemeriksaan PowerShell;
- contoh workflow gambar ComfyUI format API;
- blueprint kebutuhan workflow audio/video.

Yang **tidak** disalin otomatis:

- ComfyUI itself;
- Python/venv;
- custom node ComfyUI;
- model AI/cekpoint/weights (umumnya berukuran ribuan MB/GB);
- API key atau kredensial.

Alasannya: ComfyUI dan model sangat bergantung pada OS, GPU/CUDA/ROCm, ruang disk, dan lisensi model. Menundukkan unduhan besar saat instalasi bisa memakan waktu besar, menggantikan instalasi pengguna, dan gagal diam-diam pada lingkungan tertentu. Gunakan skrip di bawah untuk memeriksa koneksi dan membuka panduan; ComfyUI/model ditangani secara eksplisit oleh pengguna.

## Contoh `image-basic.json`

File ini adalah workflow ComfyUI **format API** yang valid untuk node inti `CheckpointLoaderSimple` → `CLIPTextEncode` → `EmptyLatentImage` → `KSampler` → `VAEDecode` → `SaveImage`.

Ganti `ckpt_name` dengan checkpoint yang benar-benar ada di ComfyUI Anda. Contoh ini bukan autoXai provider gambar; autoXai membangun workflow gambar sendiri dari `autoxai.media.comfyui.checkpoint`. File ini berguna sebagai referensi format API dan penanda placeholder.

Penanda yang didukung contoh ini:

- `{{prompt}}`
- `{{negative_prompt}}`

Kalau Anda memakai workflow ini dengan adaptor yang mendukung penanda lain, sesuaikan node/fieldnya.

## Blueprint audio/video

`audio-requirements.json` dan `video-requirements.json` **bukan** workflow ComfyUI siap jalankan. Mereka berisi daftar kelas node, model, penanda, dan ekstensi output yang perlu diperiksa saat membuat workflow Anda.

Alasannya, workflow audio/video bergantung pada model dan custom node yang tidak bisa dipastikan tersedia di semua komputer. Workflow yang keliru akan ditolak ComfyUI atau tidak menghasilkan file. Gunakan blueprint ini sebagai checklist, lalu buat/export workflow API yang sebenarnya.

Untuk workflow API, di ComfyUI gunakan **File → Export Workflow (API)** (bukan export UI biasa). Pastikan node penyimpan menghasilkan file audio/video, bukan hanya preview.

## Penanda yang dipakai autoXai

Audio:

- `{{prompt}}`
- `{{negative_prompt}}`
- `{{seed}}`
- `{{duration}}`
- `{{sample_rate}}`
- `{{steps}}`
- `{{cfg}}`

Video:

- `{{prompt}}`
- `{{negative_prompt}}`
- `{{seed}}`
- `{{width}}`
- `{{height}}`
- `{{duration}}`
- `{{fps}}`

Kalau sebuah penanda tidak dipakai di workflow, nilai pengaturan yang bersangkutan tidak diganti. Pastikan node yang relevan menerima parameter itu.

## Setup ringkas

1. Jalankan ComfyUI dan pastikan server bisa diakses, biasanya `http://127.0.0.1:8188`.
2. Pasang model/custom node yang dibutuhkan workflow pilihan Anda.
3. Simpan workflow API ke folder workspace, misalnya:
   - `.autoxai/media-support/workflows/audio-workflow.json`
   - `.autoxai/media-support/workflows/video-workflow.json`
4. Isi setting:
   - `autoxai.media.comfyui.enabled` = true
   - `autoxai.media.comfyui.baseUrl` = `http://127.0.0.1:8188`
   - `autoxai.media.audio.enabled` = true
   - `autoxai.media.audio.workflowPath` = `.autoxai/media-support/workflows/audio-workflow.json`
   - `autoxai.media.video.enabled` = true
   - `autoxai.media.video.workflowPath` = `.autoxai/media-support/workflows/video-workflow.json`
5. Buka Tab Audio/Video, klik Perbarui/Periksa backend, lalu coba hasil pendek.

Path workflow harus relatif workspace dan tidak boleh memuat `..`. Jika ComfyUI di port lain, ubah `baseUrl`.

## Skrip pemeriksaan

Jalankan dari terminal di folder workspace. Jika file support ada di `.autoxai/media-support`, jalankan:

```powershell
powershell -ExecutionPolicy Bypass -File .autoxai/media-support/setup-media.ps1
```

Skrip ini hanya memeriksa:

- folder support dan file-file pendukung;
- koneksi ComfyUI di `http://127.0.0.1:8188/system_stats`;
- daftar file workflow di folder support;
- kebenaran format JSON dan status blueprint/ready-to-run.

Skrip tidak mengunduh, menginstal, atau mengubah ComfyUI/model. Kalau ComfyUI belum berjalan, skrip akan menampilkan panduan dan tetap aman dijalankan.

## Perintah manual

Di Command Palette VS Code:

- **autoXai: Open Media Support Pack**
- **autoXai: Install/Refresh Media Support Pack**

Perintah kedua menyalin ulang file support yang hilang/usang. File yang sudah ada tidak ditimpa kecuali memakai perintah ubah; workflow buatan pengguna di folder yang sama tetap terpantau.