// 服务端配置：从环境变量读取，项目根目录下的 .env 会自动加载（.env 不进 git）。
import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'

export interface Config {
  port: number
  host: string
  /** 数据目录：数据库和照片都在这里 */
  dataDir: string
  backupDir: string
  /** 家庭口令；为空表示不设防（只在网络层已经限制访问时这样用） */
  accessCode: string
  /** 是否信任反向代理/隧道传来的 X-Forwarded-For / X-Forwarded-Proto */
  trustProxy: boolean
  tlsCert: string | null
  tlsKey: string | null
  /** 前端构建产物 */
  staticDir: string
}

const ROOT = resolve(import.meta.dirname, '..')

const abs = (p: string) => (isAbsolute(p) ? p : resolve(ROOT, p))

export function loadEnvFile(path = resolve(ROOT, '.env')): void {
  if (existsSync(path)) process.loadEnvFile(path)
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const host = env.HOST || '127.0.0.1'
  const dataDir = abs(env.DATA_DIR || 'data')
  const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1'
  return {
    port: Number(env.PORT || 5200),
    host,
    dataDir,
    backupDir: abs(env.BACKUP_DIR || resolve(dataDir, 'backups')),
    accessCode: (env.ACCESS_CODE ?? '').trim(),
    // 只监听本机时，能连进来的只有本机的隧道/反向代理，可以信任它转发的头
    trustProxy: env.TRUST_PROXY ? env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true' : loopback,
    tlsCert: env.TLS_CERT ? abs(env.TLS_CERT) : null,
    tlsKey: env.TLS_KEY ? abs(env.TLS_KEY) : null,
    staticDir: abs(env.STATIC_DIR || 'dist/client'),
  }
}
