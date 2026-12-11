// 这部手机自己的偏好（不会同步给对方），存在 localStorage。
import type { CurrencyCode } from '@shared/types'
import type { WeekStart } from '@shared/dates'
import { useSyncExternalStore } from 'react'

export interface Prefs {
  /** 这部手机是谁的（成员 id） */
  me: string | null
  defaultCurrency: CurrencyCode
  /** 首页、统计、资产总额用哪个币种显示 */
  displayCurrency: CurrencyCode
  weekStart: WeekStart
  lastMethodId: string | null
  fxRefreshedAt: number | null
  /** 同步进度：上次拉到的版本号，以及对应的服务器 id */
  syncCursor: number
  syncServerId: string | null
  /** 上次和 Mac 同步成功的时间：不在家时也能看到账是哪天同步的 */
  lastSyncAt: number | null
}

const DEFAULTS: Prefs = {
  me: null,
  defaultCurrency: 'USD',
  displayCurrency: 'USD',
  weekStart: 1,
  lastMethodId: null,
  fxRefreshedAt: null,
  syncCursor: 0,
  syncServerId: null,
  lastSyncAt: null,
}

const KEY = 'miaowang.prefs'

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS
  } catch {
    return DEFAULTS
  }
}

let state = load()
const listeners = new Set<() => void>()

export const getPrefs = () => state

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  updatePrefs({ [key]: value })
}

export function setSyncCheckpoint(syncServerId: string, syncCursor: number): void {
  updatePrefs({ syncServerId, syncCursor })
}

function updatePrefs(patch: Partial<Prefs>): void {
  state = { ...state, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // 隐私模式下可能写不进去，忽略
  }
  for (const l of listeners) l()
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs)
}
