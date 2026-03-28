#!/usr/bin/env python3
"""
历史 K 线数据初始化脚本（一次性运行）
用法：cd python_backend && python ingest.py

功能：
  1. 股票基本信息 → stock_info
  2. 指数成分股   → index_members
  3. 全历史日线   → kline_daily  (1990-11-01 至今，支持断点续传)
  4. 历史最高/低  → stock_hl     (MongoDB aggregation 一次性计算)

后续每日增量更新由 main.py 在接口调用时自动完成（仅需 2 次 API 调用）。
"""

import datetime
import os
import time
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
import tinyshare as ts
from dotenv import load_dotenv
from pymongo import UpdateOne
from pymongo.errors import BulkWriteError

from db import (
    ensure_indexes,
    index_members_col,
    kline_col,
    stock_hl_col,
    stock_info_col,
)

# ── API 初始化 ─────────────────────────────────────────────────────────────────
load_dotenv()
ts.set_token(os.environ["TUSHARE_TOKEN"])
pro = ts.pro_api()

INDEX_HL_CONFIG = [
    {"name": "沪深两市",     "code": None},
    {"name": "上证50指数",   "code": "000016.SH"},
    {"name": "沪深300指数",  "code": "000300.SH"},
    {"name": "中证500指数",  "code": "000905.SH"},
    {"name": "中证1000指数", "code": "000852.SH"},
]


# ── 辅助函数 ───────────────────────────────────────────────────────────────────
def _weekdays_since(start: str, end: str) -> list[str]:
    dates, d = [], datetime.datetime.strptime(start, '%Y%m%d').date()
    e = datetime.datetime.strptime(end, '%Y%m%d').date()
    while d <= e:
        if d.weekday() < 5:
            dates.append(d.strftime('%Y%m%d'))
        d += datetime.timedelta(days=1)
    return dates


def _effective_trade_date() -> str:
    """最近一个有市场数据的交易日（处理节假日 / 盘中调用）。"""
    for delta in range(7):
        d = (datetime.date.today() - datetime.timedelta(days=delta)).strftime('%Y%m%d')
        try:
            ref = pro.daily(trade_date=d, fields='ts_code,close')
            if ref is not None and not ref.empty:
                return d
        except Exception:
            time.sleep(2)
    return datetime.date.today().strftime('%Y%m%d')


# ── Step 1：股票基本信息 ────────────────────────────────────────────────────────
def ingest_stock_basic() -> set:
    """获取所有上市 A 股（排除北交所、新三板）并写入 stock_info。返回 ts_code 集合。"""
    print("Step 1 / 4  获取股票基本信息...")
    basic_df = pro.stock_basic(
        exchange='', list_status='L',
        fields='ts_code,name,list_date,exchange,industry'
    )
    today_date = datetime.date.today()
    ops, ts_codes = [], set()

    for _, row in basic_df.iterrows():
        ts_code = str(row['ts_code'])
        if str(row.get('exchange', '')).upper() == 'BSE':
            continue
        prefix = ts_code.split('.')[0]
        if prefix.startswith('4') or prefix.startswith('8'):
            continue

        list_date_str = str(row.get('list_date') or '')
        days_listed = 0
        if len(list_date_str) == 8:
            try:
                days_listed = (today_date -
                               datetime.datetime.strptime(list_date_str, '%Y%m%d').date()).days
            except Exception:
                pass

        doc = {
            "ts_code":     ts_code,
            "name":        str(row.get('name') or ''),
            "list_date":   list_date_str,
            "days_listed": days_listed,
            "industry":    str(row.get('industry') or ''),
        }
        ops.append(UpdateOne({"ts_code": ts_code}, {"$set": doc}, upsert=True))
        ts_codes.add(ts_code)

    stock_info_col.bulk_write(ops, ordered=False)
    print(f"  → 写入 {len(ops)} 只股票")
    return ts_codes


# ── Step 2：指数成分股 ──────────────────────────────────────────────────────────
def ingest_index_members(all_ts_codes: set):
    print("Step 2 / 4  获取指数成分股...")
    for cfg in INDEX_HL_CONFIG:
        db_code = "ALL" if cfg['code'] is None else cfg['code']

        if cfg['code'] is None:
            members = list(all_ts_codes)
        else:
            try:
                df = pro.index_weight(index_code=cfg['code'])
                if df is not None and not df.empty and 'con_code' in df.columns:
                    latest = df['trade_date'].max()
                    members = df[df['trade_date'] == latest]['con_code'].tolist()
                else:
                    members = []
            except Exception as e:
                print(f"  警告: {cfg['name']} 获取失败: {e}")
                members = []

        index_members_col.update_one(
            {"index_code": db_code},
            {"$set": {"index_code": db_code, "index_name": cfg['name'], "members": members}},
            upsert=True
        )
        print(f"  → {cfg['name']}: {len(members)} 只")


# ── Step 3：全历史日线 K 线 ────────────────────────────────────────────────────
def _fetch_and_store_day(date_str: str, target: set) -> int:
    """拉取单日全市场最高/最低/收盘价 + 复权因子，写入 kline_daily。返回写入条数。"""
    for attempt in range(4):
        try:
            daily = pro.daily(trade_date=date_str, fields='ts_code,high,low,close')
            adj   = pro.adj_factor(trade_date=date_str, fields='ts_code,adj_factor')
            if daily is None or daily.empty or adj is None or adj.empty:
                return 0

            merged = daily.merge(adj, on='ts_code', how='inner')
            merged = merged[merged['ts_code'].isin(target)]
            af = pd.to_numeric(merged['adj_factor'], errors='coerce')
            merged['adj_high']  = pd.to_numeric(merged['high'],  errors='coerce') * af
            merged['adj_low']   = pd.to_numeric(merged['low'],   errors='coerce') * af
            merged['adj_close'] = pd.to_numeric(merged['close'], errors='coerce') * af
            merged = merged.dropna(subset=['adj_high', 'adj_low', 'adj_close'])
            if merged.empty:
                return 0

            # 使用 $set 而非 $setOnInsert：重跑时自动补全旧记录的 adj_high/adj_low 字段
            ops = [
                UpdateOne(
                    {"ts_code": r['ts_code'], "trade_date": date_str},
                    {"$set": {
                        "ts_code":    r['ts_code'],
                        "trade_date": date_str,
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
            try:
                kline_col.bulk_write(ops, ordered=False)
            except BulkWriteError:
                pass
            return len(ops)

        except Exception as e:
            if '429' in str(e) and attempt < 3:
                time.sleep(8 * (attempt + 1))
            else:
                return 0
    return 0


def ingest_history(target: set):
    """
    断点续传：
    - 已有 adj_high 字段的交易日 → 跳过
    - 无 adj_high 字段（旧数据）或缺失的交易日 → 重新拉取并更新
    """
    print("Step 3 / 4  获取全历史日线数据（1990-11-01 至今）...")
    print("  提示：若中途中断，可重新运行本脚本，已入库日期自动跳过")

    effective_date = _effective_trade_date()
    all_dates = _weekdays_since('19901101', effective_date)

    # 只跳过已有 adj_high 字段的日期（旧记录缺该字段，需要重新拉取）
    existing = set(
        doc['trade_date']
        for doc in kline_col.find(
            {"adj_high": {"$exists": True}},
            {"trade_date": 1, "_id": 0}
        ).distinct("trade_date")
        # distinct 不支持 filter，改用 aggregate
    ) if False else set(
        kline_col.distinct("trade_date", {"adj_high": {"$exists": True}})
    )

    missing = [d for d in all_dates if d not in existing]

    print(f"  已有 adj_high 的交易日：{len(existing)} 个 | 需补充/更新：{len(missing)} 个")
    if not missing:
        print("  → 数据已是最新")
        return

    total, t0 = 0, time.time()

    def _proc(date_str):
        return date_str, _fetch_and_store_day(date_str, target)

    with ThreadPoolExecutor(max_workers=2) as ex:
        for i, (date_str, count) in enumerate(ex.map(_proc, missing), 1):
            total += count
            if i % 100 == 0 or i == len(missing):
                elapsed = time.time() - t0
                eta = elapsed / i * (len(missing) - i) if i < len(missing) else 0
                print(f"  [{i:>4}/{len(missing)}] {date_str}  累计 {total:>7} 条  "
                      f"已用 {elapsed/60:.1f}min  剩余 {eta/60:.1f}min")

    print(f"  → 完成，共写入/更新 {total} 条")


# ── Step 4：计算各股历史最高价 / 最低价（盘中极值） ──────────────────────────────
def compute_stock_hl():
    """
    全量聚合 kline_daily：
    - max_adj_high：历史最高后复权盘中最高价
    - min_adj_low ：历史最低后复权盘中最低价
    """
    print("Step 4 / 4  计算历史最高/最低复权价（盘中极值，MongoDB aggregation）...")

    pipeline = [
        {"$group": {
            "_id":         "$ts_code",
            "max_adj_high": {"$max": "$adj_high"},
            "min_adj_low":  {"$min": "$adj_low"},
        }}
    ]

    ops, batch = [], 500
    for doc in kline_col.aggregate(pipeline, allowDiskUse=True):
        ops.append(UpdateOne(
            {"ts_code": doc["_id"]},
            {"$set": {
                "ts_code":       doc["_id"],
                "max_adj_high":  doc["max_adj_high"],
                "min_adj_low":   doc["min_adj_low"],
            }},
            upsert=True
        ))
        if len(ops) >= batch:
            stock_hl_col.bulk_write(ops, ordered=False)
            ops = []
    if ops:
        stock_hl_col.bulk_write(ops, ordered=False)

    count = stock_hl_col.count_documents({})
    print(f"  → stock_hl 完成，共 {count} 只股票")


# ── 入口 ───────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    print("=" * 60)
    print("量化数据库初始化")
    print("=" * 60)
    print()

    ensure_indexes()
    all_ts_codes = ingest_stock_basic()
    ingest_index_members(all_ts_codes)
    ingest_history(all_ts_codes)
    compute_stock_hl()

    print()
    print("=" * 60)
    print("初始化完成！重启后端服务后可直接使用新高新低功能。")
    print("=" * 60)
