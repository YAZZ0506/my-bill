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

/** 支付方式：信用卡、Apple Pay、现金……可以自己加，包括选图标 */
export interface PaymentMethod extends SyncFields {
  id: string
  name: string
  icon: string
  color: string
  /** 这张卡/这个账户是谁的；null 表示不区分（比如现金、两人共用） */
  ownerId: string | null
  /** 信用卡账单日（1–31，超过当月天数按月底算）；不是信用卡就是 null */
  statementDay: number | null
  sort: number
  hidden: 0 | 1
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
  /** 谁花的（成员 id） */
  spenderId: string
  /** 怎么付的（支付方式 id）；没选或者支付方式被删了是 null */
  methodId: string | null
  categoryId: string
  /** 消费日期 YYYY-MM-DD（手机本地日期） */
  date: string
  note: string
  createdBy: string | null
  /** 属于哪个每月订阅（自动记的，或者记的时候选了「每月」） */
  subscriptionId?: string | null
  /** 1：自动记的、还没有人改过（改过就是 0） */
  auto?: 0 | 1
}

/** 每月订阅：到了扣款日自动记一笔 */
export interface Subscription extends SyncFields {
  id: string
  /** 记账时写在备注里 */
  name: string
  /** 每次扣多少（原币最小单位） */
  amount: number
  currency: CurrencyCode
  /** 每月几号扣（1–31，超过当月天数按月底算） */
  day: number
  spenderId: string
  methodId: string | null
  categoryId: string
  /** 这天（含）之后的扣款日才自动记，更早的不补 */
  startDate: string
  /** 停掉的日期，从这天起不再记；null 表示还在扣 */
  stoppedAt: string | null
  createdBy: string | null
}

export interface Photo extends SyncFields {
  id: string
  expenseId: string
  /** 本机拍/选的照片才有；从另一部手机同步过来的照片按需从 Mac 读取 */
  blob?: Blob
  thumb?: Blob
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
  /** 停用的日期：从这天起不计入总资产，之前的走势不变（老数据可能没有） */
  archivedAt?: string | null
  note: string
}

export interface AssetSnapshot extends SyncFields {
  id: string
  accountId: string
  date: string
  /** 余额（最小单位整数） */
  balance: number
  fxRate: number
  /** 记的时候没网、用了旧汇率是 pending，联网后补上（老数据没有这个字段） */
  fxStatus?: FxStatus
  amountUsd: number
  note: string
}
