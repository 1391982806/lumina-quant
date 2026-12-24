# Lumina Quant

iOS 27 液态玻璃风格的量化交易终端（美股 & 虚拟货币），支持实时多平台 K 线、AI 多因子策略分析、多 AI 分析师辩论、SEC EDGAR 内部人/13F 披露、自然语言回测与凯利风控计算器。

## 主要特性

- **首页沉浸式行情视图**：底层实时虚化 K 线叠加顶层大号 `SF Pro Rounded` 价格数字，支持多币种实时汇率切换（USD / CNY / EUR / HKD / GBP / JPY）、下拉刷新、长按抖动删除自选、搜索添加自选与全屏多景深粒子流光背景。
- **二级分时 K 线与量化详情**：支持 `1分 / 5分 / 15分 / 1小时 / 4小时 / 日K / 周K` 七档周期切换、十字星实时 OHLC 读数、EMA 20/50 均线与 AI 止盈/止损轨线。
- **多平台公开免费 K 线数据源**（可在左上角「设置」或二级详情内自由切换）：
  - 虚拟货币：Binance 币安、Coinbase、Kraken、KuCoin 库币、Bitstamp
  - 美股：Yahoo Finance (OpenBB)、东方财富美股、Nasdaq 官网
- **量化与图表引擎**：TradingView `lightweight-charts`、`KLineChart`、`echarts`、`d3`、`plotly.js-gl3d-dist-min`、`uPlot`、`3d-force-graph`、`three.js`。
- **消息面与 AI 投顾**：自选标的新闻聚合与 SEC Form 4 / 13F 情报、AI 多空评判、多模式投资对话（支持 BYOK 接入 DeepSeek / OpenAI / Gemini）。
- **外观设置**：内置「深邃暗夜」与「凝霜柔光」双液态玻璃风格切换。

## 本地运行

```bash
npm install
npm run dev
```

- 前端：`http://localhost:5173`
- 后端 API：`http://localhost:3001`

## 构建生产包

```bash
npm run build
```
