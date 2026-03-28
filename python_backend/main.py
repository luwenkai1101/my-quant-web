from fastapi import FastAPI
import tinyshare as ts
import akshare as ak
import pandas as pd
import yfinance as yf
import requests
import datetime
import time
import math
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from pymongo import UpdateOne
from db import kline_col, stock_hl_col, stock_info_col, index_members_col, ensure_indexes
from fastapi.middleware.cors import CORSMiddleware
from apscheduler.schedulers.background import BackgroundScheduler
from dotenv import load_dotenv

load_dotenv()

_token = os.environ["TUSHARE_TOKEN"]
ts.set_token(_token)
pro = ts.pro_api()

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

INDEX_LIST = [
    {"name": "上证指数",       "symbol": "000001.SH", "source": "tinyshare"},
    {"name": "上证50指数",     "symbol": "000016.SH", "source": "tinyshare"},
    {"name": "沪深300指数",    "symbol": "000300.SH", "source": "tinyshare"},
    {"name": "中证500指数",    "symbol": "000905.SH", "source": "tinyshare"},
    {"name": "中证1000指数",   "symbol": "000852.SH", "source": "tinyshare"},
    {"name": "恒生指数",       "symbol": "^HSI",       "source": "yfinance"},
    {"name": "恒生科技指数",   "symbol": "HSTECH.HK",  "source": "yfinance"},
    {"name": "纳斯达克综合指数","symbol": "^IXIC",     "source": "yfinance"},
    {"name": "标普500指数",    "symbol": "^GSPC",      "source": "yfinance"},
    {"name": "道琼斯指数",     "symbol": "^DJI",       "source": "yfinance"},
]


def calculate_signals(df: pd.DataFrame):
    default = {
        "ma15_state": "数据不足",
        "dmi_state": "数据不足",
        "tower_color": "宝塔未知",
        "composite_trend": "空头",
    }
    if df is None or len(df) < 15:
        return default

    df2 = df.copy()
    if 'date' in df2.columns:
        df2 = df2.sort_values(by='date', ascending=True)
    else:
        df2 = df2.reset_index(drop=True)

    for col in ['open', 'high', 'low', 'close']:
        if col not in df2.columns:
            return default

    df2 = df2[['open', 'high', 'low', 'close']].astype(float).reset_index(drop=True)
    df2['ma15'] = df2['close'].rolling(window=15, min_periods=15).mean()

    high = df2['high']; low = df2['low']; close = df2['close']
    up_move = high.diff()
    down_move = (low.shift(1) - low)
    plus_dm = ((up_move > down_move) & (up_move > 0)) * up_move
    minus_dm = ((down_move > up_move) & (down_move > 0)) * down_move
    tr = pd.concat([high - low, (high - close.shift(1)).abs(), (low - close.shift(1)).abs()], axis=1).max(axis=1)

    alpha = 1 / 14
    tr14    = tr.ewm(alpha=alpha, adjust=False).mean()
    plus14  = plus_dm.ewm(alpha=alpha, adjust=False).mean()
    minus14 = minus_dm.ewm(alpha=alpha, adjust=False).mean()
    pdm = 100 * plus14 / tr14
    mdm = 100 * minus14 / tr14

    tower_colors = ['宝塔红'] * len(df2)
    for i in range(2, len(df2)):
        c_n = df2.loc[i, 'close']; c_n1 = df2.loc[i-1, 'close']; c_n2 = df2.loc[i-2, 'close']
        prev = tower_colors[i-1]
        if prev == '宝塔红':
            tower_colors[i] = '宝塔红' if (c_n >= c_n1 or c_n >= c_n2) else '宝塔绿'
        else:
            tower_colors[i] = '宝塔绿' if (c_n <= c_n1 or c_n <= c_n2) else '宝塔红'

    composite = '空头'
    for i in range(len(df2)):
        if i < 14:
            continue
        ma15_val = df2.loc[i, 'ma15']
        if pd.isna(ma15_val):
            continue
        k_tower = tower_colors[i]
        k_dmi   = 'DMI多头' if pd.notna(pdm.loc[i]) and pd.notna(mdm.loc[i]) and pdm.loc[i] > mdm.loc[i] else 'DMI空头'
        k_price = df2.loc[i, 'close']
        if k_tower == '宝塔红' and k_dmi == 'DMI多头' and k_price > ma15_val:
            composite = '多头'
        elif k_tower == '宝塔绿' and k_dmi == 'DMI空头' and k_price <= ma15_val:
            composite = '空头'

    last = df2.iloc[-1]
    last_ma15 = last['ma15']
    return {
        'ma15_state':      '15日均线上方' if pd.notna(last_ma15) and last['close'] > last_ma15 else '15日均线下方',
        'dmi_state':       'DMI多头' if pd.notna(pdm.iloc[-1]) and pd.notna(mdm.iloc[-1]) and pdm.iloc[-1] > mdm.iloc[-1] else 'DMI空头',
        'tower_color':     tower_colors[-1],
        'composite_trend': composite,
    }


@app.get("/api/markets/overview")
async def markets_overview():
    result = []
    end_date_str = datetime.date.today().strftime('%Y%m%d')

    # A股 (tinyshare)
    for item in [x for x in INDEX_LIST if x['source'] == 'tinyshare']:
        symbol, name = item["symbol"], item["name"]
        try:
            df = pro.index_daily(ts_code=symbol, start_date='20260101', end_date=end_date_str)
        except Exception as e:
            result.append({"name": name, "symbol": symbol, "error": str(e)}); continue

        if not hasattr(df, 'empty') or df.empty:
            result.append({"name": name, "symbol": symbol, "error": 'no data'}); continue

        latest = df.sort_values(by='trade_date', ascending=False).iloc[0]
        price      = float(latest['close'])   if pd.notna(latest.get('close'))   else None
        change_pct = float(latest['pct_chg']) if pd.notna(latest.get('pct_chg')) else None
        trade_date = str(latest['trade_date'])
        if len(trade_date) == 8:
            trade_date = f"{trade_date[:4]}-{trade_date[4:6]}-{trade_date[6:]}"

        entry = {"name": name, "symbol": symbol, "price": price, "change_pct": change_pct, "trade_date": trade_date}
        try:
            sig_df = df.rename(columns=str.lower).rename(columns={'trade_date': 'date'})
            entry.update(calculate_signals(sig_df[['date', 'open', 'high', 'low', 'close']]))
        except Exception:
            entry.update({"ma15_state": "数据不足", "dmi_state": "数据不足", "tower_color": "宝塔未知", "composite_trend": "空头"})
        result.append(entry)

    # 美股 + 港股 (yfinance)
    for item in [x for x in INDEX_LIST if x['source'] == 'yfinance']:
        symbol, name = item["symbol"], item["name"]
        try:
            hist = yf.Ticker(symbol).history(period="60d")
            if hist is None or hist.empty:
                result.append({"name": name, "symbol": symbol, "error": "no data"}); continue
            latest    = hist.iloc[-1]
            price     = float(latest['Close']) if pd.notna(latest.get('Close')) else None
            prev_close = float(hist.iloc[-2]['Close']) if len(hist) > 1 else None
            change_pct = ((price - prev_close) / prev_close * 100) if price and prev_close else None
            entry = {"name": name, "symbol": symbol, "price": price, "change_pct": change_pct,
                     "trade_date": datetime.date.today().strftime('%Y-%m-%d')}
            try:
                sig_df = hist.reset_index().rename(columns={'Date':'date','Open':'open','High':'high','Low':'low','Close':'close'})
                entry.update(calculate_signals(sig_df[['date','open','high','low','close']]))
            except Exception:
                entry.update({"ma15_state": "数据不足", "dmi_state": "数据不足", "tower_color": "宝塔未知", "composite_trend": "空头"})
            result.append(entry)
        except Exception as e:
            result.append({"name": name, "symbol": symbol, "error": str(e)})

    return result


# ── New High / New Low ────────────────────────────────────────────────────────
_hl_cache: dict = {"data": None, "trade_date": None}
_hl_state: dict = {"computing": False, "error": None}
_hl_lock        = threading.Lock()

INDEX_HL_CONFIG = [
    {"name": "沪深两市",     "db_code": "ALL"},
    {"name": "上证50指数",   "db_code": "000016.SH"},
    {"name": "沪深300指数",  "db_code": "000300.SH"},
    {"name": "中证500指数",  "db_code": "000905.SH"},
    {"name": "中证1000指数", "db_code": "000852.SH"},
]

# A股收盘时间（北京时间 15:05，留 5 分钟数据结算缓冲）
_CLOSE_HOUR   = 15
_CLOSE_MINUTE = 5


def _effective_trade_date() -> str:
    """最近一个有市场数据的交易日（处理节假日 / 盘中调用）。"""
    today = datetime.date.today().strftime('%Y%m%d')
    for delta in range(7):
        d = (datetime.date.today() - datetime.timedelta(days=delta)).strftime('%Y%m%d')
        try:
            ref = pro.daily(trade_date=d, fields='ts_code,close')
            if ref is not None and not ref.empty:
                return d
        except Exception:
            time.sleep(2)
    return today


def _is_after_close() -> bool:
    """当前时间是否已过今日 A 股收盘（15:05）。"""
    now = datetime.datetime.now()
    return now.weekday() < 5 and (
        now.hour > _CLOSE_HOUR or
        (now.hour == _CLOSE_HOUR and now.minute >= _CLOSE_MINUTE)
    )


def _fetch_and_store_date(trade_date: str, target: set):
    """
    拉取指定交易日全市场最高/最低/收盘价 + 复权因子，写入 kline_daily，
    并用 $max/$min 增量更新 stock_hl（盘中极值）。
    若该交易日已有 adj_high 字段则跳过（幂等）。
    """
    if kline_col.count_documents(
        {"trade_date": trade_date, "adj_high": {"$exists": True}}, limit=1
    ) > 0:
        return

    for attempt in range(4):
        try:
            daily = pro.daily(trade_date=trade_date, fields='ts_code,high,low,close')
            adj   = pro.adj_factor(trade_date=trade_date, fields='ts_code,adj_factor')
            if daily is None or daily.empty or adj is None or adj.empty:
                return

            merged = daily.merge(adj, on='ts_code', how='inner')
            merged = merged[merged['ts_code'].isin(target)]
            af = pd.to_numeric(merged['adj_factor'], errors='coerce')
            merged['adj_high']  = pd.to_numeric(merged['high'],  errors='coerce') * af
            merged['adj_low']   = pd.to_numeric(merged['low'],   errors='coerce') * af
            merged['adj_close'] = pd.to_numeric(merged['close'], errors='coerce') * af
            merged = merged.dropna(subset=['adj_high', 'adj_low', 'adj_close'])
            if merged.empty:
                return

            kline_ops = [
                UpdateOne(
                    {"ts_code": r['ts_code'], "trade_date": trade_date},
                    {"$set": {
                        "ts_code":    r['ts_code'],
                        "trade_date": trade_date,
                        "high":       float(r['high']),
                        "low":        float(r['low']),
                        "close":      float(r['close']),
                        "adj_factor": float(r['adj_factor']),
                        "adj_high":   float(r['adj_high']),
                        "adj_low":    float(r['adj_low']),
                        "adj_close":  float(r['adj_close']),
                    }},
                    upsert=True
                )
                for _, r in merged.iterrows()
            ]
            kline_col.bulk_write(kline_ops, ordered=False)

            # 增量更新历史极值（盘中最高价 / 盘中最低价）
            hl_ops = [
                UpdateOne(
                    {"ts_code": r['ts_code']},
                    {
                        "$max": {"max_adj_high": float(r['adj_high'])},
                        "$min": {"min_adj_low":  float(r['adj_low'])},
                        "$set": {"ts_code": r['ts_code']},
                    },
                    upsert=True
                )
                for _, r in merged.iterrows()
            ]
            stock_hl_col.bulk_write(hl_ops, ordered=False)
            return

        except Exception as e:
            if '429' in str(e) and attempt < 3:
                time.sleep(8 * (attempt + 1))
            else:
                raise


def _build_output(effective_date: str, stock_info_map: dict) -> list:
    """
    从 DB 读取当日盘中最高/最低价 + 历史极值，按指数构建新高新低列表。
    新高：今日 adj_high >= 历史 max_adj_high（盘中最高价创历史新高）
    新低：今日 adj_low  <= 历史 min_adj_low （盘中最低价创历史新低）
    """
    # 今日盘中高低（后复权）
    today_high_map: dict = {}
    today_low_map: dict  = {}
    for doc in kline_col.find(
        {"trade_date": effective_date},
        {"ts_code": 1, "adj_high": 1, "adj_low": 1, "_id": 0}
    ):
        today_high_map[doc["ts_code"]] = doc.get("adj_high", 0.0)
        today_low_map[doc["ts_code"]]  = doc.get("adj_low",  float("inf"))

    # 历史极值
    stock_hl_map: dict = {
        doc["ts_code"]: {
            "max": doc.get("max_adj_high", 0.0),
            "min": doc.get("min_adj_low",  float("inf")),
        }
        for doc in stock_hl_col.find(
            {}, {"ts_code": 1, "max_adj_high": 1, "min_adj_low": 1, "_id": 0}
        )
    }

    output = []
    for cfg in INDEX_HL_CONFIG:
        idx_doc = index_members_col.find_one({"index_code": cfg["db_code"]}, {"members": 1})
        members = set(idx_doc["members"]) if idx_doc else set()

        high_stocks, low_stocks = [], []
        for tc in members:
            if tc not in stock_info_map or tc not in stock_hl_map:
                continue
            info = stock_info_map[tc]
            hl   = stock_hl_map[tc]
            concepts = [info["industry"]] if info["industry"] else []

            th = today_high_map.get(tc)
            tl = today_low_map.get(tc)

            if th is not None and th >= hl["max"] * 0.9999 and info["days_listed"] >= 225:
                high_stocks.append({"code": tc.split(".")[0],
                                    "name": info["name"], "concepts": concepts})
            if tl is not None and tl <= hl["min"] * 1.0001:
                low_stocks.append({"code": tc.split(".")[0],
                                   "name": info["name"], "concepts": concepts})

        output.append({
            "indexName":  cfg["name"],
            "highCount":  len(high_stocks),
            "lowCount":   len(low_stocks),
            "highStocks": sorted(high_stocks, key=lambda x: x["name"]),
            "lowStocks":  sorted(low_stocks,  key=lambda x: x["name"]),
        })
    return output


def _run_compute():
    """
    后台线程：计算新高新低并更新缓存。
    - 存量数据：全部从本地 MongoDB 读取
    - 当日新数据：若未入库则调用 API（2 次），写入 DB 后再读取
    """
    try:
        if stock_hl_col.count_documents({}, limit=1) == 0:
            _hl_state["error"] = "数据库未初始化，请先运行：cd python_backend && python ingest.py"
            return

        effective_date = _effective_trade_date()

        # 加载股票基本信息
        target: set = set()
        stock_info_map: dict = {}
        for doc in stock_info_col.find(
            {}, {"ts_code": 1, "name": 1, "days_listed": 1, "industry": 1, "_id": 0}
        ):
            tc = doc["ts_code"]
            target.add(tc)
            stock_info_map[tc] = {
                "name":        doc.get("name", ""),
                "days_listed": doc.get("days_listed", 0),
                "industry":    doc.get("industry", ""),
            }

        # 若已过收盘且当日数据不在 DB，则拉取并存储（仅 2 次 API 调用）
        if _is_after_close():
            _fetch_and_store_date(effective_date, target)

        output = _build_output(effective_date, stock_info_map)

        _hl_cache["data"]       = output
        _hl_cache["trade_date"] = effective_date
        _hl_state["error"]      = None

    except Exception as e:
        _hl_state["error"] = str(e)
    finally:
        _hl_state["computing"] = False


def _scheduled_daily_update():
    """
    每个交易日 15:05 由调度器触发：
    1. 清除旧缓存
    2. 启动后台线程重新计算（拉新数据 + 读 DB）
    """
    now = datetime.datetime.now()
    # 只在周一到周五执行
    if now.weekday() >= 5:
        return

    with _hl_lock:
        # 清缓存，强制重新拉取今日数据
        _hl_cache["data"]       = None
        _hl_cache["trade_date"] = None
        _hl_state["error"]      = None

        if not _hl_state["computing"]:
            _hl_state["computing"] = True
            threading.Thread(target=_run_compute, daemon=True).start()


# ── 调度器：每个交易日 15:05 自动更新数据，15:30 自动截图 ─────────────────────
def _scheduled_screenshot():
    """每个交易日 15:30 触发截图（数据更新完成后留 25 分钟余量）。"""
    if datetime.datetime.now().weekday() >= 5:
        return
    try:
        from screenshot import run_daily_screenshot
        run_daily_screenshot()
    except Exception as e:
        print(f"[截图调度] 启动失败：{e}")


_scheduler = BackgroundScheduler(timezone="Asia/Shanghai")
_scheduler.add_job(_scheduled_daily_update, 'cron',
                   day_of_week='mon-fri', hour=_CLOSE_HOUR, minute=_CLOSE_MINUTE)
_scheduler.add_job(_scheduled_screenshot, 'cron',
                   day_of_week='mon-fri', hour=15, minute=30)
_scheduler.start()

# ── 服务启动时触发一次计算 ────────────────────────────────────────────────────
def _startup_compute():
    with _hl_lock:
        if not _hl_state["computing"]:
            _hl_state["computing"] = True
            threading.Thread(target=_run_compute, daemon=True).start()

threading.Thread(target=_startup_compute, daemon=True).start()


@app.get("/api/markets/new-high-low")
def new_high_low():
    if _hl_cache["data"] is not None:
        return _hl_cache["data"]

    if _hl_state["error"]:
        return {"status": "error", "message": _hl_state["error"]}

    with _hl_lock:
        if not _hl_state["computing"]:
            _hl_state["computing"] = True
            threading.Thread(target=_run_compute, daemon=True).start()

    return {"status": "computing"}


# ── Hot Concepts ─────────────────────────────────────────────────────────────
_hot_cache: dict = {"data": None, "ts": 0.0}

@app.get("/api/markets/hot-concepts")
def hot_concepts():
    if _hot_cache["data"] is not None and (time.time() - _hot_cache["ts"]) < 3600:
        return _hot_cache["data"]

    # 1. Build last 25 candidate weekdays (20 for rolling + buffer)
    today = datetime.date.today()
    cand_dates = []
    d = today
    while len(cand_dates) < 25:
        if d.weekday() < 5:
            cand_dates.append(d.strftime('%Y%m%d'))
        d -= datetime.timedelta(days=1)

    # 2. Parallel fetch — one dc_index(trade_date=...) call per day
    def fetch_one(date_str: str):
        try:
            df = pro.dc_index(trade_date=date_str, idx_type='概念板块')
            if df is not None and not df.empty:
                return df[['ts_code', 'name', 'trade_date', 'pct_change']]
        except Exception:
            pass
        return None

    frames = []
    with ThreadPoolExecutor(max_workers=5) as ex:
        for r in ex.map(fetch_one, cand_dates):
            if r is not None:
                frames.append(r)

    if not frames:
        return []

    # 3. Compute 20-day cumulative return from chained daily pct_change
    big = pd.concat(frames, ignore_index=True)
    big['pct_change'] = pd.to_numeric(big['pct_change'], errors='coerce').fillna(0)
    big['trade_date'] = pd.to_datetime(big['trade_date'])
    big = big.sort_values(['ts_code', 'trade_date']).reset_index(drop=True)
    big['mult'] = 1 + big['pct_change'] / 100
    big['chg20'] = (
        big.groupby('ts_code')['mult']
        .transform(lambda x: x.rolling(20, min_periods=20).apply(lambda w: (w.prod() - 1) * 100, raw=True))
    )

    EXCLUDE_NAMES = {'昨日连板_含一字', '昨日涨停_含一字', '昨日涨停', '昨日首板', '昨日连板', '东方财富热股', '最近多板'}
    valid = big.dropna(subset=['chg20', 'name'])
    valid = valid[~valid['name'].isin(EXCLUDE_NAMES)]
    top_dates = sorted(valid['trade_date'].unique(), reverse=True)[:4]

    if len(top_dates) < 2:
        return []

    # Process oldest→newest so each day can compare against the previous day's ranks
    output = []
    prev_ranks: dict = {}

    for td in reversed(top_dates):
        day_df = valid[valid['trade_date'] == td].nlargest(20, 'chg20').reset_index(drop=True)
        curr_ranks: dict = {}
        concepts = []
        for i, (_, row) in enumerate(day_df.iterrows()):
            curr_rank = i + 1
            ts = row['ts_code']
            curr_ranks[ts] = curr_rank
            rank_change = (prev_ranks[ts] - curr_rank) if (prev_ranks and ts in prev_ranks) else 'new'
            concepts.append({
                "rank": curr_rank,
                "name": row['name'],
                "change_20d": round(float(row['chg20']), 2),
                "rankChange": rank_change,
            })
        prev_ranks = curr_ranks
        output.append({"date": td.strftime('%Y-%m-%d'), "concepts": concepts})

    # output is [T-3, T-2, T-1, T]; drop T-3 (reference-only) and reverse to newest-first
    output = list(reversed(output[1:]))

    _hot_cache["data"] = output
    _hot_cache["ts"] = time.time()
    return output


# ── Global Quote ──────────────────────────────────────────────────────────────
_quote_cache: dict = {}   # symbol -> {data, ts}
_QUOTE_TTL = 900          # 15 minutes


def _calc_kdj(high: pd.Series, low: pd.Series, close: pd.Series,
              period: int = 9, smooth: float = 1 / 3) -> float:
    """Return the latest KDJ D value (0–100 scale)."""
    lowest  = low.rolling(period, min_periods=1).min()
    highest = high.rolling(period, min_periods=1).max()
    denom   = (highest - lowest).replace(0, float("nan"))
    rsv     = (close - lowest) / denom * 100
    k       = rsv.ewm(alpha=smooth, adjust=False).mean()
    d       = k.ewm(alpha=smooth, adjust=False).mean()
    val     = d.iloc[-1]
    return round(float(val), 1) if pd.notna(val) else 50.0


def _calc_signal(kdj_d: float, above_ma200: bool) -> str:
    if kdj_d < 20 and above_ma200:
        return "BUY"
    if kdj_d > 80:
        return "SELL"
    if above_ma200 and kdj_d <= 65:
        return "HOLD"
    return "WATCH"


def _fetch_one_quote(symbol: str) -> dict:
    cached = _quote_cache.get(symbol)
    if cached and (time.time() - cached["ts"]) < _QUOTE_TTL:
        return cached["data"]
    try:
        ticker = yf.Ticker(symbol)
        hist   = ticker.history(period="210d")
        if hist is None or hist.empty or len(hist) < 2:
            return {"symbol": symbol, "error": "no data"}

        close      = hist["Close"]
        price      = float(close.iloc[-1])
        prev_close = float(close.iloc[-2])
        change_pct = round((price - prev_close) / prev_close * 100, 2) if prev_close else 0.0
        volume     = int(hist["Volume"].iloc[-1]) if pd.notna(hist["Volume"].iloc[-1]) else 0

        kdj_d = _calc_kdj(hist["High"], hist["Low"], close)

        # MA200: prefer Yahoo's precomputed value, fall back to rolling
        try:
            fi     = ticker.fast_info
            ma200  = float(fi.two_hundred_day_average)
        except Exception:
            ma200 = float(close.tail(200).mean()) if len(close) >= 200 else float(close.mean())
        above_ma200 = price > ma200

        # Market cap
        try:
            market_cap_b = round(float(ticker.fast_info.market_cap) / 1e9, 1)
        except Exception:
            market_cap_b = None

        # Name + PE (single info call, cached by yfinance)
        try:
            info     = ticker.info
            name     = info.get("shortName") or info.get("longName") or symbol
            pe_raw   = info.get("trailingPE")
            pe_ratio = None
            if pe_raw and pe_raw == pe_raw:  # not None, not NaN
                v = float(pe_raw)
                if math.isfinite(v):
                    pe_ratio = round(v, 1)
        except Exception:
            name     = symbol
            pe_ratio = None

        # Three-indicator trend (MA15 + DMI + 宝塔线), same logic as calculate_signals()
        _default_signals = {"composite_trend": "空头", "ma15_state": "数据不足",
                            "dmi_state": "数据不足", "tower_color": "宝塔未知"}
        try:
            # Normalise column names regardless of yfinance version
            _hist_renamed = hist.copy()
            _hist_renamed.columns = [str(c).split(',')[0].strip().lower()
                                     if ',' in str(c) else str(c).strip().lower()
                                     for c in hist.columns]
            _needed = {'open', 'high', 'low', 'close'}
            if _needed.issubset(set(_hist_renamed.columns)):
                sig_df = _hist_renamed[['open', 'high', 'low', 'close']].dropna().reset_index(drop=True)
                signals = calculate_signals(sig_df) if len(sig_df) >= 15 else _default_signals
            else:
                signals = _default_signals
        except Exception as _e:
            print(f"[quote] {symbol} signal error: {_e}")
            signals = _default_signals

        result = {
            "symbol":           symbol,
            "name":             name,
            "price":            round(price, 4),
            "change_pct":       change_pct,
            "volume":           volume,
            "market_cap_b":     market_cap_b,
            "pe_ratio":         pe_ratio,
            "kdj_d":            kdj_d,
            "above_ma200":      above_ma200,
            "signal":           _calc_signal(kdj_d, above_ma200),
            "composite_trend":  signals["composite_trend"],
            "ma15_state":       signals["ma15_state"],
            "dmi_state":        signals["dmi_state"],
            "tower_color":      signals["tower_color"],
        }
        _quote_cache[symbol] = {"data": result, "ts": time.time()}
        return result

    except Exception as e:
        return {"symbol": symbol, "error": str(e)}


@app.get("/api/globaltrade/quote")
def globaltrade_quote(symbols: str = ""):
    """
    Fetch real-time quotes for given symbols.
    Usage: GET /api/globaltrade/quote?symbols=NVDA,AAPL,BTC-USD
    """
    sym_list = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    if not sym_list:
        return []
    workers = min(len(sym_list), 8)
    with ThreadPoolExecutor(max_workers=workers) as ex:
        results = list(ex.map(_fetch_one_quote, sym_list))
    return results


@app.get("/api/globaltrade/search")
def globaltrade_search(q: str = ""):
    """
    Search for stock symbols via Yahoo Finance.
    Usage: GET /api/globaltrade/search?q=AAPL
    """
    if not q or len(q.strip()) < 1:
        return []
    try:
        url = (
            "https://query1.finance.yahoo.com/v1/finance/search"
            f"?q={q}&quotesCount=8&newsCount=0&listsCount=0&enableFuzzyQuery=false"
        )
        headers = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}
        resp = requests.get(url, headers=headers, timeout=5)
        data = resp.json()
        quotes = data.get("quotes", [])
        allowed_types = {"EQUITY", "ETF", "CRYPTOCURRENCY", "INDEX", "FUTURE", "MUTUALFUND"}
        results = []
        for item in quotes:
            symbol = item.get("symbol", "")
            name   = item.get("shortname") or item.get("longname") or symbol
            qtype  = item.get("quoteType", "")
            exch   = item.get("exchDisp", "")
            if symbol and qtype in allowed_types:
                results.append({"symbol": symbol, "name": name, "type": qtype, "exchange": exch})
        return results[:8]
    except Exception as e:
        print(f"[search] error: {e}")
        return []
