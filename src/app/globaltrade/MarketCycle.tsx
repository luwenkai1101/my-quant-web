'use client';

import { useEffect, useState } from 'react';

// ─── Types ─────────────────────────────────────────────────────────────────────

type CyclePhase    = 'TROUGH' | 'RECOVERY' | 'OVERHEATING' | 'DECLINE';
type FedStance     = 'HAWKISH' | 'NEUTRAL' | 'DOVISH';
type PBOCStance    = 'TIGHTENING' | 'NEUTRAL' | 'EASING';
type TradeStatus   = 'ESCALATING' | 'STABLE' | 'DE_ESCALATING';
type NewsSentiment = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
type NewsCategory  = 'FED' | 'TRADE' | 'CHINA_MACRO' | 'US_MACRO';

interface MacroNews {
  id: string;
  title: string;
  source: string;
  date: string;
  sentiment: NewsSentiment;
  category: NewsCategory;
}

interface MarketCycleData {
  heat_score: number;          // 0–100
  phase: CyclePhase;
  phase_confidence: number;    // 0–100

  us: {
    fed_stance: FedStance;
    fed_rate: number;
    sp500_ytd: number;
    nasdaq_ytd: number;
    unemployment: number;
    cpi_yoy: number;
    pmi: number;
  };

  cn: {
    pboc_stance: PBOCStance;
    lpr_1y: number;
    csi300_ytd: number;
    gdp_yoy: number;
    cpi_yoy: number;
    pmi: number;
  };

  trade: {
    tension_score: number;   // 0–100
    status: TradeStatus;
    latest_event: string;
  };

  news: MacroNews[];
  updated_at: string;
}

// ─── Howard Marks phase metadata ───────────────────────────────────────────────

/**
 * 霍华德·马克斯周期理论：
 * 市场在极度悲观与极度乐观之间不断钟摆式摆动，
 * 精准识别当前所处阶段，是控制风险的核心能力。
 */
const PHASE_META: Record<CyclePhase, {
  label: string;
  en: string;
  sub: string;
  marks_quote: string;
  verdict: string;
  verdict_color: string;
  stars: number;
  accent: string;
  badgeBg: string;
  gaugeBg: string;
  segColor: string;
}> = {
  TROUGH: {
    label: '低谷',
    en: 'Trough',
    sub: '信用极度收缩，市场情绪至暗，估值历史低位',
    marks_quote: '"没有人愿意在低谷买入，但那恰恰是最佳时机。"',
    verdict: '绝佳买点',
    verdict_color: 'text-blue-600',
    stars: 5,
    accent: 'text-blue-600',
    badgeBg: 'bg-blue-100 text-blue-700 border-blue-200',
    gaugeBg: 'bg-blue-50 border-blue-100',
    segColor: '#3b82f6',
  },
  RECOVERY: {
    label: '恢复期',
    en: 'Recovery',
    sub: '基本面触底改善，信用逐步扩张，风险溢价下降',
    marks_quote: '"周期性上升最初由理性驱动，之后才被情绪放大。"',
    verdict: '布局良机',
    verdict_color: 'text-emerald-600',
    stars: 4,
    accent: 'text-emerald-600',
    badgeBg: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    gaugeBg: 'bg-emerald-50 border-emerald-100',
    segColor: '#10b981',
  },
  OVERHEATING: {
    label: '过热期',
    en: 'Overheating',
    sub: '贪婪泛滥，风险被严重低估，估值偏离基本面',
    marks_quote: '"牛市三阶段：聪明人进场，普通人跟进，最终所有人都入场。"',
    verdict: '谨慎减仓',
    verdict_color: 'text-amber-600',
    stars: 2,
    accent: 'text-amber-600',
    badgeBg: 'bg-amber-100 text-amber-700 border-amber-200',
    gaugeBg: 'bg-amber-50 border-amber-100',
    segColor: '#f59e0b',
  },
  DECLINE: {
    label: '衰退期',
    en: 'Decline',
    sub: '基本面恶化，流动性收缩，下行自我强化',
    marks_quote: '"当所有人都相信某物没有风险时，风险才真正降临。"',
    verdict: '规避风险',
    verdict_color: 'text-red-600',
    stars: 1,
    accent: 'text-red-600',
    badgeBg: 'bg-red-100 text-red-700 border-red-200',
    gaugeBg: 'bg-red-50 border-red-100',
    segColor: '#ef4444',
  },
};

// ─── SVG Gauge ─────────────────────────────────────────────────────────────────

function CycleGauge({ score, phase }: { score: number; phase: CyclePhase }) {
  const cx = 150, cy = 138, r = 100;

  /** Convert math angle (0°=right, 90°=up) to SVG coordinate */
  const toXY = (deg: number, radius = r) => ({
    x: cx + radius * Math.cos((deg * Math.PI) / 180),
    y: cy - radius * Math.sin((deg * Math.PI) / 180),
  });

  /** Arc path from startAngle → endAngle along the top half (sweep-flag=1 = clockwise on screen) */
  const arc = (a1: number, a2: number, radius = r) => {
    const s = toXY(a1, radius);
    const e = toXY(a2, radius);
    const large = Math.abs(a1 - a2) >= 180 ? 1 : 0;
    return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
  };

  // score 0→180°, score 100→0°
  const needleDeg = 180 - score * 1.8;
  const tip = toXY(needleDeg, r - 8);
  const b1  = { x: cx + 7 * Math.cos(((needleDeg + 90) * Math.PI) / 180), y: cy - 7 * Math.sin(((needleDeg + 90) * Math.PI) / 180) };
  const b2  = { x: cx + 7 * Math.cos(((needleDeg - 90) * Math.PI) / 180), y: cy - 7 * Math.sin(((needleDeg - 90) * Math.PI) / 180) };

  const segments: Array<{ a1: number; a2: number; color: string; p: CyclePhase; label: string }> = [
    { a1: 180, a2: 135, color: '#3b82f6', p: 'TROUGH',      label: '低谷' },
    { a1: 135, a2:  90, color: '#10b981', p: 'RECOVERY',    label: '恢复' },
    { a1:  90, a2:  45, color: '#f59e0b', p: 'OVERHEATING', label: '过热' },
    { a1:  45, a2:   0, color: '#ef4444', p: 'DECLINE',     label: '衰退' },
  ];

  return (
    <svg viewBox="0 0 300 175" className="w-full max-w-xs mx-auto select-none">
      {/* Gray background track */}
      <path d={arc(180, 0)} fill="none" stroke="#f3f4f6" strokeWidth="24" strokeLinecap="butt" />

      {/* Colored phase segments */}
      {segments.map((s) => (
        <path
          key={s.label}
          d={arc(s.a1, s.a2)}
          fill="none"
          stroke={s.color}
          strokeWidth="24"
          strokeLinecap="butt"
          opacity={phase === s.p ? 1 : 0.28}
        />
      ))}

      {/* Boundary ticks */}
      {[180, 135, 90, 45, 0].map((a) => {
        const o = toXY(a, r + 4);
        const i = toXY(a, r - 16);
        return <line key={a} x1={o.x} y1={o.y} x2={i.x} y2={i.y} stroke="#d1d5db" strokeWidth="1.5" />;
      })}

      {/* Segment labels */}
      {segments.map((s) => {
        const mid = (s.a1 + s.a2) / 2;
        const p   = toXY(mid, r + 22);
        return (
          <text key={s.label} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle"
            fontSize="10" fontWeight={phase === s.p ? '700' : '400'}
            fill={phase === s.p ? '#374151' : '#9ca3af'}>
            {s.label}
          </text>
        );
      })}

      {/* Score ticks */}
      {[0, 25, 50, 75, 100].map((v) => {
        const p = toXY(180 - v * 1.8, r - 33);
        return (
          <text key={v} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle"
            fontSize="7" fill="#d1d5db">{v}</text>
        );
      })}

      {/* Needle */}
      <polygon
        points={`${tip.x.toFixed(2)},${tip.y.toFixed(2)} ${b1.x.toFixed(2)},${b1.y.toFixed(2)} ${b2.x.toFixed(2)},${b2.y.toFixed(2)}`}
        fill="#111827"
      />
      <circle cx={cx} cy={cy} r="10" fill="#111827" />
      <circle cx={cx} cy={cy} r="5"  fill="white" />

      {/* Score + label */}
      <text x={cx} y={cy + 26} textAnchor="middle" fontSize="30" fontWeight="800" fill="#111827" fontFamily="monospace">
        {score}
      </text>
      <text x={cx} y={cy + 43} textAnchor="middle" fontSize="9.5" fill="#9ca3af">
        热度指数 / 100
      </text>
    </svg>
  );
}

// ─── Stars ─────────────────────────────────────────────────────────────────────

function StarRating({ count }: { count: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} viewBox="0 0 16 16" className="w-4 h-4">
          <polygon
            points="8,1 10,6 15,6 11,9.5 12.5,15 8,12 3.5,15 5,9.5 1,6 6,6"
            fill={i <= count ? '#fbbf24' : '#e5e7eb'}
          />
        </svg>
      ))}
    </div>
  );
}

// ─── Macro Indicator Row ───────────────────────────────────────────────────────

function MacroRow({ label, value, sub, trend }: {
  label: string; value: string; sub?: string; trend?: 'UP' | 'DOWN' | 'FLAT' | 'GOOD' | 'WARN';
}) {
  const trendEl =
    trend === 'UP'   ? <span className="text-emerald-500 text-xs ml-1">↑</span> :
    trend === 'DOWN' ? <span className="text-red-500 text-xs ml-1">↓</span> :
    trend === 'GOOD' ? <span className="text-emerald-500 text-xs ml-1">●</span> :
    trend === 'WARN' ? <span className="text-amber-500 text-xs ml-1">●</span> : null;

  return (
    <div className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
      <div>
        <div className="text-xs text-gray-500">{label}</div>
        {sub && <div className="text-xs text-gray-400">{sub}</div>}
      </div>
      <div className="text-right">
        <div className="flex items-center justify-end">
          <span className="text-sm font-mono font-semibold text-gray-800">{value}</span>
          {trendEl}
        </div>
      </div>
    </div>
  );
}

// ─── Fed / PBOC stance badge ───────────────────────────────────────────────────

function StanceBadge({ stance }: { stance: FedStance | PBOCStance }) {
  const map: Record<string, string> = {
    HAWKISH:    'bg-red-100 text-red-600 border border-red-200',
    TIGHTENING: 'bg-red-100 text-red-600 border border-red-200',
    NEUTRAL:    'bg-gray-100 text-gray-600 border border-gray-200',
    DOVISH:     'bg-emerald-100 text-emerald-600 border border-emerald-200',
    EASING:     'bg-emerald-100 text-emerald-600 border border-emerald-200',
  };
  const label: Record<string, string> = {
    HAWKISH: '鹰派', TIGHTENING: '收紧', NEUTRAL: '中性', DOVISH: '鸽派', EASING: '宽松',
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded font-semibold ${map[stance] ?? 'bg-gray-100 text-gray-500'}`}>
      {label[stance] ?? stance}
    </span>
  );
}

// ─── Trade tension bar ─────────────────────────────────────────────────────────

function TradeTensionBar({ score, status, latestEvent }: {
  score: number; status: TradeStatus; latestEvent: string;
}) {
  const statusMeta: Record<TradeStatus, { label: string; color: string }> = {
    ESCALATING:     { label: '升温中 ↑', color: 'text-red-500' },
    STABLE:         { label: '相对稳定', color: 'text-gray-500' },
    DE_ESCALATING:  { label: '降温中 ↓', color: 'text-emerald-500' },
  };
  const sm = statusMeta[status];
  const barColor = score >= 70 ? 'bg-red-500' : score >= 40 ? 'bg-amber-400' : 'bg-emerald-500';

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-gray-700">🇺🇸 美中贸易关系</div>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold ${sm.color}`}>{sm.label}</span>
          <span className="text-sm font-mono font-bold text-gray-700">{score}</span>
        </div>
      </div>
      <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor}`}
          style={{ width: `${score}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-gray-400">
        <span>0 无摩擦</span>
        <span>50 中性</span>
        <span>100 全面对抗</span>
      </div>
      {latestEvent && (
        <div className="bg-gray-50 rounded-lg px-3 py-2 text-xs text-gray-500 border-l-2 border-gray-300">
          最新动态：{latestEvent}
        </div>
      )}
    </div>
  );
}

// ─── News card ─────────────────────────────────────────────────────────────────

const NEWS_CAT_LABEL: Record<NewsCategory, string> = {
  FED: '美联储', TRADE: '贸易', CHINA_MACRO: '中国宏观', US_MACRO: '美国宏观',
};
const NEWS_SENTIMENT_STYLE: Record<NewsSentiment, string> = {
  POSITIVE: 'text-emerald-600',
  NEGATIVE: 'text-red-500',
  NEUTRAL:  'text-gray-400',
};
const NEWS_SENTIMENT_DOT: Record<NewsSentiment, string> = {
  POSITIVE: 'bg-emerald-400',
  NEGATIVE: 'bg-red-400',
  NEUTRAL:  'bg-gray-300',
};

function NewsCard({ item }: { item: MacroNews }) {
  return (
    <div className="flex items-start gap-3 py-3 border-b border-gray-100 last:border-0">
      <div className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${NEWS_SENTIMENT_DOT[item.sentiment]}`} />
      <div className="flex-1 min-w-0">
        <div className="text-sm text-gray-700 leading-snug">{item.title}</div>
        <div className="flex items-center gap-2 mt-1">
          <span className="text-xs text-gray-400">{item.source}</span>
          <span className="text-xs text-gray-300">·</span>
          <span className="text-xs text-gray-400">{item.date}</span>
          <span className="text-xs text-gray-300">·</span>
          <span className={`text-xs font-medium ${NEWS_SENTIMENT_STYLE[item.sentiment]}`}>
            {NEWS_CAT_LABEL[item.category]}
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Mock data (fallback when API unavailable) ─────────────────────────────────

const MOCK_DATA: MarketCycleData = {
  heat_score: 62,
  phase: 'OVERHEATING',
  phase_confidence: 72,
  us: {
    fed_stance: 'NEUTRAL',
    fed_rate: 4.25,
    sp500_ytd: 8.3,
    nasdaq_ytd: 11.2,
    unemployment: 4.1,
    cpi_yoy: 2.9,
    pmi: 50.3,
  },
  cn: {
    pboc_stance: 'EASING',
    lpr_1y: 3.10,
    csi300_ytd: 4.2,
    gdp_yoy: 4.8,
    cpi_yoy: 0.1,
    pmi: 50.2,
  },
  trade: {
    tension_score: 72,
    status: 'ESCALATING',
    latest_event: '美国宣布对中国电动车及半导体加征关税，中方表示将采取对等反制措施',
  },
  news: [
    { id: '1', title: '美联储维持利率不变，鲍威尔暗示年内降息次数或少于预期', source: 'Reuters', date: '2026-03-27', sentiment: 'NEGATIVE', category: 'FED' },
    { id: '2', title: '中国2月制造业PMI回升至50.2，为5个月新高，市场预期改善', source: '财新', date: '2026-03-25', sentiment: 'POSITIVE', category: 'CHINA_MACRO' },
    { id: '3', title: '美国对华芯片出口限制升级，新规涵盖更多先进制程产品', source: 'WSJ', date: '2026-03-24', sentiment: 'NEGATIVE', category: 'TRADE' },
    { id: '4', title: '美国2月核心PCE同比2.8%，高于预期，通胀降温进程受阻', source: 'Bloomberg', date: '2026-03-22', sentiment: 'NEGATIVE', category: 'US_MACRO' },
    { id: '5', title: '中国财政部扩大内需一揽子政策，消费补贴品类进一步扩大', source: '新华社', date: '2026-03-20', sentiment: 'POSITIVE', category: 'CHINA_MACRO' },
  ],
  updated_at: '2026-03-28 09:30 (mock)',
};

// ─── Main component ────────────────────────────────────────────────────────────

export default function MarketCycle() {
  const [data, setData]     = useState<MarketCycleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const ctrl      = new AbortController();
    const timeoutId = setTimeout(() => ctrl.abort(), 30000);

    fetch('http://127.0.0.1:8000/api/globaltrade/market-cycle', { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<MarketCycleData>;
      })
      .then((d) => { setData(d); setLoading(false); })
      .catch(() => {
        setData(MOCK_DATA);
        setLoading(false);
      })
      .finally(() => clearTimeout(timeoutId));

    return () => ctrl.abort();
  }, [retryKey]);

  if (loading) return (
    <div className="flex items-center gap-2 text-sm text-gray-400 py-8">
      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
      </svg>
      加载市场周期…
    </div>
  );
  if (error) return (
    <div className="flex items-center gap-3 py-4">
      <p className="text-sm text-red-500">{error}</p>
      <button onClick={() => setRetryKey(k => k + 1)}
        className="text-xs px-3 py-1 bg-gray-800 text-white rounded-full hover:bg-gray-700">
        重试
      </button>
    </div>
  );
  if (!data) return <p className="text-sm text-gray-400 py-4">暂无数据</p>;

  const pm = PHASE_META[data.phase];

  return (
    <div className="space-y-5">

      {/* ── Row 1: Gauge + Phase summary ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* Gauge card */}
        <div className={`bg-white rounded-xl border shadow-sm p-6 flex flex-col items-center justify-center border-gray-200`}>
          <CycleGauge score={data.heat_score} phase={data.phase} />
          <div className="mt-2 text-xs text-gray-400 text-center">更新：{data.updated_at}</div>
        </div>

        {/* Phase summary card */}
        <div className={`rounded-xl border shadow-sm p-6 flex flex-col justify-between ${pm.gaugeBg}`}>
          <div className="space-y-3">
            {/* Badge + confidence */}
            <div className="flex items-center justify-between">
              <span className={`text-xs px-2.5 py-1 rounded-full font-bold border ${pm.badgeBg}`}>
                {pm.label} · {pm.en}
              </span>
              <span className="text-xs text-gray-400">置信度 {data.phase_confidence}%</span>
            </div>

            {/* Phase description */}
            <div>
              <p className="text-sm text-gray-600">{pm.sub}</p>
            </div>

            {/* Marks quote */}
            <div className="bg-white/60 rounded-lg px-4 py-3 border border-white">
              <p className="text-xs text-gray-500 italic leading-relaxed">{pm.marks_quote}</p>
              <p className="text-xs text-gray-400 mt-1">— 霍华德·马克斯</p>
            </div>
          </div>

          {/* Verdict */}
          <div className="mt-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-gray-400 mb-1">股市操作评价</div>
              <div className={`text-xl font-black ${pm.verdict_color}`}>{pm.verdict}</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-gray-400 mb-1">适合度</div>
              <StarRating count={pm.stars} />
            </div>
          </div>
        </div>
      </div>

      {/* ── Row 2: US + CN macro ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

        {/* US */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-semibold text-gray-700">🇺🇸 美国宏观</div>
            <StanceBadge stance={data.us.fed_stance} />
          </div>
          <MacroRow label="联邦基金利率" value={`${data.us.fed_rate.toFixed(2)}%`}
            sub="美联储目标区间上限"
            trend={data.us.fed_stance === 'HAWKISH' ? 'UP' : data.us.fed_stance === 'DOVISH' ? 'DOWN' : 'FLAT'} />
          <MacroRow label="标普 500 YTD" value={`${data.us.sp500_ytd >= 0 ? '+' : ''}${data.us.sp500_ytd.toFixed(1)}%`}
            trend={data.us.sp500_ytd >= 0 ? 'UP' : 'DOWN'} />
          <MacroRow label="纳斯达克 YTD" value={`${data.us.nasdaq_ytd >= 0 ? '+' : ''}${data.us.nasdaq_ytd.toFixed(1)}%`}
            trend={data.us.nasdaq_ytd >= 0 ? 'UP' : 'DOWN'} />
          <MacroRow label="失业率" value={`${data.us.unemployment.toFixed(1)}%`}
            trend={data.us.unemployment <= 4.5 ? 'GOOD' : 'WARN'} />
          <MacroRow label="CPI 同比" value={`${data.us.cpi_yoy.toFixed(1)}%`}
            sub="通胀压力"
            trend={data.us.cpi_yoy <= 3 ? 'GOOD' : 'WARN'} />
          <MacroRow label="制造业 PMI" value={`${data.us.pmi.toFixed(1)}`}
            sub="> 50 = 扩张"
            trend={data.us.pmi >= 50 ? 'UP' : 'DOWN'} />
        </div>

        {/* CN */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm font-semibold text-gray-700">🇨🇳 中国宏观</div>
            <StanceBadge stance={data.cn.pboc_stance} />
          </div>
          <MacroRow label="LPR 1年期" value={`${data.cn.lpr_1y.toFixed(2)}%`}
            sub="人民银行贷款市场报价利率"
            trend={data.cn.pboc_stance === 'EASING' ? 'DOWN' : data.cn.pboc_stance === 'TIGHTENING' ? 'UP' : 'FLAT'} />
          <MacroRow label="沪深 300 YTD" value={`${data.cn.csi300_ytd >= 0 ? '+' : ''}${data.cn.csi300_ytd.toFixed(1)}%`}
            trend={data.cn.csi300_ytd >= 0 ? 'UP' : 'DOWN'} />
          <MacroRow label="GDP 同比" value={`${data.cn.gdp_yoy.toFixed(1)}%`}
            sub="季度经济增速"
            trend={data.cn.gdp_yoy >= 4.5 ? 'GOOD' : 'WARN'} />
          <MacroRow label="CPI 同比" value={`${data.cn.cpi_yoy.toFixed(1)}%`}
            sub="通缩压力关注"
            trend={data.cn.cpi_yoy >= 0.5 ? 'GOOD' : 'WARN'} />
          <MacroRow label="制造业 PMI" value={`${data.cn.pmi.toFixed(1)}`}
            sub="> 50 = 扩张"
            trend={data.cn.pmi >= 50 ? 'UP' : 'DOWN'} />
        </div>
      </div>

      {/* ── Row 3: Trade tension ── */}
      <TradeTensionBar
        score={data.trade.tension_score}
        status={data.trade.status}
        latestEvent={data.trade.latest_event}
      />

      {/* ── Row 4: Macro news feed ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex items-center justify-between mb-1">
          <div className="text-sm font-semibold text-gray-700">中美宏观资讯</div>
          <div className="flex gap-2 text-xs text-gray-400">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />利好</span>
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-red-400 inline-block" />利空</span>
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-gray-300 inline-block" />中性</span>
          </div>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          数据来源：<code className="bg-gray-100 px-1 rounded">GET /api/globaltrade/market-cycle</code> → <code className="bg-gray-100 px-1 rounded">news[]</code>
        </p>
        {data.news.length === 0 ? (
          <p className="text-sm text-gray-400 py-3 text-center">暂无新闻数据，请在后端 <code>news</code> 字段填充</p>
        ) : (
          data.news.map((n) => <NewsCard key={n.id} item={n} />)
        )}
      </div>

    </div>
  );
}
