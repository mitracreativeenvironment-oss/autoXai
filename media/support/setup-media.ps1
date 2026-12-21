<#
.SYNOPSIS
    Memeriksa paket support media autoXai dan koneksi ComfyUI lokal.

.DESCRIPTION
    Skrip ini TIDAK mengunduh atau menginstal ComfyUI, custom node, model, atau API key.
    Ia hanya memeriksa file support, koneksi ke ComfyUI, dan format workflow JSON.

.PARAMETER Workspace
    Folder workspace. Default: folder saat ini.

.EXAMPLE
    .\setup-media.ps1

.EXAMPLE
    .\setup-media.ps1 -Workspace "C:\Projects\Kominfo"
#>

param(
    [string]$Workspace = (Get-Location).Path
)

$ErrorActionPreference = 'Stop'
$supportRoot = Join-Path $Workspace '.autoxai/media-support'
$comfyUrl = 'http://127.0.0.1:8188/system_stats'

Write-Host ''
Write-Host 'autoXai — pemeriksaan paket support media' -ForegroundColor Cyan
Write-Host ('Workspace: ' + (Resolve-Path -LiteralPath $Workspace).Path)
Write-Host ''

if (-not (Test-Path -LiteralPath $supportRoot)) {
    Write-Host 'Folder support belum ada.' -ForegroundColor Yellow
    Write-Host 'Jalankan Command Palette: autoXai: Install/Refresh Media Support Pack.'
    Write-Host ' atau jalankan autoXai dari folder workspace ini agar file support disalin.'
    Write-Host ''
    exit 1
}

$required = @(
    'README.md',
    'setup-media.ps1',
    'workflows/image-basic.json',
    'workflows/audio-requirements.json',
    'workflows/video-requirements.json'
)

$missing = @()
foreach ($relative in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $supportRoot $relative))) {
        $missing += $relative
    }
}

if ($missing.Count -gt 0) {
    Write-Host 'File support hilang:' -ForegroundColor Yellow
    $missing | ForEach-Object { Write-Host "  - $_" }
    Write-Host 'Jalankan autoXai: Install/Refresh Media Support Pack.' -ForegroundColor Yellow
    Write-Host ''
    exit 2
}

Write-Host 'File support: OK' -ForegroundColor Green

$workflowFiles = Get-ChildItem -LiteralPath (Join-Path $supportRoot 'workflows') -Filter *.json -File -ErrorAction SilentlyContinue
if (-not $workflowFiles) {
    Write-Host 'Belum ada file workflow JSON di folder support.' -ForegroundColor Yellow
} else {
    Write-Host 'File workflow:' -ForegroundColor Cyan
    foreach ($file in $workflowFiles) {
        try {
            $raw = Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8
            $json = $raw | ConvertFrom-Json
            $ready = $json._autoxai.readyToRun
            $kind = $json._autoxai.kind
            if ($null -eq $ready) {
                Write-Host "  - $($file.Name): JSON object valid (workflow ComfyUI)." -ForegroundColor Green
            } elseif ($ready -eq $true) {
                Write-Host "  - $($file.Name): workflow siap jalankan (kind: $kind)." -ForegroundColor Green
            } else {
                Write-Host "  - $($file.Name): blueprint/kebutuhan, bukan workflow siap jalankan (kind: $kind)." -ForegroundColor Yellow
            }
        } catch {
            Write-Host "  - $($file.Name): JSON tidak valid." -ForegroundColor Red
        }
    }
}

Write-Host ''
Write-Host "Koneksi ComfyUI: $comfyUrl" -ForegroundColor Cyan
try {
    $response = Invoke-WebRequest -Uri $comfyUrl -UseBasicParsing -TimeoutSec 4
    if ($response.StatusCode -eq 200) {
        Write-Host 'ComfyUI: terhubung (HTTP 200).' -ForegroundColor Green
    } else {
        Write-Host "ComfyUI: merespons HTTP $($response.StatusCode)." -ForegroundColor Yellow
    }
} catch {
    Write-Host 'ComfyUI: belum terhubung atau tidak merespons.' -ForegroundColor Yellow
    Write-Host 'Pastikan ComfyUI berjalan di port 8188, atau sesuaikan baseUrl di setting autoXai.'
}

Write-Host ''
Write-Host 'Setting yang dipakai:' -ForegroundColor Cyan
Write-Host '  autoxai.media.comfyui.enabled'
Write-Host '  autoxai.media.comfyui.baseUrl = http://127.0.0.1:8188'
Write-Host '  autoxai.media.audio.enabled'
Write-Host '  autoxai.media.audio.workflowPath'
Write-Host '  autoxai.media.video.enabled'
Write-Host '  autoxai.media.video.workflowPath'
Write-Host ''
Write-Host 'Catatan: model dan custom node tetap harus dipasang manual sesuai workflow yang dipilih.' -ForegroundColor Yellow
Write-Host ''