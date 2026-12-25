import {
  type DateRange,
  type PeriodKind,
  WEEKDAY_SHORT,
  addDays,
  billingCycle,
  diffDays,
  eachDay,
  periodLabel,
  periodRange,
  shiftAnchor,
  shiftCycle,
  shortRange,
} from '@shared/dates'
import type { Expense } from '@shared/types'
import { IconChevronLeft, IconChevronRight, IconX } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { type BarColumn, Donut, SplitBar, StackedBars } from '@/components/charts'
import { ExpenseRow } from '@/components/ExpenseRow'
import { Mascot } from '@/components/Mascot'
import {
  CategoryBadge,
  DisplayCurrencyToggle,
  Empty,
  MethodBadge,
  Segmented,
  ToneText,
  cardFor,
  cx,
  memberColors,
  useGo,
  useMoney,
} from '@/components/ui'
import { type Lookup, isCreditCard, useExpenses, useLookup, useToday } from '@/db/hooks'
import { usePrefs } from '@/lib/prefs'
import { type DisplayExpense, byNewest, changePct, changeText, displayExpenses, groupList, groupSum, sumExpenses } from '@/lib/stats'

type Tab = PeriodKind | 'card'
type MoneyFormatter = ReturnType<typeof useMoney>['fmt']

export default function Stats() {
  const lk = useLookup()
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(window.location.search).get('tab') as Tab) || 'month')
  if (!lk) return null
  return (
    <div className="pb-4">
      <div className="safe-top mb-3 flex justify-center">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'week', label: '周' },
            { value: 'month', label: '月' },
            { value: 'year', label: '年' },
            { value: 'card', label: '信用卡' },
          ]}
        />
      </div>
      {tab === 'card' ? <CardStats lk={lk} /> : <PeriodStats key={tab} kind={tab} lk={lk} />}
    </div>
  )
}

const UNIT: Record<PeriodKind, string> = { week: '上周', month: '上月', year: '去年' }
const NO_METHOD = '__none__'

function PeriodStats({ kind, lk }: { kind: PeriodKind; lk: Lookup }) {
  const prefs = usePrefs()
  const { currency, rate, fmt } = useMoney()
  const today = useToday()
  /** 在看哪一期；null 就是本期，过了这一期自动换到新的 */
  const [pickedAnchor, setPickedAnchor] = useState<string | null>(null)
  const anchor = pickedAnchor ?? today
  const [spender, setSpender] = useState<string | null>(null)
  const [method, setMethod] = useState<string | null>(null)
  const [openCat, setOpenCat] = useState<string | null>(null)

  const range = periodRange(kind, anchor, prefs.weekStart)
  const isCurrent = range.end >= today
  // 本期还没过完时，和上一期的同一段时间比
  const prevFull = periodRange(kind, shiftAnchor(kind, anchor, -1), prefs.weekStart)
  const prevEnd = isCurrent ? addDays(prevFull.start, diffDays(today, range.start)) : prevFull.end
  const prevRange = { start: prevFull.start, end: prevEnd < prevFull.end ? prevEnd : prevFull.end }
  const all = useExpenses(range.start, range.end)
  const prevAll = useExpenses(prevRange.start, prevRange.end)
  const match = (e: Expense) => (!spender || e.spenderId === spender) && (!method || (e.methodId ?? NO_METHOD) === method)
  const list = useMemo(() => displayExpenses((all ?? []).filter(match), currency, rate), [all, spender, method, currency, rate])
  const prevList = useMemo(() => displayExpenses((prevAll ?? []).filter(match), currency, rate), [prevAll, spender, method, currency, rate])

  const total = sumExpenses(list)
  const change = changeText(changePct(total, sumExpenses(prevList)), isCurrent ? `${UNIT[kind]}同期` : UNIT[kind])
  const me = lk.member(prefs.me)

  const byCat = [...groupSum(list, (e) => e.categoryId).entries()].sort((a, b) => b[1] - a[1])
  const catLists = groupList(list, (e) => e.categoryId)
  const columns = buildColumns(kind, range, list, lk, today)
  const methodName = method === NO_METHOD ? '未选支付方式' : lk.method(method)?.name

  return (
    <>
      <div className="mb-1 flex items-center justify-between px-1 text-[14px]">
        <button type="button" className="press p-1" aria-label="上一期" onClick={() => setPickedAnchor(shiftAnchor(kind, anchor, -1))}>
          <IconChevronLeft size={20} />
        </button>
        <span>{periodLabel(kind, range, today, prefs.weekStart)}</span>
        <button
          type="button"
          className="press p-1 disabled:opacity-30"
          aria-label="下一期"
          disabled={isCurrent}
          onClick={() => {
            const next = shiftAnchor(kind, anchor, 1)
            setPickedAnchor(periodRange(kind, next, prefs.weekStart).end >= today ? null : next)
          }}
        >
          <IconChevronRight size={20} />
        </button>
      </div>

      <div className="mb-3 text-center">
        <div className="flex items-center justify-center gap-2">
          <span className="num text-[30px] leading-tight">{fmt(total)}</span>
          <DisplayCurrencyToggle />
        </div>
        <div className="text-[12px]">
          <ToneText tone={change.tone}>{change.text}</ToneText>
          <span className="text-mute"> · {list.length} 笔</span>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap justify-center gap-1.5">
        <button type="button" className={cx('chip press', !spender && 'chip-on')} onClick={() => setSpender(null)}>
          全部
        </button>
        {lk.members.map((mb) => (
          <button type="button" key={mb.id} className={cx('chip press !py-0.5', spender === mb.id && 'chip-on')} onClick={() => setSpender(spender === mb.id ? null : mb.id)}>
            <Mascot avatar={mb.avatar} size={20} />
            {mb.name}
          </button>
        ))}
        {method && (
          <button type="button" className="chip chip-on press" onClick={() => setMethod(null)}>
            {methodName}
            <IconX size={13} />
          </button>
        )}
      </div>

      {!all ? null : list.length === 0 ? (
        <Empty avatar={me?.avatar ?? 'cat-orange'} title="这段时间没有账">换个时间看看</Empty>
      ) : (
        <div className="space-y-3">
          {!spender && <WhoSpent lk={lk} list={list} total={total} fmt={fmt} />}
          {!method && <HowPaid lk={lk} list={list} total={total} fmt={fmt} onPick={setMethod} />}

          <div className="card p-3">
            <div className="flex items-center gap-3">
              <Donut segments={byCat.map(([id, v]) => ({ key: id, value: v, color: lk.category(id)?.color ?? '#E3D8CC' }))} size={118}>
                {me && <Mascot avatar={me.avatar} size={40} />}
              </Donut>
              <div className="min-w-0 flex-1 text-[12px] leading-[1.9]">
                {byCat.slice(0, 6).map(([id, v]) => (
                  <div key={id} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-ink" style={{ background: lk.category(id)?.color }} />
                    <span className="flex-1 truncate">{lk.category(id)?.name ?? '未分类'}</span>
                    <span className="num !font-medium">{total ? Math.round((v / total) * 100) : 0}%</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-2 border-t border-dashed border-dash pt-1">
              {byCat.map(([id, v]) => {
                const open = openCat === id
                const items = catLists.get(id) ?? []
                return (
                  <div key={id}>
                    <button type="button" onClick={() => setOpenCat(open ? null : id)} className="flex w-full items-center gap-2.5 py-2 text-left">
                      <CategoryBadge category={lk.category(id)} size={28} />
                      <span className="flex-1 text-[14px]">
                        {lk.category(id)?.name ?? '未分类'}
                        <span className="ml-1 text-[12px] text-mute">{items.length} 笔</span>
                      </span>
                      <span className="num text-[14px]">{fmt(v)}</span>
                      <IconChevronRight size={16} className={cx('text-mute transition-transform', open && 'rotate-90')} />
                    </button>
                    {open && (
                      <div className="card mb-2 overflow-hidden">
                        {[...items].sort(byNewest).map((e) => (
                          <ExpenseRow key={e.id} e={e} lk={lk} currency={currency} showDate />
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <div className="card px-3 pt-3 pb-2">
            <div className="mb-1 text-[13px] text-mute">{kind === 'year' ? '每月' : '每天'}花了多少</div>
            <StackedBars columns={columns} height={kind === 'month' ? 130 : 120} maxLabel={(max) => fmt(max, { trimZeros: true })} />
            <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-mute">
              {lk.members
                .filter((mb) => !spender || mb.id === spender)
                .map((mb) => (
                  <span key={mb.id} className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 border border-ink" style={{ background: memberColors(mb).color }} />
                    {mb.name}
                  </span>
                ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/** 柱状图：每一根按「谁花的」叠起来 */
function buildColumns(kind: PeriodKind, range: DateRange, list: DisplayExpense[], lk: Lookup, today: string): BarColumn[] {
  const toSegments = (items: DisplayExpense[]) => {
    const sums = groupSum(items, (e) => e.spenderId)
    return lk.members.map((mb) => ({ key: mb.id, value: sums.get(mb.id) ?? 0, color: memberColors(mb).color }))
  }
  if (kind === 'year') {
    const byMonth = groupList(list, (e) => e.date.slice(5, 7))
    const year = range.start.slice(0, 4)
    return Array.from({ length: 12 }, (_, i) => {
      const mm = String(i + 1).padStart(2, '0')
      return { key: mm, label: String(i + 1), segments: toSegments(byMonth.get(mm) ?? []), highlight: today.slice(0, 7) === `${year}-${mm}` }
    })
  }
  const byDay = groupList(list, (e) => e.date)
  const days = eachDay(range)
  const last = days.length
  return days.map((d) => {
    const day = dayjs(d)
    let label = ''
    if (kind === 'week') label = WEEKDAY_SHORT[day.day()]
    else if ([1, 5, 10, 15, 20, 25].includes(day.date()) || day.date() === last) label = String(day.date())
    return { key: d, label, segments: toSegments(byDay.get(d) ?? []), highlight: d === today }
  })
}

/** 两个人各花了多少；刷别人卡的部分单独标出来 */
function WhoSpent({ lk, list, total, fmt }: { lk: Lookup; list: DisplayExpense[]; total: number; fmt: MoneyFormatter }) {
  const bySpender = groupSum(list, (e) => e.spenderId)
  return (
    <div className="card p-3">
      <div className="mb-2 text-[13px] text-mute">谁花的</div>
      <SplitBar segments={lk.members.map((mb) => ({ key: mb.id, value: bySpender.get(mb.id) ?? 0, color: memberColors(mb).color }))} />
      <div className="mt-2">
        {lk.members.map((mb) => {
          const v = bySpender.get(mb.id) ?? 0
          const others = sumExpenses(list.filter((e) => e.spenderId === mb.id && cardFor(mb.id, lk.method(e.methodId))))
          return (
            <div key={mb.id} className="flex items-center gap-2 py-1">
              <Mascot avatar={mb.avatar} size={26} />
              <span className="min-w-0 flex-1 text-[13px] leading-tight">
                {mb.name}
                {others > 0 && <span className="block text-[11px] text-mute">含刷别人的卡 {fmt(others)}</span>}
              </span>
              <span className="text-[12px] text-mute">{total ? Math.round((v / total) * 100) : 0}%</span>
              <span className="num w-24 text-right text-[14px]">{fmt(v)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** 按支付方式分：点一行就只看这种支付方式 */
function HowPaid({ lk, list, total, fmt, onPick }: { lk: Lookup; list: DisplayExpense[]; total: number; fmt: MoneyFormatter; onPick: (id: string) => void }) {
  const byMethod = [...groupSum(list, (e) => e.methodId ?? NO_METHOD).entries()].sort((a, b) => b[1] - a[1])
  return (
    <div className="card p-3">
      <div className="mb-2 text-[13px] text-mute">怎么付的</div>
      <SplitBar segments={byMethod.map(([id, v]) => ({ key: id, value: v, color: lk.method(id)?.color ?? '#F3EDE6' }))} />
      <div className="mt-2">
        {byMethod.map(([id, v]) => {
          const pm = lk.method(id)
          return (
            <button type="button" key={id} onClick={() => onPick(id)} className="flex w-full items-center gap-2 py-1 text-left">
              <MethodBadge method={pm} size={22} />
              <span className="flex-1 truncate text-[13px]">{pm?.name ?? '未选支付方式'}</span>
              <span className="text-[12px] text-mute">{total ? Math.round((v / total) * 100) : 0}%</span>
              <span className="num w-24 text-right text-[14px]">{fmt(v)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const CYCLES_SHOWN = 6

function CardStats({ lk }: { lk: Lookup }) {
  const { currency, rate, fmt } = useMoney()
  const go = useGo()
  const today = useToday()
  const cards = lk.methods.filter((pm) => isCreditCard(pm))
  const [cardId, setCardId] = useState(cards[0]?.id ?? '')
  const [offset, setOffset] = useState(0)
  const [view, setView] = useState<'cat' | 'list'>('cat')
  const card = lk.method(cardId) ?? cards[0]
  const sd = card?.statementDay ?? 1

  const current = billingCycle(sd, today)
  const oldest = shiftCycle(sd, current, -CYCLES_SHOWN)
  const yearStart = `${today.slice(0, 4)}-01-01`
  const loaded = useExpenses(oldest.start < yearStart ? oldest.start : yearStart, current.end)
  const mine = useMemo(() => displayExpenses((loaded ?? []).filter((e) => e.methodId === card?.id), currency, rate), [loaded, card?.id, currency, rate])

  if (!card) {
    return (
      <Empty avatar={lk.members[0]?.avatar ?? 'cat-orange'} title="还没有设置信用卡账单日">
        <button type="button" className="chip press mt-2" onClick={() => go('/me/methods')}>
          去「支付方式」里给信用卡设账单日
        </button>
      </Empty>
    )
  }

  const owner = lk.member(card.ownerId)
  const cycles = Array.from({ length: CYCLES_SHOWN }, (_, i) => shiftCycle(sd, current, -i))
  const inCycle = (c: DateRange) => mine.filter((e) => e.date >= c.start && e.date <= c.end)
  const selected = cycles[offset]
  const cycleLists = cycles.map(inCycle)
  const cycleTotals = cycleLists.map(sumExpenses)
  const list = cycleLists[offset]
  const total = cycleTotals[offset]
  const prevCycle = shiftCycle(sd, selected, -1)
  const prevCutEnd = addDays(prevCycle.start, diffDays(today, selected.start))
  const prevCut = offset === 0 && prevCutEnd < prevCycle.end ? { start: prevCycle.start, end: prevCutEnd } : prevCycle
  const change =
    list.length === 0
      ? { text: '这期还没有刷卡', tone: 'mute' as const }
      : changeText(changePct(total, sumExpenses(inCycle(prevCut))), offset === 0 ? '上期同期' : '上期')
  const left = diffDays(selected.end, today)
  const status = left > 1 ? `${left} 天后出账` : left === 1 ? '明天出账' : left === 0 ? '今天出账' : '已出账'
  const bySpender = groupSum(list, (e) => e.spenderId)
  const topSpender = lk.members.reduce<string | undefined>((best, mb) => ((bySpender.get(mb.id) ?? 0) > (bySpender.get(best ?? '') ?? 0) ? mb.id : best), lk.members[0]?.id)
  const headAvatar = lk.member(topSpender)
  const byCat = [...groupSum(list, (e) => e.categoryId).entries()].sort((a, b) => b[1] - a[1])
  const catLists = groupList(list, (e) => e.categoryId)
  const maxCycle = Math.max(1, ...cycleTotals)
  const ytd = sumExpenses(mine.filter((e) => e.date >= yearStart))

  return (
    <div className="space-y-3">
      {cards.length > 1 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {cards.map((pm) => (
            <button
              type="button"
              key={pm.id}
              className={cx('chip press !py-1 !pl-1.5', pm.id === card.id && 'chip-on')}
              onClick={() => {
                setCardId(pm.id)
                setOffset(0)
              }}
            >
              <MethodBadge method={pm} size={18} />
              {pm.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center justify-center gap-1.5 text-[12px] text-mute">
        <MethodBadge method={card} size={16} />
        {card.name} · 每月 {sd} 号出账
      </div>

      <div className="card px-4 pt-2 pb-3 text-center" style={{ background: `${card.color}55` }}>
        <div className="flex justify-center">
          {headAvatar && <Mascot avatar={headAvatar.avatar} size={64} card={card.color} />}
        </div>
        <div className="text-[12px] text-mute">
          {offset === 0 ? '本期' : `${offset} 期前`} {shortRange(selected)} · {list.length} 笔 · {status}
        </div>
        <div className="mt-1 text-[14px]">这期一共刷了</div>
        <div className="flex items-center justify-center gap-2">
          <span className="num text-[32px] leading-tight">{fmt(total)}</span>
          <DisplayCurrencyToggle />
        </div>
        <div className="text-[12px]">
          <ToneText tone={change.tone}>{change.text}</ToneText>
        </div>
        {total > 0 && (
          <div className="mt-2 flex justify-center gap-4 text-[13px]">
            {lk.members.map((mb) => (
              <span key={mb.id} className="flex items-center gap-1">
                <Mascot avatar={mb.avatar} size={22} />
                {mb.name}
                {mb.id === owner?.id ? '（卡主）' : ''}
                <span className="num">{fmt(bySpender.get(mb.id) ?? 0)}</span>
              </span>
            ))}
          </div>
        )}
        {byCat.length > 0 && (
          <>
            <div className="mt-3">
              <SplitBar segments={byCat.map(([id, v]) => ({ key: id, value: v, color: lk.category(id)?.color ?? '#E3D8CC' }))} />
            </div>
            <div className="mt-1.5 text-[11px] text-mute">
              {byCat
                .slice(0, 3)
                .map(([id, v]) => `${lk.category(id)?.name ?? '未分类'} ${total ? Math.round((v / total) * 100) : 0}%`)
                .join(' · ')}
            </div>
          </>
        )}
        <div className="mt-3 flex justify-center">
          <Segmented<'cat' | 'list'> value={view} onChange={setView} options={[{ value: 'cat', label: '按分类看' }, { value: 'list', label: '逐笔对账' }]} />
        </div>
      </div>

      {list.length > 0 && (
        <div className="card overflow-hidden">
          {view === 'cat'
            ? byCat.map(([id, v]) => (
                <div key={id} className="row-dash flex items-center gap-2.5 px-3 py-2.5">
                  <CategoryBadge category={lk.category(id)} size={28} />
                  <span className="flex-1 text-[14px]">
                    {lk.category(id)?.name ?? '未分类'}
                    <span className="ml-1 text-[12px] text-mute">{catLists.get(id)?.length ?? 0} 笔</span>
                  </span>
                  <span className="num text-[14px]">{fmt(v)}</span>
                </div>
              ))
            : [...list]
                .sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
                .map((e) => <ExpenseRow key={e.id} e={e} lk={lk} currency={currency} showDate />)}
        </div>
      )}

      <div>
        <div className="section-title">最近几期</div>
        <div className="card overflow-hidden">
          {cycles.map((c, i) => (
            <button
              type="button"
              key={c.start}
              onClick={() => setOffset(i)}
              className="row-dash block w-full px-3 py-2.5 text-left"
              style={i === offset ? { background: `${card.color}55` } : undefined}
            >
              <div className="flex items-center justify-between">
                <span className="text-[14px]">
                  {shortRange(c)}
                  <span className="ml-1 text-[12px] text-mute">
                    {i === 0 ? '本期 · ' : ''}
                    {cycleLists[i].length} 笔
                  </span>
                </span>
                <span className="num text-[14px]">{fmt(cycleTotals[i])}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full border border-ink/30" style={{ width: `${Math.max(2, (cycleTotals[i] / maxCycle) * 100)}%`, background: card.color }} />
            </button>
          ))}
        </div>
      </div>

      <div className="card flex items-center justify-between px-4 py-2.5 text-[13px]">
        <span className="text-mute">今年{card.name}一共刷了</span>
        <span className="num text-[15px]">{fmt(ytd)}</span>
      </div>
    </div>
  )
}
