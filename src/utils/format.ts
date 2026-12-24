import type { AssetCategory, SignalRating } from '../types/market';

export function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  if (value >= 1000) {
    return `$${value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (value >= 1) {
    return `$${value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    })}`;
  }
  return `$${value.toFixed(4)}`;
}

export function formatCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function signalStyle(rating: SignalRating): {
  bg: string;
  text: string;
  border: string;
  glow: string;
} {
  switch (rating) {
    case 'STRONG_BUY':
      return {
        bg: 'rgba(48, 209, 88, 0.16)',
        text: 'var(--signal-bull)',
        border: 'rgba(48, 209, 88, 0.34)',
        glow: 'rgba(48, 209, 88, 0.28)',
      };
    case 'BUY':
      return {
        bg: 'rgba(252, 126, 15, 0.16)',
        text: 'var(--accent-orange)',
        border: 'rgba(252, 126, 15, 0.36)',
        glow: 'rgba(252, 126, 15, 0.28)',
      };
    case 'HOLD':
      return {
        bg: 'rgba(255, 214, 10, 0.14)',
        text: 'var(--accent-gold)',
        border: 'rgba(255, 214, 10, 0.32)',
        glow: 'rgba(255, 214, 10, 0.22)',
      };
    case 'SELL':
      return {
        bg: 'rgba(255, 149, 0, 0.16)',
        text: '#FF9F0A',
        border: 'rgba(255, 159, 0, 0.34)',
        glow: 'rgba(255, 159, 0, 0.25)',
      };
    case 'STRONG_SELL':
      return {
        bg: 'rgba(255, 69, 58, 0.16)',
        text: 'var(--signal-bear)',
        border: 'rgba(255, 69, 58, 0.36)',
        glow: 'rgba(255, 69, 58, 0.28)',
      };
  }
}

/**
 * Distinct Overcast-style podcast-cover-like square artwork gradient per ticker
 */
const ARTWORK_GRADIENTS: Record<string, [string, string]> = {
  NVDA: ['#1D8F3B', '#0B3D1A'],
  AAPL: ['#4A4D57', '#1C1E24'],
  TSLA: ['#D92B2B', '#6E1018'],
  MSFT: ['#0A78E5', '#0B357A'],
  META: ['#0866FF', '#283696'],
  AMZN: ['#FC7E0F', '#8F3E00'],
  GOOGL: ['#2E7DF6', '#16526E'],
  AMD: ['#E63946', '#4A121F'],
  COIN: ['#0052FF', '#081D6B'],
  SPY: ['#2A6F97', '#0F2E47'],
  BTC: ['#F7931A', '#9A4800'],
  ETH: ['#627EEA', '#2A337A'],
  SOL: ['#9945FF', '#14F195'],
  BNB: ['#F0B90B', '#8A6300'],
  XRP: ['#23292F', '#0C4A6E'],
  SUI: ['#38BDF8', '#0C4A6E'],
  DOGE: ['#D9A62E', '#755309'],
  LINK: ['#2A5ADA', '#12276E'],
  AVAX: ['#E84142', '#731416'],
  AAVE: ['#B6509E', '#2EBAC6'],
};

export function assetArtworkGradient(
  displaySymbol: string,
  category: AssetCategory
): string {
  const pair = ARTWORK_GRADIENTS[displaySymbol];
  if (pair) {
    return `linear-gradient(145deg, ${pair[0]} 0%, ${pair[1]} 100%)`;
  }
  return category === 'stock'
    ? 'linear-gradient(145deg, #2563EB 0%, #1E293B 100%)'
    : 'linear-gradient(145deg, #FC7E0F 0%, #7C2D12 100%)';
}
