// 日期都用手机本地日期字符串 YYYY-MM-DD，不依赖服务器时区。
import dayjs from 'dayjs'

export type PeriodKind = 'week' | 'month' | 'year'
/** 0 = 周日开始，1 = 周一开始 */
export type WeekStart = 0 | 1

export interface DateRange {
  start: string
  end: string
}

const FMT = 'YYYY-MM-DD'
export const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六']

export const toDateStr = (d: dayjs.Dayjs) => d.format(FMT)
export const todayStr = () => dayjs().format(FMT)

export function addDays(date: string, n: number): string {
  return toDateStr(dayjs(date).add(n, 'day'))
}

export function diffDays(a: string, b: string): number {
  return dayjs(a).diff(dayjs(b), 'day')
}

export function periodRange(kind: PeriodKind, anchor: string, weekStart: WeekStart): DateRange {
  const d = dayjs(anchor)
  if (kind === 'week') {
    const back = (d.day() - weekStart + 7) % 7
    const start = d.subtract(back, 'day')
    return { start: toDateStr(start), end: toDateStr(start.add(6, 'day')) }
  }
  return { start: toDateStr(d.startOf(kind)), end: toDateStr(d.endOf(kind)) }
}

export function shiftAnchor(kind: PeriodKind, anchor: string, delta: number): string {
  return toDateStr(dayjs(anchor).add(delta, kind))
}

export function inRange(date: string, r: DateRange): boolean {
  return date >= r.start && date <= r.end
}

export function eachDay(r: DateRange): string[] {
  const out: string[] = []
  for (let d = dayjs(r.start); !d.isAfter(dayjs(r.end), 'day'); d = d.add(1, 'day')) out.push(toDateStr(d))
  return out
}

/** 11/30 – 12/6 */
export function shortRange(r: DateRange): string {
  const s = dayjs(r.start)
  const e = dayjs(r.end)
  return `${s.month() + 1}/${s.date()} – ${e.month() + 1}/${e.date()}`
}

export function periodLabel(kind: PeriodKind, r: DateRange, today = todayStr(), weekStart: WeekStart = 1): string {
  const s = dayjs(r.start)
  if (kind === 'year') return `${s.year()}年`
  if (kind === 'month') return `${s.year()}年${s.month() + 1}月`
  const thisWeek = periodRange('week', today, weekStart)
  if (thisWeek.start === r.start) return `本周 · ${shortRange(r)}`
  if (periodRange('week', addDays(today, -7), weekStart).start === r.start) return `上周 · ${shortRange(r)}`
  return shortRange(r)
}

/** 列表里的日期分组标题：今天 · 12月4日 周五 */
export function dayHeader(date: string, today = todayStr()): string {
  const d = dayjs(date)
  const base = `${d.month() + 1}月${d.date()}日 ${WEEKDAY_NAMES[d.day()]}`
  const diff = diffDays(today, date)
  if (diff === 0) return `今天 · ${base}`
  if (diff === 1) return `昨天 · ${base}`
  if (d.year() !== dayjs(today).year()) return `${d.year()}年${base}`
  return base
}

export function monthDay(date: string): string {
  const d = dayjs(date)
  return `${d.month() + 1}/${d.date()}`
}

/**
 * 包含 date 的那个信用卡账单周期。账单日当天的消费算进本期；
 * 账单日超过当月天数（比如 31 号）按当月最后一天算。
 */
export function billingCycle(statementDay: number, date: string): DateRange {
  const d = dayjs(date)
  const clamp = (m: dayjs.Dayjs) => m.date(Math.min(statementDay, m.daysInMonth()))
  const thisClose = clamp(d.startOf('month'))
  if (!d.isAfter(thisClose, 'day')) {
    const prevClose = clamp(d.startOf('month').subtract(1, 'month'))
    return { start: toDateStr(prevClose.add(1, 'day')), end: toDateStr(thisClose) }
  }
  const nextClose = clamp(d.startOf('month').add(1, 'month'))
  return { start: toDateStr(thisClose.add(1, 'day')), end: toDateStr(nextClose) }
}

/** 往前/往后挪 n 个账单周期 */
export function shiftCycle(statementDay: number, cycle: DateRange, delta: number): DateRange {
  let c = cycle
  for (let i = 0; i < Math.abs(delta); i++) {
    c = billingCycle(statementDay, delta > 0 ? addDays(c.end, 1) : addDays(c.start, -1))
  }
  return c
}

export function relativeDays(date: string, today = todayStr()): string {
  const diff = diffDays(today, date)
  if (diff <= 0) return '今天'
  if (diff === 1) return '昨天'
  if (diff < 30) return `${diff} 天前`
  if (diff < 365) return `${Math.floor(diff / 30)} 个月前`
  return `${Math.floor(diff / 365)} 年前`
}
