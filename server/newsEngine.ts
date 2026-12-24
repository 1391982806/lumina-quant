import type { AssetSummary, LLMConfig, NewsAIConfig } from '../src/types/market.ts';
import { DEFAULT_NEWS_AI_CONFIG } from '../src/types/market.ts';

export interface NewsItem {
  id: string;
  symbol: string;
  displaySymbol: string;
  zhName: string;
  category: 'stock' | 'crypto';
  title: string;
  source: string;
  sourceTier: 'S' | 'A' | 'B';
  publishedAt: string;
  url: string;
  relevanceScore: number; // 0-100
  eventType:
    | '财报/指引'
    | '机构/评级'
    | 'ETF/资金流'
    | '监管/宏观'
    | '链上/生态'
    | '产品/合作'
    | '市场动态';
  corroborationCount: number;
  evaluatedBy: string; // e.g. 'deepseek-chat' or '本地量化引擎'
  isCustomAIEvaluated: boolean;
  aiVerdict: {
    sentiment: 'STRONG_BULL' | 'BULL' | 'NEUTRAL' | 'BEAR' | 'STRONG_BEAR';
    label: string;
    score: number; // -100 to +100
    horizon: '短线催化' | '中线逻辑' | '情绪扰动';
    pricedInHint: string;
    background: string;
    analysis: string;
    communityView: string;
  };
}

interface RawNewsCandidate {
  title: string;
  link: string;
  pubDate: string;
  source: string;
  sourceTier: 'S' | 'A' | 'B';
  primaryTickerBoost: number; // +25 if Yahoo relatedTickers[0] or dedicated feed
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const rawNewsCache = new Map<string, CacheEntry<RawNewsCandidate[]>>();
const cryptoFeedCache = new Map<string, CacheEntry<RawNewsCandidate[]>>();
const llmVerdictCache = new Map<
  string,
  CacheEntry<{ keep: boolean; item?: NewsItem }>
>();
const llmBriefCache = new Map<string, CacheEntry<string>>();

function quickHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const TIER_A_SOURCES = [
  'reuters',
  'bloomberg',
  'wsj',
  'wall street journal',
  'cnbc',
  'financial times',
  'barron',
  'coindesk',
  'the block',
  'cointelegraph',
  'decrypt',
  'dl news',
  'blockworks',
  'sec.gov',
  'binance',
  'coinbase',
];

const CLICKBAIT_BLACKLIST = [
  'stocks to buy',
  'cryptos to buy',
  'coins to buy',
  'should you buy',
  'price prediction',
  'will it reach',
  'millionaire',
  'motley fool',
  'zacks',
  'stock market today',
  'what happened today',
  'top 3 ',
  'top 5 ',
  'top 10 ',
  'best stocks',
  'best crypto',
  'is it too late',
  '暴涨10倍',
  '百倍币',
  '财富自由',
  '值得买吗',
  '盘点',
];

const BULL_WORDS = [
  'surge', 'rally', 'beat', 'record', 'upgrade', 'approve', 'approval', 'etf', 'inflow',
  'growth', 'partnership', 'launch', 'breakout', 'buy', 'bull', 'soar', 'gain', 'profit',
  'adoption', 'accumulate', 'institutional', 'demand', 'strong', 'raise', 'target', 'buyback',
  '大涨', '突破', '利好', '增持', '净流入', '超预期', '新高', '合作', '上调', '获批', '回购',
];

const BEAR_WORDS = [
  'drop', 'plunge', 'fall', 'miss', 'downgrade', 'lawsuit', 'hack', 'exploit', 'breach',
  'outflow', 'ban', 'tariff', 'warning', 'cut', 'layoff', 'selloff', 'crash', 'bear',
  'decline', 'risk', 'probe', 'fine', 'delay', 'weak', 'loss', 'liquidation', 'subpoena', 'sec sues',
  '暴跌', '利空', '减持', '流出', '调查', '风险', '下调', '亏损', '爆仓', '禁令', '黑客', '诉讼',
];

function classifySourceTier(source: string): 'S' | 'A' | 'B' {
  const lower = source.toLowerCase();
  if (lower.includes('sec') || lower.includes('edgar') || lower.includes('binance official')) {
    return 'S';
  }
  if (TIER_A_SOURCES.some((s) => lower.includes(s))) return 'A';
  return 'B';
}

function classifyEventType(title: string): NewsItem['eventType'] {
  const lower = title.toLowerCase();
  if (
    /earnings|revenue|eps|guidance|quarter|q1|q2|q3|q4|财报|业绩|指引|营收/.test(lower)
  ) {
    return '财报/指引';
  }
  if (/etf|inflow|outflow|blackrock|fidelity|grayscale|资金流|净流入|净流出/.test(lower)) {
    return 'ETF/资金流';
  }
  if (
    /upgrade|downgrade|price target|analyst|13f|morgan|goldman|jpmorgan|rating|目标价|评级|增持|减持/.test(
      lower
    )
  ) {
    return '机构/评级';
  }
  if (/sec|fed|fomc|cpi|tariff|lawsuit|antitrust|regulation|ban|probe|监管|美联储|关税|诉讼|调查/.test(lower)) {
    return '监管/宏观';
  }
  if (/whale|mainnet|upgrade|fork|unlock|hack|exploit|staking|defi|tvl|burn|巨鲸|主网|解锁|黑客|质押|链上/.test(lower)) {
    return '链上/生态';
  }
  if (/partner|launch|acquire|acquisition|deal|chip|blackwell|model|ai |合作|收购|发布|新品/.test(lower)) {
    return '产品/合作';
  }
  return '市场动态';
}

function scoreRelevance(
  cand: RawNewsCandidate,
  asset: AssetSummary,
  cfg: NewsAIConfig
): { score: number; blocked: boolean } {
  const lower = cand.title.toLowerCase();

  // Hard clickbait / user-blocked keyword filter
  const allBlocked = [...CLICKBAIT_BLACKLIST, ...(cfg.blockedKeywords ?? [])]
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  for (const bad of allBlocked) {
    if (lower.includes(bad)) {
      return { score: 0, blocked: true };
    }
  }

  let score = 38 + cand.primaryTickerBoost;
  const symLower = asset.displaySymbol.toLowerCase();
  const zhLower = asset.zhName.toLowerCase();
  const baseName = asset.name.split(/[\s,./]+/)[0]?.toLowerCase() ?? '';

  // Primary subject check: appears in first 40% of title => huge relevance boost
  const head = lower.slice(0, Math.max(28, Math.floor(lower.length * 0.45)));
  const symRegex = new RegExp(`(^|[^a-z0-9])${symLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
  const inHead =
    symRegex.test(head) ||
    (zhLower.length >= 2 && head.includes(zhLower)) ||
    (baseName.length >= 4 && head.includes(baseName));
  const inFull =
    symRegex.test(lower) ||
    (zhLower.length >= 2 && lower.includes(zhLower)) ||
    (baseName.length >= 4 && lower.includes(baseName));

  if (inHead) score += 28;
  else if (inFull) score += 14;
  else score -= 24;

  // Authority bonus
  if (cand.sourceTier === 'S') score += 18;
  else if (cand.sourceTier === 'A') score += 12;

  // Hard-catalyst event bonus
  const eventType = classifyEventType(cand.title);
  if (eventType !== '市场动态') score += 12;

  // Focus topics bonus from user / AI config
  for (const topic of cfg.focusTopics ?? []) {
    const t = topic.trim().toLowerCase();
    if (t && (lower.includes(t) || eventType.toLowerCase().includes(t))) {
      score += 10;
      break;
    }
  }

  // Freshness decay (older than 4 days loses points)
  const ageHours = Math.max(0, (Date.now() - new Date(cand.pubDate).getTime()) / 3_600_000);
  if (ageHours <= 12) score += 6;
  else if (ageHours > 96) score -= 12;

  return { score: Math.max(0, Math.min(99, Math.round(score))), blocked: false };
}

function titleFingerprint(title: string): string {
  return title
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 7)
    .join(' ');
}

function deduplicateCandidates(cands: RawNewsCandidate[]): Array<RawNewsCandidate & { corroborationCount: number }> {
  const tierRank = { S: 3, A: 2, B: 1 };
  const groups: Array<RawNewsCandidate & { corroborationCount: number; tokens: Set<string> }> = [];

  for (const c of cands) {
    const fp = titleFingerprint(c.title);
    const tokens = new Set(fp.split(' ').filter(Boolean));
    let matched = false;

    for (const g of groups) {
      let overlap = 0;
      for (const tok of tokens) {
        if (g.tokens.has(tok)) overlap++;
      }
      const denom = Math.max(1, Math.min(tokens.size, g.tokens.size));
      if (overlap / denom >= 0.55) {
        g.corroborationCount += 1;
        // Keep higher-authority source
        if (tierRank[c.sourceTier] > tierRank[g.sourceTier]) {
          g.title = c.title;
          g.link = c.link;
          g.source = c.source;
          g.sourceTier = c.sourceTier;
        }
        matched = true;
        break;
      }
    }

    if (!matched) {
      groups.push({ ...c, corroborationCount: 1, tokens });
    }
  }

  return groups.map(({ tokens: _t, ...rest }) => rest);
}

function evaluateNewsLocally(
  title: string,
  eventType: NewsItem['eventType'],
  asset: AssetSummary
): NewsItem['aiVerdict'] {
  const lower = title.toLowerCase();
  let hitsBull = 0;
  let hitsBear = 0;
  for (const w of BULL_WORDS) if (lower.includes(w)) hitsBull++;
  for (const w of BEAR_WORDS) if (lower.includes(w)) hitsBear++;

  const rawDelta = (hitsBull - hitsBear) * 26 + Math.round(asset.changePercent24h * 3);
  const score = Math.max(-92, Math.min(92, rawDelta));

  let sentiment: NewsItem['aiVerdict']['sentiment'] = 'NEUTRAL';
  let label = '中性观察';
  if (score >= 42) {
    sentiment = 'STRONG_BULL';
    label = '重大利好';
  } else if (score >= 15) {
    sentiment = 'BULL';
    label = '温和利好';
  } else if (score <= -42) {
    sentiment = 'STRONG_BEAR';
    label = '重大利空';
  } else if (score <= -15) {
    sentiment = 'BEAR';
    label = '温和利空';
  }

  const horizon: NewsItem['aiVerdict']['horizon'] =
    eventType === '财报/指引' || eventType === '监管/宏观' || eventType === '机构/评级'
      ? '中线逻辑'
      : Math.abs(score) >= 30
        ? '短线催化'
        : '情绪扰动';

  let pricedInHint = '常规跟踪';
  if (score >= 15 && asset.changePercent24h >= 4.5) {
    pricedInHint = '警惕利好兑现';
  } else if (score >= 15 && asset.changePercent24h <= 1.2) {
    pricedInHint = '潜在预期差';
  } else if (score <= -15 && asset.changePercent24h <= -4.5) {
    pricedInHint = '恐慌释放中';
  } else if (score <= -15 && asset.changePercent24h >= 0) {
    pricedInHint = '滞后补跌风险';
  }

  let analysis = '';
  if (sentiment === 'STRONG_BULL' || sentiment === 'BULL') {
    analysis = `【${eventType}】强化 ${asset.zhName} (${asset.displaySymbol}) 买方预期；当前 24h ${asset.changePercent24h >= 0 ? '+' : ''}${asset.changePercent24h.toFixed(2)}%，${pricedInHint === '警惕利好兑现' ? '短线涨幅已部分透支，勿盲目追高，等回踩均线再看' : '价格尚未完全反映催化，可关注放量右侧确认'}。`;
  } else if (sentiment === 'STRONG_BEAR' || sentiment === 'BEAR') {
    analysis = `【${eventType}】对 ${asset.zhName} (${asset.displaySymbol}) 形成压制，结合当前波动率 ${asset.iv30d.toFixed(1)}%，${pricedInHint === '滞后补跌风险' ? '盘面尚未充分定价利空，注意防范补跌与止损保护' : '短期抛压偏重，等待量能企稳后再评估左侧机会'}。`;
  } else {
    analysis = `【${eventType}】增量边际变化中性，对 ${asset.zhName} (${asset.displaySymbol}) 主趋势改变有限，短期仍以技术面筹码区间为主导。`;
  }

  const background =
    asset.category === 'stock'
      ? `${asset.zhName} (${asset.displaySymbol}) 处于 ${asset.sector} 核心赛道，当前 30D 隐含波动率 ${asset.iv30d.toFixed(1)}%，市场对【${eventType}】类边际变化高度敏感。`
      : `${asset.zhName} (${asset.displaySymbol}) 当前 24h 涨跌 ${asset.changePercent24h >= 0 ? '+' : ''}${asset.changePercent24h.toFixed(2)}%，【${eventType}】进展直接牵动链上资金与衍生品情绪。`;

  const communityView =
    sentiment === 'STRONG_BULL' || sentiment === 'BULL'
      ? `多头资金认可催化逻辑，但海外社区（Reddit / 专业媒体）对短期追高盈亏比存在分歧，偏稳健资金倾向等回踩确认。`
      : sentiment === 'STRONG_BEAR' || sentiment === 'BEAR'
        ? `市场避险情绪升温，空头聚焦风险扩散，但部分左侧交易者关注超跌后是否出现流动性错杀机会。`
        : `海外与机构讨论整体偏冷静，普遍认为该事件暂不足以改变中线主趋势，观望情绪占主导。`;

  return { sentiment, label, score, horizon, pricedInHint, background, analysis, communityView };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function parseRssItems(
  xml: string,
  defaultSource: string,
  limit = 12
): RawNewsCandidate[] {
  const items: RawNewsCandidate[] = [];
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const titleM = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkM = block.match(/<link>([\s\S]*?)<\/link>/i);
    const dateM = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const srcM = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    if (titleM?.[1]) {
      const rawTitle = decodeXmlEntities(titleM[1]).replace(/\s+-\s+[^-]+$/, '').trim();
      const source = srcM?.[1] ? decodeXmlEntities(srcM[1]) : defaultSource;
      items.push({
        title: rawTitle,
        link: decodeXmlEntities(linkM?.[1] ?? '#'),
        pubDate: dateM?.[1] ? new Date(dateM[1]).toISOString() : new Date().toISOString(),
        source,
        sourceTier: classifySourceTier(source),
        primaryTickerBoost: 0,
      });
    }
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchYahooTickerNews(asset: AssetSummary): Promise<RawNewsCandidate[]> {
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(asset.displaySymbol)}&quotesCount=0&newsCount=8`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        news?: Array<{
          title?: string;
          link?: string;
          publisher?: string;
          providerPublishTime?: number;
          relatedTickers?: string[];
        }>;
      };
      const out: RawNewsCandidate[] = [];
      for (const n of json.news ?? []) {
        if (!n.title) continue;
        const related = (n.relatedTickers ?? []).map((s) => s.toUpperCase());
        const idx = related.indexOf(asset.displaySymbol.toUpperCase());
        // Only keep if directly tagged or explicitly mentioned
        if (related.length > 0 && idx === -1 && !n.title.toUpperCase().includes(asset.displaySymbol)) {
          continue;
        }
        const source = n.publisher ?? 'Yahoo Finance';
        out.push({
          title: n.title.trim(),
          link: n.link ?? '#',
          pubDate: n.providerPublishTime
            ? new Date(n.providerPublishTime * 1000).toISOString()
            : new Date().toISOString(),
          source,
          sourceTier: classifySourceTier(source),
          primaryTickerBoost: idx === 0 ? 24 : idx === 1 ? 14 : 6,
        });
      }
      return out;
    } finally {
      clearTimeout(t);
    }
  } catch {
    return [];
  }
}

async function fetchGlobalCryptoWireFeeds(): Promise<RawNewsCandidate[]> {
  const cached = cryptoFeedCache.get('global-crypto-feeds');
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const feeds = [
    { url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', source: 'CoinDesk' },
    { url: 'https://cointelegraph.com/rss', source: 'Cointelegraph' },
    { url: 'https://decrypt.co/feed', source: 'Decrypt' },
  ];

  const settled = await Promise.allSettled(
    feeds.map(async (f) => {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(f.url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LuminaQuant/1.0)' },
        });
        if (!res.ok) return [];
        const xml = await res.text();
        return parseRssItems(xml, f.source, 16);
      } finally {
        clearTimeout(id);
      }
    })
  );

  const all: RawNewsCandidate[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') all.push(...s.value);
  }
  cryptoFeedCache.set('global-crypto-feeds', { data: all, expiresAt: Date.now() + 180_000 });
  return all;
}

async function fetchFocusedGoogleRss(asset: AssetSummary): Promise<RawNewsCandidate[]> {
  const query =
    asset.category === 'stock'
      ? `"${asset.displaySymbol}" (earnings OR guidance OR analyst OR SEC OR revenue OR chip OR AI) when:4d`
      : `"${asset.displaySymbol}" OR "${asset.name.split(' ')[0]}" (ETF OR SEC OR whale OR upgrade OR inflow OR hack OR Binance) when:4d`;
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(rssUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItems(xml, 'Global Financial Wire', 6);
  } catch {
    return [];
  } finally {
    clearTimeout(id);
  }
}

async function fetchHackerNewsForAsset(asset: AssetSummary): Promise<RawNewsCandidate[]> {
  try {
    const q = asset.category === 'stock' ? asset.name.split(/[\s,]+/)[0] || asset.displaySymbol : asset.name.split(/[\s/]+/)[0] || asset.displaySymbol;
    if (q.length < 3) return [];
    const sinceSec = Math.floor(Date.now() / 1000) - 7 * 86400;
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&numericFilters=points>25,created_at_i>${sinceSec}&hitsPerPage=4`;
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 3200);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        hits?: Array<{
          title?: string;
          url?: string;
          objectID?: string;
          points?: number;
          num_comments?: number;
          created_at?: string;
        }>;
      };
      return (json.hits ?? [])
        .filter((h) => Boolean(h.title))
        .map((h) => ({
          title: `${h.title!.trim()} (${h.points ?? 0}↑ · ${h.num_comments ?? 0}评)`,
          link: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          pubDate: h.created_at ?? new Date().toISOString(),
          source: 'Hacker News 社区',
          sourceTier: 'A' as const,
          primaryTickerBoost: 10,
        }));
    } finally {
      clearTimeout(id);
    }
  } catch {
    return [];
  }
}

async function fetchRedditCommunityForAsset(asset: AssetSummary): Promise<RawNewsCandidate[]> {
  try {
    const subs =
      asset.category === 'stock'
        ? 'stocks+investing+wallstreetbets'
        : 'CryptoCurrency+Bitcoin+ethereum';
    const q = asset.displaySymbol;
    const url = `https://www.reddit.com/r/${subs}/search.rss?q=${encodeURIComponent(q)}&restrict_sr=1&sort=top&t=week&limit=4`;
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 3200);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'LuminaQuantBot/1.0 (+https://github.com/1391982806/lumina-quant)' },
      });
      if (!res.ok) return [];
      const xml = await res.text();
      // Reddit returns Atom <entry> elements
      const entries = xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi);
      const out: RawNewsCandidate[] = [];
      for (const m of entries) {
        const block = m[1];
        const titleM = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const linkM = block.match(/<link[^>]*href="([^"]+)"/i);
        const dateM = block.match(/<updated>([\s\S]*?)<\/updated>/i);
        if (titleM?.[1]) {
          out.push({
            title: decodeXmlEntities(titleM[1]),
            link: decodeXmlEntities(linkM?.[1] ?? '#'),
            pubDate: dateM?.[1] ? new Date(dateM[1]).toISOString() : new Date().toISOString(),
            source: asset.category === 'stock' ? 'Reddit 美股社区' : 'Reddit 加密社区',
            sourceTier: 'B' as const,
            primaryTickerBoost: 8,
          });
        }
        if (out.length >= 3) break;
      }
      return out;
    } finally {
      clearTimeout(id);
    }
  } catch {
    return [];
  }
}

async function gatherRawCandidatesForAsset(
  asset: AssetSummary,
  cryptoWire: RawNewsCandidate[]
): Promise<RawNewsCandidate[]> {
  const cached = rawNewsCache.get(asset.symbol);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const list: RawNewsCandidate[] = [];

  if (asset.category === 'stock') {
    const [yf, grss, hn, reddit] = await Promise.all([
      fetchYahooTickerNews(asset),
      fetchFocusedGoogleRss(asset),
      fetchHackerNewsForAsset(asset),
      fetchRedditCommunityForAsset(asset),
    ]);
    list.push(...yf, ...grss, ...hn, ...reddit);
  } else {
    const symLower = asset.displaySymbol.toLowerCase();
    const baseName = asset.name.split(/[\s/]+/)[0]?.toLowerCase() ?? '';
    const symRegex = new RegExp(`(^|[^a-z0-9])${symLower}([^a-z0-9]|$)`, 'i');
    const matchedWire = cryptoWire
      .filter((c) => {
        const l = c.title.toLowerCase();
        return symRegex.test(l) || (baseName.length >= 4 && l.includes(baseName));
      })
      .map((c) => ({ ...c, primaryTickerBoost: 18 }));

    const [grss, hn, reddit] = await Promise.all([
      fetchFocusedGoogleRss(asset),
      fetchHackerNewsForAsset(asset),
      fetchRedditCommunityForAsset(asset),
    ]);
    list.push(...matchedWire, ...grss, ...hn, ...reddit);
  }

  rawNewsCache.set(asset.symbol, { data: list, expiresAt: Date.now() + 120_000 });
  return list;
}

/**
 * Incremental BYOK LLM evaluation:
 * - Reuses cached AI verdicts (30 min TTL) for already-evaluated (symbol + title + prompt + model) pairs (0 tokens, 0ms).
 * - Sends ONLY newly discovered headlines to the user's bound AI; re-evaluates all automatically whenever prompt/rules change.
 */
async function evaluateBatchWithBoundLLM(
  items: NewsItem[],
  assetsBySym: Map<string, AssetSummary>,
  llmConfig: LLMConfig,
  newsConfig: NewsAIConfig
): Promise<{ items: NewsItem[]; usedCustomAI: boolean; aiSummaryNote?: string; warning?: string }> {
  if (!llmConfig?.enabled || !llmConfig.apiKey || !llmConfig.baseUrl || items.length === 0) {
    return { items, usedCustomAI: false };
  }

  const now = Date.now();
  const promptSig = quickHash(
    JSON.stringify({
      m: llmConfig.model || 'deepseek-chat',
      p: newsConfig.systemPrompt,
      r: newsConfig.minRelevance,
      h: newsConfig.onlyHighImpact,
      b: newsConfig.blockedKeywords,
      t: newsConfig.focusTopics,
    })
  );

  const targetSlice = items.slice(0, 14);
  const cachedKept: NewsItem[] = [];
  const uncached: NewsItem[] = [];

  for (const it of targetSlice) {
    const cacheKey = `${promptSig}:${it.symbol}:${quickHash(it.title)}`;
    const hit = llmVerdictCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      if (hit.data.keep && hit.data.item) {
        cachedKept.push(hit.data.item);
      }
    } else {
      uncached.push(it);
    }
  }

  // Zero-token fast path: every headline was already evaluated under the current prompt & model
  if (uncached.length === 0) {
    const cachedBrief = llmBriefCache.get(promptSig);
    return {
      items: cachedKept.length > 0 ? cachedKept : items.slice(0, 6),
      usedCustomAI: true,
      aiSummaryNote:
        cachedBrief && cachedBrief.expiresAt > now
          ? `${cachedBrief.data}（增量缓存复用，0 Token 消耗）`
          : `已复用 ${cachedKept.length} 条绑定 AI 评判缓存（本次无新增新闻，0 Token 消耗）`,
    };
  }

  const compactInput = uncached.map((it, idx) => {
    const a = assetsBySym.get(it.symbol);
    return {
      idx,
      symbol: it.displaySymbol,
      zhName: it.zhName,
      price: a?.price,
      chg24h: a ? `${a.changePercent24h >= 0 ? '+' : ''}${a.changePercent24h}%` : 'N/A',
      source: `${it.source}(${it.sourceTier}级)`,
      title: it.title,
    };
  });

  const systemPrompt = `${newsConfig.systemPrompt || DEFAULT_NEWS_AI_CONFIG.systemPrompt}

额外筛选规则：
- 最低强相关分门槛：${newsConfig.minRelevance}
- 仅保留硬核催化事件：${newsConfig.onlyHighImpact ? '是' : '否'}
- 重点关注主题：${(newsConfig.focusTopics ?? []).join('、') || '无限制'}
- 屏蔽关键词：${(newsConfig.blockedKeywords ?? []).join('、') || '无'}

你必须严格输出一个合法的 JSON 对象（不要输出任何 Markdown 代码块以外的多余说明），格式如下：
{
  "brief": "一句话总结当前自选池整体消息面主线（不超过45字）",
  "results": [
    {
      "idx": 0,
      "keep": true,
      "relevanceScore": 88,
      "eventType": "财报/指引",
      "sentiment": "BULL",
      "label": "温和利好",
      "score": 38,
      "horizon": "中线逻辑",
      "pricedInHint": "潜在预期差",
      "background": "不超过40字的事件背景补充",
      "analysis": "不超过55字的中文多空影响与风控提醒",
      "communityView": "不超过40字的市场/社区主流观点分歧"
    }
  ]
}
其中 sentiment 仅限 STRONG_BULL/BULL/NEUTRAL/BEAR/STRONG_BEAR，eventType 仅限 财报/指引|机构/评级|ETF/资金流|监管/宏观|链上/生态|产品/合作|市场动态，horizon 仅限 短线催化|中线逻辑|情绪扰动。如果某条新闻是无营养水文或与标的弱相关，将 keep 设为 false。`;

  const endpoint = `${llmConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${llmConfig.apiKey}`,
      },
      body: JSON.stringify({
        model: llmConfig.model || 'deepseek-chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify(compactInput) },
        ],
        temperature: 0.2,
        max_tokens: 1800,
      }),
    });

    if (!res.ok) {
      return {
        items,
        usedCustomAI: false,
        warning: `绑定 AI 接口返回 HTTP ${res.status}，已自动回退本地量化评判`,
      };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json?.choices?.[0]?.message?.content?.trim() ?? '';
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return {
        items,
        usedCustomAI: false,
        warning: '绑定 AI 返回格式非标准 JSON，已回退本地评判',
      };
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      brief?: string;
      results?: Array<{
        idx: number;
        keep?: boolean;
        relevanceScore?: number;
        eventType?: NewsItem['eventType'];
        sentiment?: NewsItem['aiVerdict']['sentiment'];
        label?: string;
        score?: number;
        horizon?: NewsItem['aiVerdict']['horizon'];
        pricedInHint?: string;
        background?: string;
        analysis?: string;
        communityView?: string;
      }>;
    };

    const byIdx = new Map((parsed.results ?? []).map((r) => [r.idx, r]));
    const newlyKept: NewsItem[] = [];
    const cacheExpires = Date.now() + 30 * 60_000;

    // Prevent unbounded memory growth on long-running VPS
    if (llmVerdictCache.size > 500) {
      for (const [k, v] of llmVerdictCache.entries()) {
        if (v.expiresAt <= Date.now()) llmVerdictCache.delete(k);
      }
    }

    for (let i = 0; i < uncached.length; i++) {
      const orig = uncached[i];
      const cacheKey = `${promptSig}:${orig.symbol}:${quickHash(orig.title)}`;
      const ai = byIdx.get(i);
      if (ai && ai.keep === false) {
        llmVerdictCache.set(cacheKey, { data: { keep: false }, expiresAt: cacheExpires });
        continue;
      }
      const nextItem: NewsItem = ai
        ? {
            ...orig,
            relevanceScore:
              typeof ai.relevanceScore === 'number'
                ? Math.max(0, Math.min(100, Math.round(ai.relevanceScore)))
                : orig.relevanceScore,
            eventType: ai.eventType ?? orig.eventType,
            evaluatedBy: llmConfig.model || '自定义 AI',
            isCustomAIEvaluated: true,
            aiVerdict: {
              sentiment: ai.sentiment ?? orig.aiVerdict.sentiment,
              label: ai.label ?? orig.aiVerdict.label,
              score:
                typeof ai.score === 'number'
                  ? Math.max(-100, Math.min(100, Math.round(ai.score)))
                  : orig.aiVerdict.score,
              horizon: ai.horizon ?? orig.aiVerdict.horizon,
              pricedInHint: ai.pricedInHint ?? orig.aiVerdict.pricedInHint,
              background: ai.background ?? orig.aiVerdict.background,
              analysis: ai.analysis ?? orig.aiVerdict.analysis,
              communityView: ai.communityView ?? orig.aiVerdict.communityView,
            },
          }
        : orig;
      llmVerdictCache.set(cacheKey, {
        data: { keep: true, item: nextItem },
        expiresAt: cacheExpires,
      });
      newlyKept.push(nextItem);
    }

    if (parsed.brief) {
      llmBriefCache.set(promptSig, { data: parsed.brief, expiresAt: cacheExpires });
    }

    const merged = [...newlyKept, ...cachedKept].sort(
      (a, b) =>
        b.relevanceScore * 0.6 +
        new Date(b.publishedAt).getTime() / 1e11 -
        (a.relevanceScore * 0.6 + new Date(a.publishedAt).getTime() / 1e11)
    );

    const cacheHint =
      cachedKept.length > 0
        ? `（复用 ${cachedKept.length} 条缓存，增量新评 ${uncached.length} 条）`
        : '';

    return {
      items: merged.length > 0 ? merged : items.slice(0, 6),
      usedCustomAI: true,
      aiSummaryNote: parsed.brief ? `${parsed.brief}${cacheHint}` : cacheHint || undefined,
    };
  } catch {
    return {
      items,
      usedCustomAI: false,
      warning: '绑定 AI 请求超时或网络异常，已自动回退本地量化评判',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getWatchlistNews(
  assets: AssetSummary[],
  options?: {
    newsConfig?: Partial<NewsAIConfig>;
    llmConfig?: LLMConfig;
  }
): Promise<{
  items: NewsItem[];
  filteredOutCount: number;
  usedCustomAI: boolean;
  aiSummaryNote?: string;
  aiWarning?: string;
}> {
  const cfg: NewsAIConfig = {
    ...DEFAULT_NEWS_AI_CONFIG,
    ...(options?.newsConfig ?? {}),
  };

  // Optional symbol focus filter set by user or AI chat
  const focusSymSet = new Set((cfg.focusSymbols ?? []).map((s) => s.toUpperCase()));
  const activeAssets =
    focusSymSet.size > 0
      ? assets.filter(
          (a) => focusSymSet.has(a.symbol) || focusSymSet.has(a.displaySymbol)
        )
      : assets;
  const pool = activeAssets.length > 0 ? activeAssets : assets;

  const hasCrypto = pool.some((a) => a.category === 'crypto');
  const cryptoWire = hasCrypto ? await fetchGlobalCryptoWireFeeds() : [];

  const perAssetRaw = await Promise.all(
    pool.map(async (asset) => ({
      asset,
      raw: await gatherRawCandidatesForAsset(asset, cryptoWire),
    }))
  );

  let filteredOutCount = 0;
  const curated: NewsItem[] = [];

  for (const { asset, raw } of perAssetRaw) {
    const deduped = deduplicateCandidates(raw);
    const scored = deduped
      .map((cand) => {
        const { score, blocked } = scoreRelevance(cand, asset, cfg);
        const eventType = classifyEventType(cand.title);
        return { cand, score, blocked, eventType };
      })
      .filter((x) => {
        if (x.blocked) {
          filteredOutCount++;
          return false;
        }
        if (x.score < cfg.minRelevance) {
          filteredOutCount++;
          return false;
        }
        if (cfg.onlyHighImpact && x.eventType === '市场动态' && x.score < cfg.minRelevance + 12) {
          filteredOutCount++;
          return false;
        }
        return true;
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    for (let idx = 0; idx < scored.length; idx++) {
      const { cand, score, eventType } = scored[idx];
      curated.push({
        id: `${asset.symbol}-${idx}-${cand.title.slice(0, 14)}`,
        symbol: asset.symbol,
        displaySymbol: asset.displaySymbol,
        zhName: asset.zhName,
        category: asset.category,
        title: cand.title,
        source: cand.source,
        sourceTier: cand.sourceTier,
        publishedAt: cand.pubDate,
        url: cand.link,
        relevanceScore: score,
        eventType,
        corroborationCount: cand.corroborationCount,
        evaluatedBy: '本地量化引擎',
        isCustomAIEvaluated: false,
        aiVerdict: evaluateNewsLocally(cand.title, eventType, asset),
      });
    }
  }

  curated.sort(
    (a, b) =>
      b.relevanceScore * 0.6 +
      new Date(b.publishedAt).getTime() / 1e11 -
      (a.relevanceScore * 0.6 + new Date(a.publishedAt).getTime() / 1e11)
  );

  const assetsBySym = new Map(pool.map((a) => [a.symbol, a]));

  // If the user has bound their own AI API Key, let THEIR AI evaluate & filter the clean batch!
  if (options?.llmConfig?.enabled && options.llmConfig.apiKey && options.llmConfig.baseUrl) {
    const llmRes = await evaluateBatchWithBoundLLM(
      curated,
      assetsBySym,
      options.llmConfig,
      cfg
    );
    return {
      items: llmRes.items,
      filteredOutCount: filteredOutCount + Math.max(0, curated.length - llmRes.items.length),
      usedCustomAI: llmRes.usedCustomAI,
      aiSummaryNote: llmRes.aiSummaryNote,
      aiWarning: llmRes.warning,
    };
  }

  return {
    items: curated,
    filteredOutCount,
    usedCustomAI: false,
  };
}

/**
 * Parse natural-language news curation commands inside AI Chat (works even without external LLM key!).
 */
export function parseLocalNewsConfigCommand(
  userMessage: string,
  allAssets: AssetSummary[],
  currentCfg: NewsAIConfig
): { patch: Partial<NewsAIConfig>; summary: string } | null {
  const msg = userMessage.trim();
  const wantsNewsEdit =
    /(消息面|新闻|资讯|情报)/.test(msg) &&
    /(修改|改|筛选|过滤|屏蔽|只看|聚焦|提示词|规则|严格|宽松|恢复|重置|去掉)/.test(msg);
  if (!wantsNewsEdit) return null;

  if (/(恢复默认|重置)/.test(msg)) {
    return {
      patch: { ...DEFAULT_NEWS_AI_CONFIG, lastUpdatedBy: 'ai', lastActionNote: '已恢复默认消息面筛选规则' },
      summary: '已将消息面提示词与筛选规则恢复为默认配置。',
    };
  }

  const patch: Partial<NewsAIConfig> = { lastUpdatedBy: 'ai' };
  const notes: string[] = [];

  // Extract focus topics
  const topicMap: Array<[RegExp, string]> = [
    [/财报|业绩|指引/, '财报/指引'],
    [/etf|资金流|净流入/, 'ETF/资金流'],
    [/sec|监管|美联储|宏观/, '监管/宏观'],
    [/评级|目标价|机构|13f/i, '机构/评级'],
    [/链上|巨鲸|主网|升级|解锁/, '链上/生态'],
    [/合作|新品|芯片/, '产品/合作'],
  ];
  const matchedTopics = topicMap
    .filter(([re]) => re.test(msg))
    .map(([, label]) => label);
  if (matchedTopics.length > 0) {
    patch.focusTopics = matchedTopics;
    patch.onlyHighImpact = true;
    notes.push(`聚焦主题：${matchedTopics.join('、')}`);
  }

  // Extract blocked keywords (e.g. "屏蔽预测、Meme")
  const blockMatch = msg.match(/(?:屏蔽|过滤掉?|不要看|去掉)([^，。,；;\n]{1,28})/);
  if (blockMatch?.[1]) {
    const extras = blockMatch[1]
      .replace(/类?的?(?:新闻|水文|消息|资讯)/g, '')
      .split(/[、,，\s和与]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 16);
    if (extras.length > 0) {
      patch.blockedKeywords = Array.from(
        new Set([...(currentCfg.blockedKeywords ?? []), ...extras])
      );
      notes.push(`新增屏蔽词：${extras.join('、')}`);
    }
  }

  // Strictness
  if (/严格|高相关|只要重磅|宁缺毋滥/.test(msg)) {
    patch.minRelevance = 78;
    patch.onlyHighImpact = true;
    notes.push('相关度门槛提高至 78%');
  } else if (/宽松|多看|放宽/.test(msg)) {
    patch.minRelevance = 50;
    patch.onlyHighImpact = false;
    notes.push('相关度门槛放宽至 50%');
  }

  // Focus specific symbols if "只看 XXX"
  if (/只看|仅看|聚焦/.test(msg)) {
    const upper = msg.toUpperCase();
    const syms = allAssets
      .filter((a) => upper.includes(a.displaySymbol) || msg.includes(a.zhName))
      .map((a) => a.symbol);
    if (syms.length > 0) {
      patch.focusSymbols = syms;
      notes.push(`限定标的：${syms.join(', ')}`);
    }
  } else if (/全部自选|所有标的/.test(msg)) {
    patch.focusSymbols = [];
    notes.push('恢复追踪全部自选标的');
  }

  // Update system prompt directly if user gave analytical preference
  if (/提示词|重点关注|评判时|分析风格|做空|风险|泡沫|短线|长线/.test(msg)) {
    patch.systemPrompt = `${currentCfg.systemPrompt}\n用户最新指令：${msg}`;
    notes.push('已将你的偏好写入消息面 AI 任务提示词');
  }

  if (notes.length === 0) {
    patch.systemPrompt = `${currentCfg.systemPrompt}\n用户最新筛选要求：${msg}`;
    notes.push('已根据你的对话要求更新消息面 AI 任务提示词');
  }

  const summary = notes.join('；');
  patch.lastActionNote = summary;
  return { patch, summary };
}

/**
 * Built-in local quantitative investment reply when user hasn't configured an external AI API yet.
 */
export function buildLocalQuantChatReply(
  userMessage: string,
  watchlistAssets: AssetSummary[],
  allAssets: AssetSummary[],
  mode: 'standard' | 'janestreet' | 'debate' | 'risk' = 'standard'
): string {
  const msgUpper = userMessage.toUpperCase();
  const mentioned = allAssets.filter(
    (a) =>
      msgUpper.includes(a.displaySymbol) ||
      userMessage.includes(a.zhName) ||
      msgUpper.includes(a.symbol)
  );
  const targets = mentioned.length > 0 ? mentioned.slice(0, 3) : watchlistAssets.slice(0, 4);
  const primary = targets[0] ?? watchlistAssets[0] ?? allAssets[0];

  if (mode === 'janestreet') {
    const sl = (primary.price * 0.955).toPrecision(5);
    const stressDrop = (primary.iv30d * 0.18).toFixed(1);
    return `🔍 **Jane Street 质疑模式（Devil’s Advocate）—— 先别急着下单，请回答这 4 个尖锐问题：**\n\n1. **你的真实 Edge（信息/定价优势）是什么？**\n   ${primary.zhName} (${primary.displaySymbol}) 现价 $${primary.price}（24h ${primary.changePercent24h >= 0 ? '+' : ''}${primary.changePercent24h.toFixed(2)}%），隐含波动率 ${primary.iv30d.toFixed(1)}%。市场已经把已知利好定价进去了，你看到的是“共识”还是“尚未定价的预期差”？\n2. **什么价位/事件会彻底证伪你的判断？**\n   如果没有写死失效位（例如跌破 $${sl} 立刻无条件离场），这笔交易就不是量化交易，而是祈祷。\n3. **相关性飙升压力测试**：\n   如果今晚宏观流动性收紧，你的自选标的同步回撤 ${stressDrop}%，总账户回撤你是否还能按纪律执行而不情绪化加仓？\n4. **逆向反问**：如果你此刻是空仓，你会愿意用今天的价格现价买入吗？如果不愿意，为什么还要持有？\n\n请把你的回答发给我，我会继续逐条挑战直到你的交易逻辑无懈可击。`;
  }

  if (mode === 'debate') {
    const sl = (primary.price * 0.96).toPrecision(5);
    const tp = (primary.price * 1.068).toPrecision(5);
    return `⚖️ **多 AI 分析师辩论庭（TradingAgents × AI Hedge Fund）—— 标的：${primary.zhName} (${primary.displaySymbol})**\n\n• **🟢 多头趋势官（赞成布局）**：当前现价 $${primary.price}，AI 五维综合评分 ${primary.aiSignal.score > 0 ? '+' : ''}${primary.aiSignal.score}（${primary.aiSignal.label}），状态处于「${primary.aiSignal.oneLiner}」，资金与趋势结构站在多方一侧，适合逢回踩分批介入。\n• **🔴 空头风控官（反方质疑）**：隐含波动率高达 ${primary.iv30d.toFixed(1)}%，24h 振幅已释放部分动能，若在此处追高，短线盈亏比明显恶化；一旦宏观情绪转冷，容易出现假突破回杀。\n• **🟣 机构/链上研究员（中立校准）**：${primary.category === 'stock' ? `PE ${primary.peRatio?.toFixed(1) ?? '--'}x，SEC 13F 头部机构持仓稳定，具备中线承接力，但不建议一把梭哈。` : `永续资金费率 ${((primary.fundingRate ?? 0.01) * 100).toFixed(3)}%，巨鲸地址流向偏稳，适合波段而非高倍杠杆。`}\n\n🏛️ **首席交易官最终裁决**：采用「分批右侧 + 严格止损」方案——单笔仓位控制在 12%–15%，回踩分 2 笔建仓，止损 $${sl}，第一止盈目标 $${tp}。`;
  }

  if (mode === 'risk') {
    const avgIv =
      targets.reduce((sum, a) => sum + a.iv30d, 0) / Math.max(1, targets.length);
    const kellyCap = Math.max(6, Math.min(18, Math.round(1100 / Math.max(25, avgIv))));
    return `🛡️ **仓位与风控体检报告（Quant Risk Audit）**\n\n• **扫描标的**：${targets.map((a) => `${a.displaySymbol} (IV ${a.iv30d.toFixed(0)}%)`).join(' · ')}\n• **组合平均年化波动率**：${avgIv.toFixed(1)}%（${avgIv > 55 ? '偏高波动区间，严禁使用高杠杆' : '中等可控波动'}）\n• **1/4 凯利单标的安全上限**：建议单标的仓位 ≤ **${kellyCap}%**，单笔最大止损风险 ≤ 总资金 **1.5%**\n• **组合相关性提醒**：高 Beta 美股科技股（NVDA/TSLA）与加密货币（BTC/ETH）在美联储流动性收紧期同涨同跌特征明显，建议保留 20%–30% 现金/稳定币作为危机加仓缓冲垫。`;
  }

  const lines = targets.map((a) => {
    const dir = a.aiSignal.score >= 16 ? '偏多' : a.aiSignal.score <= -16 ? '偏空防守' : '震荡观望';
    const sl = (a.price * (a.aiSignal.score >= 0 ? 0.96 : 1.04)).toPrecision(5);
    const tp = (a.price * (a.aiSignal.score >= 0 ? 1.065 : 0.935)).toPrecision(5);
    return `• **${a.zhName} (${a.displaySymbol})**：现价 $${a.price}（24h ${a.changePercent24h >= 0 ? '+' : ''}${a.changePercent24h.toFixed(2)}%），AI 信号「${a.aiSignal.label}」置信度 ${a.aiSignal.confidence}%（综合分 ${a.aiSignal.score > 0 ? '+' : ''}${a.aiSignal.score}）。建议节奏：${dir}，参考止损 $${sl}，第一目标 $${tp}。`;
  });

  const bullish = [...watchlistAssets].sort((a, b) => b.aiSignal.score - a.aiSignal.score)[0];

  return `已基于当前实时行情与五维量化因子，为你整理针对「${userMessage.slice(0, 28)}」的分析：\n\n${lines.join('\n')}\n\n**组合执行建议**：\n1. 当前自选池中动量与因子共振最强的是 **${bullish?.zhName ?? 'NVDA'} (${bullish?.displaySymbol ?? 'NVDA'})**（评分 ${bullish?.aiSignal.score ?? 35}），适合作为核心进攻仓位分批低吸。\n2. 你也可以直接在这里发指令修改「消息面」的筛选规则（例如：“把消息面改成只看财报和 ETF 资金流，屏蔽价格预测水文”）。`;
}
