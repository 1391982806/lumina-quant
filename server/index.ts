import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CryptoKlineSource, StockKlineSource } from '../src/types/market.ts';
import {
  getAllMarkets,
  getAssetKlines,
  getCCXTExchangeQuotes,
  getLiveCryptoOrderBook,
} from './marketData.ts';
import { buildMicrostructure, computeAIQuantAdvice } from './quantEngine.ts';
import { buildLocalQuantChatReply, getWatchlistNews } from './newsEngine.ts';
import { getSecIntelForStock } from './secEdgar.ts';
import { runStrategyBacktest } from './backtestEngine.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT ?? 3001);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'Lumina Quant API',
    stack: [
      'binance-spot-api',
      'ccxt',
      'openbb-compatible-equities',
      'lumina-multi-factor-ai',
    ],
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/markets', async (_req, res) => {
  try {
    const markets = await getAllMarkets();
    res.json({ markets, updatedAt: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/asset/:symbol/klines', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const interval = String(req.query.interval ?? '1h');
    const cryptoSource = req.query.cryptoSource as CryptoKlineSource | undefined;
    const stockSource = req.query.stockSource as StockKlineSource | undefined;
    const markets = await getAllMarkets();
    const asset = markets.find(
      (m) => m.symbol === symbol || m.displaySymbol === symbol
    );
    if (!asset) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    const result = await getAssetKlines(asset, interval, {
      cryptoSource,
      stockSource,
    });
    res.json({ symbol: asset.symbol, interval, ...result });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/asset/:symbol/detail', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const interval = String(req.query.interval ?? '1h');
    const cryptoSource = req.query.cryptoSource as CryptoKlineSource | undefined;
    const stockSource = req.query.stockSource as StockKlineSource | undefined;
    const markets = await getAllMarkets();
    const asset = markets.find(
      (m) => m.symbol === symbol || m.displaySymbol === symbol
    );
    if (!asset) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }

    const [klineResult, liveBook, liveCCXT, secIntel] = await Promise.all([
      getAssetKlines(asset, interval, { cryptoSource, stockSource }),
      asset.category === 'crypto' ? getLiveCryptoOrderBook(asset.symbol) : Promise.resolve(undefined),
      asset.category === 'crypto'
        ? getCCXTExchangeQuotes(asset.displaySymbol)
        : Promise.resolve(undefined),
      asset.category === 'stock' ? getSecIntelForStock(asset) : Promise.resolve(null),
    ]);

    const { candles, live: klinesLive, sourceUsed, sourceLabel, fallbackFrom } = klineResult;
    const microstructure = buildMicrostructure(asset, candles, liveBook, liveCCXT);
    const aiAdvice = computeAIQuantAdvice(asset, candles, microstructure);

    res.json({
      asset,
      interval,
      klinesLive,
      klineSourceUsed: sourceUsed,
      klineSourceLabel: sourceLabel,
      klineFallbackFrom: fallbackFrom,
      candles,
      microstructure,
      aiAdvice,
      secIntel,
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Optional BYOK LLM synthesis endpoint on top of real quant metrics
app.post('/api/asset/:symbol/ai-synthesize', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const { baseUrl, apiKey, model } = req.body as {
      baseUrl?: string;
      apiKey?: string;
      model?: string;
    };

    const markets = await getAllMarkets();
    const asset = markets.find(
      (m) => m.symbol === symbol || m.displaySymbol === symbol
    );
    if (!asset) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }

    const { candles } = await getAssetKlines(asset, '1h');
    const microstructure = buildMicrostructure(asset, candles);
    const baseAdvice = computeAIQuantAdvice(asset, candles, microstructure);

    if (!apiKey || !baseUrl) {
      res.json({ advice: baseAdvice });
      return;
    }

    const prompt = `你是一位机构级量化交易首席策略师。请基于以下实时量化计算数据，为 ${asset.zhName} (${asset.displaySymbol}, ${asset.category === 'stock' ? '美股' : '加密货币'}) 给出简洁、犀利、可执行的中文交易点评（不超过 180 字）：
- 现价: $${asset.price} (24h ${asset.changePercent24h}%)
- 多因子总分: ${baseAdvice.compositeScore} / 100 (${baseAdvice.label}, 置信度 ${baseAdvice.confidence}%)
- RSI(14): ${baseAdvice.indicators.rsi14}, EMA20: $${baseAdvice.indicators.ema20}, EMA50: $${baseAdvice.indicators.ema50}, VWAP: $${baseAdvice.indicators.vwap}
- Volume Profile POC: $${microstructure.volumeProfile.poc}, 盘口失衡: ${(microstructure.imbalance * 100).toFixed(1)}%, IV30d: ${asset.iv30d}%
- 策略区间: 入场 $${baseAdvice.tradePlan.entryZone[0]} - $${baseAdvice.tradePlan.entryZone[1]}, 止损 $${baseAdvice.tradePlan.stopLoss}, 止盈 $${baseAdvice.tradePlan.takeProfit1} / $${baseAdvice.tradePlan.takeProfit2}
只输出最终策略摘要文本，不要使用 Markdown 标题。`;

    const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const llmRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.35,
        max_tokens: 320,
      }),
    });

    if (!llmRes.ok) {
      res.json({
        advice: baseAdvice,
        llmWarning: `LLM 接口返回 ${llmRes.status}，已自动回退至本地多因子量化 AI 引擎。`,
      });
      return;
    }

    const llmJson = (await llmRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = llmJson?.choices?.[0]?.message?.content?.trim();
    if (content) {
      baseAdvice.summary = content;
      baseAdvice.engine = 'LLM Enhanced';
    }
    res.json({ advice: baseAdvice });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Real-time USD FX Rates endpoint (with 10-minute cache + safe fallback)
let fxCache: { rates: Record<string, number>; live: boolean; updatedAt: string; expiresAt: number } | null = null;
const FALLBACK_FX: Record<string, number> = {
  USD: 1,
  CNY: 7.26,
  EUR: 0.92,
  HKD: 7.78,
  GBP: 0.79,
  JPY: 154.5,
};

app.get('/api/fx-rates', async (_req, res) => {
  if (fxCache && fxCache.expiresAt > Date.now()) {
    res.json({
      rates: fxCache.rates,
      live: fxCache.live,
      updatedAt: fxCache.updatedAt,
    });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
    });
    if (!r.ok) throw new Error(`FX HTTP ${r.status}`);
    const json = (await r.json()) as { rates?: Record<string, number> };
    const src = json.rates ?? {};
    const rates: Record<string, number> = {
      USD: 1,
      CNY: Number((src.CNY ?? FALLBACK_FX.CNY).toFixed(4)),
      EUR: Number((src.EUR ?? FALLBACK_FX.EUR).toFixed(4)),
      HKD: Number((src.HKD ?? FALLBACK_FX.HKD).toFixed(4)),
      GBP: Number((src.GBP ?? FALLBACK_FX.GBP).toFixed(4)),
      JPY: Number((src.JPY ?? FALLBACK_FX.JPY).toFixed(2)),
    };
    const updatedAt = new Date().toISOString();
    fxCache = { rates, live: true, updatedAt, expiresAt: Date.now() + 10 * 60_000 };
    res.json({ rates, live: true, updatedAt });
  } catch {
    const updatedAt = new Date().toISOString();
    fxCache = {
      rates: FALLBACK_FX,
      live: false,
      updatedAt,
      expiresAt: Date.now() + 2 * 60_000,
    };
    res.json({ rates: FALLBACK_FX, live: false, updatedAt });
  } finally {
    clearTimeout(timer);
  }
});

// Watchlist News & AI Verdict endpoint
app.get('/api/news', async (req, res) => {
  try {
    const rawSymbols = String(req.query.symbols ?? '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const markets = await getAllMarkets();
    const targetAssets =
      rawSymbols.length > 0
        ? markets.filter(
            (m) =>
              rawSymbols.includes(m.symbol) ||
              rawSymbols.includes(m.displaySymbol)
          )
        : markets.slice(0, 5);

    const targetPool = targetAssets.length > 0 ? targetAssets : markets.slice(0, 4);
    const stockPool = targetPool.filter((a) => a.category === 'stock').slice(0, 5);

    const [items, secList] = await Promise.all([
      getWatchlistNews(targetPool),
      Promise.all(stockPool.map((s) => getSecIntelForStock(s))),
    ]);

    const secFilings = secList
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .flatMap((x) => x.filings)
      .sort((a, b) => b.filingDate.localeCompare(a.filingDate));

    const avgScore =
      items.length > 0
        ? Math.round(
            items.reduce((sum, n) => sum + n.aiVerdict.score, 0) / items.length
          )
        : 0;

    res.json({
      items,
      secFilings,
      summary: {
        total: items.length,
        secCount: secFilings.length,
        bullCount: items.filter((n) => n.aiVerdict.score >= 16).length,
        bearCount: items.filter((n) => n.aiVerdict.score <= -16).length,
        avgScore,
      },
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Vibe-Trading Natural-Language Strategy Backtest endpoint
app.post('/api/backtest', async (req, res) => {
  try {
    const { symbol, prompt, interval = '1h', initialCapital = 10000 } = req.body as {
      symbol?: string;
      prompt?: string;
      interval?: string;
      initialCapital?: number;
    };
    const markets = await getAllMarkets();
    const sym = String(symbol ?? 'NVDA').toUpperCase();
    const asset =
      markets.find((m) => m.symbol === sym || m.displaySymbol === sym) ?? markets[0];
    const { candles } = await getAssetKlines(asset, interval);
    const result = runStrategyBacktest(
      asset,
      candles,
      String(prompt ?? 'RSI 低于 38 买入，涨 6% 止盈，跌 3% 止损'),
      Number(initialCapital) || 10000
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Investment AI Chat endpoint (supports user's own OpenAI-compatible API key + live market context)
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { messages, watchlist, llmConfig, mode = 'standard' } = req.body as {
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
      watchlist?: string[];
      mode?: 'standard' | 'janestreet' | 'debate' | 'risk' | 'backtest';
      llmConfig?: {
        enabled?: boolean;
        baseUrl?: string;
        apiKey?: string;
        model?: string;
      };
    };

    const history = Array.isArray(messages) ? messages.slice(-14) : [];
    const lastUserMsg =
      [...history].reverse().find((m) => m.role === 'user')?.content ??
      '分析我的自选投资标的';

    const markets = await getAllMarkets();
    const wlSet = new Set((watchlist ?? []).map((s) => s.toUpperCase()));
    const watchlistAssets =
      wlSet.size > 0
        ? markets.filter(
            (m) => wlSet.has(m.symbol) || wlSet.has(m.displaySymbol)
          )
        : markets.slice(0, 5);

    // Real OHLCV Backtest Mode (Vibe-Trading) directly inside AI Chat!
    if (mode === 'backtest') {
      const upper = lastUserMsg.toUpperCase();
      const target =
        markets.find(
          (m) =>
            upper.includes(m.displaySymbol) ||
            lastUserMsg.includes(m.zhName) ||
            upper.includes(m.symbol)
        ) ?? watchlistAssets[0] ?? markets[0];
      const { candles } = await getAssetKlines(target, '1h');
      const bt = runStrategyBacktest(target, candles, lastUserMsg, 10000);
      const reply = `📊 **Vibe-Trading 真实历史 K 线回测完成 — ${target.zhName} (${target.displaySymbol})**\n\n• **解析策略**：${bt.parsedRuleSummary}\n• **策略总收益**：${bt.metrics.totalReturnPct >= 0 ? '+' : ''}${bt.metrics.totalReturnPct}%（同期买入持有 ${bt.metrics.buyHoldReturnPct >= 0 ? '+' : ''}${bt.metrics.buyHoldReturnPct}%，超额 Alpha ${bt.metrics.alphaPct >= 0 ? '+' : ''}${bt.metrics.alphaPct}%）\n• **胜率 / 成交次数**：${bt.metrics.winRatePct}%（共 ${bt.metrics.tradeCount} 笔）· 盈亏因子 ${bt.metrics.profitFactor}\n• **风控指标（quant-trading-math）**：最大回撤 ${bt.metrics.maxDrawdownPct}% · 夏普比率 ${bt.metrics.sharpeRatio} · 95% 单根 VaR ${bt.metrics.var95Pct}% · 建议 1/4 凯利仓位 ≤ ${bt.metrics.kellyOptimalPct}%\n\n🧠 **AI 策略评判**：${bt.aiVerdict}\n\n💡 *可在任意标的二级窗口 →「量化引擎」→「回测与风控」中查看完整净值曲线与逐笔成交记录。*`;
      res.json({
        reply,
        provider: 'Vibe-Trading 历史回测引擎',
        isCustomLLM: false,
      });
      return;
    }

    if (llmConfig?.enabled && llmConfig.apiKey && llmConfig.baseUrl) {
      const marketSnapshot = watchlistAssets
        .map(
          (a) =>
            `${a.zhName}(${a.displaySymbol}, ${a.category === 'stock' ? '美股' : '加密'}): 现价 $${a.price}, 24h ${a.changePercent24h >= 0 ? '+' : ''}${a.changePercent24h}%, IV ${a.iv30d}%, AI量化信号 ${a.aiSignal.label}(评分${a.aiSignal.score}, 置信${a.aiSignal.confidence}%)`
        )
        .join('\n');

      const modeInstructions: Record<string, string> = {
        standard:
          '请用清晰、结构化、客观务实的中文回答用户的投资咨询；给出具体价位区间或仓位建议时，同时注明风险控制点。',
        janestreet:
          '你现在处于「Jane Street 质疑模式（Devil’s Advocate）」。严禁盲目附和用户！必须像顶级量化交易员一样犀利反问用户的核心假设：你的真实 Edge 在哪里？市场是否已经提前定价？什么具体价位或事件会证伪你的观点？如果波动率翻倍或相关性飙升至 1，你的仓位能否承受最大回撤？用 3–4 个直击痛点的问题持续施压，直到逻辑严密。',
        debate:
          '你现在处于「多 AI 分析师辩论模式（TradingAgents × AI Hedge Fund）」。每次回答必须按以下四段输出：① 🟢 多头趋势官观点 ② 🔴 空头风控官反驳 ③ 🟣 基本面/机构(SEC)/链上研究员校准 ④ 🏛️ 首席交易官最终裁决（含建议仓位与止损）。',
        risk:
          '你现在处于「仓位与风控体检模式」。重点计算并评估凯利仓位上限、波动率风险敞口、美股与加密资产相关性集中度、单笔止损占净值比，并给出可执行减压方案。',
      };

      const systemPrompt = `你是用户的私人机构级量化投资 AI 顾问（Lumina Quant AI）。你擅长美股与加密货币的多因子量化分析、SEC 机构持仓解读、仓位管理与风控。
以下是用户当前自选标的的实时行情快照：
${marketSnapshot}

${modeInstructions[mode] ?? modeInstructions.standard}`;

      const endpoint = `${llmConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
      try {
        const llmRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${llmConfig.apiKey}`,
          },
          body: JSON.stringify({
            model: llmConfig.model || 'gpt-4o-mini',
            messages: [{ role: 'system', content: systemPrompt }, ...history],
            temperature: 0.45,
            max_tokens: 900,
          }),
        });

        if (llmRes.ok) {
          const json = (await llmRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const reply = json?.choices?.[0]?.message?.content?.trim();
          if (reply) {
            res.json({
              reply,
              provider: `${llmConfig.model || 'Custom LLM'}`,
              isCustomLLM: true,
            });
            return;
          }
        } else {
          const errText = await llmRes.text().catch(() => '');
          res.json({
            reply: buildLocalQuantChatReply(lastUserMsg, watchlistAssets, markets, mode),
            provider: 'Lumina 本地量化 AI（外部 API 回退）',
            isCustomLLM: false,
            warning: `外部 AI API 返回 HTTP ${llmRes.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`,
          });
          return;
        }
      } catch (fetchErr) {
        res.json({
          reply: buildLocalQuantChatReply(lastUserMsg, watchlistAssets, markets, mode),
          provider: 'Lumina 本地量化 AI（外部 API 回退）',
          isCustomLLM: false,
          warning: `无法连接自定义 AI API (${String(fetchErr)})`,
        });
        return;
      }
    }

    const modeLabels: Record<string, string> = {
      standard: 'Lumina 量化 AI',
      janestreet: 'Jane Street 质疑模式',
      debate: '多 AI 分析师辩论庭',
      risk: '量化仓位与风控体检',
    };

    res.json({
      reply: buildLocalQuantChatReply(lastUserMsg, watchlistAssets, markets, mode),
      provider: modeLabels[mode] ?? 'Lumina 量化 AI',
      isCustomLLM: false,
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Serve built production frontend directly on 0.0.0.0:3001 for ultra-fast mobile LAN access
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Lumina Quant API + App listening on http://0.0.0.0:${PORT}`);
});
