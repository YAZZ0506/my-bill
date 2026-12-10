// 汇率：现在前端直接从 Frankfurter（欧洲央行参考汇率）取，存在本地。
// 后端接上之后改成由 Mac 每天拉取、通过同步带回来，这里的查询逻辑不变。
import { CURRENCIES, FALLBACK_RATES, FOREIGN_CURRENCIES, fromUsdCents, toUsdCents } from '@shared/currency'
import { diffDays, todayStr } from '@shared/dates'
import type { CurrencyCode, FxRate, FxStatus } from '@shared/types'
import Dexie from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, touched } from '@/db/db'
import { setPref } from './prefs'

const API = 'https://api.frankfurter.dev/v1'
const SYMBOLS = FOREIGN_CURRENCIES.join(',')
const SOURCE = 'frankfurter'

async function getJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`汇率接口返回 ${res.status}`)
  return (await res.json()) as T
}

export async function saveRates(date: string, rates: Record<string, number>, source = SOURCE): Promise<void> {
  const rows: FxRate[] = []
  for (const cur of FOREIGN_CURRENCIES) {
    const rate = rates[cur]
    if (typeof rate === 'number' && rate > 0) {
      rows.push({ key: `${date}|${cur}`, date, currency: cur, rate, source, fetchedAt: Date.now() })
    }
  }
  await db.fxRates.bulkPut(rows)
}

/** 取某一天的汇率（周末、节假日接口会返回前一个工作日），返回实际的汇率日期 */
export async function fetchRatesFor(date: string): Promise<string> {
  const q = date >= todayStr() ? 'latest' : date
  const data = await getJson<{ date: string; rates: Record<string, number> }>(
    `${API}/${q}?base=USD&symbols=${SYMBOLS}`,
  )
  await saveRates(data.date, data.rates)
  return data.date
}

/** 一次性取一段时间的汇率（演示数据、补历史用） */
export async function fetchSeries(start: string, end: string): Promise<void> {
  const data = await getJson<{ rates: Record<string, Record<string, number>> }>(
    `${API}/${start}..${end}?base=USD&symbols=${SYMBOLS}`,
    12000,
  )
  for (const [date, rates] of Object.entries(data.rates)) await saveRates(date, rates)
}

export async function refreshLatestRates(): Promise<void> {
  await fetchRatesFor(todayStr())
  setPref('fxRefreshedAt', Date.now())
}

/** 本地缓存里不晚于 date 的最近一条汇率 */
export async function findRate(currency: CurrencyCode, date: string, maxAgeDays = 6): Promise<FxRate | undefined> {
  const row = await db.fxRates
    .where('[currency+date]')
    .between([currency, Dexie.minKey], [currency, date], true, true)
    .last()
  if (row && diffDays(date, row.date) <= maxAgeDays) return row
  return undefined
}

export async function latestRate(currency: CurrencyCode): Promise<FxRate | undefined> {
  return db.fxRates.where('[currency+date]').between([currency, Dexie.minKey], [currency, Dexie.maxKey]).last()
}

export interface ResolvedFx {
  rate: number
  fxDate: string | null
  status: FxStatus
}

/** 按消费日期确定汇率：先查本地，没有就联网取；都不行就用最近的汇率并标成「待更新」 */
export async function resolveFx(currency: CurrencyCode, date: string, allowNetwork = true): Promise<ResolvedFx> {
  if (currency === 'USD') return { rate: 1, fxDate: null, status: 'base' }
  const cached = await findRate(currency, date)
  if (cached) return { rate: cached.rate, fxDate: cached.date, status: 'auto' }
  if (allowNetwork && navigator.onLine) {
    try {
      await fetchRatesFor(date)
      const fetched = await findRate(currency, date)
      if (fetched) return { rate: fetched.rate, fxDate: fetched.date, status: 'auto' }
    } catch {
      // 断网或接口出错，走下面的兜底
    }
  }
  const last = await latestRate(currency)
  return { rate: last?.rate ?? FALLBACK_RATES[currency], fxDate: last?.date ?? null, status: 'pending' }
}

/** 联网后把「汇率待更新」的账换成正式汇率；手动改过的不动 */
export async function resolvePendingExpenses(): Promise<number> {
  const pending = await db.expenses.where('fxStatus').equals('pending').toArray()
  let fixed = 0
  for (const e of pending) {
    const fx = await resolveFx(e.currency, e.date)
    if (fx.status === 'auto') {
      await db.expenses.update(
        e.id,
        touched({ fxRate: fx.rate, fxDate: fx.fxDate, fxStatus: 'auto' as const, amountUsd: toUsdCents(e.amount, e.currency, fx.rate) }),
      )
      fixed++
    }
  }
  return fixed
}

export type LatestRates = Partial<Record<CurrencyCode, FxRate>>

export function useLatestRates(): LatestRates {
  return (
    useLiveQuery(async () => {
      const out: LatestRates = {}
      for (const cur of FOREIGN_CURRENCIES) {
        const r = await latestRate(cur)
        if (r) out[cur] = r
      }
      return out
    }, []) ?? {}
  )
}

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
