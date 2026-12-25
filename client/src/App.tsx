import { Activity, type ComponentType, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Redirect, Route, Switch, useLocation } from 'wouter'
import { TAB_PATHS, TabBar } from './components/TabBar'
import { Overlays, pinToast } from './components/Toast'
import { usePrefs } from './lib/prefs'
import { useLocked } from './lib/sync'
import AssetDetail from './pages/AssetDetail'
import AssetEdit from './pages/AssetEdit'
import AssetHistory from './pages/AssetHistory'
import Assets from './pages/Assets'
import AssetUpdate from './pages/AssetUpdate'
import Devices from './pages/Devices'
import ExpenseEditor from './pages/ExpenseEditor'
import Home from './pages/Home'
import Me from './pages/Me'
import Search from './pages/Search'
import { CategoriesPage, CurrencyPage, MethodsPage } from './pages/Settings'
import Stats from './pages/Stats'
import Subscriptions from './pages/Subscriptions'
import Unlock from './pages/Unlock'
import WhoAmI from './pages/WhoAmI'

const TAB_PAGES: Record<string, ComponentType> = { '/': Home, '/stats': Stats, '/assets': Assets, '/me': Me }

/** 打开过的标签页一直留着，只是藏起来：切回来时月份、筛选都在，也不用重新加载 */
function TabPages({ path }: { path: string }) {
  const [opened, setOpened] = useState<string[]>([])
  if (path in TAB_PAGES && !opened.includes(path)) setOpened([...opened, path])
  return opened.map((p) => {
    const Page = TAB_PAGES[p]
    return (
      <Activity key={p} mode={p === path ? 'visible' : 'hidden'}>
        <Page />
      </Activity>
    )
  })
}

const SEARCH_PATH = '/search'

/** 搜索页留到回标签页为止：点进一笔账再回来，搜的词和结果都还在；下次从首页打开是重新开始 */
function SearchPage({ path }: { path: string }) {
  const [open, setOpen] = useState(false)
  const keep = path === SEARCH_PATH || (open && !TAB_PATHS.includes(path))
  if (keep !== open) setOpen(keep)
  if (!keep) return null
  return (
    <Activity mode={path === SEARCH_PATH ? 'visible' : 'hidden'}>
      <Search />
    </Activity>
  )
}

/** 标签页和搜索页记住各自滚到哪儿了；其他页面每次从顶部开始 */
function useScrollMemory(path: string) {
  const saved = useRef<Record<string, number>>({})
  const current = useRef(path)
  useEffect(() => {
    // 返回时滚到哪儿由下面决定，不让浏览器自己再滚一次
    window.history.scrollRestoration = 'manual'
    const onScroll = () => {
      saved.current[current.current] = window.scrollY
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useLayoutEffect(() => {
    current.current = path
    const isTab = TAB_PATHS.includes(path)
    if (isTab) delete saved.current[SEARCH_PATH]
    window.scrollTo(0, isTab || path === SEARCH_PATH ? (saved.current[path] ?? 0) : 0)
  }, [path])
}

const UPDATE_CHECK_MS = 3600_000

function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // 主屏幕 App 常常一直在后台、不会重新加载页面，浏览器就不会自己去看有没有新版本
    onRegisteredSW(_url, registration) {
      let checkedAt = Date.now()
      document.addEventListener('visibilitychange', () => {
        if (!registration || document.visibilityState !== 'visible' || Date.now() - checkedAt < UPDATE_CHECK_MS) return
        checkedAt = Date.now()
        registration.update().catch(() => {})
      })
    },
  })
  useEffect(() => {
    if (needRefresh) pinToast('有新版本', { label: '刷新', run: () => void updateServiceWorker(true) })
  }, [needRefresh, updateServiceWorker])
  return null
}

export default function App() {
  const prefs = usePrefs()
  const locked = useLocked()
  const [location] = useLocation()
  useScrollMemory(location)

  const isTab = TAB_PATHS.includes(location)
  const withTabs = isTab && !locked && !!prefs.me

  return (
    <div className="relative mx-auto min-h-dvh max-w-[480px] px-4" style={{ paddingBottom: withTabs ? 'calc(84px + env(safe-area-inset-bottom))' : undefined }}>
      {locked ? (
        <Unlock />
      ) : !prefs.me ? (
        <WhoAmI />
      ) : (
        <>
          <TabPages path={location} />
          <SearchPage path={location} />
          {!isTab && location !== SEARCH_PATH && (
            <Switch>
              <Route path="/assets/new" component={AssetEdit} />
              <Route path="/assets/update" component={AssetUpdate} />
              <Route path="/assets/history" component={AssetHistory} />
              <Route path="/assets/:id/edit" component={AssetEdit} />
              <Route path="/assets/:id" component={AssetDetail} />
              <Route path="/me/subscriptions" component={Subscriptions} />
              <Route path="/me/methods" component={MethodsPage} />
              <Route path="/me/categories" component={CategoriesPage} />
              <Route path="/me/currency" component={CurrencyPage} />
              <Route path="/me/devices" component={Devices} />
              <Route path="/expense/new" component={ExpenseEditor} />
              <Route path="/expense/:id" component={ExpenseEditor} />
              <Route>
                <Redirect to="/" replace />
              </Route>
            </Switch>
          )}
          {withTabs && <TabBar />}
        </>
      )}
      <Overlays />
      <UpdatePrompt />
    </div>
  )
}
