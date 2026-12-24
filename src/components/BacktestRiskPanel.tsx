import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Calculator, FlaskConical, Play, ShieldCheck, Sparkles } from 'lucide-react';
import type { AIQuantAdvice, AssetSummary } from '../types/market';
import { runBacktest, type BacktestResult } from '../services/api';
import {
  DEFAULT_FX_RATES,
  formatMoney,
  getCurrencyMeta,
  type CurrencyCode,
} from '../utils/currency';
import { IOS_SPRING } from './LiquidGlass';

interface Props {
  asset: AssetSummary;
  aiAdvice: AIQuantAdvice;
  currency: CurrencyCode;
  fxRates: Record<CurrencyCode, number>;
}

const PRESET_STRATEGIES = [
  { label: 'RSI 超卖低吸', prompt: 'RSI 低于 38 买入，RSI 高于 68 或涨 6% 止盈，跌 3% 止损' },
  { label: 'EMA 均线金叉', prompt: 'EMA20 上穿 EMA50 金叉买入，死叉或涨 8% 止盈，跌 3.5% 止损' },
  { label: '布林带下轨抄底', prompt: '跌破布林带下轨买入，回到上轨或涨 5.5% 止盈，跌 2.8% 止损' },
  { label: '动量新高突破', prompt: '突破近期新高追多，涨 9% 止盈，跌 4% 止损' },
];

export function BacktestRiskPanel({
  asset,
  aiAdvice,
  currency,
  fxRates = DEFAULT_FX_RATES,
}: Props) {
  const [prompt, setPrompt] = useState(PRESET_STRATEGIES[0].prompt);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [running, setRunning] = useState(false);

  // quant-trading-math Interactive Position & Risk Calculator State
  const [capitalUsd, setCapitalUsd] = useState(10000);
  const [riskPerTradePct, setRiskPerTradePct] = useState(1.5);

  const curMeta = getCurrencyMeta(currency);
  const rate = fxRates[currency] ?? curMeta.defaultRate;
  const fp = (usd: number) => formatMoney(usd, currency, fxRates);

  const executeBacktest = async (textOverride?: string) => {
    const q = (textOverride ?? prompt).trim();
    if (!q) return;
    setRunning(true);
    try {
      const res = await runBacktest(asset.symbol, q, '1h', capitalUsd);
      setResult(res);
    } catch (err) {
      console.error('Backtest error:', err);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    void executeBacktest(PRESET_STRATEGIES[0].prompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.symbol]);

  // Real-time Position Sizing Math (quant-trading-math)
  const sizing = useMemo(() => {
    const entry = asset.price;
    const sl = aiAdvice.tradePlan.stopLoss;
    const tp1 = aiAdvice.tradePlan.takeProfit1;
    const tp2 = aiAdvice.tradePlan.takeProfit2;
    const riskPerUnit = Math.max(entry * 0.004, Math.abs(entry - sl));
    const maxLossUsd = capitalUsd * (riskPerTradePct / 100);
    const rawUnits = maxLossUsd / riskPerUnit;
    const maxNotionalUsd = capitalUsd * 0.45; // hard safety cap at 45% equity
    const units = Math.min(rawUnits, maxNotionalUsd / Math.max(0.0001, entry));
    const positionUsd = units * entry;
    const positionPct = (positionUsd / Math.max(1, capitalUsd)) * 100;
    const profitTp1Usd = units * Math.abs(tp1 - entry);
    const profitTp2Usd = units * Math.abs(tp2 - entry);
    const rr = Math.abs(tp1 - entry) / riskPerUnit;
    const breakevenWinRate = (1 / (1 + Math.max(0.1, rr))) * 100;
    const dailyVar95Usd = positionUsd * ((asset.iv30d / 100) / Math.sqrt(252)) * 1.645;

    return {
      units,
      positionUsd,
      positionPct,
      maxLossUsd,
      profitTp1Usd,
      profitTp2Usd,
      breakevenWinRate,
      dailyVar95Usd,
      rr,
    };
  }, [asset, aiAdvice, capitalUsd, riskPerTradePct]);

  // Build SVG paths for Equity Curve vs Buy & Hold Benchmark
  const curveSvg = useMemo(() => {
    if (!result || result.equityCurve.length < 2) return null;
    const pts = result.equityCurve;
    const w = 360;
    const h = 128;
    const pad = 10;
    const allVals = pts.flatMap((p) => [p.equity, p.benchmark]);
    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const span = max - min || 1;
    const toXY = (val: number, idx: number) => [
      pad + (idx / (pts.length - 1)) * (w - pad * 2),
      pad + (1 - (val - min) / span) * (h - pad * 2),
    ];

    const eqD = pts
      .map((p, i) => {
        const [x, y] = toXY(p.equity, i);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    const bmD = pts
      .map((p, i) => {
        const [x, y] = toXY(p.benchmark, i);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    const areaD = `${eqD} L ${(w - pad).toFixed(1)} ${h} L ${pad} ${h} Z`;
    return { eqD, bmD, areaD };
  }, [result]);

  return (
    <div className="space-y-4">
      {/* ================= 1. VIBE-TRADING NATURAL-LANGUAGE BACKTESTER ================= */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold flex items-center gap-1.5">
            <FlaskConical className="h-3.5 w-3.5 text-[#F2D492]" />
            Vibe-Trading 一句话历史 K 线回测
          </span>
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
            真实 160 根 K 线 · 含 5bps 手续费
          </span>
        </div>

        {/* Preset Strategy Chips */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          {PRESET_STRATEGIES.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setPrompt(p.prompt);
                void executeBacktest(p.prompt);
              }}
              className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors hover:bg-white/15"
              style={{
                background:
                  prompt === p.prompt
                    ? 'rgba(242, 212, 146, 0.2)'
                    : 'rgba(255,255,255,0.06)',
                color: prompt === p.prompt ? '#F2D492' : 'var(--text-secondary)',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Natural-language Input + Run Button */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeBacktest();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="描述策略，如：RSI 低于 35 买入，涨 6% 止盈，跌 3% 止损"
            className="flex-1 rounded-2xl px-3.5 py-2 text-xs bg-white/[0.06] border border-white/15 outline-none"
          />
          <motion.button
            type="submit"
            disabled={running}
            whileTap={{ scale: 0.92 }}
            transition={IOS_SPRING}
            className="shrink-0 inline-flex items-center gap-1 rounded-2xl px-3.5 py-2 text-xs font-semibold text-[#11151E] cursor-pointer disabled:opacity-50"
            style={{
              background: 'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
            }}
          >
            <Play className="h-3 w-3 fill-current" />
            <span>{running ? '回测中' : '回测'}</span>
          </motion.button>
        </form>

        {/* Backtest Result Card */}
        {result && (
          <div className="space-y-3">
            <div className="text-[11px] px-1" style={{ color: 'var(--text-tertiary)' }}>
              解析规则：{result.parsedRuleSummary}
            </div>

            {/* Equity Curve SVG (Strategy vs Buy & Hold) */}
            {curveSvg && (
              <div
                className="rounded-2xl p-3"
                style={{
                  background: 'rgba(255,255,255,0.035)',
                  border: '1px solid var(--hairline)',
                }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[10px]">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#6EE7A8]" />
                      策略净值
                    </span>
                    <span className="inline-flex items-center gap-1 opacity-65">
                      <span className="h-2 w-2 rounded-full bg-[#A9C6F0]" />
                      买入持有基准
                    </span>
                  </div>
                  <span className="tabular-nums font-semibold">
                    期末净值 {fp(result.metrics.finalEquity)}
                  </span>
                </div>
                <svg
                  viewBox="0 0 360 128"
                  preserveAspectRatio="none"
                  className="w-full h-[128px] overflow-visible"
                >
                  <defs>
                    <linearGradient id="btEqFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6EE7A8" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#6EE7A8" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={curveSvg.areaD} fill="url(#btEqFill)" />
                  <path
                    d={curveSvg.bmD}
                    fill="none"
                    stroke="#A9C6F0"
                    strokeWidth="1.3"
                    strokeDasharray="4 3"
                    opacity="0.6"
                  />
                  <path
                    d={curveSvg.eqD}
                    fill="none"
                    stroke={result.metrics.totalReturnPct >= 0 ? '#6EE7A8' : '#FF7B72'}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            )}

            {/* 6 Key Backtest Metrics */}
            <div className="grid grid-cols-3 gap-2 tabular-nums text-xs">
              {[
                {
                  label: '策略收益',
                  val: `${result.metrics.totalReturnPct >= 0 ? '+' : ''}${result.metrics.totalReturnPct}%`,
                  color:
                    result.metrics.totalReturnPct >= 0
                      ? 'var(--signal-bull)'
                      : 'var(--signal-bear)',
                },
                {
                  label: '超额 Alpha',
                  val: `${result.metrics.alphaPct >= 0 ? '+' : ''}${result.metrics.alphaPct}%`,
                  color:
                    result.metrics.alphaPct >= 0
                      ? 'var(--signal-bull)'
                      : 'var(--signal-bear)',
                },
                {
                  label: `胜率 (${result.metrics.tradeCount}笔)`,
                  val: `${result.metrics.winRatePct}%`,
                  color: 'var(--accent-warm)',
                },
                {
                  label: '最大回撤',
                  val: `-${result.metrics.maxDrawdownPct}%`,
                  color: 'var(--signal-bear)',
                },
                {
                  label: '夏普比率',
                  val: `${result.metrics.sharpeRatio}`,
                  color: 'var(--text-primary)',
                },
                {
                  label: '盈亏因子',
                  val: `${result.metrics.profitFactor}`,
                  color: 'var(--text-primary)',
                },
              ].map((k) => (
                <div
                  key={k.label}
                  className="rounded-xl px-2.5 py-2"
                  style={{ background: 'rgba(255,255,255,0.045)' }}
                >
                  <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                    {k.label}
                  </div>
                  <div className="mt-0.5 font-bold" style={{ color: k.color }}>
                    {k.val}
                  </div>
                </div>
              ))}
            </div>

            <div
              className="rounded-xl p-2.5 text-[11px] leading-relaxed flex items-start gap-2"
              style={{
                background: 'rgba(242, 212, 146, 0.08)',
                border: '1px solid rgba(242, 212, 146, 0.2)',
                color: 'var(--text-secondary)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#F2D492] mt-0.5" />
              <span>{result.aiVerdict}</span>
            </div>
          </div>
        )}
      </div>

      {/* ================= 2. QUANT-TRADING-MATH POSITION & VAR RISK CALCULATOR ================= */}
      <div
        className="pt-4 border-t space-y-3"
        style={{ borderColor: 'var(--hairline)' }}
      >
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold flex items-center gap-1.5">
            <Calculator className="h-3.5 w-3.5 text-[#F2D492]" />
            quant-trading-math 凯利仓位与 VaR 风控计算器
          </span>
          <span className="text-[10px] text-[#6EE7A8]">
            当前计价：{curMeta.zhName} ({curMeta.code})
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="rounded-2xl p-3 bg-white/[0.04] space-y-1.5 block">
            <div className="flex justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span>账户总本金 ({curMeta.code})</span>
              <span className="font-semibold tabular-nums">
                {curMeta.symbol}
                {Math.round(capitalUsd * rate).toLocaleString('en-US')}
              </span>
            </div>
            <input
              type="range"
              min={1000}
              max={200000}
              step={1000}
              value={capitalUsd}
              onChange={(e) => setCapitalUsd(Number(e.target.value))}
              className="w-full accent-[#F2D492]"
            />
          </label>

          <label className="rounded-2xl p-3 bg-white/[0.04] space-y-1.5 block">
            <div className="flex justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span>单笔最大止损风险</span>
              <span className="font-semibold tabular-nums text-[#F2D492]">
                {riskPerTradePct.toFixed(1)}%（{fp(sizing.maxLossUsd)}）
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={5}
              step={0.5}
              value={riskPerTradePct}
              onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
              className="w-full accent-[#F2D492]"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums text-xs">
          <div className="rounded-xl p-2.5 bg-white/[0.045]">
            <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
              建议买入数量
            </div>
            <div className="mt-0.5 font-bold text-[#F2D492]">
              {sizing.units >= 10
                ? sizing.units.toFixed(2)
                : sizing.units.toFixed(4)}{' '}
              {asset.displaySymbol}
            </div>
          </div>

          <div className="rounded-xl p-2.5 bg-white/[0.045]">
            <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
              投入仓位 ({sizing.positionPct.toFixed(1)}%)
            </div>
            <div className="mt-0.5 font-bold">{fp(sizing.positionUsd)}</div>
          </div>

          <div className="rounded-xl p-2.5 bg-white/[0.045]">
            <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
              止盈 TP1 预计获利
            </div>
            <div className="mt-0.5 font-bold text-[#6EE7A8]">
              +{fp(sizing.profitTp1Usd)}
            </div>
          </div>

          <div className="rounded-xl p-2.5 bg-white/[0.045]">
            <div className="text-[10px] flex items-center gap-1" style={{ color: 'var(--text-tertiary)' }}>
              <ShieldCheck className="h-3 w-3 text-[#FF7B72]" />
              95% 单日 VaR
            </div>
            <div className="mt-0.5 font-bold text-[#FF7B72]">
              ±{fp(sizing.dailyVar95Usd)}
            </div>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums px-1"
          style={{ color: 'var(--text-tertiary)' }}
        >
          <span>盈亏平衡所需胜率：{sizing.breakevenWinRate.toFixed(1)}%</span>
          <span>
            1/4 凯利建议仓位上限：{result ? result.metrics.kellyOptimalPct : aiAdvice.tradePlan.positionSizePct}%
          </span>
        </div>
      </div>
    </div>
  );
}
