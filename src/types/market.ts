export type AssetCategory = 'stock' | 'crypto';

export type SignalRating =
  | 'STRONG_BUY'
  | 'BUY'
  | 'HOLD'
  | 'SELL'
  | 'STRONG_SELL';

export interface AssetSummary {
  symbol: string;        // e.g. 'NVDA', 'BTCUSDT'
  displaySymbol: string; // e.g. 'NVDA', 'BTC'
  name: string;          // e.g. 'NVIDIA Corp.', 'Bitcoin'
  zhName: string;        // e.g. '英伟达', '比特币'
  category: AssetCategory;
  sector: string;        // e.g. 'AI 算力', 'Layer 1'
  price: number;
  change24h: number;     // absolute
  changePercent24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;     // USD volume
  marketCap: number;     // USD market cap
  sparkline: number[];
  source: 'Binance' | 'OpenBB / Yahoo' | 'CCXT' | 'Quant Sim';
  isLive: boolean;
  // Fundamental / Derivative metrics
  peRatio?: number;
  eps?: number;
  beta?: number;
  fundingRate?: number;  // crypto perpetual funding rate %
  openInterest?: number; // crypto OI USD
  iv30d: number;         // 30d implied volatility %
  // Quick AI signal preview for the list card
  aiSignal: {
    rating: SignalRating;
    label: string;
    confidence: number;  // 0-100
    score: number;       // -100 to +100
    oneLiner: string;
  };
}

export interface CandlePoint {
  time: number;   // unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OrderBookLevel {
  price: number;
  size: number;
  total: number;
}

export interface ExchangeQuote {
  exchange: string;
  bid: number;
  ask: number;
  last: number;
  spreadBps: number;
  volume24h: number;
  latencyMs: number;
  status: 'live' | 'simulated';
}

export interface VolumeProfileBucket {
  price: number;
  buyVolume: number;
  sellVolume: number;
  totalVolume: number;
  isPOC?: boolean;
  inValueArea?: boolean;
}

export interface LiquidityHeatmapData {
  times: string[];
  prices: number[];
  // [timeIdx, priceIdx, intensity]
  cells: [number, number, number][];
  midLine: number[];
}

export interface VolSurfaceData {
  strikes: number[];    // moneyness % e.g. 80..120
  expiries: string[];   // '7D', '14D', '30D', '60D', '90D', '180D'
  zMatrix: number[][];  // IV % [expiryIdx][strikeIdx]
  atmIV: number;
  skew25d: number;
}

export interface WalletNode {
  id: string;
  label: string;
  group: 'whale' | 'exchange' | 'institution' | 'market_maker' | 'etf';
  balanceUsd: number;
  netFlow24h: number;
}

export interface WalletLink {
  source: string;
  target: string;
  amountUsd: number;
  type: 'inflow' | 'outflow' | 'rebalance';
}

export interface AssetMicrostructure {
  symbol: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  imbalance: number; // -1 to +1
  exchangeQuotes: ExchangeQuote[];
  volumeProfile: {
    buckets: VolumeProfileBucket[];
    poc: number;
    vah: number;
    val: number;
  };
  liquidityHeatmap: LiquidityHeatmapData;
  volSurface: VolSurfaceData;
  walletGraph: {
    nodes: WalletNode[];
    links: WalletLink[];
  };
}

export interface QuantFactor {
  name: string;
  value: string;
  score: number; // -100 to 100
  status: 'bullish' | 'neutral' | 'bearish';
  detail: string;
}

export interface AnalystVote {
  id: string;
  role: string;
  persona: string; // e.g. '多头趋势官', 'Jane Street 风控反方'
  stance: 'BULL' | 'NEUTRAL' | 'BEAR';
  stanceLabel: string;
  confidence: number;
  argument: string;
}

export interface AIQuantAdvice {
  symbol: string;
  generatedAt: string;
  engine: 'Lumina Multi-Factor AI' | 'LLM Enhanced';
  rating: SignalRating;
  label: string;
  confidence: number;
  compositeScore: number; // -100 to 100
  regime: string;         // e.g. '上升趋势加速期', '高位缩量盘整'
  summary: string;
  tradePlan: {
    direction: 'LONG' | 'SHORT' | 'NEUTRAL';
    entryZone: [number, number];
    stopLoss: number;
    takeProfit1: number;
    takeProfit2: number;
    riskReward: number;
    positionSizePct: number; // Kelly-adjusted %
    timeframe: string;
  };
  indicators: {
    rsi14: number;
    macd: number;
    macdSignal: number;
    macdHist: number;
    ema20: number;
    ema50: number;
    bollUpper: number;
    bollMid: number;
    bollLower: number;
    atr14: number;
    atrPct: number;
    vwap: number;
  };
  factors: QuantFactor[];
  debate: {
    bullVotes: number;
    neutralVotes: number;
    bearVotes: number;
    analysts: AnalystVote[];
    cioVerdict: string;
    devilChallenge: string; // Jane Street style adversarial challenge
  };
  bullThesis: string[];
  riskWarnings: string[];
  executionNotes: string;
}

export type AIChatMode = 'standard' | 'janestreet' | 'debate' | 'risk' | 'backtest';

export type CryptoKlineSource =
  | 'binance'
  | 'coinbase'
  | 'kraken'
  | 'kucoin'
  | 'bitstamp';

export type StockKlineSource = 'yahoo' | 'eastmoney' | 'nasdaq';

export type KlineInterval = '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '1w';

export interface KlineSourceConfig {
  cryptoSource: CryptoKlineSource;
  stockSource: StockKlineSource;
}

export interface LLMConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  openbbUrl: string;
}

export interface NewsAIConfig {
  systemPrompt: string;
  minRelevance: number;
  onlyHighImpact: boolean;
  blockedKeywords: string[];
  focusTopics: string[];
  focusSymbols: string[];
  lastUpdatedBy?: 'user' | 'ai';
  lastActionNote?: string;
}

export const DEFAULT_NEWS_AI_CONFIG: NewsAIConfig = {
  systemPrompt:
    '你是顶级买方量化研究员。请严格过滤掉仅顺带提及标的的水文、拼盘推荐（如 Top 5 Stocks）和无根据价格预测；只保留与标的强相关的实质催化（财报/指引、机构评级/目标价、ETF资金流、SEC/监管、主网升级/链上异动、重大合作）。结合标的当前 24h 涨跌幅与波动率，判断是否存在预期差或利好兑现风险，用简明中文给出可执行评判。',
  minRelevance: 65,
  onlyHighImpact: true,
  blockedKeywords: ['价格预测', 'Price Prediction', 'Top 5', '3 Stocks', 'Should You Buy'],
  focusTopics: ['财报指引', '机构/ETF资金流', '监管/SEC', '链上/主网升级'],
  focusSymbols: [],
};
