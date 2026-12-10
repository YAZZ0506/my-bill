// 生成 App 图标：pnpm icons
// 线条小猫和小狗并排，奶油色底。输出到 client/public。
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const out = (name) => fileURLToPath(new URL(`../client/public/${name}`, import.meta.url))
const INK = '#4A3B33'

const cat = `
  <path d="M14 31 L17 11 L29 21 Z" fill="#F4B183" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M50 31 L47 11 L35 21 Z" fill="#F4B183" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
  <ellipse cx="32" cy="38" rx="21" ry="17" fill="#FFFFFF" stroke="${INK}" stroke-width="2.4"/>
  <path d="M28.5 23 L29.5 27.5 M32 22.5 L32 27.5 M35.5 23 L34.5 27.5" stroke="#E9965F" stroke-width="2" stroke-linecap="round" fill="none"/>
  <path d="M20.5 37 Q23.5 33.5 26.5 37 M37.5 37 Q40.5 33.5 43.5 37" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M30.4 40.5 L33.6 40.5 L32 42.6 Z" fill="#F08A80"/>
  <path d="M28.5 44.5 Q30.3 46.5 32 44.2 Q33.7 46.5 35.5 44.5" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M5 39 L16 40.5 M5 44 L16 43 M59 39 L48 40.5 M59 44 L48 43" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
  <ellipse cx="19.5" cy="43.5" rx="3" ry="1.8" fill="#F4A3A0"/><ellipse cx="44.5" cy="43.5" rx="3" ry="1.8" fill="#F4A3A0"/>`

const dog = `
  <path d="M13 32 L15 13 Q16.5 9.5 20 12 L29 21 Z" fill="#F2B66D" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M51 32 L49 13 Q47.5 9.5 44 12 L35 21 Z" fill="#F2B66D" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
  <ellipse cx="32" cy="38" rx="21" ry="17" fill="#FCE3C0" stroke="${INK}" stroke-width="2.4"/>
  <ellipse cx="32" cy="44" rx="10" ry="7" fill="#FFFFFF"/>
  <circle cx="24" cy="36" r="2.3" fill="${INK}"/><circle cx="40" cy="36" r="2.3" fill="${INK}"/>
  <ellipse cx="32" cy="41.5" rx="2.8" ry="2" fill="${INK}"/>
  <path d="M28.5 45 Q30.3 47.2 32 45 Q33.7 47.2 35.5 45" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
  <ellipse cx="18.5" cy="43" rx="3.2" ry="2" fill="#F4A3A0"/><ellipse cx="45.5" cy="43" rx="3.2" ry="2" fill="#F4A3A0"/>`

/** pad：内容缩进比例（maskable 图标要留安全区） */
const icon = ({ rounded, pad }) => {
  const s = 1 - pad * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" ${rounded ? 'rx="28"' : ''} fill="#FFF8EE"/>
  <g transform="translate(${64 - 64 * s} ${64 - 64 * s}) scale(${s})">
    <g transform="translate(6 30) scale(0.95)">${cat}</g>
    <g transform="translate(62 30) scale(0.95)">${dog}</g>
    <path d="M26 104 Q64 116 102 104" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
  </g>
</svg>`
}

await writeFile(out('favicon.svg'), icon({ rounded: true, pad: 0 }))
const png = (svg, size, name) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(out(name))
await png(icon({ rounded: false, pad: 0.04 }), 180, 'apple-touch-icon.png')
await png(icon({ rounded: false, pad: 0.04 }), 192, 'pwa-192.png')
await png(icon({ rounded: false, pad: 0.04 }), 512, 'pwa-512.png')
await png(icon({ rounded: false, pad: 0.14 }), 512, 'pwa-maskable-512.png')
console.log('图标已生成到 client/public')
