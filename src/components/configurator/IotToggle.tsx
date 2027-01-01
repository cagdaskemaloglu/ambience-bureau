'use client'

import { useId } from 'react'
import { useLocale } from 'next-intl'
import { formatPrice } from '@/lib/sanity'
import { useConfiguratorStore } from '@/lib/store/configurator'

/**
 * Akıllı (uygulama) / Standart (ampul + anahtar) seçimi. Akıllı seçili gelir;
 * iki seçeneğin toplam fiyatı da görünür ki fark müşteriden gizli kalmasın.
 *  - 'lg': gömülü stüdyonun solu · 'md': tahsis formu · 'sm': telefonda sahne
 *    üstü (yer dar: yalnızca seçili OLMAYANIN fiyatı yazar, seçilininki altta).
 */
export function IotToggle({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const locale = useLocale() === 'tr' ? 'tr' : 'en'
  const tr = locale === 'tr'
  const group = useId()
  const smart = useConfiguratorStore((s) => s.iotEnabled)
  const fee = useConfiguratorStore((s) => (tr ? s.hardwareFees.iotTRY : s.hardwareFees.iotUSD))
  const total = useConfiguratorStore((s) => s.getTotalPrice(locale))
  const setIotEnabled = useConfiguratorStore((s) => s.setIotEnabled)
  // Koleksiyon yüklenmeden ücret belli değil: yeri ayrılır, gösterilmez.
  const ready = useConfiguratorStore((s) => !!s.collectionKey)

  const standard = total - (smart ? fee : 0)
  const price = (n: number) => formatPrice(n, tr ? 'TRY' : 'USD', tr ? 'tr-TR' : 'en-US')
  const options = [
    {
      value: true,
      title: tr ? 'Akıllı' : 'Smart',
      price: price(standard + fee),
      text: tr ? 'Telefondan renk, sahne, uyku modu ve zamanlama.' : 'Colour, scenes, sleep mode and schedules from your phone.',
    },
    {
      value: false,
      title: tr ? 'Standart' : 'Standard',
      price: price(standard),
      text: tr ? 'Ampullü; anahtarla açılıp kapanır.' : 'Takes a bulb; on and off with a switch.',
    },
  ]
  const sm = size === 'sm'
  const lg = size === 'lg'

  return (
    <div
      role="radiogroup"
      aria-label={tr ? 'Lamba türü' : 'Lamp type'}
      className={`${ready ? '' : 'invisible '}${
        sm
          ? 'pointer-events-auto flex h-9 flex-shrink-0 items-stretch rounded-full border border-bureau-rule bg-bureau-white/80 p-0.5 backdrop-blur-[6px]'
          : 'grid grid-cols-2 gap-2'
      }`}
    >
      {options.map((o) => {
        const on = smart === o.value
        return (
          <label
            key={o.title}
            className={`relative cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-bureau-amber ${
              sm
                ? `flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 font-mono text-[10px] uppercase tracking-wider max-[359px]:px-1.5 max-[359px]:text-[9px] max-[359px]:tracking-normal ${on ? 'bg-bureau-amber text-white' : 'text-bureau-black'}`
                : `block border ${lg ? 'p-3.5 backdrop-blur-[4px]' : 'p-3'} ${
                    on ? 'border-bureau-amber bg-bureau-amber/10' : 'border-bureau-rule bg-bureau-white/70 hover:border-bureau-black'
                  }`
            }`}
          >
            <input type="radio" name={group} checked={on} onChange={() => setIotEnabled(o.value)} className="sr-only" />
            {sm ? (
              <>
                {o.title}
                {!on && <span className="normal-case tracking-normal">{o.price}</span>}
              </>
            ) : (
              <>
                <span className={`block font-semibold text-bureau-black ${lg ? 'text-[15px]' : 'text-[13px]'}`}>{o.title}</span>
                <span className={`mt-0.5 block font-mono tabular-nums ${lg ? 'text-[12px]' : 'text-[11px]'} ${on ? 'text-bureau-amber' : 'text-bureau-muted'}`}>
                  {o.price}
                </span>
                <span className={`mt-1.5 block leading-snug text-bureau-muted ${lg ? 'text-[12px]' : 'text-[11.5px]'}`}>{o.text}</span>
              </>
            )}
          </label>
        )
      })}
    </div>
  )
}
