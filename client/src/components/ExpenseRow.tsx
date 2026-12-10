import { formatMoney } from '@shared/currency'
import type { Expense } from '@shared/types'
import { IconClockExclamation, IconPhoto } from '@tabler/icons-react'
import { db, touched } from '@/db/db'
import type { Lookup } from '@/db/hooks'
import { SwipeRow } from './SwipeRow'
import { showToast } from './Toast'
import { BucketAvatar, CategoryBadge, useGo, useMoney } from './ui'

export function ExpenseRow({ e, lk, photos = 0, showDate }: { e: Expense; lk: Lookup; photos?: number; showDate?: boolean }) {
  const go = useGo()
  const money = useMoney()
  const cat = lk.category(e.categoryId)
  const foreign = e.currency !== 'USD'
  const remove = async () => {
    await db.expenses.update(e.id, touched({ deleted: 1 as const }))
    showToast('已删除', { label: '撤销', run: () => void db.expenses.update(e.id, touched({ deleted: 0 as const })) })
  }
  return (
    <SwipeRow onOpen={() => go(`/expense/${e.id}`)} onDelete={remove}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <CategoryBadge category={cat} />
        <div className="min-w-0 flex-1">
          <div className="text-[14px]">{cat?.name ?? '未分类'}</div>
          <div className="flex items-center gap-1 truncate text-[12px] text-mute">
            {showDate && <span>{e.date.slice(5).replace('-', '/')}</span>}
            <span className="truncate">{e.note}</span>
            {photos > 0 && (
              <span className="flex shrink-0 items-center gap-0.5">
                <IconPhoto size={13} />
                {photos}
              </span>
            )}
            {e.fxStatus === 'pending' && <IconClockExclamation size={13} className="shrink-0 text-bad" aria-label="汇率待更新" />}
          </div>
        </div>
        <BucketAvatar bucket={lk.bucket(e.bucketId)} lk={lk} size={24} />
        <div className="min-w-[66px] text-right">
          <div className="num text-[15px]">{formatMoney(e.amount, e.currency)}</div>
          {foreign && <div className="num text-[11px] !font-normal text-mute">≈ {money.fmt(e.amountUsd)}</div>}
        </div>
      </div>
    </SwipeRow>
  )
}
