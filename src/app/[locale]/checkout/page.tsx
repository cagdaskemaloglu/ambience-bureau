'use client'

import { useTranslations } from 'next-intl'
import { CheckoutForm } from '@/components/checkout/CheckoutForm'

export default function CheckoutPage() {
  const t = useTranslations('checkout')

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-10 lg:py-12">
      <div className="mb-8 lg:mb-10">
        <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-bureau-subtle">Form 220-D</div>
        <h1 className="text-[24px] font-light tracking-wide text-bureau-black sm:text-[28px]">{t('title')}</h1>
      </div>

      <CheckoutForm />
    </div>
  )
}
