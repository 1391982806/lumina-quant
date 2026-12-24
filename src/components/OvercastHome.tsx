import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import NumberFlow from '@number-flow/react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Activity,
  CandlestickChart,
  Check,
  GripHorizontal,
  Loader2,
  Plus,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { AssetSummary, CandlePoint, KlineSourceConfig } from '../types/market';
import {
  fetchAssetKlines,
  searchMarketAssets,
  type SearchMarketResult,
} from '../services/api';
import { formatPct } from '../utils/format';
import {
  CURRENCIES,
  formatHeroNumeral,
  formatMoney,
  getCurrencyMeta,
  type CurrencyCode,
} from '../utils/currency';
import { IOS_SOFT_SPRING, IOS_SPRING } from './LiquidGlass';
import { LiquidPopover } from './LiquidFloating';
import { getMoodFromChange, MOOD_PALETTES, type MarketSkyMood } from './OvercastAtmosphere';
import { LiveBlurredChart } from './LiveBlurredChart';
import { Sparkline } from './Sparkline';

export type OvercastViewTab = 'all' | 'stock' | 'crypto';

export interface OriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Props {
  assets: AssetSummary[];
  heroAsset: AssetSummary | null;
  activeTab: OvercastViewTab;
  watchlist: string[];
  currency: CurrencyCode;
  fxRates: Record<CurrencyCode, number>;
  fxLive: boolean;
  klineSources: KlineSourceConfig;
  searchOpen: boolean;
  onSelectTab: (tab: OvercastViewTab) => void;
  onChangeCurrency: (code: CurrencyCode) => void;
  onToggleWatchlist: (symbol: string) => void;
  onAddSearchSymbol: (symbol: string, displayLabel?: string) => Promise<void> | void;
  onReorderWatchlist: (nextOrder: string[]) => void;
  onFocusHero: (asset: AssetSummary) => void;
  onOpenDetail: (asset: AssetSummary, originRect?: OriginRect) => void;
}

interface SortablePillProps {
  item: AssetSummary;
  idx: number;
  isHero: boolean;
  editMode: boolean;
  canDelete: boolean;
  currency: CurrencyCode;
  fxRates: Record<CurrencyCode, number>;
  onDelete: (symbol: string) => void;
  onPressStart: (x: number, y: number) => void;
  onPressMove: (x: number, y: number) => void;
  onPressEnd: () => void;
  onCardClick: (el: HTMLElement) => void;
}

const SortableWatchlistPill = memo(function SortableWatchlistPill({
  item,
  idx,
  isHero,
  editMode,
  canDelete,
  currency,
  fxRates,
  onDelete,
  onPressStart,
  onPressMove,
  onPressEnd,
  onCardClick,
}: SortablePillProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.symbol,
    disabled: !editMode,
  });

  const itemMood = getMoodFromChange(item.changePercent24h);
  const itemAccent = MOOD_PALETTES[itemMood].accent;
  const positive = item.changePercent24h >= 0;

  return (
    <motion.div
      ref={setNodeRef}
      layout={!isDragging}
      initial={{ opacity: 0, scale: 0.72 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{
        opacity: 0,
        scale: 0.42,
        y: -16,
        filter: 'blur(8px)',
        transition: { duration: 0.24, ease: [0.32, 0, 0.67, 0] },
      }}
      transition={IOS_SPRING}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 40 : 1,
        opacity: isDragging ? 0.92 : 1,
      }}
      className="relative shrink-0 snap-start"
      {...(editMode ? { ...attributes, ...listeners } : {})}
    >
      <div
        className={
          editMode && !isDragging
            ? idx % 2 === 0
              ? 'ios-jiggle-a'
              : 'ios-jiggle-b'
            : ''
        }
      >
        <AnimatePresence>
          {editMode && canDelete && (
            <motion.button
              type="button"
              aria-label={`删除自选 ${item.zhName}`}
              initial={{ opacity: 0, scale: 0.25 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.25 }}
              transition={IOS_SPRING}
              whileTap={{ scale: 0.82 }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(item.symbol);
              }}
              className="absolute -top-2 -right-2 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-neutral-200/95 text-neutral-900 shadow-lg border border-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5 stroke-[2.6]" />
            </motion.button>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          whileHover={!editMode ? { y: -3 } : undefined}
          whileTap={!editMode ? { scale: 0.94 } : undefined}
          transition={IOS_SPRING}
          onPointerDown={(e) => {
            if (!editMode) onPressStart(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!editMode) onPressMove(e.clientX, e.clientY);
          }}
          onPointerUp={onPressEnd}
          onPointerLeave={onPressEnd}
          onPointerCancel={onPressEnd}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => onCardClick(e.currentTarget)}
          className={`overcast-pill-card w-[86px] h-[152px] rounded-[30px] flex flex-col items-center justify-between py-4 px-2.5 select-none ${
            editMode ? 'cursor-grab active:cursor-grabbing touch-none' : 'cursor-pointer'
          }`}
          style={{
            transform: isDragging ? 'scale(1.07)' : undefined,
            borderColor:
              isDragging
                ? '#F2D492'
                : isHero && !editMode
                  ? itemAccent
                  : undefined,
            boxShadow: isDragging
              ? '0 22px 42px -10px rgba(0,0,0,0.85), 0 0 0 2px #F2D492'
              : isHero && !editMode
                ? `0 0 0 1px ${itemAccent}, 0 14px 30px -10px rgba(0,0,0,0.65)`
                : undefined,
          }}
        >
          <div className="flex flex-col items-center min-w-0 w-full">
            {editMode && (
              <GripHorizontal className="h-3 w-3 mb-0.5 text-[#F2D492]/80" />
            )}
            <span
              className="text-[13px] font-semibold tracking-tight truncate max-w-full"
              style={{
                color: isHero ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {item.displaySymbol}
            </span>
            <span
              className="mt-0.5 text-[10px] truncate max-w-full"
              style={{ color: 'var(--text-tertiary)' }}
            >
              {item.zhName}
            </span>
          </div>

          <div className="flex items-center justify-center">
            <Sparkline
              data={item.sparkline}
              positive={positive}
              width={56}
              height={28}
            />
          </div>

          <div className="flex flex-col items-center tabular-nums">
            <span
              className="text-[13px] font-semibold leading-none"
              style={{
                color: positive ? 'var(--signal-bull)' : 'var(--signal-bear)',
              }}
            >
              {formatPct(item.changePercent24h)}
            </span>
            <span
              className="mt-1 text-[10px] truncate max-w-[74px]"
              style={{ color: 'var(--text-tertiary)' }}
            >
              {formatMoney(item.price, currency, fxRates)}
            </span>
          </div>
        </motion.button>
      </div>
    </motion.div>
  );
});

function QuantTrendGlyph({
  positive,
  score,
  color,
  size = 19,
}: {
  positive: boolean;
  score: number;
  color: string;
  size?: number;
}) {
  if (Math.abs(score) < 16) {
    return <Activity style={{ width: size, height: size, color }} />;
  }
  return positive ? (
    <TrendingUp style={{ width: size, height: size, color }} />
  ) : (
    <TrendingDown style={{ width: size, height: size, color }} />
  );
}

export function OvercastHome({
  assets,
  heroAsset,
  activeTab,
  watchlist,
  currency,
  fxRates,
  fxLive,
  klineSources,
  searchOpen,
  onSelectTab,
  onChangeCurrency,
  onToggleWatchlist,
  onAddSearchSymbol,
  onReorderWatchlist,
  onFocusHero,
  onOpenDetail,
}: Props) {
  const [query, setQuery] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [addSearchOpen, setAddSearchOpen] = useState(false);
  const [addSearchQuery, setAddSearchQuery] = useState('');
  const [remoteSearchResults, setRemoteSearchResults] = useState<SearchMarketResult[]>([]);
  const [remoteSearching, setRemoteSearching] = useState(false);
  const [addingSym, setAddingSym] = useState<string | null>(null);
  const [currencyMenuOpen, setCurrencyMenuOpen] = useState(false);
  const [heroCandlesMap, setHeroCandlesMap] = useState<Record<string, CandlePoint[]>>({});
  const fetchedHeroKeysRef = useRef<Set<string>>(new Set());

  // Fetch real 1H OHLC candlesticks from the selected K-line source for the Hero backdrop (no dependency loop)
  useEffect(() => {
    const sym = heroAsset?.symbol;
    if (!sym) return;
    const cacheKey = `${sym}-${klineSources.cryptoSource}-${klineSources.stockSource}`;
    if (fetchedHeroKeysRef.current.has(cacheKey)) return;
    fetchedHeroKeysRef.current.add(cacheKey);
    let cancelled = false;
    fetchAssetKlines(sym, '1h', klineSources)
      .then((res) => {
        if (!cancelled && res.candles.length >= 10) {
          setHeroCandlesMap((prev) => ({ ...prev, [cacheKey]: res.candles.slice(-30) }));
        } else if (!cancelled) {
          fetchedHeroKeysRef.current.delete(cacheKey);
        }
      })
      .catch(() => {
        fetchedHeroKeysRef.current.delete(cacheKey);
      });
    return () => {
      cancelled = true;
    };
  }, [heroAsset?.symbol, klineSources]);

  // Long-press timer refs (cancels cleanly if user swipes horizontally)
  const pressTimerRef = useRef<number | null>(null);
  const pressStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  // Soft elastic overscroll physics for the horizontal Watchlist row
  const carouselRef = useRef<HTMLDivElement>(null);
  const [overscrollX, setOverscrollX] = useState(0);
  const touchSwipeStartXRef = useRef<number | null>(null);
  const wheelSnapTimerRef = useRef<number | null>(null);

  const heroMood: MarketSkyMood = heroAsset
    ? getMoodFromChange(heroAsset.changePercent24h)
    : 'fog';
  const palette = MOOD_PALETTES[heroMood];

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 0, tolerance: 5 } })
  );

  // Preserve the exact user-dragged watchlist order
  const watchlistAssets = useMemo(() => {
    const bySym = new Map(assets.map((a) => [a.symbol, a]));
    return watchlist
      .map((sym) => bySym.get(sym))
      .filter((a): a is AssetSummary => Boolean(a));
  }, [assets, watchlist]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = watchlist.indexOf(String(active.id));
    const newIndex = watchlist.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    onReorderWatchlist(arrayMove(watchlist, oldIndex, newIndex));
  };

  // Debounced full-market live search (Binance 400+ USDT pairs + Yahoo Finance US Stocks/ETFs)
  useEffect(() => {
    const q = addSearchQuery.trim();
    if (!addSearchOpen || !q) {
      setRemoteSearchResults([]);
      setRemoteSearching(false);
      return;
    }
    let cancelled = false;
    setRemoteSearching(true);
    const timer = window.setTimeout(() => {
      searchMarketAssets(q)
        .then((res) => {
          if (!cancelled) setRemoteSearchResults(res);
        })
        .catch(() => {
          if (!cancelled) setRemoteSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setRemoteSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addSearchOpen, addSearchQuery]);

  // Merge local loaded matches + full-market live remote matches (never shows unsolicited suggestions when empty!)
  const addSearchResults = useMemo<SearchMarketResult[]>(() => {
    const q = addSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const seen = new Set<string>();
    const merged: SearchMarketResult[] = [];
    for (const a of assets) {
      if (
        a.displaySymbol.toLowerCase().includes(q) ||
        a.symbol.toLowerCase().includes(q) ||
        a.zhName.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.sector.toLowerCase().includes(q)
      ) {
        seen.add(a.symbol);
        merged.push({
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
    for (const r of remoteSearchResults) {
      if (!seen.has(r.symbol)) {
        seen.add(r.symbol);
        merged.push(r);
      }
    }
    return merged.slice(0, 18);
  }, [assets, addSearchQuery, remoteSearchResults]);

  const visiblePills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return watchlistAssets.filter((a) => {
      if (activeTab === 'stock' && a.category !== 'stock') return false;
      if (activeTab === 'crypto' && a.category !== 'crypto') return false;
      if (!q) return true;
      return (
        a.displaySymbol.toLowerCase().includes(q) ||
        a.symbol.toLowerCase().includes(q) ||
        a.zhName.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.sector.toLowerCase().includes(q)
      );
    });
  }, [watchlistAssets, activeTab, query]);

  useEffect(() => {
    if (!editMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editMode]);

  const cancelLongPress = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressStartPosRef.current = null;
  };

  const startLongPress = (clientX: number, clientY: number) => {
    cancelLongPress();
    longPressTriggeredRef.current = false;
    pressStartPosRef.current = { x: clientX, y: clientY };
    pressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setEditMode(true);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // ignore
        }
      }
    }, 420);
  };

  const moveLongPress = (clientX: number, clientY: number) => {
    if (!pressStartPosRef.current) return;
    const dist = Math.hypot(
      clientX - pressStartPosRef.current.x,
      clientY - pressStartPosRef.current.y
    );
    if (dist > 10) cancelLongPress();
  };

  // Soft rubber-band boundary damping formula
  const dampOverscroll = (raw: number) => {
    const sign = raw >= 0 ? 1 : -1;
    const mag = Math.abs(raw);
    return sign * Math.min(34, Math.pow(mag, 0.72) * 1.45);
  };

  const handleCarouselTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (editMode) return;
    touchSwipeStartXRef.current = e.touches[0].clientX;
  };

  const handleCarouselTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (editMode) return;
    const el = carouselRef.current;
    if (!el || touchSwipeStartXRef.current === null) return;
    const dx = e.touches[0].clientX - touchSwipeStartXRef.current;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const atLeft = el.scrollLeft <= 1;
    const atRight = el.scrollLeft >= maxScroll - 1;

    if (atLeft && dx > 0) {
      setOverscrollX(dampOverscroll(dx));
    } else if (atRight && dx < 0) {
      setOverscrollX(dampOverscroll(dx));
    } else if (overscrollX !== 0) {
      setOverscrollX(0);
    }
  };

  const handleCarouselTouchEnd = () => {
    touchSwipeStartXRef.current = null;
    if (overscrollX !== 0) setOverscrollX(0);
  };

  const handleCarouselWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = carouselRef.current;
    if (!el) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
    if (delta === 0) return;

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const atLeft = el.scrollLeft <= 1;
    const atRight = el.scrollLeft >= maxScroll - 1;

    if ((atLeft && delta < 0) || (atRight && delta > 0)) {
      setOverscrollX((prev) => {
        const next = prev - delta * 0.28;
        return Math.max(-30, Math.min(30, next));
      });
      if (wheelSnapTimerRef.current) window.clearTimeout(wheelSnapTimerRef.current);
      wheelSnapTimerRef.current = window.setTimeout(() => setOverscrollX(0), 150);
    }
  };

  const curMeta = getCurrencyMeta(currency);
  const heroConvertedPrice = useMemo(() => {
    if (!heroAsset) return 0;
    const rate = fxRates[currency] ?? curMeta.defaultRate;
    return heroAsset.price * rate;
  }, [heroAsset, currency, fxRates, curMeta.defaultRate]);

  const heroFractionDigits = useMemo(() => {
    if (curMeta.code === 'JPY' || heroConvertedPrice >= 10000) return 0;
    if (heroConvertedPrice >= 1000) return 1;
    if (heroConvertedPrice >= 1) return 2;
    return 4;
  }, [curMeta.code, heroConvertedPrice]);

  const heroBigNumeral = useMemo(() => {
    if (!heroAsset) return '--';
    return formatHeroNumeral(heroAsset.price, currency, fxRates);
  }, [heroAsset, currency, fxRates]);

  const heroFontSizeClass =
    heroBigNumeral.length <= 4
      ? 'text-[clamp(80px,24.5vw,156px)]'
      : heroBigNumeral.length <= 6
        ? 'text-[clamp(66px,20.5vw,136px)]'
        : heroBigNumeral.length <= 8
          ? 'text-[clamp(52px,16vw,112px)]'
          : 'text-[clamp(42px,13vw,92px)]';

  const heroPositive = (heroAsset?.changePercent24h ?? 0) >= 0;
  const isMarketTab =
    activeTab === 'all' || activeTab === 'stock' || activeTab === 'crypto';

  const edgeIntensityLeft = overscrollX > 0 ? Math.min(1, overscrollX / 26) : 0;
  const edgeIntensityRight = overscrollX < 0 ? Math.min(1, -overscrollX / 26) : 0;

  return (
    <div
      onClick={() => {
        if (editMode) setEditMode(false);
        if (currencyMenuOpen) setCurrencyMenuOpen(false);
      }}
      className={
        isMarketTab
          ? 'flex flex-1 flex-col justify-between gap-3'
          : 'space-y-4'
      }
    >
      {/* Expandable Top Search Pill (filters current watchlist) */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={IOS_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass mx-auto flex w-full max-w-[440px] items-center gap-2.5 rounded-full px-4 py-2.5"
          >
            <Search className="h-4 w-4 shrink-0" style={{ color: palette.accent }} />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选首页自选标的 (NVDA / BTC)..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-[color:var(--text-tertiary)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs font-medium cursor-pointer"
                style={{ color: palette.accent }}
              >
                清除
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= 1. CENTERED HERO PRICE + BLURRED LIVE TREND CHART ================= */}
      {heroAsset && (
        <section className="flex flex-1 flex-col items-center justify-start pt-1 pb-2 text-center select-none">
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={(e) => {
              e.stopPropagation();
              if (editMode) {
                setEditMode(false);
                return;
              }
              const r = e.currentTarget.getBoundingClientRect();
              onOpenDetail(heroAsset, { left: r.left, top: r.top, width: r.width, height: r.height });
            }}
            className="liquid-glass inline-flex items-center gap-2 rounded-full px-5 py-2 text-[17px] sm:text-[19px] font-semibold tracking-tight cursor-pointer"
          >
            <CandlestickChart className="h-[18px] w-[18px]" style={{ color: palette.accent }} />
            <span>
              {heroAsset.zhName} · {heroAsset.displaySymbol}
            </span>
          </motion.button>

          {/* ================= LAYERED STAGE: Z-0 K-LINE BACKDROP + Z-10 GIANT PRICE ON TOP ================= */}
          <div
            onClick={(e) => {
              e.stopPropagation();
              if (currencyMenuOpen) {
                setCurrencyMenuOpen(false);
                return;
              }
              if (editMode) {
                setEditMode(false);
                return;
              }
              const r = e.currentTarget.getBoundingClientRect();
              onOpenDetail(heroAsset, { left: r.left, top: r.top, width: r.width, height: r.height });
            }}
            className="relative my-auto flex w-full max-w-[540px] flex-col items-center justify-center py-8 sm:py-12 cursor-pointer"
          >
            {/* Bottom Z-0 Layer: Softly-Blurred Live OHLC Candlesticks Backdrop */}
            <LiveBlurredChart
              symbol={heroAsset.symbol}
              data={heroAsset.sparkline}
              candles={heroCandlesMap[`${heroAsset.symbol}-${klineSources.cryptoSource}-${klineSources.stockSource}`]}
              positive={heroPositive}
              accentColor={palette.accent}
            />

            {/* Top Z-10 Layer: Monumental iOS 27 Rolling NumberFlow Price + Floating-UI Currency Switcher */}
            <div className="relative z-10 inline-flex items-start justify-center max-w-full">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                transition={IOS_SOFT_SPRING}
                title="点击价格打开二级详细数据窗口"
                className="inline-flex items-start justify-center cursor-pointer bg-transparent border-0"
              >
                <NumberFlow
                  value={heroConvertedPrice}
                  format={{
                    minimumFractionDigits: heroFractionDigits,
                    maximumFractionDigits: heroFractionDigits,
                  }}
                  transformTiming={{ duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                  spinTiming={{ duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                  className={`hero-number-flow ${heroFontSizeClass} tracking-tight px-1`}
                />
              </motion.button>

              {/* Floating-UI Smart Viewport-Aware Currency Ring Switcher */}
              <div className="ml-1.5 mt-1 shrink-0 z-30">
                <LiquidPopover
                  open={currencyMenuOpen}
                  onOpenChange={setCurrencyMenuOpen}
                  placement="bottom-end"
                  className="w-[198px] p-1.5 text-left"
                  trigger={
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.88 }}
                      aria-label="切换显示货币"
                      title={`当前货币：${curMeta.zhName} (${curMeta.code})，点击切换`}
                      className="liquid-glass flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-[1.8px] text-[11px] font-semibold cursor-pointer transition-all"
                      style={{
                        borderColor: currencyMenuOpen ? '#F2D492' : 'var(--text-primary)',
                        color: currencyMenuOpen ? '#F2D492' : 'var(--text-primary)',
                      }}
                    >
                      {curMeta.badge}
                    </motion.button>
                  }
                >
                  <div
                    className="flex items-center justify-between px-2.5 py-1.5 text-[10px]"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    <span>切换计价货币</span>
                    <span className="text-[#6EE7A8]">{fxLive ? '实时汇率' : '参考汇率'}</span>
                  </div>
                  {CURRENCIES.map((c) => {
                    const active = c.code === currency;
                    const r = fxRates[c.code] ?? c.defaultRate;
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => {
                          onChangeCurrency(c.code);
                          setCurrencyMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 rounded-2xl px-2.5 py-2 text-xs cursor-pointer transition-colors hover:bg-white/10"
                        style={{
                          background: active ? 'rgba(242, 212, 146, 0.16)' : 'transparent',
                          color: active ? '#F2D492' : 'var(--text-primary)',
                        }}
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-5 text-center font-bold">{c.symbol}</span>
                          <span className="font-medium">{c.zhName}</span>
                          <span className="text-[10px] opacity-60">{c.code}</span>
                        </div>
                        <span className="text-[10px] tabular-nums opacity-70">
                          {c.code === 'USD' ? '1.00' : r.toFixed(c.code === 'JPY' ? 1 : 2)}
                        </span>
                      </button>
                    );
                  })}
                </LiquidPopover>
              </div>
            </div>
          </div>

          {/* Minimal 24h Change Badge cleanly below the layered Price-over-Kline canvas */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              onOpenDetail(heroAsset, { left: r.left, top: r.top, width: r.width, height: r.height });
            }}
            className="relative z-10 inline-flex items-center gap-1.5 text-[16px] font-medium tracking-tight tabular-nums cursor-pointer"
          >
            <QuantTrendGlyph
              positive={heroPositive}
              score={heroAsset.aiSignal.score}
              color={heroPositive ? 'var(--signal-bull)' : 'var(--signal-bear)'}
              size={18}
            />
            <span style={{ color: 'var(--text-secondary)' }}>
              {heroAsset.aiSignal.label}
            </span>
            <NumberFlow
              value={heroAsset.changePercent24h / 100}
              format={{
                style: 'percent',
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
                signDisplay: 'always',
              }}
              className="font-semibold"
              style={{
                color: heroPositive ? 'var(--signal-bull)' : 'var(--signal-bear)',
              }}
            />
          </button>
        </section>
      )}

      {/* ================= 2. BOTTOM-ANCHORED WATCHLIST ZONE ================= */}
      <div className="space-y-3 pb-1" onClick={(e) => e.stopPropagation()}>
        {/* Category Filter Pills + Done Button */}
        <div className="flex items-center justify-between gap-2">
          <div className="no-scrollbar flex flex-1 items-center justify-start sm:justify-center gap-2 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: `全部 (${watchlistAssets.length})` },
                {
                  id: 'stock',
                  label: `美股 (${watchlistAssets.filter((a) => a.category === 'stock').length})`,
                },
                {
                  id: 'crypto',
                  label: `虚拟货币 (${watchlistAssets.filter((a) => a.category === 'crypto').length})`,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setEditMode(false);
                    onSelectTab(tab.id);
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-all ${
                    active ? 'liquid-pill-active' : 'overcast-pill-card'
                  }`}
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence>
            {editMode && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={IOS_SPRING}
                type="button"
                onClick={() => setEditMode(false)}
                className="shrink-0 inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#11151E] cursor-pointer shadow-lg"
                style={{
                  background: 'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
                }}
              >
                <Check className="h-3.5 w-3.5" />
                <span>完成</span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Search-Only Add-to-Watchlist Liquid Glass Box (NO unsolicited suggestions!) */}
        <AnimatePresence>
          {addSearchOpen && (
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={IOS_SOFT_SPRING}
              className="overcast-group p-3.5 space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <div className="liquid-glass flex flex-1 items-center gap-2 rounded-full px-3.5 py-2">
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#F2D492]" />
                  <input
                    type="text"
                    autoFocus
                    value={addSearchQuery}
                    onChange={(e) => setAddSearchQuery(e.target.value)}
                    placeholder="全市场搜索美股或币安币种 (如 PEPE / TON / BABA / PLTR)..."
                    className="w-full bg-transparent text-xs outline-none placeholder:text-[color:var(--text-tertiary)]"
                  />
                  {addSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setAddSearchQuery('')}
                      className="opacity-60 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setAddSearchOpen(false);
                    setAddSearchQuery('');
                  }}
                  className="shrink-0 text-xs font-medium text-[#F2D492] px-1 cursor-pointer"
                >
                  取消
                </button>
              </div>

              {/* Only render search results once the user types a query */}
              {addSearchQuery.trim() !== '' && (
                <div className="max-h-[220px] overflow-y-auto space-y-1.5 pt-0.5">
                  {remoteSearching && addSearchResults.length === 0 ? (
                    <div
                      className="flex items-center justify-center gap-2 py-4 text-xs"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F2D492]" />
                      <span>正在全市场检索 Binance 与美股标的...</span>
                    </div>
                  ) : addSearchResults.length === 0 ? (
                    <div
                      className="py-4 text-center text-xs"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      未找到与 “{addSearchQuery}” 匹配的标的
                    </div>
                  ) : (
                    addSearchResults.map((a) => {
                      const alreadyIn = watchlist.includes(a.symbol);
                      const isAdding = addingSym === a.symbol;
                      return (
                        <div
                          key={a.symbol}
                          className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2"
                          style={{
                            background: 'rgba(255,255,255,0.05)',
                            border: '1px solid var(--hairline)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <span className="truncate">{a.zhName}</span>
                              <span style={{ color: 'var(--text-tertiary)' }}>
                                {a.displaySymbol}
                              </span>
                              <span
                                className="rounded-full px-1.5 py-0.2 text-[9px] font-medium"
                                style={{
                                  background:
                                    a.category === 'crypto'
                                      ? 'rgba(242,212,146,0.14)'
                                      : 'rgba(169,198,240,0.14)',
                                  color: a.category === 'crypto' ? '#F2D492' : '#A9C6F0',
                                }}
                              >
                                {a.category === 'crypto' ? 'Binance' : '美股'}
                              </span>
                            </div>
                            <div
                              className="text-[10px] tabular-nums truncate"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {a.price !== undefined
                                ? `${formatMoney(a.price, currency, fxRates)} · ${formatPct(a.changePercent24h ?? 0)}`
                                : `${a.sector} · ${a.source}`}
                            </div>
                          </div>

                          {alreadyIn ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[#6EE7A8] bg-[#6EE7A8]/15">
                              <Check className="h-3 w-3" />
                              已添加
                            </span>
                          ) : (
                            <motion.button
                              type="button"
                              disabled={isAdding}
                              whileTap={{ scale: 0.85 }}
                              onClick={async () => {
                                setAddingSym(a.symbol);
                                try {
                                  await onAddSearchSymbol(
                                    a.symbol,
                                    `${a.zhName} (${a.displaySymbol})`
                                  );
                                } finally {
                                  setAddingSym(null);
                                }
                              }}
                              aria-label={`添加 ${a.zhName} 到自选`}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#11151E] cursor-pointer shadow-md disabled:opacity-60"
                              style={{
                                background:
                                  'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
                              }}
                            >
                              {isAdding ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Plus className="h-4 w-4 stroke-[2.6]" />
                              )}
                            </motion.button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Horizontal Scrollable Watchlist Row with Soft Elastic Overscroll Edge Glow */}
        {isMarketTab && (
          <section data-no-ptr="true" className="relative -mx-4 overflow-hidden">
            {/* Soft luminous rubber-band edge cushion on LEFT limit */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-2 bottom-2 z-20 w-10 rounded-r-full blur-xl transition-opacity duration-150"
              style={{
                opacity: edgeIntensityLeft * 0.85,
                transform: `scaleX(${1 + edgeIntensityLeft * 0.85})`,
                transformOrigin: 'left center',
                background: `radial-gradient(ellipse at left center, ${palette.accent}, transparent 75%)`,
              }}
            />
            {/* Soft luminous rubber-band edge cushion on RIGHT limit */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-2 bottom-2 z-20 w-10 rounded-l-full blur-xl transition-opacity duration-150"
              style={{
                opacity: edgeIntensityRight * 0.85,
                transform: `scaleX(${1 + edgeIntensityRight * 0.85})`,
                transformOrigin: 'right center',
                background: `radial-gradient(ellipse at right center, ${palette.accent}, transparent 75%)`,
              }}
            />

            <div
              ref={carouselRef}
              onTouchStart={handleCarouselTouchStart}
              onTouchMove={handleCarouselTouchMove}
              onTouchEnd={handleCarouselTouchEnd}
              onTouchCancel={handleCarouselTouchEnd}
              onWheel={handleCarouselWheel}
              className={`no-scrollbar px-4 pt-2.5 pb-1.5 ${
                editMode ? 'overflow-x-auto touch-pan-x' : 'overflow-x-auto snap-x'
              }`}
            >
              <motion.div
                animate={{
                  x: overscrollX,
                  scaleX: 1 + Math.abs(overscrollX) * 0.0018,
                  scaleY: 1 - Math.abs(overscrollX) * 0.0009,
                }}
                transition={
                  overscrollX === 0
                    ? { type: 'spring', stiffness: 320, damping: 20, mass: 0.72 }
                    : { duration: 0.04 }
                }
                style={{
                  transformOrigin: overscrollX >= 0 ? 'left center' : 'right center',
                }}
                className="flex w-max gap-3"
              >
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={visiblePills.map((p) => p.symbol)}
                    strategy={horizontalListSortingStrategy}
                  >
                    <AnimatePresence mode="popLayout">
                      {visiblePills.map((item, idx) => (
                        <SortableWatchlistPill
                          key={item.symbol}
                          item={item}
                          idx={idx}
                          isHero={heroAsset?.symbol === item.symbol}
                          editMode={editMode}
                          canDelete={watchlist.length > 1}
                          currency={currency}
                          fxRates={fxRates}
                          onDelete={onToggleWatchlist}
                          onPressStart={startLongPress}
                          onPressMove={moveLongPress}
                          onPressEnd={cancelLongPress}
                          onCardClick={(el) => {
                            if (longPressTriggeredRef.current) {
                              longPressTriggeredRef.current = false;
                              return;
                            }
                            if (editMode) return;
                            if (heroAsset?.symbol === item.symbol) {
                              const r = el.getBoundingClientRect();
                              onOpenDetail(item, {
                                left: r.left,
                                top: r.top,
                                width: r.width,
                                height: r.height,
                              });
                            } else {
                              onFocusHero(item);
                            }
                          }}
                        />
                      ))}
                    </AnimatePresence>
                  </SortableContext>
                </DndContext>

                {/* '+' Card — opens clean Search-to-Add box (no preset suggestions) */}
                <motion.button
                  layout
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={IOS_SPRING}
                  onClick={() => {
                    setEditMode(false);
                    setAddSearchOpen((v) => !v);
                    setAddSearchQuery('');
                  }}
                  className="overcast-pill-card shrink-0 w-[76px] h-[152px] snap-start rounded-[30px] flex flex-col items-center justify-center gap-1.5 cursor-pointer opacity-75 hover:opacity-100"
                >
                  <Plus className="h-5 w-5 text-[#F2D492]" />
                  <span
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    添加
                  </span>
                </motion.button>
              </motion.div>
            </div>
            {editMode && (
              <div className="px-4 pt-1 text-center text-[11px] font-medium text-[#F2D492]/90">
                按住任意卡片左右拖动排序 · 点击右上角 ✕ 删除
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
