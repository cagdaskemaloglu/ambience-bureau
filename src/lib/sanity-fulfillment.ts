/**
 * src/lib/sanity-fulfillment.ts
 *
 * Custom Registry üzerinden tasarlanıp SATIN ALINAN bir tasarımın, ödeme
 * onaylandıktan sonra gerçek bir Sanity "product" belgesine dönüştürülmesiyle
 * ilgili tüm sunucu-taraflı mantık burada toplanıyor. İki yerden çağrılır:
 *
 *   1. src/app/api/checkout/route.ts (checkoutApi'nın BAŞINDA) —
 *      `checkDropCapacity()`: Drop'un planlanan adedi dolmuşsa siparişi
 *      daha ödeme adımına gitmeden reddeder ("stok tükendi").
 *
 *   2. src/app/api/checkout/callback/route.ts (ödeme BAŞARILI olunca) —
 *      `createOwnedProductFromCustomDesign()`: gerçek Sanity product
 *      belgesini oluşturur ve (varsa) spin-frame üretimini tetikler.
 *
 * ÖNEMLİ: Bu modül SADECE sunucu tarafında (API route) import edilmeli —
 * `sanityAdminClient` yazma yetkili bir token taşıyor.
 */
import { sanityAdminClient, sanityClient } from './sanity'
import { resolveDropState } from '@/lib/dropSchedule'
import { resolveSaleMode } from '@/lib/lightClasses'
import { HOLD_MINUTES, heldDesignCount, heldProductCount, type HeldLine } from '@/lib/orders/holds'

// Stok ve numara kararları CDN kopyasından DEĞİL, canlı veriden okunur.
const liveClient = sanityClient.withConfig({ useCdn: false })

type DropCapacityInfo = {
  dropId: string
  dropNo: string
  plannedQuantity: number | null
  currentCount: number
  /** Drop'taki en büyük sıra numarası ("003/010" → 3). */
  lastSeq: number
}

/**
 * Bir Custom Registry koleksiyon anahtarının (collectionKey) bağlı olduğu
 * Drop'u bulur. Birebir `drop.collection -> key.current == collectionKey`
 * eşleşmesine bakar. Hiçbir Drop bu koleksiyonu birincil koleksiyonu olarak
 * işaretlememişse (yani bu koleksiyon herhangi bir Drop'a resmi olarak
 * bağlı değilse) `null` döner — bu durumda ne stok sınırı uygulanır ne de
 * oluşturulacak ürün bir Drop'a bağlanır (product.drop OPSİYONEL alan,
 * bkz. product.ts şema notu).
 *
 * NOT — bilinen kısıt: birden fazla Drop aynı koleksiyonu birincil
 * koleksiyonu olarak işaretlerse (normal admin kullanımında olmaz, ama
 * teorik olarak mümkün), GROQ'nun döndürdüğü İLK eşleşme kullanılır.
 */
export async function resolveDropForCollection(collectionKey: string): Promise<DropCapacityInfo | null> {
  const result = await liveClient.fetch<{
    _id: string
    dropNo: string
    plannedQuantity: number | null
    registryNos: Array<string | null>
  } | null>(
    `*[_type == "drop" && collection->key.current == $collectionKey][0]{
      _id,
      dropNo,
      plannedQuantity,
      "registryNos": *[_type == "product" && references(^._id)].registryNo
    }`,
    { collectionKey },
    { cache: 'no-store' }
  )

  if (!result) return null
  return {
    dropId: result._id,
    dropNo: result.dropNo,
    plannedQuantity: result.plannedQuantity,
    currentCount: result.registryNos.length,
    lastSeq: Math.max(0, ...result.registryNos.map((no) => parseInt(no ?? '', 10) || 0)),
  }
}

export type StockCheck = { ok: true } | { ok: false; reason: string }

const heldReason = (name: string, en: boolean) =>
  en
    ? `Another customer is completing payment for the last available unit of ${name}. If they do not finish, it will be released within ${HOLD_MINUTES} minutes.`
    : `${name} için kalan son adet şu anda başka bir müşterinin ödeme adımında. Ödeme tamamlanmazsa en geç ${HOLD_MINUTES} dakika içinde yeniden satışa açılır.`

/**
 * checkout/route.ts'in EN BAŞINDA çağrılır — sepetteki her "custom" tipi
 * ürün için, bağlı olduğu Drop'un planlanan adedi dolmuş mu diye bakar.
 * Doluysa, o ürünün adını (hata mesajında göstermek için) içeren bir hata
 * döner; checkout route'u bunu görünce 400 ile siparişi reddeder.
 *
 * Drop'a bağlı olmayan koleksiyonlar (resolveDropForCollection() null
 * dönerse) veya Drop'ta "Planlanan Satış Adedi" hiç girilmemişse (null)
 * stok sınırı UYGULANMAZ — sınırsız kabul edilir.
 *
 * `quantity`: sepette bu koleksiyondan istenen toplam adet. `held`: başka
 * müşterilerin ödeme adımında bekleyen adetleri (bkz. lib/orders/holds.ts).
 */
export async function checkCustomDesignCapacity(
  collectionKey: string,
  quantity: number,
  held: number,
  locale: 'tr' | 'en'
): Promise<StockCheck> {
  const en = locale === 'en'
  // Koleksiyon Sanity'de "Pasif" işaretlenmişse (bkz. collection.ts şema
  // notu), bu koleksiyonla checkout tamamen reddedilir — Custom Registry
  // koleksiyon seçim ekranından zaten kaldırılmış olsa da, biri eski bir
  // linkle (?collection=...) doğrudan tasarım ekranına gelip satın almaya
  // çalışabilir; bu kontrol o yolu da kapatır.
  const collectionActive = await sanityClient.fetch<boolean | null>(
    `*[_type == "collection" && key.current == $collectionKey][0].active`,
    { collectionKey }
  )
  if (collectionActive === false) {
    return { ok: false, reason: en ? 'This collection is no longer on sale.' : 'Bu koleksiyon artık satışa açık değil.' }
  }

  // Zamanlanmış Drop henüz yayınlanmadıysa ("yakında"), doğrudan linkle
  // tasarım ekranına gelinse bile ödeme reddedilir.
  const dropSchedule = await sanityClient.fetch<{ active?: boolean | null; scheduledAt?: string | null } | null>(
    `*[_type == "drop" && collection->key.current == $collectionKey][0]{ active, scheduledAt }`,
    { collectionKey }
  )
  if (dropSchedule && resolveDropState(dropSchedule.active, dropSchedule.scheduledAt) === 'upcoming') {
    return {
      ok: false,
      reason: en ? 'This Drop has not opened yet.' : 'Bu Drop henüz yayınlanmadı. Açılış zamanını bekleyin.',
    }
  }

  const drop = await resolveDropForCollection(collectionKey)
  if (!drop) return { ok: true }
  if (drop.plannedQuantity == null) return { ok: true }

  const left = drop.plannedQuantity - drop.currentCount
  if (left <= 0) {
    return {
      ok: false,
      reason: en
        ? `All ${drop.plannedQuantity} units planned for Drop-${drop.dropNo} have been allocated.`
        : `Drop-${drop.dropNo} için planlanan ${drop.plannedQuantity} adedin tamamı satıldı.`,
    }
  }
  if (quantity > left) {
    return {
      ok: false,
      reason: en
        ? `Only ${left} custom unit(s) are left in Drop-${drop.dropNo}. Please reduce the quantity in your cart.`
        : `Drop-${drop.dropNo} için yalnızca ${left} özel tasarım kaldı. Lütfen sepetteki adedi azaltın.`,
    }
  }
  if (quantity + held > left) return { ok: false, reason: heldReason(`Drop-${drop.dropNo}`, en) }
  return { ok: true }
}

/**
 * Bir Drop için sıradaki Registry Number'ı hesaplar — RegistryNoHint.tsx
 * (Studio'daki ipucu bileşeni) ile AYNI mantık, ama burada admin onayı
 * beklemeden doğrudan kullanılır (otomatik oluşturma bu yüzden güvenli:
 * ödeme başarılı olduğunda SEQ zaten `checkCustomDesignCapacity` ile
 * kontrol edilmiş kapasite dahilinde olur).
 *
 * Format: "00{seq}/00{total}" — product.ts'teki "001/050" örneğiyle aynı,
 * pad uzunluğu toplam adedin basamak sayısına göre otomatik ayarlanır
 * (3 haneden az olmayacak şekilde).
 */
function formatRegistryNo(seq: number, total: number): string {
  const padLength = Math.max(3, String(total).length)
  return `${String(seq).padStart(padLength, '0')}/${String(total).padStart(padLength, '0')}`
}

/**
 * Sanity'deki parça/malzeme SLUG'larını (lampPart.partId / material.materialId
 * — bkz. o şemalardaki slug alanları) gerçek belge _id'lerine çevirir.
 * `custom_designs.design_data.parts` Supabase'de SLUG olarak saklanıyor
 * (konfigüratörün kendi iç mantığı böyle), ama Sanity'deki
 * `configuratorParts` dizisi gerçek REFERANS (_ref) bekliyor.
 *
 * Bir parça/malzeme slug'ı Sanity'de bulunamazsa (silinmiş/değiştirilmiş
 * olabilir), o satır sessizce ATLANIR — eksik bir referansla belge
 * oluşturmaya çalışmak Sanity'de hataya yol açar. Böyle bir durum
 * console.error ile loglanır ki fark edilsin.
 */
async function resolvePartsToReferences(
  parts: Array<{ slotType: string; partId: string; materialId: string }>
): Promise<Array<{ _type: string; _key: string; slotType: string; part: { _type: 'reference'; _ref: string }; material?: { _type: 'reference'; _ref: string } }>> {
  const resolved = await Promise.all(
    parts.map(async (p, idx) => {
      const [partDoc, materialDoc] = await Promise.all([
        sanityClient.fetch<{ _id: string; isFixed?: boolean } | null>(
          `*[_type == "lampPart" && partId.current == $partId][0]{ _id, isFixed }`,
          { partId: p.partId }
        ),
        sanityClient.fetch<{ _id: string } | null>(
          `*[_type == "material" && materialId.current == $materialId][0]{ _id }`,
          { materialId: p.materialId }
        ),
      ])

      // Sabit renkli parçanın (ör. seçilen boru boyu) malzemesi olmaz; parça yine kaydedilir.
      if (!partDoc || (!materialDoc && !partDoc.isFixed)) {
        console.error(
          `[sanity-fulfillment] Parça/malzeme bulunamadı, atlanıyor — slotType: ${p.slotType}, partId: ${p.partId}, materialId: ${p.materialId}`
        )
        return null
      }

      return {
        _type: 'configuratorPartEntry',
        _key: `${p.slotType}-${idx}-${Date.now()}`,
        slotType: p.slotType.toLowerCase(),
        part: { _type: 'reference' as const, _ref: partDoc._id },
        ...(materialDoc ? { material: { _type: 'reference' as const, _ref: materialDoc._id } } : {}),
      }
    })
  )

  return resolved.filter((r): r is NonNullable<typeof r> => r !== null)
}

export type CreateOwnedProductInput = {
  /** Supabase custom_designs.id */
  customDesignId: string
  /** Registry kartında gösterilecek sansürlü isim — üye/misafir fark etmez, ikisi de aynı formatta (bkz. nameCensor.ts). */
  ownerDisplayName: string
  /** Sahibin şehri — sipariş adresinden gelir. */
  ownerCity?: string
  /** OPSİYONEL — SADECE gerçek bir üye hesabı varsa (misafir siparişlerinde undefined). Doluysa profil sayfası linki için kullanılır. */
  ownerUserId?: string
  /** Custom Registry'de tasarlanan koleksiyonun key'i (custom_designs.design_data.collectionKey). */
  collectionKey: string
  /** custom_designs.design_data.parts */
  parts: Array<{ slotType: string; partId: string; materialId: string }>
  /** Sipariş satırındaki ürün adı (order_items.product_name) — isim alanı için TR/EN ikisine de yazılır. */
  productName: string
  /** order_items.unit_price karşılığı — zaten her iki para birimi de ayrı tutulmuyor, tek fiyat snapshot'ı. */
  priceTRY: number
  priceUSD: number
  /** Satın alınan adet. Drop'a bağlı koleksiyonda her adet kendi numarasını alır. */
  quantity?: number
  /** custom_designs.snapshot_url — varsa ilk görsel olarak KULLANILMAZ (images alanı Sanity image tipi bekler,
   *  bir URL'yi doğrudan image field'a yazamayız) — sadece referans/log amaçlı saklanmıyor, bilgi notu olarak eklenir. */
  snapshotUrl?: string
}

/**
 * Ödeme BAŞARILI olduktan sonra çağrılır (checkout/callback/route.ts).
 * Gerçek bir Sanity "product" belgesi oluşturur:
 *   - status: "owned", ownerUserId dolu
 *   - drop (varsa) + otomatik hesaplanmış registryNo
 *   - configuratorParts: tasarımın parça/malzeme kombinasyonu (3D/spin
 *     render için) — isConfigurable BİLEREK false: bu ürün "customize"
 *     edilebilir bir şablon değil, SATILMIŞ tek bir adet.
 *   - images: [] — admin fotoğraf yükleyene kadar kart spin frame'lere
 *     (varsa) düşer (bkz. ProductCardMedia.tsx, Faz 3).
 *
 * Belge doğrudan YAYINLANMIŞ (taslak değil) olarak oluşturulur — ürün
 * anında Registry'de ve ilgili Drop satırında görünür hale gelir.
 *
 * Hata durumunda throw eder — çağıran taraf (callback route) bunu
 * YAKALAYIP LOGLAMALI ama ödeme akışını KESMEMELİ (müşteri ödemeyi zaten
 * yaptı; Sanity tarafı aksasa bile sipariş Supabase'de kayıtlı kalır,
 * admin panelden elle düzeltilebilir).
 */
export async function createOwnedProductFromCustomDesign(
  input: CreateOwnedProductInput
): Promise<{ registryNos: string[]; overPlanned: boolean }> {
  const drop = await resolveDropForCollection(input.collectionKey)

  // Koleksiyonun kendi Sanity _id'sini de bulalım (product.collection alanı için).
  const collectionDoc = await sanityClient.fetch<{ _id: string } | null>(
    `*[_type == "collection" && key.current == $key][0]{ _id }`,
    { key: input.collectionKey }
  )

  const configuratorParts = await resolvePartsToReferences(input.parts)

  const fields = (registryNo: string) => ({
    _type: 'product',
    registryNo,
    slug: {
      _type: 'slug',
      current: `owned-${registryNo.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}-${Date.now().toString(36)}`,
    },
    status: 'owned',
    ownerDisplayName: input.ownerDisplayName,
    ownerCity: input.ownerCity,
    ownerUserId: input.ownerUserId,
    name: [
      { _key: 'tr', locale: 'tr', value: input.productName },
      { _key: 'en', locale: 'en', value: input.productName },
    ],
    images: [],
    category: 'pendant', // Varsayılan — admin gerekirse Studio'dan düzeltebilir (configuratorParts'tan otomatik çıkarım güvenilir değil).
    collection: collectionDoc ? { _type: 'reference', _ref: collectionDoc._id } : undefined,
    drop: drop ? { _type: 'reference', _ref: drop.dropId } : undefined,
    priceTRY: input.priceTRY,
    priceUSD: input.priceUSD,
    vatIncluded: true,
    isConfigurable: false,
    configuratorParts,
    publishedAt: new Date().toISOString(),
  })

  const docs: Array<{ registryNo: string; slug: string }> = []
  if (!drop) {
    // Bu koleksiyon hiçbir Drop'a bağlı değil — zaman damgalı genel numara.
    const doc = await sanityAdminClient.create(fields(`C-${Date.now().toString(36).toUpperCase()}`))
    docs.push({ registryNo: doc.registryNo, slug: doc.slug.current })
  } else {
    // Belge kimliği sıra numarasından türetilir: aynı anda iki ödeme gelirse
    // ikinci `create` 409 alır ve bir sonraki numaraya geçer.
    let seq = drop.lastSeq
    const copies = Math.max(1, input.quantity ?? 1)
    for (let tries = 0; docs.length < copies && tries < copies + 50; tries++) {
      seq += 1
      // plannedQuantity girilmemişse payda olmadan yalnızca sıra yazılır.
      const registryNo =
        drop.plannedQuantity != null ? formatRegistryNo(seq, drop.plannedQuantity) : `${String(seq).padStart(3, '0')}/???`
      try {
        const doc = await sanityAdminClient.create({ _id: `tahsis-${drop.dropId}-${seq}`, ...fields(registryNo) })
        docs.push({ registryNo: doc.registryNo, slug: doc.slug.current })
      } catch (err) {
        if ((err as { statusCode?: number }).statusCode !== 409) throw err
      }
    }
  }

  // Spin-frame üretimini tetikle — hata verirse (ör. GitHub Actions
  // ayarlanmamışsa) ürün oluşturmayı BOZMAZ, sadece loglar.
  for (const doc of docs) {
    try {
      await triggerSpinFrameGeneration(doc.slug)
    } catch (err) {
      console.error('[sanity-fulfillment] Spin-frame tetikleme hatası (ürün yine de oluşturuldu):', err)
    }
  }

  return {
    registryNos: docs.map((d) => d.registryNo),
    overPlanned: drop?.plannedQuantity != null && drop.currentCount + docs.length > drop.plannedQuantity,
  }
}

/**
 * Yeni oluşturulan bir ürün için 24 kareli spin-frame üretimini TETİKLER.
 *
 * NEDEN DOĞRUDAN ÇALIŞTIRILMIYOR: scripts/generate-spin-frames.ts gerçek
 * Puppeteer (headless Chrome) kullanıyor — bu, Vercel'in sunucusuz (serverless)
 * fonksiyon ortamında GÜVENİLİR ÇALIŞMAZ (Chromium yok, zaman aşımı riski
 * çok yüksek). Bunun yerine, GitHub Actions'taki (tam bir Linux runner,
 * Puppeteer'ın zaten rahatça çalıştığı bir ortam) bir workflow'u REST API
 * üzerinden "workflow_dispatch" ile tetikliyoruz — asıl ağır iş GitHub'ın
 * sunucusunda birkaç dakika içinde gerçekleşiyor.
 *
 * KURULUM GEREKLİ (bkz. .github/workflows/generate-spin-frames.yml):
 *   - GITHUB_REPO ortam değişkeni: "kullanici-adi/repo-adi"
 *   - GITHUB_ACTIONS_TOKEN ortam değişkeni: "repo" + "workflow" yetkili bir PAT
 * İkisi de ayarlanmamışsa bu fonksiyon sessizce (sadece bir log satırıyla)
 * hiçbir şey yapmadan döner — site/ödeme akışı ETKİLENMEZ, sadece o ürün
 * için spin frame'ler üretilmemiş olur (admin isterse `npm run spin-frames
 * -- --slug=...` ile elle çalıştırabilir).
 */
export async function triggerSpinFrameGeneration(slug: string): Promise<void> {
  const repo = process.env.GITHUB_REPO
  const token = process.env.GITHUB_ACTIONS_TOKEN

  if (!repo || !token) {
    console.warn(
      `[sanity-fulfillment] GITHUB_REPO/GITHUB_ACTIONS_TOKEN ayarlanmamış — "${slug}" için spin-frame otomasyonu ATLANDI. Elle çalıştırmak için: npm run spin-frames -- --slug=${slug}`
    )
    return
  }

  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/generate-spin-frames.yml/dispatches`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({
      ref: 'main',
      inputs: { slug },
    }),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`GitHub Actions dispatch başarısız (${res.status}): ${text}`)
  }
}

// ── Hazır ürün stoğu ─────────────────────────────────────────
// Sınırlı Tahsis: her belge TEK bir numaralı lambadır (001/010); ödenince
// "owned" olur ve satıştan kalkar. Daimi Envanter: `stockQuantity` tutulur
// (boş = siparişe üretim). Bkz. claude/DESIGN.md → "İki tahsis rejimi".

type StockRow = {
  _id: string
  status?: string | null
  saleMode?: string | null
  stockQuantity?: number | null
  registryNo?: string | null
}

/**
 * Checkout'ta (ödemeye GİTMEDEN) sepetteki hazır ürünlerin hâlâ satın
 * alınabilir olduğunu doğrular: satılmış mı, numaralı üründen birden fazla
 * istenmiş mi, stok yetiyor mu, başkası ödeme adımında mı (`held`, bkz.
 * lib/orders/holds.ts). Sepet istemcide eski kalmış olabilir — son söz sunucuda.
 */
export async function checkProductAvailability(
  items: Array<{ id: string; quantity: number }>,
  held: HeldLine[],
  locale: 'tr' | 'en'
): Promise<StockCheck> {
  if (items.length === 0) return { ok: true }
  const en = locale === 'en'
  const no = (reason: string): StockCheck => ({ ok: false, reason })
  const rows = await liveClient.fetch<StockRow[]>(
    `*[_type == "product" && _id in $ids]{ _id, status, saleMode, stockQuantity, registryNo }`,
    { ids: items.map((i) => i.id) },
    { cache: 'no-store' }
  )
  for (const id of new Set(items.map((i) => i.id))) {
    const quantity = items.filter((i) => i.id === id).reduce((n, i) => n + i.quantity, 0)
    const row = rows.find((r) => r._id === id)
    if (!row) return no(en ? 'An item in your cart is no longer in the registry.' : 'Sepetteki bir ürün artık sicilde bulunmuyor.')
    const name = row.registryNo ?? (en ? 'This item' : 'Ürün')
    if (row.status === 'decommissioned' || row.status === 'owned') {
      return no(
        en ? `${name} has already been allocated. Please remove it from your cart.` : `${name} artık tahsis edilemiyor (satıldı). Lütfen sepetten çıkarın.`
      )
    }
    if (resolveSaleMode(row.saleMode) === 'limited') {
      if (quantity > 1) {
        return no(
          en ? `${name} is a numbered object; there is only one. Please set its quantity to 1.` : `${name} numaralı bir nesnedir, yalnızca bir adet vardır. Lütfen adedi 1 yapın.`
        )
      }
      if (heldProductCount(held, id, false) > 0) return no(heldReason(name, en))
    } else if (typeof row.stockQuantity === 'number') {
      if (quantity > row.stockQuantity) {
        return no(
          row.stockQuantity <= 0
            ? en ? `${name} is out of stock.` : `${name} stokta kalmadı.`
            : en ? `Only ${row.stockQuantity} of ${name} left in stock.` : `${name} için stokta yalnızca ${row.stockQuantity} adet var.`
        )
      }
      if (quantity + heldProductCount(held, id, true) > row.stockQuantity) return no(heldReason(name, en))
    }
  }
  return { ok: true }
}

/** Sepetin tamamı için stok kararı. Koleksiyon istekten değil, tasarımın kaydından gelir. */
export async function checkCartStock(
  items: Array<{ type: 'product' | 'custom'; refId: string; quantity: number; collectionKey?: string }>,
  held: HeldLine[],
  locale: 'tr' | 'en'
): Promise<StockCheck> {
  const wanted = new Map<string, number>()
  for (const i of items) {
    if (i.type === 'custom' && i.collectionKey) wanted.set(i.collectionKey, (wanted.get(i.collectionKey) ?? 0) + i.quantity)
  }
  for (const [key, quantity] of wanted) {
    const check = await checkCustomDesignCapacity(key, quantity, heldDesignCount(held, key), locale)
    if (!check.ok) return check
  }
  return checkProductAvailability(
    items.filter((i) => i.type === 'product').map((i) => ({ id: i.refId, quantity: i.quantity })),
    held,
    locale
  )
}

/**
 * Ödeme onaylandığında (paytr-notify) numaralı hazır ürünleri "owned" yapar:
 * satıştan kalkar, sicilde sahibinin sansürlü adıyla görünür. Ürün bu arada
 * satılmışsa numarası `alreadySold` içinde döner — para alınmıştır, yöneticinin
 * müşteriyle ilgilenmesi gerekir. İptal/iadede otomatik geri AÇILMAZ; Studio'da
 * Registry Status elle "Numbered" (değeri: certified) yapılır.
 */
export async function markNumberedProductsSold(
  productIds: string[],
  owner: { displayName: string; city?: string; userId?: string }
): Promise<{ alreadySold: string[]; failed: string[] }> {
  const alreadySold: string[] = []
  const failed: string[] = []

  const markOne = async (id: string) => {
    // Revizyon kilidi: iki bildirim aynı anda gelirse yalnızca biri yazar.
    for (let attempt = 0; ; attempt++) {
      const row = await sanityAdminClient.fetch<(StockRow & { _rev: string }) | null>(
        `*[_type == "product" && _id == $id][0]{ _id, _rev, status, saleMode, registryNo }`,
        { id },
        { cache: 'no-store' }
      )
      if (!row || resolveSaleMode(row.saleMode) !== 'limited') break
      const name = row.registryNo ?? id
      if (row.status === 'owned' || row.status === 'decommissioned') {
        alreadySold.push(name)
        break
      }
      try {
        await sanityAdminClient
          .patch(id)
          .ifRevisionId(row._rev)
          .set({
            status: 'owned',
            ownerDisplayName: owner.displayName,
            ...(owner.city && { ownerCity: owner.city }),
            ...(owner.userId && { ownerUserId: owner.userId }),
          })
          .commit()
        break
      } catch (err) {
        if (attempt >= 2) throw err
      }
    }
  }

  for (const id of productIds) {
    try {
      await markOne(id)
    } catch (err) {
      // Bir ürünün hatası diğerlerinin satıştan kalkmasını engellemesin.
      console.error('[sanity-fulfillment] Ürün "owned" yapılamadı:', id, err)
      failed.push(id)
    }
  }
  return { alreadySold, failed }
}

/**
 * Ödeme onaylandığında (paytr-notify) Daimi Envanter ürünlerinin stoğunu
 * satılan adet kadar düşürür. `stockQuantity` boşsa (siparişe üretim)
 * dokunulmaz; Sınırlı Tahsis ürünleri için bkz. markNumberedProductsSold.
 * Çağıran taraf hatayı LOGLAMALI ama ödeme akışını kesmemeli.
 */
export async function decrementStandingStock(items: Array<{ id: string; quantity: number }>): Promise<void> {
  if (items.length === 0) return
  const rows = await sanityClient.fetch<StockRow[]>(
    `*[_type == "product" && _id in $ids && saleMode == "standing" && defined(stockQuantity)]{ _id, stockQuantity }`,
    { ids: items.map((i) => i.id) },
    { cache: 'no-store' }
  )
  for (const row of rows) {
    const qty = items.filter((i) => i.id === row._id).reduce((s, i) => s + i.quantity, 0)
    if (qty <= 0) continue
    await sanityAdminClient
      .patch(row._id)
      .dec({ stockQuantity: qty })
      .commit({ autoGenerateArrayKeys: false })
  }
}
