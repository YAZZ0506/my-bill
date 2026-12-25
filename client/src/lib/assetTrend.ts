// 资产走势的计算。都是纯函数，结果一律是「显示币种」的最小单位。
//
// 口径：某一天的资产 = 每个平台那天（含）之前最近一次的余额 × 那天的汇率。
// 这样走势图的最后一个点和页面顶部的总额永远一致；余额没动、只是汇率变了，也看得出来。
import { FALLBACK_RATES, fromUsdCents, toUsdCents } from '@shared/currency'
import { addDays } from '@shared/dates'
import type { AssetAccount, AssetSnapshot, CurrencyCode } from '@shared/types'
import dayjs from 'dayjs'

export interface AssetData {
  accounts: AssetAccount[]
  /** 每个平台的余额记录，按日期从早到晚；同一天记过几次的，后记的在后面 */
  history: Map<string, AssetSnapshot[]>
}

/** 某一天 1 美元兑多少，以及这个汇率是哪天的；手机上没存就返回 undefined */
export type RateOn = (currency: CurrencyCode, date: string) => { rate: number; date: string } | undefined

export interface TrendInput {
  history: AssetData['history']
  /** 只算这些平台（全部，或者某个人的） */
  accounts: AssetAccount[]
  today: string
  /** 用哪个币种显示 */
  currency: CurrencyCode
  rateOn: RateOn
}

export function groupHistory(snaps: AssetSnapshot[]): AssetData['history'] {
  const history: AssetData['history'] = new Map()
  const sorted = [...snaps].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
  for (const s of sorted) {
    const list = history.get(s.accountId)
    if (list) list.push(s)
    else history.set(s.accountId, [s])
  }
  return history
}

/** 那天（含）之前最近的一条余额 */
export function snapOn(list: AssetSnapshot[] | undefined, date: string): AssetSnapshot | undefined {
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

/** 从哪天起不算了；没停用是 null。老数据没记停用日期，用最后一次改动的日期代替 */
export function archivedOn(a: AssetAccount): string | null {
  if (!a.archived) return null
  return a.archivedAt ?? dayjs(a.updatedAt).format('YYYY-MM-DD')
}

/** 查到的汇率比记余额那天还早这么多天，说明那段历史没存下来，用记录里带的更准 */
const RATE_GAP_DAYS = 7

/** 某个平台的一笔原币金额，在某一天折成显示币种是多少 */
export function valueOn(input: Pick<TrendInput, 'currency' | 'rateOn'>, a: AssetAccount, s: AssetSnapshot, minor: number, date: string): number {
  if (a.currency === input.currency) return minor
  let usd = minor
  if (a.currency !== 'USD') {
    const r = input.rateOn(a.currency, date)
    usd = toUsdCents(minor, a.currency, r && r.date >= addDays(s.date, -RATE_GAP_DAYS) ? r.rate : s.fxRate)
  }
  return fromUsdCents(usd, input.currency, input.rateOn(input.currency, date)?.rate ?? FALLBACK_RATES[input.currency])
}

/** 一个平台在某一天值多少 */
export function accountOn(input: TrendInput, a: AssetAccount, date: string): number {
  const gone = archivedOn(a)
  if (gone && date >= gone) return 0
  const s = snapOn(input.history.get(a.id), date)
  return s ? valueOn(input, a, s, s.balance, date) : 0
}

export function totalOn(input: TrendInput, date: string): number {
  return input.accounts.reduce((sum, a) => sum + accountOn(input, a, date), 0)
}

/** 走势会变的那些天：记过余额的，和停用平台的 */
function eventDates({ accounts, history }: TrendInput): string[] {
  const dates = new Set<string>()
  for (const a of accounts) {
    const list = history.get(a.id)
    if (!list?.length) continue
    const gone = archivedOn(a)
    for (const s of list) if (!gone || s.date < gone) dates.add(s.date)
    if (gone && gone > list[0].date) dates.add(gone)
  }
  return [...dates].sort()
}

export interface TrendPoint {
  date: string
  value: number
}

/**
 * 走势图的点：每次更新余额的日期一个点，再加上起点和今天。
 * from 是图的起点（null 表示从第一条记录开始）；那时还没有记录的话，从第一条记录开始画。
 */
export function buildTrend(input: TrendInput, from: string | null): TrendPoint[] {
  const events = eventDates(input)
  if (!events.length) return []
  const start = from && from > events[0] ? from : events[0]
  // 两部手机时区不同时，对方记的「今天」可能比这部手机晚一天
  const last = events[events.length - 1]
  const end = last > input.today ? last : input.today
  const dates = new Set([start, ...events.filter((d) => d > start), end])
  return [...dates].sort().map((date) => ({ date, value: totalOn(input, date) }))
}

export interface TrendChange {
  delta: number
  /** 百分比，保留一位小数；起点是 0 时没法算 */
  pct: number | null
  /** 这段时间里新加的平台：第一次记的余额不是「涨」出来的，要单独说明 */
  added: { count: number; value: number }
}

export function percent(delta: number, base: number): number | null {
  return base > 0 ? Math.round((delta / base) * 1000) / 10 : null
}

/** 走势图从头到尾变了多少 */
export function trendChange(input: TrendInput, points: TrendPoint[]): TrendChange | null {
  const base = points[0]
  const now = points.at(-1)
  if (!base || !now || base.date === now.date) return null
  const added = { count: 0, value: 0 }
  for (const a of input.accounts) {
    const first = input.history.get(a.id)?.[0]
    if (!first || first.date <= base.date || archivedOn(a)) continue
    added.count++
    added.value += valueOn(input, a, first, first.balance, first.date)
  }
  const delta = now.value - base.value
  return { delta, pct: percent(delta, base.value), added }
}

export interface DayUpdate {
  account: AssetAccount
  /** 原币余额 */
  balance: number
  /** 和上一次记录比（原币）；第一次记是 null */
  delta: number | null
  /** 这次更新让总额变了多少（显示币种）；第一次记就是整笔余额 */
  value: number
}

export interface DayLog {
  date: string
  total: number
  /** 和上一个有更新的日子比；第一天是 null */
  change: number | null
  /** change 里面来自汇率变动的部分（余额没动，折算出来的钱变了） */
  fx: number
  updates: DayUpdate[]
  /** 这天停用的平台 */
  archived: AssetAccount[]
}

/** 按日期列出每次更新，新的在前 */
export function dayLogs(input: TrendInput): DayLog[] {
  const out: DayLog[] = []
  let prevTotal: number | null = null
  for (const date of eventDates(input)) {
    const updates: DayUpdate[] = []
    const archived: AssetAccount[] = []
    let explained = 0
    for (const a of input.accounts) {
      const list = input.history.get(a.id)
      const now = snapOn(list, date)
      if (!now) continue
      const gone = archivedOn(a)
      const before = snapOn(list, addDays(date, -1))
      if (gone && date >= gone) {
        if (date === gone && before) {
          archived.push(a)
          explained -= valueOn(input, a, before, before.balance, date)
        }
        continue
      }
      if (now.date !== date) continue
      const delta = before ? now.balance - before.balance : null
      const value = valueOn(input, a, now, delta ?? now.balance, date)
      updates.push({ account: a, balance: now.balance, delta, value })
      explained += value
    }
    const total = totalOn(input, date)
    const change: number | null = prevTotal === null ? null : total - prevTotal
    out.push({ date, total, change, fx: change === null ? 0 : change - explained, updates, archived })
    prevTotal = total
  }
  return out.reverse()
}

export interface MonthChange {
  /** YYYY-MM */
  month: string
  value: number
}

/**
 * 每个月多了多少：月底减上月底，本月算到今天。
 * 开始记的第一个月没有「上月底」可比，而且那时还在陆续添加平台，所以不算。
 */
export function monthlyChanges(input: TrendInput, months = 12): MonthChange[] {
  const first = eventDates(input)[0]
  if (!first) return []
  const out: MonthChange[] = []
  for (let i = months - 1; i >= 0; i--) {
    const m = dayjs(input.today).startOf('month').subtract(i, 'month')
    const prevEnd = m.subtract(1, 'day').format('YYYY-MM-DD')
    if (prevEnd < first) continue
    const end = i === 0 ? input.today : m.endOf('month').format('YYYY-MM-DD')
    out.push({ month: m.format('YYYY-MM'), value: totalOn(input, end) - totalOn(input, prevEnd) })
  }
  return out
}
