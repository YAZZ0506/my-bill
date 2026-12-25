import { CURRENCIES, CURRENCY_LIST, FOREIGN_CURRENCIES } from '@shared/currency'
import type { Category, CurrencyCode, PaymentMethod } from '@shared/types'
import { IconArrowDown, IconArrowUp, IconEye, IconEyeOff, IconPlus, IconRefresh } from '@tabler/icons-react'
import dayjs from 'dayjs'
import type { Table } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Mascot } from '@/components/Mascot'
import { Sheet } from '@/components/Sheet'
import { showToast } from '@/components/Toast'
import { CategoryBadge, MethodBadge, PageHeader, cx } from '@/components/ui'
import { alive, db, newId, syncFields, touched } from '@/db/db'
import { type Lookup, useLookup } from '@/db/hooks'
import { rateText, refreshLatestRates, resolvePending, useLatestRates } from '@/lib/fx'
import { CATEGORY_COLORS, CATEGORY_ICONS, METHOD_ICONS } from '@/lib/icons'
import { setPref, usePrefs } from '@/lib/prefs'
import { useSubscriptions } from '@/lib/subscriptions'
import { Group } from './Me'

/**
 * 上移 / 下移一位。按新的顺序重新编号，只写有变化的几条：
 * 删过、或者两部手机各加过之后，会有几条的序号相同，光是互换序号就挪不动。
 */
async function moveRow(kind: 'methods' | 'categories', rows: { id: string; sort: number }[], from: number, step: -1 | 1): Promise<void> {
  const to = from + step
  if (!rows[from] || !rows[to]) return
  const order = [...rows]
  ;[order[from], order[to]] = [order[to], order[from]]
  const table = db[kind] as unknown as Table<{ id: string; sort: number }, string>
  await db.transaction('rw', table, async () => {
    for (const [i, row] of order.entries()) if (row.sort !== i) await table.update(row.id, touched({ sort: i }))
  })
}

/** 新加的排在最后 */
const nextSort = (rows: { sort: number }[]) => rows.reduce((max, r) => Math.max(max, r.sort), -1) + 1

// ———————————————————— 支付方式 ————————————————————

export function MethodsPage() {
  const lk = useLookup()
  const [editing, setEditing] = useState<PaymentMethod | 'new' | null>(null)
  if (!lk) return null
  const list = lk.methods
  const move = (i: number, step: -1 | 1) => moveRow('methods', list, i, step)
  return (
    <div className="pb-8">
      <PageHeader
        title="支付方式"
        back="/me"
        right={
          <button type="button" className="press" onClick={() => setEditing('new')} aria-label="加支付方式">
            <IconPlus size={22} />
          </button>
        }
      />
      <div className="card overflow-hidden">
        {list.map((pm, i) => {
          const owner = lk.member(pm.ownerId)
          return (
            <div key={pm.id} className={cx('row-dash flex items-center gap-2.5 px-3 py-2', pm.hidden === 1 && 'opacity-45')}>
              <button type="button" onClick={() => setEditing(pm)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                <MethodBadge method={pm} size={30} />
                <span className="min-w-0">
                  <span className="block truncate text-[15px]">{pm.name}</span>
                  <span className="block text-[12px] text-mute">
                    {owner ? `${owner.name}的` : '不区分是谁的'}
                    {pm.statementDay ? ` · 每月 ${pm.statementDay} 号出账` : ''}
                  </span>
                </span>
              </button>
              <button type="button" className="press p-1 text-mute disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)} aria-label="上移">
                <IconArrowUp size={17} />
              </button>
              <button type="button" className="press p-1 text-mute disabled:opacity-20" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="下移">
                <IconArrowDown size={17} />
              </button>
              <button
                type="button"
                className="press p-1 text-mute"
                onClick={() => db.methods.update(pm.id, touched({ hidden: pm.hidden ? (0 as const) : (1 as const) }))}
                aria-label={pm.hidden ? '显示' : '隐藏'}
              >
                {pm.hidden ? <IconEyeOff size={17} /> : <IconEye size={17} />}
              </button>
            </div>
          )
        })}
      </div>
      <p className="mt-2 px-1 text-[12px] leading-relaxed text-mute">
        信用卡设了账单日之后，统计页的「信用卡」会按账单周期汇总，方便对账。隐藏的支付方式不会出现在记一笔里，以前的账不受影响。
      </p>
      {editing && <MethodSheet lk={lk} method={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function MethodSheet({ lk, method, onClose }: { lk: Lookup; method: PaymentMethod | null; onClose: () => void }) {
  const [name, setName] = useState(method?.name ?? '')
  const [icon, setIcon] = useState(method?.icon ?? 'credit-card')
  const [color, setColor] = useState(method?.color ?? CATEGORY_COLORS[lk.methods.length % CATEGORY_COLORS.length])
  const [ownerId, setOwnerId] = useState<string | null>(method?.ownerId ?? null)
  const [statementDay, setStatementDay] = useState<number | null>(method?.statementDay ?? null)
  const used = useLiveQuery(() => (method ? db.expenses.where('methodId').equals(method.id).filter(alive).count() : 0), [method?.id])
  const usedBy = useSubscriptions()?.find((s) => s.methodId === method?.id)
  const save = async () => {
    const n = name.trim()
    if (!n) {
      showToast('起个名字，比如「汪汪的信用卡」')
      return
    }
    const fields = { name: n, icon, color, ownerId, statementDay }
    if (method) await db.methods.update(method.id, touched(fields))
    else await db.methods.add({ ...syncFields(), id: newId(), ...fields, sort: nextSort(lk.methods), hidden: 0 })
    onClose()
  }
  const remove = async () => {
    if (!method) return
    if (used) {
      showToast(`有 ${used} 笔账用了它，可以先隐藏`)
      return
    }
    if (usedBy) {
      showToast(`每月订阅「${usedBy.name}」在用它，先去那边换一个`)
      return
    }
    if (window.confirm(`删除「${method.name}」？`)) {
      await db.methods.update(method.id, touched({ deleted: 1 as const }))
      onClose()
    }
  }
  const owners: { id: string | null; label: string }[] = [...lk.members.map((m) => ({ id: m.id as string | null, label: m.name })), { id: null, label: '不区分' }]
  return (
    <Sheet open onClose={onClose} title={method ? '编辑支付方式' : '加支付方式'}>
      <div className="mb-3 flex items-center gap-3">
        <MethodBadge method={{ ...(method ?? ({} as PaymentMethod)), icon, color }} size={44} />
        <input className="field flex-1" value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder="比如 Chase 信用卡、Apple Pay" />
      </div>
      <div className="mb-2 grid grid-cols-8 gap-1.5">
        {Object.entries(METHOD_ICONS).map(([key, Icon]) => (
          <button
            type="button"
            key={key}
            onClick={() => setIcon(key)}
            className={cx('flex aspect-square items-center justify-center rounded-lg border-[1.5px]', key === icon ? 'border-ink bg-white' : 'border-transparent')}
            aria-label={key}
          >
            <Icon size={21} stroke={1.8} />
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        {CATEGORY_COLORS.map((c) => (
          <button
            type="button"
            key={c}
            onClick={() => setColor(c)}
            className={cx('h-7 w-7 rounded-full border-[1.5px] border-ink', c === color && 'outline-2 outline-offset-2 outline-ink')}
            style={{ background: c }}
            aria-label={c}
          />
        ))}
      </div>
      <div className="mb-2 flex items-center justify-between text-[13px]">
        <span className="text-mute">是谁的</span>
        <div className="flex gap-1.5">
          {owners.map((o) => {
            const m = lk.member(o.id)
            return (
              <button type="button" key={o.label} onClick={() => setOwnerId(o.id)} className={cx('chip press !py-0.5', ownerId === o.id && 'chip-on')}>
                {m && <Mascot avatar={m.avatar} size={18} />}
                {o.label}
              </button>
            )
          })}
        </div>
      </div>
      <div className="mb-4 flex items-center justify-between text-[13px]">
        <span className="text-mute">信用卡账单日</span>
        <select className="field !w-auto !py-1" value={statementDay ?? ''} onChange={(e) => setStatementDay(e.target.value ? Number(e.target.value) : null)}>
          <option value="">不是信用卡 / 不设</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              每月 {i + 1} 号{i + 1 > 28 ? '（小月按月底）' : ''}
            </option>
          ))}
        </select>
      </div>
      <button type="button" onClick={save} className="press w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold">
        保存
      </button>
      {method && (
        <button type="button" onClick={remove} className="press mt-1 w-full py-2 text-[14px] text-bad">
          删除支付方式
        </button>
      )}
    </Sheet>
  )
}

// ———————————————————— 分类 ————————————————————

export function CategoriesPage() {
  const lk = useLookup()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  if (!lk) return null
  const list = lk.categories
  const move = (i: number, step: -1 | 1) => moveRow('categories', list, i, step)
  return (
    <div className="pb-8">
      <PageHeader
        title="分类"
        back="/me"
        right={
          <button type="button" className="press" onClick={() => setEditing('new')} aria-label="加分类">
            <IconPlus size={22} />
          </button>
        }
      />
      <div className="card overflow-hidden">
        {list.map((c, i) => (
          <div key={c.id} className={cx('row-dash flex items-center gap-2.5 px-3 py-2', c.hidden === 1 && 'opacity-45')}>
            <button type="button" onClick={() => setEditing(c)} className="flex flex-1 items-center gap-2.5 text-left">
              <CategoryBadge category={c} size={30} />
              <span className="text-[15px]">{c.name}</span>
            </button>
            <button type="button" className="press p-1 text-mute disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)} aria-label="上移">
              <IconArrowUp size={17} />
            </button>
            <button type="button" className="press p-1 text-mute disabled:opacity-20" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="下移">
              <IconArrowDown size={17} />
            </button>
            <button
              type="button"
              className="press p-1 text-mute"
              onClick={() => db.categories.update(c.id, touched({ hidden: c.hidden ? (0 as const) : (1 as const) }))}
              aria-label={c.hidden ? '显示' : '隐藏'}
            >
              {c.hidden ? <IconEyeOff size={17} /> : <IconEye size={17} />}
            </button>
          </div>
        ))}
      </div>
      <p className="mt-2 px-1 text-[12px] text-mute">隐藏的分类不会出现在记一笔里，以前的账不受影响。</p>
      {editing && <CategorySheet lk={lk} category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function CategorySheet({ lk, category, onClose }: { lk: Lookup; category: Category | null; onClose: () => void }) {
  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? 'dots')
  const [color, setColor] = useState(category?.color ?? CATEGORY_COLORS[lk.categories.length % CATEGORY_COLORS.length])
  const used = useLiveQuery(() => (category ? db.expenses.where('categoryId').equals(category.id).filter(alive).count() : 0), [category?.id])
  const usedBy = useSubscriptions()?.find((s) => s.categoryId === category?.id)
  const save = async () => {
    const n = name.trim()
    if (!n) {
      showToast('起个名字')
      return
    }
    if (category) await db.categories.update(category.id, touched({ name: n, icon, color }))
    else await db.categories.add({ ...syncFields(), id: newId(), name: n, icon, color, sort: nextSort(lk.categories), hidden: 0 })
    onClose()
  }
  const remove = async () => {
    if (!category) return
    if (used) {
      showToast(`有 ${used} 笔账用了这个分类，可以先隐藏它`)
      return
    }
    if (usedBy) {
      showToast(`每月订阅「${usedBy.name}」在用它，先去那边换一个`)
      return
    }
    if (window.confirm(`删除「${category.name}」？`)) {
      await db.categories.update(category.id, touched({ deleted: 1 as const }))
      onClose()
    }
  }
  return (
    <Sheet open onClose={onClose} title={category ? '编辑分类' : '加分类'}>
      <div className="mb-3 flex items-center gap-3">
        <CategoryBadge category={{ ...(category ?? ({} as Category)), icon, color }} size={44} />
        <input className="field flex-1" value={name} maxLength={8} onChange={(e) => setName(e.target.value)} placeholder="分类名称" />
      </div>
      <div className="mb-2 grid grid-cols-9 gap-1.5">
        {Object.entries(CATEGORY_ICONS).map(([key, Icon]) => (
          <button
            type="button"
            key={key}
            onClick={() => setIcon(key)}
            className={cx('flex aspect-square items-center justify-center rounded-lg border-[1.5px]', key === icon ? 'border-ink bg-white' : 'border-transparent')}
            aria-label={key}
          >
            <Icon size={20} stroke={1.8} />
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {CATEGORY_COLORS.map((c) => (
          <button
            type="button"
            key={c}
            onClick={() => setColor(c)}
            className={cx('h-7 w-7 rounded-full border-[1.5px] border-ink', c === color && 'outline-2 outline-offset-2 outline-ink')}
            style={{ background: c }}
            aria-label={c}
          />
        ))}
      </div>
      <button type="button" onClick={save} className="press w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold">
        保存
      </button>
      {category && (
        <button type="button" onClick={remove} className="press mt-1 w-full py-2 text-[14px] text-bad">
          删除分类
        </button>
      )}
    </Sheet>
  )
}

// ———————————————————— 币种与汇率 ————————————————————

export function CurrencyPage() {
  const prefs = usePrefs()
  const rates = useLatestRates()
  const pending = useLiveQuery(() => db.expenses.where('fxStatus').equals('pending').filter(alive).count(), [])
  const [busy, setBusy] = useState(false)
  const chips = (value: CurrencyCode, onPick: (c: CurrencyCode) => void) => (
    <div className="flex flex-wrap gap-1.5 px-4 pb-3">
      {CURRENCY_LIST.map((c) => (
        <button type="button" key={c} onClick={() => onPick(c)} className={cx('chip press', value === c && 'chip-on')}>
          {CURRENCIES[c].symbol} {CURRENCIES[c].name}
        </button>
      ))}
    </div>
  )
  const refresh = async () => {
    setBusy(true)
    try {
      await refreshLatestRates()
      const fixed = await resolvePending()
      showToast(fixed ? `汇率更新了，${fixed} 笔账重新换算` : '汇率已是最新')
    } catch {
      showToast('网络不太好，稍后再试')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pb-8">
      <PageHeader title="币种与汇率" back="/me" />
      <Group title="记一笔默认用">
        <div className="pt-3" />
        {chips(prefs.defaultCurrency, (c) => setPref('defaultCurrency', c))}
      </Group>
      <Group title="总额显示成">
        <div className="pt-3" />
        {chips(prefs.displayCurrency, (c) => setPref('displayCurrency', c))}
      </Group>
      <Group title="最新汇率">
        {FOREIGN_CURRENCIES.map((c) => (
          <div key={c} className="row-dash flex items-center justify-between px-4 py-2.5 text-[14px]">
            <span className="num !font-medium">{rates[c] ? rateText(c, rates[c].rate) : `${CURRENCIES[c].name}：还没取到`}</span>
            <span className="text-[12px] text-mute">{rates[c]?.date}</span>
          </div>
        ))}
        <button type="button" disabled={busy} onClick={refresh} className="row-dash flex w-full items-center justify-center gap-1.5 px-4 py-2.5 text-[14px] disabled:opacity-50">
          <IconRefresh size={16} className={busy ? 'animate-spin' : ''} />
          {busy ? '正在更新…' : '立即更新'}
        </button>
      </Group>
      <p className="mt-2 px-2 text-[12px] leading-relaxed text-mute">
        汇率来自欧洲央行参考汇率，工作日更新。每笔外币账按消费日期的汇率换算成美元，存下来之后不会再变。
        {prefs.fxRefreshedAt && ` 上次更新：${dayjs(prefs.fxRefreshedAt).format('M/D HH:mm')}。`}
        {!!pending && ` 有 ${pending} 笔账是离线时记的，汇率待更新。`}
      </p>
    </div>
  )
}
