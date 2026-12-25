import type { AvatarId, Member } from '@shared/types'
import { IconChevronRight, IconDatabase, IconDeviceMobile, IconDownload, IconRefresh, IconTrash } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { useLiveQuery } from 'dexie-react-hooks'
import { type ReactNode, useEffect, useState } from 'react'
import { AVATARS, AVATAR_IDS, Mascot } from '@/components/Mascot'
import { Sheet } from '@/components/Sheet'
import { showToast } from '@/components/Toast'
import { Segmented, cx, useGo } from '@/components/ui'
import { db, touched } from '@/db/db'
import { clearDemo, hasDemo } from '@/db/demo'
import { useLookup } from '@/db/hooks'
import { backupNow, lastBackup } from '@/lib/api'
import { exportCsv } from '@/lib/csv'
import { setPref, usePrefs } from '@/lib/prefs'
import { useSubscriptions } from '@/lib/subscriptions'
import { type SyncState, syncNow, useSyncState } from '@/lib/sync'

export default function Me() {
  const lk = useLookup()
  const prefs = usePrefs()
  const go = useGo()
  // 连上过 Mac 之后演示数据早就清掉了，不用再把所有账翻一遍去找
  const demo = useLiveQuery(() => (prefs.syncServerId ? false : hasDemo()), [prefs.syncServerId])
  const [editing, setEditing] = useState<Member | null>(null)
  const [switching, setSwitching] = useState(false)
  const sync = useSyncState()
  const subscriptions = useSubscriptions()?.filter((s) => !s.stoppedAt).length ?? 0
  const online = sync.phase === 'idle' || sync.phase === 'syncing'
  const [backupAt, setBackupAt] = useState<number | null>(null)
  useEffect(() => {
    if (online) lastBackup().then((r) => setBackupAt(r.lastBackupAt), () => {})
  }, [online])
  if (!lk) return null
  const me = lk.member(prefs.me)

  return (
    <div className="pb-6">
      <div className="safe-top mb-3">
        <h1 className="text-[17px] font-semibold">我的</h1>
      </div>

      <div className="card flex items-center gap-3 bg-honey-soft! px-4 py-3">
        {me && <Mascot avatar={me.avatar} size={64} className="anim-bob" />}
        <div className="flex-1">
          <div className="text-[18px] font-semibold">{me?.name ?? '还没选'}</div>
          <div className="text-[12px] text-mute">这部手机是{me?.name ?? '谁'}的</div>
        </div>
        <button type="button" className="chip press" onClick={() => setSwitching(true)}>
          切换
        </button>
      </div>

      <Group title="我们俩">
        {lk.members.map((m) => (
          <Row key={m.id} onClick={() => setEditing(m)} left={<Mascot avatar={m.avatar} size={30} />} label={m.name} value={AVATARS[m.avatar].label} />
        ))}
      </Group>

      <Group title="记账">
        <Row label="每月订阅" value={subscriptions ? `${subscriptions} 个，自动记` : '到日子自动记'} onClick={() => go('/me/subscriptions')} />
        <Row label="支付方式" value={`${lk.methods.filter((m) => !m.hidden).length} 种`} onClick={() => go('/me/methods')} />
        <Row label="分类" value={`${lk.categories.filter((c) => !c.hidden).length} 个`} onClick={() => go('/me/categories')} />
        <Row label="币种与汇率" value={`默认 ${prefs.defaultCurrency}`} onClick={() => go('/me/currency')} />
        <div className="row-dash flex items-center justify-between px-4 py-2.5 text-[15px]">
          一周从哪天开始
          <Segmented<0 | 1>
            value={prefs.weekStart}
            onChange={(v) => setPref('weekStart', v)}
            options={[
              { value: 1, label: '周一' },
              { value: 0, label: '周日' },
            ]}
          />
        </div>
      </Group>

      <Group title="同步">
        <Row label="同步状态" left={<IconRefresh size={20} className={sync.phase === 'syncing' ? 'animate-spin' : ''} />} value={syncText(sync)} onClick={() => void syncNow()} />
        {sync.protected && <Row label="已连接的设备" left={<IconDeviceMobile size={20} />} onClick={() => go('/me/devices')} />}
        {online && (
          <Row
            label="立即备份到 Mac"
            left={<IconDatabase size={20} />}
            value={backupAt ? `上次 ${dayjs(backupAt).format('M/D HH:mm')}` : undefined}
            onClick={async () => {
              try {
                const r = await backupNow()
                setBackupAt(r.at)
                showToast('备份好啦')
              } catch (err) {
                showToast(err instanceof Error ? err.message : '备份失败')
              }
            }}
          />
        )}
      </Group>
      {sync.phase === 'offline' && <p className="mt-1.5 px-1 text-[12px] text-mute">在家连上 Wi-Fi 时会自动同步，不用管它</p>}

      <Group title="数据">
        <Row label="导出 CSV" left={<IconDownload size={20} />} onClick={() => void exportCsv()} />
        {demo && (
          <Row
            label="清除演示数据"
            left={<IconTrash size={20} className="text-bad" />}
            onClick={async () => {
              if (!window.confirm('清除所有演示账目和演示资产？你自己记的不受影响。')) return
              await clearDemo()
              showToast('演示数据清掉啦')
            }}
          />
        )}
      </Group>

      <p className="mt-6 px-4 text-center text-[12px] leading-relaxed text-faint">
        记的账先存在这部手机里，在家连上 Wi-Fi 时自动同步到家里的 Mac。
        <br />
        出门在外照样能记，回家后会自动补上。
        <br />
        喵汪账本 v0.3
      </p>

      <Sheet open={switching} onClose={() => setSwitching(false)} title="这部手机是谁的">
        <div className="grid grid-cols-2 gap-3">
          {lk.members.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => {
                setPref('me', m.id)
                setSwitching(false)
              }}
              className={cx('card press flex flex-col items-center py-4', m.id === prefs.me && 'outline-2 outline-offset-2 outline-ink')}
              style={{ background: AVATARS[m.avatar].tint }}
            >
              <Mascot avatar={m.avatar} size={64} />
              <span className="mt-1 text-[16px]">我是{m.name}</span>
            </button>
          ))}
        </div>
      </Sheet>

      {editing && <MemberSheet member={editing} others={lk.members.filter((m) => m.id !== editing.id)} onClose={() => setEditing(null)} />}
    </div>
  )
}

function MemberSheet({ member, others, onClose }: { member: Member; others: Member[]; onClose: () => void }) {
  const [name, setName] = useState(member.name)
  const [avatar, setAvatar] = useState<AvatarId>(member.avatar)
  const save = async () => {
    const n = name.trim()
    if (!n) {
      showToast('起个昵称吧')
      return
    }
    await db.members.update(member.id, touched({ name: n, avatar }))
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title="昵称和形象">
      <div className="mb-3 flex justify-center">
        <Mascot avatar={avatar} size={80} className="anim-bob" />
      </div>
      <input className="field mb-3 text-center" value={name} maxLength={8} onChange={(e) => setName(e.target.value)} placeholder="昵称" />
      <div className="grid grid-cols-3 gap-2">
        {AVATAR_IDS.map((id) => {
          // 图表里靠形象的颜色区分两个人，选成一样的就分不清了
          const taken = others.find((m) => m.avatar === id)
          return (
            <button
              type="button"
              key={id}
              disabled={!!taken}
              onClick={() => setAvatar(id)}
              className={cx('card press flex flex-col items-center py-2 text-[12px] disabled:opacity-45', avatar === id && 'outline-2 outline-offset-2 outline-ink')}
              style={{ background: AVATARS[id].tint }}
            >
              <Mascot avatar={id} size={44} />
              {taken ? `${taken.name}在用` : AVATARS[id].label}
            </button>
          )
        })}
      </div>
      <button type="button" onClick={save} className="press mt-4 w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold">
        保存
      </button>
    </Sheet>
  )
}

/** 上次同步的时间：今天只写时分，更早的写日期 */
function syncedAt(at: number): string {
  const d = dayjs(at)
  return d.isSame(dayjs(), 'day') ? d.format('HH:mm') : d.isSame(dayjs().subtract(1, 'day'), 'day') ? `昨天 ${d.format('HH:mm')}` : d.format('M/D HH:mm')
}

function syncText(s: SyncState): string {
  const pending = s.pending ? ` · ${s.pending} 条待同步` : ''
  switch (s.phase) {
    case 'syncing':
      return '正在同步…'
    case 'idle':
      if (s.message) return s.message
      return s.pending ? `${s.pending} 条待同步` : s.lastSyncAt ? `已同步 · ${syncedAt(s.lastSyncAt)}` : '已连上'
    case 'offline':
      // 出门时连不上家里的 Mac 是正常的，回家连上 Wi-Fi 会自动同步
      if (s.pending) return `未连上 Mac${pending}`
      return s.lastSyncAt ? `未连上 Mac · 上次 ${syncedAt(s.lastSyncAt)}` : '未连上 Mac'
    case 'error':
      return `同步出错${pending}`
    case 'locked':
      return '需要家庭口令'
    default:
      return '检查中…'
  }
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <div className="section-title">{title}</div>
      <div className="card overflow-hidden">{children}</div>
    </section>
  )
}

export function Row({ label, value, left, onClick }: { label: ReactNode; value?: ReactNode; left?: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="row-dash flex w-full items-center gap-3 px-4 py-3 text-left text-[15px]">
      {left}
      <span className="flex-1">{label}</span>
      {value && <span className="text-[13px] text-mute">{value}</span>}
      {onClick && <IconChevronRight size={17} className="text-faint" />}
    </button>
  )
}
