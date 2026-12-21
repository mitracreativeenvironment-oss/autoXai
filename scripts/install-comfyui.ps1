<#
.SYNOPSIS
    Memasang ComfyUI di profil pengguna (default: %USERPROFILE%\.autoxai\comfyui).

.DESCRIPTION
    Idempoten: kalau install.json memuat ok=true dan folder ComfyUI ada, skrip tidak
    mengulang instalasi. Membuat virtualenv, meng-clone repositori resmi, memasang
    torch CUDA 12.4 dan requirements ComfyUI. Skrip ini TIDAK mengunduh model AI.

.PARAMETER InstallRoot
    Folder tujuan. Default: %USERPROFILE%\.autoxai\comfyui.

.PARAMETER Repo
    URL repositori ComfyUI. Default: https://github.com/comfyanonymous/ComfyUI.git

.PARAMETER PythonVersion
    Versi Python pemilih lewat launcher `py`. Default 3.12.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\install-comfyui.ps1
#>
[CmdletBinding()]
param(
    [string]$InstallRoot = (Join-Path $env:USERPROFILE '.autoxai/comfyui'),
    [string]$Repo = 'https://github.com/comfyanonymous/ComfyUI.git',
    [string]$PythonVersion = '3.12',
    [string]$TorchIndex = 'https://download.pytorch.org/whl/cu124'
)

$ErrorActionPreference = 'Stop'
$Schema = 1
$ComfyDir = Join-Path $InstallRoot 'ComfyUI'
$VenvDir = Join-Path $InstallRoot '.venv'
$VenvPython = Join-Path $VenvDir 'Scripts\python.exe'
$Marker = Join-Path $InstallRoot 'install.json'
$ErrorFile = Join-Path $InstallRoot 'error.json'
$Log = Join-Path $InstallRoot 'install.log'

New-Item -ItemType Directory -Force -Path $InstallRoot | Out-Null

function Write-Log {
    param([string]$Message)
    $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Write-Host $Message
    Add-Content -LiteralPath $Log -Value $line -Encoding UTF8
}

function Fail {
    param([string]$Message)
    Write-Log "GAGAL: $Message"
    $payload = [ordered]@{
        schema = $Schema
        ok = $false
        error = $Message
        at = (Get-Date).ToString('o')
    }
    $payload | ConvertTo-Json | Set-Content -LiteralPath $ErrorFile -Encoding UTF8
    exit 1
}

try {
    if (Test-Path -LiteralPath $Marker) {
        try {
            $existing = Get-Content -LiteralPath $Marker -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($existing.ok -eq $true -and (Test-Path -LiteralPath (Join-Path $ComfyDir 'comfy'))) {
                Write-Log 'ComfyUI sudah terpasang; tidak ada yang dilakukan.'
                exit 0
            }
        } catch {
            Write-Log 'Marker instalasi tidak terbaca; memulai instalasi ulang.'
        }
    }

    $pythonCommand = $null
    $candidates = @()
    if (Get-Command py -ErrorAction SilentlyContinue) {
        $candidates += "py -$PythonVersion"
        $candidates += 'py -3.13'
        $candidates += 'py -3.12'
        $candidates += 'py -3.11'
        $candidates += 'py -3.10'
    }
    $candidates += @('python', 'python3')

    foreach ($candidate in $candidates) {
        $exe = ($candidate -split '\s+')[0]
        if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) {
            continue
        }
        $versionText = & cmd /c "$candidate --version" 2>$null
        if ($versionText -match 'Python\s+(\d+)\.(\d+)') {
            $major = [int]$matches[1]
            $minor = [int]$matches[2]
            if ($major -lt 3 -or ($major -eq 3 -and $minor -gt 13)) {
                continue
            }
            $pythonCommand = $candidate
            break
        }
    }

    if (-not $pythonCommand) {
        Fail 'Python 3.10-3.13 tidak ditemukan. Instal Python yang didukung, lalu jalankan skrip ini lagi.'
    }

    $pyExe = ($pythonCommand -split '\s+')[0]
    $pyPrefixArgs = @()
    if ($pythonCommand -match '^\S+\s+(.+)$') {
        $pyPrefixArgs = ($matches[1] -split '\s+')
    }

    Write-Log "Memakai Python: $pythonCommand ($((& cmd /c "$pythonCommand --version" 2>$null)))"

    if (-not (Test-Path -LiteralPath $VenvPython)) {
        Write-Log 'Membuat virtualenv...'
        & $pyExe @pyPrefixArgs -m venv $VenvDir
        if (-not (Test-Path -LiteralPath $VenvPython)) {
            Fail 'Gagal membuat virtualenv.'
        }
    }

    if (-not (Test-Path -LiteralPath (Join-Path $ComfyDir '.git'))) {
        if (Test-Path -LiteralPath $ComfyDir) {
            Fail 'Folder ComfyUI ada tetapi bukan repositori git; pindahkan atau hapus manual.'
        }
        Write-Log 'Meng-clone ComfyUI...'
        git clone --depth 1 $Repo $ComfyDir
        if (-not (Test-Path -LiteralPath (Join-Path $ComfyDir '.git'))) {
            Fail 'Gagal meng-clone ComfyUI.'
        }
    }

    Write-Log 'Memasang pip dan torch CUDA...'
    & $VenvPython -m pip install --upgrade pip wheel
    & $VenvPython -m pip install torch torchvision torchaudio --index-url $TorchIndex

    Write-Log 'Memasang requirements ComfyUI...'
    & $VenvPython -m pip install -r (Join-Path $ComfyDir 'requirements.txt')

    $commit = ''
    try {
        $commit = (git -C $ComfyDir rev-parse --short HEAD).Trim()
    } catch {
        $commit = 'unknown'
    }

    $payload = [ordered]@{
        schema = $Schema
        ok = $true
        root = $InstallRoot
        python = (& $VenvPython --version 2>&1 | Out-String).Trim()
        commit = $commit
        installedAt = (Get-Date).ToString('o')
    }
    $payload | ConvertTo-Json | Set-Content -LiteralPath $Marker -Encoding UTF8
    if (Test-Path -LiteralPath $ErrorFile) {
        Remove-Item -LiteralPath $ErrorFile -Force
    }
    Write-Log "Selesai. ComfyUI ada di $ComfyDir"
    Write-Log 'Nyalakan dengan: .venv\Scripts\python.exe ComfyUI\main.py'
    exit 0
} catch {
    Fail $_.Exception.Message
}