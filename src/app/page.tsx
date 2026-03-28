import Link from 'next/link';
import MarketOverviewSection from './MarketOverviewSection';
import HotConceptsSection from './HotConceptsSection';
import NewHighLowSection from './NewHighLowSection';

export default function Home() {
  return (
    <div className="min-h-screen bg-[#F9F6F0]">
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div>
              <h1 className="text-xl font-bold text-gray-900">STOCK DESK 自选股交易信号工作台</h1>
              <p className="text-sm text-gray-500">量化交易与市场分析平台</p>
            </div>
            <div className="flex items-center space-x-3">
              <Link href="/globaltrade" className="px-4 py-2 bg-gray-100 text-gray-700 border border-gray-200 rounded-md text-sm font-medium hover:bg-gray-200 transition-colors">
                外盘交易系统
              </Link>
              <span className="px-3 py-2 text-sm font-medium bg-gray-100 text-gray-700 border border-gray-200 rounded-md select-none">红涨绿跌</span>
              <input type="email"    placeholder="邮箱" className="px-3 py-2 border border-gray-200 rounded-md text-sm text-gray-700 bg-gray-50 placeholder-gray-400 focus:outline-none focus:border-gray-400" />
              <input type="password" placeholder="密码" className="px-3 py-2 border border-gray-200 rounded-md text-sm text-gray-700 bg-gray-50 placeholder-gray-400 focus:outline-none focus:border-gray-400" />
              <button className="px-4 py-2 bg-gray-800 text-white rounded-md text-sm font-medium hover:bg-gray-700 transition-colors">
                登录/注册
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-2">1. 三大市场指数多空概览</h2>
          <p className="text-sm text-gray-600">实时监控A股、港股、美股主要指数的多空信号与技术指标</p>
        </div>

        <MarketOverviewSection />

        <div className="mt-12 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-2">2. A股热点概念跟踪（20日涨幅榜）</h2>
          <p className="text-sm text-gray-600">过去3个交易日概念板块20日累计涨幅前20名 · 数据来源：东方财富</p>
        </div>

        <HotConceptsSection />

        <div className="mt-12 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-2">3. 新高新低股票</h2>
          <p className="text-sm text-gray-600">各指数成分股中复权价创历史新高 / 新低的个股 · 新高需上市满225天 · 剔除北交所、新三板</p>
        </div>

        <NewHighLowSection />
      </main>
    </div>
  );
}
