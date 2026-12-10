import { CURRENCIES, fromMinor } from '@shared/currency'
import { alive, db } from '@/db/db'

const esc = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 导出全部账目为 CSV（带 BOM，Excel 打开不乱码） */
export async function exportCsv(): Promise<void> {
  const [expenses, members, methods, categories] = await Promise.all([
    db.expenses.filter(alive).toArray(),
    db.members.toArray(),
    db.methods.toArray(),
    db.categories.toArray(),
  ])
  const m = new Map(members.map((x) => [x.id, x.name]))
  const pm = new Map(methods.map((x) => [x.id, x]))
  const c = new Map(categories.map((x) => [x.id, x.name]))
  const header = ['日期', '谁花的', '支付方式', '支付方式是谁的', '分类', '金额', '币种', '汇率(1美元兑)', '美元金额', '备注', '记录人']
  const rows = expenses
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.createdAt - y.createdAt))
    .map((e) => {
      const method = e.methodId ? pm.get(e.methodId) : undefined
      return [
        e.date,
        m.get(e.spenderId) ?? '',
        method?.name ?? '',
        method?.ownerId ? (m.get(method.ownerId) ?? '') : '',
        c.get(e.categoryId) ?? '',
        fromMinor(e.amount, e.currency).toFixed(CURRENCIES[e.currency].digits),
        e.currency,
        e.currency === 'USD' ? 1 : e.fxRate.toFixed(4),
        (e.amountUsd / 100).toFixed(2),
        e.note,
        m.get(e.createdBy ?? '') ?? '',
      ]
    })
  const csv = `﻿${[header, ...rows].map((r) => r.map(esc).join(',')).join('\n')}`
  const name = `喵汪账本-${new Date().toISOString().slice(0, 10)}.csv`
  const file = new File([csv], name, { type: 'text/csv' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch {
      // 取消分享时退回下载
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
