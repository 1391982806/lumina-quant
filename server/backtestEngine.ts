import type { AssetSummary, CandlePoint } from '../src/types/market.ts';
import { calcBollinger, calcEMA, calcRSI } from './quantEngine.ts';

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

function extractNumber(text: string, regex: RegExp, fallback: number, min: number, max: number): number {
  const m = text.match(regex);
  if (m?.[1]) {
    const v = Number(m[1]);
    if (Number.isFinite(v)) return Math.max(min, Math.min(max, v));
  }
  return fallback;
}

export function runStrategyBacktest(
  asset: AssetSummary,
  candles: CandlePoint[],
  prompt: string,
  initialCapital = 10000
): BacktestResult {
  const cleanPrompt = (prompt || 'RSI 低于 38 买入，涨 6% 止盈，跌 3% 止损').trim();
  const lower = cleanPrompt.toLowerCase();

  // 1. Natural-language strategy parser
  let strategyType: BacktestResult['strategyType'] = 'rsi_reversion';
  if (lower.includes('布林') || lower.includes('boll')) {
    strategyType = 'bollinger_bounce';
  } else if (lower.includes('均线') || lower.includes('ema') || lower.includes('金叉') || lower.includes('ma')) {
    strategyType = 'ema_cross';
  } else if (lower.includes('突破') || lower.includes('新高') || lower.includes('breakout') || lower.includes('追')) {
    strategyType = 'breakout';
  } else if (lower.includes('macd')) {
    strategyType = 'macd_trend';
  }

  const stopLossPct = extractNumber(
    cleanPrompt,
    /(?:止损|跌|sl)[^\d]{0,6}(\d+(?:\.\d+)?)\s*%?/i,
    3.2,
    0.8,
    25
  );
  const takeProfitPct = extractNumber(
    cleanPrompt,
    /(?:止盈|涨|tp|目标)[^\d]{0,6}(\d+(?:\.\d+)?)\s*%?/i,
    6.5,
    1.2,
    60
  );
  const rsiBuy = extractNumber(
    cleanPrompt,
    /rsi[^\d]{0,8}(?:低于|小于|<|<=)\s*(\d+(?:\.\d+)?)/i,
    40,
    15,
    55
  );
  const rsiSell = extractNumber(
    cleanPrompt,
    /rsi[^\d]{0,8}(?:高于|大于|>|>=)\s*(\d+(?:\.\d+)?)/i,
    68,
    55,
    88
  );

  const closes = candles.map((c) => c.close);
  const emaFast = calcEMA(closes, 12);
  const emaSlow = calcEMA(closes, 26);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const macdLine = emaFast.map((v, i) => v - emaSlow[i]);
  const macdSig = calcEMA(macdLine, 9);

  const feeRate = 0.0005; // 5 bps per side
  let cash = initialCapital;
  let units = 0;
  let entryPrice = 0;
  let entryTime = 0;

  const trades: BacktestTrade[] = [];
  const equityCurve: Array<{ time: number; equity: number; benchmark: number }> = [];
  const startIdx = Math.min(24, Math.max(2, Math.floor(candles.length * 0.15)));
  const startPrice = candles[startIdx]?.close || closes[0] || asset.price;

  let peakEquity = initialCapital;
  let maxDrawdown = 0;
  const barReturns: number[] = [];
  let prevEquity = initialCapital;

  for (let i = startIdx; i < candles.length; i++) {
    const bar = candles[i];
    const sliceCloses = closes.slice(0, i + 1);
    const rsi = calcRSI(sliceCloses, 14);
    const boll = calcBollinger(sliceCloses, 20, 1.85);
    const prevHigh12 = Math.max(...candles.slice(Math.max(0, i - 12), i).map((c) => c.high));

    // Check exit if in position
    if (units > 0) {
      const slPrice = entryPrice * (1 - stopLossPct / 100);
      const tpPrice = entryPrice * (1 + takeProfitPct / 100);
      let exitPrice: number | null = null;
      let reason: BacktestTrade['reason'] = '信号平仓';

      if (bar.low <= slPrice) {
        exitPrice = slPrice;
        reason = '止损触发';
      } else if (bar.high >= tpPrice) {
        exitPrice = tpPrice;
        reason = '止盈触发';
      } else if (strategyType === 'rsi_reversion' && rsi >= rsiSell) {
        exitPrice = bar.close;
      } else if (strategyType === 'ema_cross' && ema20[i] < ema50[i] && ema20[i - 1] >= ema50[i - 1]) {
        exitPrice = bar.close;
      } else if (strategyType === 'bollinger_bounce' && bar.close >= boll.upper) {
        exitPrice = bar.close;
      } else if (strategyType === 'macd_trend' && macdLine[i] < macdSig[i] && macdLine[i - 1] >= macdSig[i - 1]) {
        exitPrice = bar.close;
      }

      if (exitPrice !== null) {
        const gross = units * exitPrice;
        cash = gross * (1 - feeRate);
        const pnlPct = ((exitPrice - entryPrice) / entryPrice) * 100 - feeRate * 200;
        trades.push({
          entryTime,
          exitTime: bar.time,
          entryPrice: Number(entryPrice.toPrecision(6)),
          exitPrice: Number(exitPrice.toPrecision(6)),
          pnlPct: Number(pnlPct.toFixed(2)),
          reason,
        });
        units = 0;
      }
    } else {
      // Check entry signal
      let shouldBuy = false;
      if (strategyType === 'rsi_reversion') {
        shouldBuy = rsi <= rsiBuy;
      } else if (strategyType === 'ema_cross') {
        shouldBuy = ema20[i] > ema50[i] && (ema20[i - 1] <= ema50[i - 1] || (i % 24 === 0 && bar.close > ema20[i]));
      } else if (strategyType === 'bollinger_bounce') {
        shouldBuy = bar.low <= boll.lower * 1.004;
      } else if (strategyType === 'breakout') {
        shouldBuy = bar.close > prevHigh12;
      } else if (strategyType === 'macd_trend') {
        shouldBuy = macdLine[i] > macdSig[i] && macdLine[i - 1] <= macdSig[i - 1];
      }

      if (shouldBuy && cash > 0) {
        entryPrice = bar.close;
        entryTime = bar.time;
        units = (cash * (1 - feeRate)) / entryPrice;
        cash = 0;
      }
    }

    const eq = units > 0 ? units * bar.close : cash;
    const bench = initialCapital * (bar.close / startPrice);
    if (eq > peakEquity) peakEquity = eq;
    const dd = peakEquity > 0 ? ((peakEquity - eq) / peakEquity) * 100 : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
    if (prevEquity > 0) barReturns.push((eq - prevEquity) / prevEquity);
    prevEquity = eq;

    equityCurve.push({
      time: bar.time,
      equity: Number(eq.toFixed(2)),
      benchmark: Number(bench.toFixed(2)),
    });
  }

  // Close open position at final bar for reporting
  const lastBar = candles[candles.length - 1];
  if (units > 0 && lastBar) {
    const exitPrice = lastBar.close;
    cash = units * exitPrice * (1 - feeRate);
    const pnlPct = ((exitPrice - entryPrice) / entryPrice) * 100 - feeRate * 200;
    trades.push({
      entryTime,
      exitTime: lastBar.time,
      entryPrice: Number(entryPrice.toPrecision(6)),
      exitPrice: Number(exitPrice.toPrecision(6)),
      pnlPct: Number(pnlPct.toFixed(2)),
      reason: '期末平仓',
    });
    units = 0;
  }

  const finalEquity = equityCurve[equityCurve.length - 1]?.equity ?? initialCapital;
  const totalReturnPct = ((finalEquity - initialCapital) / initialCapital) * 100;
  const buyHoldReturnPct =
    lastBar && startPrice > 0 ? ((lastBar.close - startPrice) / startPrice) * 100 : 0;
  const alphaPct = totalReturnPct - buyHoldReturnPct;

  const wins = trades.filter((t) => t.pnlPct > 0);
  const losses = trades.filter((t) => t.pnlPct <= 0);
  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;

  const grossProfit = wins.reduce((s, t) => s + t.pnlPct, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlPct, 0));
  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 3.5 : 1.0;

  // Sharpe & 95% Historical VaR (quant-trading-math)
  const meanRet =
    barReturns.reduce((a, b) => a + b, 0) / Math.max(1, barReturns.length);
  const stdRet = Math.sqrt(
    barReturns.reduce((a, b) => a + (b - meanRet) ** 2, 0) /
      Math.max(1, barReturns.length)
  );
  const sharpeRatio = stdRet > 1e-6 ? (meanRet / stdRet) * Math.sqrt(252) : 0;

  const candleRets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0) candleRets.push(((closes[i] - closes[i - 1]) / closes[i - 1]) * 100);
  }
  candleRets.sort((a, b) => a - b);
  const var95Idx = Math.max(0, Math.floor(candleRets.length * 0.05));
  const var95Pct = Math.abs(candleRets[var95Idx] ?? -2.4);

  const avgWin = wins.length > 0 ? grossProfit / wins.length : takeProfitPct;
  const avgLoss = losses.length > 0 ? grossLoss / losses.length : stopLossPct;
  const bRatio = avgWin / Math.max(0.2, avgLoss);
  const pProb = trades.length > 0 ? winRatePct / 100 : 0.52;
  const fullKelly = (pProb * bRatio - (1 - pProb)) / Math.max(0.2, bRatio);
  const kellyOptimalPct = Math.max(0, Math.min(25, fullKelly * 25)); // Quarter-Kelly safety cap

  const ruleMap: Record<BacktestResult['strategyType'], string> = {
    rsi_reversion: `RSI(14) ≤ ${rsiBuy} 买入 · RSI ≥ ${rsiSell} 或止盈 ${takeProfitPct}% / 止损 ${stopLossPct}%`,
    ema_cross: `EMA20 上穿 EMA50 金叉买入 · 死叉或止盈 ${takeProfitPct}% / 止损 ${stopLossPct}%`,
    bollinger_bounce: `回踩布林带下轨低吸 · 触及上轨或止盈 ${takeProfitPct}% / 止损 ${stopLossPct}%`,
    breakout: `突破 12 周期高点顺势追多 · 止盈 ${takeProfitPct}% / 止损 ${stopLossPct}%`,
    macd_trend: `MACD 金叉动能入场 · 死叉或止盈 ${takeProfitPct}% / 止损 ${stopLossPct}%`,
  };

  const aiVerdict =
    trades.length === 0
      ? `该区间内未触发符合条件的入场信号（参数可能过严），建议放宽 RSI 阈值或切换为均线金叉/布林带策略重新回测。`
      : totalReturnPct > 0 && profitFactor >= 1.35
        ? `回测表现稳健：净收益 ${totalReturnPct >= 0 ? '+' : ''}${totalReturnPct.toFixed(2)}%，盈亏因子 ${profitFactor.toFixed(2)}，最大回撤控制在 ${maxDrawdown.toFixed(2)}%。建议按 1/4 凯利仓位（≤ ${Math.max(4, Math.round(kellyOptimalPct))}%）进行模拟跟踪。`
        : alphaPct > 0
          ? `策略相对买入持有跑出 +${alphaPct.toFixed(2)}% 超额防守收益，但绝对胜率偏一般，建议优化止盈止损比后再实盘验证。`
          : `该参数在当前行情周期下弱于直接持有（Alpha ${alphaPct.toFixed(2)}%），建议收紧止损或结合趋势过滤避免震荡磨损。`;

  return {
    symbol: asset.symbol,
    zhName: asset.zhName,
    prompt: cleanPrompt,
    parsedRuleSummary: ruleMap[strategyType],
    strategyType,
    params: {
      stopLossPct,
      takeProfitPct,
      initialCapital,
      feeRateBps: 5,
    },
    metrics: {
      totalReturnPct: Number(totalReturnPct.toFixed(2)),
      buyHoldReturnPct: Number(buyHoldReturnPct.toFixed(2)),
      alphaPct: Number(alphaPct.toFixed(2)),
      winRatePct: Number(winRatePct.toFixed(1)),
      maxDrawdownPct: Number(maxDrawdown.toFixed(2)),
      sharpeRatio: Number(sharpeRatio.toFixed(2)),
      profitFactor: Number(profitFactor.toFixed(2)),
      tradeCount: trades.length,
      finalEquity: Number(finalEquity.toFixed(2)),
      var95Pct: Number(var95Pct.toFixed(2)),
      kellyOptimalPct: Number(kellyOptimalPct.toFixed(1)),
    },
    equityCurve,
    recentTrades: trades.slice(-8).reverse(),
    aiVerdict,
  };
}
