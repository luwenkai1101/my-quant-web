'use client';

import { useEffect, useState } from 'react';

interface IndexItem {
  name: string;
  symbol: string;
  price?: number;
  change_pct?: number;
  trade_date?: string;
  ma15_state?: string;
  dmi_state?: string;
  tower_color?: string;
  composite_trend?: string;
  error?: string;
}

function getBadgeClass(text: string): string {
  if (/多头|上方|红/.test(text)) return 'bg-red-100 text-red-700 border border-red-200';
  if (/空头|下方|绿/.test(text)) return 'bg-green-100 text-green-700 border border-green-200';
  return 'bg-gray-200 text-gray-700 border border-gray-200';
}

function IndexCard({ item }: { item: IndexItem }) {
  const displayPrice  = item.price     != null ? item.price.toFixed(2)     : '--';
  const displayChange = item.change_pct != null
    ? `${item.change_pct > 0 ? '+' : ''}${item.change_pct.toFixed(2)}%`
    : '--';
  const changeColor = item.change_pct != null
    ? (item.change_pct > 0 ? 'text-red-500' : 'text-green-500')
    : 'text-gray-500';

  const badges = [item.ma15_state, item.dmi_state, item.tower_color, item.composite_trend].filter(Boolean) as string[];

  return (
    <div className="bg-white rounded-lg shadow-md p-4">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="font-semibold text-gray-900">{item.name}</h3>
          <p className="text-sm text-gray-500">{item.symbol}</p>
        </div>
        <div className="text-right">
          <p className="font-bold text-lg">{displayPrice}</p>
          <p className={`text-sm ${changeColor}`}>{displayChange}</p>
        </div>
      </div>
      {badges.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {badges.map((badge, i) => (
            <span key={i} className={`rounded-full px-2 py-1 text-xs ${getBadgeClass(badge)}`}>
              {badge}
            </span>
          ))}
        </div>
      )}
      <p className="text-xs text-gray-400">
        {item.error ? `错误：${item.error}` : '来自后端实时信号'}
      </p>
      <p className="text-xs text-gray-400 mt-1">交易日期: {item.trade_date ?? '--'}</p>
    </div>
  );
}

function MarketGroup({ title, items }: { title: string; items: IndexItem[] }) {
  return (
    <div>
      <h3 className="text-lg font-semibold text-gray-800 mb-4">{title}</h3>
      <div className="space-y-4">
        {items.map(item => <IndexCard key={item.symbol} item={item} />)}
      </div>
    </div>
  );
}

export default function MarketOverviewSection() {
  const [data, setData] = useState<IndexItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('http://127.0.0.1:8000/api/markets/overview')
      .then(res => res.json())
      .then(d => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="text-sm text-gray-400 flex items-center gap-2 py-8">
      <svg className="animate-spin h-4 w-4 text-gray-400" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
      </svg>
      加载指数数据…
    </div>
  );

  const ashare  = data.slice(0, 5);
  const hkshare = data.slice(5, 7);
  const usshare = data.slice(7, 10);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <MarketGroup title="A股" items={ashare} />
      <MarketGroup title="港股" items={hkshare} />
      <MarketGroup title="美股" items={usshare} />
    </div>
  );
}
