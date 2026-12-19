import { readFile, stat } from 'node:fs/promises';
import { basename, extname, relative, resolve, sep } from 'node:path';
import * as vscode from 'vscode';
import { sanitizeMemoryText } from '../memory/privacy';

const MAX_MENTION_FILE_BYTES = 24_000;
const MAX_MENTIONS_PER_PROMPT = 5;

const BLOCKED_EXACT = new Set(['.env', '.npmrc', '.pypirc', 'credentials.json', 'secrets.json']);
const BLOCKED_EXTENSIONS = new Set(['.pem', '.key', '.p12', '.pfx', '.crt', '.cer', '.jks']);

export function isSensitiveFilePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const base = basename(normalized);

  if (
    normalized.includes('/.git/') ||
    normalized.includes('/node_modules/') ||
    normalized.includes('/.ssh/') ||
    normalized.startsWith('.git/') ||
    normalized.startsWith('node_modules/') ||
    normalized.startsWith('.ssh/')
  ) {
    return true;
  }

  if (BLOCKED_EXACT.has(base) || base.startsWith('.env.')) {
    return true;
  }

  if (BLOCKED_EXTENSIONS.has(extname(base))) {
    return true;
  }

  if (/^(id_|autoxai_)/.test(base) && !base.endsWith('.md') && !base.endsWith('.json')) {
    return true;
  }

  return false;
}

export async function searchWorkspaceFiles(query: string, limit = 12): Promise<string[]> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return [];
  }
  const cleanQuery = query.trim().toLowerCase();
  const uris = await vscode.workspace.findFiles(
    '**/*',
    '{**/node_modules/**,**/.git/**,**/dist/**,**/.autoxai/memory/**}',
    120,
  );

  const results: string[] = [];
  for (const uri of uris) {
    const rel = vscode.workspace.asRelativePath(uri, false).replace(/\\/g, '/');
    if (isSensitiveFilePath(rel)) {
      continue;
    }
    if (cleanQuery && !rel.toLowerCase().includes(cleanQuery)) {
      continue;
    }
    results.push(rel);
    if (results.length >= limit) {
      break;
    }
  }
  return results.sort((a, b) => a.localeCompare(b));
}

export interface ResolvedFileMention {
  relativePath: string;
  content: string;
  languageId: string;
}

function guessLanguage(relPath: string): string {
  const ext = extname(relPath).toLowerCase().replace(/^\./, '');
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'tsx',
    js: 'javascript',
    jsx: 'jsx',
    mjs: 'javascript',
    cjs: 'javascript',
    py: 'python',
    md: 'markdown',
    json: 'json',
    yml: 'yaml',
    yaml: 'yaml',
    css: 'css',
    html: 'html',
    sh: 'bash',
    ps1: 'powershell',
  };
  return map[ext] ?? (ext || 'text');
}

export async function resolveFileMentions(input: string): Promise<{
  files: ResolvedFileMention[];
  warnings: string[];
}> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    return { files: [], warnings: [] };
  }

  const matches = input.match(/@([A-Za-z0-9_./\\-]+)/g);
  if (!matches) {
    return { files: [], warnings: [] };
  }

  const uniquePaths = Array.from(
    new Set(matches.map((m) => m.slice(1).replace(/\\/g, '/').replace(/[.,;:!?)]+$/, ''))),
  ).slice(0, MAX_MENTIONS_PER_PROMPT);

  const rootResolved = resolve(folder.uri.fsPath);
  const files: ResolvedFileMention[] = [];
  const warnings: string[] = [];

  for (const rel of uniquePaths) {
    if (!rel) {
      continue;
    }
    const candidatePath = resolve(rootResolved, rel);
    const checkRel = relative(rootResolved, candidatePath);
    if (checkRel.startsWith('..') || checkRel.includes(`${sep}..${sep}`)) {
      warnings.push(`@${rel} dilewati (di luar folder workspace).`);
      continue;
    }

    if (isSensitiveFilePath(checkRel)) {
      warnings.push(`@${rel} dilewati (file sensitif dilindungi).`);
      continue;
    }

    try {
      const info = await stat(candidatePath);
      if (!info.isFile()) {
        continue;
      }
      if (info.size > MAX_MENTION_FILE_BYTES) {
        const buffer = await readFile(candidatePath);
        const sliced = buffer.subarray(0, MAX_MENTION_FILE_BYTES).toString('utf8');
        files.push({
          relativePath: checkRel.replace(/\\/g, '/'),
          content: `${sanitizeMemoryText(sliced)}\n... [dipotong di ${MAX_MENTION_FILE_BYTES} bytes]`,
          languageId: guessLanguage(checkRel),
        });
        continue;
      }
      const raw = await readFile(candidatePath, 'utf8');
      if (raw.includes('\u0000')) {
        warnings.push(`@${rel} dilewati (file biner).`);
        continue;
      }
      files.push({
        relativePath: checkRel.replace(/\\/g, '/'),
        content: sanitizeMemoryText(raw),
        languageId: guessLanguage(checkRel),
      });
    } catch {
      // Skip non-existent @mentions (e.g. normal @user text)
    }
  }

  return { files, warnings };
}
