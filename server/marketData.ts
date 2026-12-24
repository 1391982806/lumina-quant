import ccxt from 'ccxt';
import type {
  AssetSummary,
  CandlePoint,
  CryptoKlineSource,
  ExchangeQuote,
  StockKlineSource,
} from '../src/types/market.ts';
import { computeAIQuantAdvice, generateSyntheticCandles } from './quantEngine.ts';

interface SeedAsset {
  symbol: string;
  displaySymbol: string;
  name: string;
  zhName: string;
  category: 'stock' | 'crypto';
  sector: string;
  basePrice: number;
  changePct: number;
  marketCap: number;
  volume24h: number;
  iv30d: number;
  peRatio?: number;
  eps?: number;
  beta?: number;
  fundingRate?: number;
  openInterest?: number;
}

export const SEED_ASSETS: SeedAsset[] = [
  // US Stocks (OpenBB / Yahoo Finance Universe)
  {
    symbol: 'NVDA',
    displaySymbol: 'NVDA',
    name: 'NVIDIA Corporation',
    zhName: '英伟达',
    category: 'stock',
    sector: 'AI 算力芯片',
    basePrice: 148.62,
    changePct: 3.84,
    marketCap: 3_640_000_000_000,
    volume24h: 34_800_000_000,
    iv30d: 48.6,
    peRatio: 52.4,
    eps: 2.84,
    beta: 1.68,
  },
  {
    symbol: 'AAPL',
    displaySymbol: 'AAPL',
    name: 'Apple Inc.',
    zhName: '苹果',
    category: 'stock',
    sector: '消费电子生态',
    basePrice: 254.38,
    changePct: 1.12,
    marketCap: 3_840_000_000_000,
    volume24h: 12_900_000_000,
    iv30d: 22.4,
    peRatio: 36.8,
    eps: 6.91,
    beta: 1.18,
  },
  {
    symbol: 'TSLA',
    displaySymbol: 'TSLA',
    name: 'Tesla, Inc.',
    zhName: '特斯拉',
    category: 'stock',
    sector: '自动驾驶与机器人',
    basePrice: 421.75,
    changePct: 4.92,
    marketCap: 1_350_000_000_000,
    volume24h: 39_200_000_000,
    iv30d: 64.2,
    peRatio: 112.5,
    eps: 3.75,
    beta: 2.24,
  },
  {
    symbol: 'MSFT',
    displaySymbol: 'MSFT',
    name: 'Microsoft Corp.',
    zhName: '微软',
    category: 'stock',
    sector: '云计算与 AI',
    basePrice: 446.20,
    changePct: 0.78,
    marketCap: 3_320_000_000_000,
    volume24h: 9_850_000_000,
    iv30d: 24.1,
    peRatio: 34.2,
    eps: 13.05,
    beta: 0.94,
  },
  {
    symbol: 'META',
    displaySymbol: 'META',
    name: 'Meta Platforms',
    zhName: 'Meta 平台',
    category: 'stock',
    sector: 'AI 广告与社交',
    basePrice: 618.45,
    changePct: 2.16,
    marketCap: 1_560_000_000_000,
    volume24h: 8_420_000_000,
    iv30d: 35.8,
    peRatio: 28.9,
    eps: 21.40,
    beta: 1.32,
  },
  {
    symbol: 'AMZN',
    displaySymbol: 'AMZN',
    name: 'Amazon.com Inc.',
    zhName: '亚马逊',
    category: 'stock',
    sector: '云服务与电商',
    basePrice: 229.14,
    changePct: 1.65,
    marketCap: 2_410_000_000_000,
    volume24h: 10_600_000_000,
    iv30d: 29.7,
    peRatio: 44.6,
    eps: 5.14,
    beta: 1.15,
  },
  {
    symbol: 'GOOGL',
    displaySymbol: 'GOOGL',
    name: 'Alphabet Inc.',
    zhName: '谷歌',
    category: 'stock',
    sector: 'AI 大模型与搜索',
    basePrice: 196.80,
    changePct: -0.64,
    marketCap: 2_420_000_000_000,
    volume24h: 6_340_000_000,
    iv30d: 28.5,
    peRatio: 24.8,
    eps: 7.93,
    beta: 1.06,
  },
  {
    symbol: 'AMD',
    displaySymbol: 'AMD',
    name: 'Advanced Micro Devices',
    zhName: '超威半导体',
    category: 'stock',
    sector: 'AI 算力芯片',
    basePrice: 132.40,
    changePct: -2.18,
    marketCap: 214_000_000_000,
    volume24h: 5_900_000_000,
    iv30d: 49.4,
    peRatio: 41.2,
    eps: 3.21,
    beta: 1.72,
  },
  {
    symbol: 'COIN',
    displaySymbol: 'COIN',
    name: 'Coinbase Global',
    zhName: 'Coinbase',
    category: 'stock',
    sector: '加密金融基建',
    basePrice: 298.50,
    changePct: 5.42,
    marketCap: 74_800_000_000,
    volume24h: 4_120_000_000,
    iv30d: 78.5,
    peRatio: 38.4,
    eps: 7.77,
    beta: 2.85,
  },
  {
    symbol: 'SPY',
    displaySymbol: 'SPY',
    name: 'SPDR S&P 500 ETF',
    zhName: '标普500 ETF',
    category: 'stock',
    sector: '美股大盘指数',
    basePrice: 604.25,
    changePct: 0.62,
    marketCap: 632_000_000_000,
    volume24h: 28_400_000_000,
    iv30d: 14.8,
    peRatio: 25.1,
    eps: 24.07,
    beta: 1.0,
  },

  // Cryptocurrencies (Binance Spot API + CCXT Universe)
  {
    symbol: 'BTCUSDT',
    displaySymbol: 'BTC',
    name: 'Bitcoin',
    zhName: '比特币',
    category: 'crypto',
    sector: '数字黄金 · L1',
    basePrice: 98420.5,
    changePct: 2.86,
    marketCap: 1_948_000_000_000,
    volume24h: 46_200_000_000,
    iv30d: 54.2,
    fundingRate: 0.0112,
    openInterest: 62_400_000_000,
  },
  {
    symbol: 'ETHUSDT',
    displaySymbol: 'ETH',
    name: 'Ethereum',
    zhName: '以太坊',
    category: 'crypto',
    sector: '智能合约 · L1',
    basePrice: 3482.6,
    changePct: 3.45,
    marketCap: 419_000_000_000,
    volume24h: 22_800_000_000,
    iv30d: 63.8,
    fundingRate: 0.0128,
    openInterest: 24_900_000_000,
  },
  {
    symbol: 'SOLUSDT',
    displaySymbol: 'SOL',
    name: 'Solana',
    zhName: '索拉纳',
    category: 'crypto',
    sector: '高性能公链 · L1',
    basePrice: 214.85,
    changePct: 5.74,
    marketCap: 102_500_000_000,
    volume24h: 7_640_000_000,
    iv30d: 79.4,
    fundingRate: 0.0185,
    openInterest: 5_820_000_000,
  },
  {
    symbol: 'BNBUSDT',
    displaySymbol: 'BNB',
    name: 'BNB Chain',
    zhName: '币安币',
    category: 'crypto',
    sector: '交易所公链',
    basePrice: 708.4,
    changePct: 1.48,
    marketCap: 103_200_000_000,
    volume24h: 2_310_000_000,
    iv30d: 51.6,
    fundingRate: 0.0095,
    openInterest: 1_420_000_000,
  },
  {
    symbol: 'XRPUSDT',
    displaySymbol: 'XRP',
    name: 'Ripple XRP',
    zhName: '瑞波币',
    category: 'crypto',
    sector: '跨境清算支付',
    basePrice: 2.384,
    changePct: -1.65,
    marketCap: 136_400_000_000,
    volume24h: 8_920_000_000,
    iv30d: 82.1,
    fundingRate: 0.0084,
    openInterest: 3_680_000_000,
  },
  {
    symbol: 'SUIUSDT',
    displaySymbol: 'SUI',
    name: 'Sui Network',
    zhName: 'Sui 公链',
    category: 'crypto',
    sector: 'Move 新公链',
    basePrice: 4.62,
    changePct: 7.28,
    marketCap: 13_800_000_000,
    volume24h: 2_190_000_000,
    iv30d: 94.5,
    fundingRate: 0.0214,
    openInterest: 940_000_000,
  },
  {
    symbol: 'DOGEUSDT',
    displaySymbol: 'DOGE',
    name: 'Dogecoin',
    zhName: '狗狗币',
    category: 'crypto',
    sector: 'Meme 龙头',
    basePrice: 0.3425,
    changePct: -2.42,
    marketCap: 50_400_000_000,
    volume24h: 4_850_000_000,
    iv30d: 96.2,
    fundingRate: 0.0076,
    openInterest: 2_890_000_000,
  },
  {
    symbol: 'LINKUSDT',
    displaySymbol: 'LINK',
    name: 'Chainlink',
    zhName: '预言机 LINK',
    category: 'crypto',
    sector: 'RWA 与预言机',
    basePrice: 25.18,
    changePct: 4.12,
    marketCap: 15_900_000_000,
    volume24h: 1_240_000_000,
    iv30d: 74.0,
    fundingRate: 0.0135,
    openInterest: 810_000_000,
  },
  {
    symbol: 'AVAXUSDT',
    displaySymbol: 'AVAX',
    name: 'Avalanche',
    zhName: '雪崩协议',
    category: 'crypto',
    sector: '子网与 DeFi',
    basePrice: 42.36,
    changePct: -0.92,
    marketCap: 17_300_000_000,
    volume24h: 890_000_000,
    iv30d: 77.6,
    fundingRate: 0.0091,
    openInterest: 640_000_000,
  },
  {
    symbol: 'AAVEUSDT',
    displaySymbol: 'AAVE',
    name: 'Aave Protocol',
    zhName: 'Aave 借贷',
    category: 'crypto',
    sector: 'DeFi 蓝筹',
    basePrice: 356.8,
    changePct: 6.18,
    marketCap: 5_350_000_000,
    volume24h: 980_000_000,
    iv30d: 84.3,
    fundingRate: 0.0162,
    openInterest: 490_000_000,
  },
];

// Lightweight in-memory TTL cache
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (entry && entry.expiresAt > Date.now()) {
    return entry.data as T;
  }
  return null;
}

function setCached<T>(key: string, data: T, ttlMs: number): void {
  const now = Date.now();
  if (cache.size > 400) {
    for (const [k, v] of cache.entries()) {
      if (v.expiresAt <= now) cache.delete(k);
    }
    if (cache.size > 500) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
  }
  cache.set(key, { data, expiresAt: now + ttlMs });
}

async function fetchWithTimeout(url: string, timeoutMs = 4500, headers?: Record<string, string>) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(id);
  }
}

const BINANCE_BASES = [
  'https://data-api.binance.vision',
  'https://api.binance.com',
];

async function fetchBinanceJson<T>(path: string, timeoutMs = 4000): Promise<T> {
  let lastErr: unknown;
  for (const base of BINANCE_BASES) {
    try {
      return (await fetchWithTimeout(`${base}${path}`, timeoutMs)) as T;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('Binance fetch failed');
}

// 1. Binance Spot REST API (binance/binance-spot-api-docs)
async function fetchBinance24hTickers(): Promise<Record<string, { price: number; change: number; changePct: number; high: number; low: number; quoteVolume: number }>> {
  const cached = getCached<Record<string, { price: number; change: number; changePct: number; high: number; low: number; quoteVolume: number }>>('binance-24h');
  if (cached) return cached;

  const symbols = SEED_ASSETS.filter((a) => a.category === 'crypto').map((a) => a.symbol);
  const path = `/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;

  try {
    const rows = await fetchBinanceJson<Array<{
      symbol: string;
      lastPrice: string;
      priceChange: string;
      priceChangePercent: string;
      highPrice: string;
      lowPrice: string;
      quoteVolume: string;
    }>>(path, 4000);
    const map: Record<string, { price: number; change: number; changePct: number; high: number; low: number; quoteVolume: number }> = {};
    for (const r of rows) {
      map[r.symbol] = {
        price: Number(r.lastPrice),
        change: Number(r.priceChange),
        changePct: Number(r.priceChangePercent),
        high: Number(r.highPrice),
        low: Number(r.lowPrice),
        quoteVolume: Number(r.quoteVolume),
      };
    }
    setCached('binance-24h', map, 12_000);
    return map;
  } catch {
    return {};
  }
}

// 2. OpenBB / Yahoo Finance US Equities live quotes
async function fetchStockQuote(symbol: string): Promise<{
  price: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  volumeUsd: number;
  sparkline: number[];
} | null> {
  const key = `yf-quote-${symbol}`;
  const cached = getCached<{
    price: number;
    change: number;
    changePct: number;
    high: number;
    low: number;
    volumeUsd: number;
    sparkline: number[];
  }>(key);
  if (cached) return cached;

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1h`;
    const json = (await fetchWithTimeout(url, 4000, {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    })) as {
      chart?: {
        result?: Array<{
          meta: {
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            previousClose?: number;
            regularMarketDayHigh?: number;
            regularMarketDayLow?: number;
            regularMarketVolume?: number;
          };
          indicators?: {
            quote?: Array<{ close?: Array<number | null> }>;
          };
        }>;
      };
    };

    const result = json?.chart?.result?.[0];
    if (!result?.meta?.regularMarketPrice) return null;

    const price = result.meta.regularMarketPrice;
    const prev = result.meta.previousClose ?? result.meta.chartPreviousClose ?? price;
    const change = price - prev;
    const changePct = prev > 0 ? (change / prev) * 100 : 0;
    const closes = (result.indicators?.quote?.[0]?.close ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    const sparkline = closes.slice(-24);
    const data = {
      price,
      change,
      changePct,
      high: result.meta.regularMarketDayHigh ?? Math.max(price, ...sparkline),
      low: result.meta.regularMarketDayLow ?? Math.min(price, ...sparkline),
      volumeUsd: (result.meta.regularMarketVolume ?? 10_000_000) * price,
      sparkline,
    };
    setCached(key, data, 30_000);
    return data;
  } catch {
    return null;
  }
}

export async function getAllMarkets(): Promise<AssetSummary[]> {
  const cached = getCached<AssetSummary[]>('all-markets');
  if (cached) return cached;

  const [binanceMap, stockQuotes] = await Promise.all([
    fetchBinance24hTickers(),
    Promise.all(
      SEED_ASSETS.filter((a) => a.category === 'stock').map(async (s) => ({
        symbol: s.symbol,
        quote: await fetchStockQuote(s.symbol),
      }))
    ),
  ]);

  const stockMap = new Map(stockQuotes.map((item) => [item.symbol, item.quote]));

  const assets: AssetSummary[] = SEED_ASSETS.map((seed) => {
    let price = seed.basePrice;
    let changePct = seed.changePct;
    let change = (price * changePct) / 100;
    let high = price * (1 + Math.abs(changePct) / 160 + 0.012);
    let low = price * (1 - Math.abs(changePct) / 160 - 0.011);
    let volume24h = seed.volume24h;
    let isLive = false;
    let source: AssetSummary['source'] = 'Quant Sim';
    let sparkline: number[] = [];

    if (seed.category === 'crypto') {
      const live = binanceMap[seed.symbol];
      if (live && live.price > 0) {
        price = live.price;
        change = live.change;
        changePct = live.changePct;
        high = live.high;
        low = live.low;
        volume24h = live.quoteVolume;
        isLive = true;
        source = 'Binance';
      }
    } else {
      const live = stockMap.get(seed.symbol);
      if (live && live.price > 0) {
        price = live.price;
        change = live.change;
        changePct = live.changePct;
        high = live.high;
        low = live.low;
        volume24h = live.volumeUsd;
        sparkline = live.sparkline;
        isLive = true;
        source = 'OpenBB / Yahoo';
      }
    }

    const candles = generateSyntheticCandles(price, changePct, seed.iv30d, seed.symbol, 72, 3600);
    if (sparkline.length < 8) {
      sparkline = candles.slice(-24).map((c) => c.close);
    }

    const summaryBase: AssetSummary = {
      symbol: seed.symbol,
      displaySymbol: seed.displaySymbol,
      name: seed.name,
      zhName: seed.zhName,
      category: seed.category,
      sector: seed.sector,
      price: Number(price.toPrecision(6)),
      change24h: Number(change.toPrecision(5)),
      changePercent24h: Number(changePct.toFixed(2)),
      high24h: Number(high.toPrecision(6)),
      low24h: Number(low.toPrecision(6)),
      volume24h: Math.round(volume24h),
      marketCap: seed.marketCap,
      sparkline,
      source,
      isLive,
      peRatio: seed.peRatio,
      eps: seed.eps,
      beta: seed.beta,
      fundingRate: seed.fundingRate,
      openInterest: seed.openInterest,
      iv30d: seed.iv30d,
      aiSignal: {
        rating: 'HOLD',
        label: '震荡观望',
        confidence: 65,
        score: 0,
        oneLiner: '',
      },
    };

    const advice = computeAIQuantAdvice(summaryBase, candles);
    summaryBase.aiSignal = {
      rating: advice.rating,
      label: advice.label,
      confidence: advice.confidence,
      score: advice.compositeScore,
      oneLiner: advice.regime,
    };

    return summaryBase;
  });

  setCached('all-markets', assets, 10_000);
  return assets;
}

const INTERVAL_MAP: Record<
  string,
  {
    binance: string;
    coinbaseGranularity: number;
    coinbaseAggregate: number;
    krakenMinutes: number;
    kucoinType: string;
    bitstampStep: number;
    bitstampAggregate: number;
    yfInterval: string;
    yfRange: string;
    yfAggregate: number;
    emKlt: number;
    emAggregate: number;
    nasdaqBucketSec: number;
    seconds: number;
  }
> = {
  '1m': {
    binance: '1m',
    coinbaseGranularity: 60,
    coinbaseAggregate: 1,
    krakenMinutes: 1,
    kucoinType: '1min',
    bitstampStep: 60,
    bitstampAggregate: 1,
    yfInterval: '1m',
    yfRange: '1d',
    yfAggregate: 1,
    emKlt: 1,
    emAggregate: 1,
    nasdaqBucketSec: 60,
    seconds: 60,
  },
  '5m': {
    binance: '5m',
    coinbaseGranularity: 300,
    coinbaseAggregate: 1,
    krakenMinutes: 5,
    kucoinType: '5min',
    bitstampStep: 300,
    bitstampAggregate: 1,
    yfInterval: '5m',
    yfRange: '5d',
    yfAggregate: 1,
    emKlt: 5,
    emAggregate: 1,
    nasdaqBucketSec: 300,
    seconds: 300,
  },
  '15m': {
    binance: '15m',
    coinbaseGranularity: 900,
    coinbaseAggregate: 1,
    krakenMinutes: 15,
    kucoinType: '15min',
    bitstampStep: 900,
    bitstampAggregate: 1,
    yfInterval: '15m',
    yfRange: '5d',
    yfAggregate: 1,
    emKlt: 15,
    emAggregate: 1,
    nasdaqBucketSec: 900,
    seconds: 900,
  },
  '1h': {
    binance: '1h',
    coinbaseGranularity: 3600,
    coinbaseAggregate: 1,
    krakenMinutes: 60,
    kucoinType: '1hour',
    bitstampStep: 3600,
    bitstampAggregate: 1,
    yfInterval: '1h',
    yfRange: '1mo',
    yfAggregate: 1,
    emKlt: 60,
    emAggregate: 1,
    nasdaqBucketSec: 3600,
    seconds: 3600,
  },
  '4h': {
    binance: '4h',
    coinbaseGranularity: 3600,
    coinbaseAggregate: 4,
    krakenMinutes: 240,
    kucoinType: '4hour',
    bitstampStep: 14400,
    bitstampAggregate: 1,
    yfInterval: '1h',
    yfRange: '3mo',
    yfAggregate: 4,
    emKlt: 120,
    emAggregate: 2,
    nasdaqBucketSec: 0,
    seconds: 14400,
  },
  '1d': {
    binance: '1d',
    coinbaseGranularity: 86400,
    coinbaseAggregate: 1,
    krakenMinutes: 1440,
    kucoinType: '1day',
    bitstampStep: 86400,
    bitstampAggregate: 1,
    yfInterval: '1d',
    yfRange: '1y',
    yfAggregate: 1,
    emKlt: 101,
    emAggregate: 1,
    nasdaqBucketSec: 0,
    seconds: 86400,
  },
  '1w': {
    binance: '1w',
    coinbaseGranularity: 86400,
    coinbaseAggregate: 7,
    krakenMinutes: 10080,
    kucoinType: '1week',
    bitstampStep: 86400,
    bitstampAggregate: 7,
    yfInterval: '1wk',
    yfRange: '2y',
    yfAggregate: 1,
    emKlt: 102,
    emAggregate: 1,
    nasdaqBucketSec: 0,
    seconds: 604800,
  },
};

export const CRYPTO_SOURCE_LABELS: Record<CryptoKlineSource, string> = {
  binance: 'Binance 币安',
  coinbase: 'Coinbase',
  kraken: 'Kraken',
  kucoin: 'KuCoin 库币',
  bitstamp: 'Bitstamp',
};

export const STOCK_SOURCE_LABELS: Record<StockKlineSource, string> = {
  yahoo: 'Yahoo Finance (OpenBB)',
  eastmoney: '东方财富美股',
  nasdaq: 'Nasdaq 纳斯达克官网',
};

function aggregateCandles(candles: CandlePoint[], groupSize: number): CandlePoint[] {
  if (groupSize <= 1 || candles.length === 0) return candles;
  const sorted = [...candles].sort((a, b) => a.time - b.time);
  const out: CandlePoint[] = [];
  for (let i = 0; i < sorted.length; i += groupSize) {
    const chunk = sorted.slice(i, i + groupSize);
    if (chunk.length === 0) continue;
    out.push({
      time: chunk[0].time,
      open: chunk[0].open,
      high: Math.max(...chunk.map((c) => c.high)),
      low: Math.min(...chunk.map((c) => c.low)),
      close: chunk[chunk.length - 1].close,
      volume: Math.round(chunk.reduce((s, c) => s + c.volume, 0)),
    });
  }
  return out;
}

async function fetchCryptoKlinesFromProvider(
  asset: AssetSummary,
  provider: CryptoKlineSource,
  cfg: (typeof INTERVAL_MAP)[string]
): Promise<CandlePoint[]> {
  const base = asset.displaySymbol.toUpperCase();

  if (provider === 'binance') {
    const path = `/api/v3/klines?symbol=${encodeURIComponent(asset.symbol)}&interval=${cfg.binance}&limit=160`;
    const rows = await fetchBinanceJson<Array<Array<string | number>>>(path, 4500);
    return rows.map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    }));
  }

  if (provider === 'coinbase') {
    const product = `${base}-USD`;
    const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/candles?granularity=${cfg.coinbaseGranularity}`;
    const rows = (await fetchWithTimeout(url, 4500, {
      'User-Agent': 'LuminaQuant/1.0',
      Accept: 'application/json',
    })) as Array<[number, number, number, number, number, number]>;
    if (!Array.isArray(rows)) return [];
    // Coinbase format: [time, low, high, open, close, volume] descending
    const asc = [...rows]
      .reverse()
      .map((r) => ({
        time: Math.floor(Number(r[0])),
        low: Number(r[1]),
        high: Number(r[2]),
        open: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      }));
    return aggregateCandles(asc, cfg.coinbaseAggregate).slice(-160);
  }

  if (provider === 'kraken') {
    const krakenBase = base === 'BTC' ? 'XBT' : base === 'DOGE' ? 'XDG' : base;
    const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(krakenBase + 'USD')}&interval=${cfg.krakenMinutes}`;
    const json = (await fetchWithTimeout(url, 4500, {
      'User-Agent': 'LuminaQuant/1.0',
    })) as {
      error?: string[];
      result?: Record<string, unknown>;
    };
    if (json.error && json.error.length > 0) return [];
    const resultObj = json.result ?? {};
    const pairKey = Object.keys(resultObj).find((k) => k !== 'last');
    if (!pairKey) return [];
    const rows = resultObj[pairKey] as Array<Array<string | number>>;
    if (!Array.isArray(rows)) return [];
    return rows.slice(-160).map((r) => ({
      time: Math.floor(Number(r[0])),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[6] ?? 0),
    }));
  }

  if (provider === 'kucoin') {
    const url = `https://api.kucoin.com/api/v1/market/candles?type=${cfg.kucoinType}&symbol=${encodeURIComponent(base + '-USDT')}`;
    const json = (await fetchWithTimeout(url, 4500, {
      'User-Agent': 'LuminaQuant/1.0',
    })) as {
      code?: string;
      data?: Array<[string, string, string, string, string, string, string]>;
    };
    if (json.code !== '200000' || !Array.isArray(json.data)) return [];
    // KuCoin format: [time, open, close, high, low, volume, turnover] descending
    return [...json.data]
      .reverse()
      .slice(-160)
      .map((r) => ({
        time: Math.floor(Number(r[0])),
        open: Number(r[1]),
        close: Number(r[2]),
        high: Number(r[3]),
        low: Number(r[4]),
        volume: Number(r[5]),
      }));
  }

  if (provider === 'bitstamp') {
    const limit = Math.min(1000, 160 * cfg.bitstampAggregate);
    const pair = `${base.toLowerCase()}usd`;
    const url = `https://www.bitstamp.net/api/v2/ohlc/${encodeURIComponent(pair)}/?step=${cfg.bitstampStep}&limit=${limit}`;
    const json = (await fetchWithTimeout(url, 4500, {
      'User-Agent': 'LuminaQuant/1.0',
    })) as {
      data?: {
        ohlc?: Array<{
          timestamp: string;
          open: string;
          high: string;
          low: string;
          close: string;
          volume: string;
        }>;
      };
    };
    const rows = json?.data?.ohlc;
    if (!Array.isArray(rows)) return [];
    const parsed = rows.map((r) => ({
      time: Math.floor(Number(r.timestamp)),
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
    }));
    return aggregateCandles(parsed, cfg.bitstampAggregate).slice(-160);
  }

  return [];
}

async function fetchStockKlinesFromProvider(
  asset: AssetSummary,
  provider: StockKlineSource,
  cfg: (typeof INTERVAL_MAP)[string]
): Promise<CandlePoint[]> {
  const sym = asset.symbol.toUpperCase();

  if (provider === 'yahoo') {
    const hosts = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
    for (const host of hosts) {
      try {
        const url = `${host}/v8/finance/chart/${encodeURIComponent(sym)}?range=${cfg.yfRange}&interval=${cfg.yfInterval}`;
        const json = (await fetchWithTimeout(url, 4500, {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        })) as {
          chart?: {
            result?: Array<{
              timestamp?: number[];
              indicators?: {
                quote?: Array<{
                  open?: Array<number | null>;
                  high?: Array<number | null>;
                  low?: Array<number | null>;
                  close?: Array<number | null>;
                  volume?: Array<number | null>;
                }>;
              };
            }>;
          };
        };
        const result = json?.chart?.result?.[0];
        const ts = result?.timestamp ?? [];
        const q = result?.indicators?.quote?.[0];
        const candles: CandlePoint[] = [];
        for (let i = 0; i < ts.length; i++) {
          const o = q?.open?.[i];
          const h = q?.high?.[i];
          const l = q?.low?.[i];
          const c = q?.close?.[i];
          const v = q?.volume?.[i] ?? 0;
          if (o != null && h != null && l != null && c != null) {
            candles.push({
              time: ts[i],
              open: Number(o.toFixed(4)),
              high: Number(h.toFixed(4)),
              low: Number(l.toFixed(4)),
              close: Number(c.toFixed(4)),
              volume: Math.round(v),
            });
          }
        }
        const agg = aggregateCandles(candles, cfg.yfAggregate).slice(-160);
        if (agg.length >= 12) return agg;
      } catch {
        // try next yahoo mirror
      }
    }
    return [];
  }

  if (provider === 'eastmoney') {
    const prefixes = sym === 'SPY' ? ['107', '105', '106'] : ['105', '106', '107'];
    const limit = Math.min(360, 165 * cfg.emAggregate);
    for (const prefix of prefixes) {
      try {
        const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${prefix}.${encodeURIComponent(sym)}&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55,f56&klt=${cfg.emKlt}&fqt=1&end=20500101&lmt=${limit}`;
        const json = (await fetchWithTimeout(url, 4500, {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        })) as {
          data?: { klines?: string[] };
        };
        const lines = json?.data?.klines;
        if (!Array.isArray(lines) || lines.length < 10) continue;
        const candles: CandlePoint[] = [];
        for (const row of lines) {
          // Format: "YYYY-MM-DD HH:mm,open,close,high,low,volume"
          const [dt, oStr, cStr, hStr, lStr, vStr] = row.split(',');
          const iso = dt.includes(' ') ? `${dt.replace(' ', 'T')}:00+08:00` : `${dt}T00:00:00Z`;
          const ts = Math.floor(new Date(iso).getTime() / 1000);
          if (!Number.isFinite(ts)) continue;
          candles.push({
            time: ts,
            open: Number(oStr),
            close: Number(cStr),
            high: Number(hStr),
            low: Number(lStr),
            volume: Math.round(Number(vStr ?? 0)),
          });
        }
        const agg = aggregateCandles(candles, cfg.emAggregate).slice(-160);
        if (agg.length >= 10) return agg;
      } catch {
        // try next market prefix
      }
    }
    return [];
  }

  if (provider === 'nasdaq') {
    if (cfg.nasdaqBucketSec <= 0) return [];
    const assetClass = sym === 'SPY' ? 'etf' : 'stocks';
    const url = `https://api.nasdaq.com/api/quote/${encodeURIComponent(sym)}/chart?assetclass=${assetClass}`;
    const json = (await fetchWithTimeout(url, 4500, {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      Accept: 'application/json',
    })) as {
      data?: { chart?: Array<{ x: number; y: number }> };
    };
    const pts = json?.data?.chart;
    if (!Array.isArray(pts) || pts.length < 15) return [];
    const buckets = new Map<number, CandlePoint>();
    const step = cfg.nasdaqBucketSec;
    for (const pt of pts) {
      const sec = Math.floor(Number(pt.x) / 1000);
      const price = Number(pt.y);
      if (!Number.isFinite(sec) || !Number.isFinite(price) || price <= 0) continue;
      const bTime = Math.floor(sec / step) * step;
      const existing = buckets.get(bTime);
      if (!existing) {
        buckets.set(bTime, {
          time: bTime,
          open: price,
          high: price,
          low: price,
          close: price,
          volume: Math.round((asset.volume24h / Math.max(1, pts.length)) / price),
        });
      } else {
        existing.high = Math.max(existing.high, price);
        existing.low = Math.min(existing.low, price);
        existing.close = price;
        existing.volume += Math.round((asset.volume24h / Math.max(1, pts.length)) / price);
      }
    }
    const out = Array.from(buckets.values())
      .sort((a, b) => a.time - b.time)
      .slice(-160);
    return out.length >= 8 ? out : [];
  }

  return [];
}

export interface KlineFetchResult {
  candles: CandlePoint[];
  live: boolean;
  sourceUsed: string;
  sourceLabel: string;
  fallbackFrom?: string;
}

export async function getAssetKlines(
  asset: AssetSummary,
  interval = '1h',
  preferredSources?: {
    cryptoSource?: CryptoKlineSource;
    stockSource?: StockKlineSource;
  }
): Promise<KlineFetchResult> {
  const cfg = INTERVAL_MAP[interval] ?? INTERVAL_MAP['1h'];
  const reqCrypto: CryptoKlineSource =
    preferredSources?.cryptoSource && preferredSources.cryptoSource in CRYPTO_SOURCE_LABELS
      ? preferredSources.cryptoSource
      : 'binance';
  const reqStock: StockKlineSource =
    preferredSources?.stockSource && preferredSources.stockSource in STOCK_SOURCE_LABELS
      ? preferredSources.stockSource
      : 'yahoo';

  const preferredId = asset.category === 'crypto' ? reqCrypto : reqStock;
  const key = `klines-${asset.symbol}-${interval}-${preferredId}`;
  const cached = getCached<KlineFetchResult>(key);
  if (cached) return cached;

  if (asset.category === 'crypto') {
    const chain: CryptoKlineSource[] = [
      reqCrypto,
      ...(['binance', 'coinbase', 'kucoin', 'kraken'] as CryptoKlineSource[]).filter(
        (p) => p !== reqCrypto
      ),
    ];
    for (const provider of chain) {
      try {
        const candles = await fetchCryptoKlinesFromProvider(asset, provider, cfg);
        if (candles.length >= 10) {
          const res: KlineFetchResult = {
            candles,
            live: true,
            sourceUsed: provider,
            sourceLabel: CRYPTO_SOURCE_LABELS[provider],
            fallbackFrom:
              provider !== reqCrypto ? CRYPTO_SOURCE_LABELS[reqCrypto] : undefined,
          };
          setCached(key, res, 15_000);
          return res;
        }
      } catch {
        // try next live provider in chain
      }
    }
  } else {
    const chain: StockKlineSource[] = [
      reqStock,
      ...(['yahoo', 'eastmoney'] as StockKlineSource[]).filter((p) => p !== reqStock),
    ];
    for (const provider of chain) {
      try {
        const candles = await fetchStockKlinesFromProvider(asset, provider, cfg);
        if (candles.length >= 8) {
          const res: KlineFetchResult = {
            candles,
            live: true,
            sourceUsed: provider,
            sourceLabel: STOCK_SOURCE_LABELS[provider],
            fallbackFrom:
              provider !== reqStock ? STOCK_SOURCE_LABELS[reqStock] : undefined,
          };
          setCached(key, res, 25_000);
          return res;
        }
      } catch {
        // try next live provider in chain
      }
    }
  }

  const fallback: KlineFetchResult = {
    candles: generateSyntheticCandles(
      asset.price,
      asset.changePercent24h,
      asset.iv30d,
      asset.symbol,
      160,
      cfg.seconds
    ),
    live: false,
    sourceUsed: 'sim',
    sourceLabel: '本地量化模拟源',
  };
  setCached(key, fallback, 20_000);
  return fallback;
}

// 3. Binance Orderbook Depth + CCXT Multi-Exchange Ticker Spread
export async function getLiveCryptoOrderBook(symbol: string): Promise<{
  bids: [number, number][];
  asks: [number, number][];
} | undefined> {
  try {
    const path = `/api/v3/depth?symbol=${encodeURIComponent(symbol)}&limit=20`;
    const json = await fetchBinanceJson<{
      bids?: [string, string][];
      asks?: [string, string][];
    }>(path, 3500);
    if (!json.bids?.length || !json.asks?.length) return undefined;
    return {
      bids: json.bids.map(([p, q]) => [Number(p), Number(q)]),
      asks: json.asks.map(([p, q]) => [Number(p), Number(q)]),
    };
  } catch {
    return undefined;
  }
}

const ccxtExchanges = {
  binance: new ccxt.binance({ enableRateLimit: true, timeout: 3000 }),
  okx: new ccxt.okx({ enableRateLimit: true, timeout: 3000 }),
  bybit: new ccxt.bybit({ enableRateLimit: true, timeout: 3000 }),
  kraken: new ccxt.kraken({ enableRateLimit: true, timeout: 3000 }),
};

export async function getCCXTExchangeQuotes(
  displaySymbol: string
): Promise<ExchangeQuote[] | undefined> {
  const key = `ccxt-${displaySymbol}`;
  const cached = getCached<ExchangeQuote[]>(key);
  if (cached) return cached;

  const pair = `${displaySymbol}/USDT`;
  const targets: Array<{
    name: string;
    instance: { fetchTicker: (symbol: string) => Promise<{ last?: number; close?: number; bid?: number; ask?: number; quoteVolume?: number }> };
  }> = [
    { name: 'Binance', instance: ccxtExchanges.binance },
    { name: 'OKX', instance: ccxtExchanges.okx },
    { name: 'Bybit', instance: ccxtExchanges.bybit },
    { name: 'Kraken', instance: ccxtExchanges.kraken },
  ];

  const results = await Promise.allSettled(
    targets.map(async ({ name, instance }) => {
      const start = Date.now();
      const ticker = await instance.fetchTicker(pair);
      const latencyMs = Date.now() - start;
      const last = ticker.last ?? ticker.close ?? 0;
      const bid = ticker.bid ?? last * 0.9998;
      const ask = ticker.ask ?? last * 1.0002;
      const spreadBps = last > 0 ? ((ask - bid) / last) * 10000 : 1.5;
      return {
        exchange: name,
        bid: Number(bid.toPrecision(6)),
        ask: Number(ask.toPrecision(6)),
        last: Number(last.toPrecision(6)),
        spreadBps: Number(Math.max(0.1, spreadBps).toFixed(2)),
        volume24h: Number(ticker.quoteVolume ?? 0),
        latencyMs,
        status: 'live' as const,
      };
    })
  );

  const liveQuotes: ExchangeQuote[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.last > 0) {
      liveQuotes.push(r.value);
    }
  }

  if (liveQuotes.length >= 2) {
    setCached(key, liveQuotes, 15_000);
    return liveQuotes;
  }
  return undefined;
}

// ================= FULL-MARKET LIVE SEARCH & DYNAMIC ASSET RESOLUTION =================

interface BinanceFullTicker {
  symbol: string;
  base: string;
  price: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  quoteVolume: number;
}

const CRYPTO_ZH_ALIASES: Record<string, string> = {
  BTC: '比特币',
  ETH: '以太坊',
  SOL: '索拉纳',
  BNB: '币安币',
  XRP: '瑞波币',
  DOGE: '狗狗币',
  ADA: '艾达币',
  TRX: '波场',
  LTC: '莱特币',
  BCH: '比特币现金',
  DOT: '波卡',
  SHIB: '柴犬币',
  PEPE: '佩佩币',
  TON: 'Toncoin',
  UNI: 'Uniswap',
  LINK: '预言机 LINK',
  AVAX: '雪崩协议',
  AAVE: 'Aave 借贷',
  SUI: 'Sui 公链',
  APT: 'Aptos',
  NEAR: 'NEAR 协议',
  ARB: 'Arbitrum',
  OP: 'Optimism',
  FIL: 'Filecoin',
  ATOM: 'Cosmos 原子币',
  ETC: '以太经典',
  ORDI: '铭文 ORDI',
  WIF: '帽子狗 WIF',
  BONK: 'Bonk',
  FET: 'ASI 人工超级智能',
  TAO: 'Bittensor AI',
  RENDER: 'Render 算力',
  TRUMP: 'TRUMP',
  WLD: '世界币 WLD',
  ENA: 'Ethena',
  PENDLE: 'Pendle',
  ONDO: 'Ondo RWA',
  HBAR: 'Hedera',
  XLM: '恒星币',
};

const STOCK_ZH_ALIASES: Array<{ zh: string; symbol: string; name: string; sector: string }> = [
  { zh: '阿里巴巴', symbol: 'BABA', name: 'Alibaba Group', sector: '中概电商与云' },
  { zh: '拼多多', symbol: 'PDD', name: 'PDD Holdings', sector: '中概电商' },
  { zh: '台积电', symbol: 'TSM', name: 'Taiwan Semiconductor', sector: '晶圆代工龙头' },
  { zh: '奈飞', symbol: 'NFLX', name: 'Netflix, Inc.', sector: '流媒体' },
  { zh: '博通', symbol: 'AVGO', name: 'Broadcom Inc.', sector: 'AI 芯片与网络' },
  { zh: '英特尔', symbol: 'INTC', name: 'Intel Corporation', sector: '半导体芯片' },
  { zh: '帕兰提尔', symbol: 'PLTR', name: 'Palantir Technologies', sector: 'AI 大数据' },
  { zh: '微策略', symbol: 'MSTR', name: 'Strategy Inc.', sector: '比特币金库股' },
  { zh: '纳斯达克100 ETF', symbol: 'QQQ', name: 'Invesco QQQ Trust', sector: '纳指科技 ETF' },
  { zh: '蔚来', symbol: 'NIO', name: 'NIO Inc.', sector: '新能源车' },
  { zh: '小鹏汽车', symbol: 'XPEV', name: 'XPeng Inc.', sector: '新能源车' },
  { zh: '理想汽车', symbol: 'LI', name: 'Li Auto Inc.', sector: '新能源车' },
  { zh: '百度', symbol: 'BIDU', name: 'Baidu, Inc.', sector: 'AI 与搜索' },
  { zh: '京东', symbol: 'JD', name: 'JD.com, Inc.', sector: '中概电商' },
  { zh: '阿斯麦', symbol: 'ASML', name: 'ASML Holding', sector: '光刻机龙头' },
  { zh: 'ARM 芯片', symbol: 'ARM', name: 'Arm Holdings', sector: '芯片架构' },
  { zh: '高通', symbol: 'QCOM', name: 'Qualcomm Inc.', sector: '移动芯片' },
  { zh: '甲骨文', symbol: 'ORCL', name: 'Oracle Corporation', sector: '云数据库' },
  { zh: '优步', symbol: 'UBER', name: 'Uber Technologies', sector: '出行平台' },
  { zh: '礼来', symbol: 'LLY', name: 'Eli Lilly and Co.', sector: '创新医药' },
  { zh: '黄金 ETF', symbol: 'GLD', name: 'SPDR Gold Shares', sector: '黄金大宗商品' },
  { zh: '白银 ETF', symbol: 'SLV', name: 'iShares Silver Trust', sector: '白银大宗商品' },
  { zh: '伯克希尔', symbol: 'BRK-B', name: 'Berkshire Hathaway', sector: '综合金融' },
  { zh: '摩根大通', symbol: 'JPM', name: 'JPMorgan Chase', sector: '美国大行' },
  { zh: '迪士尼', symbol: 'DIS', name: 'Walt Disney Co.', sector: '文娱消费' },
  { zh: '可口可乐', symbol: 'KO', name: 'Coca-Cola Co.', sector: '必需消费' },
  { zh: '好市多', symbol: 'COST', name: 'Costco Wholesale', sector: '会员零售' },
  { zh: '沃尔玛', symbol: 'WMT', name: 'Walmart Inc.', sector: '零售巨头' },
];

async function fetchAllBinanceUsdtTickers(): Promise<BinanceFullTicker[]> {
  const cached = getCached<BinanceFullTicker[]>('binance-all-usdt');
  if (cached) return cached;

  try {
    const rows = await fetchBinanceJson<Array<{
      symbol: string;
      lastPrice: string;
      priceChange: string;
      priceChangePercent: string;
      highPrice: string;
      lowPrice: string;
      quoteVolume: string;
    }>>('/api/v3/ticker/24hr', 5500);

    const list: BinanceFullTicker[] = [];
    for (const r of rows) {
      if (!r.symbol.endsWith('USDT')) continue;
      const base = r.symbol.slice(0, -4);
      if (
        !base ||
        base.endsWith('UP') ||
        base.endsWith('DOWN') ||
        base.endsWith('BULL') ||
        base.endsWith('BEAR')
      ) {
        continue;
      }
      const price = Number(r.lastPrice);
      const quoteVolume = Number(r.quoteVolume);
      if (!Number.isFinite(price) || price <= 0 || quoteVolume < 20_000) continue;
      list.push({
        symbol: r.symbol,
        base,
        price,
        change: Number(r.priceChange),
        changePct: Number(r.priceChangePercent),
        high: Number(r.highPrice),
        low: Number(r.lowPrice),
        quoteVolume,
      });
    }
    list.sort((a, b) => b.quoteVolume - a.quoteVolume);
    setCached('binance-all-usdt', list, 60_000);
    return list;
  } catch {
    return [];
  }
}

function buildDynamicCryptoAsset(t: BinanceFullTicker): AssetSummary {
  const iv30d = Math.min(125, Math.max(42, Number((Math.abs(t.changePct) * 6.5 + 52).toFixed(1))));
  const candles = generateSyntheticCandles(t.price, t.changePct, iv30d, t.symbol, 72, 3600);
  const zhName = CRYPTO_ZH_ALIASES[t.base] ?? t.base;

  const summaryBase: AssetSummary = {
    symbol: t.symbol,
    displaySymbol: t.base,
    name: `${t.base} / USDT`,
    zhName,
    category: 'crypto',
    sector: 'Binance 现货',
    price: Number(t.price.toPrecision(6)),
    change24h: Number(t.change.toPrecision(5)),
    changePercent24h: Number(t.changePct.toFixed(2)),
    high24h: Number(t.high.toPrecision(6)),
    low24h: Number(t.low.toPrecision(6)),
    volume24h: Math.round(t.quoteVolume),
    marketCap: Math.round(t.quoteVolume * 14),
    sparkline: candles.slice(-24).map((c) => c.close),
    source: 'Binance',
    isLive: true,
    fundingRate: 0.01,
    iv30d,
    aiSignal: {
      rating: 'HOLD',
      label: '震荡观望',
      confidence: 62,
      score: 0,
      oneLiner: '',
    },
  };

  const advice = computeAIQuantAdvice(summaryBase, candles);
  summaryBase.aiSignal = {
    rating: advice.rating,
    label: advice.label,
    confidence: advice.confidence,
    score: advice.compositeScore,
    oneLiner: advice.regime,
  };
  return summaryBase;
}

async function buildDynamicStockAsset(symbol: string): Promise<AssetSummary | null> {
  const upper = symbol.toUpperCase();
  const key = `dyn-stock-${upper}`;
  const cached = getCached<AssetSummary>(key);
  if (cached) return cached;

  const live = await fetchStockQuote(upper);
  if (!live || live.price <= 0) return null;

  const alias = STOCK_ZH_ALIASES.find((a) => a.symbol === upper);
  const iv30d = Math.min(95, Math.max(18, Number((Math.abs(live.changePct) * 5 + 28).toFixed(1))));
  const candles = generateSyntheticCandles(live.price, live.changePct, iv30d, upper, 72, 3600);
  const sparkline = live.sparkline.length >= 8 ? live.sparkline : candles.slice(-24).map((c) => c.close);

  const summaryBase: AssetSummary = {
    symbol: upper,
    displaySymbol: upper,
    name: alias?.name ?? upper,
    zhName: alias?.zh ?? upper,
    category: 'stock',
    sector: alias?.sector ?? '美股 / ETF',
    price: Number(live.price.toPrecision(6)),
    change24h: Number(live.change.toPrecision(5)),
    changePercent24h: Number(live.changePct.toFixed(2)),
    high24h: Number(live.high.toPrecision(6)),
    low24h: Number(live.low.toPrecision(6)),
    volume24h: Math.round(live.volumeUsd),
    marketCap: Math.round(live.volumeUsd * 45),
    sparkline,
    source: 'OpenBB / Yahoo',
    isLive: true,
    beta: 1.15,
    iv30d,
    aiSignal: {
      rating: 'HOLD',
      label: '震荡观望',
      confidence: 64,
      score: 0,
      oneLiner: '',
    },
  };

  const advice = computeAIQuantAdvice(summaryBase, candles);
  summaryBase.aiSignal = {
    rating: advice.rating,
    label: advice.label,
    confidence: advice.confidence,
    score: advice.compositeScore,
    oneLiner: advice.regime,
  };
  setCached(key, summaryBase, 25_000);
  return summaryBase;
}

export async function resolveAssetBySymbol(rawSymbol: string): Promise<AssetSummary | null> {
  const upper = rawSymbol.trim().toUpperCase();
  if (!upper) return null;

  const markets = await getAllMarkets();
  const seedHit = markets.find((m) => m.symbol === upper || m.displaySymbol === upper);
  if (seedHit) return seedHit;

  // Check Binance full USDT universe first for *USDT or known crypto ticker
  const binanceList = await fetchAllBinanceUsdtTickers();
  const bHit = binanceList.find((t) => t.symbol === upper || t.base === upper);
  if (bHit && (upper.endsWith('USDT') || bHit.quoteVolume > 500_000)) {
    // If the user explicitly typed a stock symbol without USDT, check stock alias first
    const isKnownStock = STOCK_ZH_ALIASES.some((s) => s.symbol === upper);
    if (!isKnownStock || upper.endsWith('USDT')) {
      return buildDynamicCryptoAsset(bHit);
    }
  }

  // Otherwise try Yahoo Finance US Stock / ETF
  const stockAsset = await buildDynamicStockAsset(upper);
  if (stockAsset) return stockAsset;

  // Final fallback: lower-volume Binance USDT pair
  if (bHit) return buildDynamicCryptoAsset(bHit);
  return null;
}

export async function getMarketsWithExtras(extraSymbols: string[] = []): Promise<AssetSummary[]> {
  const baseMarkets = await getAllMarkets();
  if (!extraSymbols.length) return baseMarkets;

  const existing = new Set(baseMarkets.map((m) => m.symbol));
  const missing = Array.from(
    new Set(
      extraSymbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s && !existing.has(s))
    )
  ).slice(0, 24);

  if (missing.length === 0) return baseMarkets;

  const resolved = await Promise.all(missing.map((sym) => resolveAssetBySymbol(sym)));
  const extras = resolved.filter((a): a is AssetSummary => a !== null && !existing.has(a.symbol));
  return [...baseMarkets, ...extras];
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

export async function searchMarketAssets(rawQuery: string): Promise<SearchMarketResult[]> {
  const q = rawQuery.trim();
  if (!q) return [];
  const lower = q.toLowerCase();
  const upper = q.toUpperCase();

  const results: SearchMarketResult[] = [];
  const seen = new Set<string>();
  const push = (item: SearchMarketResult) => {
    if (seen.has(item.symbol)) return;
    seen.add(item.symbol);
    results.push(item);
  };

  // 1. Seed assets (instant)
  const seedMarkets = await getAllMarkets();
  for (const a of seedMarkets) {
    if (
      a.symbol.toLowerCase().includes(lower) ||
      a.displaySymbol.toLowerCase().includes(lower) ||
      a.zhName.toLowerCase().includes(lower) ||
      a.name.toLowerCase().includes(lower) ||
      a.sector.toLowerCase().includes(lower)
    ) {
      push({
        symbol: a.symbol,
        displaySymbol: a.displaySymbol,
        zhName: a.zhName,
        name: a.name,
        category: a.category,
        sector: a.sector,
        price: a.price,
        changePercent24h: a.changePercent24h,
        source: a.source,
      });
    }
  }

  // 2. Full Binance Spot USDT Universe (~400+ live coins) + Yahoo Finance US Stocks/ETFs in parallel
  const aliasStockMatches = STOCK_ZH_ALIASES.filter(
    (s) => s.zh.toLowerCase().includes(lower) || s.symbol.toLowerCase().includes(lower) || s.name.toLowerCase().includes(lower)
  );
  const yahooQuery = aliasStockMatches[0]?.symbol ?? q;

  const [binanceAll, yahooQuotes] = await Promise.all([
    fetchAllBinanceUsdtTickers(),
    (async () => {
      try {
        const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(yahooQuery)}&quotesCount=10&newsCount=0`;
        const json = (await fetchWithTimeout(url, 3500, {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        })) as {
          quotes?: Array<{
            symbol?: string;
            shortname?: string;
            longname?: string;
            quoteType?: string;
            exchange?: string;
            sector?: string;
          }>;
        };
        return (json.quotes ?? []).filter(
          (item) =>
            item.symbol &&
            (item.quoteType === 'EQUITY' || item.quoteType === 'ETF') &&
            !item.symbol.includes('.')
        );
      } catch {
        return [];
      }
    })(),
  ]);

  // Match Binance coins by exact base, prefix, substring, or Chinese alias
  const binanceMatches = binanceAll
    .filter((t) => {
      const zh = (CRYPTO_ZH_ALIASES[t.base] ?? '').toLowerCase();
      return (
        t.base === upper ||
        t.symbol === upper ||
        t.base.toLowerCase().includes(lower) ||
        t.symbol.toLowerCase().includes(lower) ||
        (zh && zh.includes(lower))
      );
    })
    .sort((a, b) => {
      const aExact = a.base === upper || a.symbol === upper ? 1 : 0;
      const bExact = b.base === upper || b.symbol === upper ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      const aPre = a.base.startsWith(upper) ? 1 : 0;
      const bPre = b.base.startsWith(upper) ? 1 : 0;
      if (aPre !== bPre) return bPre - aPre;
      return b.quoteVolume - a.quoteVolume;
    })
    .slice(0, 10);

  for (const t of binanceMatches) {
    push({
      symbol: t.symbol,
      displaySymbol: t.base,
      zhName: CRYPTO_ZH_ALIASES[t.base] ?? t.base,
      name: `${t.base} / USDT`,
      category: 'crypto',
      sector: 'Binance 现货',
      price: Number(t.price.toPrecision(6)),
      changePercent24h: Number(t.changePct.toFixed(2)),
      source: 'Binance',
    });
  }

  for (const s of aliasStockMatches) {
    push({
      symbol: s.symbol,
      displaySymbol: s.symbol,
      zhName: s.zh,
      name: s.name,
      category: 'stock',
      sector: s.sector,
      source: 'Yahoo / 美股',
    });
  }

  for (const y of yahooQuotes.slice(0, 8)) {
    const sym = String(y.symbol).toUpperCase();
    const alias = STOCK_ZH_ALIASES.find((a) => a.symbol === sym);
    push({
      symbol: sym,
      displaySymbol: sym,
      zhName: alias?.zh ?? y.shortname ?? y.longname ?? sym,
      name: y.longname ?? y.shortname ?? sym,
      category: 'stock',
      sector: alias?.sector ?? y.sector ?? (y.quoteType === 'ETF' ? '美股 ETF' : '美股'),
      source: y.exchange ? `美股 · ${y.exchange}` : 'Yahoo / 美股',
    });
  }

  return results.slice(0, 18);
}
