'use client';

import { useEffect, useState } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Stance = 'LONG' | 'SHORT' | 'NEUTRAL';

/** 从后端获取的原始数据 */
interface ObservationAPIItem {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  change_pct: number;
  stance: Stance;
  intrinsic_value: number;    // 企业内在价值 -100 ~ +100
  market_share: number;       // 企业市场份额 -100 ~ +100
  social_sentiment: number;   // 社会舆论     -100 ~ +100
  notes: string;
  watch_since: string;
}

/** 卡片本地可编辑的三要素得分 */
interface Scores {
  intrinsic_value: number;
  market_share: number;
  social_sentiment: number;
}

// ─── 反身性相位计算 ────────────────────────────────────────────────────────────

/**
 * 索罗斯反身性循环的五个典型阶段：
 *
 *  SELF_REINFORCING 自我推进期
 *    认知偏差与价格趋势相互强化，基本面与情绪同向上行，正反馈初步建立。
 *
 *  ACCELERATION 加速期
 *    情绪显著超越基本面，市场叙事广泛传播，偏差开始放大，泡沫成形。
 *
 *  INFLECTION 临界点
 *    情绪与基本面极度背离，反身性达到峰值，系统最脆弱的时刻。
 *
 *  REVERSAL 反转期
 *    情绪开始下行，基本面尚未跟上，正反馈转为负反馈，趋势反转确认。
 *
 *  BUST 崩溃期
 *    三要素全面负向，自我强化地向下，与繁荣期镜像对称。
 *
 *  NEUTRAL 观察中
 *    信号混杂或过弱，尚无明确相位特征。
 */
type Phase =
  | 'SELF_REINFORCING'
  | 'ACCELERATION'
  | 'INFLECTION'
  | 'REVERSAL'
  | 'BUST'
  | 'NEUTRAL';

function computePhase(iv: number, ms: number, ss: number): Phase {
  const fundamentals = (iv + ms) / 2;          // 基本面均值
  const divergence   = ss - fundamentals;        // 情绪 − 基本面偏差

  if (iv < -30 && ms < -30 && ss < -30)         return 'BUST';
  if (divergence > 55)                           return 'INFLECTION';
  if (divergence > 25 && ss > 20)               return 'ACCELERATION';
  if (iv > 5  && ms > 5  && ss > 5)             return 'SELF_REINFORCING';
  if ((ss < 0 && fundamentals > 10) || divergence < -25) return 'REVERSAL';
  return 'NEUTRAL';
}

// ─── Phase metadata ───────────────────────────────────────────────────────────

const PHASE_META: Record<Phase, {
  label: string;
  sub: string;
  badge: string;
  accent: string;
  bg: string;
}> = {
  SELF_REINFORCING: {
    label: '自我推进期',
    sub: '基本面与情绪同向强化，正反馈初建',
    badge: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
    accent: 'text-emerald-600',
    bg: 'bg-emerald-50',
  },
  ACCELERATION: {
    label: '加速期',
    sub: '情绪超越基本面，泡沫叙事扩散',
    badge: 'bg-yellow-100 text-yellow-700 border border-yellow-200',
    accent: 'text-yellow-600',
    bg: 'bg-yellow-50',
  },
  INFLECTION: {
    label: '临界点',
    sub: '偏差极度放大，系统最脆弱时刻',
    badge: 'bg-orange-100 text-orange-700 border border-orange-200',
    accent: 'text-orange-600',
    bg: 'bg-orange-50',
  },
  REVERSAL: {
    label: '反转期',
    sub: '情绪转向，正反馈逆转为负反馈',
    badge: 'bg-purple-100 text-purple-700 border border-purple-200',
    accent: 'text-purple-600',
    bg: 'bg-purple-50',
  },
  BUST: {
    label: '崩溃期',
    sub: '三要素全面负向，自我强化下行',
    badge: 'bg-red-100 text-red-700 border border-red-200',
    accent: 'text-red-600',
    bg: 'bg-red-50',
  },
  NEUTRAL: {
    label: '观察中',
    sub: '信号混杂，尚无明确相位特征',
    badge: 'bg-gray-100 text-gray-500 border border-gray-200',
    accent: 'text-gray-500',
    bg: 'bg-gray-50',
  },
};

const STANCE_META: Record<Stance, { label: string; style: string }> = {
  LONG:    { label: '做多',  style: 'bg-emerald-100 text-emerald-700 border border-emerald-200' },
  SHORT:   { label: '做空',  style: 'bg-red-100 text-red-700 border border-red-200' },
  NEUTRAL: { label: '观望',  style: 'bg-gray-100 text-gray-500 border border-gray-200' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────

/**
 * 双极滑动条：中点为零，向左负向，向右正向
 */
function BipolarSlider({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const isPos = value > 0;
  const isNeg = value < 0;
  const pct   = ((value + 100) / 200) * 100;

  const trackColor =
    value >  20 ? '#16a34a' :
    value < -20 ? '#dc2626' :
    '#9ca3af';

  return (
    <div className="space-y-1.5">
      <div className="flex justify-between items-baseline">
        <div>
          <span className="text-sm font-medium text-gray-700">{label}</span>
          <span className="ml-2 text-xs text-gray-400">{description}</span>
        </div>
        <span className={`text-sm font-bold tabular-nums w-10 text-right ${
          isPos ? 'text-emerald-600' : isNeg ? 'text-red-600' : 'text-gray-400'
        }`}>
          {value > 0 ? '+' : ''}{value}
        </span>
      </div>

      {/* Track */}
      <div className="relative h-2 bg-gray-200 rounded-full">
        {/* Center mark */}
        <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-gray-400 z-10" />
        {/* Fill */}
        <div
          className="absolute top-0 h-full rounded-full transition-all"
          style={{
            background: trackColor,
            ...(value >= 0
              ? { left: '50%', width: `${pct - 50}%` }
              : { left: `${pct}%`, width: `${50 - pct}%` }),
          }}
        />
        {/* Range input (invisible, overlaid) */}
        <input
          type="range"
          min={-100}
          max={100}
          step={5}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
        />
      </div>

      <div className="flex justify-between text-xs text-gray-400">
        <span>−100 极度负面</span>
        <span>0</span>
        <span>+100 极度正面</span>
      </div>
    </div>
  );
}

/**
 * 基本面 vs 情绪 偏差可视化
 */
function DivergenceBar({ iv, ms, ss }: { iv: number; ms: number; ss: number }) {
  const fundamentals = Math.round((iv + ms) / 2);
  const divergence   = ss - fundamentals;

  const fPct  = ((fundamentals + 100) / 200) * 100;
  const ssPct = ((ss + 100) / 200) * 100;

  return (
    <div className="space-y-2 pt-1">
      <div className="text-xs font-medium text-gray-500 uppercase tracking-wider">偏差可视化</div>
      <div className="space-y-1.5">
        {[
          { label: '基本面均值', pct: fPct, val: fundamentals, color: '#3b82f6' },
          { label: '社会舆论',   pct: ssPct, val: ss,           color: divergence > 25 ? '#f59e0b' : divergence < -25 ? '#8b5cf6' : '#6b7280' },
        ].map((row) => (
          <div key={row.label} className="flex items-center gap-2">
            <span className="text-xs text-gray-400 w-20 shrink-0">{row.label}</span>
            <div className="relative flex-1 h-1.5 bg-gray-200 rounded-full">
              <div className="absolute inset-y-0 left-1/2 w-px bg-gray-300 z-10" />
              <div
                className="absolute top-0 h-full rounded-full"
                style={{
                  background: row.color,
                  ...(row.val >= 0
                    ? { left: '50%', width: `${row.pct - 50}%` }
                    : { left: `${row.pct}%`, width: `${50 - row.pct}%` }),
                }}
              />
            </div>
            <span className={`text-xs tabular-nums w-8 text-right font-medium ${
              row.val > 0 ? 'text-emerald-600' : row.val < 0 ? 'text-red-500' : 'text-gray-400'
            }`}>
              {row.val > 0 ? '+' : ''}{row.val}
            </span>
          </div>
        ))}
      </div>
      <div className="text-xs text-gray-400 pt-0.5">
        情绪偏差：
        <span className={`font-semibold ml-1 ${
          divergence > 25 ? 'text-yellow-600' :
          divergence < -25 ? 'text-purple-600' :
          'text-gray-500'
        }`}>
          {divergence > 0 ? '+' : ''}{divergence}
          {divergence > 25 ? '（情绪泡沫）' : divergence < -25 ? '（情绪超卖）' : '（基本对齐）'}
        </span>
      </div>
    </div>
  );
}

/**
 * 单只股票观察卡
 */
function ObservationCard({ item }: { item: ObservationAPIItem }) {
  const [scores, setScores] = useState<Scores>({
    intrinsic_value:  item.intrinsic_value,
    market_share:     item.market_share,
    social_sentiment: item.social_sentiment,
  });

  const phase     = computePhase(scores.intrinsic_value, scores.market_share, scores.social_sentiment);
  const phaseMeta = PHASE_META[phase];
  const stanceMeta = STANCE_META[item.stance];
  const pricePos  = item.change_pct >= 0;

  const set = (key: keyof Scores) => (v: number) =>
    setScores((prev) => ({ ...prev, [key]: v }));

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Phase accent bar */}
      <div className={`h-1 w-full ${
        phase === 'SELF_REINFORCING' ? 'bg-emerald-400' :
        phase === 'ACCELERATION'    ? 'bg-yellow-400' :
        phase === 'INFLECTION'      ? 'bg-orange-400' :
        phase === 'REVERSAL'        ? 'bg-purple-400' :
        phase === 'BUST'            ? 'bg-red-500' :
        'bg-gray-200'
      }`} />

      <div className="p-5 space-y-5">
        {/* ── Header ── */}
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-bold text-gray-900 font-mono">{item.symbol}</span>
              <span className={`text-xs px-2 py-0.5 rounded font-semibold ${stanceMeta.style}`}>
                {stanceMeta.label}
              </span>
            </div>
            <div className="text-sm text-gray-500 mt-0.5">{item.name}</div>
            <div className="text-xs text-gray-400 mt-0.5">{item.sector} · 纳入：{item.watch_since}</div>
          </div>
          <div className="text-right shrink-0 ml-3">
            <div className="text-base font-mono font-semibold text-gray-900">
              ${item.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className={`text-xs font-medium ${pricePos ? 'text-emerald-600' : 'text-red-500'}`}>
              {pricePos ? '+' : ''}{item.change_pct.toFixed(2)}%
            </div>
          </div>
        </div>

        {/* ── 当前反身性相位 ── */}
        <div className={`rounded-lg p-3 ${phaseMeta.bg} border border-gray-100`}>
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2 py-0.5 rounded font-bold ${phaseMeta.badge}`}>
                  {phaseMeta.label}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-1">{phaseMeta.sub}</p>
            </div>
            <div className={`text-3xl font-black leading-none ${phaseMeta.accent} opacity-20 select-none`}>
              {phase === 'SELF_REINFORCING' ? '↑↑' :
               phase === 'ACCELERATION'    ? '⚡' :
               phase === 'INFLECTION'      ? '⚠' :
               phase === 'REVERSAL'        ? '↩' :
               phase === 'BUST'            ? '↓↓' : '—'}
            </div>
          </div>
        </div>

        {/* ── 反身性三要素滑动输入 ── */}
        <div className="space-y-4">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider">反身性三要素</div>

          <BipolarSlider
            label="企业内在价值"
            description="盈利能力 · 护城河 · 增长潜力"
            value={scores.intrinsic_value}
            onChange={set('intrinsic_value')}
          />
          <BipolarSlider
            label="企业市场份额"
            description="竞争地位 · 份额趋势 · 定价权"
            value={scores.market_share}
            onChange={set('market_share')}
          />
          <BipolarSlider
            label="社会舆论"
            description="媒体情绪 · 分析师评级 · 散户热度"
            value={scores.social_sentiment}
            onChange={set('social_sentiment')}
          />
        </div>

        {/* ── 偏差可视化 ── */}
        <DivergenceBar
          iv={scores.intrinsic_value}
          ms={scores.market_share}
          ss={scores.social_sentiment}
        />

        {/* ── 备注 ── */}
        {item.notes && (
          <div className="bg-gray-50 rounded-lg px-3 py-2 text-xs text-gray-500 leading-relaxed border-l-2 border-gray-300 italic">
            {item.notes}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Mock data (fallback when API unavailable) ────────────────────────────────

const MOCK_ITEMS: ObservationAPIItem[] = [
  {
    symbol: 'NVDA', name: 'NVIDIA Corporation', sector: '半导体/AI算力',
    price: 875.40, change_pct: 3.25, stance: 'LONG',
    intrinsic_value: 45, market_share: 70, social_sentiment: 85,
    notes: 'AI算力垄断地位显著，估值充分定价未来增长，舆论极度乐观——需警惕加速期泡沫风险。',
    watch_since: '2024-01-15',
  },
  {
    symbol: 'BABA', name: 'Alibaba Group', sector: '电商/云计算',
    price: 78.20, change_pct: -1.80, stance: 'LONG',
    intrinsic_value: 30, market_share: -15, social_sentiment: -40,
    notes: '监管压力缓和，基本面企稳，但消费复苏缓慢，舆论持续悲观，可能处于反转前夜。',
    watch_since: '2024-03-01',
  },
  {
    symbol: 'TSLA', name: 'Tesla Inc.', sector: '电动车/能源',
    price: 172.60, change_pct: -2.15, stance: 'NEUTRAL',
    intrinsic_value: 5, market_share: -25, social_sentiment: -10,
    notes: '市场份额被蚕食，马斯克精力分散，FSD进展与储能业务是潜在反转催化剂。',
    watch_since: '2024-02-10',
  },
  {
    symbol: 'META', name: 'Meta Platforms', sector: '社交媒体/AI',
    price: 512.30, change_pct: 1.45, stance: 'LONG',
    intrinsic_value: 55, market_share: 40, social_sentiment: 60,
    notes: 'Reels广告强劲，AI基础设施领先，三要素趋于一致，自我推进特征明显。',
    watch_since: '2023-12-01',
  },
  {
    symbol: '600519', name: '贵州茅台', sector: '白酒/消费',
    price: 1580.00, change_pct: -0.50, stance: 'NEUTRAL',
    intrinsic_value: 25, market_share: 10, social_sentiment: -20,
    notes: '高端白酒需求边际减弱，消费降级压力下舆论转淡，内在价值稳健但动能减弱。',
    watch_since: '2024-01-20',
  },
  {
    symbol: 'AMZN', name: 'Amazon.com Inc.', sector: '电商/云计算',
    price: 188.40, change_pct: 0.90, stance: 'LONG',
    intrinsic_value: 60, market_share: 50, social_sentiment: 45,
    notes: 'AWS云增长加速，广告业务超预期，三要素均正且偏差小，健康自我推进状态。',
    watch_since: '2024-01-05',
  },
];

// ─── Main export ──────────────────────────────────────────────────────────────

export default function ObservationPool() {
  const [items, setItems] = useState<ObservationAPIItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [stanceFilter, setStanceFilter] = useState<Stance | 'ALL'>('ALL');

  useEffect(() => {
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timeoutId  = setTimeout(() => controller.abort(), 30000);

    fetch('http://127.0.0.1:8000/api/globaltrade/observation-pool', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ObservationAPIItem[]>;
      })
      .then((data) => { setItems(data); setLoading(false); })
      .catch(() => {
        setItems(MOCK_ITEMS);
        setLoading(false);
      })
      .finally(() => clearTimeout(timeoutId));

    return () => controller.abort();
  }, [retryKey]);

  const filtered = stanceFilter === 'ALL' ? items : items.filter(i => i.stance === stanceFilter);

  if (loading) return (
    <div className="flex items-center gap-2 text-sm text-gray-400 py-8">
      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
      </svg>
      加载观察池…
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

  if (items.length === 0) return (
    <p className="text-sm text-gray-400 py-4">观察池为空，请在后端 <code>/api/globaltrade/observation-pool</code> 返回数据</p>
  );

  return (
    <div className="space-y-4">
      {/* Stance filter */}
      <div className="flex gap-2 flex-wrap">
        {(['ALL', 'LONG', 'SHORT', 'NEUTRAL'] as const).map((s) => (
          <button key={s} onClick={() => setStanceFilter(s)}
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
              stanceFilter === s
                ? 'bg-gray-800 border-gray-800 text-white'
                : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
            }`}>
            {s === 'ALL' ? `全部 ${items.length}` :
             s === 'LONG' ? `做多 ${items.filter(i => i.stance === 'LONG').length}` :
             s === 'SHORT' ? `做空 ${items.filter(i => i.stance === 'SHORT').length}` :
             `观望 ${items.filter(i => i.stance === 'NEUTRAL').length}`}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((item) => (
          <ObservationCard key={item.symbol} item={item} />
        ))}
      </div>
    </div>
  );
}
