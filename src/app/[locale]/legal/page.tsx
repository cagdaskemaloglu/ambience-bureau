import type { Metadata } from 'next'
import { Link } from '@/i18n/navigation'

type PageProps = {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params
  const tr = locale === 'tr'
  return {
    title: tr ? 'Yasal — The Ambience Bureau' : 'Legal — The Ambience Bureau',
    description: tr
      ? 'Satıcı bilgileri, teslimat ve iade şartları, mesafeli satış sözleşmesi, gizlilik politikası ve kullanım koşulları.'
      : 'Seller information, shipping & returns, distance sales agreement, privacy policy and terms of use.',
    alternates: {
      canonical: `/${locale}/legal`,
      languages: { tr: '/tr/legal', en: '/en/legal' },
    },
  }
}

/**
 * Yasal dizin: footer'daki tek "Yasal" bağlantısının açtığı sayfa. Satıcı
 * bilgileri (Elektronik Ticaret yönetmeliği: kolay ve sürekli ulaşılabilir)
 * ve tüm yasal metinlere bağlantılar burada toplanır.
 */
export default async function LegalIndexPage({ params }: PageProps) {
  const { locale } = await params
  const tr = locale === 'tr'

  const docs = [
    {
      href: '/shipping-returns',
      title: tr ? 'Teslimat ve İade' : 'Shipping & Returns',
      text: tr ? 'Teslimat süreleri, kargo koşulları, iade ve cayma hakkı.' : 'Delivery times, shipping terms, returns and withdrawal.',
    },
    {
      href: '/distance-sales-agreement',
      title: tr ? 'Mesafeli Satış Sözleşmesi' : 'Distance Sales Agreement',
      text: tr ? 'Siparişlerde taraflar, ödeme, teslimat ve uyuşmazlık hükümleri.' : 'Parties, payment, delivery and dispute terms for orders.',
    },
    {
      href: '/privacy-policy',
      title: tr ? 'Gizlilik Politikası' : 'Privacy Policy',
      text: tr ? 'Hangi verilerin nasıl işlendiği ve saklandığı.' : 'What data is processed and how it is stored.',
    },
    {
      href: '/terms-of-use',
      title: tr ? 'Kullanım Koşulları' : 'Terms of Use',
      text: tr ? 'Site ve uygulamanın kullanım şartları.' : 'Terms for using the site and the app.',
    },
  ]

  const seller = [
    [tr ? 'Satıcı' : 'Seller', 'The Ambience Bureau'],
    [tr ? 'Adres' : 'Address', 'Merkez Mahallesi, 52.030 Sokak, No:21 A, C Blok, No:8, Mezitli/Mersin, Türkiye'],
    [tr ? 'Vergi Numarası' : 'Tax ID', '5440804782'],
    [tr ? 'E-posta' : 'Email', 'contact@ambiencebureau.com'],
  ]

  return (
    <>
      <div className="border-b border-bureau-black px-6 py-3.5 font-mono text-[11px] text-bureau-muted sm:px-10">
        {tr ? 'BELGE: YSL-000 · YASAL DİZİN' : 'DOCUMENT: LGL-000 · LEGAL INDEX'}
      </div>

      <div className="mx-auto max-w-3xl px-6 py-12 sm:px-10">
        <div className="label-mono mb-2">{tr ? 'Yasal' : 'Legal'}</div>
        <h1 className="mb-10 text-[30px] font-light uppercase tracking-wide">{tr ? 'Yasal Bilgiler' : 'Legal Information'}</h1>

        <section className="mb-12">
          <h2 className="mb-4 font-mono text-[11px] uppercase tracking-widest text-bureau-muted">
            {tr ? 'Satıcı Bilgileri' : 'Seller Information'}
          </h2>
          <dl className="border-t border-bureau-black">
            {seller.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[140px_1fr] gap-4 border-b border-bureau-rule py-2.5 font-mono text-[12px]">
                <dt className="text-[10px] uppercase tracking-wider text-bureau-subtle">{k}</dt>
                <dd className="text-bureau-black">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h2 className="mb-4 font-mono text-[11px] uppercase tracking-widest text-bureau-muted">
            {tr ? 'Yasal Metinler' : 'Legal Documents'}
          </h2>
          <ul className="border-t border-bureau-black">
            {docs.map((d) => (
              <li key={d.href} className="border-b border-bureau-rule">
                <Link href={d.href} className="focus-bureau group flex items-center justify-between gap-4 py-4 no-underline">
                  <span>
                    <span className="block text-[16px] font-semibold tracking-[-0.01em] text-bureau-black group-hover:text-bureau-amber">{d.title}</span>
                    <span className="mt-0.5 block text-[13px] text-bureau-muted">{d.text}</span>
                  </span>
                  <span aria-hidden="true" className="font-mono text-[14px] text-bureau-subtle group-hover:text-bureau-amber">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
