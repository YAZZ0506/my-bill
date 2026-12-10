// 原创线条风小猫小狗。每个形象有自己的配色，也决定这个人在图表里的颜色。
import type { AvatarId } from '@shared/types'

export interface AvatarDef {
  kind: 'dog' | 'cat'
  label: string
  ear: string
  fur: string
  muzzle?: string
  stripe?: string
  cap?: string
  /** 图表里的颜色 */
  color: string
  /** 卡片底色 */
  tint: string
  /** 在浅色底上写字用的深色 */
  deep: string
}

export const AVATARS: Record<AvatarId, AvatarDef> = {
  'dog-shiba': { kind: 'dog', label: '柴犬', ear: '#F2B66D', fur: '#FCE3C0', muzzle: '#FFFFFF', color: '#F6CF7E', tint: '#FCEBC5', deep: '#7A4E0D' },
  'dog-corgi': { kind: 'dog', label: '柯基', ear: '#E58A55', fur: '#FFFFFF', muzzle: '#FFFFFF', color: '#F2A97E', tint: '#FBE1CF', deep: '#8A3F14' },
  'dog-choco': { kind: 'dog', label: '巧克力', ear: '#9C6B4E', fur: '#E8C9A9', muzzle: '#FFF4E6', color: '#D2AB88', tint: '#F3E3D3', deep: '#5E3A22' },
  'cat-orange': { kind: 'cat', label: '橘猫', ear: '#F4B183', fur: '#FFFFFF', stripe: '#E9965F', color: '#F4B6A6', tint: '#FBE3DA', deep: '#8E3B2C' },
  'cat-tuxedo': { kind: 'cat', label: '奶牛猫', ear: '#4A4542', fur: '#FFFFFF', cap: '#4A4542', color: '#BDB6D3', tint: '#E9E6F2', deep: '#46405E' },
  'cat-blue': { kind: 'cat', label: '蓝猫', ear: '#9AA8BA', fur: '#DCE2EA', color: '#A9C3DE', tint: '#E3EDF7', deep: '#2F4A66' },
}

export const AVATAR_IDS = Object.keys(AVATARS) as AvatarId[]

const INK = '#4A3B33'
const BLUSH = '#F4A3A0'

export type Mood = 'happy' | 'sleep'

interface Props {
  avatar: AvatarId
  size?: number
  mood?: Mood
  /** 叼着一张信用卡（颜色是卡主的颜色） */
  card?: string
  className?: string
  title?: string
}

export function Mascot({ avatar, size = 40, mood = 'happy', card, className, title }: Props) {
  const a = AVATARS[avatar] ?? AVATARS['cat-orange']
  const sleep = mood === 'sleep'
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      {a.kind === 'dog' ? <DogHead a={a} sleep={sleep} /> : <CatHead a={a} sleep={sleep} />}
      {card && (
        <g transform="rotate(-14 46 50)">
          <rect x="35" y="43" width="22" height="14" rx="2.5" fill={card} stroke={INK} strokeWidth="2" />
          <rect x="35" y="46.5" width="22" height="3" fill={INK} />
        </g>
      )}
      {sleep && (
        <g fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 8 h6 l-6 7 h6" />
          <path d="M57 1 h4 l-4 4.5 h4" />
        </g>
      )}
    </svg>
  )
}

function SleepyEyes() {
  return <path d="M20.5 36 Q23.5 39 26.5 36 M37.5 36 Q40.5 39 43.5 36" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
}

function DogHead({ a, sleep }: { a: AvatarDef; sleep: boolean }) {
  return (
    <g>
      <path d="M13 32 L15 13 Q16.5 9.5 20 12 L29 21 Z" fill={a.ear} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M51 32 L49 13 Q47.5 9.5 44 12 L35 21 Z" fill={a.ear} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <ellipse cx="32" cy="38" rx="21" ry="17" fill={a.fur} stroke={INK} strokeWidth="2.4" />
      <ellipse cx="32" cy="44" rx="10" ry="7" fill={a.muzzle ?? '#FFFFFF'} />
      {sleep ? (
        <SleepyEyes />
      ) : (
        <>
          <circle cx="24" cy="36" r="2.3" fill={INK} />
          <circle cx="40" cy="36" r="2.3" fill={INK} />
        </>
      )}
      <ellipse cx="32" cy="41.5" rx="2.8" ry="2" fill={INK} />
      <path d="M28.5 45 Q30.3 47.2 32 45 Q33.7 47.2 35.5 45" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="18.5" cy="43" rx="3.2" ry="2" fill={BLUSH} />
      <ellipse cx="45.5" cy="43" rx="3.2" ry="2" fill={BLUSH} />
    </g>
  )
}

function CatHead({ a, sleep }: { a: AvatarDef; sleep: boolean }) {
  return (
    <g>
      <path d="M14 31 L17 11 L29 21 Z" fill={a.ear} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M50 31 L47 11 L35 21 Z" fill={a.ear} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <ellipse cx="32" cy="38" rx="21" ry="17" fill={a.fur} stroke={INK} strokeWidth="2.4" />
      {a.cap && <path d="M14 34 Q16 22 32 21.5 Q48 22 50 34 Q42 29.5 32 31.5 Q22 29.5 14 34 Z" fill={a.cap} />}
      {a.stripe && (
        <path d="M28.5 23 L29.5 27.5 M32 22.5 L32 27.5 M35.5 23 L34.5 27.5" stroke={a.stripe} strokeWidth="2" strokeLinecap="round" fill="none" />
      )}
      {sleep ? (
        <SleepyEyes />
      ) : (
        <path d="M20.5 37 Q23.5 33.5 26.5 37 M37.5 37 Q40.5 33.5 43.5 37" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
      )}
      <path d="M30.4 40.5 L33.6 40.5 L32 42.6 Z" fill="#F08A80" />
      <path d="M28.5 44.5 Q30.3 46.5 32 44.2 Q33.7 46.5 35.5 44.5" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M5 39 L16 40.5 M5 44 L16 43 M59 39 L48 40.5 M59 44 L48 43" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx="19.5" cy="43.5" rx="3" ry="1.8" fill={BLUSH} />
      <ellipse cx="44.5" cy="43.5" rx="3" ry="1.8" fill={BLUSH} />
    </g>
  )
}
