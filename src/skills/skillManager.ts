import { access, copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as vscode from 'vscode';
import { getAutoxaiPaths } from '../scanner/workspaceScanner';
import type {
  SkillDefinition,
  SkillInput,
  SkillScope,
  SkillsSnapshotPayload,
} from '../shared/workspace';

const ACTIVE_SKILLS_KEY = 'autoxai.skills.activeIds.v1';
const SEEDED_VERSION_KEY = 'autoxai.skills.seededDefaultVersion.v1';
const DEFAULT_SKILLS_SEED_VERSION = '1.5.0-241skills';
const MAX_INLINE_SKILLS = 5;
const MAX_SKILLS_PROMPT_CHARS = 18_000;

export function selectRelevantSkillsForPrompt(
  activeSkills: SkillDefinition[],
  userPrompt?: string,
  extraSkill?: SkillDefinition,
): { selected: SkillDefinition[]; omittedCount: number } {
  const poolMap = new Map<string, SkillDefinition>();
  for (const s of activeSkills) {
    poolMap.set(s.id, s);
  }
  if (extraSkill) {
    poolMap.set(extraSkill.id, extraSkill);
  }
  const pool = Array.from(poolMap.values());
  if (pool.length === 0) {
    return { selected: [], omittedCount: 0 };
  }

  const totalBodyChars = pool.reduce((sum, s) => sum + s.body.length + s.description.length, 0);
  if (pool.length <= MAX_INLINE_SKILLS && totalBodyChars <= MAX_SKILLS_PROMPT_CHARS) {
    return { selected: pool, omittedCount: 0 };
  }

  const tokens = Array.from(
    new Set(
      (userPrompt ?? '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3),
    ),
  );

  const scoreSkill = (skill: SkillDefinition): number => {
    if (extraSkill && skill.id === extraSkill.id) {
      return Number.MAX_SAFE_INTEGER;
    }
    let score = skill.scope === 'workspace' ? 2 : 0;
    const nameLower = `${skill.name} ${skill.slug}`.toLowerCase();
    const metaLower = `${skill.description} ${skill.tags.join(' ')}`.toLowerCase();
    for (const token of tokens) {
      if (nameLower.includes(token)) {
        score += 5;
      } else if (metaLower.includes(token)) {
        score += 2;
      }
    }
    return score;
  };

  const ranked = pool
    .map((skill, index) => ({ skill, index, score: scoreSkill(skill) }))
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));

  const selected: SkillDefinition[] = [];
  let usedChars = 0;

  for (const item of ranked) {
    if (selected.length >= MAX_INLINE_SKILLS) {
      break;
    }
    const estChars = item.skill.name.length + item.skill.description.length + item.skill.body.length;
    if (selected.length > 0 && usedChars + estChars > MAX_SKILLS_PROMPT_CHARS) {
      break;
    }
    selected.push(item.skill);
    usedChars += estChars;
  }

  return { selected, omittedCount: Math.max(0, pool.length - selected.length) };
}

function toSlug(raw: string): string {
  const slug = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'skill-baru';
}

function parseFrontmatter(content: string): {
  name?: string;
  description?: string;
  tags: string[];
  body: string;
} {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { tags: [], body: content.trim() };
  }
  const front = match[1];
  const body = match[2].trim();
  let name: string | undefined;
  let description: string | undefined;
  const tags: string[] = [];

  for (const rawLine of front.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const idx = line.indexOf(':');
    if (idx <= 0) {
      continue;
    }
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line
      .slice(idx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');

    if (key === 'name' && val) {
      name = val;
    } else if (key === 'description' && val) {
      description = val;
    } else if (key === 'tags' && val) {
      const cleaned = val.replace(/^\[|\]$/g, '');
      for (const t of cleaned.split(',')) {
        const tag = t.trim().replace(/^["']|["']$/g, '');
        if (tag) {
          tags.push(tag);
        }
      }
    }
  }

  return { name, description, tags, body };
}

function serializeSkillMarkdown(input: {
  name: string;
  description: string;
  tags: string[];
  body: string;
}): string {
  const tagLine =
    input.tags.length > 0 ? `tags: [${input.tags.map((t) => t.trim()).filter(Boolean).join(', ')}]` : null;
  const front = [
    '---',
    `name: ${input.name.trim()}`,
    `description: ${input.description.trim()}`,
    ...(tagLine ? [tagLine] : []),
    '---',
  ].join('\n');
  return `${front}\n\n${input.body.trim()}\n`;
}

async function readSkillsFromDir(
  dirPath: string,
  scope: SkillScope,
  activeSet: Set<string>,
): Promise<SkillDefinition[]> {
  const results: SkillDefinition[] = [];
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    let filePath: string | null = null;
    let fallbackSlug = '';

    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      filePath = join(dirPath, entry.name);
      fallbackSlug = toSlug(entry.name.replace(/\.md$/i, ''));
    } else if (entry.isDirectory()) {
      const candidate = join(dirPath, entry.name, 'SKILL.md');
      try {
        await readFile(candidate, 'utf8');
        filePath = candidate;
        fallbackSlug = toSlug(entry.name);
      } catch {
        filePath = null;
      }
    }

    if (!filePath) {
      continue;
    }

    try {
      const raw = await readFile(filePath, 'utf8');
      const parsed = parseFrontmatter(raw);
      const name = parsed.name || fallbackSlug;
      const slug = toSlug(name);
      const id = `${scope}:${slug}`;
      results.push({
        id,
        slug,
        name,
        description: parsed.description || 'Skill kustom tanpa deskripsi',
        tags: parsed.tags,
        body: parsed.body,
        scope,
        filePath,
        active: activeSet.has(id),
      });
    } catch {
      // Skip unreadable file safely
    }
  }

  return results.sort((a, b) => a.name.localeCompare(b.name));
}

export class SkillManager implements vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  public readonly onDidChange = this.changeEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  private get globalSkillsDir(): string {
    return join(this.context.globalStorageUri.fsPath, 'skills');
  }

  private get workspaceSkillsDir(): string | null {
    const folder = vscode.workspace.workspaceFolders?.[0];
    return folder ? getAutoxaiPaths(folder.uri.fsPath).skillsDir : null;
  }

  private get activeStorage(): vscode.Memento {
    return vscode.workspace.workspaceFolders?.length
      ? this.context.workspaceState
      : this.context.globalState;
  }

  public getActiveSkillIds(): string[] {
    const raw = this.activeStorage.get<string[]>(ACTIVE_SKILLS_KEY, []);
    return Array.isArray(raw) ? raw : [];
  }

  public async seedDefaultSkills(options?: { force?: boolean }): Promise<number> {
    const alreadySeeded = this.context.globalState.get<string | null>(SEEDED_VERSION_KEY, null);
    if (!options?.force && alreadySeeded === DEFAULT_SKILLS_SEED_VERSION) {
      return 0;
    }

    const bundleDir = join(this.context.extensionUri.fsPath, 'assets', 'default-skills');
    let entries;
    try {
      entries = await readdir(bundleDir, { withFileTypes: true });
    } catch {
      return 0;
    }

    await mkdir(this.globalSkillsDir, { recursive: true });
    let added = 0;

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const srcFile = join(bundleDir, entry.name, 'SKILL.md');
      const destDir = join(this.globalSkillsDir, entry.name);
      const destFile = join(destDir, 'SKILL.md');

      try {
        await access(srcFile);
      } catch {
        continue;
      }

      try {
        await access(destFile);
        continue; // Never overwrite user-edited or already-present skills
      } catch {
        await mkdir(destDir, { recursive: true });
        await copyFile(srcFile, destFile);
        added += 1;
      }
    }

    await this.context.globalState.update(SEEDED_VERSION_KEY, DEFAULT_SKILLS_SEED_VERSION);
    if (added > 0) {
      this.changeEmitter.fire();
    }
    return added;
  }

  public async listSkills(): Promise<SkillDefinition[]> {
    const activeSet = new Set(this.getActiveSkillIds());
    const globalSkills = await readSkillsFromDir(this.globalSkillsDir, 'global', activeSet);
    const workspaceDir = this.workspaceSkillsDir;
    const workspaceSkills = workspaceDir
      ? await readSkillsFromDir(workspaceDir, 'workspace', activeSet)
      : [];
    return [...workspaceSkills, ...globalSkills];
  }

  public async getSnapshot(languageId?: string): Promise<SkillsSnapshotPayload> {
    const skills = await this.listSkills();
    const activeSkillIds = skills.filter((s) => s.active).map((s) => s.id);
    const suggestedSkillIds = this.suggestSkillIds(skills, languageId);
    return { skills, activeSkillIds, suggestedSkillIds };
  }

  public async toggleActive(id: string, active: boolean): Promise<void> {
    const current = new Set(this.getActiveSkillIds());
    if (active) {
      current.add(id);
    } else {
      current.delete(id);
    }
    await this.activeStorage.update(ACTIVE_SKILLS_KEY, Array.from(current));
    this.changeEmitter.fire();
  }

  public async setAllActive(active: boolean): Promise<number> {
    if (!active) {
      await this.activeStorage.update(ACTIVE_SKILLS_KEY, []);
      this.changeEmitter.fire();
      return 0;
    }
    const skills = await this.listSkills();
    const allIds = skills.map((s) => s.id);
    await this.activeStorage.update(ACTIVE_SKILLS_KEY, allIds);
    this.changeEmitter.fire();
    return allIds.length;
  }

  public async saveSkill(input: SkillInput): Promise<SkillDefinition> {
    const name = input.name.trim();
    if (!name) {
      throw new Error('Nama skill tidak boleh kosong.');
    }
    const slug = toSlug(name);
    const markdown = serializeSkillMarkdown({
      name,
      description: input.description.trim() || 'Skill AI kustom',
      tags: input.tags,
      body: input.body.trim() || '# Instruksi\nJelaskan alur kerja skill di sini.',
    });

    const targetDir =
      input.scope === 'workspace' ? this.workspaceSkillsDir : this.globalSkillsDir;
    if (!targetDir) {
      throw new Error('Tidak ada folder workspace terbuka untuk menyimpan skill proyek.');
    }

    let targetPath: string;
    if (input.id) {
      const existing = (await this.listSkills()).find((s) => s.id === input.id);
      if (existing && existing.scope === input.scope) {
        targetPath = existing.filePath;
      } else {
        targetPath = join(targetDir, slug, 'SKILL.md');
      }
    } else {
      targetPath = join(targetDir, slug, 'SKILL.md');
    }

    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, markdown, 'utf8');

    const newId = `${input.scope}:${slug}`;
    this.changeEmitter.fire();
    const loaded = (await this.listSkills()).find((s) => s.filePath === targetPath || s.id === newId);
    if (!loaded) {
      throw new Error('Skill tersimpan tetapi gagal dibaca ulang.');
    }
    return loaded;
  }

  public async deleteSkill(id: string): Promise<boolean> {
    const target = (await this.listSkills()).find((s) => s.id === id);
    if (!target) {
      return false;
    }

    const isNestedSkillMd = target.filePath.toLowerCase().endsWith('skill.md');
    const removePath = isNestedSkillMd ? dirname(target.filePath) : target.filePath;
    await rm(removePath, { recursive: true, force: true });

    await this.toggleActive(id, false);
    this.changeEmitter.fire();
    return true;
  }

  public async findBySlug(slugOrName: string): Promise<SkillDefinition | undefined> {
    const targetSlug = toSlug(slugOrName);
    const skills = await this.listSkills();
    return skills.find((s) => s.slug === targetSlug || s.name.toLowerCase() === slugOrName.toLowerCase());
  }

  public async buildPromptContext(
    extraSkill?: SkillDefinition,
    userPrompt?: string,
  ): Promise<string | null> {
    const all = await this.listSkills();
    const active = all.filter((s) => s.active);
    const { selected, omittedCount } = selectRelevantSkillsForPrompt(
      active,
      userPrompt,
      extraSkill,
    );

    if (selected.length === 0) {
      return null;
    }

    const blocks = selected.map((skill) => {
      const body =
        skill.body.length > 6_000 ? `${skill.body.slice(0, 6_000)}\n...(dipotong)` : skill.body;
      return `### Skill: ${skill.name}\n_${skill.description}_\n\n${body}`;
    });
    const footer =
      omittedCount > 0
        ? `\n\n_(Catatan: ${omittedCount} skill aktif lainnya tidak dimuat penuh agar hemat konteks. Pengguna dapat memanggil skill spesifik lewat \`/skill <nama>\`.)_`
        : '';
    return `## Skill AI Aktif\nIkuti instruksi skill berikut saat relevan dengan permintaan pengguna:\n\n${blocks.join('\n\n---\n\n')}${footer}`;
  }

  private suggestSkillIds(skills: SkillDefinition[], languageId?: string): string[] {
    if (!languageId) {
      return [];
    }
    const lang = languageId.toLowerCase();
    return skills
      .filter((s) => !s.active)
      .filter((s) => {
        const hay = `${s.name} ${s.description} ${s.tags.join(' ')}`.toLowerCase();
        return hay.includes(lang);
      })
      .map((s) => s.id)
      .slice(0, 3);
  }

  public dispose(): void {
    this.changeEmitter.dispose();
  }
}
