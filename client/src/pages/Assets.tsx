import { formatMoney } from '@shared/currency'
import { relativeDays, todayStr } from '@shared/dates'
import { IconChevronRight, IconPlus } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { LineChart, SplitBar } from '@/components/charts'
import { AVATARS, Mascot } from '@/components/Mascot'
import { DisplayCurrencyToggle, Empty, ToneText, useGo, useMoney } from '@/components/ui'
import { useLookup } from '@/db/hooks'
import { currentUsd, latestSnap, monthlyTotals, totalAt, totalNow, useAssets } from '@/lib/assets'
import { useLatestRates } from '@/lib/fx'
import { ASSET_TYPES, ASSET_TYPE_ORDER } from '@/lib/icons'
import { usePrefs } from '@/lib/prefs'
import { changePct } from '@/lib/stats'

export default function Assets() {
  const lk = useLookup()
  const data = useAssets()
  const rates = useLatestRates()
  const money = useMoney()
  const prefs = usePrefs()
  const go = useGo()
  const today = todayStr()
  if (!lk || !data) return null

  const active = data.accounts.filter((a) => !a.archived)
  const total = totalNow(data, rates)
  const lastMonthEnd = dayjs(today).subtract(1, 'month').endOf('month').format('YYYY-MM-DD')
  const pct = changePct(total, totalAt(data, lastMonthEnd))
  const trend = monthlyTotals(data, today)
  const usdOf = (id: string) => {
    const a = data.accounts.find((x) => x.id === id)
    const s = latestSnap(data, id)
    return a && s ? currentUsd(s.balance, a.currency, rates) : 0
  }
  const byType = ASSET_TYPE_ORDER.map((t) => ({ type: t, accounts: active.filter((a) => a.type === t) })).filter((g) => g.accounts.length)
  const owners = [...lk.members.map((m) => ({ id: m.id as string | null, name: m.name, color: AVATARS[m.avatar].color })), { id: null, name: '共同', color: '#A9D4B2' }]
  const byOwner = owners.map((o) => ({ ...o, value: active.filter((a) => a.ownerId === o.id).reduce((s, a) => s + usdOf(a.id), 0) }))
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
        <Empty avatar={me?.avatar ?? 'dog-shiba'} title="还没有添加平台">银行、证券、退休账户……都可以加进来</Empty>
      ) : (
        <div className="space-y-3">
          <div className="card relative overflow-hidden bg-mint-soft! px-4 py-3">
            <div className="flex items-center gap-2 text-[12px] text-mute">
              总资产
              <DisplayCurrencyToggle />
            </div>
            <div className="num mt-0.5 text-[30px] leading-tight">{money.fmt(total)}</div>
            <div className="text-[12px]">
              {pct === null ? (
                <span className="text-mute">上个月还没有记录</span>
              ) : (
                <ToneText tone={pct > 0 ? 'good' : pct < 0 ? 'bad' : 'mute'}>
                  {pct === 0 ? '和上月底持平' : `比上月底${pct > 0 ? '多' : '少'} ${Math.abs(pct)}%`}
                </ToneText>
              )}
            </div>
            {me && <Mascot avatar={me.avatar} size={52} className="anim-bob absolute top-2 right-3" />}
            {trend.length > 1 && (
              <div className="mt-2 -mb-1">
                <LineChart points={trend} format={(v) => money.fmt(v, { compact: true })} />
              </div>
            )}
          </div>

          <div className="card p-3">
            <div className="mb-2 text-[13px] text-mute">按类型</div>
            <SplitBar segments={byType.map((g) => ({ key: g.type, value: g.accounts.reduce((s, a) => s + usdOf(a.id), 0), color: ASSET_TYPES[g.type].color }))} />
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
              {byType.map((g) => {
                const v = g.accounts.reduce((s, a) => s + usdOf(a.id), 0)
                return (
                  <div key={g.type} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full border border-ink" style={{ background: ASSET_TYPES[g.type].color }} />
                    <span className="flex-1">{ASSET_TYPES[g.type].name}</span>
                    <span className="num !font-medium">{money.fmt(v, { whole: true })}</span>
                  </div>
                )
              })}
            </div>
            <div className="mt-3 mb-2 text-[13px] text-mute">按人</div>
            <SplitBar segments={byOwner.map((o) => ({ key: o.name, value: o.value, color: o.color }))} />
            <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
              {byOwner.map((o) => (
                <div key={o.name}>
                  <div className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full border border-ink" style={{ background: o.color }} />
                    {o.name}
                  </div>
                  <div className="num text-[13px]">{money.fmt(o.value, { whole: true })}</div>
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
                    const s = latestSnap(data, a.id)
                    const owner = lk.member(a.ownerId)
                    return (
                      <button type="button" key={a.id} onClick={() => go(`/assets/${a.id}`)} className="row-dash flex w-full items-center gap-2.5 px-3 py-2.5 text-left">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink" style={{ background: T.color }}>
                          <T.icon size={17} stroke={1.8} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px]">{a.name}</div>
                          <div className="text-[12px] text-mute">{s ? `${relativeDays(s.date, today)}更新` : '还没记余额'}</div>
                        </div>
                        {owner ? <Mascot avatar={owner.avatar} size={22} /> : <span className="rounded-full border border-ink px-1.5 text-[10px]">共同</span>}
                        <div className="min-w-[78px] text-right">
                          <div className="num text-[15px]">{s ? formatMoney(s.balance, a.currency) : '—'}</div>
                          {s && a.currency !== 'USD' && <div className="num text-[11px] !font-normal text-mute">≈ {money.fmt(currentUsd(s.balance, a.currency, rates))}</div>}
                        </div>
                        <IconChevronRight size={16} className="text-faint" />
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })}
          <p className="px-2 text-center text-[11px] text-faint">余额都是你们手动更新的；外币按最新汇率折算</p>
        </div>
      )}
    </div>
  )
}
