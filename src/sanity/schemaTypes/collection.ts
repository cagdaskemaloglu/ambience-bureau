import { defineField, defineType } from 'sanity'
import { localizedStringField } from './localeHelper'
import { LIGHT_CLASSES } from '../../lib/lightClasses'

export const collectionSchema = defineType({
  name: 'collection',
  title: 'Collection',
  type: 'document',

  fields: [
    defineField({
      name: 'active',
      title: 'Aktif',
      description:
        'KAPALI (pasif) ise bu koleksiyon sitede HİÇBİR YERDE görünmez — Custom Registry\'deki koleksiyon seçim ekranından kaybolur ve bu koleksiyonla yeni bir tasarım satın alınamaz (checkout "stok tükendi" ile aynı şekilde reddedilir). Zaten bu koleksiyonu kullanarak ÖNCEDEN oluşturulmuş ürünler/siparişler etkilenmez.',
      type: 'boolean',
      initialValue: true,
    }),
    defineField({
      name: 'key',
      title: 'Collection Key',
      description: 'Kod içinde referans için. Örn: "totem", "waves", "bureau-series"',
      type: 'slug',
      options: { source: 'key', maxLength: 60 },
      validation: (R) => R.required(),
    }),

    localizedStringField({ name: 'name', title: 'Collection Name', required: true }),
    localizedStringField({ name: 'description', title: 'Description' }),

    defineField({
      name: 'coverImage',
      title: 'Cover Image',
      type: 'image',
      options: { hotspot: true },
    }),

    defineField({
      name: 'sortOrder',
      title: 'Sort Order',
      type: 'number',
      initialValue: 0,
    }),

    // ── 3D Yerleşim ─────────────────────────────────────────
    // Lambader gibi koleksiyonlarda parçalar üst üste dizilir (taban →
    // gövdeler → başlık). Masa lambası, aplik, sarkıt gibi koleksiyonlarda
    // ise her parça Blender'da kaydedildiği KONUMDA durur (ortak orijin).
    defineField({
      name: 'layoutMode',
      title: '3D Yerleşim',
      description:
        'Üst üste: parçalar dikey olarak istiflenir (lambader). Blender konumu: her parça STL dosyasındaki kendi konumunda durur, müşteri taban/gövde/başlık seçer. Montajlı model: sarkıt/aplik/masa lambası — müşteri bir MODEL seçer (Studio > Montajlı Modeller), modelin her parçasını ayrı renklendirir; parça sayısı modelden modele değişebilir. Modüler lambader: müşteri taban, boru boyu, rakor ve başlık seçer (Studio > Modüller); koleksiyonun Montajlı Modelleri hazır başlangıç olarak listelenir. Blender konumu ve Montajlı modelde tüm parçaları ORTAK ORİJİNLE ve Y yukarı dışa aktarın.',
      type: 'string',
      options: {
        list: [
          { title: 'Üst üste (taban → gövde → başlık)', value: 'stack' },
          { title: 'Blender konumu (ortak orijin)', value: 'assembled' },
          { title: 'Montajlı model (her model kendi parça seti, her parça ayrı renk)', value: 'model' },
          { title: 'Modüler lambader (taban + boru boyu + rakor + başlık)', value: 'modular' },
        ],
        layout: 'radio',
      },
      initialValue: 'stack',
    }),
    defineField({
      name: 'productClass',
      title: 'Ürün sınıfı (Daimi Envanter)',
      description:
        'Bu koleksiyonun Montajlı Modelleri anasayfadaki §2 Daimi Envanter\'de ve Envanter sayfasında OTOMATİK kart olarak listelenir; hangi sınıfın altında görüneceğini seçin. Boşsa: Sarkıt. Bir modeli listeden çıkarmak için modelde "Aktif"i kapatın ya da bir ürün belgesini o modele bağlayın (ürün kartı onun yerine geçer).',
      type: 'string',
      options: { list: LIGHT_CLASSES.map((c) => ({ title: `${c.code} — ${c.tr}`, value: c.value })) },
      initialValue: 'pendant',
      hidden: ({ document }) => document?.layoutMode !== 'model' && document?.layoutMode !== 'modular',
    }),
    defineField({
      name: 'hangFromCeiling',
      title: 'Asılı (tavandan)',
      description:
        'Sarkıt gibi ürünler için: model zemine oturmaz, en üst noktasından asılı gibi havada gösterilir. Sadece "Blender konumu" ve "Montajlı model" yerleşiminde geçerli.',
      type: 'boolean',
      initialValue: false,
      hidden: ({ document }) => document?.layoutMode !== 'assembled' && document?.layoutMode !== 'model',
    }),

    // ── Gövde (Body) Sayısı Sınırları ─────────────────────────
    // Custom Registry'de bu koleksiyon için eklenebilecek gövde katmanı
    // sayısı. Boş bırakılırsa kodtaki varsayılan kullanılır (min 0, max 5 —
    // bkz. src/lib/store/configurator.ts, DEFAULT_BODY_LIMITS).
    defineField({
      name: 'minBodyLayers',
      title: 'Minimum Gövde Sayısı',
      description: 'Tasarımı kaydedebilmek için eklenmesi gereken en az gövde sayısı. 0 = gövde opsiyonel. Boşsa: 0',
      type: 'number',
      initialValue: 0,
      hidden: ({ document }) => document?.layoutMode === 'model' || document?.layoutMode === 'modular',
      validation: (R) => R.integer().min(0),
    }),
    defineField({
      name: 'maxBodyLayers',
      title: 'Maksimum Gövde Sayısı',
      description: 'Eklenebilecek en fazla gövde sayısı. 0 = bu koleksiyonda gövde yok (Gövde sekmesi gizlenir). Boşsa: 5',
      type: 'number',
      initialValue: 5,
      hidden: ({ document }) => document?.layoutMode === 'model' || document?.layoutMode === 'modular',
      validation: (R) =>
        R.integer()
          .min(0)
          .custom((max, context) => {
            const min = (context.document as { minBodyLayers?: number } | undefined)?.minBodyLayers
            if (typeof max === 'number' && typeof min === 'number' && max < min) {
              return 'Maksimum, minimum değerden küçük olamaz.'
            }
            return true
          }),
    }),

    // ── Donanım Tahsisi & IoT Ücretlendirmesi ──────────────────
    // Custom Registry konfigüratöründe bu koleksiyondan bir tasarım
    // sipariş edildiğinde eklenen ücretler. Kod değişikliği gerektirmeden
    // koleksiyondan koleksiyona farklı fiyatlandırma yapılabilmesi için.
    defineField({
      name: 'hardwareBaseFeeTRY',
      title: 'Donanım Tahsisi — Taban Ücret (TRY)',
      description: 'IoT seçili olmasa bile her zaman eklenen taban ücret. Örn: 1600',
      type: 'number',
      initialValue: 1600,
      validation: (R) => R.required().min(0),
    }),
    defineField({
      name: 'hardwareBaseFeeUSD',
      title: 'Hardware Allocation — Base Fee (USD)',
      description: 'Always-on base fee, even without IoT. E.g. 40',
      type: 'number',
      initialValue: 40,
      validation: (R) => R.required().min(0),
    }),
    defineField({
      name: 'iotFeeTRY',
      title: 'IoT Ek Ücreti (TRY)',
      description: 'IoT seçiliyse taban ücretin ÜZERİNE eklenen ek ücret. Örn: 1200',
      type: 'number',
      initialValue: 1200,
      validation: (R) => R.required().min(0),
    }),
    defineField({
      name: 'iotFeeUSD',
      title: 'IoT Surcharge (USD)',
      description: 'Added on top of the base fee when IoT is enabled. E.g. 30',
      type: 'number',
      initialValue: 30,
      validation: (R) => R.required().min(0),
    }),
  ],

  preview: {
    select: { name: 'name', key: 'key.current', media: 'coverImage' },
    prepare({ name, key, media }) {
      const nameStr = Array.isArray(name)
        ? (name.find((n: { locale: string }) => n.locale === 'en')?.value ?? name[0]?.value ?? '—')
        : '—'
      return { title: nameStr, subtitle: key ?? '', media }
    },
  },
})