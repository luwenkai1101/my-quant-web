"""
每日自动截图脚本
- 截取首页三个部分，保存到桌面
- 可独立运行：python screenshot.py
- 也可由 launchd 或 main.py 调度器自动调用
- 非 A 股交易日（节假日）自动跳过
"""

import datetime
import io
import os
import pathlib
import subprocess
import threading
import time
from typing import Optional

import tinyshare as ts
from dotenv import load_dotenv
from PIL import Image
from playwright.sync_api import sync_playwright

load_dotenv()
_pro = ts.pro_api(os.environ["TUSHARE_TOKEN"])

FRONTEND_URL = "http://127.0.0.1:3000"
BACKEND_URL  = "http://127.0.0.1:8000"
DESKTOP      = pathlib.Path.home() / "Desktop"
PROJECT_DIR  = pathlib.Path(__file__).parent.parent

SECTIONS = [
    {"label": "1_市场指数概览", "heading": "1. 三大市场指数多空概览"},
    {"label": "2_热点概念跟踪", "heading": "2. A股热点概念跟踪（20日涨幅榜）"},
    {"label": "3_新高新低股票", "heading": "3. 新高新低股票"},
]


def _is_trading_day(date_str: Optional[str] = None) -> bool:
    """查询 A 股交易日历，今日是否为交易日（非交易日返回 False）。"""
    if date_str is None:
        date_str = datetime.date.today().strftime('%Y%m%d')
    try:
        df = _pro.trade_cal(exchange='SSE', start_date=date_str, end_date=date_str,
                            fields='cal_date,is_open')
        if df is not None and not df.empty:
            return int(df.iloc[0]['is_open']) == 1
    except Exception as e:
        print(f"[截图] 交易日查询失败，默认视为交易日：{e}")
    return True  # 查询失败时保守处理，继续截图


def _server_running(url: str) -> bool:
    import urllib.request
    try:
        urllib.request.urlopen(url, timeout=3)
        return True
    except Exception:
        return False


def _ensure_server():
    if _server_running(FRONTEND_URL) and _server_running(BACKEND_URL):
        print("[截图] 服务已运行")
        return
    print("[截图] 服务未运行，正在启动...")
    subprocess.Popen(
        ["bash", str(PROJECT_DIR / "start.sh")],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for i in range(60):
        time.sleep(2)
        if _server_running(FRONTEND_URL) and _server_running(BACKEND_URL):
            print(f"[截图] 服务启动完成（{(i+1)*2}秒）")
            time.sleep(3)
            return
    print("[截图] 警告：服务启动超时，仍然尝试截图")


def _abs_top(page, heading_text: str) -> Optional[int]:
    """获取标题在完整页面中的绝对 Y 坐标（像素）。"""
    return page.evaluate("""
        (text) => {
            for (const el of document.querySelectorAll('h2')) {
                if (el.textContent.includes(text)) {
                    return Math.round(el.getBoundingClientRect().top + window.scrollY);
                }
            }
            return null;
        }
    """, heading_text)


def take_screenshots(date_str: Optional[str] = None) -> list:
    if date_str is None:
        date_str = datetime.date.today().strftime('%Y%m%d')

    if not _is_trading_day(date_str):
        print(f"[截图] {date_str} 非交易日，跳过截图")
        return []

    _ensure_server()
    saved = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        # 设置足够高的视口，full_page 截图时会自动扩展
        page = browser.new_page(viewport={"width": 1440, "height": 900})

        print(f"[截图] 打开 {FRONTEND_URL} ...")
        page.goto(FRONTEND_URL, wait_until="networkidle", timeout=30_000)

        # 等新高新低加载（最多 2 分钟）
        print("[截图] 等待页面数据加载...")
        for _ in range(24):
            text = page.locator("body").inner_text()
            if "新高" in text and "后台扫描" not in text and "加载失败" not in text:
                break
            page.wait_for_timeout(5_000)
        page.wait_for_timeout(1_000)

        # 截完整页面为字节流
        print("[截图] 截取完整页面...")
        full_bytes = page.screenshot(full_page=True)
        full_img   = Image.open(io.BytesIO(full_bytes))
        img_width, img_height = full_img.size

        # 获取各标题在全页中的绝对 Y 坐标
        tops = []
        for sec in SECTIONS:
            y = _abs_top(page, sec["heading"])
            tops.append(y)
            print(f"  {sec['label']} 绝对Y={y}")

        browser.close()

        # 按区域裁剪并保存
        for i, sec in enumerate(SECTIONS):
            top_y = tops[i]
            if top_y is None:
                print(f"  [跳过] 找不到 {sec['label']}")
                continue

            crop_top = max(0, top_y - 24)
            if i + 1 < len(SECTIONS) and tops[i + 1] is not None:
                crop_bottom = tops[i + 1] - 24
            else:
                crop_bottom = img_height

            crop_bottom = min(crop_bottom, img_height)
            if crop_bottom <= crop_top:
                print(f"  [跳过] {sec['label']} 裁剪区域无效")
                continue

            cropped = full_img.crop((0, crop_top, img_width, crop_bottom))
            fname   = DESKTOP / f"{date_str}_{sec['label']}.png"
            cropped.save(str(fname))
            saved.append(str(fname))
            print(f"  [截图] 已保存 → {fname}")

    return saved


def run_daily_screenshot():
    """供 APScheduler / launchd 调用。"""
    def _do():
        try:
            print("[截图任务] 开始执行...")
            paths = take_screenshots()
            print(f"[截图任务] 完成，共保存 {len(paths)} 张图片")
        except Exception as e:
            print(f"[截图任务] 失败：{e}")

    threading.Thread(target=_do, daemon=True).start()


if __name__ == "__main__":
    paths = take_screenshots()
    print("\n截图完成：")
    for p in paths:
        print(" ", p)
