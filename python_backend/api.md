# 量化数据库 API 参考

数据库：MongoDB `quantdb`（本地 `mongodb://localhost:27017`）
连接模块：`db.py`

---

## 集合总览

| 集合 | 用途 | 主键索引 |
|------|------|----------|
| `kline_daily` | 全历史日线（原始 + 复权收盘价） | `(ts_code, trade_date)` 唯一 |
| `stock_hl` | 每只股票历史最高/最低复权价 | `ts_code` 唯一 |
| `stock_info` | 股票基本信息 | `ts_code` 唯一 |
| `index_members` | 指数成分股列表 | `index_code` 唯一 |

---

## 1. kline_daily — 日线数据

### 文档结构

```json
{
  "ts_code":    "000001.SZ",
  "trade_date": "20260331",
  "high":        11.20,
  "low":         10.75,
  "close":       10.85,
  "adj_factor":  3.1416,
  "adj_high":    35.19,
  "adj_low":     33.77,
  "adj_close":   34.09
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `ts_code` | str | tushare 股票代码，格式 `000001.SZ` |
| `trade_date` | str | 交易日，格式 `YYYYMMDD` |
| `high` | float | 原始盘中最高价 |
| `low` | float | 原始盘中最低价 |
| `close` | float | 原始收盘价 |
| `adj_factor` | float | 后复权因子 |
| `adj_high` | float | 后复权盘中最高价 = `high × adj_factor` |
| `adj_low` | float | 后复权盘中最低价 = `low × adj_factor` |
| `adj_close` | float | 后复权收盘价 = `close × adj_factor` |

### 常用查询

```python
from db import kline_col

# 查询单只股票全部历史
kline_col.find({"ts_code": "000001.SZ"}).sort("trade_date", 1)

# 查询单只股票某时间段
kline_col.find({
    "ts_code":    "000001.SZ",
    "trade_date": {"$gte": "20240101", "$lte": "20261231"}
}).sort("trade_date", 1)

# 查询某交易日全市场（返回当日所有股票）
kline_col.find({"trade_date": "20260331"}, {"ts_code": 1, "adj_close": 1, "_id": 0})

# 查询某股票最新一条记录
kline_col.find_one({"ts_code": "000001.SZ"}, sort=[("trade_date", -1)])

# 聚合：计算单只股票历史最高复权价
list(kline_col.aggregate([
    {"$match": {"ts_code": "000001.SZ"}},
    {"$group": {"_id": "$ts_code", "max_adj": {"$max": "$adj_close"}}}
]))

# 查询多只股票某日收盘价（批量）
symbols = ["000001.SZ", "600519.SH", "300750.SZ"]
list(kline_col.find(
    {"ts_code": {"$in": symbols}, "trade_date": "20260331"},
    {"ts_code": 1, "adj_close": 1, "_id": 0}
))
```

---

## 2. stock_hl — 历史最高/最低复权价

### 文档结构

```json
{
  "ts_code":      "000001.SZ",
  "max_adj_high": 26.10,
  "min_adj_low":   3.05
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `ts_code` | str | 股票代码 |
| `max_adj_high` | float | 1990 年至今历史最高后复权**盘中最高价** |
| `min_adj_low` | float | 1990 年至今历史最低后复权**盘中最低价** |

> **新高/新低定义**：使用盘中极值（非收盘价），更准确反映当日是否触及历史价格极限。
> **维护方式**：`ingest.py` 初始化时全量聚合写入；此后 `main.py` 每日收盘后用 `$max`/`$min` 增量更新。

### 常用查询

```python
from db import stock_hl_col

# 查询单只股票历史高低
stock_hl_col.find_one({"ts_code": "000001.SZ"})

# 批量查询
symbols = ["000001.SZ", "600519.SH"]
list(stock_hl_col.find({"ts_code": {"$in": symbols}}))

# 判断某股今日是否创历史新高
hl = stock_hl_col.find_one({"ts_code": "000001.SZ"})
today_adj_close = 25.65
is_new_high = today_adj_close >= hl["max_adj_close"] * 0.9999

# 手动增量更新某只股票的高低（每日收盘后）
stock_hl_col.update_one(
    {"ts_code": "000001.SZ"},
    {
        "$max": {"max_adj_close": today_adj_close},
        "$min": {"min_adj_close": today_adj_close},
    },
    upsert=True
)
```

---

## 3. stock_info — 股票基本信息

### 文档结构

```json
{
  "ts_code":     "000001.SZ",
  "name":        "平安银行",
  "list_date":   "19910403",
  "days_listed": 12750,
  "industry":    "银行"
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `ts_code` | str | 股票代码 |
| `name` | str | 股票名称 |
| `list_date` | str | 上市日期，格式 `YYYYMMDD` |
| `days_listed` | int | 上市天数（`ingest.py` 运行当日计算） |
| `industry` | str | 所属行业（东方财富一级行业） |

> **注意**：`days_listed` 是快照值，不会自动更新。需精确天数时建议用 `list_date` 实时计算。

### 常用查询

```python
from db import stock_info_col
import datetime

# 查询单只股票信息
stock_info_col.find_one({"ts_code": "000001.SZ"})

# 查询某行业全部股票
list(stock_info_col.find({"industry": "银行"}, {"ts_code": 1, "name": 1, "_id": 0}))

# 查询上市满 225 天的股票（新高资格筛选）
list(stock_info_col.find({"days_listed": {"$gte": 225}}, {"ts_code": 1, "_id": 0}))

# 实时计算上市天数（不依赖快照）
today = datetime.date.today()
doc = stock_info_col.find_one({"ts_code": "000001.SZ"})
days = (today - datetime.datetime.strptime(doc["list_date"], "%Y%m%d").date()).days

# 获取全部股票代码集合（用于过滤）
all_codes = set(doc["ts_code"] for doc in stock_info_col.find({}, {"ts_code": 1, "_id": 0}))
```

---

## 4. index_members — 指数成分股

### 文档结构

```json
{
  "index_code": "000300.SH",
  "index_name": "沪深300指数",
  "members":    ["000001.SZ", "600519.SH", "..."]
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `index_code` | str | 指数代码；沪深两市全市场用 `"ALL"` |
| `index_name` | str | 指数名称 |
| `members` | list[str] | 成分股 ts_code 列表 |

### 支持的指数

| index_code | index_name |
|------------|------------|
| `ALL` | 沪深两市（全 A 股，排除北交所/新三板） |
| `000016.SH` | 上证50指数 |
| `000300.SH` | 沪深300指数 |
| `000905.SH` | 中证500指数 |
| `000852.SH` | 中证1000指数 |

### 常用查询

```python
from db import index_members_col

# 获取沪深300成分股列表
doc = index_members_col.find_one({"index_code": "000300.SH"})
members = set(doc["members"])  # → set of ts_codes

# 获取全市场股票（沪深两市）
doc = index_members_col.find_one({"index_code": "ALL"})
all_members = set(doc["members"])

# 判断某股是否在某指数内
"600519.SH" in set(doc["members"])
```

---

## 5. 跨集合联合查询示例

### 查某指数中今日创历史新高的股票

```python
from db import kline_col, stock_hl_col, stock_info_col, index_members_col

trade_date = "20260331"

# Step 1: 获取指数成分股
idx = index_members_col.find_one({"index_code": "000300.SH"})
members = set(idx["members"])

# Step 2: 今日复权收盘价
today_map = {
    doc["ts_code"]: doc["adj_close"]
    for doc in kline_col.find(
        {"trade_date": trade_date, "ts_code": {"$in": list(members)}},
        {"ts_code": 1, "adj_close": 1, "_id": 0}
    )
}

# Step 3: 历史最高
hl_map = {
    doc["ts_code"]: doc["max_adj_close"]
    for doc in stock_hl_col.find(
        {"ts_code": {"$in": list(members)}},
        {"ts_code": 1, "max_adj_close": 1, "_id": 0}
    )
}

# Step 4: 股票基本信息（筛选上市 ≥ 225 天）
info_map = {
    doc["ts_code"]: doc
    for doc in stock_info_col.find(
        {"ts_code": {"$in": list(members)}, "days_listed": {"$gte": 225}},
        {"ts_code": 1, "name": 1, "industry": 1, "_id": 0}
    )
}

# Step 5: 筛选新高
new_highs = [
    {"code": tc.split(".")[0], "name": info_map[tc]["name"], "industry": info_map[tc]["industry"]}
    for tc in members
    if tc in today_map and tc in hl_map and tc in info_map
    and today_map[tc] >= hl_map[tc] * 0.9999
]
```

### 查询某股票 K 线并计算 MA20

```python
import pandas as pd
from db import kline_col

cursor = kline_col.find(
    {"ts_code": "600519.SH", "trade_date": {"$gte": "20240101"}},
    {"trade_date": 1, "adj_close": 1, "_id": 0}
).sort("trade_date", 1)

df = pd.DataFrame(list(cursor))
df["ma20"] = df["adj_close"].rolling(20).mean()
```

---

## 6. 数据维护

### 手动触发今日数据更新

```python
# 在 main.py 的后台线程中已自动完成，也可手动调用：
from main import _fetch_store_today, _effective_trade_date
from db import stock_info_col

target = set(doc["ts_code"] for doc in stock_info_col.find({}, {"ts_code": 1, "_id": 0}))
_fetch_store_today(_effective_trade_date(), target)
```

### 重建 stock_hl（全量重算，如数据有误时使用）

```python
from db import kline_col, stock_hl_col
from pymongo import UpdateOne

pipeline = [
    {"$group": {
        "_id":           "$ts_code",
        "max_adj_close": {"$max": "$adj_close"},
        "min_adj_close": {"$min": "$adj_close"},
    }}
]
ops = [
    UpdateOne(
        {"ts_code": doc["_id"]},
        {"$set": {"ts_code": doc["_id"],
                  "max_adj_close": doc["max_adj_close"],
                  "min_adj_close": doc["min_adj_close"]}},
        upsert=True
    )
    for doc in kline_col.aggregate(pipeline, allowDiskUse=True)
]
stock_hl_col.bulk_write(ops, ordered=False)
```

### 检查数据库状态

```python
from db import kline_col, stock_hl_col, stock_info_col, index_members_col

print("kline_daily  :", kline_col.count_documents({}))
print("stock_hl     :", stock_hl_col.count_documents({}))
print("stock_info   :", stock_info_col.count_documents({}))
print("index_members:", index_members_col.count_documents({}))

latest = kline_col.find_one({}, sort=[("trade_date", -1)])
print("最新交易日    :", latest["trade_date"] if latest else "无数据")
```
