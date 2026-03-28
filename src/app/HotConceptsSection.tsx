'use client';

import { useEffect, useState } from 'react';

interface ConceptItem {
  rank: number;
  name: string;
  change_20d: number;
  rankChange: number | 'new';
}

interface HotConceptDay {
  date: string;
  concepts: ConceptItem[];
}

const RANK_BADGE: Record<number, string> = {
  1: 'bg-yellow-400 text-white',
  2: 'bg-gray-300 text-gray-700',
  3: 'bg-amber-600 text-white',
};

function RankChangeBadge({ v }: { v: number | 'new' }) {
  if (v === 'new') return <span className="text-xs text-yellow-500 shrink-0">新</span>;
  if (v > 0)       return <span className="text-xs text-red-500 shrink-0">↑{v}</span>;
  if (v < 0)       return <span className="text-xs text-green-500 shrink-0">↓{Math.abs(v)}</span>;
  return                   <span className="text-xs text-gray-300 shrink-0">—</span>;
}

function ConceptDayCard({ day }: { day: HotConceptDay }) {
  return (
    <div className="bg-white rounded-lg shadow-md p-4">
      <h4 className="text-base font-bold text-gray-900 mb-3">{day.date}</h4>
      <div className="space-y-1">
        {day.concepts.map((c) => (
          <div key={c.rank} className="flex items-center justify-between text-sm py-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`text-xs w-5 h-5 flex items-center justify-center rounded-full shrink-0 font-bold
                ${RANK_BADGE[c.rank] ?? 'text-gray-400'}`}>
                {c.rank}
              </span>
              <span className="text-gray-800 truncate">{c.name}</span>
              <RankChangeBadge v={c.rankChange} />
            </div>
            <span className={`font-medium shrink-0 ml-2 ${c.change_20d >= 0 ? 'text-red-500' : 'text-green-500'}`}>
              {c.change_20d >= 0 ? '+' : ''}{c.change_20d.toFixed(2)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function HotConceptsSection() {
  const [hotConcepts, setHotConcepts] = useState<HotConceptDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000);

    fetch('http://127.0.0.1:8000/api/markets/hot-concepts', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        setHotConcepts(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg.includes('aborted') ? '请求超时（90s），后端可能仍在计算中' : `加载失败：${msg}`);
        setLoading(false);
      })
      .finally(() => clearTimeout(timeoutId));

    return () => controller.abort();
  }, [retryKey]);

  if (loading) return (
    <div className="text-sm text-gray-400 flex items-center gap-2">
      <svg className="animate-spin h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
      </svg>
      加载中（首次计算约需 30–60 秒）…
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
  if (hotConcepts.length === 0)
    return <p className="text-sm text-gray-400">暂无数据，请检查后端服务</p>;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {hotConcepts.map((day) => (
        <ConceptDayCard key={day.date} day={day} />
      ))}
    </div>
  );
}
