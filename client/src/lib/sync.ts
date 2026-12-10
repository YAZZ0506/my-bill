// 和 Mac 同步：推本地改过的记录（dirty = 1），拉回对方的新改动；照片文件单独上传。
// 本地优先：记账、改账都先写进手机，同步失败也不影响使用，下次再推。
import type { Table } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db } from '../db/db'
import { clearDemo } from '../db/demo'
import { LockedError, OfflineError, api, getStatus } from './api'
import { getPrefs, setSyncCheckpoint } from './prefs'
import { KINDS, type Changes, type Kind, type Pushed, type Row, makeSyncBatch } from './syncBatch'

const table = (kind: Kind) => db[kind] as unknown as Table<Row, string>
const rowKey = (kind: Kind, id: string) => `${kind}|${id}`
const pendingRows = (kind: Kind) => table(kind).where('dirty').equals(1).and((row) => row.demo !== 1)

export type SyncPhase = 'unknown' | 'syncing' | 'idle' | 'offline' | 'locked' | 'error'

export interface SyncState {
  phase: SyncPhase
  /** 服务器是否设了家庭口令（null：还没连上过） */
  protected: boolean | null
  lastSyncAt: number | null
  pending: number
  message: string | null
}

let state: SyncState = { phase: 'unknown', protected: null, lastSyncAt: null, pending: 0, message: null }
const listeners = new Set<() => void>()
const update = (patch: Partial<SyncState>) => {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}

/** 看看服务器在不在、要不要口令 */
export async function checkServer(): Promise<SyncPhase> {
  try {
    const s = await getStatus()
    update({ protected: s.protected, phase: s.unlocked ? 'idle' : 'locked', message: null })
    return state.phase
  } catch {
    update({ phase: 'offline' })
    return 'offline'
  }
}

async function countPending(): Promise<number> {
  let n = 0
  for (const kind of KINDS) n += await pendingRows(kind).count()
  return n
}

async function collectDirty(since: number, serverId: string | null, failed: Set<string>) {
  return makeSyncBatch(since, serverId, (kind, limit) =>
    pendingRows(kind).and((row) => !failed.has(rowKey(kind, row.id))).limit(limit).toArray(),
  )
}

interface SyncResponse {
  serverId: string
  cursor: number
  more: boolean
  changes: Changes
  errors: { kind: Kind; id: string }[]
}

async function applyResponse(pushed: Pushed, res: SyncResponse, failed: Set<string>): Promise<void> {
  await db.transaction('rw', KINDS.map(table), async () => {
    // 服务端没有拒收、且没有在同步期间又改过的记录，才标成已同步。
    for (const kind of KINDS) {
      for (const row of pushed[kind] ?? []) {
        if (failed.has(rowKey(kind, row.id))) continue
        await table(kind)
          .where(':id')
          .equals(row.id)
          .modify((local) => {
            if (local.updatedAt === row.updatedAt) local.dirty = 0
          })
      }
    }
    // 拉回来的记录：本地有更新的未同步改动就保留本地的，否则以服务器为准
    for (const kind of KINDS) {
      for (const remote of res.changes[kind] ?? []) {
        const local = await table(kind).get(remote.id)
        if (local?.dirty === 1 && (local.updatedAt >= remote.updatedAt || failed.has(rowKey(kind, remote.id)))) continue
        const keep =
          kind === 'photos'
            ? { blob: local?.blob, thumb: local?.thumb, uploaded: local ? (local.uploaded as 0 | 1) : 1 }
            : {}
        await table(kind).put({ ...remote, ...keep, dirty: 0 } as Row)
      }
    }
  })
}

/** 服务器的数据库换过（比如从备份恢复）：本机所有记录都重新推一遍，把服务器补齐 */
async function markAllDirty(): Promise<void> {
  await db.transaction('rw', KINDS.map(table), async () => {
    for (const kind of KINDS) {
      if (kind === 'photos') {
        await db.photos.filter((p) => p.demo !== 1).modify((p) => {
          p.dirty = 1
          if (!p.deleted && p.blob && p.thumb) p.uploaded = 0
        })
      } else {
        await table(kind).filter((r) => r.demo !== 1).modify({ dirty: 1 })
      }
    }
  })
}

async function uploadPhotos(): Promise<void> {
  // 逐张读取，恢复后也不用先把所有待传照片装入内存。
  for (;;) {
    const p = await db.photos
      .where('uploaded')
      .equals(0)
      .and((row) => !!row.blob && !!row.thumb && row.demo !== 1 && !row.deleted)
      .first()
    if (!p) return
    const form = new FormData()
    form.set('full', p.blob as Blob, `${p.id}.jpg`)
    form.set('thumb', p.thumb as Blob, `${p.id}.thumb.jpg`)
    await api(`/api/photos/${p.id}`, { method: 'POST', body: form })
    await db.photos.update(p.id, { uploaded: 1 })
  }
}

let running: Promise<void> | null = null
let again = false

async function runSync(): Promise<void> {
  update({ phase: 'syncing', message: null })
  const failed = new Set<string>()
  try {
    for (;;) {
      const prefs = getPrefs()
      const { body, pushed, hasMore, oversized } = await collectDirty(prefs.syncCursor, prefs.syncServerId, failed)
      const res = await api<SyncResponse>('/api/sync', { method: 'POST', body })
      const firstConnect = prefs.syncServerId === null
      // 旧备份可能还带着原来的身份；游标倒退时也要重新从头同步。
      const rewound = prefs.syncServerId === res.serverId && res.cursor < prefs.syncCursor
      const restored = !firstConnect && (prefs.syncServerId !== res.serverId || rewound)
      if (firstConnect) {
        // 第一次连上：演示数据清掉；没改过的默认设置以服务器为准，自己记过、改过的（dirty）照常推上去
        await clearDemo()
      } else if (restored) {
        await markAllDirty()
        failed.clear()
      }
      for (const { kind, id } of [...oversized, ...res.errors]) failed.add(rowKey(kind, id))
      await applyResponse(pushed, res, failed)
      setSyncCheckpoint(res.serverId, rewound ? 0 : res.cursor)
      if (firstConnect) showFirstConnect()
      if (!restored && !hasMore && !res.more) break
    }
    await uploadPhotos()
    const pending = await countPending()
    if (failed.size) update({ phase: 'idle', pending, message: `${failed.size} 条记录未通过校验，未同步` })
    else update({ phase: 'idle', pending, lastSyncAt: Date.now() })
  } catch (err) {
    const pending = await countPending()
    if (err instanceof LockedError) update({ phase: 'locked', pending })
    else if (err instanceof OfflineError) update({ phase: 'offline', pending })
    else update({ phase: 'error', pending, message: err instanceof Error ? err.message : String(err) })
  }
}

let onFirstConnect: (() => void) | null = null
const showFirstConnect = () => onFirstConnect?.()

export function syncNow(): Promise<void> {
  if (state.phase === 'locked') return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = runSync().finally(() => {
    running = null
    if (again) {
      again = false
      void syncNow()
    }
  })
  return running
}

let timer: ReturnType<typeof setTimeout> | null = null
export function scheduleSync(delay = 1500): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void syncNow()
  }, delay)
}

let started = false

/** 启动自动同步：本地一有改动就排队推送；打开、切回前台、联网时拉一次；开着时每分钟拉一次 */
export function startSync(opts: { onFirstConnect?: () => void } = {}): void {
  onFirstConnect = opts.onFirstConnect ?? null
  if (started) {
    void syncNow()
    return
  }
  started = true
  for (const kind of KINDS) {
    table(kind).hook('creating', (_key, obj) => {
      if (obj.dirty === 1 && obj.demo !== 1) scheduleSync()
    })
    table(kind).hook('updating', (mods) => {
      if ((mods as Partial<Row>).dirty === 1) scheduleSync()
    })
  }
  window.addEventListener('online', () => void syncNow())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow()
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow()
  }, 60_000)
  void syncNow()
}

/** 口令输对之后 */
export function markUnlocked(): void {
  update({ phase: 'idle' })
}
