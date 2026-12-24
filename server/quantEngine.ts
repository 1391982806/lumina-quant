import type {
  AIQuantAdvice,
  AnalystVote,
  AssetMicrostructure,
  AssetSummary,
  CandlePoint,
  ExchangeQuote,
  LiquidityHeatmapData,
  OrderBookLevel,
  QuantFactor,
  SignalRating,
  VolSurfaceData,
  VolumeProfileBucket,
  WalletLink,
  WalletNode,
} from '../src/types/market.ts';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 33) ^ str.charCodeAt(i);
  }
  return Math.abs(hash);
}

export function calcEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

export function calcRSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function calcATR(candles: CandlePoint[], period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      c.high - c.low,
      Math.abs(c.high - prev.close),
      Math.abs(c.low - prev.close)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
}

export function calcBollinger(closes: number[], period = 20, mult = 2) {
  const slice = closes.slice(-period);
  const mid = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
  const variance =
    slice.reduce((acc, v) => acc + (v - mid) ** 2, 0) / Math.max(1, slice.length);
  const std = Math.sqrt(variance);
  return {
    upper: mid + mult * std,
    mid,
    lower: mid - mult * std,
    std,
  };
}

export function calcVWAP(candles: CandlePoint[]): number {
  const recent = candles.slice(-48);
  let pv = 0;
  let vol = 0;
  for (const c of recent) {
    const typical = (c.high + c.low + c.close) / 3;
    pv += typical * c.volume;
    vol += c.volume;
  }
  return vol > 0 ? pv / vol : recent[recent.length - 1]?.close ?? 0;
}

export function computeVolumeProfile(
  candles: CandlePoint[],
  bucketCount = 28
): { buckets: VolumeProfileBucket[]; poc: number; vah: number; val: number } {
  if (candles.length === 0) {
    return { buckets: [], poc: 0, vah: 0, val: 0 };
  }
  let minP = Infinity;
  let maxP = -Infinity;
  for (const c of candles) {
    if (c.low < minP) minP = c.low;
    if (c.high > maxP) maxP = c.high;
  }
  if (maxP <= minP) maxP = minP * 1.01;
  const step = (maxP - minP) / bucketCount;

  const buckets: VolumeProfileBucket[] = Array.from({ length: bucketCount }, (_, i) => ({
    price: minP + (i + 0.5) * step,
    buyVolume: 0,
    sellVolume: 0,
    totalVolume: 0,
  }));

  for (const c of candles) {
    const idx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor(((c.close - minP) / (maxP - minP)) * bucketCount))
    );
    const bullishRatio = c.high > c.low ? (c.close - c.low) / (c.high - c.low) : 0.5;
    buckets[idx].buyVolume += c.volume * bullishRatio;
    buckets[idx].sellVolume += c.volume * (1 - bullishRatio);
    buckets[idx].totalVolume += c.volume;
  }

  let pocIdx = 0;
  let maxVol = -1;
  let totalVol = 0;
  buckets.forEach((b, idx) => {
    totalVol += b.totalVolume;
    if (b.totalVolume > maxVol) {
      maxVol = b.totalVolume;
      pocIdx = idx;
    }
  });

  buckets[pocIdx].isPOC = true;
  buckets[pocIdx].inValueArea = true;

  // Expand 70% Value Area from POC
  let vaVol = buckets[pocIdx].totalVolume;
  let lowIdx = pocIdx;
  let highIdx = pocIdx;
  const targetVol = totalVol * 0.7;

  while (vaVol < targetVol && (lowIdx > 0 || highIdx < bucketCount - 1)) {
    const upVol = highIdx < bucketCount - 1 ? buckets[highIdx + 1].totalVolume : -1;
    const downVol = lowIdx > 0 ? buckets[lowIdx - 1].totalVolume : -1;
    if (upVol >= downVol && highIdx < bucketCount - 1) {
      highIdx++;
      vaVol += buckets[highIdx].totalVolume;
      buckets[highIdx].inValueArea = true;
    } else if (lowIdx > 0) {
      lowIdx--;
      vaVol += buckets[lowIdx].totalVolume;
      buckets[lowIdx].inValueArea = true;
    } else {
      break;
    }
  }

  return {
    buckets,
    poc: buckets[pocIdx].price,
    vah: buckets[highIdx].price,
    val: buckets[lowIdx].price,
  };
}

export function generateSyntheticCandles(
  basePrice: number,
  changePct24h: number,
  volatilityPct: number,
  symbol: string,
  count = 160,
  intervalSec = 3600
): CandlePoint[] {
  const rand = seededRandom(hashString(symbol + String(intervalSec)));
  const now = Math.floor(Date.now() / 1000);
  const alignedNow = now - (now % intervalSec);
  const sigma = (volatilityPct / 100) * Math.sqrt(intervalSec / (365 * 86400));

  // Build path backwards from current basePrice so last close matches basePrice accurately
  const closes: number[] = new Array(count);
  closes[count - 1] = basePrice;
  const driftPerBar = (changePct24h / 100) / Math.max(12, 86400 / intervalSec);

  for (let i = count - 2; i >= 0; i--) {
    const z = (rand() + rand() + rand() - 1.5) * 1.15;
    const ret = driftPerBar * 0.45 + z * sigma * 1.85;
    closes[i] = Math.max(basePrice * 0.45, closes[i + 1] / (1 + ret));
  }

  const candles: CandlePoint[] = [];
  for (let i = 0; i < count; i++) {
    const close = closes[i];
    const open = i === 0 ? close * (1 + (rand() - 0.5) * sigma) : closes[i - 1];
    const bodyMax = Math.max(open, close);
    const bodyMin = Math.min(open, close);
    const wickScale = sigma * (0.6 + rand() * 1.3);
    const high = bodyMax * (1 + Math.abs(rand() * wickScale));
    const low = Math.max(0.0001, bodyMin * (1 - Math.abs(rand() * wickScale)));
    const volBase = basePrice > 5000 ? 680 : basePrice > 500 ? 4500 : 120000;
    const momentumBoost = 1 + Math.abs((close - open) / Math.max(0.0001, open)) * 18;
    const volume = volBase * (0.45 + rand() * 1.5) * momentumBoost;

    candles.push({
      time: alignedNow - (count - 1 - i) * intervalSec,
      open: Number(open.toPrecision(6)),
      high: Number(high.toPrecision(6)),
      low: Number(low.toPrecision(6)),
      close: Number(close.toPrecision(6)),
      volume: Math.round(volume),
    });
  }
  return candles;
}

export function buildMicrostructure(
  asset: AssetSummary,
  candles: CandlePoint[],
  liveOrderBook?: { bids: [number, number][]; asks: [number, number][] },
  liveExchangeQuotes?: ExchangeQuote[]
): AssetMicrostructure {
  const rand = seededRandom(hashString(asset.symbol + 'micro'));
  const price = asset.price;
  const tick = price >= 10000 ? 5 : price >= 500 ? 0.5 : price >= 20 ? 0.05 : 0.001;

  let bids: OrderBookLevel[] = [];
  let asks: OrderBookLevel[] = [];

  if (liveOrderBook && liveOrderBook.bids.length > 0 && liveOrderBook.asks.length > 0) {
    let bidCum = 0;
    bids = liveOrderBook.bids.slice(0, 18).map(([p, s]) => {
      bidCum += s;
      return { price: p, size: s, total: bidCum };
    });
    let askCum = 0;
    asks = liveOrderBook.asks.slice(0, 18).map(([p, s]) => {
      askCum += s;
      return { price: p, size: s, total: askCum };
    });
  } else {
    const bias = asset.changePercent24h >= 0 ? 1.15 : 0.88;
    let bidCum = 0;
    let askCum = 0;
    for (let i = 1; i <= 18; i++) {
      const whaleWall = i === 5 || i === 12 ? 3.2 : 1;
      const bSize = Number(((12 + rand() * 65) * bias * whaleWall).toFixed(2));
      const aSize = Number(((12 + rand() * 65) * (2 - bias) * (i === 7 || i === 14 ? 2.9 : 1)).toFixed(2));
      bidCum += bSize;
      askCum += aSize;
      bids.push({
        price: Number((price - i * tick).toPrecision(6)),
        size: bSize,
        total: Number(bidCum.toFixed(2)),
      });
      asks.push({
        price: Number((price + i * tick).toPrecision(6)),
        size: aSize,
        total: Number(askCum.toFixed(2)),
      });
    }
  }

  const totalBid = bids.reduce((a, b) => a + b.size, 0);
  const totalAsk = asks.reduce((a, b) => a + b.size, 0);
  const imbalance =
    totalBid + totalAsk > 0 ? (totalBid - totalAsk) / (totalBid + totalAsk) : 0;

  // Exchange / Venue quotes (CCXT for crypto, Dark Pool / Lit venues for US Stocks)
  const exchangeQuotes: ExchangeQuote[] =
    liveExchangeQuotes && liveExchangeQuotes.length > 0
      ? liveExchangeQuotes
      : asset.category === 'crypto'
        ? ['Binance', 'OKX', 'Bybit', 'Coinbase', 'Kraken'].map((ex, idx) => {
            const drift = (rand() - 0.5) * 0.0008 * (idx + 1);
            const last = Number((price * (1 + drift)).toPrecision(6));
            const halfSpread = last * (0.00012 + rand() * 0.00025);
            return {
              exchange: ex,
              bid: Number((last - halfSpread).toPrecision(6)),
              ask: Number((last + halfSpread).toPrecision(6)),
              last,
              spreadBps: Number((((halfSpread * 2) / last) * 10000).toFixed(2)),
              volume24h: asset.volume24h * (idx === 0 ? 0.42 : 0.14 + rand() * 0.08),
              latencyMs: Math.round(14 + rand() * 38),
              status: idx === 0 && asset.isLive ? 'live' : 'simulated',
            };
          })
        : ['NASDAQ', 'NYSE Arca', 'IEX Lit', 'CBOE BZX', 'ATS Dark Pool'].map((ex, idx) => {
            const drift = (rand() - 0.5) * 0.0004;
            const last = Number((price * (1 + drift)).toPrecision(6));
            const halfSpread = last * (0.00008 + rand() * 0.00018);
            return {
              exchange: ex,
              bid: Number((last - halfSpread).toPrecision(6)),
              ask: Number((last + halfSpread).toPrecision(6)),
              last,
              spreadBps: Number((((halfSpread * 2) / last) * 10000).toFixed(2)),
              volume24h: asset.volume24h * (idx === 0 ? 0.36 : 0.16),
              latencyMs: Math.round(8 + rand() * 19),
              status: idx === 0 && asset.isLive ? 'live' : 'simulated',
            };
          });

  const volumeProfile = computeVolumeProfile(candles, 26);

  // Liquidity Heatmap (ECharts): 28 time slices x 20 price levels
  const heatmapCandles = candles.slice(-28);
  const times = heatmapCandles.map((c) => {
    const d = new Date(c.time * 1000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const hMin = Math.min(...heatmapCandles.map((c) => c.low)) * 0.992;
  const hMax = Math.max(...heatmapCandles.map((c) => c.high)) * 1.008;
  const priceLevels = 20;
  const prices = Array.from({ length: priceLevels }, (_, i) =>
    Number((hMin + ((hMax - hMin) * i) / (priceLevels - 1)).toPrecision(5))
  );

  // Create persistent whale liquidity bands at support/resistance levels
  const band1 = Math.floor(priceLevels * 0.25);
  const band2 = Math.floor(priceLevels * 0.74);
  const cells: [number, number, number][] = [];
  const midLine: number[] = [];

  heatmapCandles.forEach((c, tIdx) => {
    const midIdx = Math.min(
      priceLevels - 1,
      Math.max(0, Math.round(((c.close - hMin) / Math.max(0.0001, hMax - hMin)) * (priceLevels - 1)))
    );
    midLine.push(midIdx);

    for (let pIdx = 0; pIdx < priceLevels; pIdx++) {
      const distMid = Math.abs(pIdx - midIdx);
      let intensity = 8 + rand() * 24;
      if (distMid === 1 || distMid === 2) intensity += 32 + rand() * 25;
      if (Math.abs(pIdx - band1) <= 1) intensity += 45 + Math.sin(tIdx * 0.3) * 14;
      if (Math.abs(pIdx - band2) <= 1) intensity += 48 + Math.cos(tIdx * 0.25) * 16;
      if (pIdx === midIdx) intensity = Math.max(4, intensity * 0.22); // consumed at spot price
      cells.push([tIdx, pIdx, Math.min(100, Math.round(intensity))]);
    }
  });

  const liquidityHeatmap: LiquidityHeatmapData = {
    times,
    prices,
    cells,
    midLine,
  };

  // Volatility Surface (Plotly 3D): Strike Moneyness (80%..120%) x Expiry (7D..180D)
  const strikes = [80, 85, 90, 95, 97.5, 100, 102.5, 105, 110, 115, 120];
  const expiries = ['7D', '14D', '30D', '60D', '90D', '180D'];
  const baseIV = asset.iv30d;
  const skewSlope = asset.category === 'stock' ? -0.34 : 0.12; // Equity put skew vs crypto call skew
  const zMatrix: number[][] = expiries.map((_, eIdx) => {
    const termFactor = 1.12 - eIdx * 0.032 + (asset.changePercent24h < -2 ? 0.08 / (eIdx + 1) : 0);
    return strikes.map((k) => {
      const moneyness = (k - 100) / 100;
      const smile = 1.65 * moneyness * moneyness * (1 + (5 - eIdx) * 0.14);
      const skew = skewSlope * moneyness * (1 + (4 - eIdx) * 0.08);
      const iv = baseIV * termFactor * (1 + smile + skew);
      return Number(Math.max(12, iv).toFixed(2));
    });
  });

  const volSurface: VolSurfaceData = {
    strikes,
    expiries,
    zMatrix,
    atmIV: zMatrix[2][5],
    skew25d: Number((zMatrix[2][2] - zMatrix[2][8]).toFixed(2)),
  };

  // 3D Wallet / Institutional Capital Flow Network (3d-force-graph)
  const isCrypto = asset.category === 'crypto';
  const netBias = asset.changePercent24h >= 0 ? 1 : -1;
  const scale = Math.max(5_000_000, asset.volume24h * 0.035);

  const nodes: WalletNode[] = isCrypto
    ? [
        { id: 'spot-core', label: `${asset.displaySymbol} 主流动性池`, group: 'exchange', balanceUsd: scale * 8.5, netFlow24h: scale * 0.8 * netBias },
        { id: 'binance', label: 'Binance Hot/Cold', group: 'exchange', balanceUsd: scale * 6.2, netFlow24h: scale * 0.45 * netBias },
        { id: 'coinbase', label: 'Coinbase Prime', group: 'exchange', balanceUsd: scale * 5.4, netFlow24h: scale * 0.65 * netBias },
        { id: 'okx', label: 'OKX Treasury', group: 'exchange', balanceUsd: scale * 3.8, netFlow24h: scale * 0.25 * netBias },
        { id: 'ibit', label: 'BlackRock ETF Vault', group: 'etf', balanceUsd: scale * 7.1, netFlow24h: scale * 0.92 * netBias },
        { id: 'wintermute', label: 'Wintermute MM', group: 'market_maker', balanceUsd: scale * 3.1, netFlow24h: -scale * 0.18 * netBias },
        { id: 'jump', label: 'Jump Trading Desk', group: 'market_maker', balanceUsd: scale * 2.6, netFlow24h: scale * 0.14 * netBias },
        { id: 'whale-alpha', label: '巨鲸地址 0x7a9...e21', group: 'whale', balanceUsd: scale * 4.2, netFlow24h: scale * 0.74 * netBias },
        { id: 'whale-beta', label: '巨鲸地址 0x3f1...9b4', group: 'whale', balanceUsd: scale * 2.9, netFlow24h: -scale * 0.31 * netBias },
        { id: 'whale-gamma', label: 'Smart Money 集群 #12', group: 'whale', balanceUsd: scale * 3.4, netFlow24h: scale * 0.52 * netBias },
        { id: 'fund-a', label: 'Paradigm / Quant Fund', group: 'institution', balanceUsd: scale * 3.9, netFlow24h: scale * 0.38 * netBias },
        { id: 'fund-b', label: 'Amber / Cumberland', group: 'institution', balanceUsd: scale * 2.4, netFlow24h: scale * 0.21 * netBias },
      ]
    : [
        { id: 'nasdaq-core', label: `${asset.displaySymbol} 主撮合盘`, group: 'exchange', balanceUsd: scale * 9.0, netFlow24h: scale * 0.75 * netBias },
        { id: 'blackrock', label: 'BlackRock 机构持仓', group: 'institution', balanceUsd: scale * 8.4, netFlow24h: scale * 0.62 * netBias },
        { id: 'vanguard', label: 'Vanguard 指数资金', group: 'etf', balanceUsd: scale * 7.8, netFlow24h: scale * 0.48 * netBias },
        { id: 'qqq-etf', label: 'QQQ / SPY 被动申购', group: 'etf', balanceUsd: scale * 6.5, netFlow24h: scale * 0.85 * netBias },
        { id: 'citadel', label: 'Citadel Securities MM', group: 'market_maker', balanceUsd: scale * 4.5, netFlow24h: scale * 0.15 * netBias },
        { id: 'janestreet', label: 'Jane Street 期权做市', group: 'market_maker', balanceUsd: scale * 4.1, netFlow24h: -scale * 0.12 * netBias },
        { id: 'darkpool', label: '机构暗池 ATS 大宗', group: 'exchange', balanceUsd: scale * 5.2, netFlow24h: scale * 0.56 * netBias },
        { id: 'hedge-1', label: '多策略量化对冲基金', group: 'institution', balanceUsd: scale * 3.7, netFlow24h: scale * 0.41 * netBias },
        { id: 'options-dealer', label: 'Gamma 做市商对冲盘', group: 'market_maker', balanceUsd: scale * 3.3, netFlow24h: scale * 0.34 * netBias },
        { id: 'sovereign', label: '主权财富基金席位', group: 'whale', balanceUsd: scale * 4.9, netFlow24h: scale * 0.67 * netBias },
        { id: 'insider-flow', label: '大宗期权扫单资金', group: 'whale', balanceUsd: scale * 2.8, netFlow24h: -scale * 0.22 * netBias },
      ];

  const links: WalletLink[] = isCrypto
    ? [
        { source: 'ibit', target: 'coinbase', amountUsd: scale * 1.4, type: 'inflow' },
        { source: 'coinbase', target: 'spot-core', amountUsd: scale * 1.8, type: 'inflow' },
        { source: 'binance', target: 'spot-core', amountUsd: scale * 2.2, type: 'inflow' },
        { source: 'whale-alpha', target: 'binance', amountUsd: scale * 1.1, type: netBias > 0 ? 'inflow' : 'outflow' },
        { source: 'wintermute', target: 'binance', amountUsd: scale * 0.9, type: 'rebalance' },
        { source: 'wintermute', target: 'okx', amountUsd: scale * 0.75, type: 'rebalance' },
        { source: 'jump', target: 'spot-core', amountUsd: scale * 0.85, type: 'rebalance' },
        { source: 'whale-gamma', target: 'coinbase', amountUsd: scale * 1.0, type: 'inflow' },
        { source: 'whale-beta', target: 'okx', amountUsd: scale * 0.68, type: 'outflow' },
        { source: 'fund-a', target: 'ibit', amountUsd: scale * 1.2, type: 'inflow' },
        { source: 'fund-b', target: 'spot-core', amountUsd: scale * 0.7, type: 'inflow' },
        { source: 'okx', target: 'spot-core', amountUsd: scale * 1.15, type: 'rebalance' },
      ]
    : [
        { source: 'qqq-etf', target: 'nasdaq-core', amountUsd: scale * 2.1, type: 'inflow' },
        { source: 'blackrock', target: 'darkpool', amountUsd: scale * 1.7, type: 'inflow' },
        { source: 'darkpool', target: 'nasdaq-core', amountUsd: scale * 1.9, type: 'inflow' },
        { source: 'vanguard', target: 'qqq-etf', amountUsd: scale * 1.5, type: 'inflow' },
        { source: 'citadel', target: 'nasdaq-core', amountUsd: scale * 1.3, type: 'rebalance' },
        { source: 'janestreet', target: 'options-dealer', amountUsd: scale * 1.1, type: 'rebalance' },
        { source: 'options-dealer', target: 'nasdaq-core', amountUsd: scale * 1.25, type: netBias > 0 ? 'inflow' : 'outflow' },
        { source: 'sovereign', target: 'darkpool', amountUsd: scale * 1.35, type: 'inflow' },
        { source: 'hedge-1', target: 'citadel', amountUsd: scale * 0.95, type: 'rebalance' },
        { source: 'insider-flow', target: 'options-dealer', amountUsd: scale * 0.82, type: netBias > 0 ? 'inflow' : 'outflow' },
        { source: 'hedge-1', target: 'nasdaq-core', amountUsd: scale * 0.88, type: 'outflow' },
      ];

  return {
    symbol: asset.symbol,
    bids,
    asks,
    imbalance: Number(imbalance.toFixed(3)),
    exchangeQuotes,
    volumeProfile,
    liquidityHeatmap,
    volSurface,
    walletGraph: { nodes, links },
  };
}

function ratingFromScore(score: number): { rating: SignalRating; label: string } {
  if (score >= 42) return { rating: 'STRONG_BUY', label: '强烈看多' };
  if (score >= 16) return { rating: 'BUY', label: '偏多布局' };
  if (score > -16) return { rating: 'HOLD', label: '震荡观望' };
  if (score > -42) return { rating: 'SELL', label: '逢高减仓' };
  return { rating: 'STRONG_SELL', label: '看空防守' };
}

export function computeAIQuantAdvice(
  asset: AssetSummary,
  candles: CandlePoint[],
  micro?: AssetMicrostructure
): AIQuantAdvice {
  const closes = candles.map((c) => c.close);
  const price = asset.price || closes[closes.length - 1] || 100;

  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const ema20Arr = calcEMA(closes, 20);
  const ema50Arr = calcEMA(closes, 50);

  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const macdSignalArr = calcEMA(macdLine, 9);

  const ema20 = ema20Arr[ema20Arr.length - 1] ?? price;
  const ema50 = ema50Arr[ema50Arr.length - 1] ?? price;
  const macd = macdLine[macdLine.length - 1] ?? 0;
  const macdSignal = macdSignalArr[macdSignalArr.length - 1] ?? 0;
  const macdHist = macd - macdSignal;

  const rsi14 = calcRSI(closes, 14);
  const boll = calcBollinger(closes, 20, 2);
  const atr14 = Math.max(price * 0.008, calcATR(candles, 14));
  const atrPct = (atr14 / price) * 100;
  const vwap = calcVWAP(candles);

  const vp = micro?.volumeProfile ?? computeVolumeProfile(candles, 24);
  const imbalance = micro?.imbalance ?? (asset.changePercent24h >= 0 ? 0.14 : -0.12);

  // Factor 1: Trend Momentum (-100..+100)
  const emaSpreadPct = ((ema20 - ema50) / Math.max(0.0001, ema50)) * 100;
  const priceVsEma20 = ((price - ema20) / Math.max(0.0001, ema20)) * 100;
  const trendScore = Math.max(
    -100,
    Math.min(
      100,
      Math.round(emaSpreadPct * 14 + priceVsEma20 * 10 + (macdHist >= 0 ? 18 : -18))
    )
  );

  // Factor 2: Mean Reversion / Oscillator
  let reversionScore = 0;
  if (rsi14 < 32) reversionScore = 68;
  else if (rsi14 < 45) reversionScore = 30;
  else if (rsi14 <= 62) reversionScore = 15;
  else if (rsi14 <= 74) reversionScore = -18;
  else reversionScore = -62;

  const bollPos =
    boll.upper > boll.lower ? (price - boll.lower) / (boll.upper - boll.lower) : 0.5;
  reversionScore = Math.max(
    -100,
    Math.min(100, Math.round(reversionScore + (0.5 - bollPos) * 45))
  );

  // Factor 3: Volume Profile & Microstructure
  const pocDistPct = ((price - vp.poc) / Math.max(0.0001, vp.poc)) * 100;
  const vwapDistPct = ((price - vwap) / Math.max(0.0001, vwap)) * 100;
  const liquidityScore = Math.max(
    -100,
    Math.min(
      100,
      Math.round(imbalance * 120 + (vwapDistPct > 0 ? 16 : -14) + (pocDistPct > 0 && pocDistPct < 4 ? 18 : -8))
    )
  );

  // Factor 4: Volatility & Derivatives Regime
  const ivSkew = micro?.volSurface.skew25d ?? (asset.category === 'stock' ? 4.2 : -2.1);
  const volScore = Math.max(
    -100,
    Math.min(
      100,
      Math.round(
        (atrPct < 4.5 ? 22 : -24) +
          (asset.iv30d < 55 ? 15 : -12) +
          (ivSkew < 6 ? 12 : -20)
      )
    )
  );

  // Factor 5: Capital Flow & Multi-Exchange Spread
  const netFlowRatio = micro
    ? micro.walletGraph.nodes.reduce((a, n) => a + n.netFlow24h, 0) /
      Math.max(1, micro.walletGraph.nodes.reduce((a, n) => a + Math.abs(n.netFlow24h), 0))
    : asset.changePercent24h >= 0
      ? 0.42
      : -0.35;
  const flowScore = Math.max(
    -100,
    Math.min(100, Math.round(netFlowRatio * 75 + asset.changePercent24h * 4.5))
  );

  const compositeScore = Math.max(
    -98,
    Math.min(
      98,
      Math.round(
        trendScore * 0.3 +
          reversionScore * 0.18 +
          liquidityScore * 0.22 +
          volScore * 0.12 +
          flowScore * 0.18
      )
    )
  );

  const { rating, label } = ratingFromScore(compositeScore);
  const confidence = Math.min(96, Math.max(54, Math.round(58 + Math.abs(compositeScore) * 0.42)));

  const direction: 'LONG' | 'SHORT' | 'NEUTRAL' =
    compositeScore >= 16 ? 'LONG' : compositeScore <= -16 ? 'SHORT' : 'NEUTRAL';

  const fmt = (v: number) => Number(v.toPrecision(6));

  let entryLow = price - atr14 * 0.45;
  let entryHigh = price + atr14 * 0.15;
  let stopLoss = price - atr14 * 1.65;
  let tp1 = price + atr14 * 2.4;
  let tp2 = price + atr14 * 4.1;

  if (direction === 'SHORT') {
    entryLow = price - atr14 * 0.15;
    entryHigh = price + atr14 * 0.45;
    stopLoss = price + atr14 * 1.65;
    tp1 = price - atr14 * 2.4;
    tp2 = price - atr14 * 4.1;
  } else if (direction === 'NEUTRAL') {
    entryLow = Math.min(vp.val, price - atr14 * 0.7);
    entryHigh = Math.max(vp.vah, price + atr14 * 0.7);
    stopLoss = price - atr14 * 1.5;
    tp1 = price + atr14 * 1.8;
    tp2 = price + atr14 * 3.0;
  }

  const risk = Math.max(0.0001, Math.abs(price - stopLoss));
  const reward = Math.abs(tp1 - price);
  const riskReward = Number((reward / risk).toFixed(2));
  const kellyRaw = Math.max(2, Math.min(18, (confidence / 100 - (1 - confidence / 100) / Math.max(1.1, riskReward)) * 28));
  const positionSizePct = direction === 'NEUTRAL' ? 4 : Number(kellyRaw.toFixed(1));

  const regime =
    compositeScore >= 42
      ? '多头趋势共振加速'
      : compositeScore >= 16
        ? '温和上行与资金吸筹'
        : compositeScore > -16
          ? '核心筹码区震荡整理'
          : compositeScore > -42
            ? '动能衰减与阻力承压'
            : '空头主导与流动性撤离';

  const toStatus = (s: number): 'bullish' | 'neutral' | 'bearish' =>
    s >= 15 ? 'bullish' : s <= -15 ? 'bearish' : 'neutral';

  const factors: QuantFactor[] = [
    {
      name: '趋势动量 (EMA / MACD)',
      value: `EMA20 ${ema20 >= ema50 ? '>' : '<'} EMA50 · Hist ${macdHist >= 0 ? '+' : ''}${macdHist.toFixed(2)}`,
      score: trendScore,
      status: toStatus(trendScore),
      detail:
        ema20 >= ema50
          ? '短期均线维持多头排列，趋势结构完整'
          : '均线空头压制，上方抛压仍需消化',
    },
    {
      name: '均值回归 (RSI / BOLL)',
      value: `RSI ${rsi14.toFixed(1)} · %B ${(bollPos * 100).toFixed(0)}%`,
      score: reversionScore,
      status: toStatus(reversionScore),
      detail:
        rsi14 > 70
          ? '短线进入超买区间，追高盈亏比收窄'
          : rsi14 < 35
            ? '处于超卖弹性区，具备均值回归修复动能'
            : '震荡指标处于健康中性通道，无极端背离',
    },
    {
      name: '盘口与筹码 (POC / Depth)',
      value: `POC $${fmt(vp.poc)} · 盘口失衡 ${(imbalance * 100).toFixed(1)}%`,
      score: liquidityScore,
      status: toStatus(liquidityScore),
      detail:
        imbalance >= 0
          ? '买盘挂单深度占优且价格站稳高成交节点上方'
          : '卖盘阻力墙偏厚，突破需放量承接',
    },
    {
      name: '波动率曲面 (IV / ATR)',
      value: `IV ${asset.iv30d.toFixed(1)}% · ATR ${atrPct.toFixed(2)}%`,
      score: volScore,
      status: toStatus(volScore),
      detail:
        atrPct < 4.5
          ? '波动率结构平稳，适合趋势持仓与分批建仓'
          : '隐含与实现波动率双升，需严控杠杆与止损宽度',
    },
    {
      name: asset.category === 'crypto' ? '链上巨鲸与跨所溢价' : '机构暗池与 ETF 资金流',
      value: `净流向 ${netFlowRatio >= 0 ? '+' : ''}${(netFlowRatio * 100).toFixed(0)}%`,
      score: flowScore,
      status: toStatus(flowScore),
      detail:
        netFlowRatio >= 0
          ? '头部资金地址与机构席位呈连续净流入态势'
          : '部分大额账户出现获利了结与资金流出迹象',
    },
  ];

  const bullThesis = [
    `现价相对成交量控制点 POC ($${fmt(vp.poc)}) 偏离 ${pocDistPct >= 0 ? '+' : ''}${pocDistPct.toFixed(2)}%，${pocDistPct >= 0 ? '下方筹码峰形成有效支撑带' : '接近价值区下沿 VAL，具备逢低吸筹价值'}。`,
    `VWAP 均价位于 $${fmt(vwap)}，${price >= vwap ? '日内买盘主导权稳固，机构执行成本位于现价下方' : '回归 VWAP 均线有望触发量化买盘回补'}。`,
    asset.category === 'crypto'
      ? `CCXT 多交易所价差收敛，衍生品隐含波动率 ${asset.iv30d.toFixed(1)}%，资金费率处于健康区间。`
      : `OpenBB 基本面因子稳定${asset.peRatio ? ` (PE ${asset.peRatio.toFixed(1)}x / Beta ${asset.beta?.toFixed(2)})` : ''}，暗池大宗买盘活跃。`,
  ];

  const riskWarnings = [
    `当前 14 周期 ATR 波动幅度为 ${atrPct.toFixed(2)}%，若跌破风控位 $${fmt(stopLoss)} 需严格执行纪律止损。`,
    rsi14 > 68
      ? `RSI(14) 达 ${rsi14.toFixed(1)} 偏高水平，切忌一次性满仓追涨，建议分 2–3 笔回踩挂单。`
      : `若宏观流动性或大盘指数突发回撤，可能导致隐含波动率急升并放大短线滑点。`,
  ];

  const summary =
    direction === 'LONG'
      ? `综合 5 大量化因子评分 ${compositeScore > 0 ? '+' : ''}${compositeScore}，${asset.zhName} (${asset.displaySymbol}) 处于「${regime}」。建议在 $${fmt(entryLow)}–$${fmt(entryHigh)} 区间分批偏多布局，首目标看 $${fmt(tp1)}，严格止损 $${fmt(stopLoss)}（盈亏比 1:${riskReward}）。`
      : direction === 'SHORT'
        ? `综合量化评分 ${compositeScore}，${asset.zhName} (${asset.displaySymbol}) 动能转弱进入「${regime}」。建议逢反抽 $${fmt(entryLow)}–$${fmt(entryHigh)} 减仓或轻仓对冲，防守止损 $${fmt(stopLoss)}，下方支撑关注 $${fmt(tp1)}。`
        : `综合量化评分 ${compositeScore > 0 ? '+' : ''}${compositeScore}，${asset.zhName} (${asset.displaySymbol}) 处于「${regime}」。多空因子分歧较大，建议耐心等待突破 VAH ($${fmt(vp.vah)}) 或回踩 VAL ($${fmt(vp.val)}) 后的右侧确认信号。`;

  // Multi-AI Debate (TradingAgents + AI Hedge Fund + Jane Street Devil's Advocate)
  const analysts: AnalystVote[] = [
    {
      id: 'momentum',
      role: '趋势动量派',
      persona: 'TradingAgents · Trend Analyst',
      stance: trendScore >= 15 ? 'BULL' : trendScore <= -15 ? 'BEAR' : 'NEUTRAL',
      stanceLabel: trendScore >= 15 ? '看多' : trendScore <= -15 ? '看空' : '观望',
      confidence: Math.min(94, 58 + Math.abs(trendScore) * 0.36) | 0,
      argument:
        ema20 >= ema50
          ? `EMA20 ($${fmt(ema20)}) 稳居 EMA50 ($${fmt(ema50)}) 上方且 MACD 柱体 ${macdHist >= 0 ? '翻红扩张' : '温和收敛'}，右侧趋势尚未破坏，回踩即买点。`
          : `EMA20 受压于 EMA50 下方，短期反弹容易遭遇均线阻力抛压，需等待放量站回均线再转多。`,
    },
    {
      id: 'devil',
      role: '空头风控质疑官',
      persona: 'Jane Street · Devil’s Advocate',
      stance: rsi14 > 65 || atrPct > 4.2 ? 'BEAR' : reversionScore > 25 ? 'BULL' : 'NEUTRAL',
      stanceLabel: rsi14 > 65 || atrPct > 4.2 ? '质疑看空' : reversionScore > 25 ? '超卖博弈' : '谨慎观察',
      confidence: Math.min(92, 62 + Math.round(Math.abs(rsi14 - 50) * 0.7)),
      argument:
        rsi14 > 65
          ? `反问：RSI(14) 已达 ${rsi14.toFixed(1)} 且布林带位置 ${(bollPos * 100).toFixed(0)}%，此时追多你的边际优势在哪？一旦跌破 $${fmt(stopLoss)} 止损会否引发踩踏？`
          : `反问：当前 ATR 波动率 ${atrPct.toFixed(2)}%，若大盘突然回撤导致相关性飙升至 1，你的仓位能否扛住连续两根 2×ATR 反向长阴？`,
    },
    {
      id: 'fundamental',
      role: asset.category === 'stock' ? '价值与机构派' : '链上与衍生品派',
      persona: 'AI Hedge Fund · Fundamental / On-Chain',
      stance: flowScore >= 15 ? 'BULL' : flowScore <= -15 ? 'BEAR' : 'NEUTRAL',
      stanceLabel: flowScore >= 15 ? '看多' : flowScore <= -15 ? '看空' : '中性',
      confidence: Math.min(91, 60 + Math.abs(flowScore) * 0.34) | 0,
      argument:
        asset.category === 'stock'
          ? `SEC 13F 头部机构持仓结构稳固${asset.peRatio ? `，PE ${asset.peRatio.toFixed(1)}x / Beta ${asset.beta?.toFixed(2) ?? '1.2'}` : ''}，暗池资金净流向 ${(netFlowRatio * 100).toFixed(0)}%，基本面具备承接力。`
          : `链上大额地址与交易所净流向 ${(netFlowRatio * 100).toFixed(0)}%，30D 隐含波动率 ${asset.iv30d.toFixed(1)}%，衍生品拥挤度处于可控水平。`,
    },
    {
      id: 'micro',
      role: '盘口微结构派',
      persona: 'Quant Microstructure · Orderflow',
      stance: liquidityScore >= 15 ? 'BULL' : liquidityScore <= -15 ? 'BEAR' : 'NEUTRAL',
      stanceLabel: liquidityScore >= 15 ? '看多' : liquidityScore <= -15 ? '看空' : '均衡',
      confidence: Math.min(93, 59 + Math.abs(liquidityScore) * 0.35) | 0,
      argument: `盘口买卖失衡度 ${(imbalance * 100).toFixed(1)}%，核心筹码峰 POC 位于 $${fmt(vp.poc)}，现价${price >= vp.poc ? '站稳筹码密集区上方形成支撑垫' : '位于筹码峰下方需放量消化套牢盘'}。`,
    },
  ];

  const bullVotes = analysts.filter((a) => a.stance === 'BULL').length;
  const bearVotes = analysts.filter((a) => a.stance === 'BEAR').length;
  const neutralVotes = analysts.length - bullVotes - bearVotes;

  const cioVerdict =
    bullVotes > bearVotes
      ? `投票结果 ${bullVotes} 看多 / ${neutralVotes} 中性 / ${bearVotes} 质疑：多头结构占优，采纳风控官建议——严禁满仓追高，在 $${fmt(entryLow)}–$${fmt(entryHigh)} 拆单分批建仓，跌破 $${fmt(stopLoss)} 无条件止损。`
      : bearVotes > bullVotes
        ? `投票结果 ${bearVotes} 质疑看空 / ${neutralVotes} 中性 / ${bullVotes} 看多：反方风控理由充分，优先保护本金或逢反弹减仓，不急于左侧接飞刀。`
        : `投票结果多空分歧（${bullVotes} 多 / ${neutralVotes} 中性 / ${bearVotes} 空）：边际赔率尚不突出，建议轻仓观察，等待突破 VAH ($${fmt(vp.vah)}) 或回踩 VAL ($${fmt(vp.val)}) 后再出手。`;

  const devilChallenge = `Jane Street 风控三问：① 如果此刻没有持仓，你愿意在 $${fmt(price)} 重新开仓吗？② 这笔交易被证伪的具体价格是 $${fmt(stopLoss)}，跌破后你会果断止损吗？③ 若明天波动率翻倍至 ${(atrPct * 2).toFixed(1)}%，${positionSizePct}% 仓位的最大回撤你能否坦然接受？`;

  return {
    symbol: asset.symbol,
    generatedAt: new Date().toISOString(),
    engine: 'Lumina Multi-Factor AI',
    rating,
    label,
    confidence,
    compositeScore,
    regime,
    summary,
    tradePlan: {
      direction,
      entryZone: [fmt(entryLow), fmt(entryHigh)],
      stopLoss: fmt(stopLoss),
      takeProfit1: fmt(tp1),
      takeProfit2: fmt(tp2),
      riskReward,
      positionSizePct,
      timeframe: '1H – 4H 波段 / 日内量化',
    },
    indicators: {
      rsi14: Number(rsi14.toFixed(2)),
      macd: Number(macd.toFixed(4)),
      macdSignal: Number(macdSignal.toFixed(4)),
      macdHist: Number(macdHist.toFixed(4)),
      ema20: fmt(ema20),
      ema50: fmt(ema50),
      bollUpper: fmt(boll.upper),
      bollMid: fmt(boll.mid),
      bollLower: fmt(boll.lower),
      atr14: fmt(atr14),
      atrPct: Number(atrPct.toFixed(2)),
      vwap: fmt(vwap),
    },
    factors,
    debate: {
      bullVotes,
      neutralVotes,
      bearVotes,
      analysts,
      cioVerdict,
      devilChallenge,
    },
    bullThesis,
    riskWarnings,
    executionNotes:
      direction === 'LONG'
        ? `建议采用 TWAP/冰山拆单在入场区间分 3 笔建仓（40% / 35% / 25%），触及 TP1 ($${fmt(tp1)}) 后将止损上移至成本价保护利润。`
        : direction === 'SHORT'
          ? `建议优先降低现货敞口，若使用衍生品对冲请将单笔风险控制在总净值 1.5% 以内，避免逆势扛单。`
          : `建议维持轻仓观察，可在区间上下沿设置价格预警，等待成交量放大至 20 日均量 1.5 倍以上再顺势介入。`,
  };
}
