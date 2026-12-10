import {
  IconBabyCarriage,
  IconBasket,
  IconBeer,
  IconBolt,
  IconBook,
  IconBuildingBank,
  IconCar,
  IconChartLine,
  IconCoffee,
  IconCoin,
  IconCookie,
  IconDeviceGamepad2,
  IconDeviceMobile,
  IconDots,
  IconGasStation,
  IconGift,
  IconHeart,
  IconHome,
  IconMovie,
  IconPaw,
  IconPigMoney,
  IconPill,
  IconPlane,
  IconPlant,
  IconScissors,
  IconShirt,
  IconShoppingBag,
  IconTicket,
  IconToolsKitchen2,
  IconTrain,
  IconWallet,
  IconWifi,
  type Icon,
} from '@tabler/icons-react'
import type { AssetType } from '@shared/types'

/** 分类可选的图标（Tabler Icons，MIT 协议） */
export const CATEGORY_ICONS: Record<string, Icon> = {
  kitchen: IconToolsKitchen2,
  basket: IconBasket,
  shirt: IconShirt,
  cookie: IconCookie,
  car: IconCar,
  plane: IconPlane,
  dots: IconDots,
  coffee: IconCoffee,
  beer: IconBeer,
  bag: IconShoppingBag,
  home: IconHome,
  bolt: IconBolt,
  wifi: IconWifi,
  phone: IconDeviceMobile,
  gas: IconGasStation,
  train: IconTrain,
  pill: IconPill,
  paw: IconPaw,
  gift: IconGift,
  heart: IconHeart,
  movie: IconMovie,
  game: IconDeviceGamepad2,
  ticket: IconTicket,
  book: IconBook,
  baby: IconBabyCarriage,
  plant: IconPlant,
  scissors: IconScissors,
}

export const CATEGORY_COLORS = [
  '#F9D7B5',
  '#BFD8EC',
  '#EBC3D9',
  '#FFE29A',
  '#C7E3C2',
  '#D9CBEA',
  '#E3D8CC',
  '#F7C1C1',
  '#B8E0D2',
  '#FFD6A5',
  '#D7E3FC',
  '#F1E4B3',
]

export function categoryIcon(key: string): Icon {
  return CATEGORY_ICONS[key] ?? IconDots
}

export const ASSET_TYPES: Record<AssetType, { name: string; icon: Icon; color: string }> = {
  bank: { name: '银行', icon: IconBuildingBank, color: '#BFD8EC' },
  broker: { name: '证券', icon: IconChartLine, color: '#F9D7B5' },
  retirement: { name: '退休账户', icon: IconPigMoney, color: '#EBC3D9' },
  cash: { name: '现金', icon: IconWallet, color: '#C7E3C2' },
  other: { name: '其他', icon: IconCoin, color: '#E3D8CC' },
}

export const ASSET_TYPE_ORDER: AssetType[] = ['bank', 'broker', 'retirement', 'cash', 'other']
