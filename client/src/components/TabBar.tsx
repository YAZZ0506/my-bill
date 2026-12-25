import { IconChartDonut, IconListDetails, IconPigMoney, IconPlus, IconUser, type Icon } from '@tabler/icons-react'
import { useLocation } from 'wouter'
import { cx, useGo } from './ui'

const TABS: { path: string; label: string; icon: Icon }[] = [
  { path: '/', label: '明细', icon: IconListDetails },
  { path: '/stats', label: '统计', icon: IconChartDonut },
  { path: '/assets', label: '资产', icon: IconPigMoney },
  { path: '/me', label: '我的', icon: IconUser },
]

export const TAB_PATHS = TABS.map((t) => t.path)

export function TabBar() {
  const [location] = useLocation()
  const go = useGo()
  const tab = (t: (typeof TABS)[number]) => {
    const active = location === t.path
    const Icon = t.icon
    return (
      <button
        type="button"
        key={t.path}
        onClick={() => (active ? window.scrollTo({ top: 0, behavior: 'smooth' }) : go(t.path, true))}
        className={cx('flex w-14 flex-col items-center gap-0.5 text-[11px]', active ? 'text-text' : 'text-mute')}
      >
        <Icon size={23} stroke={active ? 2.1 : 1.7} />
        {t.label}
      </button>
    )
  }
  return (
    <nav
      className="fixed bottom-0 left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t-[1.5px] border-ink bg-cream"
      style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}
    >
      <div className="flex items-end justify-around pt-2">
        {tab(TABS[0])}
        {tab(TABS[1])}
        <button
          type="button"
          onClick={() => go('/expense/new')}
          aria-label="记一笔"
          className="press -mt-7 flex h-14 w-14 items-center justify-center rounded-full border-[1.5px] border-ink bg-honey text-ink"
        >
          <IconPlus size={28} stroke={2.2} />
        </button>
        {tab(TABS[2])}
        {tab(TABS[3])}
      </div>
    </nav>
  )
}
