// 全 App 共用一份的实时查询。
// 每个页面各查各的话，切页面时会先空白一下，列表里每一行还会各订阅一次；
// 放在模块里共用之后，查到的结果一直留着，本地数据变了再通知用到它的地方。
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'

export interface LiveStore<T> {
  /** 第一次查到结果时完成（启动时用来预先载入） */
  load: () => Promise<T>
  use: () => T | undefined
}

export function liveStore<T>(query: () => Promise<T>): LiveStore<T> {
  let value: T | undefined
  let first: Promise<T> | null = null
  const listeners = new Set<() => void>()

  const load = () => {
    first ??= new Promise<T>((resolve, reject) => {
      liveQuery(query).subscribe({
        next: (v) => {
          value = v
          resolve(v)
          for (const l of listeners) l()
        },
        error: (err) => {
          console.error('读取本地数据失败', err)
          reject(err)
        },
      })
    })
    return first
  }
  const subscribe = (cb: () => void) => {
    listeners.add(cb)
    load().catch(() => {})
    return () => {
      listeners.delete(cb)
    }
  }
  const get = () => value
  return { load, use: () => useSyncExternalStore(subscribe, get) }
}
