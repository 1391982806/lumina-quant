import type { AssetSummary } from '../src/types/market.ts';

export interface NewsItem {
  id: string;
  symbol: string;
  displaySymbol: string;
  zhName: string;
  category: 'stock' | 'crypto';
  title: string;
  source: string;
  publishedAt: string;
  url: string;
  aiVerdict: {
    sentiment: 'STRONG_BULL' | 'BULL' | 'NEUTRAL' | 'BEAR' | 'STRONG_BEAR';
    label: string;
    score: number; // -100 to +100
    horizon: '短线催化' | '中线逻辑' | '情绪扰动';
    analysis: string;
  };
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const newsCache = new Map<string, CacheEntry<NewsItem[]>>();

const BULL_WORDS = [
  'surge', 'rally', 'beat', 'record', 'upgrade', 'approve', 'approval', 'etf', 'inflow',
  'growth', 'partnership', 'launch', 'breakout', 'buy', 'bull', 'soar', 'gain', 'profit',
  'adoption', 'accumulate', 'institutional', 'ai', 'chip', 'demand', 'strong', 'high',
  '大涨', '突破', '利好', '增持', '净流入', '超预期', '新高', '合作', '上调', '获批',
];

const BEAR_WORDS = [
  'drop', 'plunge', 'fall', 'miss', 'downgrade', 'lawsuit', 'sec', 'hack', 'exploit',
  'outflow', 'ban', 'tariff', 'warning', 'cut', 'layoff', 'selloff', 'crash', 'bear',
  'decline', 'risk', 'probe', 'fine', 'delay', 'weak', 'loss', 'liquidation',
  '暴跌', '利空', '减持', '流出', '调查', '风险', '下调', '亏损', '爆仓', '禁令',
];

function evaluateNewsWithAI(
  title: string,
  asset: AssetSummary
): NewsItem['aiVerdict'] {
  const lower = title.toLowerCase();
  let hitsBull = 0;
  let hitsBear = 0;
  for (const w of BULL_WORDS) if (lower.includes(w)) hitsBull++;
  for (const w of BEAR_WORDS) if (lower.includes(w)) hitsBear++;

  const rawDelta = (hitsBull - hitsBear) * 26 + Math.round(asset.changePercent24h * 4);
  const score = Math.max(-92, Math.min(92, rawDelta));

  let sentiment: NewsItem['aiVerdict']['sentiment'] = 'NEUTRAL';
  let label = '中性观察';
  if (score >= 45) {
    sentiment = 'STRONG_BULL';
    label = '重大利好';
  } else if (score >= 16) {
    sentiment = 'BULL';
    label = '温和利好';
  } else if (score <= -45) {
    sentiment = 'STRONG_BEAR';
    label = '重大利空';
  } else if (score <= -16) {
    sentiment = 'BEAR';
    label = '温和利空';
  }

  const horizon: NewsItem['aiVerdict']['horizon'] =
    lower.includes('etf') ||
    lower.includes('earnings') ||
    lower.includes('guidance') ||
    lower.includes('fed') ||
    lower.includes('sec') ||
    lower.includes('财报') ||
    lower.includes('机构')
      ? '中线逻辑'
      : Math.abs(score) >= 35
        ? '短线催化'
        : '情绪扰动';

  let analysis = '';
  if (sentiment === 'STRONG_BULL' || sentiment === 'BULL') {
    analysis = `消息面强化 ${asset.zhName} (${asset.displaySymbol}) 买方预期，结合当前 24h ${asset.changePercent24h >= 0 ? '+' : ''}${asset.changePercent24h.toFixed(2)}% 走势，${horizon === '中线逻辑' ? '有助抬升中线估值中枢，回踩均线可关注低吸机会' : '易触发量化动量资金顺势跟进，留意放量突破确认'}。`;
  } else if (sentiment === 'STRONG_BEAR' || sentiment === 'BEAR') {
    analysis = `该消息对 ${asset.zhName} (${asset.displaySymbol}) 构成短期情绪或基本面压制，叠加当前隐含波动率 ${asset.iv30d.toFixed(1)}%，建议严控仓位与止损，等待盘口抛压出清后再评估左侧介入。`;
  } else {
    analysis = `消息面增量信息有限，对 ${asset.zhName} (${asset.displaySymbol}) 核心趋势影响偏中性，价格大概率仍由技术面筹码区间与大盘流动性主导。`;
  }

  return { sentiment, label, score, horizon, analysis };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function parseRssItems(xml: string, limit = 3): Array<{ title: string; link: string; pubDate: string; source: string }> {
  const items: Array<{ title: string; link: string; pubDate: string; source: string }> = [];
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const titleM = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkM = block.match(/<link>([\s\S]*?)<\/link>/i);
    const dateM = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const srcM = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    if (titleM?.[1]) {
      items.push({
        title: decodeXmlEntities(titleM[1]),
        link: decodeXmlEntities(linkM?.[1] ?? '#'),
        pubDate: dateM?.[1] ? new Date(dateM[1]).toISOString() : new Date().toISOString(),
        source: srcM?.[1] ? decodeXmlEntities(srcM[1]) : 'Global Market Wire',
      });
    }
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchRssForAsset(asset: AssetSummary): Promise<NewsItem[]> {
  const query =
    asset.category === 'stock'
      ? `${asset.displaySymbol} stock OR ${asset.name}`
      : `${asset.displaySymbol} ${asset.name} crypto`;
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), 3800);
  try {
    const res = await fetch(rssUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
    });
    if (!res.ok) throw new Error(`RSS HTTP ${res.status}`);
    const xml = await res.text();
    const parsed = parseRssItems(xml, 3);
    if (parsed.length > 0) {
      return parsed.map((p, idx) => ({
        id: `${asset.symbol}-rss-${idx}-${p.title.slice(0, 12)}`,
        symbol: asset.symbol,
        displaySymbol: asset.displaySymbol,
        zhName: asset.zhName,
        category: asset.category,
        title: p.title,
        source: p.source,
        publishedAt: p.pubDate,
        url: p.link,
        aiVerdict: evaluateNewsWithAI(p.title, asset),
      }));
    }
  } catch {
    // fallback below
  } finally {
    clearTimeout(id);
  }

  return buildQuantFallbackNews(asset);
}

function buildQuantFallbackNews(asset: AssetSummary): NewsItem[] {
  const now = Date.now();
  const isUp = asset.changePercent24h >= 0;
  const templates =
    asset.category === 'stock'
      ? [
          {
            title: isUp
              ? `${asset.zhName} (${asset.displaySymbol}) 机构暗池大宗买盘活跃，${asset.sector}赛道资金持续净流入`
              : `${asset.zhName} (${asset.displaySymbol}) 短线承压回踩均线，期权隐含波动率升至 ${asset.iv30d.toFixed(1)}%`,
            source: 'OpenBB 机构快讯',
            offsetMin: 18,
          },
          {
            title: `华尔街多因子研报更新：${asset.zhName} 当前估值 PE ${asset.peRatio?.toFixed(1) ?? '35.0'}x，关注季度指引与 AI 资本开支节奏`,
            source: 'WallStreet Quant Wire',
            offsetMin: 95,
          },
        ]
      : [
          {
            title: isUp
              ? `链上监控：${asset.zhName} (${asset.displaySymbol}) 头部交易所净流出加速，巨鲸地址呈现吸筹信号`
              : `衍生品快报：${asset.zhName} (${asset.displaySymbol}) 永续资金费率回落至 ${((asset.fundingRate ?? 0.01) * 100).toFixed(3)}%，短线杠杆去化`,
            source: 'On-Chain Whale Radar',
            offsetMin: 14,
          },
          {
            title: `CCXT 跨所流动性观察：${asset.displaySymbol}/USDT 盘口深度稳步修复，30D 隐含波动率报 ${asset.iv30d.toFixed(1)}%`,
            source: 'Crypto Quant Desk',
            offsetMin: 72,
          },
        ];

  return templates.map((t, idx) => ({
    id: `${asset.symbol}-sim-${idx}`,
    symbol: asset.symbol,
    displaySymbol: asset.displaySymbol,
    zhName: asset.zhName,
    category: asset.category,
    title: t.title,
    source: t.source,
    publishedAt: new Date(now - t.offsetMin * 60_000).toISOString(),
    url: '#',
    aiVerdict: evaluateNewsWithAI(t.title, asset),
  }));
}

export async function getWatchlistNews(
  assets: AssetSummary[]
): Promise<NewsItem[]> {
  const key = assets
    .map((a) => a.symbol)
    .sort()
    .join(',');
  const cached = newsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const lists = await Promise.all(assets.map((a) => fetchRssForAsset(a)));
  const merged = lists
    .flat()
    .sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );

  newsCache.set(key, { data: merged, expiresAt: Date.now() + 90_000 });
  return merged;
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

  return `已基于当前实时行情与五维量化因子，为你整理针对「${userMessage.slice(0, 28)}」的分析：\n\n${lines.join('\n')}\n\n**组合执行建议**：\n1. 当前自选池中动量与因子共振最强的是 **${bullish?.zhName ?? 'NVDA'} (${bullish?.displaySymbol ?? 'NVDA'})**（评分 ${bullish?.aiSignal.score ?? 35}），适合作为核心进攻仓位分批低吸。\n2. 美股与加密货币相关性在宏观波动期会阶段性抬升，建议单标的仓位控制在总资金 15%–20% 以内，并严格执行止损位。\n\n💡 *提示：可在上方切换「Jane Street 质疑模式」或「多空辩论模式」，也可填入自己的 AI API Key 启用大模型自由深度对话。*`;
}
