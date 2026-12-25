// 演示数据：最近四个多月的账（含一次东京、一次香港旅行）和一年的资产余额。
// 全部带 demo 标记，可以在「我的 → 数据」里一键清掉。
import { FALLBACK_RATES, toMinor, toUsdCents } from '@shared/currency'
import { addDays, todayStr } from '@shared/dates'
import type { AssetAccount, AssetSnapshot, AssetType, CurrencyCode, Expense, FxStatus } from '@shared/types'
import dayjs from 'dayjs'
import { fetchSeries, lastRate } from '@/lib/fx'
import { db, newId } from './db'

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NOTES: Record<string, string[]> = {
  'c-food': ["Trader Joe's 买菜", 'Costco 囤货', '火锅', '拉面', '韩餐', 'Whole Foods', '中超买菜', '披萨外卖', '寿司', '越南粉', '早午餐', '麻辣烫'],
  'c-daily': ['Target 日用品', 'Costco 纸巾', '洗衣液', '猫砂', '厨房用品', 'Amazon 收纳盒', '牙膏洗发水', '垃圾袋'],
  'c-clothes': ['Uniqlo 毛衣', 'Zara 外套', '运动鞋', '袜子', '羽绒服', '睡衣'],
  'c-snack': ['奶茶', '咖啡', '薯片', '冰淇淋', '甜品', '面包', '水果'],
  'c-transport': ['加油', '停车', 'Uber', '地铁', '洗车', '过路费'],
  'c-other': ['理发', '电影票', '生日礼物', '药店', '快递', '话费'],
}

const CNY_NOTES: [string, string][] = [
  ['c-clothes', '淘宝 毛衣'],
  ['c-daily', '淘宝 收纳'],
  ['c-daily', '拼多多 日用品'],
  ['c-clothes', '淘宝 围巾'],
  ['c-other', '给爸妈买的礼物'],
]

type Range = [number, number]
const USD_RANGE: Record<string, Range> = {
  'c-food': [8, 95],
  'c-daily': [5, 70],
  'c-clothes': [20, 140],
  'c-snack': [3, 14],
  'c-transport': [3, 55],
  'c-other': [6, 60],
}

interface TripItem {
  cat: string
  notes: string[]
  range: Range
  perDay: Range
}

const TOKYO: TripItem[] = [
  { cat: 'c-food', notes: ['一兰拉面', '回转寿司', '烧鸟居酒屋', '牛丼', '筑地海鲜'], range: [980, 6800], perDay: [2, 3] },
  { cat: 'c-snack', notes: ['便利店', '抹茶冰淇淋', '药妆店零食'], range: [150, 1200], perDay: [1, 2] },
  { cat: 'c-transport', notes: ['JR 车票', 'Suica 充值', '出租车'], range: [200, 3800], perDay: [1, 1] },
]
const HONG_KONG: TripItem[] = [
  { cat: 'c-food', notes: ['茶餐厅', '烧鹅饭', '点心', '车仔面'], range: [45, 380], perDay: [2, 3] },
  { cat: 'c-snack', notes: ['蛋挞', '丝袜奶茶', '鸡蛋仔'], range: [18, 60], perDay: [1, 2] },
  { cat: 'c-transport', notes: ['叮叮车', '八达通充值', '天星小轮'], range: [3, 150], perDay: [1, 1] },
]

const SPENDERS: [string, number][] = [
  ['m-miao', 55],
  ['m-wang', 45],
]

export async function seedDemo(): Promise<void> {
  const rand = mulberry32(20261210)
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo)
  const int = (lo: number, hi: number) => Math.floor(between(lo, hi + 1))
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)]
  const weighted = (items: [string, number][]) => {
    const total = items.reduce((s, [, w]) => s + w, 0)
    let x = rand() * total
    for (const [v, w] of items) {
      x -= w
      if (x <= 0) return v
    }
    return items[0][0]
  }

  const today = todayStr()
  const start = addDays(today, -129)
  const assetStart = dayjs(today).subtract(11, 'month').startOf('month').format('YYYY-MM-DD')

  let online = true
  try {
    await fetchSeries(assetStart, today, 5000)
  } catch {
    online = false
  }

  /** 支付方式：人民币用支付宝/微信，出国多刷信用卡；平时各有各的习惯 */
  const methodFor = (spender: string, currency: CurrencyCode): string => {
    if (currency === 'CNY') return pick(['pm-alipay', 'pm-wechat'])
    if (currency !== 'USD') return weighted([['pm-card-wang', 50], ['pm-cash', 30], ['pm-applepay', 20]])
    if (spender === 'm-miao') return weighted([['pm-card-wang', 40], ['pm-applepay', 30], ['pm-card-miao', 20], ['pm-cash', 10]])
    return weighted([['pm-card-wang', 50], ['pm-applepay', 25], ['pm-debit', 20], ['pm-cash', 5]])
  }

  const fxFor = async (currency: CurrencyCode, date: string): Promise<{ rate: number; fxDate: string | null; status: FxStatus }> => {
    if (currency === 'USD') return { rate: 1, fxDate: null, status: 'base' }
    const r = await lastRate(currency, date)
    if (r) return { rate: r.rate, fxDate: r.date, status: 'auto' }
    return { rate: FALLBACK_RATES[currency], fxDate: null, status: online ? 'auto' : 'pending' }
  }

  const expenses: Expense[] = []
  const add = async (date: string, categoryId: string, value: number, currency: CurrencyCode, note: string, method?: string) => {
    const spenderId = weighted(SPENDERS)
    const methodId = method ?? methodFor(spenderId, currency)
    const amount = toMinor(value, currency)
    const fx = await fxFor(currency, date)
    const ts = dayjs(date).hour(int(8, 21)).minute(int(0, 59)).valueOf()
    expenses.push({
      id: newId(),
      amount,
      currency,
      fxRate: fx.rate,
      fxDate: fx.fxDate,
      fxStatus: fx.status,
      amountUsd: toUsdCents(amount, currency, fx.rate),
      spenderId,
      methodId,
      categoryId,
      date,
      note,
      createdBy: spenderId,
      createdAt: ts,
      updatedAt: ts,
      deleted: 0,
      dirty: 0,
      demo: 1,
    })
  }

  const tokyoStart = addDays(today, -60)
  const hkStart = addDays(today, -20)
  const inTrip = (date: string, s: string, days: number) => date >= s && date <= addDays(s, days - 1)

  for (let date = start; date <= today; date = addDays(date, 1)) {
    if (inTrip(date, tokyoStart, 6)) {
      if (date === tokyoStart) await add(date, 'c-travel', int(42000, 68000), 'JPY', '东京 酒店 5 晚', 'pm-card-wang')
      for (const item of TOKYO) {
        for (let i = int(...item.perDay); i > 0; i--) {
          await add(date, item.cat, Math.round(between(...item.range) / 10) * 10, 'JPY', pick(item.notes))
        }
      }
      continue
    }
    if (inTrip(date, hkStart, 3)) {
      if (date === hkStart) await add(date, 'c-travel', Math.round(between(1500, 2400)), 'HKD', '香港 酒店 2 晚', 'pm-card-wang')
      for (const item of HONG_KONG) {
        for (let i = int(...item.perDay); i > 0; i--) {
          await add(date, item.cat, Math.round(between(...item.range)), 'HKD', pick(item.notes))
        }
      }
      continue
    }

    if (date === addDays(tokyoStart, -16)) await add(date, 'c-travel', 1186.4, 'USD', '东京 往返机票', 'pm-card-wang')
    if (date === addDays(hkStart, -9)) await add(date, 'c-travel', 684.2, 'USD', '香港 机票', 'pm-card-wang')

    const count = pick([0, 1, 1, 2, 2, 2, 3, 3, 4])
    for (let i = 0; i < count; i++) {
      const cat = weighted([
        ['c-food', 36],
        ['c-daily', 14],
        ['c-clothes', 6],
        ['c-snack', 17],
        ['c-transport', 18],
        ['c-other', 9],
      ])
      await add(date, cat, Math.round(between(...USD_RANGE[cat]) * 100) / 100, 'USD', pick(NOTES[cat]))
    }
    if (rand() < 0.14) {
      const [cat, note] = pick(CNY_NOTES)
      await add(date, cat, Math.round(between(39, 599)), 'CNY', note)
    }
  }

  // 资产：每月 28 号记一次余额，最近再记一次
  const accounts: [string, AssetType, string | null, CurrencyCode, number, number, number][] = [
    // 名称、类型、归属、币种、起始余额、每月趋势、波动
    ['Chase 储蓄', 'bank', null, 'USD', 18200, 320, 380],
    ['Bank of America', 'bank', 'm-wang', 'USD', 6400, 60, 520],
    ['招商银行', 'bank', 'm-miao', 'CNY', 36500, 600, 900],
    ['汇丰香港', 'bank', null, 'HKD', 28000, 150, 600],
    ['Robinhood', 'broker', 'm-miao', 'USD', 12100, 180, 900],
    ['Fidelity 401(k)', 'retirement', 'm-wang', 'USD', 52300, 820, 1500],
    ['现金', 'cash', null, 'USD', 420, 0, 60],
  ]
  const accRows: AssetAccount[] = []
  const snapRows: AssetSnapshot[] = []
  const now = Date.now()
  for (const [i, [name, type, ownerId, currency, startBal, trend, noise]] of accounts.entries()) {
    const id = newId()
    accRows.push({ id, name, type, ownerId, currency, sort: i, archived: 0, note: '', createdAt: now, updatedAt: now, deleted: 0, dirty: 0, demo: 1 })
    let bal = startBal
    const dates: string[] = []
    for (let m = 0; m < 12; m++) {
      const d = dayjs(assetStart).add(m, 'month').date(28).format('YYYY-MM-DD')
      if (d < today) dates.push(d)
    }
    dates.push(addDays(today, -int(0, 4)))
    for (const date of dates) {
      bal = Math.max(0, bal + trend + between(-noise, noise))
      const balance = toMinor(Math.round(bal * 100) / 100, currency)
      const fx = await fxFor(currency, date)
      const ts = dayjs(date).hour(20).valueOf()
      snapRows.push({ id: newId(), accountId: id, date, balance, fxRate: fx.rate, amountUsd: toUsdCents(balance, currency, fx.rate), note: '', createdAt: ts, updatedAt: ts, deleted: 0, dirty: 0, demo: 1 })
    }
  }

  await db.transaction('rw', [db.expenses, db.assetAccounts, db.assetSnapshots], async () => {
    await db.expenses.bulkAdd(expenses)
    await db.assetAccounts.bulkAdd(accRows)
    await db.assetSnapshots.bulkAdd(snapRows)
  })
}

export async function hasDemo(): Promise<boolean> {
  const e = await db.expenses.filter((x) => x.demo === 1).first()
  const a = await db.assetAccounts.filter((x) => x.demo === 1).first()
  return !!(e || a)
}

/** 返回清掉了几条 */
export async function clearDemo(): Promise<number> {
  return db.transaction('rw', [db.expenses, db.photos, db.assetAccounts, db.assetSnapshots], async () => {
    const ids = (await db.expenses.filter((x) => x.demo === 1).primaryKeys()) as string[]
    await db.photos.where('expenseId').anyOf(ids).delete()
    await db.expenses.bulkDelete(ids)
    const snaps = await db.assetSnapshots.filter((x) => x.demo === 1).delete()
    const accounts = await db.assetAccounts.filter((x) => x.demo === 1).delete()
    return ids.length + snaps + accounts
  })
}
