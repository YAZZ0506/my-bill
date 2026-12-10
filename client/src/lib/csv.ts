import { CURRENCIES, fromMinor } from '@shared/currency'
import { alive, db } from '@/db/db'

const esc = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 导出全部账目为 CSV（带 BOM，Excel 打开不乱码） */
export async function exportCsv(): Promise<void> {
  const [expenses, members, buckets, categories] = await Promise.all([
    db.expenses.filter(alive).toArray(),
    db.members.toArray(),
    db.buckets.toArray(),
    db.categories.toArray(),
  ])
  const m = new Map(members.map((x) => [x.id, x.name]))
  const b = new Map(buckets.map((x) => [x.id, x]))
  const c = new Map(categories.map((x) => [x.id, x.name]))
  const header = ['日期', '大类', '谁花的', '谁付的', '分类', '金额', '币种', '汇率(1美元兑)', '美元金额', '备注', '记录人']
  const rows = expenses
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.createdAt - y.createdAt))
    .map((e) => {
      const bk = b.get(e.bucketId)
      const spender = bk ? (m.get(bk.spenderId) ?? '') : ''
      const payer = bk ? (m.get(bk.payerId) ?? '') : ''
      const bucketLabel = bk?.name ?? (bk && bk.spenderId !== bk.payerId ? `${spender}刷${payer}的卡` : `${spender}花的`)
      return [
        e.date,
        bucketLabel,
        spender,
        payer,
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
