const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const rootDir = join(__dirname, '..');
const pkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version;
const tag = `v${version}`;
const repoUrl = 'https://github.com/mitracreativeenvironment-oss/autoXai';
const vsixName = `autoxai-${version}.vsix`;

function readGitTags() {
  try {
    const out = execFileSync('git', ['tag', '-l', 'v*', '--sort=-v:refname'], {
      cwd: rootDir,
      encoding: 'utf8',
    });
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [tag];
  }
}

function readChangelogSummaries() {
  const summaries = new Map();
  try {
    const raw = readFileSync(join(rootDir, 'CHANGELOG.md'), 'utf8');
    const sections = raw.split(/^## \[/m);
    for (const sec of sections) {
      const headerMatch = sec.match(/^([0-9]+\.[0-9]+\.[0-9]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?/);
      if (!headerMatch) {
        continue;
      }
      const ver = headerMatch[1];
      const date = headerMatch[2] || '-';
      const bullets = sec
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith('- **'))
        .map((l) => {
          const boldMatch = l.match(/^- \*\*([^*]+)\*\*/);
          return boldMatch ? boldMatch[1].replace(/:$/, '') : '';
        })
        .filter(Boolean)
        .slice(0, 2);
      summaries.set(ver, {
        date,
        summary: bullets.join(', ') || 'Lihat CHANGELOG.md',
      });
    }
  } catch {
    // Fallback below
  }
  return summaries;
}

function replaceBlock(content, marker, replacement) {
  const startTag = `<!-- ${marker}:START -->`;
  const endTag = `<!-- ${marker}:END -->`;
  const regex = new RegExp(`${startTag}[\\s\\S]*?${endTag}`);
  if (!regex.test(content)) {
    throw new Error(`Marker ${marker} tidak ditemukan di README.md`);
  }
  return content.replace(regex, `${startTag}\n${replacement}\n${endTag}`);
}

function main() {
  const readmePath = join(rootDir, 'README.md');
  let readme = readFileSync(readmePath, 'utf8');

  const tags = readGitTags();
  if (!tags.includes(tag)) {
    tags.unshift(tag);
  }
  const summaries = readChangelogSummaries();

  const statusBlock = [
    `> **Versi / Tag Terbaru:** [\`${tag}\`](${repoUrl}/releases/tag/${tag}) · **Paket Rilis:** \`${vsixName}\`  `,
    '> Detail arsitektur, roadmap, dan pembagian tugas ada di [doc/PLANNING.md](./doc/PLANNING.md) & [doc/PEMBAGIAN_TUGAS.md](./doc/PEMBAGIAN_TUGAS.md).',
  ].join('\n');

  const installBlock = [
    `### Instal melalui VS Code UI`,
    `1. Unduh file \`${vsixName}\` dari [halaman Releases tag \`${tag}\`](${repoUrl}/releases/tag/${tag}).`,
    `2. Buka **Extensions** di VS Code (\`Ctrl+Shift+X\`).`,
    `3. Klik menu \`...\` (kanan atas panel Extensions) → **Install from VSIX...**.`,
    `4. Pilih file \`${vsixName}\`.`,
    ``,
    `### Instal / Update melalui Terminal (CLI)`,
    '```bash',
    `code --install-extension ${vsixName} --force`,
    '```',
  ].join('\n');

  const tableRows = tags.map((t) => {
    const ver = t.replace(/^v/, '');
    const info = summaries.get(ver) ?? { date: '-', summary: 'Lihat CHANGELOG.md' };
    const isLatest = t === tag ? ' *(terbaru)*' : '';
    return `| [\`${t}\`](${repoUrl}/releases/tag/${t})${isLatest} | ${info.date} | \`autoxai-${ver}.vsix\` | ${info.summary} |`;
  });

  const releasesBlock = [
    '| Tag / Release | Tanggal | Paket `.vsix` | Ringkasan |',
    '| --- | --- | --- | --- |',
    ...tableRows,
  ].join('\n');

  readme = replaceBlock(readme, 'AUTOXAI_STATUS', statusBlock);
  readme = replaceBlock(readme, 'AUTOXAI_INSTALL', installBlock);
  readme = replaceBlock(readme, 'AUTOXAI_RELEASES', releasesBlock);

  writeFileSync(readmePath, readme, 'utf8');
  console.log(`README.md disinkronkan ke ${tag} (${tags.length} tag terdeteksi).`);
}

main();
