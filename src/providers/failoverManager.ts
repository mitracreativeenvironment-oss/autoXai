import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import type { ApiConfigManager } from '../config/apiConfigManager';
import type {
  FailoverEvent,
  ProviderCooldownInfo,
  ProviderFailoverStats,
  ProviderProfile,
} from '../shared/providers';
import { classifyUnknownError } from './errors';
import { rankProvidersForRoute, type RouteRequirement } from './modelRouter';

const MAX_FAILOVER_EVENTS = 30;
const STATS_STORAGE_KEY = 'autoxai.failover.stats.v1';

export class ModelFailoverManager implements vscode.Disposable {
  private readonly cooldowns = new Map<string, ProviderCooldownInfo>();
  private readonly events: FailoverEvent[] = [];
  private fallbackActive = false;
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  public readonly onDidChange = this.changeEmitter.event;

  constructor(
    private readonly configManager: ApiConfigManager,
    private readonly globalState?: vscode.Memento,
  ) {}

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

  public getStats(): ProviderFailoverStats[] {
    const raw = this.globalState?.get<Record<string, ProviderFailoverStats>>(
      STATS_STORAGE_KEY,
      {},
    );
    const map = raw && typeof raw === 'object' ? raw : {};
    return Object.values(map).sort(
      (a, b) =>
        b.successCount + b.failureCount - (a.successCount + a.failureCount),
    );
  }

  public async resetStats(): Promise<void> {
    await this.globalState?.update(STATS_STORAGE_KEY, {});
    this.changeEmitter.fire();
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
      context: { switched: boolean; switchedFrom?: string; model?: string },
    ) => Promise<T>,
    options?: {
      signal?: AbortSignal;
      route?: RouteRequirement;
      preferredModel?: string;
    },
  ): Promise<{
    result: T;
    provider: ProviderProfile;
    switched: boolean;
    switchedFrom?: string;
  }> {
    const autoFailover = vscode.workspace
      .getConfiguration('autoxai')
      .get<boolean>('autoFailover', true);

    const baseChain = this.getFallbackChain();
    if (baseChain.length === 0) {
      throw new Error(
        'Belum ada provider AI yang aktif. Tambahkan provider di tab Providers.',
      );
    }

    const chain = options?.route
      ? rankProvidersForRoute(baseChain, options.route)
      : baseChain;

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
      const startedAt = Date.now();

      try {
        const result = await operation(candidate, apiKey, {
          switched,
          switchedFrom,
          model: options?.preferredModel,
        });
        const latencyMs = Date.now() - startedAt;
        this.cooldowns.delete(candidate.id);
        this.fallbackActive = switched;
        await this.recordStat(candidate, {
          success: true,
          latencyMs,
          failoverIn: switched,
        });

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
        await this.recordStat(candidate, {
          success: false,
          failoverOut: Boolean(classified.retryable && autoFailover && next),
        });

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

  private async recordStat(
    provider: ProviderProfile,
    outcome: {
      success: boolean;
      latencyMs?: number;
      failoverOut?: boolean;
      failoverIn?: boolean;
    },
  ): Promise<void> {
    if (!this.globalState) {
      return;
    }
    const existingAll = this.globalState.get<
      Record<string, ProviderFailoverStats>
    >(STATS_STORAGE_KEY, {});
    const current: ProviderFailoverStats = existingAll[provider.id] ?? {
      providerId: provider.id,
      label: provider.label,
      successCount: 0,
      failureCount: 0,
      failoverOutCount: 0,
      failoverInCount: 0,
      totalLatencyMs: 0,
      avgLatencyMs: 0,
    };

    const successCount = current.successCount + (outcome.success ? 1 : 0);
    const failureCount = current.failureCount + (outcome.success ? 0 : 1);
    const totalLatencyMs =
      current.totalLatencyMs +
      (outcome.success && outcome.latencyMs ? outcome.latencyMs : 0);

    existingAll[provider.id] = {
      ...current,
      label: provider.label,
      successCount,
      failureCount,
      failoverOutCount:
        current.failoverOutCount + (outcome.failoverOut ? 1 : 0),
      failoverInCount: current.failoverInCount + (outcome.failoverIn ? 1 : 0),
      totalLatencyMs,
      avgLatencyMs:
        successCount > 0 ? Math.round(totalLatencyMs / successCount) : 0,
      lastUsedAt: new Date().toISOString(),
    };

    await this.globalState.update(STATS_STORAGE_KEY, existingAll);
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
