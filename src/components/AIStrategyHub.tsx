import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  GitBranch,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { AssetSummary } from '../types/market';
import { formatPct, formatPrice, signalStyle } from '../utils/format';
import { IOS_SPRING, LiquidCard } from './LiquidGlass';

interface Props {
  assets: AssetSummary[];
  onSelectAsset: (asset: AssetSummary) => void;
}

const OPEN_SOURCE_STACK = [
  {
    name: 'Binance Spot API',
    repo: 'binance/binance-spot-api-docs',
    role: '历史 K 线与毫秒级 WebSocket 实时行情',
    tag: '数据源',
  },
  {
    name: 'CCXT Unified API',
    repo: 'ccxt/ccxt',
    role: 'Binance / OKX / Bybit / Kraken 跨交易所价差聚合',
    tag: '交易所',
  },
  {
    name: 'OpenBB Financial Data',
    repo: 'OpenBB-finance/OpenBB',
    role: '美股行情、估值因子 (PE/EPS/Beta) 与宏观数据适配',
    tag: '美股数据',
  },
  {
    name: 'Lightweight Charts',
    repo: 'tradingview/lightweight-charts',
    role: '超丝滑交互式 K 线图、EMA 均线与 AI 止盈止损标线',
    tag: 'K 线引擎',
  },
  {
    name: 'KLineChart Pro',
    repo: 'klinecharts/KLineChart',
    role: '专业自定义技术指标工作室 (BOLL / MACD / RSI / KDJ)',
    tag: '指标系统',
  },
  {
    name: 'Apache ECharts',
    repo: 'apache/echarts',
    role: '盘口挂单流动性热力图与巨鲸阻力墙可视化',
    tag: '热力图',
  },
  {
    name: 'D3.js VPVR',
    repo: 'd3/d3',
    role: '筹码成交量分布、POC 控制点与 70% 价值区计算',
    tag: '量价分布',
  },
  {
    name: 'Plotly 3D Surface',
    repo: 'plotly/plotly.py',
    role: 'WebGL 交互式 3D 隐含波动率曲面 (Strike × Expiry × IV)',
    tag: '波动率',
  },
  {
    name: 'uPlot Tick Canvas',
    repo: 'leeoniya/uPlot',
    role: '60fps 高频逐笔微价与买卖点差流式图表',
    tag: '高频逐笔',
  },
  {
    name: '3D Force Graph',
    repo: 'vasturiano/3d-force-graph',
    role: '3D 链上巨鲸钱包与美股机构/ETF 资金流向拓扑网',
    tag: '资金网络',
  },
  {
    name: 'Three.js WebGL',
    repo: 'mrdoob/three.js',
    role: '3D 液态玻璃市场星系视图与多资产动量空间映射',
    tag: '3D 市场',
  },
];

export function AIStrategyHub({ assets, onSelectAsset }: Props) {
  const ranked = [...assets].sort((a, b) => b.aiSignal.score - a.aiSignal.score);
  const topBull = ranked.slice(0, 5);
  const topBear = [...ranked].reverse().slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Top Bullish vs Defensive Signal Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <LiquidCard className="p-5">
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-2xl bg-[#30D158]/20 text-[#30D158]">
                <TrendingUp className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-base font-semibold">AI 强共振多头榜单</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  趋势 + 盘口 + 资金流五因子综合前五
                </p>
              </div>
            </div>
            <Sparkles className="h-4 w-4 text-[#30D158]" />
          </div>

          <div className="space-y-2">
            {topBull.map((item) => {
              const sig = signalStyle(item.aiSignal.rating);
              return (
                <motion.button
                  key={item.symbol}
                  type="button"
                  whileHover={{ x: 3 }}
                  transition={IOS_SPRING}
                  onClick={() => onSelectAsset(item)}
                  className="w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left cursor-pointer transition-colors hover:bg-white/10"
                  style={{ background: 'rgba(255,255,255,0.04)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{item.zhName}</span>
                      <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                        {item.displaySymbol} · {item.category === 'stock' ? '美股' : '加密'}
                      </span>
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      {item.aiSignal.oneLiner}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <div className="text-right">
                      <div className="text-sm font-semibold">{formatPrice(item.price)}</div>
                      <div
                        className="text-[11px] font-medium"
                        style={{
                          color:
                            item.changePercent24h >= 0
                              ? 'var(--signal-bull)'
                              : 'var(--signal-bear)',
                        }}
                      >
                        {formatPct(item.changePercent24h)}
                      </div>
                    </div>
                    <span
                      className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                      style={{
                        background: sig.bg,
                        color: sig.text,
                        border: `1px solid ${sig.border}`,
                      }}
                    >
                      +{item.aiSignal.score}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </LiquidCard>

        <LiquidCard className="p-5">
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-2xl bg-[#FF453A]/20 text-[#FF453A]">
                <TrendingDown className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-base font-semibold">AI 动能预警 / 观察名单</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  短线承压、超买回落或等待右侧突破标的
                </p>
              </div>
            </div>
            <Cpu className="h-4 w-4 text-[#BF5AF2]" />
          </div>

          <div className="space-y-2">
            {topBear.map((item) => {
              const sig = signalStyle(item.aiSignal.rating);
              return (
                <motion.button
                  key={item.symbol}
                  type="button"
                  whileHover={{ x: 3 }}
                  transition={IOS_SPRING}
                  onClick={() => onSelectAsset(item)}
                  className="w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left cursor-pointer transition-colors hover:bg-white/10"
                  style={{ background: 'rgba(255,255,255,0.04)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{item.zhName}</span>
                      <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                        {item.displaySymbol} · {item.category === 'stock' ? '美股' : '加密'}
                      </span>
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      {item.aiSignal.oneLiner}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <div className="text-right">
                      <div className="text-sm font-semibold">{formatPrice(item.price)}</div>
                      <div
                        className="text-[11px] font-medium"
                        style={{
                          color:
                            item.changePercent24h >= 0
                              ? 'var(--signal-bull)'
                              : 'var(--signal-bear)',
                        }}
                      >
                        {formatPct(item.changePercent24h)}
                      </div>
                    </div>
                    <span
                      className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                      style={{
                        background: sig.bg,
                        color: sig.text,
                        border: `1px solid ${sig.border}`,
                      }}
                    >
                      {item.aiSignal.score > 0 ? '+' : ''}
                      {item.aiSignal.score}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </LiquidCard>
      </div>

      {/* All 11 Integrated GitHub Open-Source Quant Projects Matrix */}
      <LiquidCard className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-[#FC7E0F]" />
            <div>
              <h3 className="text-base font-semibold">
                已集成的 11 个 GitHub 开源量化项目架构
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                点击任意资产即可在详情页内完整体验 K 线、自定义指标、热力图、成交量分布、3D 波动率曲面、高频逐笔与资金网络
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium bg-[#30D158]/16 text-[#30D158]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            11 / 11 模块就绪
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {OPEN_SOURCE_STACK.map((mod) => (
            <a
              key={mod.repo}
              href={`https://github.com/${mod.repo}`}
              target="_blank"
              rel="noreferrer"
              className="group rounded-2xl p-3.5 transition-all hover:bg-white/10 block"
              style={{
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid var(--glass-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm">{mod.name}</span>
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background: 'var(--accent-orange-soft)',
                    color: 'var(--accent-orange)',
                  }}
                >
                  {mod.tag}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {mod.role}
              </p>
              <div
                className="mt-2 inline-flex items-center gap-1 text-[11px] group-hover:text-[#5AC8FA] transition-colors"
                style={{ color: 'var(--text-tertiary)' }}
              >
                <span>github.com/{mod.repo}</span>
                <ArrowUpRight className="h-3 w-3" />
              </div>
            </a>
          ))}
        </div>
      </LiquidCard>
    </div>
  );
}
