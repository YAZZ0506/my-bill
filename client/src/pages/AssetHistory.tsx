import { formatMoney } from '@shared/currency'
import { dayHeader } from '@shared/dates'
import { useMemo, useState } from 'react'
import { DeltaBars } from '@/components/charts'
import { Mascot } from '@/components/Mascot'
import { Empty, PageHeader, PairFace, ToneText, cx, signedMoney, toneOf, useGo } from '@/components/ui'
import { useLookup, useToday } from '@/db/hooks'
import { type TrendInput, dayLogs, monthlyChanges } from '@/lib/assetTrend'
import { ALL, SHARED, accountsOf, useAssets } from '@/lib/assets'
import { useRateOn } from '@/lib/fx'
import { ASSET_TYPES } from '@/lib/icons'
import { usePrefs } from '@/lib/prefs'

const PAGE = 20
/** 汇率带来的变化小于这么多（最小单位）就不提了，多半只是四舍五入 */
const FX_NOISE = 100

/** 资产的变化：每个月多了多少，以及每次更新了什么 */
export default function AssetHistory() {
  const lk = useLookup()
  const data = useAssets()
  const rateOn = useRateOn()
  const { displayCurrency: currency } = usePrefs()
  const today = useToday()
  const go = useGo()
  const [whose, setWhose] = useState(ALL)
  const [month, setMonth] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)

  const input = useMemo<TrendInput | null>(
    () => (data ? { history: data.history, accounts: accountsOf(data, whose), today, currency, rateOn } : null),
    [data, whose, today, currency, rateOn],
  )
  const months = useMemo(() => (input ? monthlyChanges(input) : []), [input])
  const logs = useMemo(() => (input ? dayLogs(input) : []), [input])
  if (!lk || !data) return null

  const picked = months.find((m) => m.month === month) ?? months.at(-1)
  const monthName = (m: string) => `${m.slice(0, 4) === today.slice(0, 4) ? '' : `${m.slice(0, 4)}年`}${Number(m.slice(5))}月`
  const chips = [{ id: ALL, name: '全部' }, ...lk.members.map((m) => ({ id: m.id, name: m.name })), { id: SHARED, name: '共同' }].filter((c) => c.id === ALL || accountsOf(data, c.id).length > 0)

  return (
    <div className="pb-8">
      <PageHeader title="资产变化" back="/assets" />
      {chips.length > 2 && (
        <div className="mb-3 flex flex-wrap justify-center gap-1.5">
          {chips.map((c) => {
            const m = lk.member(c.id)
            return (
              <button
                type="button"
                key={c.id}
                className={cx('chip press', m && '!py-0.5', whose === c.id && 'chip-on')}
                onClick={() => {
                  setWhose(c.id)
                  setShown(PAGE)
                }}
              >
                {m && <Mascot avatar={m.avatar} size={20} />}
                {c.name}
              </button>
            )
          })}
        </div>
      )}

      {logs.length === 0 ? (
        <Empty avatar={lk.members[0]?.avatar ?? 'dog-shiba'} title="还没有余额记录">
          更新过余额之后，这里会按日期列出来
        </Empty>
      ) : (
        <>
          <div className="card mb-4 px-3 pt-3 pb-1.5">
            {picked ? (
              <>
                <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                  <span className="text-mute">
                    {monthName(picked.month)}
                    {picked.month === today.slice(0, 7) ? '到今天' : ''}
                    {picked.value < 0 ? '少了' : '多了'}
                  </span>
                  <ToneText tone={toneOf(picked.value)}>
                    <span className="num text-[17px]">{formatMoney(Math.abs(picked.value), currency)}</span>
                  </ToneText>
                </div>
                <DeltaBars
                  items={months.map((m) => ({ key: m.month, label: `${Number(m.month.slice(5))}月`, value: m.value, name: `${monthName(m.month)} ${signedMoney(m.value, currency)}` }))}
                  selected={picked.month}
                  onSelect={setMonth}
                />
              </>
            ) : (
              <p className="pb-1.5 text-[13px] leading-relaxed text-mute">每个月多了多少，会从下个月开始统计：用月底的资产减去上个月底的。</p>
            )}
          </div>

          {logs.slice(0, shown).map((log) => (
            <section key={log.date} className="mb-3">
              <div className="mx-1 mb-1.5 flex items-baseline justify-between text-[12px] text-mute">
                <span>{dayHeader(log.date, today)}</span>
                <span className="flex items-baseline gap-1.5">
                  {!!log.change && <ToneText tone={toneOf(log.change)}>{signedMoney(log.change, currency)}</ToneText>}
                  <span className="num !font-medium">{formatMoney(log.total, currency)}</span>
                </span>
              </div>
              <div className="card overflow-hidden">
                {log.updates.map((u) => {
                  const T = ASSET_TYPES[u.account.type]
                  const owner = lk.member(u.account.ownerId)
                  return (
                    <button type="button" key={u.account.id} onClick={() => go(`/assets/${u.account.id}`)} className="row-dash flex w-full items-center gap-2.5 px-3 py-2 text-left">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink" style={{ background: T.color }}>
                        <T.icon size={15} stroke={1.8} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14px]">{u.account.name}</span>
                      {whose === ALL && (owner ? <Mascot avatar={owner.avatar} size={20} title={`${owner.name}的`} className="shrink-0" /> : <PairFace members={lk.members} size={16} />)}
                      <span className="min-w-[84px] text-right">
                        <span className="num block text-[14px]">{formatMoney(u.balance, u.account.currency)}</span>
                        <span className="block text-[11px]">
                          {u.delta === null ? (
                            <span className="text-mute">第一次记</span>
                          ) : (
                            <ToneText tone={toneOf(u.delta)}>{u.delta ? signedMoney(u.delta, u.account.currency) : '没有变化'}</ToneText>
                          )}
                        </span>
                      </span>
                    </button>
                  )
                })}
                {log.archived.map((a) => (
                  <div key={a.id} className="row-dash px-3 py-2 text-[13px] text-mute">
                    停用了 {a.name}，从这天起不计入总资产
                  </div>
                ))}
                {Math.abs(log.fx) >= FX_NOISE && (
                  <div className="row-dash px-3 py-1.5 text-[12px] text-mute">另外，汇率变动让外币资产折算{log.fx > 0 ? '多了' : '少了'} {formatMoney(Math.abs(log.fx), currency)}</div>
                )}
              </div>
            </section>
          ))}
          {logs.length > shown && (
            <button type="button" className="press mx-auto block px-4 py-2 text-[13px] text-mute" onClick={() => setShown((n) => n + PAGE)}>
              再看更早的（还有 {logs.length - shown} 天）
            </button>
          )}
        </>
      )}
    </div>
  )
}
