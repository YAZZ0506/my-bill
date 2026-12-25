import { CURRENCIES, CURRENCY_LIST, toMinor } from '@shared/currency'
import { todayStr } from '@shared/dates'
import type { AssetType, CurrencyCode } from '@shared/types'
import { useEffect, useState } from 'react'
import { Mascot } from '@/components/Mascot'
import { showToast } from '@/components/Toast'
import { PageHeader, cx, useBack, useGo } from '@/components/ui'
import { alive, db, newId, syncFields, touched } from '@/db/db'
import { useLookup } from '@/db/hooks'
import { archivedOn } from '@/lib/assetTrend'
import { saveBalances } from '@/lib/assets'
import { ASSET_TYPES, ASSET_TYPE_ORDER } from '@/lib/icons'

interface Form {
  name: string
  type: AssetType
  ownerId: string | null
  currency: CurrencyCode
  balance: string
  archived: boolean
}

export default function AssetEdit({ params }: { params: { id?: string } }) {
  const id = params.id
  const lk = useLookup()
  const back = useBack(id ? `/assets/${id}` : '/assets')
  const go = useGo()
  const [form, setForm] = useState<Form | null>(id ? null : { name: '', type: 'bank', ownerId: null, currency: 'USD', balance: '', archived: false })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    void db.assetAccounts.get(id).then((a) => {
      if (a && !a.deleted) setForm({ name: a.name, type: a.type, ownerId: a.ownerId, currency: a.currency, balance: '', archived: !!a.archived })
    })
  }, [id])

  if (!lk || !form) return null
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f))

  const save = async () => {
    const name = form.name.trim()
    if (!name) {
      showToast('给平台起个名字')
      return
    }
    setBusy(true)
    try {
      if (id) {
        const hasSnaps = (await db.assetSnapshots.where('accountId').equals(id).filter(alive).count()) > 0
        const old = await db.assetAccounts.get(id)
        if (hasSnaps && old && old.currency !== form.currency) {
          showToast('已经记过余额的平台不能改币种')
          return
        }
        const archived = form.archived ? (1 as const) : (0 as const)
        // 记下停用的日期：之前的走势不变，从这天起才不计入总资产
        const archivedAt = !archived ? null : ((old && archivedOn(old)) ?? todayStr())
        await db.assetAccounts.update(id, touched({ name, type: form.type, ownerId: form.ownerId, currency: form.currency, archived, archivedAt }))
        showToast('改好啦')
        back()
        return
      }
      const accountId = newId()
      const sort = ((await db.assetAccounts.orderBy('sort').last())?.sort ?? -1) + 1
      await db.assetAccounts.add({ ...syncFields(), id: accountId, name, type: form.type, ownerId: form.ownerId, currency: form.currency, sort, archived: 0, note: '' })
      const value = Number.parseFloat(form.balance)
      if (Number.isFinite(value) && value >= 0) {
        await saveBalances([{ account: { id: accountId, currency: form.currency }, balance: toMinor(value, form.currency) }], todayStr())
      }
      showToast('添加好啦')
      go(`/assets/${accountId}`, true)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!id || !window.confirm(`删除「${form.name}」和它的所有余额记录？`)) return
    await db.transaction('rw', [db.assetAccounts, db.assetSnapshots], async () => {
      await db.assetAccounts.update(id, touched({ deleted: 1 as const }))
      const snaps = await db.assetSnapshots.where('accountId').equals(id).primaryKeys()
      for (const sid of snaps) await db.assetSnapshots.update(sid, touched({ deleted: 1 as const }))
    })
    showToast('已删除')
    go('/assets', true)
  }

  const owners: { id: string | null; label: string }[] = [...lk.members.map((m) => ({ id: m.id as string | null, label: m.name })), { id: null, label: '共同' }]

  return (
    <div className="pb-8">
      <PageHeader title={id ? '编辑平台' : '添加平台'} back={id ? `/assets/${id}` : '/assets'} />
      <div className="space-y-4">
        <div>
          <div className="section-title">名称</div>
          <input className="field" placeholder="比如 Chase 储蓄、招商银行、Fidelity" value={form.name} maxLength={30} onChange={(e) => set({ name: e.target.value })} />
        </div>

        <div>
          <div className="section-title">类型</div>
          <div className="flex flex-wrap gap-2">
            {ASSET_TYPE_ORDER.map((t) => {
              const T = ASSET_TYPES[t]
              return (
                <button type="button" key={t} onClick={() => set({ type: t })} className={cx('chip press !py-1.5', form.type === t && 'chip-on')}>
                  <T.icon size={15} />
                  {T.name}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="section-title">属于谁</div>
          <div className="flex gap-2">
            {owners.map((o) => {
              const m = lk.member(o.id)
              return (
                <button type="button" key={o.label} onClick={() => set({ ownerId: o.id })} className={cx('chip press !py-1', form.ownerId === o.id && 'chip-on')}>
                  {m && <Mascot avatar={m.avatar} size={20} />}
                  {o.label}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="section-title">币种</div>
          <div className="flex flex-wrap gap-2">
            {CURRENCY_LIST.map((c) => (
              <button type="button" key={c} onClick={() => set({ currency: c })} className={cx('chip press !py-1.5', form.currency === c && 'chip-on')}>
                {CURRENCIES[c].symbol} {CURRENCIES[c].name}
              </button>
            ))}
          </div>
        </div>

        {!id && (
          <div>
            <div className="section-title">现在的余额（可以之后再填）</div>
            <input
              className="field num"
              inputMode="decimal"
              placeholder={`${CURRENCIES[form.currency].symbol}0`}
              value={form.balance}
              onChange={(e) => set({ balance: e.target.value.replace(/[^\d.]/g, '') })}
            />
          </div>
        )}

        {id && (
          <label className="card flex items-center justify-between px-4 py-3 text-[14px]">
            <span>
              停用
              <span className="ml-1 text-[12px] text-mute">从今天起不计入总资产，之前的走势不变</span>
            </span>
            <input type="checkbox" className="h-5 w-5 accent-[#4A3B33]" checked={form.archived} onChange={(e) => set({ archived: e.target.checked })} />
          </label>
        )}

        <button type="button" disabled={busy} onClick={save} className="press w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold disabled:opacity-60">
          {id ? '保存' : '添加'}
        </button>
        {id && (
          <button type="button" onClick={remove} className="press w-full py-2 text-[14px] text-bad">
            删除这个平台
          </button>
        )}
      </div>
    </div>
  )
}
