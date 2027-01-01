import type { Metadata } from 'next'
import { APP_STORE_URL, GOOGLE_PLAY_URL } from '@/lib/storeLinks'
import { AppShowcase } from '@/components/control-protocol/AppShowcase'
import { pageMeta } from '@/lib/siteUrl'

type PageProps = {
  params: Promise<{
    locale: string
  }>
}
const content = {
  tr: {
    title: 'Kontrol Protokolü',
    description:
      'Akıllı nesneler tek bir kontrol arayüzüne rapor eder. Aşağıdaki adımları izleyerek nesnenizi sisteme bağlayın.',
    download: 'Uygulamayı İndirin',
    steps: [
      {
        title: 'Uygulamayı İndirin',
        desc: 'App Store veya Google Play üzerinden The Ambience Bureau uygulamasını indirin.',
      },
      {
        title: 'Cihazı Eşleştirin',
        desc: 'Telefonunuzu lambanın açtığı geçici "ESP32-Setup" ağına bağlayın, uygulamada ev Wi-Fi ağınızı seçip şifresini girin. Kontrol için telefonunuz ve lamba aynı ağda olmalıdır.',
      },
      {
        title: 'Protokolleri Yapılandırın',
        desc: 'Işık sahnelerini, uyku modunu, günlük zamanlamayı ve lamba gruplarını ayarlayın.',
      },
    ],
  },

  en: {
    title: 'Control Protocol',
    description:
      'Smart objects report to a single control interface. Follow the steps below to connect your object to the system.',
    download: 'Download the App',
    steps: [
      {
        title: 'Download the App',
        desc: 'Download The Ambience Bureau app from the App Store or Google Play.',
      },
      {
        title: 'Pair Your Device',
        desc: 'Connect your phone to the temporary "ESP32-Setup" network your lamp creates, then pick your home Wi-Fi in the app and enter its password. Your phone and the lamp must be on the same network for control.',
      },
      {
        title: 'Configure Protocols',
        desc: 'Set up light scenes, sleep mode, daily schedules and lamp groups.',
      },
    ],
  },
} as const

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  return locale === 'tr'
    ? pageMeta(locale, '/control-protocol', 'Kontrol Protokolü', 'Akıllı lambayı telefona bağlama adımları: uygulamayı indirin, lambayı eşleştirin, ışığı ayarlayın.')
    : pageMeta(locale, '/control-protocol', 'Control Protocol', 'How to connect a smart lamp to your phone: download the app, pair the lamp, set the light.')
}

export default async function ControlProtocolPage({
  params,
}: PageProps) {
  const { locale } = await params
  const isTR = locale === 'tr'
  const t = isTR ? content.tr : content.en

  return (
    <>
      <div className="border-b border-bureau-black px-6 py-3.5 font-mono text-[11px] text-bureau-muted sm:px-10">
        DOCUMENT REF: TAB-2026-APP-01 // CLASSIFICATION: CONTROL
        PROTOCOL
      </div>

      <section className="px-6 py-12 sm:px-10">
        <div className="mx-auto max-w-2xl">

          {/* İndirme — sayfanın en üstünde (footer'daki orijinal rozetlerle) */}
          <div className="mb-12 border border-bureau-black p-6 text-center">
            <p className="mb-5 font-mono text-[11px] uppercase tracking-wide text-bureau-muted">
              {t.download}
            </p>

            <div className="flex flex-row items-center justify-center gap-3">
              <a
                href={APP_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Download on the App Store"
                className="block transition-opacity hover:opacity-80"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/badges/app-store.svg" alt="Download on the App Store" className="h-11 w-auto" />
              </a>

              <a
                href={GOOGLE_PLAY_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Get it on Google Play"
                className="block transition-opacity hover:opacity-80"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/badges/google-play.svg" alt="Get it on Google Play" className="h-11 w-auto" />
              </a>
            </div>
          </div>

          {/* Uygulama içi paneller — sayfanın en üstünde */}
          <AppShowcase locale={isTR ? 'tr' : 'en'} />

          <h1 className="mb-4 text-[30px] font-light uppercase tracking-wide">
            {t.title}
          </h1>

          <p className="mb-10 text-[14px] leading-relaxed text-bureau-muted">
            {t.description}
          </p>

          {/* Setup Steps */}
          <div className="mb-12 overflow-hidden border border-bureau-black">

            {t.steps.map((step, idx) => (
              <div
                key={step.title}
                className={`flex gap-5 p-5 ${
                  idx !== t.steps.length - 1
                    ? 'border-b border-dashed border-bureau-rule'
                    : ''
                }`}
              >
                <div className="min-w-[34px] font-mono text-[20px] font-light text-bureau-amber">
                  {String(idx + 1).padStart(2, '0')}
                </div>

                <div>
                  <h2 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">
                    {step.title}
                  </h2>

                  <p className="text-[13px] leading-relaxed text-bureau-muted">
                    {step.desc}
                  </p>
                </div>
              </div>
            ))}

          </div>

        </div>
      </section>
    </>
  )
}