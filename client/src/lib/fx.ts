// 汇率：手机直接从 Frankfurter（欧洲央行参考汇率）取，存在本地。
// 每次更新都从上次存到的那天接着取，中间几天没打开 App 也不会缺；
// 这样 prefs 里的 [fxFrom, fxTo] 是连续的一段，这段里的任何一天都能离线查到准确的汇率。
import { CURRENCIES, FALLBACK_RATES, FOREIGN_CURRENCIES, fromUsdCents, toUsdCents } from '@shared/currency'
import { addDays, lastWorkday, todayStr } from '@shared/dates'
import type { CurrencyCode, FxRate, FxStatus } from '@shared/types'
import Dexie from 'dexie'
import { db } from '@/db/db'
import { liveStore } from '@/db/live'
import type { RateOn } from './assetTrend'
import { getPrefs, setPref, setPrefs } from './prefs'

const API = 'https://api.frankfurter.dev/v1'
const QUERY = `base=USD&symbols=${FOREIGN_CURRENCIES.join(',')}`
const SOURCE = 'frankfurter'
/** 第一次取汇率时顺便存最近这么多天，补记前几周的账也能离线换算 */
const FIRST_FETCH_DAYS = 45
/** 刚更新过汇率，就不用为了每一笔账再问一次接口 */
const JUST_REFRESHED_MS = 10 * 60_000

async function getJson<T>(url: string, timeoutMs: number): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`汇率接口返回 ${res.status}`)
  return (await res.json()) as T
}

type DayRates = Record<string, number>

async function saveRates(byDate: Record<string, DayRates>): Promise<void> {
  const rows: FxRate[] = []
  const fetchedAt = Date.now()
  for (const [date, rates] of Object.entries(byDate)) {
    for (const currency of FOREIGN_CURRENCIES) {
      const rate = rates[currency]
      if (typeof rate === 'number' && rate > 0) rows.push({ key: `${date}|${currency}`, date, currency, rate, source: SOURCE, fetchedAt })
    }
  }
  await db.fxRates.bulkPut(rows)
}

/** 取一段时间里每个工作日的汇率。和已经存下来的那段接得上时，连成更长的一段 */
export async function fetchSeries(start: string, end: string, timeoutMs = 12_000): Promise<void> {
  const data = await getJson<{ rates: Record<string, DayRates> }>(`${API}/${start}..${end}?${QUERY}`, timeoutMs)
  await saveRates(data.rates)
  const last = Object.keys(data.rates).sort().at(-1)
  if (!last) return
  const { fxFrom, fxTo } = getPrefs()
  const touches = fxFrom !== null && fxTo !== null && start <= fxTo && end >= fxFrom
  if (touches) setPrefs({ fxFrom: start < fxFrom ? start : fxFrom, fxTo: last > fxTo ? last : fxTo })
  else setPrefs({ fxFrom: start, fxTo: last })
}

let refreshing: Promise<void> | null = null

export function refreshLatestRates(): Promise<void> {
  refreshing ??= (async () => {
    const today = todayStr()
    const { fxFrom, fxTo } = getPrefs()
    await fetchSeries(fxFrom && fxTo ? fxTo : addDays(today, -FIRST_FETCH_DAYS), today)
    setPref('fxRefreshedAt', Date.now())
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

/** 不晚于 date 的最近一条汇率 */
export async function lastRate(currency: CurrencyCode, date: string): Promise<FxRate | undefined> {
  return db.fxRates.where('[currency+date]').between([currency, Dexie.minKey], [currency, date], true, true).last()
}

export async function latestRate(currency: CurrencyCode): Promise<FxRate | undefined> {
  return db.fxRates.where('[currency+date]').between([currency, Dexie.minKey], [currency, Dexie.maxKey]).last()
}

/** 这天的汇率已经确定、并且本机存着：那天本身有记录，或者落在连续的那一段里（节假日沿用前一个工作日） */
async function settledRate(currency: CurrencyCode, date: string): Promise<FxRate | undefined> {
  const exact = await db.fxRates.get(`${date}|${currency}`)
  if (exact) return exact
  const { fxFrom, fxTo } = getPrefs()
  if (!fxFrom || !fxTo || date < fxFrom || lastWorkday(date) > fxTo) return undefined
  return lastRate(currency, date)
}

async function fetchSettledRate(currency: CurrencyCode, date: string): Promise<FxRate | undefined> {
  const { fxTo, fxRefreshedAt } = getPrefs()
  if (!fxTo || date > fxTo) {
    if (Date.now() - (fxRefreshedAt ?? 0) > JUST_REFRESHED_MS) await refreshLatestRates()
    // 刚更新过还没有这天的（当天的还没公布，或者是节假日）：就用最近一个工作日的
    const { fxFrom } = getPrefs()
    if (fxFrom && date >= fxFrom) return lastRate(currency, date)
  }
  // 比存下来的那段更早：单独取那一天。遇到周末、节假日，接口会给前一个工作日的
  const data = await getJson<{ date: string; rates: DayRates }>(`${API}/${date}?${QUERY}`, 8000)
  await saveRates({ [data.date]: data.rates })
  return db.fxRates.get(`${data.date}|${currency}`)
}

export interface ResolvedFx {
  rate: number
  fxDate: string | null
  status: FxStatus
}

/** 按日期确定汇率：先查本机，没有就联网取；都不行就先用最近的汇率，标成「待更新」 */
export async function resolveFx(currency: CurrencyCode, date: string, allowNetwork = true): Promise<ResolvedFx> {
  if (currency === 'USD') return { rate: 1, fxDate: null, status: 'base' }
  // 还没到的日子没有汇率，先按最近的估一个，到了那天再换
  const future = date > todayStr()
  let row = future ? undefined : await settledRate(currency, date)
  if (!row && !future && allowNetwork && navigator.onLine) {
    row = await fetchSettledRate(currency, date).catch(() => undefined)
  }
  if (row) return { rate: row.rate, fxDate: row.date, status: 'auto' }
  const near = (await lastRate(currency, date)) ?? (await latestRate(currency))
  return { rate: near?.rate ?? FALLBACK_RATES[currency], fxDate: near?.date ?? null, status: 'pending' }
}

const MAX_FAILURES = 2

/** 联网后把「汇率待更新」的账和资产余额换成正式汇率；手动改过的不动 */
export async function resolvePending(): Promise<number> {
  const today = todayStr()
  let fixed = 0
  let failed = 0

  const expenses = await db.expenses.where('fxStatus').equals('pending').toArray()
  for (const e of expenses) {
    if (e.deleted || e.date > today) continue
    const fx = await resolveFx(e.currency, e.date)
    if (fx.status !== 'auto') {
      // 偶尔一笔取不到（比如日期太早）就跳过；连着取不到说明没网，下次再说
      if (++failed >= MAX_FAILURES) return fixed
      continue
    }
    await db.expenses.where('id').equals(e.id).modify((row) => {
      if (row.updatedAt !== e.updatedAt) return
      Object.assign(row, { fxRate: fx.rate, fxDate: fx.fxDate, fxStatus: 'auto', amountUsd: toUsdCents(e.amount, e.currency, fx.rate), ...autoTouched(e) })
    })
    fixed++
  }

  const foreign = new Map((await db.assetAccounts.toArray()).filter((a) => a.currency !== 'USD').map((a) => [a.id, a.currency]))
  const snaps = await db.assetSnapshots.filter((s) => !s.deleted && s.date <= today && foreign.has(s.accountId)).toArray()
  for (const s of snaps) {
    const currency = foreign.get(s.accountId) as CurrencyCode
    // 以前没有「待更新」标记，没网时会直接存下兜底汇率：从数值上认出来
    if (s.fxStatus !== 'pending' && !(s.fxStatus === undefined && s.fxRate === FALLBACK_RATES[currency])) continue
    const fx = await resolveFx(currency, s.date)
    if (fx.status !== 'auto') {
      if (++failed >= MAX_FAILURES) return fixed
      continue
    }
    await db.assetSnapshots.where('id').equals(s.id).modify((row) => {
      if (row.updatedAt !== s.updatedAt) return
      Object.assign(row, { fxRate: fx.rate, fxStatus: 'auto', amountUsd: toUsdCents(s.balance, currency, fx.rate), ...autoTouched(s) })
    })
    fixed++
  }
  return fixed
}

/**
 * 自动补汇率时的时间戳只往后挪 1 毫秒。同步时「改得晚的赢」，如果用现在的时间，
 * 会把对方手机上更早改好、还没同步的内容盖掉。
 */
const autoTouched = (row: { updatedAt: number }) => ({ updatedAt: row.updatedAt + 1, dirty: 1 as const })

/** 资产里最早的外币余额比存下来的汇率还早时，把那段历史补齐，走势图才能按当天的汇率算 */
export async function ensureRatesSince(date: string): Promise<void> {
  const { fxFrom } = getPrefs()
  if (fxFrom && fxFrom <= date) return
  await fetchSeries(date, fxFrom ?? todayStr())
}

export type LatestRates = Partial<Record<CurrencyCode, FxRate>>

const NO_RATES: LatestRates = {}

const latestStore = liveStore(async () => {
  const out: LatestRates = {}
  for (const cur of FOREIGN_CURRENCIES) {
    const r = await latestRate(cur)
    if (r) out[cur] = r
  }
  return out
})

export const loadLatestRates = latestStore.load
export const useLatestRates = (): LatestRates => latestStore.use() ?? NO_RATES

const NO_HISTORY: RateOn = () => undefined

/** 本机存的全部历史汇率，做成「查某一天」的函数 */
const historyStore = liveStore(async (): Promise<RateOn> => {
  const byCurrency = new Map<CurrencyCode, { rate: number; date: string }[]>()
  for (const r of await db.fxRates.orderBy('date').toArray()) {
    const list = byCurrency.get(r.currency)
    if (list) list.push(r)
    else byCurrency.set(r.currency, [r])
  }
  return (currency, date) => {
    const list = byCurrency.get(currency)
    if (!list) return undefined
    let lo = 0
    let hi = list.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (list[mid].date <= date) lo = mid + 1
      else hi = mid
    }
    return list[lo - 1]
  }
})

export const loadRateHistory = historyStore.load
export const useRateOn = (): RateOn => historyStore.use() ?? NO_HISTORY

export function rateOf(rates: LatestRates, currency: CurrencyCode): number {
  if (currency === 'USD') return 1
  return rates[currency]?.rate ?? FALLBACK_RATES[currency]
}

/** 美分 → 显示币种（最小单位），按最新汇率 */
export function usdToDisplay(usdCents: number, currency: CurrencyCode, rates: LatestRates): number {
  return fromUsdCents(usdCents, currency, rateOf(rates, currency))
}

export function rateText(currency: CurrencyCode, rate: number): string {
  const digits = currency === 'JPY' ? 2 : 4
  return `1 USD = ${rate.toFixed(digits)} ${currency}（${CURRENCIES[currency].name}）`
}
