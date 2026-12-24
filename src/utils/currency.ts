export type CurrencyCode = 'USD' | 'CNY' | 'EUR' | 'HKD' | 'GBP' | 'JPY';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  badge: string;
  zhName: string;
  defaultRate: number;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'USD', symbol: '$', badge: '$', zhName: '美元', defaultRate: 1 },
  { code: 'CNY', symbol: '¥', badge: '¥', zhName: '人民币', defaultRate: 7.26 },
  { code: 'EUR', symbol: '€', badge: '€', zhName: '欧元', defaultRate: 0.92 },
  { code: 'HKD', symbol: 'HK$', badge: 'HK', zhName: '港币', defaultRate: 7.78 },
  { code: 'GBP', symbol: '£', badge: '£', zhName: '英镑', defaultRate: 0.79 },
  { code: 'JPY', symbol: '¥', badge: 'JP¥', zhName: '日元', defaultRate: 154.5 },
];

export const DEFAULT_FX_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  CNY: 7.26,
  EUR: 0.92,
  HKD: 7.78,
  GBP: 0.79,
  JPY: 154.5,
};

export function getCurrencyMeta(code: CurrencyCode): CurrencyMeta {
  return CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[0];
}

export function formatMoney(
  usdValue: number,
  currency: CurrencyCode = 'USD',
  rates: Record<CurrencyCode, number> = DEFAULT_FX_RATES
): string {
  if (!Number.isFinite(usdValue)) return `${getCurrencyMeta(currency).symbol}0.00`;
  const meta = getCurrencyMeta(currency);
  const rate = rates[currency] ?? meta.defaultRate;
  const v = usdValue * rate;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';

  if (currency === 'JPY') {
    if (abs >= 100) {
      return `${sign}${meta.symbol}${Math.round(abs).toLocaleString('en-US')}`;
    }
    return `${sign}${meta.symbol}${abs.toFixed(2)}`;
  }
  if (abs >= 1000) {
    return `${sign}${meta.symbol}${abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (abs >= 1) {
    return `${sign}${meta.symbol}${abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${sign}${meta.symbol}${abs.toFixed(4)}`;
}

export function formatHeroNumeral(
  usdValue: number,
  currency: CurrencyCode = 'USD',
  rates: Record<CurrencyCode, number> = DEFAULT_FX_RATES
): string {
  if (!Number.isFinite(usdValue)) return '--';
  const meta = getCurrencyMeta(currency);
  const rate = rates[currency] ?? meta.defaultRate;
  const v = usdValue * rate;

  if (v >= 100000) return Math.round(v).toLocaleString('en-US');
  if (v >= 10000) return Math.round(v).toLocaleString('en-US');
  if (v >= 1000) {
    return currency === 'JPY'
      ? Math.round(v).toLocaleString('en-US')
      : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  if (v >= 1) {
    return currency === 'JPY' ? Math.round(v).toString() : v.toFixed(2);
  }
  return v.toFixed(4);
}

export function formatCompactMoney(
  usdValue: number,
  currency: CurrencyCode = 'USD',
  rates: Record<CurrencyCode, number> = DEFAULT_FX_RATES
): string {
  const meta = getCurrencyMeta(currency);
  const rate = rates[currency] ?? meta.defaultRate;
  const v = usdValue * rate;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}${meta.symbol}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${meta.symbol}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${meta.symbol}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${meta.symbol}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${meta.symbol}${abs.toFixed(0)}`;
}
