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
  todayStr,
} from '@shared/dates'
import type { Bucket, Expense } from '@shared/types'
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { type BarColumn, Donut, SplitBar, StackedBars } from '@/components/charts'
import { ExpenseRow } from '@/components/ExpenseRow'
import { Mascot } from '@/components/Mascot'
import {
  BucketAvatar,
  CategoryBadge,
  DisplayCurrencyToggle,
  Empty,
  Segmented,
  ToneText,
  bucketColors,
  cx,
  useGo,
  useMoney,
} from '@/components/ui'
import { type Lookup, bucketName, bucketShort, isCardBucket, useExpenses, useLookup } from '@/db/hooks'
import { usePrefs } from '@/lib/prefs'
import { byNewest, changePct, changeText, groupList, groupSum, sumUsd } from '@/lib/stats'

type Tab = PeriodKind | 'card'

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
            { value: 'card', label: '刷卡' },
          ]}
        />
      </div>
      {tab === 'card' ? <CardStats lk={lk} /> : <PeriodStats key={tab} kind={tab} lk={lk} />}
    </div>
  )
}

const UNIT: Record<PeriodKind, string> = { week: '上周', month: '上月', year: '去年' }

function PeriodStats({ kind, lk }: { kind: PeriodKind; lk: Lookup }) {
  const prefs = usePrefs()
  const money = useMoney()
  const today = todayStr()
  const [anchor, setAnchor] = useState(today)
  const [filter, setFilter] = useState<string | null>(null)
  const [openCat, setOpenCat] = useState<string | null>(null)

  const range = periodRange(kind, anchor, prefs.weekStart)
  const isCurrent = range.end >= today
  // 本期还没过完时，和上一期的同一段时间比
  const prevFull = periodRange(kind, shiftAnchor(kind, anchor, -1), prefs.weekStart)
  const prevEnd = isCurrent ? addDays(prevFull.start, diffDays(today, range.start)) : prevFull.end
  const prevRange = { start: prevFull.start, end: prevEnd < prevFull.end ? prevEnd : prevFull.end }
  const all = useExpenses(range.start, range.end)
  const prevAll = useExpenses(prevRange.start, prevRange.end)
  const list = useMemo(() => (all ?? []).filter((e) => !filter || e.bucketId === filter), [all, filter])
  const prevList = useMemo(() => (prevAll ?? []).filter((e) => !filter || e.bucketId === filter), [prevAll, filter])

  const total = sumUsd(list)
  const change = changeText(changePct(total, sumUsd(prevList)), isCurrent ? `${UNIT[kind]}同期` : UNIT[kind])
  const me = lk.member(prefs.me)

  const byCat = [...groupSum(list, (e) => e.categoryId).entries()].sort((a, b) => b[1] - a[1])
  const catLists = groupList(list, (e) => e.categoryId)
  const byBucket = groupSum(list, (e) => e.bucketId)

  const columns = buildColumns(kind, range, list, lk, today)

  return (
    <>
      <div className="mb-1 flex items-center justify-between px-1 text-[14px]">
        <button type="button" className="press p-1" aria-label="上一期" onClick={() => setAnchor(shiftAnchor(kind, anchor, -1))}>
          <IconChevronLeft size={20} />
        </button>
        <span>{periodLabel(kind, range, today, prefs.weekStart)}</span>
        <button
          type="button"
          className="press p-1 disabled:opacity-30"
          aria-label="下一期"
          disabled={isCurrent}
          onClick={() => setAnchor(shiftAnchor(kind, anchor, 1))}
        >
          <IconChevronRight size={20} />
        </button>
      </div>

      <div className="mb-3 text-center">
        <div className="flex items-center justify-center gap-2">
          <span className="num text-[30px] leading-tight">{money.fmt(total)}</span>
          <DisplayCurrencyToggle />
        </div>
        <div className="text-[12px]">
          <ToneText tone={change.tone}>{change.text}</ToneText>
          <span className="text-mute"> · {list.length} 笔</span>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap justify-center gap-1.5">
        <button type="button" className={cx('chip press', !filter && 'chip-on')} onClick={() => setFilter(null)}>
          全部
        </button>
        {lk.buckets.map((b) => (
          <button type="button" key={b.id} className={cx('chip press', filter === b.id && 'chip-on')} onClick={() => setFilter(filter === b.id ? null : b.id)}>
            {bucketShort(b, lk)}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <Empty avatar={me?.avatar ?? 'cat-orange'} title="这段时间没有账">换个时间看看</Empty>
      ) : (
        <div className="space-y-3">
          {!filter && <WhoSpent lk={lk} byBucket={byBucket} total={total} />}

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
                    <span className="num !font-medium">{Math.round((v / total) * 100)}%</span>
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
                      <span className="num text-[14px]">{money.fmt(v)}</span>
                      <IconChevronRight size={16} className={cx('text-mute transition-transform', open && 'rotate-90')} />
                    </button>
                    {open && (
                      <div className="card mb-2 overflow-hidden">
                        {[...items].sort(byNewest).map((e) => (
                          <ExpenseRow key={e.id} e={e} lk={lk} showDate />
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
            <StackedBars columns={columns} height={kind === 'month' ? 130 : 120} maxLabel={(max) => money.fmt(max, { trimZeros: true })} />
            <BucketLegend lk={lk} buckets={filter ? lk.buckets.filter((b) => b.id === filter) : lk.buckets} />
          </div>
        </div>
      )}
    </>
  )
}

function buildColumns(kind: PeriodKind, range: DateRange, list: Expense[], lk: Lookup, today: string): BarColumn[] {
  const color = (bucketId: string) => bucketColors(lk.bucket(bucketId), lk).color
  const toSegments = (items: Expense[]) =>
    [...groupSum(items, (e) => e.bucketId).entries()]
      .sort((a, b) => (lk.bucket(a[0])?.sort ?? 0) - (lk.bucket(b[0])?.sort ?? 0))
      .map(([id, v]) => ({ key: id, value: v, color: color(id) }))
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

function BucketLegend({ lk, buckets }: { lk: Lookup; buckets: Bucket[] }) {
  return (
    <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-mute">
      {buckets.map((b) => (
        <span key={b.id} className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 border border-ink" style={{ background: bucketColors(b, lk).color }} />
          {bucketShort(b, lk)}
        </span>
      ))}
    </div>
  )
}

/** 三个大类各花了多少，以及按人合计（含刷对方卡的部分） */
function WhoSpent({ lk, byBucket, total }: { lk: Lookup; byBucket: Map<string, number>; total: number }) {
  const money = useMoney()
  return (
    <div className="card p-3">
      <div className="mb-2 text-[13px] text-mute">谁花的</div>
      <SplitBar segments={lk.buckets.map((b) => ({ key: b.id, value: byBucket.get(b.id) ?? 0, color: bucketColors(b, lk).color }))} />
      <div className="mt-2">
        {lk.buckets.map((b) => {
          const v = byBucket.get(b.id) ?? 0
          return (
            <div key={b.id} className="flex items-center gap-2 py-1">
              <BucketAvatar bucket={b} lk={lk} size={24} />
              <span className="flex-1 text-[13px]">{bucketName(b, lk)}</span>
              <span className="text-[12px] text-mute">{total ? Math.round((v / total) * 100) : 0}%</span>
              <span className="num w-24 text-right text-[14px]">{money.fmt(v)}</span>
            </div>
          )
        })}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 border-t border-dashed border-dash pt-2 text-[12px] text-mute">
        {lk.members.map((m) => {
          const own = lk.buckets.filter((b) => b.spenderId === m.id)
          const sum = own.reduce((s, b) => s + (byBucket.get(b.id) ?? 0), 0)
          const viaCard = own.filter(isCardBucket).reduce((s, b) => s + (byBucket.get(b.id) ?? 0), 0)
          return (
            <span key={m.id}>
              {m.name}一共 <span className="num !font-medium text-text">{money.fmt(sum)}</span>
              {viaCard > 0 && `（含刷卡 ${money.fmt(viaCard)}）`}
            </span>
          )
        })}
      </div>
    </div>
  )
}

const CYCLES_SHOWN = 6

function CardStats({ lk }: { lk: Lookup }) {
  const money = useMoney()
  const go = useGo()
  const today = todayStr()
  const cards = lk.buckets.filter((b) => isCardBucket(b) && b.statementDay)
  const [bucketId, setBucketId] = useState(cards[0]?.id ?? '')
  const [offset, setOffset] = useState(0)
  const [view, setView] = useState<'cat' | 'list'>('cat')
  const bucket = lk.bucket(bucketId) ?? cards[0]
  const sd = bucket?.statementDay ?? 1

  const current = billingCycle(sd, today)
  const oldest = shiftCycle(sd, current, -CYCLES_SHOWN)
  const yearStart = `${today.slice(0, 4)}-01-01`
  const loaded = useExpenses(oldest.start < yearStart ? oldest.start : yearStart, current.end)
  const mine = useMemo(() => (loaded ?? []).filter((e) => e.bucketId === bucket?.id), [loaded, bucket?.id])

  if (!bucket) {
    const anyCard = lk.buckets.find(isCardBucket)
    return (
      <Empty avatar={lk.members[0]?.avatar ?? 'cat-orange'} title="还没有设置信用卡账单日">
        <button type="button" className="chip press mt-2" onClick={() => go('/me/buckets')}>
          去设置{anyCard ? `「${bucketName(anyCard, lk)}」` : ''}的账单日
        </button>
      </Empty>
    )
  }

  const spender = lk.member(bucket.spenderId)
  const payer = lk.member(bucket.payerId)
  const cycles = Array.from({ length: CYCLES_SHOWN }, (_, i) => shiftCycle(sd, current, -i))
  const inCycle = (c: DateRange) => mine.filter((e) => e.date >= c.start && e.date <= c.end)
  const selected = cycles[offset]
  const list = inCycle(selected)
  const total = sumUsd(list)
  const prevCycle = shiftCycle(sd, selected, -1)
  const prevCutEnd = addDays(prevCycle.start, diffDays(today, selected.start))
  const prevCut = offset === 0 && prevCutEnd < prevCycle.end ? { start: prevCycle.start, end: prevCutEnd } : prevCycle
  const change =
    list.length === 0
      ? { text: '这期还没有刷卡', tone: 'mute' as const }
      : changeText(changePct(total, sumUsd(inCycle(prevCut))), offset === 0 ? '上期同期' : '上期')
  const left = diffDays(selected.end, today)
  const status = left > 1 ? `${left} 天后出账` : left === 1 ? '明天出账' : left === 0 ? '今天出账' : '已出账'
  const byCat = [...groupSum(list, (e) => e.categoryId).entries()].sort((a, b) => b[1] - a[1])
  const catLists = groupList(list, (e) => e.categoryId)
  const cycleTotals = cycles.map((c) => sumUsd(inCycle(c)))
  const maxCycle = Math.max(1, ...cycleTotals)
  const ytd = sumUsd(mine.filter((e) => e.date >= yearStart))

  return (
    <div className="space-y-3">
      {cards.length > 1 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {cards.map((b) => (
            <button type="button" key={b.id} className={cx('chip press', b.id === bucket.id && 'chip-on')} onClick={() => { setBucketId(b.id); setOffset(0) }}>
              {bucketShort(b, lk)}
            </button>
          ))}
        </div>
      )}
      <div className="text-center text-[12px] text-mute">
        {payer?.name}的信用卡 · 每月 {sd} 号出账
      </div>

      <div className="card bg-mint-soft! px-4 pt-2 pb-3 text-center">
        <div className="flex justify-center">
          <BucketAvatar bucket={bucket} lk={lk} size={64} />
        </div>
        <div className="text-[12px] text-[#2F5D3A]">
          {offset === 0 ? '本期' : `${offset} 期前`} {shortRange(selected)} · {list.length} 笔 · {status}
        </div>
        <div className="mt-1 text-[14px]">{spender?.name}刷了</div>
        <div className="flex items-center justify-center gap-2">
          <span className="num text-[32px] leading-tight">{money.fmt(total)}</span>
          <DisplayCurrencyToggle />
        </div>
        <div className="text-[12px]">
          <ToneText tone={change.tone}>{change.text}</ToneText>
        </div>
        {byCat.length > 0 && (
          <>
            <div className="mt-3">
              <SplitBar segments={byCat.map(([id, v]) => ({ key: id, value: v, color: lk.category(id)?.color ?? '#E3D8CC' }))} />
            </div>
            <div className="mt-1.5 text-[11px] text-[#2F5D3A]">
              {byCat
                .slice(0, 3)
                .map(([id, v]) => `${lk.category(id)?.name ?? '未分类'} ${Math.round((v / total) * 100)}%`)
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
                  <span className="num text-[14px]">{money.fmt(v)}</span>
                </div>
              ))
            : [...list]
                .sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
                .map((e) => <ExpenseRow key={e.id} e={e} lk={lk} showDate />)}
        </div>
      )}

      <div>
        <div className="section-title">最近几期</div>
        <div className="card overflow-hidden">
          {cycles.map((c, i) => (
            <button type="button" key={c.start} onClick={() => setOffset(i)} className={cx('row-dash block w-full px-3 py-2.5 text-left', i === offset && 'bg-mint-soft')}>
              <div className="flex items-center justify-between">
                <span className="text-[14px]">
                  {shortRange(c)}
                  <span className="ml-1 text-[12px] text-mute">
                    {i === 0 ? '本期 · ' : ''}
                    {inCycle(c).length} 笔
                  </span>
                </span>
                <span className="num text-[14px]">{money.fmt(cycleTotals[i])}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-mint" style={{ width: `${Math.max(2, (cycleTotals[i] / maxCycle) * 100)}%` }} />
            </button>
          ))}
        </div>
      </div>

      <div className="card flex items-center justify-between px-4 py-2.5 text-[13px]">
        <span className="text-mute">
          今年{spender?.name}刷{payer?.name}的卡共计
        </span>
        <span className="num text-[15px]">{money.fmt(ytd)}</span>
      </div>
    </div>
  )
}
