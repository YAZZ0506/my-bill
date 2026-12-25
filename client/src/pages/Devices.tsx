import { IconDeviceMobile } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { useCallback, useEffect, useState } from 'react'
import { showToast } from '@/components/Toast'
import { Empty, PageHeader } from '@/components/ui'
import { type DeviceInfo, listDevices, revokeDevice } from '@/lib/api'

/** 输过家庭口令的设备；手机丢了可以在这里踢掉 */
export default function Devices() {
  const [devices, setDevices] = useState<DeviceInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setDevices(await listDevices())
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : '连不上家里的 Mac')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const revoke = async (d: DeviceInfo) => {
    if (!window.confirm(`让「${d.name}」退出？它要重新输口令才能再连上。`)) return
    try {
      await revokeDevice(d.id)
      showToast('已退出')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '没退出成功，稍后再试')
    }
    void load()
  }

  return (
    <div className="pb-8">
      <PageHeader title="已连接的设备" back="/me" />
      {error && (
        <Empty avatar="dog-shiba" title="连不上家里的 Mac">
          回家连上 Wi-Fi 后再来看
        </Empty>
      )}
      {devices && (
        <div className="card overflow-hidden">
          {devices.map((d) => (
            <div key={d.id} className="row-dash flex items-center gap-3 px-4 py-3">
              <IconDeviceMobile size={22} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px]">
                  {d.name || '未命名设备'}
                  {d.current && <span className="ml-1.5 text-[12px] text-mute">（这部）</span>}
                </div>
                <div className="text-[12px] text-mute">
                  {dayjs(d.createdAt).format('YYYY/M/D')} 连上 · 最近 {dayjs(d.lastSeenAt).format('M/D HH:mm')}
                </div>
              </div>
              {!d.current && (
                <button type="button" className="chip press text-bad" onClick={() => revoke(d)}>
                  退出
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 px-1 text-[12px] leading-relaxed text-mute">改了 Mac 上的家庭口令（.env 里的 ACCESS_CODE）并重启服务后，所有设备都要重新输一次。</p>
    </div>
  )
}
