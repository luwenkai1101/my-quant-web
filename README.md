# STOCK DESK · 量化交易信号工作台

个人量化分析平台，涵盖 A 股技术信号监控与外盘（美股/港股/数字资产）多维度跟踪。

---

## 功能模块

### 首页 — A 股信号工作台

| 模块 | 说明 |
|------|------|
| **三大市场指数多空概览** | A 股、港股、美股主要指数，实时计算 MA15 / DMI / 宝塔线三项指标，输出多空综合信号 |
| **A 股热点概念跟踪** | 20 日涨幅榜，自动抓取板块轮动动态 |
| **新高新低股票扫描** | 基于历史复权价，实时标记创历史新高/新低的个股 |
| **每日自动截图** | 每个交易日 15:30 由 launchd 触发，截取三个模块存至桌面，非交易日自动跳过 |

### 外盘交易系统 (Global Trade)

| 模块 | 说明 |
|------|------|
| **自选股 Watchlist** | 支持分组管理、搜索添加（Yahoo Finance 实时联想）；展示价格 / 涨跌幅 / 市值 / PE / KDJ(D) / MA15+DMI+宝塔线多空信号 |
| **观察池 · 反身性跟踪** | 基于索罗斯反身性理论，监测市场情绪与价格偏差的相互强化动态（开发中） |
| **市场周期 Market Cycle** | 流动性 · 盈利 · 估值 · 情绪四象限周期定位（开发中） |
| **策略建议 Strategy Advisor** | 综合宏观 + 技术 + 情绪信号，生成操作建议（开发中） |

---

## 技术栈

| 层 | 技术 |
|----|------|
| 前端 | Next.js · TypeScript · Tailwind CSS |
| 后端 | FastAPI · Python 3.9 |
| 数据库 | MongoDB 7（本地）|
| A 股数据 | TuShare Pro / TinyShare |
| 外盘数据 | yfinance · AkShare |
| 任务调度 | APScheduler（进程内）· launchd（系统级截图）|
| 截图 | Playwright + Pillow |

---

## 快速开始

### 前置依赖

- Node.js >= 18
- Python 3.9+
- MongoDB（可用 Docker 一键启动，见下方）

### 1. 克隆并安装依赖

```bash
git clone https://github.com/你的用户名/my-quant-web.git
cd my-quant-web

# 前端
npm install

# 后端
python3 -m venv .venv
source .venv/bin/activate
pip install -r python_backend/requirements.txt
playwright install chromium
```

### 2. 配置环境变量

```bash
cp .env.example .env
# 编辑 .env，填入你的 TuShare Pro token
# 申请地址：https://tushare.pro/register
```

### 3. 启动 MongoDB

```bash
# 方式一：Docker（推荐）
docker-compose up -d

# 方式二：本地已安装 MongoDB，直接启动即可
```

### 4. 初始化 A 股历史数据（首次运行）

```bash
cd python_backend
python ingest.py
# 全量下载需约 1~2 小时，支持断点续传
```

### 5. 启动服务

```bash
./start.sh
# 前端：http://127.0.0.1:3000
# 后端：http://127.0.0.1:8000
```

---

## 目录结构

```
my-quant-web/
├── src/app/
│   ├── page.tsx                   # 首页（A 股信号工作台）
│   ├── MarketOverviewSection.tsx  # 指数多空概览
│   ├── HotConceptsSection.tsx     # 热点概念跟踪
│   ├── NewHighLowSection.tsx      # 新高新低扫描
│   └── globaltrade/
│       ├── page.tsx               # 外盘交易系统页
│       ├── Watchlist.tsx          # 自选股模块
│       ├── ObservationPool.tsx    # 观察池
│       ├── MarketCycle.tsx        # 市场周期
│       ├── StrategyAdvisor.tsx    # 策略建议
│       └── NYSEClock.tsx          # 纽交所时钟
├── python_backend/
│   ├── main.py                    # FastAPI 主服务 + 所有 API 端点
│   ├── db.py                      # MongoDB 连接与集合定义
│   ├── ingest.py                  # A 股历史数据初始化脚本
│   ├── screenshot.py              # 每日自动截图脚本
│   ├── requirements.txt
│   └── api.md                     # 数据库 API 参考文档
├── .env.example                   # 环境变量模板
├── docker-compose.yml             # MongoDB 容器
└── start.sh                       # 一键启动前后端
```

---

## 主要 API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/market-overview` | A 股/港股/美股指数多空信号 |
| GET | `/api/hot-concepts` | A 股概念板块 20 日涨幅榜 |
| GET | `/api/new-high-low` | 当日新高/新低个股列表 |
| GET | `/api/globaltrade/quote?symbols=NVDA,AAPL` | 外盘实时报价 + 技术信号 |
| GET | `/api/globaltrade/search?q=nvidia` | 股票代码联想搜索 |

完整数据库结构见 [python_backend/api.md](python_backend/api.md)。

---

## 技术指标说明

**多空综合信号**（MA15 + DMI + 宝塔线）

| 指标 | 多头条件 | 空头条件 |
|------|---------|---------|
| MA15 | 收盘价在 15 日均线上方 | 收盘价在 15 日均线下方 |
| DMI | +DI > -DI（EWM 平滑）| +DI < -DI |
| 宝塔线 | 当日收盘价 > 前日最高价（红塔）| 当日收盘价 < 前日最低价（绿塔）|

三项均多头 → 综合多头；否则 → 综合空头。

**KDJ(D 值)**：9 日随机指标，D 值 < 15 超卖区（绿色），D 值 > 80 超买区（红色）。

---

## launchd 截图定时任务（macOS）

每个工作日 15:30 自动截图，存至桌面：

```bash
# 加载定时任务
cp com.quantweb.screenshot.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.quantweb.screenshot.plist

# 手动触发测试
python python_backend/screenshot.py
```

截图命名格式：`YYYYMMDD_1_市场指数概览.png` 等，共三张。

---

## 注意事项

- TuShare Pro token 需要一定积分才能调用日线及行业数据接口，免费积分通常可满足个人使用
- yfinance 数据来自 Yahoo Finance，存在偶发延迟或请求限频，生产环境建议配置代理
- 本项目仅供个人学习与研究，不构成任何投资建议
