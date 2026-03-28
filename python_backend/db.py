"""
MongoDB connection module.
Collections:
  kline_daily     — {ts_code, trade_date, high, low, close, adj_factor, adj_high, adj_low, adj_close}
  stock_hl        — {ts_code, max_adj_high, min_adj_low}
  stock_info      — {ts_code, name, list_date, days_listed, industry}
  index_members   — {index_code, index_name, members: [...]}

新高定义：今日 adj_high >= max_adj_high（盘中最高价创历史新高）
新低定义：今日 adj_low  <= min_adj_low （盘中最低价创历史新低）
"""

from pymongo import MongoClient, ASCENDING

MONGO_URI = "mongodb://localhost:27017"

client           = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
db               = client["quantdb"]

kline_col         = db["kline_daily"]
stock_hl_col      = db["stock_hl"]
stock_info_col    = db["stock_info"]
index_members_col = db["index_members"]


def ensure_indexes():
    kline_col.create_index(
        [("ts_code", ASCENDING), ("trade_date", ASCENDING)],
        unique=True, background=True)
    kline_col.create_index([("trade_date", ASCENDING)], background=True)
    stock_hl_col.create_index([("ts_code", ASCENDING)], unique=True, background=True)
    stock_info_col.create_index([("ts_code", ASCENDING)], unique=True, background=True)
    index_members_col.create_index([("index_code", ASCENDING)], unique=True, background=True)
