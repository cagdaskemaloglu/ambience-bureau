'use client'

import { OrderWorkshop } from '@/components/order/OrderWorkshop'
import type { OrderLamp } from '@/components/order/useOrderProgress'

/** Büro sayfasındaki atölye turu (sipariş bağımsız, istasyonlar sırayla). */
export function WorkshopTour({ locale, lamp }: { locale: 'tr' | 'en'; lamp: OrderLamp | null }) {
  return <OrderWorkshop orderNumber={null} locale={locale} tour={{ lamp }} />
}
