import { HOLD_MINUTES } from './holds'

/**
 * Büro Kredisi ödeme onaylanınca düşülür (paytr-notify). O ana kadar krediyi
 * ödeme ekranı açık olan sipariş TUTAR; yoksa üye aynı krediyi aynı anda
 * açtığı ikinci siparişte de kullanabilirdi. Ayrı tablo yok: son HOLD_MINUTES
 * dakikada açılmış, ödenmemiş siparişler sayılır (bkz. holds.ts). Ödeme
 * başarısız olursa sipariş iptal edilir ve kredi hemen serbest kalır.
 * Tutarlar kuruş/cent.
 */
export type CreditState = { usableMinor: number; heldMinor: number; minutesLeft: number }

const key = (o: { created_at: string; id: string }) => `${o.created_at}|${o.id}`

/** `before`: verilirse yalnızca ondan ÖNCE açılmış siparişler sayılır (eşzamanlı iki sipariş). */
export async function creditState(
  admin: any,
  userId: string,
  currency: 'TRY' | 'USD',
  before?: { created_at: string; id: string },
  now = Date.now()
): Promise<CreditState> {
  const [profile, orders] = await Promise.all([
    admin.from('profiles').select('bureau_credits_try, bureau_credits_usd').eq('id', userId).maybeSingle(),
    admin
      .from('orders')
      .select('id, created_at, currency, bureau_credits_used')
      .eq('user_id', userId)
      .eq('status', 'pending')
      .gte('created_at', new Date(now - HOLD_MINUTES * 60_000).toISOString()),
  ])
  if (profile.error || orders.error) {
    throw new Error(`Kredi durumu okunamadı: ${(profile.error ?? orders.error).message}`)
  }
  const balance = Number(profile.data?.[currency === 'TRY' ? 'bureau_credits_try' : 'bureau_credits_usd'] ?? 0)
  const held = (orders.data ?? []).filter(
    (o: any) => o.currency === currency && Number(o.bureau_credits_used) > 0 && (!before || key(o) < key(before))
  )
  const heldMinor = held.reduce((n: number, o: any) => n + Math.round(Number(o.bureau_credits_used) * 100), 0)
  const last = Math.max(0, ...held.map((o: any) => Date.parse(o.created_at)))
  return {
    usableMinor: Math.max(0, Math.round(balance * 100) - heldMinor),
    heldMinor,
    minutesLeft: held.length ? Math.max(1, Math.ceil((last + HOLD_MINUTES * 60_000 - now) / 60_000)) : 0,
  }
}

/** İstenen kredi kullanılamıyorsa müşteriye söylenecek cümle. */
export function creditMessage(locale: 'tr' | 'en', state: CreditState | null): string {
  if (!state) {
    return locale === 'en'
      ? 'Please log in to use your Bureau Credits. The total now shows the price without credits.'
      : 'Büro Kredisi kullanmak için giriş yapın. Toplam, kredisiz tutara güncellendi.'
  }
  if (state.heldMinor > 0) {
    return locale === 'en'
      ? `Your credits are reserved for another payment you started. If it isn’t completed, you can use them again in ${state.minutesLeft} min. The total has been updated; press the button again to continue at this price.`
      : `Krediniz, başlattığınız başka bir ödeme için ayrılmış. O ödeme tamamlanmazsa ${state.minutesLeft} dakika sonra yeniden kullanabilirsiniz. Toplam güncellendi; bu tutarla devam etmek isterseniz düğmeye yeniden basın.`
  }
  return locale === 'en'
    ? 'Your available credits have changed. The total has been updated; please review it and try again.'
    : 'Kullanılabilir krediniz değişti. Toplam güncellendi; lütfen kontrol edip yeniden deneyin.'
}
