import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FlaskConical,
  HelpCircle,
  KeyRound,
  Newspaper,
  Scale,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import type { AIChatMode, AssetSummary, LLMConfig, NewsAIConfig } from '../types/market';
import { sendInvestmentChat } from '../services/api';
import { IOS_SOFT_SPRING, IOS_SPRING } from './LiquidGlass';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  warning?: string;
  newsActionSummary?: string;
}

interface Props {
  assets: AssetSummary[];
  watchlist: string[];
  llmConfig: LLMConfig;
  newsAIConfig: NewsAIConfig;
  onUpdateLLM: (next: LLMConfig) => void;
  onUpdateNewsAIConfig: (patch: Partial<NewsAIConfig>) => void;
  onNavigateNews: () => void;
}

const PRESETS = [
  {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    name: 'Gemini 兼容',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
  },
  {
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-72B-Instruct',
  },
];

const SKILL_MODES: Array<{
  id: AIChatMode;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'standard',
    label: '标准投顾',
    desc: '综合实时行情与量化因子解答',
    icon: <Sparkles className="h-3.5 w-3.5" />,
  },
  {
    id: 'janestreet',
    label: 'Jane Street 质疑',
    desc: '持续反问交易逻辑，过滤冲动下单',
    icon: <HelpCircle className="h-3.5 w-3.5" />,
  },
  {
    id: 'debate',
    label: '多 AI 辩论',
    desc: '多头 vs 空头 vs 机构三方辩论裁决',
    icon: <Scale className="h-3.5 w-3.5" />,
  },
  {
    id: 'risk',
    label: '仓位风控体检',
    desc: '凯利仓位、波动率与相关性压力测试',
    icon: <ShieldAlert className="h-3.5 w-3.5" />,
  },
  {
    id: 'backtest',
    label: '一句话回测',
    desc: 'Vibe-Trading：用自然语言回测历史真实 K 线',
    icon: <FlaskConical className="h-3.5 w-3.5" />,
  },
];

const QUICK_PROMPTS_BY_MODE: Record<AIChatMode, string[]> = {
  standard: [
    '把消息面改成只看财报和 ETF 资金流，屏蔽价格预测水文',
    '分析我自选标的中多空胜率最高的机会',
    '修改消息面提示词：评判新闻时重点排查利好兑现与做空风险',
  ],
  janestreet: [
    '我想现在重仓买入 NVDA，请像 Jane Street 交易员一样质疑我',
    '我打算抄底 BTC，请找出我可能忽略的致命风险',
    '帮我检验 TSLA 看多逻辑的证伪条件是什么',
  ],
  debate: [
    '让多头、空头与机构分析师辩论一下 NVDA 现价该不该买',
    '对 BTC 发起一场多 AI 辩论并给出首席交易官裁决',
    '多角色投票评估我当前自选池最该减仓的标的',
  ],
  risk: [
    '给我当前自选组合做一次波动率与凯利仓位体检',
    '如果大盘明天暴跌 5%，我的美股+加密仓位最大回撤多少？',
  ],
  backtest: [
    '回测 NVDA：RSI 低于 38 买入，涨 6% 止盈，跌 3% 止损',
    '回测 BTC：EMA20 上穿 EMA50 金叉买入，死叉或涨 8% 止盈',
    '回测 TSLA：跌破布林带下轨买入，回到上轨止盈，止损 3%',
  ],
};

const INITIAL_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  provider: 'Lumina AI 投资顾问',
  content:
    '你好，我是你的 AI 投资顾问。我已实时读取你自选的美股与加密货币行情及量化指标。\n\n你可以在上方配置并启用自己的 AI API Key（支持 DeepSeek / OpenAI / Gemini / 任意 OpenAI 兼容接口），也可以直接在这里向我提问，探讨标的逻辑、止盈止损与仓位管理。',
};

export function AIChatView({
  assets,
  watchlist,
  llmConfig,
  newsAIConfig,
  onUpdateLLM,
  onUpdateNewsAIConfig,
  onNavigateNews,
}: Props) {
  const [configOpen, setConfigOpen] = useState(!llmConfig.apiKey);
  const [chatMode, setChatMode] = useState<AIChatMode>('standard');
  const [showKey, setShowKey] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem('lumina_ai_chat_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [INITIAL_MESSAGE];
  });

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('lumina_ai_chat_v1', JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore
    }
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const watchAssets = assets.filter((a) => watchlist.includes(a.symbol));
  const isCustomActive = llmConfig.enabled && Boolean(llmConfig.apiKey.trim());

  const handleSaveConfig = () => {
    onUpdateLLM({
      ...llmConfig,
      enabled: Boolean(llmConfig.apiKey.trim()),
    });
    setSavedToast(true);
    setConfigOpen(false);
    window.setTimeout(() => setSavedToast(false), 2200);
  };

  const handleSend = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const apiMsgs = nextHistory
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await sendInvestmentChat(
        apiMsgs,
        watchlist,
        llmConfig,
        chatMode,
        newsAIConfig
      );
      if (res.newsAction?.patch) {
        onUpdateNewsAIConfig({
          ...res.newsAction.patch,
          lastActionNote: res.newsAction.summary,
        });
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          provider: res.provider,
          warning: res.warning,
          newsActionSummary: res.newsAction?.summary,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          provider: '系统提示',
          content: '对话请求失败，请检查网络连接或你的自定义 API Key / Base URL 配置。',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col space-y-4 pb-6">
      {/* Header + API Status Toggle */}
      <div className="flex items-center justify-between gap-2 pt-2">
        <div>
          <h2 className="text-xl font-bold tracking-tight">AI 投资顾问</h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            接入你自己的 AI API，结合实时自选行情探讨投资决策
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="liquid-pill-active inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer active:scale-95 transition-transform"
          >
            <KeyRound
              className="h-3.5 w-3.5"
              style={{ color: isCustomActive ? 'var(--signal-bull)' : '#F2D492' }}
            />
            <span>{isCustomActive ? llmConfig.model : '配置我的 API'}</span>
            {configOpen ? (
              <ChevronUp className="h-3.5 w-3.5 opacity-70" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            )}
          </button>

          {messages.length > 1 && (
            <button
              type="button"
              aria-label="清空对话"
              onClick={() => setMessages([INITIAL_MESSAGE])}
              className="liquid-glass flex h-8 w-8 items-center justify-center rounded-full cursor-pointer opacity-75 hover:opacity-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Custom AI API Configuration Panel */}
      <AnimatePresence>
        {configOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={IOS_SOFT_SPRING}
            className="overflow-hidden"
          >
            <div className="overcast-group p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[#F2D492]" />
                  添加你的 AI API（支持 OpenAI 兼容格式）
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={llmConfig.enabled}
                    onChange={(e) =>
                      onUpdateLLM({ ...llmConfig, enabled: e.target.checked })
                    }
                    className="accent-[#F2D492]"
                  />
                  <span>启用</span>
                </label>
              </div>

              {/* 1-Click Presets */}
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() =>
                      onUpdateLLM({
                        ...llmConfig,
                        baseUrl: p.baseUrl,
                        model: p.model,
                        enabled: true,
                      })
                    }
                    className="rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors hover:bg-white/15"
                    style={{
                      background:
                        llmConfig.baseUrl === p.baseUrl
                          ? 'rgba(242, 212, 146, 0.22)'
                          : 'rgba(255,255,255,0.07)',
                      color:
                        llmConfig.baseUrl === p.baseUrl
                          ? '#F2D492'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {p.name}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  value={llmConfig.baseUrl}
                  onChange={(e) =>
                    onUpdateLLM({ ...llmConfig, baseUrl: e.target.value })
                  }
                  placeholder="API Base URL（如 https://api.deepseek.com/v1）"
                  className="w-full rounded-xl px-3 py-2.5 bg-white/[0.06] border border-white/15 outline-none"
                />
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={llmConfig.apiKey}
                    onChange={(e) =>
                      onUpdateLLM({ ...llmConfig, apiKey: e.target.value })
                    }
                    placeholder="粘贴你的 API Key（仅保存在本地浏览器）"
                    className="w-full rounded-xl pl-3 pr-9 py-2.5 bg-white/[0.06] border border-white/15 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-65 hover:opacity-100 cursor-pointer"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <input
                  type="text"
                  value={llmConfig.model}
                  onChange={(e) =>
                    onUpdateLLM({ ...llmConfig, model: e.target.value })
                  }
                  placeholder="模型名称（如 deepseek-chat / gpt-4o-mini / gemini-2.5-flash）"
                  className="w-full rounded-xl px-3 py-2.5 bg-white/[0.06] border border-white/15 outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  未填 Key 时自动使用内置量化 AI 引擎
                </span>
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  className="rounded-full px-4 py-1.5 font-semibold text-[#11151E] cursor-pointer active:scale-95 transition-transform"
                  style={{
                    background: 'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
                  }}
                >
                  保存配置
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {savedToast && (
        <div className="flex items-center justify-center gap-1.5 text-xs text-[#6EE7A8]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>AI API 配置已保存至本地</span>
        </div>
      )}

      {/* Professional AI Skill Mode Selector (Jane Street / Multi-AI Debate / Risk Audit) */}
      <div className="space-y-1.5">
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
          {SKILL_MODES.map((m) => {
            const active = chatMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setChatMode(m.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-all ${
                  active ? 'liquid-pill-active' : 'overcast-pill-card'
                }`}
                style={{
                  color: active ? '#F2D492' : 'var(--text-secondary)',
                }}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
        <div className="px-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          当前模式：{SKILL_MODES.find((m) => m.id === chatMode)?.desc}
        </div>
      </div>

      {/* Live Watchlist Context Pill Strip */}
      <div className="overcast-pill-card rounded-2xl px-3.5 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar text-[11px]">
        <span className="shrink-0 font-medium text-[#F2D492]">已同步自选行情:</span>
        {watchAssets.map((a) => (
          <button
            key={a.symbol}
            type="button"
            onClick={() =>
              void handleSend(`请结合当前实时价格与量化指标，帮我分析 ${a.zhName}(${a.displaySymbol}) 的投资机会和风控点`)
            }
            className="shrink-0 rounded-full px-2.5 py-0.5 bg-white/[0.07] hover:bg-white/[0.14] cursor-pointer transition-colors tabular-nums"
          >
            {a.displaySymbol} {a.changePercent24h >= 0 ? '+' : ''}
            {a.changePercent24h.toFixed(1)}%
          </button>
        ))}
      </div>

      {/* Chat Conversation Stream */}
      <div className="space-y-3 min-h-[280px]">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={IOS_SPRING}
              className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="liquid-glass flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#F2D492]">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-[22px] px-4 py-3 text-[13px] leading-relaxed whitespace-pre-wrap ${
                  isUser ? 'liquid-pill-active' : 'overcast-group'
                }`}
              >
                {msg.warning && (
                  <div className="mb-2 rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-300">
                    {msg.warning}
                  </div>
                )}
                <div>{msg.content}</div>
                {msg.newsActionSummary && !isUser && (
                  <button
                    type="button"
                    onClick={onNavigateNews}
                    className="mt-2.5 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-90"
                    style={{
                      background: 'rgba(110, 231, 168, 0.14)',
                      border: '1px solid rgba(110, 231, 168, 0.35)',
                      color: '#6EE7A8',
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                      <Newspaper className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">已同步更新消息面：{msg.newsActionSummary}</span>
                    </span>
                    <span className="shrink-0 underline">查看 →</span>
                  </button>
                )}
                {msg.provider && !isUser && (
                  <div
                    className="mt-2 text-[10px]"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    {msg.provider}
                  </div>
                )}
              </div>

              {isUser && (
                <div className="liquid-glass flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
                  <User className="h-4 w-4" />
                </div>
              )}
            </motion.div>
          );
        })}

        {sending && (
          <div className="flex items-center gap-2.5">
            <div className="liquid-glass flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#F2D492]">
              <Bot className="h-4 w-4 animate-pulse" />
            </div>
            <div className="overcast-group rounded-[22px] px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
              正在结合实时行情与量化因子思考中...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Investment Prompts (mode-tailored) */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
        {QUICK_PROMPTS_BY_MODE[chatMode].map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void handleSend(q)}
            className="overcast-pill-card shrink-0 rounded-full px-3 py-1.5 text-[11px] cursor-pointer hover:bg-white/10"
            style={{ color: 'var(--text-secondary)' }}
          >
            {q}
          </button>
        ))}
      </div>

      {/* Liquid Glass Chat Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="liquid-glass-strong flex items-center gap-2 rounded-full p-1.5 pl-4"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="问你的 AI 任何投资问题（如：NVDA 现在适合建仓吗？）"
          className="w-full bg-transparent text-sm outline-none placeholder:text-[color:var(--text-tertiary)]"
        />
        <button
          type="submit"
          disabled={!input.trim() || sending}
          aria-label="发送"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#11151E] cursor-pointer active:scale-90 transition-transform disabled:opacity-40"
          style={{
            background: 'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
          }}
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
