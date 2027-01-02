import { getLocalizedValue } from '@/lib/sanity'
import { Link } from '@/i18n/navigation'
import type { Product } from '@/types'

/**
 * Fiyatın altındaki "Bilmeniz gerekenler" listesi. Ölçü, ağırlık, kablo,
 * adaptör ve kutu içeriği Sanity'den gelir; BOŞ alanın satırı hiç yazılmaz
 * (tahmini değer ya da "belirtilmedi" yazılmaz). Teslimat, iade ve garanti
 * /shipping-returns ve garanti belgesiyle aynı kalmalıdır.
 */
export function ProductFacts({ product, locale }: { product: Product; locale: string }) {
  const tr = locale === 'tr'
  const num = (n: number) => n.toLocaleString(tr ? 'tr-TR' : 'en-US', { maximumFractionDigits: 2 })
  const smart = !!product.compatibility?.includes('app')
  const join = (parts: Array<string | number | false | null | undefined>) => parts.filter(Boolean).join(', ')

  const adapter = getLocalizedValue(product.powerAdapter, locale)
  const box = getLocalizedValue(product.boxContents, locale)

  const rows: Array<[label: string, value: string]> = [
    [
      tr ? 'Ölçü' : 'Size',
      join([
        product.heightCm && `${tr ? 'boy' : 'height'} ${num(product.heightCm)} cm`,
        product.diameterCm && `${tr ? 'çap' : 'diameter'} ${num(product.diameterCm)} cm`,
      ]).replace(/^./, (c) => c.toLocaleUpperCase(tr ? 'tr-TR' : 'en-US')),
    ],
    [tr ? 'Ağırlık' : 'Weight', product.netWeightKg ? `${num(product.netWeightKg)} kg` : ''],
    [
      tr ? 'Işık' : 'Light',
      [
        smart && (tr ? 'Renkli LED. Rengi, parlaklığı ve sahneyi siz seçersiniz.' : 'Colour LED. You choose the colour, brightness and scene.'),
        product.photonOutput,
      ]
        .filter(Boolean)
        .join(' '),
    ],
    [
      tr ? 'Kontrol' : 'Control',
      smart
        ? tr
          ? 'iPhone ve Android için ücretsiz Ambience Bureau uygulaması. Evinizde 2,4 GHz Wi-Fi olmalı.'
          : 'The free Ambience Bureau app for iPhone and Android. You need 2.4 GHz Wi-Fi at home.'
        : '',
    ],
    [
      tr ? 'Elektrik' : 'Power',
      join([product.cableLengthM && (tr ? `${num(product.cableLengthM)} m kablo` : `${num(product.cableLengthM)} m cable`), adapter]),
    ],
    [tr ? 'Kutuda' : 'In the box', box ?? ''],
    ...(product.specs ?? []).map((s): [string, string] => [s.key, s.value]),
    [
      tr ? 'Teslimat' : 'Delivery',
      tr
        ? 'Türkiye’nin her yerine ücretsiz. Ödemeden sonra 1–5 iş günü içinde kargoya verilir.'
        : 'Free, within Türkiye. Handed to the courier within 1–5 business days of payment.',
    ],
    [
      tr ? 'İade' : 'Returns',
      tr ? 'Teslimden sonra 15 gün içinde, gerekçe göstermeden.' : 'Within 15 days of delivery, no reason needed.',
    ],
    [
      tr ? 'Garanti' : 'Warranty',
      smart ? (tr ? '24 ay; elektronik kart ve LED’ler dahil.' : '24 months, including the electronics and LEDs.') : tr ? '24 ay.' : '24 months.',
    ],
  ]

  return (
    <section aria-labelledby="bilmeniz-gerekenler">
      <h2 id="bilmeniz-gerekenler" className="text-[17px] font-semibold tracking-[-0.01em] text-bureau-black">
        {tr ? 'Bilmeniz gerekenler' : 'What to know'}
      </h2>
      <dl className="mt-3 border-t border-bureau-rule">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="grid grid-cols-[88px_1fr] gap-4 border-b border-bureau-rule py-3 text-[14px] leading-relaxed sm:grid-cols-[120px_1fr]">
              <dt className="text-bureau-muted">{label}</dt>
              <dd className="text-bureau-ink">{value}</dd>
            </div>
          ))}
      </dl>
      <Link
        href="/shipping-returns"
        className="focus-bureau mt-3 inline-block py-1 text-[13px] text-bureau-muted underline decoration-bureau-rule underline-offset-4 hover:text-bureau-black"
      >
        {tr ? 'Teslimat ve iade koşullarının tamamı' : 'Full delivery and return terms'}
      </Link>
    </section>
  )
}
