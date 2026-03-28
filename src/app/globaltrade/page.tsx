import Link from 'next/link';
import Watchlist from './Watchlist';
import ObservationPool from './ObservationPool';
import MarketCycle from './MarketCycle';
import StrategyAdvisor from './StrategyAdvisor';
import NYSEClock from './NYSEClock';

export default function GlobalTradePage() {
  return (
    <div className="min-h-screen bg-[#F9F6F0]">
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div>
              <h1 className="text-xl font-bold text-gray-900">GLOBAL TRADE 外盘交易系统</h1>
              <p className="text-sm text-gray-500">美股 · 港股 · 期货 · 数字资产 · 全球宏观</p>
            </div>
            <div className="flex items-center space-x-3">
              <Link href="/" className="px-4 py-2 bg-gray-100 text-gray-700 border border-gray-200 rounded-md text-sm font-medium hover:bg-gray-200 transition-colors">
                返回首页
              </Link>
              <span className="px-3 py-2 text-sm font-medium bg-gray-100 text-gray-700 border border-gray-200 rounded-md select-none">绿涨红跌</span>
              <NYSEClock />
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-12">

        {/* Section 1: Watchlist */}
        <section>
          <div className="mb-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-2">1. 自选股 Watchlist</h2>
            <p className="text-sm text-gray-600">实时追踪外盘核心标的 · 价格 / 涨幅 / 成交量 / 技术信号</p>
          </div>
          <Watchlist />
        </section>

        {/* Section 2: Observation Pool */}
        <section>
          <div className="mb-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-2">2. 观察池 · 反身性跟踪</h2>
            <p className="text-sm text-gray-600">基于索罗斯反身性理论 · 监测市场情绪与价格偏差的相互强化动态</p>
          </div>
          <ObservationPool />
        </section>

        {/* Section 3: Market Cycle */}
        <section>
          <div className="mb-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-2">3. 市场周期 Market Cycle</h2>
            <p className="text-sm text-gray-600">流动性 · 盈利 · 估值 · 情绪四象限周期定位</p>
          </div>
          <MarketCycle />
        </section>

        {/* Section 4: Strategy Advisor */}
        <section>
          <div className="mb-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-2">4. 策略建议 Strategy Advisor</h2>
            <p className="text-sm text-gray-600">综合宏观 + 技术 + 情绪信号 · 生成操作建议</p>
          </div>
          <StrategyAdvisor />
        </section>

      </main>
    </div>
  );
}
