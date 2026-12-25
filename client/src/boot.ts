// 打开账本：把手机里的数据读出来就能用。
// 家里的 Mac 在不在、有没有新的汇率，都等页面显示出来之后在后台慢慢做；
// 出门在外时 Mac 本来就连不上，不能让人对着加载画面干等。
import { formatMoney } from '@shared/currency'
import { monthRanges, todayStr } from '@shared/dates'
import { showToast } from './components/Toast'
import { loadExpenses, loadLookup } from './db/hooks'
import { isEmptyDb, seed } from './db/seed'
import { loadAssets } from './lib/assets'
import { loadLatestRates, loadRateHistory, refreshLatestRates, resolvePending } from './lib/fx'
import { getPrefs } from './lib/prefs'
import { recordDue } from './lib/subscriptions'
import { checkServer, startSync } from './lib/sync'

const RATES_EVERY_MS = 6 * 3600_000
/** iOS 偶尔会卡在打开本机数据库这一步，重新加载一次就好；总得给个说法，不能一直转 */
const OPEN_TIMEOUT_MS = 15_000

function openDb(): Promise<boolean> {
  return Promise.race([
    isEmptyDb(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('本机数据库一直没有打开')), OPEN_TIMEOUT_MS)),
  ])
}

/** 首页第一屏要用的数据，读好了再显示，不会先闪一下空的 */
export async function boot(): Promise<void> {
  if (await openDb()) {
    // 第一次打开：连得上 Mac 就用上面的数据；连不上（试用、开发时）才放演示数据
    const phase = await checkServer()
    await seed({ demo: phase === 'offline' })
  } else if (!getPrefs().me) {
    // 还没选过「我是谁」：先弄清楚要不要输口令，免得选到一半页面跳走
    await checkServer()
  }
  const today = todayStr()
  const r = monthRanges(today.slice(0, 7), today)
  await Promise.all([loadLookup(), loadLatestRates(), loadExpenses(r.start, r.end), loadExpenses(r.prevStart, r.prevEnd)])
}

/** 开始和 Mac 同步；输对口令之后也要调一次 */
export function connect(): void {
  startSync({
    onDemoCleared: () => showToast('已连上家里的 Mac，演示数据清掉啦', undefined, 4000),
    // 另一部手机改过价、停掉的订阅同步过来了，看看有没有要纠正的
    onSynced: () => void recordSubscriptions(),
  })
}

/** 到了扣款日的订阅自动记上 */
async function recordSubscriptions(): Promise<void> {
  try {
    const added = await recordDue()
    if (added.length === 1) showToast(`自动记了一笔：${added[0].note} ${formatMoney(added[0].amount, added[0].currency)}`, undefined, 4000)
    else if (added.length) showToast(`自动记了 ${added.length} 笔每月订阅`, undefined, 4000)
  } catch (err) {
    console.error('自动记订阅失败', err)
  }
}

/** 汇率隔几个小时更新一次就够；顺便把离线时记的账换成正式汇率 */
async function syncRates(force = false): Promise<void> {
  const last = getPrefs().fxRefreshedAt
  try {
    if (force || !last || Date.now() - last > RATES_EVERY_MS) await refreshLatestRates()
    await resolvePending()
  } catch {
    // 没网就下次再说
  }
}

/** 页面显示出来之后再做的事 */
export function startBackground(): void {
  connect()
  void recordSubscriptions()
  void syncRates()
  window.addEventListener('online', () => void syncRates(true))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    void recordSubscriptions()
    void syncRates()
  })
  // 资产页的数据先读好，第一次点过去就有
  setTimeout(() => void Promise.all([loadAssets(), loadRateHistory()]).catch(() => {}), 1200)
}
