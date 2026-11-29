'use client'

import { useLocale } from 'next-intl'
import { Link } from '@/i18n/navigation'

const APP_STORE_URL = 'https://apps.apple.com/tr/app/ambience-bureau/id6794577754'

export function Footer({ className }: { className?: string }) {
  const locale = useLocale()
  const tr = locale === 'tr'

  const links = [
    { href: '/control-protocol', label: tr ? 'Kontrol Protokolü' : 'Control Protocol' },
    { href: '/archive', label: tr ? 'Arşiv' : 'Archive' },
    { href: '/bureau', label: tr ? 'Büro' : 'Bureau' },
    { href: '/legal', label: tr ? 'Yasal' : 'Legal' },
  ]

  return (
    // Arka plan yok, tek satır: footer ilk ekranın (header + sahne + footer)
    // parçası; sahneye daha çok yer kalsın diye kısa tutulur. Yasal metinler
    // tek "Yasal" sayfasında; başvuru bağlantıları Büro sayfasında.
    <footer className={`mt-auto flex-shrink-0 bg-transparent ${className ?? ''} border-t border-bureau-line-header dark:border-[rgb(var(--bureau-line-header))]`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-5 sm:px-10 sm:py-2.5">
        <span className="flex flex-wrap items-baseline gap-x-1.5 font-mono text-[10px] uppercase tracking-widest text-bureau-subtle">
          <span>© 2026</span>
          <span className="font-sans text-base font-black tracking-[0.12em] text-bureau-black sm:text-lg">THE AMBIENCE BUREAU.</span>
          <span className="max-lg:hidden">{tr ? 'Tüm hakları saklıdır.' : 'All rights reserved.'}</span>
        </span>

        <div className="flex items-center gap-2">
          <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" aria-label="App Store" className="block transition-opacity hover:opacity-80">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/badges/app-store.svg" alt="Download on the App Store" width={96} height={32} className="h-8 w-auto" />
          </a>
          {/* Play Store — henüz yayınlanmadı: tıklanınca bir yere gitmez (yer tutucu). */}
          <button type="button" aria-label="Google Play" className="block cursor-default p-0 transition-opacity hover:opacity-80">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/badges/google-play.svg" alt="Get it on Google Play" width={108} height={32} className="h-8 w-auto" />
          </button>
        </div>

        <nav aria-label={tr ? 'Alt menü' : 'Footer'} className="flex flex-wrap items-center gap-x-6 gap-y-2 max-sm:w-full">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="focus-bureau py-0.5 font-mono text-[10px] uppercase tracking-widest text-bureau-subtle no-underline hover:text-bureau-black"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  )
}
