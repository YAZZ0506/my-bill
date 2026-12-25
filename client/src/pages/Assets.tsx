import { formatMoney } from '@shared/currency'
import { dayLabel, diffDays, relativeDays } from '@shared/dates'
import { IconChevronRight, IconPlus, IconX } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { Sparkline, SplitBar, TrendChart } from '@/components/charts'
import { Mascot } from '@/components/Mascot'
import { DisplayCurrencyToggle, Empty, PairFace, SHARED_COLORS, Segmented, ToneText, cx, memberColors, signedMoney, toneOf, useGo, useMoney } from '@/components/ui'
import { type Lookup, useLookup, useToday } from '@/db/hooks'
import { type AssetData, type DayLog, type TrendInput, accountOn, archivedOn, buildTrend, dayLogs, totalOn, trendChange } from '@/lib/assetTrend'
import { ALL, SHARED, accountsOf, currentUsd, ensureAssetRates, useAssets } from '@/lib/assets'
import { useLatestRates, useRateOn } from '@/lib/fx'
import { ASSET_TYPES, ASSET_TYPE_ORDER } from '@/lib/icons'
import { usePrefs } from '@/lib/prefs'

type Range = '1m' | '3m' | '6m' | '1y' | 'all'
const RANGES: { value: Range; label: string; text: string; months: number | null }[] = [
  { value: '1m', label: '1个月', text: '近 1 个月', months: 1 },
  { value: '3m', label: '3个月', text: '近 3 个月', months: 3 },
  { value: '6m', label: '半年', text: '近半年', months: 6 },
  { value: '1y', label: '1年', text: '近 1 年', months: 12 },
  { value: 'all', label: '全部', text: '', months: null },
]
/** 这么多天没更新余额，就提醒一下 */
const STALE_DAYS = 30

export default function Assets() {
  const lk = useLookup()
  const data = useAssets()
  const go = useGo()
  const prefs = usePrefs()

  useEffect(() => {
    if (data) void ensureAssetRates(data)
  }, [data])

  if (!lk || !data) return null
  const active = data.accounts.filter((a) => !a.archived)
  const archived = data.accounts.filter((a) => a.archived)
  const me = lk.member(prefs.me)

  return (
    <div className="pb-4">
      <div className="safe-top mb-3 flex items-center justify-between">
        <h1 className="text-[17px] font-semibold">资产</h1>
        <button type="button" className="chip press" onClick={() => go('/assets/new')}>
          <IconPlus size={14} />
          添加平台
        </button>
      </div>
      {active.length === 0 ? (
        <Empty avatar={me?.avatar ?? 'dog-shiba'} title="还没有添加平台">
          银行、证券、退休账户……都可以加进来
        </Empty>
      ) : (
        <Overview lk={lk} data={data} />
      )}
      {archived.length > 0 && (
        <section className="mt-3">
          <div className="section-title">已停用</div>
          <div className="card overflow-hidden">
            {archived.map((a) => (
              <button type="button" key={a.id} onClick={() => go(`/assets/${a.id}`)} className="row-dash flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-mute">
                <span className="min-w-0 flex-1 truncate text-[14px]">{a.name}</span>
                <span className="text-[12px]">{dayLabel(archivedOn(a) ?? '')}停用</span>
                <IconChevronRight size={16} className="shrink-0 text-faint" />
              </button>
            ))}
          </div>
        </section>
      )}
      {active.length > 0 && <p className="mt-3 px-2 text-center text-[11px] text-mute">余额都是你们手动更新的；外币按当天的参考汇率折算</p>}
    </div>
  )
}

function Overview({ lk, data }: { lk: Lookup; data: AssetData }) {
  const go = useGo()
  const money = useMoney()
  const prefs = usePrefs()
  const rates = useLatestRates()
  const rateOn = useRateOn()
  const today = useToday()
  const [range, setRange] = useState<Range>('6m')
  const [whose, setWhose] = useState(ALL)
  const [picked, setPicked] = useState<string | null>(null)

  const r = RANGES.find((x) => x.value === range)!
  const from = r.months === null ? null : dayjs(today).subtract(r.months, 'month').format('YYYY-MM-DD')
  const currency = money.currency

  const people = useMemo(
    () =>
      [...lk.members.map((m) => ({ id: m.id, name: m.name, face: <Mascot avatar={m.avatar} size={22} />, ...memberColors(m) })), { id: SHARED, name: '共同', face: <PairFace members={lk.members} size={20} />, ...SHARED_COLORS }]
        .filter((p) => accountsOf(data, p.id).some((a) => !a.archived))
        .map((p) => {
          const input: TrendInput = { history: data.history, accounts: accountsOf(data, p.id), today, currency, rateOn }
          const points = buildTrend(input, from)
          return { ...p, points, change: trendChange(input, points) }
        }),
    [lk, data, today, currency, rateOn, from],
  )
  // 选中的人没有平台了（比如刚停用），就回到看全部
  const person = people.find((p) => p.id === whose)
  const scope = person ? whose : ALL

  const input = useMemo<TrendInput>(() => ({ history: data.history, accounts: accountsOf(data, scope), today, currency, rateOn }), [data, scope, today, currency, rateOn])
  const points = useMemo(() => buildTrend(input, from), [input, from])
  const logs = useMemo(() => new Map(dayLogs(input).map((l) => [l.date, l])), [input])

  const active = input.accounts.filter((a) => !a.archived)
  const latest = (id: string) => data.history.get(id)?.at(-1)
  const stale = active.filter((a) => {
    const s = latest(a.id)
    return !s || diffDays(today, s.date) > STALE_DAYS
  }).length
  const now = points.at(-1)?.date ?? today
  const byType = ASSET_TYPE_ORDER.map((type) => {
    const accounts = active.filter((a) => a.type === type)
    return { type, accounts, value: accounts.reduce((s, a) => s + accountOn(input, a, now), 0) }
  }).filter((g) => g.accounts.length)
  const me = lk.member(prefs.me)
  const faceOf = scope === ALL ? me : lk.member(scope)

  return (
    <div className="space-y-3">
      <div className="flex justify-center">
        <Segmented<Range>
          value={range}
          onChange={(v) => {
            setRange(v)
            setPicked(null)
          }}
          options={RANGES}
        />
      </div>

      <TrendCard
        title={person ? `${person.name}的资产` : '总资产'}
        color={person?.color ?? SHARED_COLORS.color}
        tint={person?.tint ?? SHARED_COLORS.tint}
        face={faceOf ? <Mascot avatar={faceOf.avatar} size={52} className="anim-bob" /> : <PairFace members={lk.members} size={40} />}
        input={input}
        points={points}
        rangeText={r.text}
        from={from}
        logs={logs}
        picked={picked}
        onPick={setPicked}
      />

      {people.length > 1 && (
        <div className={cx('grid gap-2', people.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
          {people.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => {
                setWhose(scope === p.id ? ALL : p.id)
                setPicked(null)
              }}
              className={cx('card press flex flex-col overflow-hidden text-left', scope === p.id && 'outline-2 outline-offset-2 outline-ink')}
              style={{ background: p.tint }}
              aria-pressed={scope === p.id}
            >
              <span className="block w-full px-2 pt-1.5 pb-1">
                <span className="flex h-[22px] items-center gap-1 text-[12px]">
                  {p.face}
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="num mt-0.5 block text-[15px]">{formatMoney(p.points.at(-1)?.value ?? 0, currency, { whole: true })}</span>
                <span className="block text-[11px]">
                  {p.change ? <ToneText tone={toneOf(p.change.delta)}>{p.change.delta ? signedMoney(p.change.delta, currency, { whole: true }) : '没有变化'}</ToneText> : <span className="text-mute">刚开始记</span>}
                </span>
              </span>
              <span className="mt-auto block w-full">
                <Sparkline points={p.points} color={p.color} />
              </span>
            </button>
          ))}
        </div>
      )}

      <button type="button" onClick={() => go('/assets/update')} className="press w-full rounded-2xl border-[1.5px] border-ink bg-honey py-2.5 text-[16px] font-semibold">
        更新余额
        {stale > 0 && <span className="block text-[12px] font-normal">有 {stale} 个平台一个月没更新了</span>}
      </button>

      <div className="card p-3">
        <div className="mb-2 text-[13px] text-mute">{person ? `${person.name}的钱放在哪` : '钱放在哪'}</div>
        <SplitBar segments={byType.map((g) => ({ key: g.type, value: g.value, color: ASSET_TYPES[g.type].color }))} />
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
          {byType.map((g) => (
            <div key={g.type} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-ink" style={{ background: ASSET_TYPES[g.type].color }} />
              <span className="flex-1">{ASSET_TYPES[g.type].name}</span>
              <span className="num !font-medium">{formatMoney(g.value, currency, { whole: true })}</span>
            </div>
          ))}
        </div>
      </div>

      {byType.map((g) => {
        const T = ASSET_TYPES[g.type]
        return (
          <section key={g.type}>
            <div className="section-title">{T.name}</div>
            <div className="card overflow-hidden">
              {g.accounts.map((a) => {
                const s = latest(a.id)
                const before = data.history.get(a.id)?.findLast((x) => x.date < (s?.date ?? ''))
                const delta = s && before ? s.balance - before.balance : 0
                const owner = lk.member(a.ownerId)
                return (
                  <button type="button" key={a.id} onClick={() => go(`/assets/${a.id}`)} className="row-dash flex w-full items-center gap-2.5 px-3 py-2.5 text-left">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink" style={{ background: T.color }}>
                      <T.icon size={17} stroke={1.8} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px]">{a.name}</div>
                      <div className="truncate text-[12px] text-mute">
                        {s ? `${relativeDays(s.date, today)}更新` : '还没记余额'}
                        {delta !== 0 && (
                          <>
                            {' · '}
                            <ToneText tone={toneOf(delta)}>{signedMoney(delta, a.currency, { whole: true })}</ToneText>
                          </>
                        )}
                      </div>
                    </div>
                    {scope === ALL && (owner ? <Mascot avatar={owner.avatar} size={22} title={`${owner.name}的`} className="shrink-0" /> : <PairFace members={lk.members} size={18} />)}
                    <div className="min-w-[78px] text-right">
                      <div className="num text-[15px]">{s ? formatMoney(s.balance, a.currency) : '—'}</div>
                      {s && a.currency !== currency && <div className="num text-[11px] !font-normal text-mute">≈ {money.fmt(currentUsd(s.balance, a.currency, rates))}</div>}
                    </div>
                    <IconChevronRight size={16} className="shrink-0 text-faint" />
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** 顶部的大卡片：总额、变了多少、走势图。在图上选中一天时，换成那天的数字和更新了什么 */
function TrendCard({
  title,
  color,
  tint,
  face,
  input,
  points,
  rangeText,
  from,
  logs,
  picked,
  onPick,
}: {
  title: string
  color: string
  tint: string
  face: ReactNode
  input: TrendInput
  points: { date: string; value: number }[]
  rangeText: string
  from: string | null
  logs: Map<string, DayLog>
  picked: string | null
  onPick: (date: string | null) => void
}) {
  const go = useGo()
  const { currency, today } = input
  const point = points.find((p) => p.date === picked)
  const change = trendChange(input, points)
  const first = points[0]
  const lastUpdate = logs.keys().next().value
  // 选的时间段比记录还长时，说清楚是从哪天开始比的
  const since = !first ? '' : from && first.date === from ? rangeText : `从 ${dayLabel(first.date, today)} 到现在`

  return (
    <div className="card overflow-hidden px-4 pt-3 pb-2" style={{ background: tint }}>
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[12px] text-mute">
            {point ? `${title} · ${dayLabel(point.date, today)}` : title}
            <DisplayCurrencyToggle />
          </div>
          <div className="num mt-0.5 text-[30px] leading-tight">{formatMoney(point?.value ?? points.at(-1)?.value ?? totalOn(input, today), currency)}</div>
        </div>
        {point ? (
          <button type="button" className="chip press shrink-0 !px-2.5 !text-[12px]" onClick={() => onPick(null)}>
            看现在
            <IconX size={12} />
          </button>
        ) : (
          face
        )}
      </div>

      <div className="min-h-[36px] text-[12px] leading-[18px] text-mute">
        {point ? (
          <PickedDay log={logs.get(point.date)} currency={currency} />
        ) : change ? (
          <>
            <ToneText tone={toneOf(change.delta)}>
              {since}
              {change.delta === 0 ? '没有变化' : `${change.delta > 0 ? '多了' : '少了'} ${formatMoney(Math.abs(change.delta), currency)}`}
              {!!change.pct && `（${Math.abs(change.pct)}%）`}
            </ToneText>
            <div>
              {change.added.count > 0
                ? `其中 ${formatMoney(change.added.value, currency, { whole: true })} 是新加的 ${change.added.count} 个平台`
                : lastUpdate && `最近一次更新：${relativeDays(lastUpdate, today)}`}
            </div>
          </>
        ) : points.length ? (
          '从今天开始记录，以后每次更新余额，图上就多一个点'
        ) : (
          '还没记过余额，点下面的「更新余额」记第一次'
        )}
      </div>

      {points.length > 1 && (
        <>
          <div className="mt-1">
            <TrendChart points={points} color={color} format={(v) => formatMoney(v, currency, { compact: true })} selected={picked} onSelect={onPick} />
          </div>
          <div className="mt-0.5 flex items-center justify-between text-[12px] text-mute">
            <span>点图上的一天，看那时候的资产</span>
            <button type="button" className="press -mr-1 flex items-center py-1 text-text" onClick={() => go('/assets/history')}>
              每月变化和记录
              <IconChevronRight size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** 选中的那天更新了哪些平台：变化大的在前，最多写三个 */
function PickedDay({ log, currency }: { log: DayLog | undefined; currency: TrendInput['currency'] }) {
  if (!log) return <>这天没有更新余额，沿用之前的数字</>
  const top = [...log.updates].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
  const names = top.slice(0, 3).map((u) => `${u.account.name} ${u.delta === null ? `新加 ${formatMoney(u.balance, u.account.currency, { whole: true })}` : signedMoney(u.delta, u.account.currency, { whole: true })}`)
  const parts = [
    names.length ? `更新了 ${names.join('、')}${top.length > 3 ? ` 等 ${top.length} 个平台` : ''}` : '',
    log.archived.length ? `停用了 ${log.archived.map((a) => a.name).join('、')}` : '',
  ].filter(Boolean)
  return (
    <div className="line-clamp-2">
      {log.change !== null && log.change !== 0 && (
        <>
          <ToneText tone={toneOf(log.change)}>比上次更新 {signedMoney(log.change, currency)}</ToneText>
          {' · '}
        </>
      )}
      {parts.join('；')}
    </div>
  )
}
