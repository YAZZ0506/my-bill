import { fromUsdCents, toUsdCents } from '@shared/currency'
import type { AssetAccount, AssetSnapshot, CurrencyCode } from '@shared/types'
import dayjs from 'dayjs'
import { useLiveQuery } from 'dexie-react-hooks'
import { alive, db } from '@/db/db'
import { type LatestRates, rateOf } from './fx'

export interface AssetData {
  accounts: AssetAccount[]
  /** 每个平台的余额记录，按日期从早到晚 */
  history: Map<string, AssetSnapshot[]>
}

export function useAssets(): AssetData | undefined {
  return useLiveQuery(async () => {
    const [accounts, snaps] = await Promise.all([
      db.assetAccounts.orderBy('sort').filter(alive).toArray(),
      db.assetSnapshots.filter(alive).toArray(),
    ])
    const history = new Map<string, AssetSnapshot[]>()
    for (const s of snaps.sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))) {
      const arr = history.get(s.accountId)
      if (arr) arr.push(s)
      else history.set(s.accountId, [s])
    }
    return { accounts, history }
  }, [])
}

export function latestSnap(data: AssetData, accountId: string, onOrBefore?: string): AssetSnapshot | undefined {
  const list = data.history.get(accountId) ?? []
  if (!onOrBefore) return list.at(-1)
  for (let i = list.length - 1; i >= 0; i--) if (list[i].date <= onOrBefore) return list[i]
  return undefined
}

/** 现在的余额按最新汇率换成美分 */
export function currentUsd(balance: number, currency: CurrencyCode, rates: LatestRates): number {
  return toUsdCents(balance, currency, rateOf(rates, currency))
}

/** 某一天的总资产（美分）：每个平台取那天之前最近的余额；历史用当时记下的汇率 */
export function totalAt(data: AssetData, date: string): number {
  let sum = 0
  for (const a of data.accounts) {
    if (a.archived) continue
    const s = latestSnap(data, a.id, date)
    if (s) sum += s.amountUsd
  }
  return sum
}

export function totalNow(data: AssetData, rates: LatestRates): number {
  let sum = 0
  for (const a of data.accounts) {
    if (a.archived) continue
    const s = latestSnap(data, a.id)
    if (s) sum += currentUsd(s.balance, a.currency, rates)
  }
  return sum
}

/** 最近 12 个月每月月底的总资产 */
export function monthlyTotals(data: AssetData, today: string): { label: string; value: number }[] {
  const out: { label: string; value: number }[] = []
  for (let i = 11; i >= 0; i--) {
    const m = dayjs(today).subtract(i, 'month')
    const end = i === 0 ? today : m.endOf('month').format('YYYY-MM-DD')
    out.push({ label: `${m.month() + 1}月`, value: totalAt(data, end) })
  }
  // 去掉最前面还没有任何记录的月份
  while (out.length > 1 && out[0].value === 0) out.shift()
  return out
}

export function usdToCurrency(usdCents: number, currency: CurrencyCode, rates: LatestRates): number {
  return fromUsdCents(usdCents, currency, rateOf(rates, currency))
}
