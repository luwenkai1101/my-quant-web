'use client';

import { useEffect, useState } from 'react';

// NYSE 交易时段（均为 ET 本地时间，分钟数）
const PRE_MARKET_OPEN  = 4  * 60;       // 04:00
const MARKET_OPEN      = 9  * 60 + 30;  // 09:30
const MARKET_CLOSE     = 16 * 60;       // 16:00
const AFTER_HOURS_CLOSE = 20 * 60;      // 20:00

type Session = 'PRE' | 'OPEN' | 'AFTER' | 'CLOSED';

interface MarketState {
  timeStr: string;   // HH:MM:SS
  dateStr: string;   // MM/DD (周X)
  tzLabel: string;   // EDT or EST
  session: Session;
  sessionLabel: string;
  dotColor: string;
}

/** 判断某个 UTC 时间是否处于美国夏令时（EDT，UTC-4）
 *  规则：3月第二个周日 02:00 → 11月第一个周日 02:00
 */
function isEDT(utcMs: number): boolean {
  const d = new Date(utcMs);
  const year = d.getUTCFullYear();

  // 3月第二个周日
  const marchStart = new Date(Date.UTC(year, 2, 1));
  const marchDay   = marchStart.getUTCDay(); // 0=Sun
  const dstStart   = new Date(Date.UTC(year, 2, (marchDay === 0 ? 8 : 8 + (7 - marchDay)) + 7, 7)); // 02:00 ET = 07:00 UTC (EST)

  // 11月第一个周日
  const novStart = new Date(Date.UTC(year, 10, 1));
  const novDay   = novStart.getUTCDay();
  const dstEnd   = new Date(Date.UTC(year, 10, novDay === 0 ? 1 : 8 - novDay, 6)); // 02:00 ET = 06:00 UTC (EDT)

  return utcMs >= dstStart.getTime() && utcMs < dstEnd.getTime();
}

function getMarketState(now: Date): MarketState {
  const utcMs  = now.getTime();
  const edt    = isEDT(utcMs);
  const offset = edt ? -4 : -5;          // hours from UTC
  const tzLabel = edt ? 'EDT' : 'EST';

  // ET 本地时刻
  const etMs   = utcMs + offset * 3600_000;
  const etDate = new Date(etMs);
  const hh = etDate.getUTCHours();
  const mm = etDate.getUTCMinutes();
  const ss = etDate.getUTCSeconds();
  const totalMin = hh * 60 + mm;

  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(hh)}:${pad(mm)}:${pad(ss)}`;

  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dow = etDate.getUTCDay();
  const mon = etDate.getUTCMonth() + 1;
  const day = etDate.getUTCDate();
  const dateStr = `${mon}/${pad(day)} ${weekdays[dow]}`;

  let session: Session;
  let sessionLabel: string;
  let dotColor: string;

  // 周末全天关市
  if (dow === 0 || dow === 6) {
    session = 'CLOSED';
    sessionLabel = '休市（周末）';
    dotColor = 'bg-gray-400';
  } else if (totalMin < PRE_MARKET_OPEN || totalMin >= AFTER_HOURS_CLOSE) {
    session = 'CLOSED';
    sessionLabel = '休市';
    dotColor = 'bg-gray-400';
  } else if (totalMin < MARKET_OPEN) {
    session = 'PRE';
    sessionLabel = '盘前交易';
    dotColor = 'bg-yellow-400';
  } else if (totalMin < MARKET_CLOSE) {
    session = 'OPEN';
    sessionLabel = '正式开盘';
    dotColor = 'bg-green-500';
  } else {
    session = 'AFTER';
    sessionLabel = '盘后交易';
    dotColor = 'bg-blue-400';
  }

  return { timeStr, dateStr, tzLabel, session, sessionLabel, dotColor };
}

const SESSION_TEXT: Record<Session, string> = {
  PRE:    'text-yellow-600',
  OPEN:   'text-green-600',
  AFTER:  'text-blue-500',
  CLOSED: 'text-gray-400',
};

export default function NYSEClock() {
  const [state, setState] = useState<MarketState | null>(null);

  useEffect(() => {
    setState(getMarketState(new Date()));
    const id = setInterval(() => setState(getMarketState(new Date())), 1000);
    return () => clearInterval(id);
  }, []);

  if (!state) return null;

  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-gray-100 border border-gray-200 rounded-md select-none">
      {/* Status dot */}
      <span className={`w-2 h-2 rounded-full shrink-0 ${state.dotColor} ${state.session === 'OPEN' ? 'animate-pulse' : ''}`} />

      <div className="text-xs leading-tight">
        {/* Row 1: time + tz */}
        <div className="flex items-baseline gap-1">
          <span className="font-mono font-semibold text-gray-800 text-sm tabular-nums">{state.timeStr}</span>
          <span className="text-gray-400">{state.tzLabel}</span>
        </div>
        {/* Row 2: date + session */}
        <div className="flex items-center gap-1.5 mt-0.5">
          <span className="text-gray-400">{state.dateStr}</span>
          <span className={`font-medium ${SESSION_TEXT[state.session]}`}>{state.sessionLabel}</span>
        </div>
        {/* Row 3: hours hint */}
        <div className="text-gray-400 mt-0.5">
          开盘 09:30 · 收盘 16:00 {state.tzLabel}
        </div>
      </div>
    </div>
  );
}
