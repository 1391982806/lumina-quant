import { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import NumberFlow from '@number-flow/react';
import { toast } from 'sonner';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flame,
  FlaskConical,
  Layers,
  Network,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AIQuantAdvice,
  AssetSummary,
  KlineInterval,
  KlineSourceConfig,
  LLMConfig,
} from '../types/market';
import {
  CRYPTO_KLINE_PROVIDERS,
  STOCK_KLINE_PROVIDERS,
  createAlertApi,
  deleteAlertApi,
  fetchAlertsState,
  fetchAssetDetail,
  fetchAssetKlines,
  resetAlertApi,
  synthesizeAIAdvice,
  type AssetDetailPayload,
  type PriceAlert,
} from '../services/api';
import {
  assetArtworkGradient,
  formatPct,
  signalStyle,
} from '../utils/format';
import {
  DEFAULT_FX_RATES,
  formatCompactMoney,
  formatMoney,
  getCurrencyMeta,
  type CurrencyCode,
} from '../utils/currency';
import {
  IOS_SOFT_SPRING,
  IOS_SPRING,
  LiquidSegment,
} from './LiquidGlass';
import type { OriginRect } from './OvercastHome';
import { LiquidPopover, QuantTermTooltip } from './LiquidFloating';
import { ChartErrorBoundary } from './ChartErrorBoundary';
import { BacktestRiskPanel } from './BacktestRiskPanel';
import { LightweightCandleChart } from './charts/LightweightCandleChart';

const KLineIndicatorChart = lazy(() =>
  import('./charts/KLineIndicatorChart').then((m) => ({
    default: m.KLineIndicatorChart,
  }))
);
const LiquidityHeatmapChart = lazy(() =>
  import('./charts/LiquidityHeatmapChart').then((m) => ({
    default: m.LiquidityHeatmapChart,
  }))
);
const VolumeProfileChart = lazy(() =>
  import('./charts/VolumeProfileChart').then((m) => ({
    default: m.VolumeProfileChart,
  }))
);
const VolatilitySurfaceChart = lazy(() =>
  import('./charts/VolatilitySurfaceChart').then((m) => ({
    default: m.VolatilitySurfaceChart,
  }))
);
const FastTickChart = lazy(() =>
  import('./charts/FastTickChart').then((m) => ({
    default: m.FastTickChart,
  }))
);
const WalletNetworkGraph = lazy(() =>
  import('./charts/WalletNetworkGraph').then((m) => ({
    default: m.WalletNetworkGraph,
  }))
);

function ChartFallback() {
  return (
    <div className="flex h-[320px] flex-col items-center justify-center gap-2.5 text-xs">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#FC7E0F] border-t-transparent" />
      <span style={{ color: 'var(--text-secondary)' }}>正在加载量化引擎...</span>
    </div>
  );
}

interface Props {
  asset: AssetSummary | null;
  open: boolean;
  originRect?: OriginRect | null;
  theme: 'dark' | 'light';
  currency?: CurrencyCode;
  fxRates?: Record<CurrencyCode, number>;
  klineSources?: KlineSourceConfig;
  llmConfig: LLMConfig;
  onOpenSettings?: () => void;
  onUpdateKlineSources?: (next: KlineSourceConfig) => void;
  onClose: () => void;
  onPrevAsset: () => void;
  onNextAsset: () => void;
}

type OvercastPage = 'main' | 'quant' | 'ai';
type QuantLabEngine =
  | 'backtest'
  | 'indicators'
  | 'heatmap'
  | 'volume'
  | 'volsurface'
  | 'ticks'
  | 'network';

const PAGES: OvercastPage[] = ['main', 'quant', 'ai'];
const INTERVAL_OPTIONS: Array<{ id: KlineInterval; label: string }> = [
  { id: '1m', label: '1分' },
  { id: '5m', label: '5分' },
  { id: '15m', label: '15分' },
  { id: '1h', label: '1小时' },
  { id: '4h', label: '4小时' },
  { id: '1d', label: '日K' },
  { id: '1w', label: '周K' },
];

export function AssetDetailSheet({
  asset,
  open,
  originRect,
  theme,
  currency = 'USD',
  fxRates = DEFAULT_FX_RATES,
  klineSources = { cryptoSource: 'binance', stockSource: 'yahoo' },
  llmConfig,
  onOpenSettings,
  onUpdateKlineSources,
  onClose,
  onPrevAsset,
  onNextAsset,
}: Props) {
  const fp = (v: number) => formatMoney(v, currency, fxRates);
  const fc = (v: number) => formatCompactMoney(v, currency, fxRates);
  const curMeta = getCurrencyMeta(currency);
  const curRate = fxRates[currency] ?? curMeta.defaultRate;

  const [detail, setDetail] = useState<AssetDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [klineSwitching, setKlineSwitching] = useState(false);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<OvercastPage>('main');
  const [quantEngine, setQuantEngine] = useState<QuantLabEngine>('backtest');
  const [interval, setIntervalVal] = useState<KlineInterval>('1h');
  const [aiAdvice, setAiAdvice] = useState<AIQuantAdvice | null>(null);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [llmNotice, setLlmNotice] = useState<string | null>(null);
  const [showAILevels, setShowAILevels] = useState(true);

  // 24/7 GreenCloud ntfy price alert drawer state
  const [alertDrawerOpen, setAlertDrawerOpen] = useState(false);
  const [assetAlerts, setAssetAlerts] = useState<PriceAlert[]>([]);
  const [ntfyTopic, setNtfyTopic] = useState('');
  const [alertCondition, setAlertCondition] = useState<'above' | 'below'>('above');
  const [alertTargetUsd, setAlertTargetUsd] = useState('');
  const [alertNote, setAlertNote] = useState('');
  const [savingAlert, setSavingAlert] = useState(false);

  useEffect(() => {
    if (!asset || !open) {
      setAlertDrawerOpen(false);
      return;
    }
    setAlertTargetUsd((asset.price * 1.03).toPrecision(5));
    fetchAlertsState()
      .then((res) => {
        setNtfyTopic(res.config.topic);
        setAssetAlerts(res.alerts.filter((a) => a.symbol === asset.symbol));
      })
      .catch(() => {});
  }, [asset?.symbol, open]);

  const handleCreateAlert = async () => {
    if (!asset) return;
    const priceNum = Number(alertTargetUsd);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      toast.error('请输入有效的美元目标价格');
      return;
    }
    setSavingAlert(true);
    try {
      const res = await createAlertApi({
        symbol: asset.symbol,
        displaySymbol: asset.displaySymbol,
        zhName: asset.zhName,
        condition: alertCondition,
        targetPrice: priceNum,
        note: alertNote,
      });
      setAssetAlerts(res.alerts.filter((a) => a.symbol === asset.symbol));
      setAlertNote('');
      toast.success(
        `已开启 24h 绿云盯盘：${asset.displaySymbol} ${alertCondition === 'above' ? '≥' : '≤'} $${priceNum}`
      );
    } catch {
      toast.error('创建预警失败，请检查绿云服务连接');
    } finally {
      setSavingAlert(false);
    }
  };

  const handleDeleteAlert = async (id: string) => {
    if (!asset) return;
    try {
      const res = await deleteAlertApi(id);
      setAssetAlerts(res.alerts.filter((a) => a.symbol === asset.symbol));
      toast.success('已删除该价格预警');
    } catch {
      toast.error('删除预警失败');
    }
  };

  const handleResetAlert = async (id: string) => {
    if (!asset) return;
    try {
      const res = await resetAlertApi(id);
      setAssetAlerts(res.alerts.filter((a) => a.symbol === asset.symbol));
      toast.success('已重新激活该价格预警');
    } catch {
      toast.error('重置预警失败');
    }
  };

  useEffect(() => {
    if (!asset || !open) {
      setSourceMenuOpen(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLlmNotice(null);
    setSourceMenuOpen(false);

    fetchAssetDetail(asset.symbol, interval, klineSources)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setAiAdvice(res.aiAdvice);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset?.symbol, open]);

  useEffect(() => {
    if (!asset || !open || !detail || detail.asset.symbol !== asset.symbol) return;
    let cancelled = false;
    setKlineSwitching(true);
    fetchAssetKlines(asset.symbol, interval, klineSources)
      .then((res) => {
        if (cancelled) return;
        setDetail((prev) =>
          prev && prev.asset.symbol === asset.symbol
            ? {
                ...prev,
                candles: res.candles,
                interval,
                klinesLive: res.live,
                klineSourceUsed: res.sourceUsed,
                klineSourceLabel: res.sourceLabel,
                klineFallbackFrom: res.fallbackFrom,
              }
            : prev
        );
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setKlineSwitching(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interval, klineSources.cryptoSource, klineSources.stockSource]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleReanalyze = async () => {
    if (!asset || reanalyzing) return;
    setReanalyzing(true);
    setLlmNotice(null);
    try {
      const res = await synthesizeAIAdvice(asset.symbol, llmConfig);
      setAiAdvice(res.advice);
      if (res.llmWarning) setLlmNotice(res.llmWarning);
    } catch {
      setLlmNotice('重新推演请求失败，请检查后端服务状态。');
    } finally {
      setReanalyzing(false);
    }
  };

  // Overcast-style horizontal swipe between the 3 pages on the top/header card zone
  const handleSwipeEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const idx = PAGES.indexOf(page);
    if (info.offset.x < -55 && idx < PAGES.length - 1) {
      setPage(PAGES[idx + 1]);
    } else if (info.offset.x > 55 && idx > 0) {
      setPage(PAGES[idx - 1]);
    }
  };

  // Compute scrubber position for Overcast-style Trade Ladder timeline
  const scrubberPct = (() => {
    if (!asset || !aiAdvice) return 50;
    const low = Math.min(aiAdvice.tradePlan.stopLoss, aiAdvice.tradePlan.takeProfit2);
    const high = Math.max(aiAdvice.tradePlan.stopLoss, aiAdvice.tradePlan.takeProfit2);
    if (high <= low) return 50;
    return Math.min(96, Math.max(4, ((asset.price - low) / (high - low)) * 100));
  })();

  // Compute silky card-to-fullscreen zoom morph coordinates from the tapped card box
  const zoomOrigin = (() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    if (!originRect) {
      return { dx: 0, dy: Math.round(vh * 0.14), scale: 0.78 };
    }
    const targetW = Math.min(vw, 820);
    const targetH = vh * 0.92;
    const targetCx = vw / 2;
    const targetCy = vh - targetH / 2;
    const srcCx = originRect.left + originRect.width / 2;
    const srcCy = originRect.top + originRect.height / 2;
    const scaleX = originRect.width / Math.max(1, targetW);
    const scaleY = originRect.height / Math.max(1, targetH);
    const scale = Math.max(0.18, Math.min(0.72, (scaleX + scaleY) * 0.55));
    return {
      dx: Math.round(srcCx - targetCx),
      dy: Math.round(srcCy - targetCy),
      scale: Number(scale.toFixed(3)),
    };
  })();

  return (
    <AnimatePresence>
      {open && asset && (
        <motion.div
          key="overcast-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-5"
          style={{
            background: theme === 'dark' ? 'rgba(3,6,12,0.72)' : 'rgba(18,22,34,0.42)',
            willChange: 'opacity',
          }}
        >
          <motion.div
            key="overcast-card-sheet"
            initial={{
              x: zoomOrigin.dx,
              y: zoomOrigin.dy,
              scale: zoomOrigin.scale,
              opacity: 0.25,
            }}
            animate={{
              x: 0,
              y: 0,
              scale: 1,
              opacity: 1,
              transition: {
                duration: 0.34,
                ease: [0.22, 1, 0.36, 1],
              },
            }}
            exit={{
              x: zoomOrigin.dx,
              y: zoomOrigin.dy,
              scale: Math.max(0.16, zoomOrigin.scale * 0.92),
              opacity: 0,
              transition: {
                duration: 0.26,
                ease: [0.32, 0.72, 0, 1],
              },
            }}
            onClick={(e) => e.stopPropagation()}
            style={{ willChange: 'transform, opacity' }}
            className="liquid-glass-sheet liquid-rim-glint relative flex w-full max-w-[820px] max-h-[92dvh] flex-col overflow-hidden rounded-t-[30px] sm:rounded-[34px]"
          >
            {/* iOS Overcast Top Grabber Bar (drag down to dismiss) */}
            <motion.div
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.55 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 75 || info.velocity.y > 420) onClose();
              }}
              className="flex flex-col items-center pt-3 pb-2 px-5 cursor-grab active:cursor-grabbing select-none"
            >
              <div className="h-1.5 w-11 rounded-full bg-white/25" />

              {/* Top Bar: Collapse Chevron + Overcast 3-Page Pill Switcher + Live Badge */}
              <div className="mt-3 flex w-full items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="收起详情卡片"
                  className="liquid-glass flex h-9 w-9 items-center justify-center rounded-full cursor-pointer text-[#F2D492]"
                >
                  <ChevronDown className="h-5 w-5" />
                </button>

                <LiquidSegment<OvercastPage>
                  layoutGroupId="overcast-sheet-page"
                  size="sm"
                  value={page}
                  onChange={setPage}
                  options={[
                    { id: 'main', label: '行情主图' },
                    { id: 'quant', label: '量化引擎' },
                    { id: 'ai', label: 'AI 建议' },
                  ]}
                />

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAlertDrawerOpen((v) => !v)}
                    aria-label="设置 24h 价格预警推送"
                    className="liquid-glass relative flex h-9 w-9 items-center justify-center rounded-full cursor-pointer text-[#F2D492]"
                    style={{
                      borderColor: alertDrawerOpen ? '#F2D492' : undefined,
                    }}
                  >
                    <Bell className="h-4 w-4" />
                    {assetAlerts.some((a) => !a.triggeredAt) && (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#6EE7A8]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleReanalyze}
                    disabled={reanalyzing}
                    aria-label="重新 AI 推演"
                    className="liquid-glass flex h-9 w-9 items-center justify-center rounded-full cursor-pointer text-[#F2D492] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${reanalyzing ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            </motion.div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 pb-6">
              {/* Overcast Now-Playing Asset Header (Swipeable Left/Right) */}
              <motion.div
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.18}
                onDragEnd={handleSwipeEnd}
                className="mt-2 flex items-center gap-3.5 pb-4 border-b"
                style={{ borderColor: 'var(--hairline)' }}
              >
                <div
                  className="flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-[16px] text-white font-extrabold text-[15px] tracking-tight shadow-lg"
                  style={{
                    background: assetArtworkGradient(asset.displaySymbol, asset.category),
                  }}
                >
                  {asset.displaySymbol}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-bold tracking-tight truncate">
                      {asset.zhName}
                    </h2>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      style={{
                        background: 'var(--accent-orange-soft)',
                        color: 'var(--accent-orange)',
                      }}
                    >
                      {asset.source}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5 tabular-nums">
                    <span className="text-2xl font-bold tracking-tight inline-flex items-baseline">
                      <span>{curMeta.symbol}</span>
                      <NumberFlow
                        value={asset.price * curRate}
                        format={{
                          maximumFractionDigits:
                            asset.price * curRate >= 1000
                              ? curMeta.code === 'JPY'
                                ? 0
                                : 2
                              : asset.price * curRate >= 1
                                ? curMeta.code === 'JPY'
                                  ? 0
                                  : 2
                                : 4,
                          minimumFractionDigits:
                            curMeta.code === 'JPY'
                              ? 0
                              : asset.price * curRate >= 1
                                ? 2
                                : 4,
                        }}
                      />
                    </span>
                    <span
                      className="text-sm font-semibold"
                      style={{
                        color:
                          asset.changePercent24h >= 0
                            ? 'var(--signal-bull)'
                            : 'var(--signal-bear)',
                      }}
                    >
                      {formatPct(asset.changePercent24h)}
                    </span>
                  </div>
                </div>

                {aiAdvice && (
                  <button
                    type="button"
                    onClick={() => setPage('ai')}
                    className="shrink-0 rounded-full px-3 py-1.5 text-xs font-bold cursor-pointer transition-transform active:scale-95"
                    style={{
                      background: signalStyle(aiAdvice.rating).bg,
                      color: signalStyle(aiAdvice.rating).text,
                      border: `1px solid ${signalStyle(aiAdvice.rating).border}`,
                    }}
                  >
                    {aiAdvice.label} · {aiAdvice.confidence}%
                  </button>
                )}
              </motion.div>

              {/* Inline 24/7 GreenCloud ntfy Price Alert Drawer */}
              <AnimatePresence>
                {alertDrawerOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={IOS_SOFT_SPRING}
                    className="overflow-hidden"
                  >
                    <div className="overcast-group mt-3 p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold flex items-center gap-1.5">
                          <Bell className="h-3.5 w-3.5 text-[#F2D492]" />
                          24h 绿云盯盘推送 ({asset.displaySymbol})
                        </span>
                        {onOpenSettings && (
                          <button
                            type="button"
                            onClick={onOpenSettings}
                            className="text-[11px] text-[#6EE7A8] underline cursor-pointer"
                          >
                            频道：{ntfyTopic || '去设置'}
                          </button>
                        )}
                      </div>

                      {/* Quick 1-Tap AI TP1 / SL / ±3% Presets */}
                      <div className="flex flex-wrap gap-1.5">
                        {aiAdvice && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setAlertCondition('above');
                                setAlertTargetUsd(String(aiAdvice.tradePlan.takeProfit1));
                                setAlertNote('触及 AI 止盈位 TP1');
                              }}
                              className="rounded-full px-2.5 py-1 text-[10px] font-semibold bg-[#6EE7A8]/15 text-[#6EE7A8] cursor-pointer"
                            >
                              AI 止盈 ${aiAdvice.tradePlan.takeProfit1}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAlertCondition('below');
                                setAlertTargetUsd(String(aiAdvice.tradePlan.stopLoss));
                                setAlertNote('跌破 AI 止损位 SL');
                              }}
                              className="rounded-full px-2.5 py-1 text-[10px] font-semibold bg-[#FF7B72]/15 text-[#FF7B72] cursor-pointer"
                            >
                              AI 止损 ${aiAdvice.tradePlan.stopLoss}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAlertCondition('above');
                            setAlertTargetUsd((asset.price * 1.03).toPrecision(5));
                          }}
                          className="rounded-full px-2.5 py-1 text-[10px] bg-white/8 cursor-pointer"
                        >
                          +3%
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAlertCondition('below');
                            setAlertTargetUsd((asset.price * 0.97).toPrecision(5));
                          }}
                          className="rounded-full px-2.5 py-1 text-[10px] bg-white/8 cursor-pointer"
                        >
                          -3%
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex rounded-xl p-0.5 bg-white/8 shrink-0">
                          <button
                            type="button"
                            onClick={() => setAlertCondition('above')}
                            className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer"
                            style={{
                              background:
                                alertCondition === 'above'
                                  ? 'rgba(110,231,168,0.22)'
                                  : 'transparent',
                              color:
                                alertCondition === 'above'
                                  ? '#6EE7A8'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            涨破 ≥
                          </button>
                          <button
                            type="button"
                            onClick={() => setAlertCondition('below')}
                            className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer"
                            style={{
                              background:
                                alertCondition === 'below'
                                  ? 'rgba(255,123,114,0.22)'
                                  : 'transparent',
                              color:
                                alertCondition === 'below'
                                  ? '#FF7B72'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            跌破 ≤
                          </button>
                        </div>
                        <input
                          type="number"
                          step="any"
                          value={alertTargetUsd}
                          onChange={(e) => setAlertTargetUsd(e.target.value)}
                          placeholder="美元目标价"
                          className="flex-1 min-w-0 rounded-xl px-3 py-1.5 bg-white/8 border border-white/15 outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={savingAlert}
                          onClick={() => void handleCreateAlert()}
                          className="shrink-0 rounded-xl px-3 py-1.5 font-semibold text-[#11151E] cursor-pointer disabled:opacity-50"
                          style={{
                            background: 'linear-gradient(135deg, #F5DC9F, #EAB875)',
                          }}
                        >
                          {savingAlert ? '...' : '开启盯盘'}
                        </button>
                      </div>

                      <input
                        type="text"
                        value={alertNote}
                        onChange={(e) => setAlertNote(e.target.value)}
                        placeholder="备注（可选，推送时会一并显示，如：突破加仓）"
                        className="w-full rounded-xl px-3 py-1.5 bg-white/6 border border-white/10 outline-none text-[11px]"
                      />

                      {assetAlerts.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-white/10">
                          {assetAlerts.map((al) => (
                            <div
                              key={al.id}
                              className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 bg-white/[0.045] text-[11px] tabular-nums"
                            >
                              <div className="min-w-0">
                                <span
                                  className="font-bold mr-1.5"
                                  style={{
                                    color: al.condition === 'above' ? '#6EE7A8' : '#FF7B72',
                                  }}
                                >
                                  {al.condition === 'above' ? '涨破 ≥' : '跌破 ≤'} ${al.targetPrice}
                                </span>
                                {al.triggeredAt ? (
                                  <span className="text-[10px] text-[#F2D492]">已触发</span>
                                ) : (
                                  <span className="text-[10px] text-[#6EE7A8]">24h 监控中</span>
                                )}
                                {al.note && (
                                  <div
                                    className="text-[10px] truncate"
                                    style={{ color: 'var(--text-tertiary)' }}
                                  >
                                    {al.note}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {al.triggeredAt && (
                                  <button
                                    type="button"
                                    onClick={() => void handleResetAlert(al.id)}
                                    aria-label="重新激活预警"
                                    className="p-1 opacity-75 hover:opacity-100 cursor-pointer text-[#F2D492]"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteAlert(al.id)}
                                  aria-label="删除预警"
                                  className="p-1 opacity-65 hover:opacity-100 cursor-pointer text-[#FF7B72]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {loading && !detail ? (
                <div className="py-20 flex flex-col items-center justify-center gap-3">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#FC7E0F] border-t-transparent" />
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    正在拉取实时 K 线与 AI 五因子量化策略...
                  </p>
                </div>
              ) : error ? (
                <div className="py-16 text-center text-sm text-[#FF453A]">{error}</div>
              ) : detail && aiAdvice ? (
                <AnimatePresence mode="wait">
                  {/* ================= PAGE 1: OVERCAST MAIN PLAYER VIEW ================= */}
                  {page === 'main' && (
                    <motion.div
                      key="page-main"
                      initial={{ opacity: 0, x: -18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 18 }}
                      transition={IOS_SOFT_SPRING}
                      className="mt-4 space-y-4"
                    >
                      {/* Timeframe Bar (7 intervals) + K-Line Data Source Pill + AI Price Lines Toggle */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5">
                            {INTERVAL_OPTIONS.map((iv) => (
                              <button
                                key={iv.id}
                                type="button"
                                onClick={() => setIntervalVal(iv.id)}
                                className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-all"
                                style={{
                                  background:
                                    interval === iv.id
                                      ? 'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)'
                                      : 'rgba(150,150,165,0.13)',
                                  color:
                                    interval === iv.id ? '#11151E' : 'var(--text-secondary)',
                                }}
                              >
                                {iv.label}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {/* Floating-UI Smart Viewport-Aware K-line Source Switcher */}
                            <LiquidPopover
                              open={sourceMenuOpen}
                              onOpenChange={setSourceMenuOpen}
                              placement="bottom-end"
                              className="w-[232px] p-2 text-left space-y-1"
                              trigger={
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
                                  style={{
                                    background: 'rgba(110, 231, 168, 0.14)',
                                    color: '#6EE7A8',
                                    border: '1px solid rgba(110, 231, 168, 0.35)',
                                  }}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full bg-[#6EE7A8] ${
                                      klineSwitching ? 'animate-ping' : ''
                                    }`}
                                  />
                                  <span>
                                    {detail.klineSourceLabel ??
                                      (asset.category === 'crypto'
                                        ? 'Binance 币安'
                                        : 'Yahoo Finance')}
                                  </span>
                                  <ChevronDown className="h-3 w-3 opacity-75" />
                                </button>
                              }
                            >
                              <div
                                className="flex items-center justify-between px-2 py-1 text-[10px]"
                                style={{ color: 'var(--text-tertiary)' }}
                              >
                                <span>
                                  切换{asset.category === 'crypto' ? '加密' : '美股'} K 线平台
                                </span>
                                {onOpenSettings && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSourceMenuOpen(false);
                                      onOpenSettings();
                                    }}
                                    className="text-[#F2D492] cursor-pointer"
                                  >
                                    全部设置
                                  </button>
                                )}
                              </div>
                              {(asset.category === 'crypto'
                                ? CRYPTO_KLINE_PROVIDERS
                                : STOCK_KLINE_PROVIDERS
                              ).map((p) => {
                                const active =
                                  asset.category === 'crypto'
                                    ? klineSources.cryptoSource === p.id
                                    : klineSources.stockSource === p.id;
                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => {
                                      if (onUpdateKlineSources) {
                                        onUpdateKlineSources(
                                          asset.category === 'crypto'
                                            ? {
                                                ...klineSources,
                                                cryptoSource:
                                                  p.id as KlineSourceConfig['cryptoSource'],
                                              }
                                            : {
                                                ...klineSources,
                                                stockSource:
                                                  p.id as KlineSourceConfig['stockSource'],
                                              }
                                        );
                                      }
                                      setSourceMenuOpen(false);
                                    }}
                                    className="w-full flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs cursor-pointer hover:bg-white/10"
                                    style={{
                                      background: active
                                        ? 'rgba(242, 212, 146, 0.16)'
                                        : 'transparent',
                                      color: active ? '#F2D492' : 'var(--text-primary)',
                                    }}
                                  >
                                    <div>
                                      <div className="font-semibold">{p.name}</div>
                                      <div className="text-[10px] opacity-60">{p.desc}</div>
                                    </div>
                                    {active && <span className="font-bold">✓</span>}
                                  </button>
                                );
                              })}
                            </LiquidPopover>

                            <button
                              type="button"
                              onClick={() => setShowAILevels((v) => !v)}
                              className="rounded-full px-3 py-1 text-xs font-semibold cursor-pointer"
                              style={{
                                background: showAILevels
                                  ? 'var(--accent-orange-soft)'
                                  : 'rgba(150,150,165,0.12)',
                                color: showAILevels
                                  ? 'var(--accent-orange)'
                                  : 'var(--text-tertiary)',
                              }}
                            >
                              AI 轨线 {showAILevels ? '开' : '关'}
                            </button>
                          </div>
                        </div>

                        {detail.klineFallbackFrom && (
                          <div
                            className="text-[11px] px-1"
                            style={{ color: 'var(--text-tertiary)' }}
                          >
                            提示：{detail.klineFallbackFrom} 暂不支持该标的当前周期，已自动回退至{' '}
                            <span className="text-[#6EE7A8] font-medium">
                              {detail.klineSourceLabel}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* TradingView Lightweight K-Line Card */}
                      <div className="overcast-group relative p-3">
                        {klineSwitching && (
                          <div className="pointer-events-none absolute right-4 top-4 z-20 rounded-full bg-black/55 px-2.5 py-1 text-[10px] text-[#F2D492] backdrop-blur-md">
                            正在切换分时数据...
                          </div>
                        )}
                        <ChartErrorBoundary label="K 线图">
                          <LightweightCandleChart
                            candles={detail.candles}
                            aiAdvice={aiAdvice}
                            theme={theme}
                            showAILevels={showAILevels}
                            sourceLabel={detail.klineSourceLabel}
                            fxRate={curRate}
                            currencySymbol={curMeta.symbol}
                          />
                        </ChartErrorBoundary>
                      </div>

                      {/* Overcast Signature Timeline-Style AI Trade Price Scrubber */}
                      <div className="overcast-group p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-[#FC7E0F]" />
                            AI 策略价位轨道（{aiAdvice.regime}）
                          </span>
                          <span className="tabular-nums font-semibold text-[#FC7E0F]">
                            盈亏比 1 : {aiAdvice.tradePlan.riskReward}
                          </span>
                        </div>

                        {/* Scrubber Track */}
                        <div className="relative pt-2 pb-1">
                          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${scrubberPct}%`,
                                background:
                                  'linear-gradient(90deg, #FF453A 0%, #FC7E0F 55%, #30D158 100%)',
                              }}
                            />
                          </div>
                          <div
                            className="absolute top-0.5 -ml-2.5 h-5 w-5 rounded-full bg-white shadow-lg border-2 border-[#FC7E0F]"
                            style={{ left: `${scrubberPct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] tabular-nums">
                          <div>
                            <div style={{ color: 'var(--text-tertiary)' }}>止损 SL</div>
                            <div className="font-bold text-[#FF453A]">
                              {fp(aiAdvice.tradePlan.stopLoss)}
                            </div>
                          </div>
                          <div className="text-center">
                            <div style={{ color: 'var(--text-tertiary)' }}>建议入场</div>
                            <div className="font-bold">
                              {fp(aiAdvice.tradePlan.entryZone[0])} –{' '}
                              {fp(aiAdvice.tradePlan.entryZone[1])}
                            </div>
                          </div>
                          <div className="text-right">
                            <div style={{ color: 'var(--text-tertiary)' }}>目标 TP1 / TP2</div>
                            <div className="font-bold text-[#30D158]">
                              {fp(aiAdvice.tradePlan.takeProfit1)} /{' '}
                              {fp(aiAdvice.tradePlan.takeProfit2)}
                            </div>
                          </div>
                        </div>

                        {/* Overcast Signature Playback Controls Row */}
                        <div className="pt-2 flex items-center justify-center gap-6">
                          <button
                            type="button"
                            onClick={onPrevAsset}
                            aria-label="上一个标的"
                            className="liquid-glass flex h-11 w-11 items-center justify-center rounded-full cursor-pointer active:scale-90 transition-transform"
                          >
                            <ChevronLeft className="h-5 w-5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPage('ai')}
                            className="flex h-13 px-6 items-center justify-center gap-2 rounded-full text-sm font-semibold text-[#11151E] cursor-pointer active:scale-95 transition-transform shadow-lg"
                            style={{
                              background:
                                'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
                              boxShadow: '0 10px 26px -6px rgba(242, 212, 146, 0.48)',
                            }}
                          >
                            <Sparkles className="h-4 w-4" />
                            <span>查看完整 AI 交易建议</span>
                          </button>

                          <button
                            type="button"
                            onClick={onNextAsset}
                            aria-label="下一个标的"
                            className="liquid-glass flex h-11 w-11 items-center justify-center rounded-full cursor-pointer active:scale-90 transition-transform"
                          >
                            <ChevronRight className="h-5 w-5" />
                          </button>
                        </div>
                      </div>

                      {/* Complete Concrete Metrics Grid with Floating-UI Quant Term Tooltips */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums text-xs">
                        {[
                          { label: '24h 最高', val: fp(asset.high24h) },
                          { label: '24h 最低', val: fp(asset.low24h) },
                          { label: '24h 成交额', val: fc(asset.volume24h) },
                          { label: '总市值', val: fc(asset.marketCap) },
                          {
                            label: 'RSI (14)',
                            val: aiAdvice.indicators.rsi14.toFixed(1),
                            tip: '相对强弱指标：>70 偏超买，<30 偏超卖，用于判断短线动量是否过热。',
                          },
                          {
                            label: 'VWAP 均价',
                            val: fp(aiAdvice.indicators.vwap),
                            tip: '成交量加权均价：机构常用成本基准线，现价位于 VWAP 上方通常说明买方占优。',
                          },
                          {
                            label: asset.category === 'stock' ? '市盈率 PE / Beta' : '永续资金费率',
                            val:
                              asset.category === 'stock'
                                ? `${asset.peRatio?.toFixed(1) ?? '--'}x / ${asset.beta?.toFixed(2) ?? '--'}`
                                : `${((asset.fundingRate ?? 0) * 100).toFixed(3)}%`,
                            tip:
                              asset.category === 'stock'
                                ? 'PE 衡量估值倍数；Beta 衡量相对标普 500 的波动弹性（>1 波动更大）。'
                                : '正值代表多头向空头付费（市场偏多拥挤），负值代表空头向多头付费。',
                          },
                          {
                            label: '30D 隐含波动率',
                            val: `${asset.iv30d.toFixed(1)}%`,
                            tip: '期权市场对未来 30 天年化波动幅度的预期，数值越高代表潜在振幅与风险越大。',
                          },
                        ].map((m) => (
                          <div key={m.label} className="overcast-group px-3.5 py-2.5">
                            {'tip' in m && m.tip ? (
                              <QuantTermTooltip label={m.label} explanation={m.tip} />
                            ) : (
                              <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                                {m.label}
                              </div>
                            )}
                            <div className="mt-0.5 font-bold">{m.val}</div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {/* ================= PAGE 2: OVERCAST "EFFECTS" QUANT LAB ================= */}
                  {page === 'quant' && (
                    <motion.div
                      key="page-quant"
                      initial={{ opacity: 0, x: 18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -18 }}
                      transition={IOS_SOFT_SPRING}
                      className="mt-4 space-y-4"
                    >
                      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                        {(
                          [
                            { id: 'backtest', label: '回测与风控计算器', icon: <FlaskConical className="h-3.5 w-3.5" /> },
                            { id: 'indicators', label: 'KLineChart 指标', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
                            { id: 'heatmap', label: '流动性热力 & CCXT', icon: <Flame className="h-3.5 w-3.5" /> },
                            { id: 'volume', label: 'D3 成交量分布', icon: <BarChart3 className="h-3.5 w-3.5" /> },
                            { id: 'volsurface', label: 'Plotly 3D 波动率', icon: <Boxes className="h-3.5 w-3.5" /> },
                            { id: 'ticks', label: 'uPlot 高频逐笔', icon: <Zap className="h-3.5 w-3.5" /> },
                            { id: 'network', label: '3D 资金网络', icon: <Network className="h-3.5 w-3.5" /> },
                          ] as const
                        ).map((eng) => {
                          const active = quantEngine === eng.id;
                          return (
                            <button
                              key={eng.id}
                              type="button"
                              onClick={() => setQuantEngine(eng.id)}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold cursor-pointer transition-all"
                              style={{
                                background: active
                                  ? 'var(--accent-orange)'
                                  : 'var(--bg-grouped)',
                                color: active ? '#ffffff' : 'var(--text-secondary)',
                                border: active
                                  ? '1px solid rgba(255,255,255,0.28)'
                                  : '1px solid var(--hairline)',
                              }}
                            >
                              {eng.icon}
                              <span>{eng.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="overcast-group p-4">
                        <ChartErrorBoundary key={quantEngine} label={quantEngine}>
                          <Suspense fallback={<ChartFallback />}>
                            {quantEngine === 'backtest' && (
                              <BacktestRiskPanel
                                asset={asset}
                                aiAdvice={aiAdvice}
                                currency={currency}
                                fxRates={fxRates}
                              />
                            )}
                            {quantEngine === 'indicators' && (
                              <KLineIndicatorChart candles={detail.candles} theme={theme} />
                            )}
                            {quantEngine === 'heatmap' && (
                              <LiquidityHeatmapChart
                                heatmap={detail.microstructure.liquidityHeatmap}
                                exchangeQuotes={detail.microstructure.exchangeQuotes}
                                imbalance={detail.microstructure.imbalance}
                                theme={theme}
                              />
                            )}
                            {quantEngine === 'volume' && (
                              <VolumeProfileChart
                                buckets={detail.microstructure.volumeProfile.buckets}
                                poc={detail.microstructure.volumeProfile.poc}
                                vah={detail.microstructure.volumeProfile.vah}
                                val={detail.microstructure.volumeProfile.val}
                                currentPrice={asset.price}
                                theme={theme}
                              />
                            )}
                            {quantEngine === 'volsurface' && (
                              <VolatilitySurfaceChart
                                volSurface={detail.microstructure.volSurface}
                                symbol={asset.symbol}
                                theme={theme}
                              />
                            )}
                            {quantEngine === 'ticks' && (
                              <FastTickChart
                                basePrice={asset.price}
                                symbol={asset.symbol}
                                theme={theme}
                              />
                            )}
                            {quantEngine === 'network' && (
                              <WalletNetworkGraph
                                nodes={detail.microstructure.walletGraph.nodes}
                                links={detail.microstructure.walletGraph.links}
                                theme={theme}
                              />
                            )}
                          </Suspense>
                        </ChartErrorBoundary>
                      </div>
                    </motion.div>
                  )}

                  {/* ================= PAGE 3: OVERCAST "SHOW NOTES" AI ADVICE ================= */}
                  {page === 'ai' && (
                    <motion.div
                      key="page-ai"
                      initial={{ opacity: 0, x: 18 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -18 }}
                      transition={IOS_SOFT_SPRING}
                      className="mt-4 space-y-4"
                    >
                      {llmNotice && (
                        <div className="rounded-2xl px-3.5 py-2.5 text-xs bg-amber-500/15 text-amber-400">
                          {llmNotice}
                        </div>
                      )}

                      {/* AI Summary Card */}
                      <div className="overcast-group p-4">
                        <div className="flex items-center gap-4">
                          <ConfidenceRing
                            confidence={aiAdvice.confidence}
                            score={aiAdvice.compositeScore}
                            color={signalStyle(aiAdvice.rating).text}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="rounded-full px-3 py-0.5 text-xs font-bold"
                                style={{
                                  background: signalStyle(aiAdvice.rating).bg,
                                  color: signalStyle(aiAdvice.rating).text,
                                }}
                              >
                                {aiAdvice.label}
                              </span>
                              <span className="text-xs font-semibold tabular-nums text-[#FC7E0F]">
                                综合评分 {aiAdvice.compositeScore > 0 ? '+' : ''}
                                {aiAdvice.compositeScore}
                              </span>
                            </div>
                            <p className="mt-2 text-[13px] leading-relaxed">
                              {aiAdvice.summary}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* 2x2 Actionable Trade Setup */}
                      <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                        <div className="overcast-group p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            <Target className="h-3.5 w-3.5 text-[#FC7E0F]" />
                            建议入场区间
                          </div>
                          <div className="mt-1 text-sm font-bold">
                            {fp(aiAdvice.tradePlan.entryZone[0])} –{' '}
                            {fp(aiAdvice.tradePlan.entryZone[1])}
                          </div>
                        </div>

                        <div className="overcast-group p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            <ShieldCheck className="h-3.5 w-3.5 text-[#FF453A]" />
                            风控止损 Stop Loss
                          </div>
                          <div className="mt-1 text-sm font-bold text-[#FF453A]">
                            {fp(aiAdvice.tradePlan.stopLoss)}
                          </div>
                        </div>

                        <div className="overcast-group p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#30D158]" />
                            止盈目标 TP1 / TP2
                          </div>
                          <div className="mt-1 text-sm font-bold text-[#30D158]">
                            {fp(aiAdvice.tradePlan.takeProfit1)} /{' '}
                            {fp(aiAdvice.tradePlan.takeProfit2)}
                          </div>
                        </div>

                        <div className="overcast-group p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            <Layers className="h-3.5 w-3.5 text-[#FC7E0F]" />
                            盈亏比 · 建议仓位
                          </div>
                          <div className="mt-1 text-sm font-bold">
                            1 : {aiAdvice.tradePlan.riskReward} ·{' '}
                            {aiAdvice.tradePlan.positionSizePct}%
                          </div>
                        </div>
                      </div>

                      {/* 5-Factor Quantitative Breakdown */}
                      <div className="overcast-group p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="flex items-center gap-1.5">
                            <Activity className="h-3.5 w-3.5 text-[#FC7E0F]" />
                            五维量化因子评分
                          </span>
                          <span style={{ color: 'var(--text-tertiary)' }}>
                            {aiAdvice.engine}
                          </span>
                        </div>
                        {aiAdvice.factors.map((f) => {
                          const pct = Math.min(100, Math.max(8, (f.score + 100) / 2));
                          const color =
                            f.status === 'bullish'
                              ? '#30D158'
                              : f.status === 'bearish'
                                ? '#FF453A'
                                : '#FC7E0F';
                          return (
                            <div key={f.name} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium">{f.name}</span>
                                <span className="font-bold tabular-nums" style={{ color }}>
                                  {f.score > 0 ? '+' : ''}
                                  {f.score}
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${pct}%` }}
                                  transition={{ duration: 0.6, ease: 'easeOut' }}
                                  className="h-full rounded-full"
                                  style={{ backgroundColor: color }}
                                />
                              </div>
                              <div
                                className="flex items-center justify-between gap-2 text-[11px]"
                                style={{ color: 'var(--text-tertiary)' }}
                              >
                                <span className="truncate">{f.detail}</span>
                                <span className="shrink-0 tabular-nums">{f.value}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Multi-AI Analysts Debate (TradingAgents + AI Hedge Fund + Jane Street Devil's Advocate) */}
                      {aiAdvice.debate && (
                        <div className="overcast-group p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold">
                              <Scale className="h-3.5 w-3.5 text-[#F2D492]" />
                              多 AI 分析师辩论庭
                            </span>
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                              <span className="rounded-full px-2 py-0.5 bg-[#6EE7A8]/15 text-[#6EE7A8]">
                                {aiAdvice.debate.bullVotes} 看多
                              </span>
                              <span className="rounded-full px-2 py-0.5 bg-[#F2D492]/15 text-[#F2D492]">
                                {aiAdvice.debate.neutralVotes} 中性
                              </span>
                              <span className="rounded-full px-2 py-0.5 bg-[#FF7B72]/15 text-[#FF7B72]">
                                {aiAdvice.debate.bearVotes} 质疑
                              </span>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {aiAdvice.debate.analysts.map((an) => {
                              const stColor =
                                an.stance === 'BULL'
                                  ? 'var(--signal-bull)'
                                  : an.stance === 'BEAR'
                                    ? 'var(--signal-bear)'
                                    : 'var(--accent-warm)';
                              const stBg =
                                an.stance === 'BULL'
                                  ? 'rgba(110, 231, 168, 0.14)'
                                  : an.stance === 'BEAR'
                                    ? 'rgba(255, 123, 114, 0.14)'
                                    : 'rgba(242, 212, 146, 0.14)';
                              return (
                                <div
                                  key={an.id}
                                  className="rounded-2xl p-3 space-y-1"
                                  style={{
                                    background: 'rgba(255,255,255,0.04)',
                                    border: '1px solid var(--hairline)',
                                  }}
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-semibold truncate">{an.role}</span>
                                      <span
                                        className="text-[10px] truncate hidden sm:inline"
                                        style={{ color: 'var(--text-tertiary)' }}
                                      >
                                        {an.persona}
                                      </span>
                                    </div>
                                    <span
                                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums"
                                      style={{ background: stBg, color: stColor }}
                                    >
                                      {an.stanceLabel} · {an.confidence}%
                                    </span>
                                  </div>
                                  <p
                                    className="text-[11px] leading-relaxed"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    {an.argument}
                                  </p>
                                </div>
                              );
                            })}
                          </div>

                          {/* CIO Verdict + Jane Street Challenge */}
                          <div
                            className="rounded-2xl p-3 text-xs leading-relaxed space-y-1.5"
                            style={{
                              background: 'rgba(242, 212, 146, 0.08)',
                              border: '1px solid rgba(242, 212, 146, 0.22)',
                            }}
                          >
                            <div className="font-semibold text-[#F2D492]">
                              首席交易官裁决
                            </div>
                            <p style={{ color: 'var(--text-primary)' }}>
                              {aiAdvice.debate.cioVerdict}
                            </p>
                            <p
                              className="pt-1 border-t text-[11px]"
                              style={{
                                borderColor: 'rgba(242, 212, 146, 0.18)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {aiAdvice.debate.devilChallenge}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* SEC EDGAR Insider Trading & 13F Institutional Holdings (US Stocks) */}
                      {detail.secIntel && (
                        <div className="overcast-group p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold">
                              <Building2 className="h-3.5 w-3.5 text-[#F2D492]" />
                              SEC EDGAR 内部人 & 13F 机构持仓
                            </span>
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                background: detail.secIntel.isLiveSec
                                  ? 'rgba(110, 231, 168, 0.16)'
                                  : 'rgba(242, 212, 146, 0.16)',
                                color: detail.secIntel.isLiveSec
                                  ? 'var(--signal-bull)'
                                  : 'var(--accent-warm)',
                              }}
                            >
                              {detail.secIntel.isLiveSec ? 'SEC 官方实时' : '机构快照'} ·{' '}
                              {detail.secIntel.insiderSummary.netSignal}
                            </span>
                          </div>

                          <p
                            className="text-[11px] leading-relaxed"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {detail.secIntel.insiderSummary.aiTakeaway}
                          </p>

                          {/* Top 13F Institutional Holders */}
                          <div className="space-y-1.5 tabular-nums text-[11px]">
                            {detail.secIntel.holders13F.slice(0, 4).map((h) => (
                              <div
                                key={h.name}
                                className="flex items-center justify-between rounded-xl px-3 py-2"
                                style={{ background: 'rgba(255,255,255,0.04)' }}
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold">{h.name}</span>
                                  <span
                                    className="ml-1.5 text-[10px]"
                                    style={{ color: 'var(--text-tertiary)' }}
                                  >
                                    {h.zhRole}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span>{h.sharesPct}%</span>
                                  <span
                                    className="font-semibold"
                                    style={{
                                      color:
                                        h.qoqChangePct >= 0
                                          ? 'var(--signal-bull)'
                                          : 'var(--signal-bear)',
                                    }}
                                  >
                                    {h.qoqChangePct >= 0 ? '+' : ''}
                                    {h.qoqChangePct}%
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Recent Official SEC Filings */}
                          <div className="space-y-1.5 pt-1">
                            <div
                              className="text-[10px] font-medium"
                              style={{ color: 'var(--text-tertiary)' }}
                            >
                              近期 SEC 官方申报（Form 4 / 10-Q / 8-K）
                            </div>
                            {detail.secIntel.filings.slice(0, 3).map((f) => (
                              <a
                                key={f.id}
                                href={f.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px] transition-colors hover:bg-white/10"
                                style={{ background: 'rgba(255,255,255,0.04)' }}
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold truncate">{f.formLabel}</div>
                                  <div
                                    className="text-[10px] truncate"
                                    style={{ color: 'var(--text-tertiary)' }}
                                  >
                                    {f.filingDate} · {f.description}
                                  </div>
                                </div>
                                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-60" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Editorial Notes: Bull Thesis & Risk Warnings */}
                      <div className="overcast-group p-4 space-y-3 text-xs leading-relaxed">
                        <div>
                          <div className="font-semibold text-[#30D158] mb-1">
                            核心多空逻辑
                          </div>
                          <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
                            {aiAdvice.bullThesis.map((line, i) => (
                              <li key={i}>• {line}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="pt-2 border-t" style={{ borderColor: 'var(--hairline)' }}>
                          <div className="flex items-center gap-1 font-semibold text-[#FF453A] mb-1">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            风控与执行纪律
                          </div>
                          <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
                            {aiAdvice.riskWarnings.map((line, i) => (
                              <li key={i}>• {line}</li>
                            ))}
                            <li>• {aiAdvice.executionNotes}</li>
                          </ul>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              ) : null}
            </div>

            {/* Overcast Signature Bottom Page Dots Indicator */}
            <div
              className="flex items-center justify-center gap-2 py-2.5 border-t"
              style={{ borderColor: 'var(--hairline)' }}
            >
              {PAGES.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`切换到 ${p}`}
                  onClick={() => setPage(p)}
                  className="h-2 rounded-full transition-all cursor-pointer"
                  style={{
                    width: page === p ? 22 : 8,
                    backgroundColor:
                      page === p ? '#F2D492' : 'rgba(150, 150, 165, 0.35)',
                  }}
                />
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ConfidenceRing({
  confidence,
  score,
  color,
}: {
  confidence: number;
  score: number;
  color: string;
}) {
  const radius = 29;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - confidence / 100);

  return (
    <div className="relative h-[72px] w-[72px] shrink-0 flex items-center justify-center">
      <svg className="-rotate-90 h-[72px] w-[72px]" viewBox="0 0 72 72">
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="rgba(150,150,165,0.18)"
          strokeWidth="6"
        />
        <motion.circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
        <span className="text-sm font-bold leading-none">{confidence}%</span>
        <span className="text-[9px] mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
          {score >= 0 ? '偏多' : '偏空'}
        </span>
      </div>
    </div>
  );
}
