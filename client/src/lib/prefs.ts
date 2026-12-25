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
  /** 汇率已经连续存下来的那一段日期，这段里随便哪天都能直接查，不用联网 */
  fxFrom: string | null
  fxTo: string | null
  /** 同步进度：上次拉到的版本号，以及对应的服务器 id */
  syncCursor: number
  syncServerId: string | null
  /** 上次同步时这个版本认识哪几类数据；新版本多了一类，就要从头再拉一遍，不然会漏掉 */
  syncKinds: string | null
  /** 上次和 Mac 同步成功的时间：不在家时也能看到账是哪天同步的 */
  lastSyncAt: number | null
  /** 可能还有照片的缩略图没存到这部手机上；都存好之后就不用每次同步都翻一遍照片 */
  thumbsPending: boolean
}

const DEFAULTS: Prefs = {
  me: null,
  defaultCurrency: 'USD',
  displayCurrency: 'USD',
  weekStart: 1,
  lastMethodId: null,
  fxRefreshedAt: null,
  fxFrom: null,
  fxTo: null,
  syncCursor: 0,
  syncServerId: null,
  syncKinds: null,
  lastSyncAt: null,
  thumbsPending: true,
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
  setPrefs({ [key]: value })
}

export function setSyncCheckpoint(syncServerId: string, syncCursor: number): void {
  setPrefs({ syncServerId, syncCursor })
}

export function setPrefs(patch: Partial<Prefs>): void {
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
