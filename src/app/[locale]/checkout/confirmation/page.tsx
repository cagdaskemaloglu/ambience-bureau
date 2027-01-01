import { Suspense } from 'react'
import { ConfirmationContent } from './ConfirmationContent'

export const metadata = {
  title: 'Order Confirmed',
  robots: { index: false },
}

export default function CheckoutConfirmationPage() {
  return (
    <Suspense fallback={null}>
      <ConfirmationContent />
    </Suspense>
  )
}