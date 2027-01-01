'use client'

import { useTranslations, useLocale } from 'next-intl'
import { usePathname } from '@/i18n/navigation'
import { Link } from '@/i18n/navigation'
import { useRouter } from '@/i18n/navigation'
import { useEffect, useRef, useState } from 'react'
import { useCartStore } from '@/lib/store/cart'
import Image from 'next/image'
import { getLocalizedValue } from '@/lib/sanity'
import { getCurrentUser, signOut } from '@/lib/supabase/auth'
import { HeaderStickman } from './HeaderStickman'
import type { Collection } from '@/types'

// Header sade: anasayfa bölüm linkleri, Özel Tahsis düğmesi ve Kontrol
// Protokolü linki KALDIRILDI (menü ilk ekranın altında; Özel Tahsis ilk
// ekrandaki "Kendi lambanı tasarla"da; Protokol footer'da rozetlerin üstünde).

const NAV_ITEMS = [
  { href: '/control-protocol' as const, labelKey: 'controlProtocol', isCTA: false },
  { href: '/bureau' as const, labelKey: 'bureau', isCTA: false },
  { href: '/archive' as const, labelKey: 'archive', isCTA: false },
] as const

const ACCOUNT_TABS = [
  { href: '/account' as const, labelTr: 'Durum', labelEn: 'Status' },
  { href: '/account?tab=orders' as const, labelTr: 'Siparişlerim', labelEn: 'My Orders' },
  { href: '/account?tab=archive' as const, labelTr: 'Ürün Arşivi', labelEn: 'Object Archive' },
  { href: '/account?tab=credits' as const, labelTr: 'Kredi Geçmişi', labelEn: 'Credit Log' },
] as const

export function Header({ collections = [] }: { collections?: Collection[] }) {
  const t = useTranslations('nav')
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const cartCount = useCartStore((state) => state.getCount())
  const openCart = useCartStore((state) => state.openDrawer)

  const [mounted, setMounted] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountDropdownOpen, setAccountDropdownOpen] = useState(false)
  const [accountMobileSubOpen, setAccountMobileSubOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [user, setUser] = useState<any>(null)
  const accountDropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMounted(true)
    // İlk yüklemede user'ı al
    import('@/lib/supabase/client').then(({ createSupabaseClient }) => {
      const supabase = createSupabaseClient()
      // Mevcut session
      supabase.auth.getUser().then(({ data }) => setUser(data.user))
      // Auth değişikliklerini dinle — login/logout anında güncelle
      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
        setUser(session?.user ?? null)
        // Oturum hangi yoldan kapanırsa kapansın (buton, token süresi
        // dolması, başka bir sekme vb.) sepetin temizlendiğinden emin ol —
        // signOut() içindeki temizlemeden bağımsız, ikinci bir güvence.
        if (_event === 'SIGNED_OUT') {
          useCartStore.getState().clearCart()
        }
      })
      return () => subscription.unsubscribe()
    })
  }, [])
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [menuOpen])

  // Sicilim dropdown dışına tıklanınca kapat
  useEffect(() => {
    function handleClickOutsideAccount(e: MouseEvent) {
      if (accountDropdownRef.current && !accountDropdownRef.current.contains(e.target as Node)) {
        setAccountDropdownOpen(false)
      }
    }
    if (accountDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutsideAccount)
      return () => document.removeEventListener('mousedown', handleClickOutsideAccount)
    }
  }, [accountDropdownOpen])

  const displayCount = mounted ? cartCount : 0
  const otherLocale = locale === 'tr' ? 'en' : 'tr'

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await signOut()
      setAccountDropdownOpen(false)
      setAccountMobileSubOpen(false)
      setMenuOpen(false)
      router.push('/')
      router.refresh()
    } finally {
      setSigningOut(false)
    }
  }

  function switchLocale() {
    router.replace(pathname, { locale: otherLocale })
    setMenuOpen(false)
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/')
  const isHome = pathname === '/'
  return (
    <>
      <header
        className={`relative z-40 flex-shrink-0 border-b bg-bureau-white ${
          // Anasayfada header 3B sahnenin parçası gibi: çizgi yok, zemin sahneyle aynı.
          isHome ? 'home-header border-transparent' : 'border-bureau-fixed-black dark:border-[rgb(var(--bureau-line-header))]'
        }`}
      >
        <div className="relative z-10 flex items-center justify-between px-5 py-4 sm:px-10 sm:pb-5 sm:pt-7 sm:items-start">

          {/* Brand — şimdilik sadece metin, logo görseli kullanılmıyor */}
          <Link
            href="/"
            data-stickman-anchor="brand"
            className="group no-underline flex shrink-0 items-center gap-3 lg:mr-8"
            onClick={() => setMenuOpen(false)}
          >
            <div
              className="brand-glow-text whitespace-nowrap text-[15px] font-black tracking-[0.08em] uppercase min-[400px]:text-lg min-[400px]:tracking-[0.12em] sm:text-xl"
              style={{ paddingLeft: '0.65em' }}
            >
              THE AMBIENCE <span data-stickman-anchor="bureau-word">BUREAU</span>
            </div>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden min-w-0 items-center gap-4 mt-1 lg:flex min-[1800px]:gap-8">
            {NAV_ITEMS.map(({ href, labelKey }) => {
              // Büro ve Arşiv linkleri menüden KALDIRILDI (artık Footer'da).
              // Ancak HeaderStickman animasyonu bu iki yazının konumunu
              // referans alıyor (lambalar/masa) — bu yüzden aynı yerde,
              // GÖRÜNMEZ birer yer tutucu bırakıyoruz.
              // Kontrol Protokolü linki footer'a taşındı (rozetlerin üstünde).
              if (href === '/control-protocol') return null
              if (href === '/bureau' || href === '/archive') {
                return (
                  <span
                    key={href}
                    aria-hidden="true"
                    data-stickman-anchor={href === '/bureau' ? 'buro' : 'arsiv'}
                    className="pointer-events-none invisible select-none font-nav text-[12px] font-semibold uppercase tracking-wider"
                  >
                    {t(labelKey)}
                  </span>
                )
              }
              return (
              <Link
                key={href}
                href={href}
                aria-current={isActive(href) ? 'page' : undefined}
                className={`
                  nav-underline focus-bureau whitespace-nowrap py-2 font-nav text-[12px] tracking-wider uppercase no-underline
                  transition-opacity duration-150
                  ${isActive(href) ? 'text-bureau-black font-bold' : 'text-bureau-black font-semibold opacity-70 hover:opacity-100'}
                `}
              >
                {labelKey === 'controlProtocol' ? (
                  <>
                    <span className="min-[1800px]:hidden">{locale === 'tr' ? 'Protokol' : 'Protocol'}</span>
                    <span className="hidden min-[1800px]:inline">{t(labelKey)}</span>
                  </>
                ) : (
                  t(labelKey)
                )}
              </Link>
              )
            })}
          </nav>

          {/* Desktop right */}
          <div data-stickman-anchor="nav-end" className="hidden shrink-0 items-center gap-3 mt-1 whitespace-nowrap lg:ml-6 lg:flex min-[1800px]:gap-6">
            <button
              onClick={switchLocale}
              className="font-nav text-[11px] tracking-wider uppercase text-bureau-muted hover:text-bureau-black transition-colors"
              aria-label={`TR / EN: ${locale === 'tr' ? 'dili değiştir' : 'switch language'}`}
            >
              <span className={locale === 'tr' ? 'text-bureau-black font-semibold' : 'opacity-50'}>TR</span>
              <span className="mx-1 opacity-30">/</span>
              <span className={locale === 'en' ? 'text-bureau-black font-semibold' : 'opacity-50'}>EN</span>
            </button>
            {user ? (
              <div ref={accountDropdownRef} className="relative flex items-stretch">
                <div className="flex items-center gap-1">
                  <Link
                    href="/account"
                    className="font-nav text-[11px] tracking-wider uppercase text-bureau-muted hover:text-bureau-black transition-colors no-underline"
                  >
                    {locale === 'tr' ? 'Sicilim' : 'My Registry'}
                  </Link>
                  <button
                    onClick={() => setAccountDropdownOpen((v) => !v)}
                    aria-label={locale === 'tr' ? 'Sicil menüsünü göster' : 'Show registry menu'}
                    aria-expanded={accountDropdownOpen}
                    className="flex items-center text-bureau-muted hover:text-bureau-black transition-colors"
                  >
                    <svg
                      width="9"
                      height="6"
                      viewBox="0 0 9 6"
                      fill="none"
                      className={`transition-transform duration-150 ${accountDropdownOpen ? 'rotate-180' : ''}`}
                    >
                      <path d="M1 1L4.5 5L8 1" stroke="currentColor" strokeWidth="1.3" />
                    </svg>
                  </button>
                </div>

                {accountDropdownOpen && (
                  <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-[220px] border border-bureau-black bg-bureau-white shadow-lg">
                    {ACCOUNT_TABS.map((tab) => (
                      <Link
                        key={tab.href}
                        href={tab.href}
                        onClick={() => setAccountDropdownOpen(false)}
                        className="block w-full px-3.5 py-2 text-left font-nav text-[12px] uppercase tracking-wide text-bureau-black no-underline transition-colors hover:bg-bureau-surface hover:text-bureau-amber"
                      >
                        {locale === 'tr' ? tab.labelTr : tab.labelEn}
                      </Link>
                    ))}
                    <button
                      onClick={handleSignOut}
                      disabled={signingOut}
                      className="block w-full border-t border-bureau-rule px-3.5 py-2 text-left font-nav text-[12px] uppercase tracking-wide text-red-600 transition-colors hover:bg-bureau-surface disabled:opacity-50"
                    >
                      {signingOut ? '...' : (locale === 'tr' ? 'Çıkış Yap' : 'Sign Out')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <Link
                  href="/auth/login"
                  className="font-nav text-[11px] tracking-wider uppercase text-bureau-muted hover:text-bureau-black transition-colors no-underline"
                >
                  {locale === 'tr' ? 'Giriş' : 'Sign In'}
                </Link>
                <Link
                  href="/auth/signup"
                  className="border border-bureau-black px-2.5 py-1 font-nav text-[11px] font-semibold tracking-wider uppercase text-bureau-black transition-colors hover:bg-bureau-black hover:text-bureau-white no-underline"
                >
                  {locale === 'tr' ? 'Kayıt Ol' : 'Register'}
                </Link>
              </div>
            )}
            {/* Sepet ayrı sayfada değil, header'dan açılan panelde (CartDrawer). */}
            <button
              type="button"
              onClick={openCart}
              className="focus-bureau border-l border-bureau-black pl-4 font-nav min-[1800px]:pl-6 text-[12px] tracking-wider uppercase text-bureau-black transition-colors hover:text-bureau-amber"
            >
              {locale === 'tr' ? 'Sepet' : 'Cart'} ({String(displayCount).padStart(2, '0')})
            </button>
          </div>

          {/* Mobile right: cart + hamburger */}
          <div className="flex flex-shrink-0 items-center gap-3 lg:hidden">
            <button
              type="button"
              className="whitespace-nowrap font-nav text-[12px] tracking-wider uppercase text-bureau-black"
              onClick={() => {
                setMenuOpen(false)
                openCart()
              }}
            >
              {/* Dar telefonda yalnızca sayı: logo ile çakışmasın. */}
              <span className="hidden min-[420px]:inline">{locale === 'tr' ? 'Sepet ' : 'Cart '}</span>({String(displayCount).padStart(2, '0')})
            </button>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-8 w-8 flex-col items-center justify-center gap-1.5"
              aria-label={locale === 'tr' ? (menuOpen ? 'Menüyü kapat' : 'Menüyü aç') : menuOpen ? 'Close menu' : 'Open menu'}
            >
              <span className={`block h-px w-6 bg-bureau-black transition-all duration-200 ${menuOpen ? 'translate-y-[3.5px] rotate-45' : ''}`} />
              <span className={`block h-px w-6 bg-bureau-black transition-all duration-200 ${menuOpen ? 'opacity-0' : ''}`} />
              <span className={`block h-px w-6 bg-bureau-black transition-all duration-200 ${menuOpen ? '-translate-y-[3.5px] -rotate-45' : ''}`} />
            </button>
          </div>
        </div>

        <div className="hidden lg:block">
          <HeaderStickman locale={locale} />
        </div>
      </header>

      {/* Mobile menu overlay */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-bureau-white lg:hidden">
          {/* Overlay header */}
          <div className="flex items-center justify-between border-b border-bureau-black px-5 py-4">
            <Link href="/" className="no-underline flex items-center gap-3" onClick={() => setMenuOpen(false)}>
              <Image
                src="/logo.png"
                alt="The Ambience Bureau"
                width={40}
                height={40}
              />
              <div className="text-lg font-black tracking-[0.12em] uppercase text-bureau-black">
                The Ambience Bureau
              </div>
            </Link>
            <button
              onClick={() => setMenuOpen(false)}
              className="flex h-8 w-8 flex-col items-center justify-center gap-1.5"
              aria-label={locale === 'tr' ? 'Menüyü kapat' : 'Close menu'}
            >
              <span className="block h-px w-6 bg-bureau-black translate-y-[3.5px] rotate-45" />
              <span className="block h-px w-6 bg-bureau-black -translate-y-[3.5px] -rotate-45" />
            </button>
          </div>

          {/* Nav links */}
          <nav className="flex flex-col overflow-y-auto flex-1">
            {/* Auth links */}
            {user ? (
              <div className="border-b border-bureau-rule">
                <div className="flex items-stretch">
                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className="flex flex-1 items-center px-5 py-5 font-nav text-[12px] tracking-wider uppercase no-underline text-bureau-black"
                  >
                    {locale === 'tr' ? 'Sicilim' : 'My Registry'}
                  </Link>
                  <button
                    onClick={() => setAccountMobileSubOpen((v) => !v)}
                    aria-label={locale === 'tr' ? 'Sicil menüsünü göster' : 'Show registry menu'}
                    className="flex w-12 items-center justify-center border-l border-bureau-rule"
                  >
                    <svg width="11" height="7" viewBox="0 0 9 6" fill="none"
                      className={`transition-transform duration-150 ${accountMobileSubOpen ? 'rotate-180' : ''}`}
                    >
                      <path d="M1 1L4.5 5L8 1" stroke="currentColor" strokeWidth="1.3" />
                    </svg>
                  </button>
                </div>
                {accountMobileSubOpen && (
                  <div className="bg-bureau-surface">
                    {ACCOUNT_TABS.map((tab) => (
                      <Link
                        key={tab.href}
                        href={tab.href}
                        onClick={() => { setMenuOpen(false); setAccountMobileSubOpen(false) }}
                        className="block w-full border-t border-bureau-rule px-8 py-3.5 text-left font-nav text-[11.5px] uppercase tracking-wide text-bureau-black no-underline hover:text-bureau-amber"
                      >
                        {locale === 'tr' ? tab.labelTr : tab.labelEn}
                      </Link>
                    ))}
                    <button
                      onClick={handleSignOut}
                      disabled={signingOut}
                      className="block w-full border-t border-bureau-rule px-8 py-3.5 text-left font-nav text-[11.5px] uppercase tracking-wide text-red-600 disabled:opacity-50"
                    >
                      {signingOut ? '...' : (locale === 'tr' ? 'Çıkış Yap' : 'Sign Out')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  onClick={() => setMenuOpen(false)}
                  className="block px-5 py-5 font-nav text-[12px] tracking-wider uppercase no-underline text-bureau-black"
                >
                  {locale === 'tr' ? 'Giriş Yap' : 'Sign In'}
                </Link>
                <Link
                  href="/auth/signup"
                  onClick={() => setMenuOpen(false)}
                  className="block px-5 py-5 font-nav text-[12px] tracking-wider uppercase no-underline text-bureau-amber"
                >
                  {locale === 'tr' ? 'Kayıt Ol' : 'Register'}
                </Link>
              </>
            )}


            {NAV_ITEMS.filter(({ href }) => href !== '/control-protocol').map(({ href, labelKey }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                className={`block px-5 py-5 font-nav text-[12px] font-semibold tracking-wider uppercase no-underline transition-colors ${
                  isActive(href) ? 'text-bureau-amber font-bold' : 'text-bureau-black'
                }`}
              >
                {t(labelKey)}
              </Link>
            ))}

            {/* Footer mobilde gizli olduğu için turuncu başvuru linkleri burada */}
            <Link
              href="/become-bureau-hub"
              onClick={() => setMenuOpen(false)}
              className="block border-t border-bureau-rule px-5 py-5 font-nav text-[12px] tracking-wider uppercase no-underline text-bureau-amber"
            >
              {locale === 'tr' ? 'Bölge Bürosu Ol' : 'Become Bureau Hub'}
            </Link>
            <Link
              href="/become-bureau-creator"
              onClick={() => setMenuOpen(false)}
              className="block px-5 py-5 font-nav text-[12px] tracking-wider uppercase no-underline text-bureau-amber"
            >
              {locale === 'tr' ? 'Tasarım Departmanına Katıl' : 'Become Bureau Creator'}
            </Link>
          </nav>

          {/* Bottom: locale + cart */}
          <div className="flex items-center justify-between border-t border-bureau-black px-5 py-5">
            <button
              onClick={switchLocale}
              className="font-nav text-[12px] tracking-wider uppercase text-bureau-muted"
            >
              <span className={locale === 'tr' ? 'text-bureau-black font-semibold' : 'opacity-50'}>TR</span>
              <span className="mx-1 opacity-30">/</span>
              <span className={locale === 'en' ? 'text-bureau-black font-semibold' : 'opacity-50'}>EN</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                openCart()
              }}
              className="font-nav text-[12px] tracking-wider uppercase text-bureau-black"
            >
              {locale === 'tr' ? 'Sepet' : 'Cart'} ({String(displayCount).padStart(2, '0')})
            </button>
          </div>
        </div>
      )}
    </>
  )
}