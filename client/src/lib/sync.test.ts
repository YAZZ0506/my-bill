import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { OfflineError } from './api'
import { getPrefs, setPrefs, setSyncCheckpoint } from './prefs'
import { syncNow, useSyncState } from './sync'
import { KINDS, MAX_PUSH_BYTES, MAX_PUSH_ROWS, type Changes, type Kind, type Row, makeSyncBatch } from './syncBatch'

const { records, request, status, fetchMock } = vi.hoisted(() => ({
  records: new Map<Kind, Map<string, Row>>(),
  request: vi.fn(),
  status: vi.fn(),
  fetchMock: vi.fn(),
}))

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() }))
vi.hoisted(() => vi.stubGlobal('fetch', fetchMock))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}))
vi.mock('./api', async (importOriginal) => ({ ...(await importOriginal<typeof import('./api')>()), api: request, getStatus: status }))
vi.mock('../db/demo', () => ({ clearDemo: vi.fn() }))
vi.mock('../db/db', async () => {
  const { KINDS } = await import('./syncBatch')
  const tables = KINDS.map((kind) => {
    const all = () => records.get(kind)!
    function collection(read: () => Row[]) {
      return {
        and: (matches: (row: Row) => boolean) => collection(() => read().filter(matches)),
        limit: (n: number) => collection(() => read().slice(0, n)),
        toArray: async () => read().map((row) => ({ ...row })),
        count: async () => read().length,
        primaryKeys: async () => read().map((row) => row.id),
        first: async () => read()[0],
        modify: async (change: Partial<Row> | ((row: Row) => void)) => {
          for (const row of read()) {
            if (typeof change === 'function') change(row)
            else Object.assign(row, change)
          }
        },
      }
    }
    const rows = collection(() => [...all().values()])
    return [kind, {
      where: (key: string) => ({ equals: (value: unknown) => rows.and((row) => row[key === ':id' ? 'id' : key] === value) }),
      filter: rows.and,
      get: async (id: string) => all().get(id),
      put: async (row: Row) => all().set(row.id, row),
      update: async (id: string, patch: Partial<Row>) => Object.assign(all().get(id)!, patch),
    }]
  })
  return { db: { ...Object.fromEntries(tables), transaction: async (_mode: string, _tables: unknown, run: () => Promise<void>) => run() } }
})

const row = (id: string, extra: Partial<Row> = {}): Row => ({ id, updatedAt: 10, dirty: 1, ...extra })
const put = (kind: Kind, ...rows: Row[]) => rows.forEach((row) => records.get(kind)!.set(row.id, row))
const get = (kind: Kind, id: string) => records.get(kind)!.get(id)
const syncBody = (init: RequestInit) => JSON.parse(init.body as string) as { since: number; serverId: string; changes: Changes }
const response = (cursor: number, extra: { serverId?: string; changes?: Changes; errors?: { kind: Kind; id: string }[] } = {}) => ({
  serverId: 'home', cursor, more: false, changes: {}, errors: [], ...extra,
})

beforeEach(() => {
  for (const kind of KINDS) records.set(kind, new Map())
  request.mockReset()
  status.mockReset().mockResolvedValue({ version: 'test', serverId: 'home', protected: true, unlocked: true })
  // 默认拉不到照片（测试里没有 Mac）
  fetchMock.mockReset().mockRejectedValue(new TypeError('fetch failed'))
  setSyncCheckpoint('home', 5)
  setPrefs({ thumbsPending: true, syncKinds: KINDS.join(',') })
})
afterAll(() => {
  vi.unstubAllGlobals()
})

describe('分批同步', () => {
  it('按 UTF-8 字节拆批，不传照片 Blob，也不会被单条超大的记录挡住', async () => {
    const photos = [
      row('too-big', { note: '账'.repeat(MAX_PUSH_BYTES / 2) }),
      ...Array.from({ length: 60 }, (_, i) => row(`p${i}`, { note: '账'.repeat(7_500), blob: new Blob(['photo']), uploaded: 0 })),
    ]
    const batch = await makeSyncBatch(5, 'home', async (kind, n) => kind === 'photos' ? photos.slice(0, n) : [])
    const sent = syncBody({ body: batch.body }).changes.photos!
    expect(batch.oversized).toEqual([{ kind: 'photos', id: 'too-big' }])
    expect(batch.hasMore).toBe(true)
    expect(sent.length).toBeGreaterThan(0)
    expect(sent.length).toBeLessThan(photos.length - 1)
    const data = sent.map((r) => r.id)
    expect(data).toEqual(photos.slice(1, sent.length + 1).map((r) => r.id))
    expect(sent[0]).not.toHaveProperty('blob')
    expect(sent[0]).not.toHaveProperty('uploaded')
    expect(new TextEncoder().encode(batch.body).byteLength).toBeLessThanOrEqual(MAX_PUSH_BYTES)
  })

  it('被拒收的记录保持待同步，超过一批的其余记录照常上传', async () => {
    const lastSyncAt = useSyncState().lastSyncAt
    put('expenses', ...Array.from({ length: MAX_PUSH_ROWS }, (_, i) => row(`e${i}`)))
    put('assetAccounts', row('next', { name: '本机的修改' }))
    request
      .mockResolvedValueOnce(response(6, {
        errors: [{ kind: 'expenses', id: 'e0' }],
        changes: { expenses: [row('e0', { updatedAt: 11 })], assetAccounts: [row('next', { name: '旧版本' })] },
      }))
      .mockResolvedValueOnce(response(7))

    await syncNow()

    expect(request).toHaveBeenCalledTimes(2)
    expect(syncBody(request.mock.calls[0][1]).changes.expenses).toHaveLength(MAX_PUSH_ROWS)
    expect(syncBody(request.mock.calls[1][1])).toMatchObject({
      since: 6, changes: { assetAccounts: [{ name: '本机的修改' }] },
    })
    expect(get('expenses', 'e0')).toMatchObject({ dirty: 1, updatedAt: 10 })
    expect(get('expenses', 'e1')?.dirty).toBe(0)
    expect(get('assetAccounts', 'next')?.dirty).toBe(0)
    expect(useSyncState()).toMatchObject({ pending: 1, message: '1 条记录未通过校验，未同步', lastSyncAt })
  })

  it('升级后多认识了一类数据：从头再拉一遍，之前跳过的能补回来', async () => {
    setPrefs({ syncKinds: 'members,methods,categories,expenses' })
    request.mockResolvedValueOnce(response(6, { changes: { subscriptions: [row('netflix', { name: 'Netflix' })] } })).mockResolvedValueOnce(response(6))
    await syncNow()
    expect(syncBody(request.mock.calls[0][1]).since).toBe(0)
    expect(get('subscriptions', 'netflix')).toMatchObject({ name: 'Netflix', dirty: 0 })
    await syncNow()
    expect(syncBody(request.mock.calls[1][1]).since).toBe(6)
  })

  it('中途断网时保留后续批次，重试不重发已确认的记录', async () => {
    put('expenses', ...Array.from({ length: MAX_PUSH_ROWS + 1 }, (_, i) => row(`e${i}`)))
    request.mockResolvedValueOnce(response(6)).mockRejectedValueOnce(new OfflineError())
    await syncNow()
    expect(getPrefs().syncCursor).toBe(6)
    expect(get('expenses', 'e0')?.dirty).toBe(0)
    expect(get('expenses', `e${MAX_PUSH_ROWS}`)?.dirty).toBe(1)

    request.mockResolvedValueOnce(response(7))
    await syncNow()
    expect(syncBody(request.mock.calls[2][1])).toMatchObject({
      since: 6, changes: { expenses: [{ id: `e${MAX_PUSH_ROWS}` }] },
    })
    expect(get('expenses', `e${MAX_PUSH_ROWS}`)?.dirty).toBe(0)
  })

  it('连不上家里的 Mac（不在家）时不发同步请求，只更新待同步条数', async () => {
    put('expenses', row('e-away'))
    status.mockRejectedValueOnce(new OfflineError())
    await syncNow()
    expect(request).not.toHaveBeenCalled()
    expect(useSyncState()).toMatchObject({ phase: 'offline', pending: 1 })
    expect(get('expenses', 'e-away')?.dirty).toBe(1)
  })

  it('同步成功后记下时间，并把另一部手机照片的缩略图存到本机', async () => {
    put('photos', row('other-phone', { dirty: 0, uploaded: 1 }), row('gone', { dirty: 0, uploaded: 1, deleted: 1 }))
    request.mockResolvedValueOnce(response(6))
    fetchMock.mockImplementation(async () => new Response(new Blob(['jpeg']), { headers: { 'content-type': 'image/jpeg' } }))
    await syncNow()
    expect(useSyncState()).toMatchObject({ phase: 'idle', lastSyncAt: getPrefs().lastSyncAt })
    expect(getPrefs().lastSyncAt).toBeTypeOf('number')
    await vi.waitFor(() => expect(get('photos', 'other-phone')?.thumb).toBeInstanceOf(Blob))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/photos/other-phone?size=thumb')
    expect(get('photos', 'gone')?.thumb).toBeUndefined()
  })

  it('缩略图都存好之后不再翻照片表，拉到对方的新照片时再去取', async () => {
    request.mockResolvedValueOnce(response(6))
    await syncNow()
    await vi.waitFor(() => expect(getPrefs().thumbsPending).toBe(false))

    // 对方手机还没把照片传上来：先记着，下次同步再取
    fetchMock.mockImplementation(async () => new Response('{}', { status: 404 }))
    request.mockResolvedValueOnce(response(7, { changes: { photos: [row('new-photo', { deleted: 0 })] } }))
    await syncNow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(getPrefs().thumbsPending).toBe(true)

    fetchMock.mockImplementation(async () => new Response(new Blob(['jpeg']), { headers: { 'content-type': 'image/jpeg' } }))
    request.mockResolvedValueOnce(response(8))
    await syncNow()
    await vi.waitFor(() => expect(getPrefs().thumbsPending).toBe(false))
    expect(get('photos', 'new-photo')?.thumb).toBeInstanceOf(Blob)
  })

  it.each([{ serverId: 'restored', since: 3 }, { serverId: 'home', since: 0 }])(
    '识别恢复或旧库游标回退，使用 $serverId 从 $since 继续补传账目和本机照片',
    async ({ serverId, since }) => {
      const blob = new Blob(['jpeg'], { type: 'image/jpeg' })
      put('expenses', row('after-backup', { dirty: 0 }))
      put('photos',
        row('local-photo', { dirty: 0, uploaded: 1, blob, thumb: blob }),
        row('other-phone', { dirty: 0, uploaded: 1 }),
        row('deleted', { dirty: 0, deleted: 1, uploaded: 1, blob, thumb: blob }),
      )
      request.mockResolvedValueOnce(response(3, { serverId })).mockResolvedValueOnce(response(7, { serverId })).mockResolvedValueOnce({})
      await syncNow()
      expect(request).toHaveBeenCalledTimes(3)
      expect(syncBody(request.mock.calls[1][1])).toMatchObject({ since, serverId, changes: { expenses: [{ id: 'after-backup' }] } })
      expect(request.mock.calls[2][0]).toBe('/api/photos/local-photo')
      expect((request.mock.calls[2][1].body as FormData).get('thumb')).toBeInstanceOf(Blob)
      expect(get('photos', 'local-photo')?.uploaded).toBe(1)
    },
  )
})
