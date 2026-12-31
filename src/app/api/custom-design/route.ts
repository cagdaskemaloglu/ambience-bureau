import { NextResponse } from 'next/server'
import { saveCustomDesign } from '@/lib/supabase/queries'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { loadPriceBook, priceDesign } from '@/lib/serverPricing'
import type { CustomDesignData } from '@/types/supabase'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { collectionKey, designData, guestSessionId, snapshotUrl } = body as {
      collectionKey: string
      designData: CustomDesignData
      guestSessionId?: string
      snapshotUrl?: string
    }

    if (!collectionKey || !designData) {
      return NextResponse.json(
        { error: 'collectionKey ve designData zorunludur.' },
        { status: 400 }
      )
    }

    // Parça fiyatları ve toplam istemciden ALINMAZ, Sanity'den hesaplanır
    // (sipariş anında checkout yeniden hesaplar, bkz. serverPricing.ts).
    const usd = designData.currency === 'USD'
    const book = await loadPriceBook(collectionKey)
    const price = book && priceDesign(book, designData)
    if (!price) {
      return NextResponse.json(
        {
          error: usd
            ? 'A part or colour in this design is no longer available. Please reload the page and try again.'
            : 'Bu tasarımdaki bir parça ya da renk artık sunulmuyor. Lütfen sayfayı yenileyip tekrar deneyin.',
        },
        { status: 409 }
      )
    }

    // Giriş yapmış kullanıcı varsa session'dan al
    const supabase = await createSupabaseServerClient()
    const { data: userData } = await supabase.auth.getUser()
    const userId = userData?.user?.id ?? null

    const design = await saveCustomDesign({
      userId,
      guestSessionId: userId ? null : guestSessionId,
      collectionKey,
      designData: {
        ...designData,
        parts: designData.parts.map((p, i) => ({ ...p, price: usd ? price.parts[i].priceUSD : price.parts[i].priceTRY })),
      },
      totalPrice: Math.round((usd ? price.priceUSD : price.priceTRY) * 100), // ana birim → kuruş
      snapshotUrl,
    })

    return NextResponse.json({ design }, { status: 201 })
  } catch (error) {
    console.error('[custom-design API] Kayıt hatası:', error)
    return NextResponse.json(
      { error: 'Tasarım kaydedilemedi. Lütfen tekrar deneyin.' },
      { status: 500 }
    )
  }
}
