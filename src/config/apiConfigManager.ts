import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import {
  inferDefaultCapabilities,
  inferDefaultRole,
  type ProviderCapability,
  type ProviderInput,
  type ProviderProfile,
  type ProviderRole,
  type ProviderTestResult,
  type ProviderType,
} from '../shared/providers';

const PROVIDERS_STORAGE_KEY = 'autoxai.providers.v1';
const ACTIVE_PROVIDER_KEY = 'autoxai.activeProviderId.v1';
const SECRET_KEY_PREFIX = 'autoxai.providerKey.';
const DEFAULT_TIMEOUT_MS = 30_000;
const MIN_TIMEOUT_MS = 3_000;
const MAX_TIMEOUT_MS = 600_000;

interface StoredProviderRecord {
  id: string;
  label: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
  models: string[];
  enabled: boolean;
  priority: number;
  timeoutMs: number;
  customHeaders: Record<string, string>;
  capabilities?: ProviderCapability[];
  role?: ProviderRole;
  hasApiKey: boolean;
  apiKeyHint?: string;
  lastTest?: ProviderTestResult;
  createdAt: string;
  updatedAt: string;
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Base URL tidak boleh kosong.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Base URL tidak valid: ${trimmed}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Base URL harus menggunakan protokol http:// atau https://.');
  }
  return trimmed;
}

export function buildKeyHint(apiKey: string): string | undefined {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.length < 10) {
    return '••••';
  }
  return `••••${trimmed.slice(-4)}`;
}

function clampTimeout(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_TIMEOUT_MS;
  }
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.round(value)));
}

function sanitizeHeaders(headers?: Record<string, string>): Record<string, string> {
  if (!headers) {
    return {};
  }
  const clean: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(headers)) {
    const key = rawKey.trim();
    const value = String(rawValue ?? '').trim();
    if (key && value) {
      clean[key] = value;
    }
  }
  return clean;
}

function normalizeModels(models: string[] | undefined, defaultModel: string): string[] {
  const set = new Set<string>();
  const trimmedDefault = defaultModel.trim();
  if (trimmedDefault) {
    set.add(trimmedDefault);
  }
  if (Array.isArray(models)) {
    for (const m of models) {
      const t = String(m).trim();
      if (t) {
        set.add(t);
      }
    }
  }
  return Array.from(set);
}

export class ApiConfigManager implements vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  public readonly onDidChange = this.changeEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  public list(): ProviderProfile[] {
    const records = this.readRecords();
    return records
      .sort((a, b) => a.priority - b.priority)
      .map((r) => ({
        ...r,
        customHeaders: { ...r.customHeaders },
        models: [...r.models],
        capabilities:
          Array.isArray(r.capabilities) && r.capabilities.length > 0
            ? [...r.capabilities]
            : inferDefaultCapabilities(r.type, r.defaultModel),
        role: r.role ?? inferDefaultRole(r.type, r.defaultModel),
      }));
  }

  public get(id: string): ProviderProfile | undefined {
    return this.list().find((p) => p.id === id);
  }

  public getActiveProviderId(): string | null {
    const stored = this.context.globalState.get<string | null>(ACTIVE_PROVIDER_KEY, null);
    const records = this.readRecords();
    if (stored && records.some((r) => r.id === stored)) {
      return stored;
    }
    const firstEnabled = records.sort((a, b) => a.priority - b.priority).find((r) => r.enabled);
    return firstEnabled?.id ?? records[0]?.id ?? null;
  }

  public getActiveProvider(): ProviderProfile | undefined {
    const id = this.getActiveProviderId();
    return id ? this.get(id) : undefined;
  }

  public async getApiKey(id: string): Promise<string | undefined> {
    const key = await this.context.secrets.get(`${SECRET_KEY_PREFIX}${id}`);
    return key && key.trim().length > 0 ? key.trim() : undefined;
  }

  public async restoreProvider(profile: ProviderProfile, apiKey?: string): Promise<void> {
    const records = this.readRecords().filter((r) => r.id !== profile.id);
    const hasApiKey = Boolean(apiKey && apiKey.trim().length > 0);
    if (hasApiKey && apiKey) {
      await this.context.secrets.store(`${SECRET_KEY_PREFIX}${profile.id}`, apiKey.trim());
    }
    const record: StoredProviderRecord = {
      ...profile,
      models: [...profile.models],
      customHeaders: { ...profile.customHeaders },
      hasApiKey: hasApiKey || profile.hasApiKey,
      apiKeyHint: hasApiKey && apiKey ? buildKeyHint(apiKey) : profile.apiKeyHint,
    };
    records.push(record);
    const normalized = records
      .sort((a, b) => a.priority - b.priority)
      .map((r, index) => ({ ...r, priority: index }));
    await this.writeRecords(normalized);
    this.changeEmitter.fire();
  }

  public async save(input: ProviderInput): Promise<ProviderProfile> {
    const label = input.label.trim();
    if (!label) {
      throw new Error('Nama provider tidak boleh kosong.');
    }
    const baseUrl = normalizeBaseUrl(input.baseUrl);
    const defaultModel = input.defaultModel.trim();
    const now = new Date().toISOString();
    const records = this.readRecords();

    if (input.id) {
      const index = records.findIndex((r) => r.id === input.id);
      if (index === -1) {
        throw new Error('Provider tidak ditemukan.');
      }
      const existing = records[index];
      let hasApiKey = existing.hasApiKey;
      let apiKeyHint = existing.apiKeyHint;

      if (input.clearApiKey) {
        await this.context.secrets.delete(`${SECRET_KEY_PREFIX}${existing.id}`);
        hasApiKey = false;
        apiKeyHint = undefined;
      } else if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
        const trimmedKey = input.apiKey.trim();
        await this.context.secrets.store(`${SECRET_KEY_PREFIX}${existing.id}`, trimmedKey);
        hasApiKey = true;
        apiKeyHint = buildKeyHint(trimmedKey);
      }

      const updated: StoredProviderRecord = {
        ...existing,
        label,
        type: input.type,
        baseUrl,
        defaultModel,
        models: normalizeModels(input.models ?? existing.models, defaultModel),
        enabled: input.enabled ?? existing.enabled,
        timeoutMs: input.timeoutMs !== undefined ? clampTimeout(input.timeoutMs) : existing.timeoutMs,
        customHeaders:
          input.customHeaders !== undefined
            ? sanitizeHeaders(input.customHeaders)
            : existing.customHeaders,
        capabilities:
          input.capabilities && input.capabilities.length > 0
            ? Array.from(new Set(input.capabilities))
            : existing.capabilities && existing.capabilities.length > 0
              ? existing.capabilities
              : inferDefaultCapabilities(input.type, defaultModel),
        role: input.role ?? existing.role ?? inferDefaultRole(input.type, defaultModel),
        hasApiKey,
        apiKeyHint,
        updatedAt: now,
      };
      records[index] = updated;
      await this.writeRecords(records);
      this.changeEmitter.fire();
      return this.get(updated.id)!;
    }

    const id = randomUUID();
    const trimmedKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    const hasApiKey = trimmedKey.length > 0;
    if (hasApiKey) {
      await this.context.secrets.store(`${SECRET_KEY_PREFIX}${id}`, trimmedKey);
    }

    const maxPriority = records.reduce((max, r) => Math.max(max, r.priority), -1);
    const created: StoredProviderRecord = {
      id,
      label,
      type: input.type,
      baseUrl,
      defaultModel,
      models: normalizeModels(input.models, defaultModel),
      enabled: input.enabled ?? true,
      priority: maxPriority + 1,
      timeoutMs: clampTimeout(input.timeoutMs),
      customHeaders: sanitizeHeaders(input.customHeaders),
      capabilities:
        input.capabilities && input.capabilities.length > 0
          ? Array.from(new Set(input.capabilities))
          : inferDefaultCapabilities(input.type, defaultModel),
      role: input.role ?? inferDefaultRole(input.type, defaultModel),
      hasApiKey,
      apiKeyHint: hasApiKey ? buildKeyHint(trimmedKey) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    records.push(created);
    await this.writeRecords(records);

    if (!this.context.globalState.get<string | null>(ACTIVE_PROVIDER_KEY, null)) {
      await this.context.globalState.update(ACTIVE_PROVIDER_KEY, id);
    }

    this.changeEmitter.fire();
    return this.get(created.id)!;
  }

  public async delete(id: string): Promise<boolean> {
    const records = this.readRecords();
    const remaining = records.filter((r) => r.id !== id);
    if (remaining.length === records.length) {
      return false;
    }

    await this.context.secrets.delete(`${SECRET_KEY_PREFIX}${id}`);
    const reindexed = remaining
      .sort((a, b) => a.priority - b.priority)
      .map((r, index) => ({ ...r, priority: index }));
    await this.writeRecords(reindexed);

    const activeId = this.context.globalState.get<string | null>(ACTIVE_PROVIDER_KEY, null);
    if (activeId === id) {
      const nextActive = reindexed.find((r) => r.enabled)?.id ?? reindexed[0]?.id ?? null;
      await this.context.globalState.update(ACTIVE_PROVIDER_KEY, nextActive);
    }

    this.changeEmitter.fire();
    return true;
  }

  public async setActive(id: string): Promise<void> {
    const target = this.get(id);
    if (!target) {
      throw new Error('Provider tidak ditemukan.');
    }
    await this.context.globalState.update(ACTIVE_PROVIDER_KEY, id);
    this.changeEmitter.fire();
  }

  public async toggleEnabled(id: string, enabled: boolean): Promise<void> {
    const records = this.readRecords();
    const index = records.findIndex((r) => r.id === id);
    if (index === -1) {
      throw new Error('Provider tidak ditemukan.');
    }
    records[index] = {
      ...records[index],
      enabled,
      updatedAt: new Date().toISOString(),
    };
    await this.writeRecords(records);
    this.changeEmitter.fire();
  }

  public async movePriority(id: string, direction: 'up' | 'down'): Promise<void> {
    const sorted = this.readRecords().sort((a, b) => a.priority - b.priority);
    const index = sorted.findIndex((r) => r.id === id);
    if (index === -1) {
      return;
    }
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= sorted.length) {
      return;
    }
    const temp = sorted[index];
    sorted[index] = sorted[swapIndex];
    sorted[swapIndex] = temp;

    const reindexed = sorted.map((r, idx) => ({ ...r, priority: idx }));
    await this.writeRecords(reindexed);
    this.changeEmitter.fire();
  }

  public async recordTestResult(id: string, result: ProviderTestResult): Promise<void> {
    const records = this.readRecords();
    const index = records.findIndex((r) => r.id === id);
    if (index === -1) {
      return;
    }
    const existing = records[index];
    const mergedModels =
      result.models.length > 0
        ? normalizeModels([...existing.models, ...result.models], existing.defaultModel)
        : existing.models;

    const nextDefault =
      !existing.defaultModel && result.models.length > 0 ? result.models[0] : existing.defaultModel;

    records[index] = {
      ...existing,
      models: mergedModels,
      defaultModel: nextDefault,
      lastTest: result,
      updatedAt: new Date().toISOString(),
    };
    await this.writeRecords(records);
    this.changeEmitter.fire();
  }

  private readRecords(): StoredProviderRecord[] {
    const raw = this.context.globalState.get<StoredProviderRecord[]>(PROVIDERS_STORAGE_KEY, []);
    return Array.isArray(raw) ? raw : [];
  }

  private async writeRecords(records: StoredProviderRecord[]): Promise<void> {
    await this.context.globalState.update(PROVIDERS_STORAGE_KEY, records);
  }

  public dispose(): void {
    this.changeEmitter.dispose();
  }
}
