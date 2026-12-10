import { IconPaw } from '@tabler/icons-react'
import { AVATARS, Mascot } from '@/components/Mascot'
import { useLookup } from '@/db/hooks'
import { setPref } from '@/lib/prefs'

/** 第一次打开：选这部手机是谁的 */
export default function WhoAmI() {
  const lk = useLookup()
  if (!lk) return null
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 pb-10">
      <div className="flex items-end">
        {lk.members.map((m, i) => (
          <Mascot key={m.id} avatar={m.avatar} size={88} title={m.name} className={i ? 'anim-bob -ml-3 [animation-delay:.6s]' : 'anim-bob'} />
        ))}
      </div>
      <h1 className="mt-4 flex items-center gap-1.5 text-[22px] font-semibold">
        <IconPaw size={24} />
        喵汪账本
      </h1>
      <p className="mt-1 text-[14px] text-mute">这部手机是谁的？</p>
      <div className="mt-6 grid w-full max-w-sm grid-cols-2 gap-3">
        {lk.members.map((m) => (
          <button
            type="button"
            key={m.id}
            onClick={() => setPref('me', m.id)}
            className="card press flex flex-col items-center py-5"
            style={{ background: AVATARS[m.avatar].tint }}
          >
            <Mascot avatar={m.avatar} size={60} />
            <span className="mt-2 text-[17px]">我是{m.name}</span>
          </button>
        ))}
      </div>
      <p className="mt-6 text-center text-[12px] text-faint">昵称和形象之后可以在「我的」里改</p>
    </div>
  )
}
