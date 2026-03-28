'use client';

import { useEffect, useState } from 'react';

interface StockItem {
  code: string;
  name: string;
  concepts: string[];
}

interface IndexHighLow {
  indexName: string;
  highCount: number;
  lowCount: number;
  highStocks: StockItem[];
  lowStocks: StockItem[];
}

// ── Sub-components ─────────────────────────────────────────────────────────────
function ConceptChip({ label }: { label: string }) {
  return (
    <span className="inline-block px-1.5 py-0.5 rounded text-[10px] bg-gray-100 text-gray-500 border border-gray-200 leading-none">
      {label}
    </span>
  );
}

function StockRow({ stock }: { stock: StockItem }) {
  return (
    <div className="flex items-start py-1.5 border-b border-gray-50 last:border-0">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-400 font-mono shrink-0">{stock.code}</span>
          <span className="text-sm text-gray-800 font-medium truncate">{stock.name}</span>
        </div>
        {stock.concepts.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-0.5">
            {stock.concepts.map((c) => <ConceptChip key={c} label={c} />)}
          </div>
        )}
      </div>
    </div>
  );
}

type Tab = 'high' | 'low';

function IndexCard({ data }: { data: IndexHighLow }) {
  const [tab, setTab] = useState<Tab>('high');
  const stocks = tab === 'high' ? data.highStocks : data.lowStocks;

  return (
    <div className="bg-white rounded-lg shadow-md p-4 flex flex-col">
      <h3 className="font-semibold text-gray-900 mb-3">{data.indexName}</h3>

      {/* Count switcher */}
      <div className="flex gap-2 mb-3">
        <button
          onClick={() => setTab('high')}
          className={`flex-1 flex flex-col items-center py-2 rounded-lg border transition-colors
            ${tab === 'high' ? 'bg-red-50 border-red-200' : 'bg-gray-50 border-gray-200 hover:bg-gray-100'}`}
        >
          <span className={`text-xl font-bold ${tab === 'high' ? 'text-red-500' : 'text-gray-400'}`}>
            {data.highCount}
          </span>
          <span className={`text-xs mt-0.5 ${tab === 'high' ? 'text-red-400' : 'text-gray-400'}`}>新高</span>
        </button>
        <button
          onClick={() => setTab('low')}
          className={`flex-1 flex flex-col items-center py-2 rounded-lg border transition-colors
            ${tab === 'low' ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200 hover:bg-gray-100'}`}
        >
          <span className={`text-xl font-bold ${tab === 'low' ? 'text-green-600' : 'text-gray-400'}`}>
            {data.lowCount}
          </span>
          <span className={`text-xs mt-0.5 ${tab === 'low' ? 'text-green-500' : 'text-gray-400'}`}>新低</span>
        </button>
      </div>

      <p className="text-xs text-gray-400 mb-2">
        {tab === 'high'
          ? `历史复权新高（上市≥225天）共 ${data.highCount} 只`
          : `历史复权新低共 ${data.lowCount} 只`}
      </p>

      <div className="overflow-y-auto max-h-64 flex-1">
        {stocks.length === 0
          ? <p className="text-xs text-gray-400 py-2">暂无</p>
          : stocks.map((s) => <StockRow key={s.code} stock={s} />)
        }
      </div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────
export default function NewHighLowSection() {
  const [data, setData]       = useState<IndexHighLow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const poll = () => {
      fetch('http://127.0.0.1:8000/api/markets/new-high-low')
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((d) => {
          if (cancelled) return;
          if (Array.isArray(d)) {
            setData(d);
            setLoading(false);
          } else if (d?.status === 'computing') {
            // backend is still working — poll again in 15 s
            setTimeout(() => { if (!cancelled) poll(); }, 15_000);
          } else if (d?.status === 'error') {
            setError(`后端错误：${d.message}`);
            setLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(`加载失败：${err instanceof Error ? err.message : String(err)}`);
          setLoading(false);
        });
    };

    setLoading(true);
    setError(null);
    poll();
    return () => { cancelled = true; };
  }, [retryKey]);

  if (loading) return (
    <div className="text-sm text-gray-400 flex items-center gap-2 py-8">
      <svg className="animate-spin h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
      </svg>
      后台扫描 2010 年至今全历史复权数据，每 15 秒自动刷新…
    </div>
  );

  if (error) return (
    <div className="flex items-center gap-3">
      <p className="text-sm text-red-400">{error}</p>
      <button
        onClick={() => setRetryKey(k => k + 1)}
        className="text-xs px-3 py-1 bg-blue-500 text-white rounded-full hover:bg-blue-600"
      >
        重试
      </button>
    </div>
  );

  if (data.length === 0)
    return <p className="text-sm text-gray-400">暂无数据，请检查后端服务</p>;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
      {data.map((d) => <IndexCard key={d.indexName} data={d} />)}
    </div>
  );
}
