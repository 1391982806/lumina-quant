import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Bell,
  CandlestickChart,
  Check,
  Copy,
  Globe,
  KeyRound,
  Palette,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { KlineSourceConfig, LLMConfig } from '../types/market';
import {
  CRYPTO_KLINE_PROVIDERS,
  STOCK_KLINE_PROVIDERS,
  fetchAlertsState,
  getApiBaseUrl,
  saveNtfyConfig,
  setApiBaseUrl,
  testApiConnection,
  testNtfyPushApi,
} from '../services/api';
import {
  getNativePushStatus,
  openAndroidBatterySettings,
  openAndroidNotificationSettings,
  startNativePushService,
  stopNativePushService,
  type NativePushStatus,
} from '../services/nativePush';
import { IOS_SPRING } from './LiquidGlass';

interface Props {
  open: boolean;
  theme: 'dark' | 'light';
  klineSources: KlineSourceConfig;
  llmConfig: LLMConfig;
  onSelectTheme: (next: 'dark' | 'light') => void;
  onUpdateKlineSources: (next: KlineSourceConfig) => void;
  onUpdateLLM: (next: LLMConfig) => void;
  onApiBaseSaved?: () => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  theme,
  klineSources,
  llmConfig,
  onSelectTheme,
  onUpdateKlineSources,
  onUpdateLLM,
  onApiBaseSaved,
  onClose,
}: Props) {
  const [serverInput, setServerInput] = useState<string>(() => getApiBaseUrl());
  const [testingConn, setTestingConn] = useState(false);
  const [ntfyServer, setNtfyServer] = useState('https://ntfy.sh');
  const [ntfyTopic, setNtfyTopic] = useState('');
  const [ntfyEnabled, setNtfyEnabled] = useState(true);
  const [activeAlertCount, setActiveAlertCount] = useState(0);
  const [testingNtfy, setTestingNtfy] = useState(false);
  const [nativePush, setNativePush] = useState<NativePushStatus>({
    supported: false,
    permissionGranted: false,
    serviceRunning: false,
    enabled: false,
    ignoringBatteryOptimizations: false,
    serverUrl: '',
  });

  useEffect(() => {
    if (!open) return;
    getNativePushStatus().then(setNativePush).catch(() => {});
    fetchAlertsState()
      .then((res) => {
        setNtfyServer(res.config.serverUrl || 'https://ntfy.sh');
        setNtfyTopic(res.config.topic || '');
        setNtfyEnabled(res.config.enabled);
        setActiveAlertCount(res.alerts.filter((a) => !a.triggeredAt).length);
      })
      .catch(() => {});
  }, [open]);

  const handleToggleNativePush = async (next: boolean) => {
    if (next) {
      const status = await startNativePushService(getApiBaseUrl() || 'http://198.185.149.152:3001');
      setNativePush(status);
      if (status.ok) {
        toast.success('App 原生后台推送守护已开启');
      } else {
        toast.error('开启失败，请检查系统通知权限');
      }
    } else {
      const status = await stopNativePushService();
      setNativePush(status);
      toast.info('已暂停 App 原生后台推送守护');
    }
  };

  const handleSaveNtfy = async () => {
    try {
      const res = await saveNtfyConfig({
        serverUrl: ntfyServer,
        topic: ntfyTopic,
        enabled: ntfyEnabled,
      });
      setNtfyServer(res.config.serverUrl);
      setNtfyTopic(res.config.topic);
      toast.success('绿云 ntfy 盯盘推送配置已保存');
    } catch {
      toast.error('保存失败，请确认绿云后端已连接');
    }
  };

  const handleTestNtfy = async () => {
    setTestingNtfy(true);
    try {
      await saveNtfyConfig({
        serverUrl: ntfyServer,
        topic: ntfyTopic,
        enabled: ntfyEnabled,
      });
      const res = await testNtfyPushApi({ serverUrl: ntfyServer, topic: ntfyTopic });
      if (res.ok) {
        if ((res.nativeClients ?? 0) > 0) {
          toast.success('原生推送已从绿云发出！请查看手机顶部通知栏弹窗');
        } else {
          toast.success(`测试推送已发出！如用 ntfy 请订阅「${ntfyTopic}」`);
        }
      } else {
        toast.error(`推送失败：${res.error ?? '请检查网络或开启原生守护'}`);
      }
    } catch {
      toast.error('发送测试推送失败');
    } finally {
      setTestingNtfy(false);
    }
  };

  const handleCopyTopic = () => {
    if (!ntfyTopic) return;
    navigator.clipboard?.writeText(ntfyTopic).then(
      () => toast.success(`已复制频道名：${ntfyTopic}`),
      () => toast.info(`频道名：${ntfyTopic}`)
    );
  };

  const handleSaveServer = async () => {
    const saved = setApiBaseUrl(serverInput);
    setServerInput(saved);
    setTestingConn(true);
    const res = await testApiConnection(saved);
    setTestingConn(false);
    if (res.ok) {
      toast.success(`绿云服务器连接成功（${res.latencyMs}ms）`);
      if (nativePush.supported && nativePush.enabled && saved) {
        startNativePushService(saved).then(setNativePush).catch(() => {});
      }
      onApiBaseSaved?.();
    } else {
      toast.error(`已保存地址，但暂无法连通后端：${res.error ?? '请检查端口或防火墙'}`);
    }
  };
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{
            background: 'rgba(4, 10, 24, 0.58)',
            backdropFilter: 'blur(14px)',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 14 }}
            transition={IOS_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet liquid-rim-glint flex w-full max-w-[480px] max-h-[88vh] flex-col rounded-[30px] p-5 sm:p-6"
          >
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-lg font-bold tracking-tight">终端外观与数据源设置</h3>
              <button
                type="button"
                onClick={onClose}
                className="liquid-glass flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto no-scrollbar space-y-4 pr-0.5">
              {/* 1. Visual Dark / Light Style Selector Cards with Icons */}
              <div
                className="rounded-2xl p-4 space-y-3"
                style={{ background: 'rgba(255,255,255,0.05)' }}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Palette className="h-4 w-4 text-[#F2D492]" />
                  <span>明暗液态玻璃风格</span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {/* Dark Style Option */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onSelectTheme('dark')}
                    className="relative flex flex-col items-start gap-2.5 rounded-2xl p-3 text-left cursor-pointer transition-all"
                    style={{
                      background:
                        'linear-gradient(145deg, #10253F 0%, #060B14 100%)',
                      border:
                        theme === 'dark'
                          ? '1.5px solid #F2D492'
                          : '1px solid rgba(255,255,255,0.14)',
                      boxShadow:
                        theme === 'dark'
                          ? '0 8px 24px -6px rgba(242, 212, 146, 0.35)'
                          : 'none',
                    }}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 border border-white/20 text-[#F2D492]">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <rect x="3" y="3" width="18" height="18" rx="5" fill="rgba(10,18,32,0.85)" />
                          <circle cx="9" cy="9" r="1.5" fill="currentColor" />
                          <path d="M6 16c3-3 5 1 8-2s3-2 4-3" />
                        </svg>
                      </span>
                      {theme === 'dark' && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F2D492] text-[#11151E]">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">深邃暗夜</div>
                      <div className="text-[10px] text-white/60">黑曜液态玻璃 + 流星微粒</div>
                    </div>
                  </motion.button>

                  {/* Light Style Option */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onSelectTheme('light')}
                    className="relative flex flex-col items-start gap-2.5 rounded-2xl p-3 text-left cursor-pointer transition-all"
                    style={{
                      background:
                        'linear-gradient(145deg, #D9E9F9 0%, #F4F7FB 100%)',
                      border:
                        theme === 'light'
                          ? '1.5px solid #2D6BC4'
                          : '1px solid rgba(255,255,255,0.45)',
                      boxShadow:
                        theme === 'light'
                          ? '0 8px 24px -6px rgba(45, 107, 196, 0.3)'
                          : 'none',
                    }}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/80 border border-slate-300/80 text-[#2D6BC4] shadow-sm">
                        <Sparkles className="h-4 w-4" />
                      </span>
                      {theme === 'light' && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#2D6BC4] text-white">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">凝霜柔光</div>
                      <div className="text-[10px] text-slate-600">珍珠磨砂玻璃 + 浅蓝微粒</div>
                    </div>
                  </motion.button>
                </div>
              </div>

              {/* 2. Reference K-Line Data Source Selector (Public, Free & Reliable) */}
              <div
                className="rounded-2xl p-4 space-y-3.5"
                style={{ background: 'rgba(255,255,255,0.05)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <CandlestickChart className="h-4 w-4 text-[#6EE7A8]" />
                    <span>参考 K 线数据源</span>
                  </div>
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-medium bg-[#6EE7A8]/15 text-[#6EE7A8]">
                    公开免费 · 免 Key 直连
                  </span>
                </div>

                {/* Crypto K-line Providers */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    虚拟货币 K 线平台（实时分时 OHLCV）
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {CRYPTO_KLINE_PROVIDERS.map((p) => {
                      const active = klineSources.cryptoSource === p.id;
                      return (
                        <motion.button
                          key={p.id}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() =>
                            onUpdateKlineSources({
                              ...klineSources,
                              cryptoSource: p.id,
                            })
                          }
                          className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left cursor-pointer transition-all"
                          style={{
                            background: active
                              ? 'rgba(242, 212, 146, 0.14)'
                              : 'rgba(255, 255, 255, 0.04)',
                            border: active
                              ? '1.5px solid #F2D492'
                              : '1px solid var(--hairline)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{p.name}</div>
                            <div
                              className="text-[10px] truncate"
                              style={{ color: 'var(--text-tertiary)' }}
                            >
                              {p.desc}
                            </div>
                          </div>
                          {active && (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#F2D492] text-[#11151E]">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* US Stocks K-line Providers */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    美股 K 线平台（公开权威行情源）
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {STOCK_KLINE_PROVIDERS.map((p) => {
                      const active = klineSources.stockSource === p.id;
                      return (
                        <motion.button
                          key={p.id}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() =>
                            onUpdateKlineSources({
                              ...klineSources,
                              stockSource: p.id,
                            })
                          }
                          className="flex items-center justify-between gap-1.5 rounded-xl px-3 py-2 text-left cursor-pointer transition-all"
                          style={{
                            background: active
                              ? 'rgba(110, 231, 168, 0.14)'
                              : 'rgba(255, 255, 255, 0.04)',
                            border: active
                              ? '1.5px solid #6EE7A8'
                              : '1px solid var(--hairline)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{p.name}</div>
                            <div
                              className="text-[10px] truncate"
                              style={{ color: 'var(--text-tertiary)' }}
                            >
                              {p.desc}
                            </div>
                          </div>
                          {active && (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#6EE7A8] text-[#11151E]">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-[10px] leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
                  切换后首页虚化 K 线与二级详情分时 K 线将同步采用所选平台；若个别币种未在该所挂牌，系统会自动回退至主流深度源并在图上标注。
                </p>
              </div>

              {/* 3. GreenCloud VPS Backend Server URL (for Android APK & Remote Hosting) */}
              <div
                className="rounded-2xl p-4 space-y-2.5"
                style={{ background: 'rgba(255,255,255,0.05)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Globe className="h-4 w-4 text-[#6EE7A8]" />
                    <span>绿云服务器后端地址</span>
                  </div>
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-medium bg-white/10 text-[#A9C6F0]">
                    APK 远程 API
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  填写你部署在绿云服务器上的后端地址（如 <code className="text-[#F2D492]">https://quant.xxx.com</code> 或 <code className="text-[#F2D492]">http://你的IP:3001</code>），留空则使用当前网页同源地址。
                </p>
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="url"
                    value={serverInput}
                    onChange={(e) => setServerInput(e.target.value)}
                    placeholder="https://你的域名 或 http://绿云IP:3001"
                    className="flex-1 rounded-xl px-3 py-2 bg-white/8 border border-white/15 outline-none"
                  />
                  <button
                    type="button"
                    disabled={testingConn}
                    onClick={() => void handleSaveServer()}
                    className="shrink-0 rounded-xl px-3 py-2 font-semibold text-[#11151E] cursor-pointer disabled:opacity-50"
                    style={{
                      background: 'linear-gradient(135deg, #6EE7A8 0%, #34D399 100%)',
                    }}
                  >
                    {testingConn ? '测试中...' : '保存并测试'}
                  </button>
                </div>
              </div>

              {/* 3.5 24/7 GreenCloud Native Android Push + Optional ntfy */}
              <div
                className="rounded-2xl p-4 space-y-3"
                style={{ background: 'rgba(255,255,255,0.05)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Bell className="h-4 w-4 text-[#F2D492]" />
                    <span>24h 手机原生弹窗预警</span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      nativePush.supported && nativePush.serviceRunning
                        ? 'bg-[#6EE7A8]/15 text-[#6EE7A8]'
                        : 'bg-white/10 text-[#F2D492]'
                    }`}
                  >
                    {nativePush.supported
                      ? nativePush.serviceRunning
                        ? '原生守护运行中'
                        : '原生守护未启动'
                      : activeAlertCount > 0
                        ? `监控 ${activeAlertCount} 条`
                        : '安卓 APK 原生支持'}
                  </span>
                </div>

                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  无需安装第三方 App！Lumina Quant 直连你的绿云服务器 24 小时盯盘，标的触及目标价时直接由本 App 弹出系统锁屏/横幅通知。
                </p>

                {nativePush.supported && (
                  <div className="rounded-xl p-2.5 space-y-2 bg-white/5 border border-white/10 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-medium">
                        <Smartphone className="h-3.5 w-3.5 text-[#6EE7A8]" />
                        <span>后台常驻推送守护</span>
                      </div>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={nativePush.enabled && nativePush.serviceRunning}
                          onChange={(e) => void handleToggleNativePush(e.target.checked)}
                          className="accent-[#6EE7A8]"
                        />
                        <span>{nativePush.serviceRunning ? '已开启' : '已暂停'}</span>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!nativePush.permissionGranted && (
                        <button
                          type="button"
                          onClick={() => void openAndroidNotificationSettings()}
                          className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold bg-[#F2D492]/20 text-[#F2D492] cursor-pointer"
                        >
                          开启系统通知权限
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void openAndroidBatterySettings()}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium bg-white/10 hover:bg-white/15 cursor-pointer"
                      >
                        <ShieldCheck className="h-3 w-3 text-[#6EE7A8]" />
                        <span>
                          {nativePush.ignoringBatteryOptimizations
                            ? '已设电池无限制 ✓'
                            : '设置电池无限制（防杀后台）'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={testingNtfy}
                  onClick={() => void handleTestNtfy()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold text-[#11151E] cursor-pointer disabled:opacity-50"
                  style={{
                    background: 'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
                  }}
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{testingNtfy ? '正在从绿云下发测试弹窗...' : '立即测试手机弹窗提醒'}</span>
                </button>

                {/* Optional ntfy mirror channel */}
                <details className="rounded-xl bg-white/4 px-3 py-2 text-xs">
                  <summary
                    className="cursor-pointer select-none font-medium text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    高级选项：同时镜像推送到 ntfy 频道（可选）
                  </summary>
                  <div className="space-y-2 pt-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: 'var(--text-tertiary)' }}>
                        绿云价格巡检开关（{activeAlertCount} 条待触发）
                      </span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ntfyEnabled}
                          onChange={(e) => setNtfyEnabled(e.target.checked)}
                          className="accent-[#6EE7A8]"
                        />
                        <span>启用</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={ntfyTopic}
                        onChange={(e) => setNtfyTopic(e.target.value)}
                        placeholder="ntfy 专属频道名 (可选)"
                        className="flex-1 rounded-xl px-3 py-1.5 bg-white/8 border border-white/15 outline-none font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleCopyTopic}
                        aria-label="复制频道名"
                        className="liquid-glass flex h-8 w-8 shrink-0 items-center justify-center rounded-xl cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5 text-[#F2D492]" />
                      </button>
                    </div>
                    <input
                      type="url"
                      value={ntfyServer}
                      onChange={(e) => setNtfyServer(e.target.value)}
                      placeholder="https://ntfy.sh"
                      className="w-full rounded-xl px-3 py-1.5 bg-white/8 border border-white/15 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveNtfy()}
                      className="w-full rounded-xl py-1.5 font-semibold bg-white/10 hover:bg-white/15 cursor-pointer"
                    >
                      保存 ntfy 配置
                    </button>
                  </div>
                </details>
              </div>

              {/* 4. Optional LLM API Key */}
              <div
                className="rounded-2xl p-4 space-y-3"
                style={{ background: 'rgba(255,255,255,0.05)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#F2D492]" />
                    <span className="text-sm font-semibold">自定义大模型增强 (可选)</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={llmConfig.enabled}
                      onChange={(e) =>
                        onUpdateLLM({ ...llmConfig, enabled: e.target.checked })
                      }
                      className="accent-[#F2D492]"
                    />
                    启用
                  </label>
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  与底部「AI」栏共享同一套 API 配置，填入后可用于生成深度研报与多轮投顾对话。
                </p>

                <div className="space-y-2 text-xs">
                  <input
                    type="text"
                    value={llmConfig.baseUrl}
                    onChange={(e) =>
                      onUpdateLLM({ ...llmConfig, baseUrl: e.target.value })
                    }
                    placeholder="Base URL (如 https://api.deepseek.com/v1)"
                    className="w-full rounded-xl px-3 py-2 bg-white/8 border border-white/15 outline-none"
                  />
                  <input
                    type="password"
                    value={llmConfig.apiKey}
                    onChange={(e) =>
                      onUpdateLLM({ ...llmConfig, apiKey: e.target.value })
                    }
                    placeholder="API Key (仅保存在本地浏览器)"
                    className="w-full rounded-xl px-3 py-2 bg-white/8 border border-white/15 outline-none"
                  />
                  <input
                    type="text"
                    value={llmConfig.model}
                    onChange={(e) =>
                      onUpdateLLM({ ...llmConfig, model: e.target.value })
                    }
                    placeholder="模型名称 (如 deepseek-chat / gpt-4o-mini)"
                    className="w-full rounded-xl px-3 py-2 bg-white/8 border border-white/15 outline-none"
                  />
                </div>
              </div>

              {/* 4. OpenBB Local Endpoint */}
              <div
                className="rounded-2xl p-3.5 space-y-2"
                style={{ background: 'rgba(255,255,255,0.05)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Server className="h-3.5 w-3.5 text-[#A9C6F0]" />
                  OpenBB 本地数据节点 (可选)
                </div>
                <input
                  type="text"
                  value={llmConfig.openbbUrl}
                  onChange={(e) =>
                    onUpdateLLM({ ...llmConfig, openbbUrl: e.target.value })
                  }
                  placeholder="http://127.0.0.1:6900/api/v1"
                  className="w-full rounded-xl px-3 py-2 text-xs bg-white/8 border border-white/15 outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-4 shrink-0 w-full rounded-full py-2.5 text-sm font-semibold text-[#11151E] cursor-pointer transition-opacity hover:opacity-90"
              style={{
                background: 'linear-gradient(135deg, #F5DC9F 0%, #EAB875 100%)',
              }}
            >
              完成
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
