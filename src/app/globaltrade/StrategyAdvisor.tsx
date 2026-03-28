'use client';

import { useEffect, useMemo, useState } from 'react';

// ─── Shared types (mirrors ObservationPool + MarketCycle) ──────────────────────

type Stance     = 'LONG' | 'SHORT' | 'NEUTRAL';
type CyclePhase = 'TROUGH' | 'RECOVERY' | 'OVERHEATING' | 'DECLINE';
type ReflexPhase = 'SELF_REINFORCING' | 'ACCELERATION' | 'INFLECTION' | 'REVERSAL' | 'BUST' | 'NEUTRAL';

interface StockItem {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  change_pct: number;
  stance: Stance;
  intrinsic_value: number;
  market_share: number;
  social_sentiment: number;
  notes: string;
}

// ─── User preferences ──────────────────────────────────────────────────────────

type TradingStyle = 'SHORT' | 'SWING' | 'POSITION' | 'LONGTERM';
type RiskLevel    = 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE';

interface UserPrefs {
  style: TradingStyle;
  risk:  RiskLevel;
}

// ─── Action types ──────────────────────────────────────────────────────────────

type Action =
  | 'ACCUMULATE'   // 分批建仓
  | 'ADD'          // 逢低加仓
  | 'HOLD'         // 持股不动
  | 'DIP_BUY'      // 逢低布局
  | 'WAIT'         // 观望等待
  | 'REDUCE'       // 减仓止盈
  | 'EXIT'         // 清仓离场
  | 'SHORT';       // 做空机会

const ACTION_META: Record<Action, { label: string; badge: string; bar: string }> = {
  ACCUMULATE: { label: '分批建仓', badge: 'bg-emerald-100 text-emerald-700 border border-emerald-200', bar: 'bg-emerald-500' },
  ADD:        { label: '逢低加仓', badge: 'bg-emerald-50  text-emerald-600 border border-emerald-200', bar: 'bg-emerald-400' },
  HOLD:       { label: '持股不动', badge: 'bg-blue-50     text-blue-600    border border-blue-200',    bar: 'bg-blue-400'   },
  DIP_BUY:    { label: '逢低布局', badge: 'bg-sky-50      text-sky-600     border border-sky-200',     bar: 'bg-sky-400'    },
  WAIT:       { label: '观望等待', badge: 'bg-gray-100    text-gray-500    border border-gray-200',    bar: 'bg-gray-300'   },
  REDUCE:     { label: '减仓止盈', badge: 'bg-amber-50    text-amber-700   border border-amber-200',   bar: 'bg-amber-400'  },
  EXIT:       { label: '清仓离场', badge: 'bg-red-50      text-red-600     border border-red-200',     bar: 'bg-red-400'    },
  SHORT:      { label: '做空机会', badge: 'bg-red-100     text-red-700     border border-red-300',     bar: 'bg-red-600'    },
};

// ─── Reflexivity phase computation (same logic as ObservationPool) ─────────────

function computeReflexPhase(iv: number, ms: number, ss: number): ReflexPhase {
  const fundamentals = (iv + ms) / 2;
  const divergence   = ss - fundamentals;
  if (iv < -30 && ms < -30 && ss < -30) return 'BUST';
  if (divergence > 55)                   return 'INFLECTION';
  if (divergence > 25 && ss > 20)        return 'ACCELERATION';
  if (iv > 5  && ms > 5  && ss > 5)      return 'SELF_REINFORCING';
  if ((ss < 0 && fundamentals > 10) || divergence < -25) return 'REVERSAL';
  return 'NEUTRAL';
}

const REFLEX_LABEL: Record<ReflexPhase, string> = {
  SELF_REINFORCING: '自我推进期',
  ACCELERATION:     '加速期',
  INFLECTION:       '临界点',
  REVERSAL:         '反转期',
  BUST:             '崩溃期',
  NEUTRAL:          '观察中',
};
const REFLEX_BADGE: Record<ReflexPhase, string> = {
  SELF_REINFORCING: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  ACCELERATION:     'bg-yellow-100  text-yellow-700  border-yellow-200',
  INFLECTION:       'bg-orange-100  text-orange-700  border-orange-200',
  REVERSAL:         'bg-purple-100  text-purple-700  border-purple-200',
  BUST:             'bg-red-100     text-red-700     border-red-200',
  NEUTRAL:          'bg-gray-100    text-gray-500    border-gray-200',
};

const CYCLE_LABEL: Record<CyclePhase, string> = {
  TROUGH:      '低谷',
  RECOVERY:    '恢复期',
  OVERHEATING: '过热期',
  DECLINE:     '衰退期',
};
const CYCLE_BADGE: Record<CyclePhase, string> = {
  TROUGH:      'bg-blue-100    text-blue-700    border-blue-200',
  RECOVERY:    'bg-emerald-100 text-emerald-700 border-emerald-200',
  OVERHEATING: 'bg-amber-100   text-amber-700   border-amber-200',
  DECLINE:     'bg-red-100     text-red-700     border-red-200',
};

// ─── Core strategy engine ──────────────────────────────────────────────────────

/**
 * 综合评分 = 宏观周期分 × 周期权重 + 反身性分 × 反身性权重
 * 长线：更重视宏观周期（65% / 35%）
 * 短线：更重视反身性动量（40% / 60%）
 */
function computeScore(cycle: CyclePhase, reflex: ReflexPhase, style: TradingStyle): number {
  const macroScore: Record<CyclePhase, number> = {
    TROUGH: 2, RECOVERY: 1, OVERHEATING: -1, DECLINE: -2,
  };
  const reflexScore: Record<ReflexPhase, number> = {
    SELF_REINFORCING: 2, ACCELERATION: 1, NEUTRAL: 0,
    INFLECTION: -1, REVERSAL: -2, BUST: -3,
  };
  const macroW = (style === 'POSITION' || style === 'LONGTERM') ? 0.65 : 0.40;
  return macroScore[cycle] * macroW + reflexScore[reflex] * (1 - macroW);
}

function getAction(score: number, stance: Stance, reflex: ReflexPhase): Action {
  if (stance === 'SHORT') {
    if (score <= -1.4) return 'SHORT';
    return 'WAIT';
  }
  if (score >= 1.5)  return 'ACCUMULATE';
  if (score >= 0.8)  return 'ADD';
  if (score >= 0.2)  return reflex === 'REVERSAL' ? 'DIP_BUY' : 'HOLD';
  if (score >= -0.4) return 'WAIT';
  if (score >= -1.2) return 'REDUCE';
  return 'EXIT';
}

const MAX_POSITION: Record<RiskLevel, Record<TradingStyle, number>> = {
  CONSERVATIVE: { SHORT: 5,  SWING: 8,  POSITION: 10, LONGTERM: 12 },
  BALANCED:     { SHORT: 10, SWING: 15, POSITION: 20, LONGTERM: 25 },
  AGGRESSIVE:   { SHORT: 15, SWING: 25, POSITION: 35, LONGTERM: 40 },
};

function positionAdvice(action: Action, prefs: UserPrefs): string {
  const max = MAX_POSITION[prefs.risk][prefs.style];
  const batches: Record<TradingStyle, string> = {
    SHORT: '1次入场', SWING: '2次分批', POSITION: '3次分批', LONGTERM: '4–5次分批',
  };
  switch (action) {
    case 'ACCUMULATE': return `单股仓位上限 ${max}%，${batches[prefs.style]}建仓`;
    case 'ADD':        return `追加至仓位上限 ${max}%，等回调介入`;
    case 'HOLD':       return `维持现有仓位，不追涨，仓位上限 ${max}%`;
    case 'DIP_BUY':    return `等待回调 5–10% 再介入，仓位控制在 ${Math.round(max * 0.6)}%`;
    case 'WAIT':       return `保持空仓，准备好子弹（${max}% 额度预留）`;
    case 'REDUCE':     return `分批减仓至 ${Math.round(max * 0.3)}% 以内`;
    case 'EXIT':       return '有序清仓，资金转入现金或防御标的';
    case 'SHORT':      return `轻仓试空，仓位 ${Math.round(max * 0.5)}%，严格止损`;
  }
}

function buildRationale(
  cycle: CyclePhase, reflex: ReflexPhase, action: Action,
  stock: StockItem, style: TradingStyle,
): string[] {
  const cycleCtx: Record<CyclePhase, string> = {
    TROUGH:      '宏观处于低谷，恐慌性抛售创造买入机会，逆向布局时机成熟',
    RECOVERY:    '市场进入恢复期，基本面改善形成上行支撑，风险溢价持续压缩',
    OVERHEATING: '市场整体过热，估值偏离合理区间，任何持仓都需控制敞口',
    DECLINE:     '宏观进入衰退，流动性收缩叠加盈利下修，保护资本优先于进攻',
  };
  const reflexCtx: Record<ReflexPhase, string> = {
    SELF_REINFORCING: `${stock.symbol} 基本面与情绪形成正向共振，反身性正反馈初步建立`,
    ACCELERATION:     `${stock.symbol} 舆论热度显著领先基本面，泡沫溢价已需纳入风控模型`,
    INFLECTION:       `${stock.symbol} 认知偏差达到极值，正反馈机制最脆弱，系统性反转风险极高`,
    REVERSAL:         `${stock.symbol} 情绪已先行转向，基本面尚未跟上，趋势反转确认中`,
    BUST:             `${stock.symbol} 三要素全面负向，负反馈自我强化，避免接刀`,
    NEUTRAL:          `${stock.symbol} 信号混杂，趋势尚不明朗，等待更清晰的方向性确认`,
  };
  const styleCtx: Record<TradingStyle, string> = {
    SHORT:    '短线以动量为核心，顺势而为，出现反向信号立即止损',
    SWING:    '波段操作兼顾趋势与估值，把握反身性相位切换的节奏',
    POSITION: '趋势交易以周期定位为锚，耐心等待最优入场窗口',
    LONGTERM: '长线持有以内在价值为基础，宏观低谷期重点布局，高热期减少暴露',
  };
  return [cycleCtx[cycle], reflexCtx[reflex], styleCtx[style]];
}

function riskWarning(cycle: CyclePhase, reflex: ReflexPhase, action: Action): string {
  if (action === 'EXIT' || action === 'SHORT')
    return '当前信号偏空，下行风险大于上行空间，严格控制多头敞口。';
  if (action === 'REDUCE')
    return '宏观或个股信号出现恶化，建议设置移动止盈，避免利润回吐。';
  if (reflex === 'ACCELERATION' || reflex === 'INFLECTION')
    return '个股情绪过热，即便入场也需设置严格止损，防范急速回调。';
  if (cycle === 'TROUGH' && (action === 'ACCUMULATE' || action === 'ADD'))
    return '低谷建仓需要耐心，短期可能继续下行，务必分批操作控制均价。';
  return '任何操作均需结合实时价格和成交量确认，本建议仅供参考。';
}

// ─── Mock data ─────────────────────────────────────────────────────────────────

const MOCK_STOCKS: StockItem[] = [
  { symbol: 'NVDA',    name: 'NVIDIA',         sector: '半导体',    price: 875.40,  change_pct:  3.25, stance: 'LONG',    intrinsic_value: 45, market_share: 70,  social_sentiment: 85,  notes: '' },
  { symbol: 'BABA',    name: 'Alibaba',         sector: '电商',      price:  78.20,  change_pct: -1.80, stance: 'LONG',    intrinsic_value: 30, market_share: -15, social_sentiment: -40, notes: '' },
  { symbol: 'TSLA',    name: 'Tesla',           sector: '电动车',    price: 172.60,  change_pct: -2.15, stance: 'NEUTRAL', intrinsic_value:  5, market_share: -25, social_sentiment: -10, notes: '' },
  { symbol: 'META',    name: 'Meta Platforms',  sector: '社交媒体',  price: 512.30,  change_pct:  1.45, stance: 'LONG',    intrinsic_value: 55, market_share:  40, social_sentiment:  60, notes: '' },
  { symbol: '600519',  name: '贵州茅台',        sector: '白酒',      price: 1580.00, change_pct: -0.50, stance: 'NEUTRAL', intrinsic_value: 25, market_share:  10, social_sentiment: -20, notes: '' },
  { symbol: 'AMZN',    name: 'Amazon',          sector: '电商/云',   price: 188.40,  change_pct:  0.90, stance: 'LONG',    intrinsic_value: 60, market_share:  50, social_sentiment:  45, notes: '' },
];
const MOCK_CYCLE: CyclePhase  = 'OVERHEATING';
const MOCK_HEAT:  number       = 62;

// ─── Sub-components ────────────────────────────────────────────────────────────

function ScoreMeter({ score }: { score: number }) {
  // score range roughly -2.6 to +2, normalise to 0-100%
  const pct = Math.round(((score + 2.6) / 4.6) * 100);
  const color =
    pct >= 65 ? 'bg-emerald-500' :
    pct >= 45 ? 'bg-blue-400' :
    pct >= 30 ? 'bg-amber-400' :
    'bg-red-400';
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-gray-400">
        <span>综合评分</span>
        <span className="font-mono font-semibold text-gray-600">{score.toFixed(2)}</span>
      </div>
      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function StrategyCard({
  stock, cycle, heatScore, prefs,
}: {
  stock: StockItem; cycle: CyclePhase; heatScore: number; prefs: UserPrefs;
}) {
  const reflex   = computeReflexPhase(stock.intrinsic_value, stock.market_share, stock.social_sentiment);
  const score    = computeScore(cycle, reflex, prefs.style);
  const action   = getAction(score, stock.stance, reflex);
  const am       = ACTION_META[action];
  const rationale = buildRationale(cycle, reflex, action, stock, prefs.style);
  const position  = positionAdvice(action, prefs);
  const risk      = riskWarning(cycle, reflex, action);
  const pricePos  = stock.change_pct >= 0;

  const STANCE_BADGE: Record<Stance, string> = {
    LONG:    'bg-emerald-100 text-emerald-700 border-emerald-200',
    SHORT:   'bg-red-100     text-red-700     border-red-200',
    NEUTRAL: 'bg-gray-100    text-gray-500    border-gray-200',
  };
  const STANCE_LABEL: Record<Stance, string> = { LONG: '做多', SHORT: '做空', NEUTRAL: '观望' };

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
      {/* Action color bar */}
      <div className={`h-1 w-full ${am.bar}`} />

      <div className="p-5 flex flex-col gap-4 flex-1">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono font-bold text-gray-900 text-base">{stock.symbol}</span>
              <span className={`text-xs px-1.5 py-0.5 rounded border font-semibold ${STANCE_BADGE[stock.stance]}`}>
                {STANCE_LABEL[stock.stance]}
              </span>
            </div>
            <div className="text-xs text-gray-400 mt-0.5">{stock.name} · {stock.sector}</div>
          </div>
          <div className="text-right shrink-0 ml-2">
            <div className="text-sm font-mono font-semibold text-gray-900">
              ${stock.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className={`text-xs font-medium ${pricePos ? 'text-emerald-600' : 'text-red-500'}`}>
              {pricePos ? '+' : ''}{stock.change_pct.toFixed(2)}%
            </div>
          </div>
        </div>

        {/* Context badges */}
        <div className="flex gap-1.5 flex-wrap">
          <span className={`text-xs px-2 py-0.5 rounded border font-medium ${CYCLE_BADGE[cycle]}`}>
            周期·{CYCLE_LABEL[cycle]}
          </span>
          <span className={`text-xs px-2 py-0.5 rounded border font-medium ${REFLEX_BADGE[reflex]}`}>
            反身·{REFLEX_LABEL[reflex]}
          </span>
          <span className="text-xs px-2 py-0.5 rounded border border-gray-200 text-gray-400">
            热度 {heatScore}
          </span>
        </div>

        {/* Main action */}
        <div className={`rounded-lg px-4 py-3 border ${am.badge}`}>
          <div className="text-xl font-black">{am.label}</div>
          <div className="text-xs mt-1 opacity-80">{position}</div>
        </div>

        {/* Score meter */}
        <ScoreMeter score={score} />

        {/* Rationale */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider">逻辑依据</div>
          {rationale.map((r, i) => (
            <div key={i} className="flex items-start gap-1.5 text-xs text-gray-600">
              <span className="text-gray-300 mt-0.5 shrink-0">›</span>
              <span>{r}</span>
            </div>
          ))}
        </div>

        {/* Risk warning */}
        <div className="bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 text-xs text-amber-700 leading-relaxed mt-auto">
          ⚠ {risk}
        </div>
      </div>
    </div>
  );
}

// ─── Preferences panel ─────────────────────────────────────────────────────────

const STYLE_OPTIONS: Array<{ value: TradingStyle; label: string; sub: string }> = [
  { value: 'SHORT',    label: '短线',   sub: '1–2 周' },
  { value: 'SWING',    label: '波段',   sub: '1–3 月' },
  { value: 'POSITION', label: '趋势',   sub: '3–12 月' },
  { value: 'LONGTERM', label: '长线',   sub: '> 1 年' },
];
const RISK_OPTIONS: Array<{ value: RiskLevel; label: string; sub: string }> = [
  { value: 'CONSERVATIVE', label: '保守', sub: '低仓位' },
  { value: 'BALANCED',     label: '平衡', sub: '标准仓' },
  { value: 'AGGRESSIVE',   label: '激进', sub: '高仓位' },
];

function PrefsPanel({ prefs, onChange }: {
  prefs: UserPrefs;
  onChange: (p: UserPrefs) => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
      <div className="text-sm font-semibold text-gray-700 mb-4">交易习惯设置</div>
      <div className="flex flex-wrap gap-6">

        {/* Trading style */}
        <div className="space-y-2">
          <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">交易风格</div>
          <div className="flex gap-2">
            {STYLE_OPTIONS.map((o) => (
              <button key={o.value} onClick={() => onChange({ ...prefs, style: o.value })}
                className={`px-3 py-1.5 rounded-lg border text-xs transition-all ${
                  prefs.style === o.value
                    ? 'bg-gray-900 border-gray-900 text-white font-semibold'
                    : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
                }`}>
                <div className="font-semibold">{o.label}</div>
                <div className="opacity-60">{o.sub}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Risk level */}
        <div className="space-y-2">
          <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">风险偏好</div>
          <div className="flex gap-2">
            {RISK_OPTIONS.map((o) => (
              <button key={o.value} onClick={() => onChange({ ...prefs, risk: o.value })}
                className={`px-3 py-1.5 rounded-lg border text-xs transition-all ${
                  prefs.risk === o.value
                    ? 'bg-gray-900 border-gray-900 text-white font-semibold'
                    : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
                }`}>
                <div className="font-semibold">{o.label}</div>
                <div className="opacity-60">{o.sub}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Active description */}
        <div className="ml-auto flex items-center text-xs text-gray-400 self-end">
          权重：宏观周期
          <span className="font-mono font-semibold text-gray-600 mx-1">
            {(prefs.style === 'POSITION' || prefs.style === 'LONGTERM') ? '65%' : '40%'}
          </span>
          / 反身性
          <span className="font-mono font-semibold text-gray-600 mx-1">
            {(prefs.style === 'POSITION' || prefs.style === 'LONGTERM') ? '35%' : '60%'}
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Summary banner ────────────────────────────────────────────────────────────

function SummaryBanner({ stocks, cycle, heatScore, prefs }: {
  stocks: StockItem[]; cycle: CyclePhase; heatScore: number; prefs: UserPrefs;
}) {
  const counts = stocks.reduce((acc, s) => {
    const reflex = computeReflexPhase(s.intrinsic_value, s.market_share, s.social_sentiment);
    const score  = computeScore(cycle, reflex, prefs.style);
    const action = getAction(score, s.stance, reflex);
    acc[action] = (acc[action] ?? 0) + 1;
    return acc;
  }, {} as Partial<Record<Action, number>>);

  const bullish  = (counts.ACCUMULATE ?? 0) + (counts.ADD ?? 0) + (counts.DIP_BUY ?? 0);
  const neutral  = (counts.HOLD ?? 0) + (counts.WAIT ?? 0);
  const bearish  = (counts.REDUCE ?? 0) + (counts.EXIT ?? 0) + (counts.SHORT ?? 0);
  const total    = stocks.length;

  const overallStance =
    bullish > bearish + 1 ? '偏多' :
    bearish > bullish + 1 ? '偏空' : '中性';
  const stanceColor =
    overallStance === '偏多' ? 'text-emerald-600' :
    overallStance === '偏空' ? 'text-red-500' : 'text-gray-600';

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div>
            <div className="text-xs text-gray-400 mb-0.5">观察池综合建议</div>
            <div className={`text-2xl font-black ${stanceColor}`}>{overallStance}</div>
          </div>
          <div className="h-10 w-px bg-gray-100" />
          <div className="flex gap-4 text-center">
            <div>
              <div className="text-lg font-bold text-emerald-600">{bullish}</div>
              <div className="text-xs text-gray-400">建仓/加仓</div>
            </div>
            <div>
              <div className="text-lg font-bold text-gray-500">{neutral}</div>
              <div className="text-xs text-gray-400">持有/观望</div>
            </div>
            <div>
              <div className="text-lg font-bold text-red-500">{bearish}</div>
              <div className="text-xs text-gray-400">减仓/离场</div>
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <div className="text-right">
            <div className="text-xs text-gray-400">市场周期</div>
            <span className={`text-xs px-2 py-0.5 rounded border font-semibold ${CYCLE_BADGE[cycle]}`}>
              {CYCLE_LABEL[cycle]}
            </span>
          </div>
          <div className="text-right">
            <div className="text-xs text-gray-400">热度</div>
            <div className="text-sm font-mono font-bold text-gray-700">{heatScore} / 100</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-gray-400">标的数</div>
            <div className="text-sm font-bold text-gray-700">{total}</div>
          </div>
        </div>
      </div>

      {/* Mini bar chart */}
      {total > 0 && (
        <div className="mt-4 flex h-2 rounded-full overflow-hidden gap-px">
          {bullish > 0 && <div className="bg-emerald-400 transition-all" style={{ width: `${(bullish / total) * 100}%` }} />}
          {neutral > 0 && <div className="bg-gray-200 transition-all"   style={{ width: `${(neutral / total) * 100}%` }} />}
          {bearish > 0 && <div className="bg-red-400 transition-all"    style={{ width: `${(bearish / total) * 100}%` }} />}
        </div>
      )}
    </div>
  );
}

// ─── Main export ───────────────────────────────────────────────────────────────

export default function StrategyAdvisor() {
  const [stocks,    setStocks]   = useState<StockItem[]>([]);
  const [cycle,     setCycle]    = useState<CyclePhase>('RECOVERY');
  const [heatScore, setHeatScore] = useState(50);
  const [loading,   setLoading]  = useState(true);
  const [retryKey,  setRetryKey] = useState(0);
  const [prefs, setPrefs] = useState<UserPrefs>({ style: 'SWING', risk: 'BALANCED' });
  const [actionFilter, setActionFilter] = useState<Action | 'ALL'>('ALL');

  useEffect(() => {
    setLoading(true);
    let done = 0;
    const stocksCtrl = new AbortController();
    const cycleCtrl  = new AbortController();
    const t1 = setTimeout(() => stocksCtrl.abort(), 15000);
    const t2 = setTimeout(() => cycleCtrl.abort(),  15000);

    const tryDone = () => { if (++done === 2) setLoading(false); };

    fetch('http://127.0.0.1:8000/api/globaltrade/observation-pool', { signal: stocksCtrl.signal })
      .then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<StockItem[]>; })
      .then((d) => setStocks(d))
      .catch(() => setStocks(MOCK_STOCKS))
      .finally(() => { clearTimeout(t1); tryDone(); });

    fetch('http://127.0.0.1:8000/api/globaltrade/market-cycle', { signal: cycleCtrl.signal })
      .then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<{ phase: CyclePhase; heat_score: number }>; })
      .then((d) => { setCycle(d.phase); setHeatScore(d.heat_score); })
      .catch(() => { setCycle(MOCK_CYCLE); setHeatScore(MOCK_HEAT); })
      .finally(() => { clearTimeout(t2); tryDone(); });

    return () => { stocksCtrl.abort(); cycleCtrl.abort(); };
  }, [retryKey]);

  const strategies = useMemo(() => stocks.map((s) => {
    const reflex = computeReflexPhase(s.intrinsic_value, s.market_share, s.social_sentiment);
    const score  = computeScore(cycle, reflex, prefs.style);
    return { stock: s, action: getAction(score, s.stance, reflex) };
  }), [stocks, cycle, prefs]);

  const filtered = actionFilter === 'ALL'
    ? strategies
    : strategies.filter((s) => s.action === actionFilter);

  const presentActions = [...new Set(strategies.map((s) => s.action))];

  if (loading) return (
    <div className="flex items-center gap-2 text-sm text-gray-400 py-8">
      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
      </svg>
      正在综合反身性与市场周期数据…
    </div>
  );

  return (
    <div className="space-y-5">

      {/* Preferences */}
      <PrefsPanel prefs={prefs} onChange={setPrefs} />

      {/* Summary */}
      <SummaryBanner stocks={stocks} cycle={cycle} heatScore={heatScore} prefs={prefs} />

      {/* Action filter */}
      <div className="flex gap-2 flex-wrap">
        <button onClick={() => setActionFilter('ALL')}
          className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
            actionFilter === 'ALL'
              ? 'bg-gray-900 border-gray-900 text-white'
              : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
          }`}>
          全部 {strategies.length}
        </button>
        {presentActions.map((a) => (
          <button key={a} onClick={() => setActionFilter(a)}
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
              actionFilter === a
                ? 'bg-gray-900 border-gray-900 text-white'
                : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
            }`}>
            {ACTION_META[a].label} {strategies.filter((s) => s.action === a).length}
          </button>
        ))}
      </div>

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map(({ stock }) => (
          <StrategyCard
            key={stock.symbol}
            stock={stock}
            cycle={cycle}
            heatScore={heatScore}
            prefs={prefs}
          />
        ))}
      </div>
    </div>
  );
}
