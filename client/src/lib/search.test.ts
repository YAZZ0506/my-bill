import { toUsdCents } from '@shared/currency'
import type { Category, Expense, Member, PaymentMethod } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { buildIndex, commonNotes, parseQuery, search, splitMarks } from './search'

const TODAY = '2026-12-25'
const NAMES: Record<string, string> = {
  'm-miao': '喵喵',
  'm-wang': '汪汪',
  'c-food': '吃饭买菜',
  'c-snack': '零食',
  'c-travel': '节假日旅行',
  'pm-card-wang': '汪汪的信用卡',
  'pm-cash': '现金',
}
const named = <T>(id: string | null | undefined) => (id && NAMES[id] ? ({ id, name: NAMES[id] } as T) : undefined)
const lk = { member: named<Member>, method: named<PaymentMethod>, category: named<Category> }

let seq = 0
const expense = (note: string, date: string, extra: Partial<Expense> = {}): Expense => {
  const e: Expense = {
    id: note || `e${seq}`, amount: 10_00, currency: 'USD', fxRate: 1, fxDate: null, fxStatus: 'base', amountUsd: 0, spenderId: 'm-miao', methodId: 'pm-cash', categoryId: 'c-food',
    date, note, createdBy: null, createdAt: seq++, updatedAt: 0, deleted: 0, dirty: 0, ...extra,
  }
  return { ...e, amountUsd: extra.amountUsd ?? toUsdCents(e.amount, e.currency, e.fxRate) }
}

/** 搜出来的备注，按显示的顺序 */
const run = (list: Expense[], query: string, today = TODAY) => search(buildIndex(list, lk), parseQuery(query, today, 1)).map((e) => e.note)

describe('搜文字', () => {
  const list = [
    expense("Trader Joe's 买菜", '2026-12-20'),
    expense('Costco 纸巾', '2026-12-18', { methodId: 'pm-card-wang' }),
    expense('H Mart', '2026-12-10', { spenderId: 'm-wang' }),
    expense('奶茶', '2026-12-08', { categoryId: 'c-snack', spenderId: 'm-wang' }),
    expense('🧋', '2026-12-07', { categoryId: 'c-snack' }),
    expense('一兰拉面', '2026-10-28', { amount: 980, currency: 'JPY', fxRate: 161 }),
    expense('Netflix', '2026-10-05', { subscriptionId: 's1', categoryId: 'gone', methodId: null }),
  ]

  it('不计较大小写、全角半角、空格和标点', () => {
    expect(run(list, 'COSTCO')).toEqual(['Costco 纸巾'])
    expect(run(list, 'ｃｏｓｔｃｏ纸巾')).toEqual(['Costco 纸巾'])
    expect(run(list, 'trader joes')).toEqual(["Trader Joe's 买菜"])
    expect(run(list, 'joe’s')).toEqual(["Trader Joe's 买菜"])
    expect(run(list, 'hmart')).toEqual(['H Mart'])
    expect(run(list, '🧋')).toEqual(['🧋'])
  })

  it('分类、支付方式、谁花的、外币、每月订阅也能搜；删掉的分类按「未分类」', () => {
    expect(run(list, '零食')).toEqual(['奶茶', '🧋'])
    expect(run(list, '信用卡')).toEqual(['Costco 纸巾'])
    expect(run(list, '汪汪')).toEqual(['Costco 纸巾', 'H Mart', '奶茶'])
    expect(run(list, '日元')).toEqual(['一兰拉面'])
    expect(run(list, '订阅')).toEqual(['Netflix'])
    expect(run(list, '未分类')).toEqual(['Netflix'])
    expect(run(list, '未选')).toEqual(['Netflix'])
  })

  it('几个词要都对上，全角空格也行；只有标点等于没搜', () => {
    expect(run(list, '汪汪 奶茶')).toEqual(['奶茶'])
    expect(run(list, '现金　买菜')).toEqual(["Trader Joe's 买菜", 'H Mart', '一兰拉面'])
    expect(run(list, 'costco 奶茶')).toEqual([])
    expect(parseQuery('  ， 。', TODAY, 1)).toEqual([])
    expect(run(list, '奶茶 。')).toEqual(['奶茶'])
  })

  it('不会把备注末尾和分类开头连起来对上', () => {
    expect(run(list, '奶茶零食')).toEqual([])
  })

  it('对象自带的名字不会被当成日期', () => {
    expect(run(list, 'constructor')).toEqual([])
    expect(run(list, 'toString')).toEqual([])
  })
})

describe('搜金额', () => {
  const list = [
    expense('a', '2026-12-05', { amount: 45_60 }),
    expense('b', '2026-12-04', { amount: 45_00 }),
    expense('c', '2026-12-03', { amount: 450_00 }),
    expense('d', '2026-12-02', { amount: 1_234_56 }),
    expense('e', '2026-12-01', { amount: 7300, currency: 'JPY', fxRate: 160 }),
    expense('f', '2026-11-30', { amount: 45_80, currency: 'HKD', fxRate: 7.8 }),
  ]

  it('整数找这么多块几；写到小数就从头对', () => {
    expect(run(list, '45')).toEqual(['a', 'b', 'e', 'f'])
    expect(run(list, '45.')).toEqual(['a', 'b', 'e', 'f'])
    expect(run(list, '45.6')).toEqual(['a', 'e'])
    expect(run(list, '45.60')).toEqual(['a'])
    expect(run(list, '4')).toEqual([])
    expect(run(list, '60')).toEqual([])
  })

  it('外币按原币或者折算的美元都找得到', () => {
    // 7300 日元 ÷ 160 = $45.625
    expect(run(list, '7300')).toEqual(['e'])
    expect(run(list, '45.63')).toEqual(['e'])
  })

  it('照着页面上的写法搜也行：货币符号、千分位、「块」', () => {
    expect(run(list, '1,234.56')).toEqual(['d'])
    expect(run(list, '$1,234')).toEqual(['d'])
    expect(run(list, 'HK$45')).toEqual(['f'])
    expect(run(list, 'jp¥7,300')).toEqual(['e'])
    expect(run(list, '￥45')).toEqual([])
    expect(run(list, '450块')).toEqual(['c'])
    expect(run(list, 'hk$')).toEqual(['f'])
  })

  it('备注里的数字也算，但要从头对起', () => {
    const notes = [expense('iPhone 15 壳', '2026-12-02'), expense('115 路', '2026-12-01')]
    expect(run(notes, '15')).toEqual(['iPhone 15 壳'])
    expect(run(notes, 'iphone 1')).toEqual(['iPhone 15 壳'])
  })
})

describe('搜日期', () => {
  const list = [
    expense('圣诞', '2026-12-25'),
    expense('周一', '2026-12-21'),
    expense('上周日', '2026-12-20'),
    expense('十二月初', '2026-12-04'),
    expense('十一月', '2026-11-30'),
    expense('二月', '2026-02-14'),
    expense('去年十二月', '2025-12-04'),
  ]

  it('年、月、日的各种写法', () => {
    expect(run(list, '2025')).toEqual(['去年十二月'])
    expect(run(list, '2025年')).toEqual(['去年十二月'])
    expect(run(list, '2026年11月')).toEqual(['十一月'])
    expect(run(list, '2026-02')).toEqual(['二月'])
    expect(run(list, '2026/2/14')).toEqual(['二月'])
    expect(run(list, '2026年2月14日')).toEqual(['二月'])
    expect(run(list, '２月')).toEqual(['二月'])
  })

  it('没写年份就是每一年的', () => {
    expect(run(list, '12/4')).toEqual(['十二月初', '去年十二月'])
    expect(run(list, '12/04')).toEqual(['十二月初', '去年十二月'])
    expect(run(list, '12月4号')).toEqual(['十二月初', '去年十二月'])
    expect(run(list, '12月')).toEqual(['圣诞', '周一', '上周日', '十二月初', '去年十二月'])
  })

  it('今年、上个月、昨天这些按今天算，周从设置的那天开始', () => {
    expect(run(list, '去年')).toEqual(['去年十二月'])
    expect(run(list, '上个月')).toEqual(['十一月'])
    expect(run(list, '今天')).toEqual(['圣诞'])
    expect(run(list, '前天', '2026-12-27')).toEqual(['圣诞'])
    expect(run(list, '这周')).toEqual(['圣诞', '周一'])
    expect(search(buildIndex(list, lk), parseQuery('本周', TODAY, 0)).map((e) => e.note)).toEqual(['圣诞', '周一', '上周日'])
    // 3/31 往前一个月没有 31 号，也还是 2 月；一月的上个月是去年十二月
    expect(run(list, '上个月', '2026-03-31')).toEqual(['二月'])
    expect(run(list, '上个月', '2026-01-05')).toEqual(['去年十二月'])
  })

  it('打到一半时结果不会忽然变空', () => {
    for (const q of ['2026-', '2026-0', '2026-02', '2026-02-', '2026-02-0']) expect(run(list, q)).toContain('二月')
    for (const q of ['12月', '12月4', '12月4日', '12/', '12/0', '12/04']) expect(run(list, q)).toContain('十二月初')
  })
})

describe('日期和别的词连着写', () => {
  const list = [
    expense('奶茶', '2026-11-20'),
    expense('珍珠奶茶', '2026-12-02'),
    expense('12月房租', '2026-11-30'),
    expense('2月房租', '2026-01-31'),
    expense('房租', '2025-12-31'),
  ]

  it('会自己拆开', () => {
    expect(run(list, '上个月奶茶')).toEqual(['奶茶'])
    expect(run(list, '奶茶今年')).toEqual(['珍珠奶茶', '奶茶'])
    expect(run(list, '2025年12月房租')).toEqual(['房租'])
  })

  it('备注里本来就写着月份的也找得到，「2月」不会翻出「12月」', () => {
    expect(run(list, '12月房租')).toEqual(['12月房租', '房租'])
    expect(run(list, '2月房租')).toEqual(['2月房租'])
  })
})

describe('常记的备注', () => {
  it('从多到少，写法不同的合成一个、用最近的写法；只记过一次的和太早的不算', () => {
    const list = [
      expense('Costco', '2026-12-20'),
      expense('costco ', '2026-12-10'),
      expense('奶茶', '2026-12-09'),
      expense('奶茶', '2026-12-08'),
      expense('奶茶', '2026-12-07'),
      expense('牙医', '2026-12-06'),
      expense('', '2026-12-05'),
      expense('', '2026-12-04'),
      expense('搬家', '2024-01-02'),
      expense('搬家', '2024-01-01'),
    ]
    const index = buildIndex(list, lk)
    expect(commonNotes(index, '2025-12-25')).toEqual(['奶茶', 'Costco'])
    expect(commonNotes(index, '2025-12-25', 1)).toEqual(['奶茶'])
  })
})

describe('标出对上的字', () => {
  /** 对上的部分用【】括起来 */
  const marked = (text: string, query: string) =>
    splitMarks(text, parseQuery(query, TODAY, 1))
      .map((p) => (p.hit ? `【${p.text}】` : p.text))
      .join('')

  it('按原文的写法标，中间的空格标点一起标上', () => {
    expect(marked('Costco 纸巾', 'costco')).toBe('【Costco】 纸巾')
    expect(marked('Costco 纸巾', 'costco纸巾')).toBe('【Costco 纸巾】')
    expect(marked("Trader Joe's 买菜", 'joes 买菜')).toBe("Trader 【Joe's】 【买菜】")
    expect(marked('🧋🧋 奶茶', '奶茶')).toBe('🧋🧋 【奶茶】')
  })

  it('出现几次标几次；没对上就原样', () => {
    expect(marked('茶叶和奶茶', '茶')).toBe('【茶】叶和奶【茶】')
    expect(marked('加油', '奶茶')).toBe('加油')
    expect(marked('', '奶茶')).toBe('')
    expect(marked('12月房租', '2月')).toBe('12月房租')
  })
})
