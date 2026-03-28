'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

// ─── Types ──────────────────────────────────────────────────────────────────────

interface Group {
  id: string;
  name: string;
}

interface StockEntry {
  symbol: string;
  name: string;
  groupId: string;
}

interface MarketData {
  symbol: string;
  name: string;
  price: number;
  change_pct: number;
  volume: number;
  market_cap_b: number | null;
  pe_ratio: number | null;
  signal: 'BUY' | 'HOLD' | 'SELL' | 'WATCH';
  kdj_d: number;
  above_ma200: boolean;
  composite_trend?: '多头' | '空头';
  ma15_state?: string;
  dmi_state?: string;
  tower_color?: string;
}

// ─── Defaults ───────────────────────────────────────────────────────────────────

const DEFAULT_GROUPS: Group[] = [
  { id: 'default', name: '默认分组' },
];

const DEFAULT_ENTRIES: StockEntry[] = [
  { symbol: 'NVDA',    name: 'NVIDIA',         groupId: 'default' },
  { symbol: 'AAPL',    name: 'Apple',          groupId: 'default' },
  { symbol: 'MSFT',    name: 'Microsoft',      groupId: 'default' },
  { symbol: 'AMZN',    name: 'Amazon',         groupId: 'default' },
  { symbol: 'META',    name: 'Meta Platforms', groupId: 'default' },
  { symbol: 'TSLA',    name: 'Tesla',          groupId: 'default' },
  { symbol: 'BABA',    name: 'Alibaba',        groupId: 'default' },
  { symbol: 'TSM',     name: 'TSMC',           groupId: 'default' },
  { symbol: 'GOOGL',   name: 'Alphabet',       groupId: 'default' },
  { symbol: 'GLD',     name: 'SPDR Gold ETF',  groupId: 'default' },
  { symbol: 'BTC-USD', name: 'Bitcoin',        groupId: 'default' },
];

// Mock market data — replaced by real API later
const MOCK_MARKET: Record<string, MarketData> = {
  'NVDA':    { symbol: 'NVDA',    name: 'NVIDIA',         price: 875.40,  change_pct:  3.25, volume: 48_200_000, market_cap_b: 2150.0, pe_ratio: 68.2, signal: 'HOLD',  kdj_d: 71, above_ma200: true  },
  'AAPL':    { symbol: 'AAPL',    name: 'Apple',          price: 172.80,  change_pct: -0.45, volume: 62_100_000, market_cap_b: 2680.0, pe_ratio: 27.4, signal: 'HOLD',  kdj_d: 48, above_ma200: true  },
  'MSFT':    { symbol: 'MSFT',    name: 'Microsoft',      price: 415.20,  change_pct:  0.82, volume: 22_400_000, market_cap_b: 3080.0, pe_ratio: 35.1, signal: 'HOLD',  kdj_d: 55, above_ma200: true  },
  'AMZN':    { symbol: 'AMZN',    name: 'Amazon',         price: 188.40,  change_pct:  0.90, volume: 34_700_000, market_cap_b: 1960.0, pe_ratio: 41.8, signal: 'BUY',   kdj_d: 52, above_ma200: true  },
  'META':    { symbol: 'META',    name: 'Meta Platforms', price: 512.30,  change_pct:  1.45, volume: 18_900_000, market_cap_b: 1310.0, pe_ratio: 28.7, signal: 'BUY',   kdj_d: 62, above_ma200: true  },
  'TSLA':    { symbol: 'TSLA',    name: 'Tesla',          price: 172.60,  change_pct: -2.15, volume: 95_300_000, market_cap_b:  548.0, pe_ratio: 55.3, signal: 'WATCH', kdj_d: 38, above_ma200: false },
  'BABA':    { symbol: 'BABA',    name: 'Alibaba',        price:  78.20,  change_pct: -1.80, volume: 21_500_000, market_cap_b:  168.0, pe_ratio: 10.2, signal: 'BUY',   kdj_d: 34, above_ma200: false },
  'TSM':     { symbol: 'TSM',     name: 'TSMC',           price: 168.90,  change_pct:  1.10, volume: 14_200_000, market_cap_b:  875.0, pe_ratio: 22.6, signal: 'BUY',   kdj_d: 58, above_ma200: true  },
  'GOOGL':   { symbol: 'GOOGL',   name: 'Alphabet',       price: 164.50,  change_pct:  0.35, volume: 28_800_000, market_cap_b: 2040.0, pe_ratio: 23.1, signal: 'HOLD',  kdj_d: 50, above_ma200: true  },
  'GLD':     { symbol: 'GLD',     name: 'SPDR Gold ETF',  price: 228.60,  change_pct:  0.65, volume:  9_400_000, market_cap_b:   58.0, pe_ratio: null, signal: 'WATCH', kdj_d: 67, above_ma200: true  },
  'BTC-USD': { symbol: 'BTC-USD', name: 'Bitcoin',        price: 68420.0, change_pct:  2.30, volume: 32_000_000, market_cap_b: 1350.0, pe_ratio: null, signal: 'WATCH', kdj_d: 64, above_ma200: true  },
};

const SIGNAL_STYLE: Record<'BUY' | 'HOLD' | 'SELL' | 'WATCH', string> = {
  BUY:   'bg-emerald-100 text-emerald-700 border border-emerald-200',
  HOLD:  'bg-blue-100 text-blue-700 border border-blue-200',
  SELL:  'bg-red-100 text-red-700 border border-red-200',
  WATCH: 'bg-amber-100 text-amber-700 border border-amber-200',
};

// ─── localStorage helpers ────────────────────────────────────────────────────────

function loadGroups(): Group[] {
  try {
    const raw = localStorage.getItem('wl_groups');
    if (raw) return JSON.parse(raw) as Group[];
  } catch { /* ignore */ }
  return DEFAULT_GROUPS;
}

function loadEntries(): StockEntry[] {
  try {
    const raw = localStorage.getItem('wl_entries');
    if (raw) return JSON.parse(raw) as StockEntry[];
  } catch { /* ignore */ }
  return DEFAULT_ENTRIES;
}

function saveGroups(groups: Group[]) {
  localStorage.setItem('wl_groups', JSON.stringify(groups));
}

function saveEntries(entries: StockEntry[]) {
  localStorage.setItem('wl_entries', JSON.stringify(entries));
}

// ─── Sub-components ──────────────────────────────────────────────────────────────

function PriceChange({ v }: { v: number }) {
  const pos = v >= 0;
  return (
    <span className={`font-medium tabular-nums ${pos ? 'text-emerald-600' : 'text-red-500'}`}>
      {pos ? '+' : ''}{v.toFixed(2)}%
    </span>
  );
}

function KDJBar({ value }: { value: number }) {
  const barColor  = value >= 80 ? 'bg-red-400'     : value <= 15 ? 'bg-emerald-500' : 'bg-blue-400';
  const textColor = value >= 80 ? 'text-red-500'   : value <= 15 ? 'text-emerald-600' : 'text-gray-500';
  return (
    <div className="flex items-center gap-2">
      <div className="w-14 h-1.5 bg-gray-200 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
      <span className={`text-xs font-semibold tabular-nums w-7 ${textColor}`}>{value}</span>
    </div>
  );
}

// ─── Trend Cell (MA15 + DMI + 宝塔线) ───────────────────────────────────────────

function TrendCell({ item }: { item: MarketData }) {
  const trend = item.composite_trend;
  const isBull = trend === '多头';
  const isUnknown = !trend;

  // Three indicator dots
  const indicators = [
    { label: 'MA15', bull: item.ma15_state === '15日均线上方' },
    { label: 'DMI',  bull: item.dmi_state  === 'DMI多头' },
    { label: '塔',   bull: item.tower_color === '宝塔红' },
  ];

  if (isUnknown) {
    return <span className="text-xs text-gray-300 italic">待计算</span>;
  }

  return (
    <div className="flex flex-col items-center gap-1">
      {/* Composite badge */}
      <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-xs font-semibold ${
        isBull
          ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
          : 'bg-red-100 text-red-600 border border-red-200'
      }`}>
        {isBull ? '↑ 多头' : '↓ 空头'}
      </span>
      {/* Sub-indicators */}
      {item.ma15_state && (
        <div className="flex items-center gap-1">
          {indicators.map((ind) => (
            <span
              key={ind.label}
              title={ind.label}
              className={`text-[10px] px-1 py-0.5 rounded font-mono leading-none ${
                ind.bull
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-red-50 text-red-500'
              }`}
            >
              {ind.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Add Stock Modal ─────────────────────────────────────────────────────────────

interface SearchResult {
  symbol: string;
  name: string;
  type: string;
  exchange: string;
}

interface AddStockModalProps {
  groups: Group[];
  existingSymbols: string[];
  onAdd: (symbol: string, name: string, groupId: string) => void;
  onClose: () => void;
}

function AddStockModal({ groups, existingSymbols, onAdd, onClose }: AddStockModalProps) {
  const [query, setQuery] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState(groups[0]?.id ?? '');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  // Debounced search
  useEffect(() => {
    setSelected(null);
    setHighlightIdx(-1);
    const q = query.trim();
    if (q.length === 0) { setResults([]); return; }
    const timer = setTimeout(() => {
      setSearching(true);
      fetch(`http://127.0.0.1:8000/api/globaltrade/search?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((data: SearchResult[]) => setResults(data))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const activeSymbol = selected?.symbol ?? query.trim().toUpperCase();
  const activeName   = selected?.name   ?? '';
  const alreadyAdded = existingSymbols.includes(activeSymbol);
  const canAdd       = activeSymbol.length > 0 && !alreadyAdded;

  function pickResult(r: SearchResult) {
    setSelected(r);
    setQuery(r.symbol);
    setResults([]);
  }

  function handleAdd() {
    if (!canAdd) return;
    onAdd(activeSymbol, activeName, selectedGroupId);
    setQuery('');
    setSelected(null);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (results.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHighlightIdx((i) => Math.min(i + 1, results.length - 1)); return; }
      if (e.key === 'ArrowUp')   { e.preventDefault(); setHighlightIdx((i) => Math.max(i - 1, 0)); return; }
      if (e.key === 'Enter' && highlightIdx >= 0) { e.preventDefault(); pickResult(results[highlightIdx]); return; }
    }
    if (e.key === 'Enter') handleAdd();
    if (e.key === 'Escape') { if (results.length > 0) { setResults([]); } else { onClose(); } }
  }

  const TYPE_LABEL: Record<string, string> = {
    EQUITY: '股票', ETF: 'ETF', CRYPTOCURRENCY: '加密', INDEX: '指数', FUTURE: '期货', MUTUALFUND: '基金',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="font-semibold text-gray-900">添加股票</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-1 rounded-lg hover:bg-gray-100"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {/* Symbol input + dropdown */}
          <div>
            <label className="block text-xs text-gray-500 mb-1.5 font-medium">股票代码 / 名称搜索</label>
            <div className="relative">
              {/* Search icon or spinner */}
              {searching ? (
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin"
                     viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
              ) : (
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
                     fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M21 21l-4.35-4.35M17 11A6 6 0 105 11a6 6 0 0012 0z" />
                </svg>
              )}
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="如 AAPL、NVIDIA、BTC-USD、^GSPC"
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl
                           focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400
                           placeholder:text-gray-300 font-mono tracking-wide"
              />

              {/* Dropdown */}
              {results.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200
                                rounded-xl shadow-lg z-10 overflow-hidden">
                  {results.map((r, i) => {
                    const isExisting = existingSymbols.includes(r.symbol);
                    return (
                      <button
                        key={r.symbol}
                        onMouseDown={(e) => { e.preventDefault(); pickResult(r); }}
                        onMouseEnter={() => setHighlightIdx(i)}
                        className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3
                                    transition-colors text-sm
                                    ${i === highlightIdx ? 'bg-blue-50' : 'hover:bg-gray-50'}
                                    ${isExisting ? 'opacity-50' : ''}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono font-bold text-gray-900 shrink-0">{r.symbol}</span>
                          <span className="text-gray-500 truncate text-xs">{r.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isExisting && <span className="text-xs text-amber-500">已添加</span>}
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-400 font-medium">
                            {TYPE_LABEL[r.type] ?? r.type}
                          </span>
                          {r.exchange && (
                            <span className="text-[10px] text-gray-300">{r.exchange}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Status hint */}
            {query.trim() && !results.length && !searching && (
              <div className={`mt-2 px-3 py-2 rounded-lg border flex items-center gap-2 text-xs ${
                alreadyAdded
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-gray-50 border-gray-100 text-gray-500'
              }`}>
                {alreadyAdded ? (
                  <>
                    <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span><span className="font-mono font-bold">{activeSymbol}</span> 已在自选股中</span>
                  </>
                ) : (
                  <>
                    <span className="text-gray-400">未搜到匹配结果，将直接添加代码：</span>
                    <span className="font-mono font-bold text-gray-900">{activeSymbol}</span>
                  </>
                )}
              </div>
            )}
            {selected && (
              <div className="mt-2 px-3 py-2 rounded-lg border border-blue-100 bg-blue-50 flex items-center gap-2 text-xs">
                <svg className="w-3.5 h-3.5 text-blue-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="font-mono font-bold text-blue-700">{selected.symbol}</span>
                <span className="text-blue-500">{selected.name}</span>
                {alreadyAdded && <span className="ml-auto text-amber-500 font-medium">已添加</span>}
              </div>
            )}
          </div>

          {/* Group selector */}
          <div>
            <label className="block text-xs text-gray-500 mb-2 font-medium">添加到分组</label>
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <button
                  key={g.id}
                  onClick={() => setSelectedGroupId(g.id)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    selectedGroupId === g.id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-gray-50 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleAdd}
            disabled={!canAdd}
            className={`px-5 py-2 rounded-xl text-sm font-medium transition-all ${
              canAdd
                ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                : 'bg-gray-200 text-gray-400 cursor-not-allowed'
            }`}
          >
            确认添加
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Move Stock Modal ────────────────────────────────────────────────────────────

interface MoveStockModalProps {
  symbol: string;
  currentGroupId: string;
  groups: Group[];
  onMove: (newGroupId: string) => void;
  onClose: () => void;
}

function MoveStockModal({ symbol, currentGroupId, groups, onMove, onClose }: MoveStockModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xs mx-4 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="font-semibold text-gray-900">
            移动{' '}
            <span className="font-mono text-blue-600">{symbol}</span>
          </h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-1 rounded-lg hover:bg-gray-100"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="px-4 py-4 space-y-1">
          <p className="text-xs text-gray-400 px-2 mb-3">选择目标分组</p>
          {groups.map((g) => (
            <button
              key={g.id}
              onClick={() => { if (g.id !== currentGroupId) { onMove(g.id); onClose(); } }}
              disabled={g.id === currentGroupId}
              className={`w-full text-left px-4 py-3 rounded-xl text-sm transition-all flex items-center justify-between ${
                g.id === currentGroupId
                  ? 'bg-blue-50 text-blue-600 font-medium cursor-default'
                  : 'hover:bg-gray-50 text-gray-700 hover:text-gray-900 cursor-pointer'
              }`}
            >
              <span>{g.name}</span>
              {g.id === currentGroupId && (
                <span className="text-xs text-blue-400 font-normal">当前</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── New Group inline input ──────────────────────────────────────────────────────

interface NewGroupInputProps {
  onAdd: (name: string) => void;
  onCancel: () => void;
}

function NewGroupInput({ onAdd, onCancel }: NewGroupInputProps) {
  const [name, setName] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => { ref.current?.focus(); }, []);

  function submit() {
    const t = name.trim();
    if (t) onAdd(t);
  }

  return (
    <div className="flex items-center gap-1">
      <input
        ref={ref}
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') onCancel();
        }}
        placeholder="分组名称"
        className="w-24 px-2 py-1 text-xs border border-blue-300 rounded-lg
                   focus:outline-none focus:ring-1 focus:ring-blue-400"
      />
      <button
        onClick={submit}
        className="text-xs px-2 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
      >
        确定
      </button>
      <button
        onClick={onCancel}
        className="text-xs px-2 py-1 text-gray-500 hover:text-gray-700 transition-colors"
      >
        取消
      </button>
    </div>
  );
}

// ─── Delete confirm inline ───────────────────────────────────────────────────────

interface DeleteConfirmProps {
  symbol: string;
  onConfirm: () => void;
  onCancel: () => void;
}

function DeleteConfirm({ symbol, onConfirm, onCancel }: DeleteConfirmProps) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-gray-500">删除 <span className="font-mono font-bold text-gray-700">{symbol}</span>？</span>
      <button
        onClick={onConfirm}
        className="px-2 py-0.5 bg-red-500 text-white rounded-md hover:bg-red-600 transition-colors"
      >
        确认
      </button>
      <button
        onClick={onCancel}
        className="px-2 py-0.5 text-gray-500 hover:text-gray-700 transition-colors"
      >
        取消
      </button>
    </div>
  );
}

// ─── Main Watchlist Component ────────────────────────────────────────────────────

export default function Watchlist() {
  const [groups, setGroups] = useState<Group[]>(DEFAULT_GROUPS);
  const [entries, setEntries] = useState<StockEntry[]>(DEFAULT_ENTRIES);
  const [activeGroupId, setActiveGroupId] = useState<string>('ALL');

  // Modal state
  const [showAddStock, setShowAddStock] = useState(false);
  const [moveTarget, setMoveTarget] = useState<StockEntry | null>(null);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<string | null>(null);

  // Market data
  const [marketData, setMarketData] = useState<Record<string, MarketData>>(MOCK_MARKET);
  const [loadingMarket, setLoadingMarket] = useState(false);

  // Load from localStorage on mount
  useEffect(() => {
    const g = loadGroups();
    const e = loadEntries();
    setGroups(g);
    setEntries(e);
  }, []);

  // Persist on change
  useEffect(() => { saveGroups(groups); }, [groups]);
  useEffect(() => { saveEntries(entries); }, [entries]);

  // Fetch market data whenever the set of symbols changes
  const symbolsKey = useMemo(
    () => [...new Set(entries.map((e) => e.symbol))].sort().join(','),
    [entries],
  );
  useEffect(() => {
    if (!symbolsKey) return;
    setLoadingMarket(true);
    const controller = new AbortController();
    fetch(`http://127.0.0.1:8000/api/globaltrade/quote?symbols=${symbolsKey}`, {
      signal: controller.signal,
    })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((data: (MarketData & { error?: string })[]) => {
        const map: Record<string, MarketData> = { ...MOCK_MARKET };
        for (const d of data) {
          if (!d.error) map[d.symbol] = d;
        }
        setMarketData(map);
      })
      .catch(() => { /* keep mock data */ })
      .finally(() => setLoadingMarket(false));
    return () => controller.abort();
  }, [symbolsKey]);

  // Derived: visible entries for active tab
  const visibleEntries =
    activeGroupId === 'ALL'
      ? entries
      : entries.filter((e) => e.groupId === activeGroupId);

  // ── Actions ────────────────────────────────────────────────────────────────────

  function addStock(symbol: string, name: string, groupId: string) {
    const existing = entries.find((e) => e.symbol === symbol);
    if (existing) {
      setEntries((prev) => prev.map((e) => e.symbol === symbol ? { ...e, groupId } : e));
    } else {
      const resolvedName = name || MOCK_MARKET[symbol]?.name || symbol;
      setEntries((prev) => [...prev, { symbol, name: resolvedName, groupId }]);
    }
    setShowAddStock(false);
  }

  function deleteStock(symbol: string) {
    setEntries((prev) => prev.filter((e) => e.symbol !== symbol));
    setPendingDelete(null);
  }

  function moveStock(symbol: string, newGroupId: string) {
    setEntries((prev) => prev.map((e) => e.symbol === symbol ? { ...e, groupId: newGroupId } : e));
    setMoveTarget(null);
  }

  function addGroup(name: string) {
    const id = `group_${Date.now()}`;
    setGroups((prev) => [...prev, { id, name }]);
    setShowNewGroup(false);
    setActiveGroupId(id);
  }

  function deleteGroup(groupId: string) {
    const remaining = groups.filter((g) => g.id !== groupId);
    const fallbackId = remaining[0]?.id ?? 'default';
    // Move all stocks in the deleted group to the first remaining group
    setEntries((prev) => prev.map((e) => e.groupId === groupId ? { ...e, groupId: fallbackId } : e));
    setGroups(remaining);
    setPendingDeleteGroup(null);
    if (activeGroupId === groupId) setActiveGroupId('ALL');
  }

  // ── Render ─────────────────────────────────────────────────────────────────────

  return (
    <>
      {/* ── Modals */}
      {showAddStock && (
        <AddStockModal
          groups={groups}
          existingSymbols={entries.map((e) => e.symbol)}
          onAdd={addStock}
          onClose={() => setShowAddStock(false)}
        />
      )}
      {moveTarget && (
        <MoveStockModal
          symbol={moveTarget.symbol}
          currentGroupId={moveTarget.groupId}
          groups={groups}
          onMove={(gId) => moveStock(moveTarget.symbol, gId)}
          onClose={() => setMoveTarget(null)}
        />
      )}

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">

        {/* ── Toolbar: group tabs + add button */}
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-4 flex-wrap">
          {/* Group tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* "All" tab */}
            <button
              onClick={() => setActiveGroupId('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeGroupId === 'ALL'
                  ? 'bg-gray-900 text-white'
                  : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
              }`}
            >
              全部 ({entries.length})
            </button>

            {/* Per-group tabs */}
            {groups.map((g) => {
              const count = entries.filter((e) => e.groupId === g.id).length;
              const isActive = activeGroupId === g.id;
              const isConfirming = pendingDeleteGroup === g.id;
              const canDelete = groups.length > 1;

              if (isConfirming) {
                return (
                  <div key={g.id} className="flex items-center gap-1 px-2 py-1 rounded-lg
                                              bg-red-50 border border-red-200 text-xs">
                    <span className="text-red-600 font-medium">删除"{g.name}"？</span>
                    <button
                      onClick={() => deleteGroup(g.id)}
                      className="px-1.5 py-0.5 bg-red-500 text-white rounded font-medium
                                 hover:bg-red-600 transition-colors"
                    >
                      确认
                    </button>
                    <button
                      onClick={() => setPendingDeleteGroup(null)}
                      className="px-1.5 py-0.5 text-gray-500 hover:text-gray-700 transition-colors"
                    >
                      取消
                    </button>
                  </div>
                );
              }

              return (
                <div key={g.id} className="group/tab relative flex items-center">
                  <button
                    onClick={() => setActiveGroupId(g.id)}
                    className={`pl-3 pr-6 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      isActive
                        ? 'bg-gray-900 text-white'
                        : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
                    }`}
                  >
                    {g.name} ({count})
                  </button>
                  {canDelete && (
                    <button
                      onClick={(e) => { e.stopPropagation(); setPendingDeleteGroup(g.id); }}
                      className={`absolute right-1 top-1/2 -translate-y-1/2
                                  w-4 h-4 flex items-center justify-center rounded
                                  opacity-0 group-hover/tab:opacity-100 transition-opacity
                                  ${isActive
                                    ? 'text-gray-300 hover:text-white hover:bg-white/20'
                                    : 'text-gray-400 hover:text-red-500 hover:bg-red-50'
                                  }`}
                      title="删除分组"
                    >
                      <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                              d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
              );
            })}

            {/* New group */}
            {showNewGroup ? (
              <NewGroupInput onAdd={addGroup} onCancel={() => setShowNewGroup(false)} />
            ) : (
              <button
                onClick={() => setShowNewGroup(true)}
                className="px-2.5 py-1.5 rounded-lg text-xs text-gray-400 hover:text-gray-600
                           hover:bg-gray-100 transition-all flex items-center gap-1"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                </svg>
                新建分组
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Loading indicator */}
            {loadingMarket && (
              <span className="flex items-center gap-1.5 text-xs text-gray-400">
                <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
                行情更新中
              </span>
            )}

          {/* Add stock button */}
          <button
            onClick={() => setShowAddStock(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg
                       text-xs font-medium hover:bg-blue-700 transition-colors shadow-sm"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
            </svg>
            添加股票
          </button>
          </div>
        </div>

        {/* ── Table or empty state */}
        {visibleEntries.length === 0 ? (
          <div className="py-14 text-center">
            <div className="text-3xl mb-2 opacity-40">📋</div>
            <p className="text-sm text-gray-400">该分组暂无自选股</p>
            <button
              onClick={() => setShowAddStock(true)}
              className="mt-3 text-xs text-blue-500 hover:text-blue-700 underline underline-offset-2"
            >
              点击添加
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-400 uppercase tracking-wider">
                  <th className="px-4 py-3 text-left">代码</th>
                  <th className="px-4 py-3 text-left">名称</th>
                  <th className="px-4 py-3 text-right">价格</th>
                  <th className="px-4 py-3 text-right">涨跌幅</th>
                  <th className="px-4 py-3 text-right hidden md:table-cell">成交量</th>
                  <th className="px-4 py-3 text-right hidden md:table-cell">市值(B)</th>
                  <th className="px-4 py-3 text-right hidden lg:table-cell">PE</th>
                  <th className="px-4 py-3 text-center hidden lg:table-cell">KDJ(D)</th>
                  <th className="px-4 py-3 text-center hidden lg:table-cell">多空信号</th>
                  <th className="px-4 py-3 text-center hidden md:table-cell">反身性信号</th>
                  <th className="px-4 py-3 text-center w-24">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleEntries.map((entry) => {
                  const mkt = marketData[entry.symbol];
                  const isDeleting = pendingDelete === entry.symbol;

                  return (
                    <tr
                      key={entry.symbol}
                      className={`transition-colors group ${
                        isDeleting ? 'bg-red-50' : 'hover:bg-gray-50'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-gray-900">{entry.symbol}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {entry.name !== entry.symbol ? entry.name : (mkt?.name ?? entry.symbol)}
                      </td>

                      {mkt ? (
                        <>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-gray-900 tabular-nums">
                            ${mkt.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <PriceChange v={mkt.change_pct} />
                          </td>
                          <td className="px-4 py-3 text-right text-gray-500 tabular-nums hidden md:table-cell">
                            {(mkt.volume / 1_000_000).toFixed(1)}M
                          </td>
                          <td className="px-4 py-3 text-right text-gray-500 tabular-nums hidden md:table-cell">
                            {mkt.market_cap_b != null ? `$${mkt.market_cap_b.toFixed(1)}B` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-gray-500 tabular-nums hidden lg:table-cell">
                            {mkt.pe_ratio != null ? mkt.pe_ratio.toFixed(1) : '—'}
                          </td>
                          <td className="px-4 py-3 hidden lg:table-cell">
                            <div className="flex justify-center">
                              <KDJBar value={mkt.kdj_d} />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center hidden lg:table-cell">
                            <TrendCell item={mkt} />
                          </td>
                          <td className="px-4 py-3 text-center hidden md:table-cell">
                            <span className={`px-2 py-0.5 rounded text-xs font-semibold ${SIGNAL_STYLE[mkt.signal]}`}>
                              {mkt.signal}
                            </span>
                          </td>
                        </>
                      ) : (
                        <td colSpan={8} className="px-4 py-3 text-xs text-gray-300 hidden md:table-cell">
                          数据待同步
                        </td>
                      )}

                      {/* Actions cell */}
                      <td className="px-4 py-3 text-center">
                        {isDeleting ? (
                          <DeleteConfirm
                            symbol={entry.symbol}
                            onConfirm={() => deleteStock(entry.symbol)}
                            onCancel={() => setPendingDelete(null)}
                          />
                        ) : (
                          <div className="flex items-center justify-center gap-1
                                          opacity-0 group-hover:opacity-100 transition-opacity">
                            {/* Move */}
                            <button
                              onClick={() => setMoveTarget(entry)}
                              className="p-1.5 text-gray-400 hover:text-blue-500 hover:bg-blue-50
                                         rounded-lg transition-all"
                              title="移动分组"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                      d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                              </svg>
                            </button>
                            {/* Delete */}
                            <button
                              onClick={() => setPendingDelete(entry.symbol)}
                              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50
                                         rounded-lg transition-all"
                              title="删除"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
