import { IconLock } from '@tabler/icons-react'
import { type FormEvent, useState } from 'react'
import { Mascot } from '@/components/Mascot'
import { OfflineError, unlock } from '@/lib/api'
import { markUnlocked, startSync } from '@/lib/sync'

/** 设备的名字，方便在「已连接的设备」里认出来 */
function guessDeviceName(): string {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android 手机'
  if (/Macintosh/.test(ua)) return 'Mac 浏览器'
  return '浏览器'
}

/** 第一次连上家里的 Mac：输一次家庭口令 */
export default function Unlock({ onFirstConnect }: { onFirstConnect: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim()) {
      setError('输入家庭口令')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await unlock(code, guessDeviceName())
      markUnlocked()
      startSync({ onFirstConnect })
    } catch (err) {
      if (err instanceof OfflineError) setError('连不上家里的 Mac：手机要连着家里的 Wi-Fi')
      else setError(err instanceof Error ? err.message : '连不上家里的 Mac')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex min-h-dvh flex-col items-center justify-center px-6 pb-16">
      <div className="flex items-end">
        <Mascot avatar="cat-orange" size={76} mood="sleep" className="anim-bob" />
        <Mascot avatar="dog-shiba" size={76} mood="sleep" className="anim-bob -ml-3 [animation-delay:.6s]" />
      </div>
      <h1 className="mt-4 flex items-center gap-1.5 text-[20px] font-semibold">
        <IconLock size={22} />
        输入家庭口令
      </h1>
      <p className="mt-1 text-center text-[13px] text-mute">这部手机只需要输一次</p>
      <input
        className="field mt-6 max-w-xs text-center text-[18px] tracking-widest"
        type="password"
        autoComplete="current-password"
        autoFocus
        value={code}
        onChange={(e) => {
          setCode(e.target.value)
          setError(null)
        }}
        aria-label="家庭口令"
      />
      <div className="mt-2 h-5 text-[13px] text-bad">{error}</div>
      <button type="submit" disabled={busy} className="press mt-2 w-full max-w-xs rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold disabled:opacity-60">
        {busy ? '正在连接…' : '进入账本'}
      </button>
      <p className="mt-6 text-center text-[12px] text-faint">口令写在家里 Mac 的 .env 文件里（ACCESS_CODE）</p>
    </form>
  )
}
