import type {
  AIChatMode,
  AIQuantAdvice,
  AssetMicrostructure,
  AssetSummary,
  CandlePoint,
  CryptoKlineSource,
  KlineSourceConfig,
  LLMConfig,
  NewsAIConfig,
  StockKlineSource,
} from '../types/market';

export interface SecFilingItem {
  id: string;
  symbol: string;
  zhName: string;
  form: string;
  formLabel: string;
  filingDate: string;
  description: string;
  url: string;
  isLiveSec: boolean;
  aiVerdict: {
    sentiment: 'BULL' | 'NEUTRAL' | 'BEAR';
    label: string;
    score: number;
    analysis: string;
  };
}

export interface InstitutionalHolder {
  name: string;
  zhRole: string;
  sharesPct: number;
  qoqChangePct: number;
  valueBillions: number;
}

export interface SecIntelPayload {
  symbol: string;
  cik: string;
  isLiveSec: boolean;
  filings: SecFilingItem[];
  holders13F: InstitutionalHolder[];
  insiderSummary: {
    recentForm4Count: number;
    netSignal: '偏多增持' | '常规计划减持' | '中性平衡';
    aiTakeaway: string;
  };
}

export interface AssetDetailPayload {
  asset: AssetSummary;
  interval: string;
  klinesLive: boolean;
  klineSourceUsed?: string;
  klineSourceLabel?: string;
  klineFallbackFrom?: string;
  candles: CandlePoint[];
  microstructure: AssetMicrostructure;
  aiAdvice: AIQuantAdvice;
  secIntel?: SecIntelPayload | null;
}

export const CRYPTO_KLINE_PROVIDERS: Array<{
  id: CryptoKlineSource;
  name: string;
  badge: string;
  desc: string;
}> = [
  { id: 'binance', name: 'Binance 币安', badge: 'Binance', desc: '官方公共现货源 · 全球深度最优' },
  { id: 'coinbase', name: 'Coinbase', badge: 'Coinbase', desc: '美股上市合规所 · USD 机构报价' },
  { id: 'kraken', name: 'Kraken', badge: 'Kraken', desc: '欧美老牌合规现货 · 历史数据稳健' },
  { id: 'kucoin', name: 'KuCoin 库币', badge: 'KuCoin', desc: '全球多币种公开现货直连' },
  { id: 'bitstamp', name: 'Bitstamp', badge: 'Bitstamp', desc: '欧洲悠久合规所 · 纯净现货源' },
];

export const STOCK_KLINE_PROVIDERS: Array<{
  id: StockKlineSource;
  name: string;
  badge: string;
  desc: string;
}> = [
  { id: 'yahoo', name: 'Yahoo Finance', badge: 'Yahoo / OpenBB', desc: 'OpenBB 兼容全球美股全周期源' },
  { id: 'eastmoney', name: '东方财富美股', badge: '东方财富', desc: '低延迟直连复权分时与日周 K 线' },
  { id: 'nasdaq', name: 'Nasdaq 官网', badge: 'Nasdaq', desc: '纳斯达克交易所公开日内分时源' },
];

const API_BASE_STORAGE_KEY = 'lumina_api_base_url_v1';
const ENV_API_BASE = (
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL ?? ''
).trim();

export function getApiBaseUrl(): string {
  try {
    const saved = localStorage.getItem(API_BASE_STORAGE_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // ignore
  }
  return ENV_API_BASE.replace(/\/+$/, '');
}

export function setApiBaseUrl(url: string): string {
  const normalized = url.trim().replace(/\/+$/, '');
  try {
    if (normalized) localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
    else localStorage.removeItem(API_BASE_STORAGE_KEY);
  } catch {
    // ignore
  }
  return normalized;
}

export function apiUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

export async function testApiConnection(customBase?: string): Promise<{
  ok: boolean;
  latencyMs: number;
  service?: string;
  error?: string;
}> {
  const base = (customBase ?? getApiBaseUrl()).trim().replace(/\/+$/, '');
  const target = base ? `${base}/api/health` : '/api/health';
  const start = Date.now();
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(6000) });
    const latencyMs = Date.now() - start;
    if (!res.ok) return { ok: false, latencyMs, error: `HTTP ${res.status}` };
    const json = (await res.json()) as { ok?: boolean; service?: string };
    return { ok: Boolean(json.ok), latencyMs, service: json.service };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err) };
  }
}

export interface SearchMarketResult {
  symbol: string;
  displaySymbol: string;
  zhName: string;
  name: string;
  category: 'stock' | 'crypto';
  sector: string;
  price?: number;
  changePercent24h?: number;
  source: string;
}

export async function searchMarketAssets(
  query: string
): Promise<SearchMarketResult[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(q)}`));
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const json = (await res.json()) as { results?: SearchMarketResult[] };
  return json.results ?? [];
}

export async function fetchMarkets(
  extraSymbols?: string[]
): Promise<{
  markets: AssetSummary[];
  updatedAt: string;
}> {
  const qs =
    extraSymbols && extraSymbols.length > 0
      ? `?symbols=${encodeURIComponent(extraSymbols.join(','))}`
      : '';
  const res = await fetch(apiUrl(`/api/markets${qs}`));
  if (!res.ok) throw new Error(`Failed to fetch markets (${res.status})`);
  return (await res.json()) as { markets: AssetSummary[]; updatedAt: string };
}

function buildSourceQuery(sources?: KlineSourceConfig): string {
  if (!sources) return '';
  return `&cryptoSource=${encodeURIComponent(sources.cryptoSource)}&stockSource=${encodeURIComponent(sources.stockSource)}`;
}

export async function fetchAssetDetail(
  symbol: string,
  interval = '1h',
  sources?: KlineSourceConfig
): Promise<AssetDetailPayload> {
  const res = await fetch(
    apiUrl(`/api/asset/${encodeURIComponent(symbol)}/detail?interval=${encodeURIComponent(interval)}${buildSourceQuery(sources)}`)
  );
  if (!res.ok) throw new Error(`Failed to fetch detail for ${symbol}`);
  return (await res.json()) as AssetDetailPayload;
}

export async function fetchAssetKlines(
  symbol: string,
  interval = '1h',
  sources?: KlineSourceConfig
): Promise<{
  candles: CandlePoint[];
  live: boolean;
  sourceUsed?: string;
  sourceLabel?: string;
  fallbackFrom?: string;
}> {
  const res = await fetch(
    apiUrl(`/api/asset/${encodeURIComponent(symbol)}/klines?interval=${encodeURIComponent(interval)}${buildSourceQuery(sources)}`)
  );
  if (!res.ok) throw new Error(`Failed to fetch klines for ${symbol}`);
  return (await res.json()) as {
    candles: CandlePoint[];
    live: boolean;
    sourceUsed?: string;
    sourceLabel?: string;
    fallbackFrom?: string;
  };
}

export interface WatchlistNewsItem {
  id: string;
  symbol: string;
  displaySymbol: string;
  zhName: string;
  category: 'stock' | 'crypto';
  title: string;
  source: string;
  sourceTier: 'S' | 'A' | 'B';
  publishedAt: string;
  url: string;
  relevanceScore: number;
  eventType:
    | '财报/指引'
    | '机构/评级'
    | 'ETF/资金流'
    | '监管/宏观'
    | '链上/生态'
    | '产品/合作'
    | '市场动态';
  corroborationCount: number;
  evaluatedBy: string;
  isCustomAIEvaluated: boolean;
  aiVerdict: {
    sentiment: 'STRONG_BULL' | 'BULL' | 'NEUTRAL' | 'BEAR' | 'STRONG_BEAR';
    label: string;
    score: number;
    horizon: '短线催化' | '中线逻辑' | '情绪扰动';
    pricedInHint: string;
    background?: string;
    analysis: string;
    communityView?: string;
  };
}

export interface WatchlistNewsPayload {
  items: WatchlistNewsItem[];
  secFilings?: SecFilingItem[];
  usedCustomAI?: boolean;
  aiSummaryNote?: string;
  aiWarning?: string;
  summary: {
    total: number;
    filteredOutCount?: number;
    secCount?: number;
    bullCount: number;
    bearCount: number;
    avgScore: number;
  };
  updatedAt: string;
}

import type { CurrencyCode } from '../utils/currency';

export async function fetchFxRates(): Promise<{
  rates: Record<CurrencyCode, number>;
  live: boolean;
  updatedAt: string;
}> {
  const res = await fetch(apiUrl('/api/fx-rates'));
  if (!res.ok) throw new Error(`Failed to fetch FX rates (${res.status})`);
  return (await res.json()) as {
    rates: Record<CurrencyCode, number>;
    live: boolean;
    updatedAt: string;
  };
}

export async function fetchWatchlistNews(
  symbols: string[],
  newsConfig?: NewsAIConfig,
  llmConfig?: LLMConfig
): Promise<WatchlistNewsPayload> {
  const res = await fetch(apiUrl('/api/news'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbols, newsConfig, llmConfig }),
  });
  if (!res.ok) throw new Error(`Failed to fetch news (${res.status})`);
  return (await res.json()) as WatchlistNewsPayload;
}

export interface BacktestTrade {
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  pnlPct: number;
  reason: '止盈触发' | '止损触发' | '信号平仓' | '期末平仓';
}

export interface BacktestResult {
  symbol: string;
  zhName: string;
  prompt: string;
  parsedRuleSummary: string;
  strategyType: 'rsi_reversion' | 'ema_cross' | 'bollinger_bounce' | 'breakout' | 'macd_trend';
  params: {
    stopLossPct: number;
    takeProfitPct: number;
    initialCapital: number;
    feeRateBps: number;
  };
  metrics: {
    totalReturnPct: number;
    buyHoldReturnPct: number;
    alphaPct: number;
    winRatePct: number;
    maxDrawdownPct: number;
    sharpeRatio: number;
    profitFactor: number;
    tradeCount: number;
    finalEquity: number;
    var95Pct: number;
    kellyOptimalPct: number;
  };
  equityCurve: Array<{ time: number; equity: number; benchmark: number }>;
  recentTrades: BacktestTrade[];
  aiVerdict: string;
}

export async function runBacktest(
  symbol: string,
  prompt: string,
  interval = '1h',
  initialCapital = 10000
): Promise<BacktestResult> {
  const res = await fetch(apiUrl('/api/backtest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, prompt, interval, initialCapital }),
  });
  if (!res.ok) throw new Error(`Backtest failed (${res.status})`);
  return (await res.json()) as BacktestResult;
}

export async function sendInvestmentChat(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  watchlist: string[],
  llmConfig: LLMConfig,
  mode: AIChatMode = 'standard',
  newsConfig?: NewsAIConfig
): Promise<{
  reply: string;
  provider: string;
  isCustomLLM: boolean;
  warning?: string;
  newsAction?: {
    patch: Partial<NewsAIConfig>;
    summary: string;
  };
}> {
  const res = await fetch(apiUrl('/api/ai/chat'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, watchlist, llmConfig, mode, newsConfig }),
  });
  if (!res.ok) throw new Error(`Chat failed (${res.status})`);
  return (await res.json()) as {
    reply: string;
    provider: string;
    isCustomLLM: boolean;
    warning?: string;
    newsAction?: {
      patch: Partial<NewsAIConfig>;
      summary: string;
    };
  };
}

export async function synthesizeAIAdvice(
  symbol: string,
  llmConfig?: LLMConfig
): Promise<{ advice: AIQuantAdvice; llmWarning?: string }> {
  const res = await fetch(apiUrl(`/api/asset/${encodeURIComponent(symbol)}/ai-synthesize`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      llmConfig?.enabled && llmConfig.apiKey
        ? {
            baseUrl: llmConfig.baseUrl,
            apiKey: llmConfig.apiKey,
            model: llmConfig.model,
          }
        : {}
    ),
  });
  if (!res.ok) throw new Error(`AI synthesis failed (${res.status})`);
  return (await res.json()) as { advice: AIQuantAdvice; llmWarning?: string };
}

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
  condition: 'above' | 'below';
  targetPrice: number;
  note: string;
  createdAt: string;
  triggeredAt?: string;
  triggeredPrice?: number;
}

export async function fetchAlertsState(): Promise<{
  config: NtfyConfig;
  alerts: PriceAlert[];
}> {
  const res = await fetch(apiUrl('/api/alerts'));
  if (!res.ok) throw new Error(`Failed to fetch alerts (${res.status})`);
  return (await res.json()) as { config: NtfyConfig; alerts: PriceAlert[] };
}

export async function saveNtfyConfig(
  patch: Partial<NtfyConfig>
): Promise<{ ok: boolean; config: NtfyConfig }> {
  const res = await fetch(apiUrl('/api/alerts/config'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`Failed to save ntfy config (${res.status})`);
  return (await res.json()) as { ok: boolean; config: NtfyConfig };
}

export async function createAlertApi(payload: {
  symbol: string;
  displaySymbol: string;
  zhName: string;
  condition: 'above' | 'below';
  targetPrice: number;
  note?: string;
}): Promise<{ ok: boolean; alert: PriceAlert; config: NtfyConfig; alerts: PriceAlert[] }> {
  const res = await fetch(apiUrl('/api/alerts'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to create alert (${res.status})`);
  return (await res.json()) as {
    ok: boolean;
    alert: PriceAlert;
    config: NtfyConfig;
    alerts: PriceAlert[];
  };
}

export async function deleteAlertApi(
  id: string
): Promise<{ ok: boolean; config: NtfyConfig; alerts: PriceAlert[] }> {
  const res = await fetch(apiUrl(`/api/alerts/${encodeURIComponent(id)}`), {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Failed to delete alert (${res.status})`);
  return (await res.json()) as { ok: boolean; config: NtfyConfig; alerts: PriceAlert[] };
}

export async function resetAlertApi(
  id: string
): Promise<{ ok: boolean; config: NtfyConfig; alerts: PriceAlert[] }> {
  const res = await fetch(apiUrl(`/api/alerts/${encodeURIComponent(id)}/reset`), {
    method: 'POST',
  });
  if (!res.ok) throw new Error(`Failed to reset alert (${res.status})`);
  return (await res.json()) as { ok: boolean; config: NtfyConfig; alerts: PriceAlert[] };
}

export async function testNtfyPushApi(
  configOverride?: Partial<NtfyConfig>
): Promise<{
  ok: boolean;
  nativeClients?: number;
  status?: number;
  error?: string;
  endpoint?: string;
}> {
  const res = await fetch(apiUrl('/api/alerts/test'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(configOverride ?? {}),
  });
  return (await res.json()) as {
    ok: boolean;
    nativeClients?: number;
    status?: number;
    error?: string;
    endpoint?: string;
  };
}

/**
 * Subscribe to real-time Binance Spot WebSocket mini-tickers for all crypto assets.
 * Automatically fails gracefully if WebSocket is unavailable.
 */
export function connectBinanceTickerStream(
  symbols: string[],
  onTick: (symbol: string, price: number, changePct?: number) => void,
  onStatus?: (connected: boolean) => void
): () => void {
  if (symbols.length === 0) return () => {};
  const streams = symbols.map((s) => `${s.toLowerCase()}@ticker`).join('/');
  let ws: WebSocket | null = null;
  let closed = false;

  try {
    ws = new WebSocket(`wss://data-stream.binance.vision/stream?streams=${streams}`);
    ws.onopen = () => onStatus?.(true);
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          data?: { s?: string; c?: string; P?: string };
        };
        const d = msg.data;
        if (d?.s && d?.c) {
          const price = Number(d.c);
          const pct = d.P !== undefined ? Number(d.P) : undefined;
          if (Number.isFinite(price) && price > 0) {
            onTick(d.s, price, pct);
          }
        }
      } catch {
        // ignore malformed frame
      }
    };
    ws.onerror = () => onStatus?.(false);
    ws.onclose = () => onStatus?.(false);
  } catch {
    onStatus?.(false);
  }

  return () => {
    closed = true;
    if (ws && !closed) ws.close();
    try {
      ws?.close();
    } catch {
      // ignore
    }
  };
}
