import type { Category, Member, PaymentMethod } from '@shared/types'

export const DEFAULT_MEMBERS: Pick<Member, 'id' | 'name' | 'avatar' | 'sort'>[] = [
  { id: 'm-miao', name: '喵喵', avatar: 'cat-orange', sort: 0 },
  { id: 'm-wang', name: '汪汪', avatar: 'dog-shiba', sort: 1 },
]

export const DEFAULT_METHODS: Omit<PaymentMethod, 'createdAt' | 'updatedAt' | 'deleted' | 'dirty' | 'demo' | 'hidden'>[] = [
  { id: 'pm-card-wang', name: '汪汪的信用卡', icon: 'credit-card', color: '#A9D4B2', ownerId: 'm-wang', statementDay: 5, sort: 0 },
  { id: 'pm-card-miao', name: '喵喵的信用卡', icon: 'credit-card', color: '#F4B6A6', ownerId: 'm-miao', statementDay: null, sort: 1 },
  { id: 'pm-applepay', name: 'Apple Pay', icon: 'apple', color: '#E3D8CC', ownerId: null, statementDay: null, sort: 2 },
  { id: 'pm-debit', name: '借记卡', icon: 'bank', color: '#BFD8EC', ownerId: null, statementDay: null, sort: 3 },
  { id: 'pm-cash', name: '现金', icon: 'cash', color: '#FFE29A', ownerId: null, statementDay: null, sort: 4 },
  { id: 'pm-alipay', name: '支付宝', icon: 'alipay', color: '#B5D4F4', ownerId: null, statementDay: null, sort: 5 },
  { id: 'pm-wechat', name: '微信支付', icon: 'wechat', color: '#C7E3C2', ownerId: null, statementDay: null, sort: 6 },
]

export const DEFAULT_CATEGORIES: Pick<Category, 'id' | 'name' | 'icon' | 'color' | 'sort'>[] = [
  { id: 'c-food', name: '吃饭买菜', icon: 'kitchen', color: '#F9D7B5', sort: 0 },
  { id: 'c-daily', name: '生活用品', icon: 'basket', color: '#BFD8EC', sort: 1 },
  { id: 'c-clothes', name: '衣服', icon: 'shirt', color: '#EBC3D9', sort: 2 },
  { id: 'c-snack', name: '零食', icon: 'cookie', color: '#FFE29A', sort: 3 },
  { id: 'c-transport', name: '交通', icon: 'car', color: '#C7E3C2', sort: 4 },
  { id: 'c-travel', name: '节假日旅行', icon: 'plane', color: '#D9CBEA', sort: 5 },
  { id: 'c-other', name: '其他', icon: 'dots', color: '#E3D8CC', sort: 6 },
]
