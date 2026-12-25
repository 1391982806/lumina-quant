import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getMarketsWithExtras } from './marketData.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'alerts.json');

export type AlertCondition = 'above' | 'below';

export interface NtfyConfig {
  serverUrl: string;
  topic: string;
  enabled: boolean;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  displaySymbol: string;
  zhName: string;
  condition: AlertCondition;
  targetPrice: number; // USD
  note: string;
  createdAt: string;
  triggeredAt?: string;
  triggeredPrice?: number;
}

interface AlertStore {
  config: NtfyConfig;
  alerts: PriceAlert[];
}

function defaultTopic(): string {
  return `lumina-quant-${crypto.randomBytes(4).toString('hex')}`;
}

function loadStore(): AlertStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AlertStore>;
      return {
        config: {
          serverUrl: parsed.config?.serverUrl || 'https://ntfy.sh',
          topic: parsed.config?.topic || defaultTopic(),
          enabled: parsed.config?.enabled ?? true,
        },
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      };
    }
  } catch {
    // fallback below
  }
  const initial: AlertStore = {
    config: {
      serverUrl: 'https://ntfy.sh',
      topic: defaultTopic(),
      enabled: true,
    },
    alerts: [],
  };
  saveStore(initial);
  return initial;
}

function saveStore(store: AlertStore): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('[AlertEngine] Failed to persist alerts:', err);
  }
}

let store: AlertStore = loadStore();

export function getAlertState(): AlertStore {
  return store;
}

export function updateNtfyConfig(patch: Partial<NtfyConfig>): NtfyConfig {
  store = {
    ...store,
    config: {
      serverUrl: (patch.serverUrl ?? store.config.serverUrl).trim().replace(/\/+$/, '') || 'https://ntfy.sh',
      topic: (patch.topic ?? store.config.topic).trim().replace(/[^a-zA-Z0-9_-]/g, '') || store.config.topic,
      enabled: patch.enabled ?? store.config.enabled,
    },
  };
  saveStore(store);
  return store.config;
}

export function createPriceAlert(input: {
  symbol: string;
  displaySymbol: string;
  zhName: string;
  condition: AlertCondition;
  targetPrice: number;
  note?: string;
}): PriceAlert {
  const alert: PriceAlert = {
    id: `al-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    symbol: input.symbol.trim().toUpperCase(),
    displaySymbol: input.displaySymbol.trim().toUpperCase(),
    zhName: input.zhName.trim() || input.displaySymbol,
    condition: input.condition === 'below' ? 'below' : 'above',
    targetPrice: Number(input.targetPrice),
    note: (input.note ?? '').trim(),
    createdAt: new Date().toISOString(),
  };
  store = {
    ...store,
    alerts: [alert, ...store.alerts].slice(0, 80),
  };
  saveStore(store);
  return alert;
}

export function deletePriceAlert(id: string): boolean {
  const before = store.alerts.length;
  store = {
    ...store,
    alerts: store.alerts.filter((a) => a.id !== id),
  };
  if (store.alerts.length !== before) {
    saveStore(store);
    return true;
  }
  return false;
}

export function resetPriceAlert(id: string): PriceAlert | null {
  let updated: PriceAlert | null = null;
  store = {
    ...store,
    alerts: store.alerts.map((a) => {
      if (a.id !== id) return a;
      updated = { ...a, triggeredAt: undefined, triggeredPrice: undefined };
      return updated;
    }),
  };
  if (updated) saveStore(store);
  return updated;
}

export interface AlertPushEvent {
  id: string;
  title: string;
  message: string;
  symbol?: string;
  priority: 'default' | 'high' | 'urgent';
  timestamp: string;
}

type AlertEventListener = (event: AlertPushEvent) => void;
const alertListeners = new Set<AlertEventListener>();
const recentPushEvents: AlertPushEvent[] = [];

export function subscribeAlertEvents(listener: AlertEventListener): () => void {
  alertListeners.add(listener);
  return () => {
    alertListeners.delete(listener);
  };
}

export function getRecentPushEvents(sinceId?: string): AlertPushEvent[] {
  if (!sinceId) return [];
  const idx = recentPushEvents.findIndex((e) => e.id === sinceId);
  if (idx === -1) return [];
  return recentPushEvents.slice(idx + 1);
}

export function getConnectedAlertClients(): number {
  return alertListeners.size;
}

export function broadcastAlertEvent(input: {
  title: string;
  message: string;
  symbol?: string;
  priority?: 'default' | 'high' | 'urgent';
}): AlertPushEvent {
  const evt: AlertPushEvent = {
    id: `ev-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    title: input.title,
    message: input.message,
    symbol: input.symbol,
    priority: input.priority ?? 'high',
    timestamp: new Date().toISOString(),
  };
  recentPushEvents.push(evt);
  if (recentPushEvents.length > 30) {
    recentPushEvents.splice(0, recentPushEvents.length - 30);
  }
  for (const listener of alertListeners) {
    try {
      listener(evt);
    } catch {
      // ignore closed listener
    }
  }
  return evt;
}

export async function sendNtfyPush(payload: {
  title: string;
  message: string;
  priority?: 'default' | 'high' | 'urgent';
  tags?: string[];
  configOverride?: Partial<NtfyConfig>;
}): Promise<{ ok: boolean; status?: number; error?: string; endpoint: string }> {
  const base = (payload.configOverride?.serverUrl ?? store.config.serverUrl).replace(/\/+$/, '');
  const topic = (payload.configOverride?.topic ?? store.config.topic).trim();
  const endpoint = `${base}/${encodeURIComponent(topic)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    // Use ntfy JSON publishing endpoint (supports full UTF-8 Chinese titles cleanly!)
    const res = await fetch(base, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        title: payload.title,
        message: payload.message,
        priority: payload.priority === 'urgent' ? 5 : payload.priority === 'high' ? 4 : 3,
        tags: payload.tags ?? ['chart_with_upwards_trend'],
      }),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `ntfy HTTP ${res.status}`, endpoint };
    }
    return { ok: true, status: res.status, endpoint };
  } catch (err) {
    return { ok: false, error: String(err), endpoint };
  } finally {
    clearTimeout(timer);
  }
}

let monitorRunning = false;

async function checkAlertsTick(): Promise<void> {
  if (!store.config.enabled) return;
  const active = store.alerts.filter((a) => !a.triggeredAt);
  if (active.length === 0) return;

  try {
    const syms = Array.from(new Set(active.map((a) => a.symbol)));
    const markets = await getMarketsWithExtras(syms);
    const bySym = new Map(markets.map((m) => [m.symbol, m]));

    let mutated = false;
    for (const alert of active) {
      const asset = bySym.get(alert.symbol);
      if (!asset || !Number.isFinite(asset.price) || asset.price <= 0) continue;

      const hit =
        (alert.condition === 'above' && asset.price >= alert.targetPrice) ||
        (alert.condition === 'below' && asset.price <= alert.targetPrice);

      if (hit) {
        alert.triggeredAt = new Date().toISOString();
        alert.triggeredPrice = asset.price;
        mutated = true;

        const dirText = alert.condition === 'above' ? '已涨破目标价' : '已跌破预警价';
        const priceStr = asset.price >= 1 ? `$${asset.price.toFixed(2)}` : `$${asset.price.toFixed(5)}`;
        const targetStr = alert.targetPrice >= 1 ? `$${alert.targetPrice.toFixed(2)}` : `$${alert.targetPrice.toFixed(5)}`;

        const title = `Lumina 盯盘预警：${alert.zhName} (${alert.displaySymbol}) ${dirText}`;
        const message = `当前现价 ${priceStr}（24h ${asset.changePercent24h >= 0 ? '+' : ''}${asset.changePercent24h.toFixed(2)}%），触发设定值 ${targetStr}${alert.note ? `\n备注：${alert.note}` : ''}`;

        // 1. Instantly push to all connected native Android Lumina Quant clients via SSE
        broadcastAlertEvent({
          title,
          message,
          symbol: alert.symbol,
          priority: 'high',
        });

        // 2. Also mirror to ntfy if configured
        await sendNtfyPush({
          title,
          message,
          priority: 'high',
          tags: [alert.condition === 'above' ? 'chart_with_upwards_trend' : 'rotating_light'],
        });
      }
    }

    if (mutated) saveStore(store);
  } catch (err) {
    console.error('[AlertEngine] Tick error:', err);
  }
}

export function startAlertMonitor(): void {
  if (monitorRunning) return;
  monitorRunning = true;
  // Poll every 20 seconds on the 24/7 VPS
  setInterval(() => {
    void checkAlertsTick();
  }, 20_000);
}
