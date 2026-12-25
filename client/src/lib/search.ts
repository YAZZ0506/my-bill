// 搜以前的账。备注、分类、支付方式、谁花的、外币名、金额、日期都能搜；
// 几个词用空格隔开，要都对上才算。全在手机上算，不用联网。
import { CURRENCIES, CURRENCY_LIST, fromMinor } from '@shared/currency'
import { type PeriodKind, type WeekStart, addDays, inRange, periodRange, shiftAnchor } from '@shared/dates'
import type { CurrencyCode, Expense } from '@shared/types'
import type { Lookup } from '@/db/hooks'
import { byNewest } from './stats'

/** 不计较大小写、全角半角、空格和标点：「trader joes」找得到「Trader Joe's」 */
const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '')

const isDigit = (c: string) => c >= '0' && c <= '9'

/** 数字要从头对起：搜「2月」不该翻出「12月房租」 */
function find(text: string, word: string, from = 0): number {
  let i = text.indexOf(word, from)
  while (i > 0 && isDigit(word[0]) && isDigit(text[i - 1])) i = text.indexOf(word, i + 1)
  return i
}

// ———————————————————— 日期 ————————————————————

const PERIODS = new Map<string, [PeriodKind, number]>([
  ['这周', ['week', 0]],
  ['本周', ['week', 0]],
  ['上周', ['week', -1]],
  ['这个月', ['month', 0]],
  ['本月', ['month', 0]],
  ['上个月', ['month', -1]],
  ['上月', ['month', -1]],
  ['今年', ['year', 0]],
  ['去年', ['year', -1]],
  ['前年', ['year', -2]],
])
const DAYS = new Map([
  ['今天', 0],
  ['昨天', -1],
  ['前天', -2],
])

/** 中文不习惯打空格，「上个月奶茶」「12月机票」里的日期要能自己拆出来 */
const DATE_PHRASE = new RegExp(
  ['20\\d\\d年(?:\\d{1,2}(?:月(?:\\d{1,2}[日号]?)?)?)?', '\\d{1,2}月(?:\\d{1,2}[日号]?)?', ...PERIODS.keys(), ...DAYS.keys()].join('|'),
  'g',
)

type DateTest = (date: string) => boolean

/**
 * 认得的写法：2026、2026年8月、2026-08-15、12月、12月4日、12/4，以及今年、上个月、昨天这些。
 * 没写年份就是每一年的。打到一半（「2026-0」「12/」）也算，结果不会忽然变空。
 */
function parseDate(word: string, today: string, weekStart: WeekStart): DateTest | null {
  const period = PERIODS.get(word)
  if (period) {
    const [kind, shift] = period
    const range = periodRange(kind, shiftAnchor(kind, today, shift), weekStart)
    return (d) => inRange(d, range)
  }
  const shift = DAYS.get(word)
  if (shift !== undefined) {
    const day = addDays(today, shift)
    return (d) => d === day
  }
  const join = (...parts: (string | undefined)[]) =>
    parts
      .filter((p) => p && p !== '0')
      .map((p) => p!.padStart(2, '0'))
      .join('-')
  const full = /^(20\d\d)(?:[年/-](\d{1,2})?(?:[月/-](\d{1,2})?[日号]?)?)?$/.exec(word)
  if (full) {
    const prefix = join(full[1], full[2], full[3])
    return (d) => d.startsWith(prefix)
  }
  const short = /^(\d{1,2})(?:月(?:(\d{1,2})[日号]?)?|\/(\d{1,2})?)$/.exec(word)
  if (short) {
    const prefix = join(short[1], short[2] ?? short[3])
    return (d) => d.startsWith(prefix, 5)
  }
  return null
}

// ———————————————————— 金额 ————————————————————

interface AmountQuery {
  /** 前面写了货币符号，就只看这个币种 */
  currency: CurrencyCode | undefined
  number: string
}

function parseAmount(word: string): AmountQuery | null {
  const currency = CURRENCY_LIST.find((c) => word.startsWith(CURRENCIES[c].symbol.toLowerCase()))
  const rest = currency ? word.slice(CURRENCIES[currency].symbol.length) : word
  const number = /^(\d[\d,]*(?:\.\d*)?)[元块]?$/.exec(rest)?.[1]
  if (number) return { currency, number: number.replaceAll(',', '') }
  // 只打了个符号：这个币种的都算
  return currency && !rest ? { currency, number: '' } : null
}

/** 45 是 45 块几，45.6 是 45.60 到 45.69，45.60 就正好是这个数；450、145 都不算 */
function amountHit({ currency, number }: AmountQuery, amounts: Entry['amounts']): boolean {
  const prefix = !number || number.includes('.') ? number : `${number}.`
  return amounts.some(([c, n]) => (!currency || currency === c) && (n === number || n.startsWith(prefix)))
}

// ———————————————————— 搜 ————————————————————

/** 一笔账能被搜到的东西，先算好，打字时只管比对 */
export interface Entry {
  e: Expense
  text: string
  /** 原币金额；外币的还有折算的美元，信用卡账单上写的是美元 */
  amounts: [CurrencyCode, string][]
}

const plain = (minor: number, currency: CurrencyCode) => fromMinor(minor, currency).toFixed(CURRENCIES[currency].digits)

/** 新的在前，搜出来也是这个顺序 */
export function buildIndex(expenses: Expense[], lk: Pick<Lookup, 'member' | 'method' | 'category'>): Entry[] {
  return [...expenses].sort(byNewest).map((e) => {
    const foreign = e.currency !== 'USD'
    const words = [
      e.note,
      lk.category(e.categoryId)?.name ?? '未分类',
      lk.method(e.methodId)?.name ?? '未选支付方式',
      lk.member(e.spenderId)?.name ?? '',
      foreign ? CURRENCIES[e.currency].name : '',
      e.subscriptionId ? '每月订阅' : '',
    ]
    const amounts: Entry['amounts'] = [[e.currency, plain(e.amount, e.currency)]]
    if (foreign) amounts.push(['USD', plain(e.amountUsd, 'USD')])
    // 用换行隔开：搜的词里不会有换行，不会把两样东西连起来对上
    return { e, text: words.map(fold).join('\n'), amounts }
  })
}

/** 搜索框里的一个词。「12月」既可能是日期也可能写在备注里，几种意思对上一种就行 */
export interface Term {
  text: string
  amount: AmountQuery | null
  date: DateTest | null
}

export function parseQuery(query: string, today: string, weekStart: WeekStart): Term[] {
  return query
    .normalize('NFKC')
    .toLowerCase()
    .replace(DATE_PHRASE, ' $& ')
    .split(/\s+/)
    .map((word) => ({ text: fold(word), amount: parseAmount(word), date: parseDate(word, today, weekStart) }))
    .filter((t) => t.text)
}

const matches = (x: Entry, t: Term) => find(x.text, t.text) >= 0 || !!t.date?.(x.e.date) || (!!t.amount && amountHit(t.amount, x.amounts))

export const search = (index: Entry[], terms: Term[]): Expense[] => index.filter((x) => terms.every((t) => matches(x, t))).map((x) => x.e)

/** 常记的备注，从多到少，点一下就能搜。写法只差大小写、空格的算同一个，用最近一次的写法 */
export function commonNotes(index: Entry[], since: string, max = 12): string[] {
  const seen = new Map<string, { note: string; times: number }>()
  for (const { e } of index) {
    const key = fold(e.note)
    if (!key || e.date < since) continue
    const same = seen.get(key)
    if (same) same.times++
    else seen.set(key, { note: e.note, times: 1 })
  }
  return [...seen.values()]
    .filter((x) => x.times > 1)
    .sort((a, b) => b.times - a.times)
    .slice(0, max)
    .map((x) => x.note)
}

/** 把一段文字按「对上 / 没对上」切开，好把对上的标出来 */
export function splitMarks(text: string, terms: Term[]): { text: string; hit: boolean }[] {
  const chars = [...text]
  let folded = ''
  /** folded 里的每一位来自原文第几个字 */
  const from: number[] = []
  for (const [i, c] of chars.entries()) {
    const f = fold(c)
    folded += f
    for (let k = 0; k < f.length; k++) from.push(i)
  }
  const hit = new Set<number>()
  for (const { text: word } of terms) {
    for (let i = find(folded, word); i >= 0; i = find(folded, word, i + word.length)) {
      for (let c = from[i]; c <= from[i + word.length - 1]; c++) hit.add(c)
    }
  }
  const out: { text: string; hit: boolean }[] = []
  for (const [i, c] of chars.entries()) {
    const last = out.at(-1)
    if (last?.hit === hit.has(i)) last.text += c
    else out.push({ text: c, hit: hit.has(i) })
  }
  return out
}
