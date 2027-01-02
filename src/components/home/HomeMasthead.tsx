/**
 * İlk ekranın sol üstü: sitenin TEK <h1>'i + bir cümlelik "ne satıyoruz"
 * açıklaması + eylemler. Ziyaretçi 3 saniyede bunların lamba olduğunu
 * anlamalı (bkz. claude/DESIGN.md). Yerleşim HomeIndex'in ilk ekranında.
 */
export function MastheadIntro({ locale }: { locale: string }) {
  const tr = locale === 'tr'
  return (
    <div>
      <p className="hidden font-mono text-[10px] uppercase tracking-widest text-bureau-muted lg:block">
        {tr ? 'Form 001 · Genel Tahsis Bülteni' : 'Form 001 · General Allocation Bulletin'}
      </p>
      <h1
        id="home-title"
        className="mt-1 text-[32px] font-semibold leading-[0.95] tracking-[-0.04em] text-bureau-black sm:text-[38px] lg:text-[46px] xl:text-[52px]"
      >
        {tr ? (
          <>
            Işık, tahsis <span className="text-bureau-amber">edilir.</span>
          </>
        ) : (
          <>
            Light is <span className="text-bureau-amber">allocated.</span>
          </>
        )}
      </h1>
      {/* Telefon: ne sattığımız tek cümlede; lambalar hemen altta (MobileHome). */}
      <p className="mt-2.5 max-w-[40ch] text-[15px] leading-relaxed text-bureau-muted lg:hidden">
        {tr
          ? '3D baskı lambalar. Hazır olanı alın ya da parçalarını ve renklerini siz seçin.'
          : '3D-printed lamps. Buy a finished one, or choose the parts and colours yourself.'}
      </p>
      <p className="mt-3 hidden max-w-[60ch] text-[13px] leading-relaxed text-bureau-muted md:text-[14px] lg:block">
        {tr
          ? 'Ambience Bureau, akıllı ve standart aydınlatma nesneleri üretir.'
          : 'Ambience Bureau makes smart and standard lighting objects.'}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 lg:mt-6">
        <a href="#ozel-tahsis" className="btn-file btn-file-amber focus-bureau w-full justify-center !px-8 !py-4 !text-[13px] sm:w-auto md:!px-10 md:!py-5 md:!text-[14px]">
          <span>{tr ? 'Kendi lambanı tasarla' : 'Design your own lamp'}</span>
        </a>
        <a
          href="#tum-kayitlar"
          className="nav-underline focus-bureau hidden py-1 font-mono text-[11px] uppercase tracking-wider text-bureau-black no-underline lg:inline"
        >
          {tr ? 'Tüm kayıtları incele' : 'Browse the full register'} ↓
        </a>
      </div>
    </div>
  )
}
