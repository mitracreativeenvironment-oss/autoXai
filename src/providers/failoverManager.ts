import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import type { ApiConfigManager } from '../config/apiConfigManager';
import type {
  FailoverEvent,
  ProviderCooldownInfo,
  ProviderProfile,
} from '../shared/providers';
import { classifyUnknownError } from './errors';

const MAX_FAILOVER_EVENTS = 30;

export class ModelFailoverManager implements vscode.Disposable {
  private readonly cooldowns = new Map<string, ProviderCooldownInfo>();
  private readonly events: FailoverEvent[] = [];
  private fallbackActive = false;
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  public readonly onDidChange = this.changeEmitter.event;

  constructor(private readonly configManager: ApiConfigManager) {}

  public isFallbackActive(): boolean {
    this.pruneExpiredCooldowns();
    return this.fallbackActive;
  }

  public getCooldowns(): ProviderCooldownInfo[] {
    this.pruneExpiredCooldowns();
    return Array.from(this.cooldowns.values());
  }

  public getEvents(): FailoverEvent[] {
    return [...this.events];
  }

  public clearCooldowns(): void {
    this.cooldowns.clear();
    this.fallbackActive = false;
    this.changeEmitter.fire();
  }

  public clearCooldown(providerId: string): void {
    if (this.cooldowns.delete(providerId)) {
      this.fallbackActive = this.cooldowns.size > 0;
      this.changeEmitter.fire();
    }
  }

  public getFallbackChain(): ProviderProfile[] {
    this.pruneExpiredCooldowns();
    const enabled = this.configManager.list().filter((p) => p.enabled);
    if (enabled.length === 0) {
      return [];
    }
    const activeId = this.configManager.getActiveProviderId();
    const ordered = [...enabled];
    if (activeId) {
      const idx = ordered.findIndex((p) => p.id === activeId);
      if (idx > 0) {
        const [active] = ordered.splice(idx, 1);
        ordered.unshift(active);
      }
    }

    const healthy = ordered.filter((p) => !this.cooldowns.has(p.id));
    const cooling = ordered.filter((p) => this.cooldowns.has(p.id));
    return [...healthy, ...cooling];
  }

  public markFailure(
    provider: ProviderProfile,
    reason: string,
    cooldownMs: number,
    statusCode?: number,
  ): void {
    if (cooldownMs <= 0) {
      return;
    }
    this.cooldowns.set(provider.id, {
      providerId: provider.id,
      untilTimestamp: Date.now() + cooldownMs,
      reason,
      statusCode,
    });
    this.changeEmitter.fire();
  }

  public async executeWithFailover<T>(
    operation: (
      provider: ProviderProfile,
      apiKey: string | undefined,
      context: { switched: boolean; switchedFrom?: string },
    ) => Promise<T>,
    options?: { signal?: AbortSignal },
  ): Promise<{ result: T; provider: ProviderProfile; switched: boolean; switchedFrom?: string }> {
    const autoFailover = vscode.workspace
      .getConfiguration('autoxai')
      .get<boolean>('autoFailover', true);

    const chain = this.getFallbackChain();
    if (chain.length === 0) {
      throw new Error(
        'Belum ada provider AI yang aktif. Tambahkan provider di tab Providers.',
      );
    }

    const candidates = autoFailover ? chain : [chain[0]];
    const primary = candidates[0];
    let lastError: Error | undefined;

    for (let i = 0; i < candidates.length; i += 1) {
      if (options?.signal?.aborted) {
        const cancelErr = new Error('Permintaan dibatalkan oleh pengguna.');
        cancelErr.name = 'AbortError';
        throw cancelErr;
      }

      const candidate = candidates[i];
      const apiKey = await this.configManager.getApiKey(candidate.id);
      const switched = i > 0;
      const switchedFrom = switched ? primary.label : undefined;

      try {
        const result = await operation(candidate, apiKey, { switched, switchedFrom });
        this.cooldowns.delete(candidate.id);
        this.fallbackActive = switched;
        if (switched) {
          await this.configManager.setActive(candidate.id);
          void vscode.window.showInformationMessage(
            `autoXai: Otomatis berpindah dari ${primary.label} ke ${candidate.label} (${candidate.defaultModel || 'default'}).`,
          );
        }
        this.changeEmitter.fire();
        return { result, provider: candidate, switched, switchedFrom };
      } catch (err) {
        if (options?.signal?.aborted) {
          throw err;
        }
        const classified = classifyUnknownError(err, candidate.timeoutMs);
        lastError = classified;

        const next = candidates[i + 1];
        if (classified.retryable) {
          this.markFailure(
            candidate,
            classified.message,
            classified.cooldownMs,
            classified.statusCode,
          );
        }

        this.pushEvent({
          id: randomUUID(),
          timestamp: new Date().toISOString(),
          fromProviderId: candidate.id,
          fromLabel: candidate.label,
          fromModel: candidate.defaultModel || '-',
          toProviderId: next?.id,
          toLabel: next?.label,
          toModel: next?.defaultModel || undefined,
          reason: classified.message,
          statusCode: classified.statusCode,
        });

        if (!classified.retryable || !autoFailover || !next) {
          break;
        }

        void vscode.window.showWarningMessage(
          `autoXai: ${candidate.label} bermasalah (${classified.message}). Berpindah otomatis ke ${next.label}...`,
        );
      }
    }

    throw lastError ?? new Error('Semua provider AI gagal dihubungi.');
  }

  private pushEvent(event: FailoverEvent): void {
    this.events.unshift(event);
    if (this.events.length > MAX_FAILOVER_EVENTS) {
      this.events.length = MAX_FAILOVER_EVENTS;
    }
    this.changeEmitter.fire();
  }

  private pruneExpiredCooldowns(): void {
    const now = Date.now();
    let changed = false;
    for (const [id, info] of this.cooldowns.entries()) {
      if (info.untilTimestamp <= now) {
        this.cooldowns.delete(id);
        changed = true;
      }
    }
    if (changed && this.cooldowns.size === 0) {
      this.fallbackActive = false;
    }
  }

  public dispose(): void {
    this.changeEmitter.dispose();
  }
}
