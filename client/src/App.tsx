import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Redirect, Route, Switch, useLocation } from 'wouter'
import { Mascot } from './components/Mascot'
import { TAB_PATHS, TabBar } from './components/TabBar'
import { Overlays, showToast } from './components/Toast'
import { ensureSeed } from './db/seed'
import { refreshLatestRates, resolvePendingExpenses } from './lib/fx'
import { getPrefs, usePrefs } from './lib/prefs'
import AssetDetail from './pages/AssetDetail'
import AssetEdit from './pages/AssetEdit'
import Assets from './pages/Assets'
import ExpenseEditor from './pages/ExpenseEditor'
import Home from './pages/Home'
import Me from './pages/Me'
import { BucketsPage, CategoriesPage, CurrencyPage } from './pages/Settings'
import Stats from './pages/Stats'
import WhoAmI from './pages/WhoAmI'

/** 汇率一天刷新一次就够；顺便把离线时记的账换成正式汇率 */
async function syncRates(force = false) {
  const last = getPrefs().fxRefreshedAt
  if (!force && last && Date.now() - last < 6 * 3600_000) return
  try {
    await refreshLatestRates()
    await resolvePendingExpenses()
  } catch {
    // 没网就下次再说
  }
}

function useBoot(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ensureSeed()
      .catch((err) => console.error('初始化失败', err))
      .finally(() => setReady(true))
    void syncRates()
    const onOnline = () => void syncRates(true)
    const onVisible = () => document.visibilityState === 'visible' && void syncRates()
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return ready
}

function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  useEffect(() => {
    if (needRefresh) showToast('有新版本', { label: '刷新', run: () => void updateServiceWorker(true) }, 60_000)
  }, [needRefresh, updateServiceWorker])
  return null
}

export default function App() {
  const ready = useBoot()
  const prefs = usePrefs()
  const [location] = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location])

  if (!ready) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-2 text-[14px] text-mute">
        <div className="flex">
          <Mascot avatar="cat-orange" size={56} className="anim-bob" />
          <Mascot avatar="dog-shiba" size={56} className="anim-bob [animation-delay:.6s]" />
        </div>
        正在打开账本…
      </div>
    )
  }

  const withTabs = TAB_PATHS.includes(location)

  return (
    <div className="relative mx-auto min-h-dvh max-w-[480px] px-4" style={{ paddingBottom: withTabs ? 'calc(84px + env(safe-area-inset-bottom))' : undefined }}>
      {!prefs.me ? (
        <WhoAmI />
      ) : (
        <>
          <Switch>
            <Route path="/" component={Home} />
            <Route path="/stats" component={Stats} />
            <Route path="/assets" component={Assets} />
            <Route path="/assets/new" component={AssetEdit} />
            <Route path="/assets/:id/edit" component={AssetEdit} />
            <Route path="/assets/:id" component={AssetDetail} />
            <Route path="/me" component={Me} />
            <Route path="/me/buckets" component={BucketsPage} />
            <Route path="/me/categories" component={CategoriesPage} />
            <Route path="/me/currency" component={CurrencyPage} />
            <Route path="/expense/new" component={ExpenseEditor} />
            <Route path="/expense/:id" component={ExpenseEditor} />
            <Route>
              <Redirect to="/" replace />
            </Route>
          </Switch>
          {withTabs && <TabBar />}
        </>
      )}
      <Overlays />
      <UpdatePrompt />
    </div>
  )
}
