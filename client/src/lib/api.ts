// 和家里 Mac 上的服务通信。页面和接口在同一个地址下，所以都用相对路径。
// Mac 只在家里的局域网能连上，出门时连不上是正常情况。

/** 服务器要求先输家庭口令 */
export class LockedError extends Error {}
/** 连不上家里的 Mac（不在家、Mac 关机，或者开发时没开后端） */
export class OfflineError extends Error {}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: init.body && !(init.body instanceof FormData) ? { 'content-type': 'application/json', ...init.headers } : init.headers,
      signal: init.signal ?? AbortSignal.timeout(20_000),
    })
  } catch {
    throw new OfflineError('连不上家里的 Mac，回家连上 Wi-Fi 再试')
  }
  if (res.status === 401) {
    // 输口令接口的 401 是「口令不对」，其他接口的 401 是「还没输过口令」
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    if (path === '/api/unlock') throw new Error(body?.error ?? '口令不对')
    throw new LockedError('需要家庭口令')
  }
  const isJson = res.headers.get('content-type')?.includes('application/json')
  // 开发时没开后端，或者网关返回了别的页面：都当作连不上
  if (!isJson) throw new OfflineError(`服务器没有响应（${res.status}）`)
  const body = (await res.json()) as T & { error?: string }
  if (!res.ok) throw new Error(body.error ?? `请求失败（${res.status}）`)
  return body
}

export interface ServerStatus {
  version: string
  serverId: string
  protected: boolean
  unlocked: boolean
}

export const getStatus = () => api<ServerStatus>('/api/status', { signal: AbortSignal.timeout(4000) })

export const unlock = (code: string, name: string) => api<{ ok: true }>('/api/unlock', { method: 'POST', body: JSON.stringify({ code, name }) })

export interface DeviceInfo {
  id: string
  name: string
  createdAt: number
  lastSeenAt: number
  current: boolean
}

export const listDevices = () => api<DeviceInfo[]>('/api/devices')
export const revokeDevice = (id: string) => api<{ ok: true }>(`/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const backupNow = () => api<{ ok: true; at: number }>('/api/backup', { method: 'POST' })
export const lastBackup = () => api<{ lastBackupAt: number | null }>('/api/backup')

export const photoUrl = (id: string, size: 'full' | 'thumb') => `/api/photos/${encodeURIComponent(id)}${size === 'thumb' ? '?size=thumb' : ''}`
