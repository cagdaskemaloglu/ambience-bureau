import { redirect } from 'next/navigation'

type Props = { params: Promise<{ locale: string }> }

/** Büro Bülteni kaldırıldı: eski /bulletin bağlantıları anasayfaya gider. */
export default async function BulletinRedirect({ params }: Props) {
  const { locale } = await params
  redirect(`/${locale}`)
}
