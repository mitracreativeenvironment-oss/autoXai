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
