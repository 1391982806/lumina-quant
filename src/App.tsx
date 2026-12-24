import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Toaster, toast } from 'sonner';
import {
  ArrowDown,
  CandlestickChart,
  Loader2,
  Newspaper,
  Settings2,
  Sparkles,
} from 'lucide-react';
import type { AssetSummary, KlineSourceConfig, LLMConfig } from './types/market';
import {
  CRYPTO_KLINE_PROVIDERS,
  STOCK_KLINE_PROVIDERS,
  connectBinanceTickerStream,
  fetchFxRates,
  fetchMarkets,
} from './services/api';
import { DEFAULT_FX_RATES, getCurrencyMeta, type CurrencyCode } from './utils/currency';
import { IOS_SOFT_SPRING, IOS_SPRING, LiquidSVGFilters } from './components/LiquidGlass';
import {
  getMoodFromChange,
  OvercastAtmosphere,
} from './components/OvercastAtmosphere';
import { OvercastHome, type OvercastViewTab } from './components/OvercastHome';
import { NewsIntelView } from './components/NewsIntelView';
import { AIChatView } from './components/AIChatView';
import { AssetDetailSheet } from './components/AssetDetailSheet';
import { ChartErrorBoundary } from './components/ChartErrorBoundary';
import { AIStrategyHub } from './components/AIStrategyHub';
import { SettingsModal } from './components/SettingsModal';

const ThreeMarketView = lazy(() =>
  import('./components/ThreeMarketView').then((m) => ({
    default: m.ThreeMarketView,
  }))
);

type BottomNavTab = 'home' | 'news' | 'ai';

const DEFAULT_WATCHLIST = [
  'NVDA',
  'AAPL',
  'TSLA',
  'AMD',
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'AAVEUSDT',
];

const DEFAULT_LLM: LLMConfig = {
  enabled: false,
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  openbbUrl: 'http://127.0.0.1:6900/api/v1',
};

const DEFAULT_KLINE_SOURCES: KlineSourceConfig = {
  cryptoSource: 'binance',
  stockSource: 'yahoo',
};

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [bottomTab, setBottomTab] = useState<BottomNavTab>('home');
  const [activeTab, setActiveTab] = useState<OvercastViewTab>('all');
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [heroSymbol, setHeroSymbol] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tickFlash, setTickFlash] = useState<Record<string, 'up' | 'down' | undefined>>({});
  const [newsRefreshKey, setNewsRefreshKey] = useState(0);
  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem('lumina_currency_v1') as CurrencyCode | null;
      if (saved && saved in DEFAULT_FX_RATES) return saved;
    } catch {
      // ignore
    }
    return 'USD';
  });
  const [fxRates, setFxRates] = useState<Record<CurrencyCode, number>>(DEFAULT_FX_RATES);
  const [fxLive, setFxLive] = useState(false);

  // Pull-to-refresh state (works with touch on mobile & drag on desktop)
  const [pullDist, setPullDist] = useState(0);
  const pullStartYRef = useRef<number | null>(null);
  const PULL_THRESHOLD = 58;

  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('lumina_watchlist_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as string[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_WATCHLIST;
  });

  const [llmConfig, setLlmConfig] = useState<LLMConfig>(() => {
    try {
      const saved = localStorage.getItem('lumina_llm_cfg');
      return saved ? { ...DEFAULT_LLM, ...(JSON.parse(saved) as Partial<LLMConfig>) } : DEFAULT_LLM;
    } catch {
      return DEFAULT_LLM;
    }
  });

  const [klineSources, setKlineSources] = useState<KlineSourceConfig>(() => {
    try {
      const saved = localStorage.getItem('lumina_kline_sources_v1');
      return saved
        ? { ...DEFAULT_KLINE_SOURCES, ...(JSON.parse(saved) as Partial<KlineSourceConfig>) }
        : DEFAULT_KLINE_SOURCES;
    } catch {
      return DEFAULT_KLINE_SOURCES;
    }
  });

  const updateKlineSources = useCallback((next: KlineSourceConfig) => {
    setKlineSources((prev) => {
      if (prev.cryptoSource !== next.cryptoSource) {
        const meta = CRYPTO_KLINE_PROVIDERS.find((p) => p.id === next.cryptoSource);
        toast.success(`加密 K 线源已切换至 ${meta?.name ?? next.cryptoSource}`);
      } else if (prev.stockSource !== next.stockSource) {
        const meta = STOCK_KLINE_PROVIDERS.find((p) => p.id === next.stockSource);
        toast.success(`美股 K 线源已切换至 ${meta?.name ?? next.stockSource}`);
      }
      return next;
    });
    try {
      localStorage.setItem('lumina_kline_sources_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0B1522' : '#EEF2F7');
  }, [theme]);

  const toggleWatchlist = useCallback(
    (symbol: string) => {
      const target = assets.find((a) => a.symbol === symbol);
      const label = target ? `${target.zhName} (${target.displaySymbol})` : symbol;

      setWatchlist((prev) => {
        const removing = prev.includes(symbol);
        if (removing && prev.length <= 1) {
          toast.info('至少保留 1 个自选标的');
          return prev;
        }
        const prevIdx = prev.indexOf(symbol);
        const next = removing
          ? prev.filter((s) => s !== symbol)
          : [...prev, symbol];
        try {
          localStorage.setItem('lumina_watchlist_v1', JSON.stringify(next));
        } catch {
          // ignore
        }

        if (removing) {
          toast(`已移出 ${label}`, {
            action: {
              label: '撤销',
              onClick: () => {
                setWatchlist((cur) => {
                  if (cur.includes(symbol)) return cur;
                  const restored = [...cur];
                  restored.splice(Math.min(prevIdx, restored.length), 0, symbol);
                  try {
                    localStorage.setItem('lumina_watchlist_v1', JSON.stringify(restored));
                  } catch {
                    // ignore
                  }
                  return restored;
                });
              },
            },
          });
        } else {
          toast.success(`已添加 ${label} 到自选`);
        }

        return next;
      });
    },
    [assets]
  );

  const reorderWatchlist = useCallback((nextOrder: string[]) => {
    setWatchlist(nextOrder);
    try {
      localStorage.setItem('lumina_watchlist_v1', JSON.stringify(nextOrder));
    } catch {
      // ignore
    }
    toast.success('自选排序已更新');
  }, []);

  const updateLLM = (next: LLMConfig) => {
    setLlmConfig(next);
    try {
      localStorage.setItem('lumina_llm_cfg', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const loadMarkets = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetchMarkets();
      setAssets(res.markets);
      setHeroSymbol((prev) => {
        if (prev) return prev;
        const top = [...res.markets].sort(
          (a, b) => b.aiSignal.score - a.aiSignal.score
        )[0];
        return top?.symbol ?? res.markets[0]?.symbol ?? null;
      });
      if (isManual) {
        toast.success('实时行情与汇率已刷新');
      }
    } catch (err) {
      console.error('Failed to load markets:', err);
      if (isManual) toast.error('行情刷新失败，请稍后重试');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const handleChangeCurrency = useCallback((next: CurrencyCode) => {
    setCurrency(next);
    const meta = getCurrencyMeta(next);
    toast.success(`计价货币已切换为 ${meta.zhName} (${meta.code})`);
    try {
      localStorage.setItem('lumina_currency_v1', next);
    } catch {
      // ignore
    }
  }, []);

  const loadFx = useCallback(async () => {
    try {
      const res = await fetchFxRates();
      setFxRates({ ...DEFAULT_FX_RATES, ...res.rates });
      setFxLive(res.live);
    } catch {
      // keep default/cached rates
    }
  }, []);

  useEffect(() => {
    void loadMarkets(false);
    void loadFx();
    const interval = window.setInterval(() => {
      void loadMarkets(false);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [loadMarkets, loadFx]);

  const cryptoSymbolsKey = useMemo(
    () =>
      assets
        .filter((a) => a.category === 'crypto')
        .map((a) => a.symbol)
        .join(','),
    [assets]
  );

  useEffect(() => {
    if (!cryptoSymbolsKey) return;
    const symbols = cryptoSymbolsKey.split(',');
    const disconnect = connectBinanceTickerStream(
      symbols,
      (sym, nextPrice, nextPct) => {
        setAssets((prev) =>
          prev.map((item) => {
            if (item.symbol !== sym) return item;
            if (Math.abs(item.price - nextPrice) < 1e-9) return item;
            const dir = nextPrice >= item.price ? 'up' : 'down';
            setTickFlash((f) => ({ ...f, [sym]: dir }));
            window.setTimeout(() => {
              setTickFlash((f) => (f[sym] === dir ? { ...f, [sym]: undefined } : f));
            }, 650);
            const nextP = Number(nextPrice.toPrecision(6));
            const nextSpark =
              item.sparkline.length > 0
                ? [...item.sparkline.slice(1), nextP]
                : [nextP];
            return {
              ...item,
              price: nextP,
              sparkline: nextSpark,
              changePercent24h:
                nextPct !== undefined ? Number(nextPct.toFixed(2)) : item.changePercent24h,
              isLive: true,
              source: 'Binance',
            };
          })
        );
      },
      setWsConnected
    );
    return disconnect;
  }, [cryptoSymbolsKey]);

  useEffect(() => {
    if (assets.length === 0) return;
    const timer = window.setInterval(() => {
      setAssets((prev) => {
        if (prev.length === 0) return prev;
        const pickIdx = Math.floor(Math.random() * prev.length);
        const target = prev[pickIdx];
        if (target.category === 'crypto' && wsConnected) return prev;
        const delta = target.price * ((Math.random() - 0.495) * 0.0012);
        const nextPrice = Number(Math.max(0.01, target.price + delta).toPrecision(6));
        const dir = delta >= 0 ? 'up' : 'down';
        setTickFlash((f) => ({ ...f, [target.symbol]: dir }));
        window.setTimeout(() => {
          setTickFlash((f) =>
            f[target.symbol] === dir ? { ...f, [target.symbol]: undefined } : f
          );
        }, 600);
        return prev.map((a, idx) =>
          idx === pickIdx
            ? {
                ...a,
                price: nextPrice,
                sparkline:
                  a.sparkline.length > 0
                    ? [...a.sparkline.slice(1), nextPrice]
                    : [nextPrice],
              }
            : a
        );
      });
    }, 2400);
    return () => window.clearInterval(timer);
  }, [assets.length, wsConnected]);

  const heroAsset = useMemo(() => {
    const watchAssets = assets.filter((a) => watchlist.includes(a.symbol));
    const pool = watchAssets.length > 0 ? watchAssets : assets;
    return pool.find((a) => a.symbol === heroSymbol) ?? pool[0] ?? null;
  }, [assets, watchlist, heroSymbol]);

  const skyMood = heroAsset ? getMoodFromChange(heroAsset.changePercent24h) : 'fog';

  const openDetail = useCallback((asset: AssetSummary) => {
    setHeroSymbol(asset.symbol);
    setSheetOpen(true);
  }, []);

  const stepAsset = useCallback(
    (delta: number) => {
      if (assets.length === 0) return;
      const curIdx = assets.findIndex((a) => a.symbol === heroSymbol);
      const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + assets.length) % assets.length;
      setHeroSymbol(assets[nextIdx].symbol);
    },
    [assets, heroSymbol]
  );

  const navItems: Array<{
    id: BottomNavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'home',
      label: '首页',
      icon: <CandlestickChart className="h-[18px] w-[18px]" />,
    },
    {
      id: 'news',
      label: '消息面',
      icon: <Newspaper className="h-[18px] w-[18px]" />,
      badge: watchlist.length,
    },
    {
      id: 'ai',
      label: 'AI',
      icon: <Sparkles className="h-[18px] w-[18px]" />,
    },
  ];

  const triggerPullRefresh = useCallback(async () => {
    if (refreshing) return;
    await Promise.all([loadMarkets(true), loadFx()]);
    if (bottomTab === 'news') {
      setNewsRefreshKey((k) => k + 1);
    }
  }, [loadMarkets, loadFx, bottomTab, refreshing]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (sheetOpen || settingsOpen || window.scrollY > 4) return;
    pullStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (pullStartYRef.current === null || window.scrollY > 4) return;
    const dy = e.touches[0].clientY - pullStartYRef.current;
    if (dy > 0) {
      setPullDist(Math.min(92, dy * 0.46));
    } else {
      setPullDist(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullStartYRef.current === null) return;
    pullStartYRef.current = null;
    if (pullDist >= PULL_THRESHOLD) {
      void triggerPullRefresh();
    }
    setPullDist(0);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (sheetOpen || settingsOpen || window.scrollY > 4) return;
    if ((e.target as HTMLElement).closest('button, input, a, canvas, svg')) return;
    pullStartYRef.current = e.clientY;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (pullStartYRef.current === null || window.scrollY > 4) return;
    const dy = e.clientY - pullStartYRef.current;
    if (dy > 6) setPullDist(Math.min(92, dy * 0.46));
    else setPullDist(0);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    handleTouchEnd();
  };

  return (
    <div
      className="min-h-screen"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <LiquidSVGFilters />
      <OvercastAtmosphere mood={skyMood} theme={theme} />

      {/* Native iOS Liquid Glass Pull-to-Refresh Indicator */}
      <AnimatePresence>
        {(pullDist > 8 || refreshing) && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.9 }}
            animate={{
              opacity: 1,
              y: refreshing ? 14 : Math.max(6, pullDist * 0.55),
              scale: 1,
            }}
            exit={{ opacity: 0, y: -20, scale: 0.9 }}
            transition={IOS_SPRING}
            className="pointer-events-none fixed left-1/2 top-0 z-50 -translate-x-1/2"
          >
            <div className="liquid-glass-strong inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium">
              {refreshing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F2D492]" />
                  <span>正在刷新实时数据...</span>
                </>
              ) : (
                <>
                  <ArrowDown
                    className="h-3.5 w-3.5 text-[#F2D492] transition-transform duration-200"
                    style={{
                      transform:
                        pullDist >= PULL_THRESHOLD ? 'rotate(180deg)' : 'rotate(0deg)',
                    }}
                  />
                  <span>
                    {pullDist >= PULL_THRESHOLD ? '松手立即刷新' : '下拉刷新行情'}
                  </span>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Stage (pb-28 clears floating bottom Liquid Glass nav bar) */}
      <motion.div
        animate={{
          scale: sheetOpen ? 0.96 : 1,
          opacity: sheetOpen ? 0.72 : 1,
          y: refreshing ? 36 : pullDist * 0.42,
        }}
        transition={pullDist > 0 ? { duration: 0 } : IOS_SOFT_SPRING}
        className="min-h-screen pb-28 origin-top"
      >
        {/* Top Floating Minimal Header (Settings icon in top-left corner) */}
        <header className="relative z-30 px-4 pt-3.5 pb-1">
          <div className="mx-auto flex max-w-[680px] items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="终端设置"
              className="liquid-glass flex h-9 w-9 items-center justify-center rounded-full cursor-pointer active:scale-90 transition-transform"
            >
              <Settings2 className="h-4 w-4" />
            </button>
            <div className="h-9 w-9" />
          </div>
        </header>

        {/* Active Bottom-Nav Page Content */}
        <main className="mx-auto max-w-[680px] px-4 pt-2 space-y-5">
          {loading && assets.length === 0 ? (
            <div className="pt-24 flex flex-col items-center justify-center gap-4">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#F2D492] border-t-transparent" />
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                正在同步美股与加密货币实时行情...
              </p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {bottomTab === 'home' && (
                <motion.div
                  key="tab-home"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={IOS_SOFT_SPRING}
                  className="space-y-5"
                >
                  <OvercastHome
                    assets={assets}
                    heroAsset={heroAsset}
                    activeTab={activeTab}
                    watchlist={watchlist}
                    currency={currency}
                    fxRates={fxRates}
                    fxLive={fxLive}
                    klineSources={klineSources}
                    tickFlash={tickFlash}
                    searchOpen={false}
                    onSelectTab={setActiveTab}
                    onChangeCurrency={handleChangeCurrency}
                    onToggleWatchlist={toggleWatchlist}
                    onReorderWatchlist={reorderWatchlist}
                    onFocusHero={(a) => setHeroSymbol(a.symbol)}
                    onOpenDetail={openDetail}
                  />

                  <AnimatePresence mode="wait">
                    {activeTab === '3d' && (
                      <motion.div
                        key="view-3d"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={IOS_SOFT_SPRING}
                      >
                        <ChartErrorBoundary label="3D 市场星系">
                          <Suspense
                            fallback={
                              <div className="overcast-group flex h-[440px] flex-col items-center justify-center gap-3 text-xs">
                                <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#F2D492] border-t-transparent" />
                                <span style={{ color: 'var(--text-secondary)' }}>
                                  正在渲染 Three.js 3D 市场星系...
                                </span>
                              </div>
                            }
                          >
                            <ThreeMarketView
                              assets={assets}
                              theme={theme}
                              onSelectAsset={openDetail}
                            />
                          </Suspense>
                        </ChartErrorBoundary>
                      </motion.div>
                    )}

                    {activeTab === 'stack' && (
                      <motion.div
                        key="view-stack"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={IOS_SOFT_SPRING}
                      >
                        <AIStrategyHub
                          assets={assets}
                          onSelectAsset={openDetail}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}

              {bottomTab === 'news' && (
                <motion.div
                  key="tab-news"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={IOS_SOFT_SPRING}
                >
                  <NewsIntelView
                    assets={assets}
                    watchlist={watchlist}
                    refreshKey={newsRefreshKey}
                    onToggleWatchlist={toggleWatchlist}
                    onOpenAsset={openDetail}
                  />
                </motion.div>
              )}

              {bottomTab === 'ai' && (
                <motion.div
                  key="tab-ai"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={IOS_SOFT_SPRING}
                >
                  <AIChatView
                    assets={assets}
                    watchlist={watchlist}
                    llmConfig={llmConfig}
                    onUpdateLLM={updateLLM}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </main>
      </motion.div>

      {/* ========= FLOATING iOS 27 LIQUID GLASS 3-TAB BOTTOM NAVIGATION BAR ========= */}
      {!sheetOpen && (
        <nav
          aria-label="底部主导航"
          className="fixed left-1/2 z-40 -translate-x-1/2 w-[calc(100%-32px)] max-w-[380px]"
          style={{
            bottom: 'max(14px, env(safe-area-inset-bottom))',
          }}
        >
          <div className="liquid-glass-strong liquid-rim-glint grid grid-cols-3 gap-1 rounded-full p-1.5">
            {navItems.map((item) => {
              const active = bottomTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBottomTab(item.id)}
                  className="relative flex flex-col items-center justify-center gap-0.5 rounded-full py-2 px-3 cursor-pointer select-none transition-colors"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="ios27-bottom-nav-pill"
                      transition={IOS_SPRING}
                      className="liquid-pill-active absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1">
                    {item.icon}
                    {item.badge !== undefined && (
                      <span
                        className="rounded-full px-1.5 py-0.2 text-[9px] font-bold tabular-nums"
                        style={{
                          background: active
                            ? 'rgba(242, 212, 146, 0.24)'
                            : 'rgba(255, 255, 255, 0.1)',
                          color: active ? '#F2D492' : 'var(--text-tertiary)',
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </span>
                  <span className="relative z-10 text-[11px] font-semibold tracking-tight">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Full Asset Detail + 7 Quant Engines + AI Advice Sheet */}
      <AssetDetailSheet
        asset={heroAsset}
        open={sheetOpen}
        theme={theme}
        currency={currency}
        fxRates={fxRates}
        klineSources={klineSources}
        llmConfig={llmConfig}
        onOpenSettings={() => setSettingsOpen(true)}
        onUpdateKlineSources={updateKlineSources}
        onClose={() => setSheetOpen(false)}
        onPrevAsset={() => stepAsset(-1)}
        onNextAsset={() => stepAsset(1)}
      />

      {/* Sonner iOS 27 Liquid Glass Toast Host */}
      <Toaster
        position="top-center"
        theme={theme}
        offset={16}
        toastOptions={{
          className: 'lumina-glass-toast',
          duration: 2600,
        }}
      />

      {/* Appearance & Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        theme={theme}
        klineSources={klineSources}
        llmConfig={llmConfig}
        onSelectTheme={(next) => setTheme(next)}
        onUpdateKlineSources={updateKlineSources}
        onUpdateLLM={updateLLM}
        onApiBaseSaved={() => {
          void loadMarkets(true);
          void loadFx();
        }}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

export default App;
