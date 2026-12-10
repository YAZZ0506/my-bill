import type { CurrencyCode } from './types'

export interface CurrencyDef {
  code: CurrencyCode
  name: string
  symbol: string
  /** 小数位数：日元 0，其他 2 */
  digits: number
}

export const BASE_CURRENCY: CurrencyCode = 'USD'

export const CURRENCIES: Record<CurrencyCode, CurrencyDef> = {
  USD: { code: 'USD', name: '美元', symbol: '$', digits: 2 },
  HKD: { code: 'HKD', name: '港币', symbol: 'HK$', digits: 2 },
  CNY: { code: 'CNY', name: '人民币', symbol: '¥', digits: 2 },
  // 人民币和日元都用 ¥，日元统一写 JP¥ 避免混淆
  JPY: { code: 'JPY', name: '日元', symbol: 'JP¥', digits: 0 },
}

export const CURRENCY_LIST: CurrencyCode[] = ['USD', 'HKD', 'CNY', 'JPY']
export const FOREIGN_CURRENCIES: CurrencyCode[] = ['HKD', 'CNY', 'JPY']

/** 网络取不到汇率时的兜底值（1 USD 兑多少），会被标成「待更新」 */
export const FALLBACK_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  HKD: 7.83,
  CNY: 6.67,
  JPY: 161,
}

const pow10 = (n: number) => 10 ** n

export function toMinor(value: number, currency: CurrencyCode): number {
  return Math.round(value * pow10(CURRENCIES[currency].digits))
}

export function fromMinor(minor: number, currency: CurrencyCode): number {
  return minor / pow10(CURRENCIES[currency].digits)
}

/** 原币（最小单位）→ 美分 */
export function toUsdCents(minor: number, currency: CurrencyCode, ratePerUsd: number): number {
  if (currency === 'USD') return minor
  return Math.round((fromMinor(minor, currency) / ratePerUsd) * 100)
}

/** 美分 → 目标币种（最小单位） */
export function fromUsdCents(usdCents: number, currency: CurrencyCode, ratePerUsd: number): number {
  if (currency === 'USD') return usdCents
  return toMinor((usdCents / 100) * ratePerUsd, currency)
}

const formatters = new Map<string, Intl.NumberFormat>()
function numberFormat(digits: number, compact: boolean): Intl.NumberFormat {
  const key = `${digits}|${compact}`
  let f = formatters.get(key)
  if (!f) {
    f = compact
      ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
      : new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    formatters.set(key, f)
  }
  return f
}

export interface FormatOptions {
  /** 大数字用 1.2K / 3.4M 这样的写法（图表刻度用） */
  compact?: boolean
  /** 去掉 .00 */
  trimZeros?: boolean
  /** 只显示到整数（汇总表用） */
  whole?: boolean
}

export function formatMoney(minor: number, currency: CurrencyCode, opts: FormatOptions = {}): string {
  const def = CURRENCIES[currency]
  const value = fromMinor(Math.abs(minor), currency)
  let text = numberFormat(opts.whole ? 0 : def.digits, !!opts.compact).format(value)
  if (opts.trimZeros && def.digits > 0) text = text.replace(/\.00$/, '')
  return `${minor < 0 ? '-' : ''}${def.symbol}${text}`
}

/** 最小单位 → 键盘上可编辑的字符串，比如 1250 USD → "12.5" */
export function minorToInput(minor: number, currency: CurrencyCode): string {
  const digits = CURRENCIES[currency].digits
  if (digits === 0) return String(minor)
  const text = fromMinor(minor, currency).toFixed(digits)
  return text.replace(/\.?0+$/, '')
}
