// 前后端共用的数据类型。金额一律用「最小货币单位」的整数存（美元/港币/人民币是分，日元是元）。

export type CurrencyCode = 'USD' | 'HKD' | 'CNY' | 'JPY'

export type AvatarId =
  | 'dog-shiba'
  | 'dog-corgi'
  | 'dog-choco'
  | 'cat-orange'
  | 'cat-tuxedo'
  | 'cat-blue'

/** base：本身就是美元；auto：按参考汇率自动换算；manual：手动改过；pending：离线时用了旧汇率，联网后会更新 */
export type FxStatus = 'base' | 'auto' | 'manual' | 'pending'

export interface SyncFields {
  createdAt: number
  updatedAt: number
  deleted: 0 | 1
  /** 本地改动还没同步到 Mac（后端接上之后用） */
  dirty: 0 | 1
  /** 演示数据，可以一键清掉 */
  demo?: 0 | 1
}

export interface Member extends SyncFields {
  id: string
  name: string
  avatar: AvatarId
  sort: number
}

export interface Bucket extends SyncFields {
  id: string
  /** 为空时按成员昵称自动生成，比如「喵喵花的」「喵喵刷汪汪的卡」 */
  name: string | null
  spenderId: string
  payerId: string
  /** 信用卡账单日（1–31，超过当月天数按月底算），只有刷卡类有 */
  statementDay: number | null
  sort: number
}

export interface Category extends SyncFields {
  id: string
  name: string
  icon: string
  color: string
  sort: number
  hidden: 0 | 1
}

export interface Expense extends SyncFields {
  id: string
  /** 原币金额（最小单位整数） */
  amount: number
  currency: CurrencyCode
  /** 1 美元兑多少原币 */
  fxRate: number
  /** 汇率对应的日期（欧洲央行工作日），美元为 null */
  fxDate: string | null
  fxStatus: FxStatus
  /** 换算后的美元金额（美分） */
  amountUsd: number
  bucketId: string
  categoryId: string
  /** 消费日期 YYYY-MM-DD（手机本地日期） */
  date: string
  note: string
  createdBy: string | null
}

export interface Photo extends SyncFields {
  id: string
  expenseId: string
  blob: Blob
  thumb: Blob
  width: number
  height: number
  size: number
  /** 拍摄时间（本地时间字符串 YYYY-MM-DD HH:mm） */
  takenAt: string | null
  lat: number | null
  lng: number | null
  sort: number
  uploaded: 0 | 1
}

export interface FxRate {
  /** `${date}|${currency}` */
  key: string
  date: string
  currency: CurrencyCode
  /** 1 美元兑多少该币种 */
  rate: number
  source: string
  fetchedAt: number
}

export type AssetType = 'bank' | 'broker' | 'retirement' | 'cash' | 'other'

export interface AssetAccount extends SyncFields {
  id: string
  name: string
  type: AssetType
  /** 成员 id；null 表示两人共同 */
  ownerId: string | null
  currency: CurrencyCode
  sort: number
  archived: 0 | 1
  note: string
}

export interface AssetSnapshot extends SyncFields {
  id: string
  accountId: string
  date: string
  /** 余额（最小单位整数） */
  balance: number
  fxRate: number
  amountUsd: number
  note: string
}
