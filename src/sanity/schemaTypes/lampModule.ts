import { defineField, defineType, defineArrayMember } from 'sanity'
import { localizedStringField } from './localeHelper'

const KIND_LABEL: Record<string, string> = { base: 'TABAN', pipe: 'BORU', fitting: 'RAKOR', head: 'BAŞLIK' }

/**
 * Modül — "Modüler lambader" koleksiyonlarında (ör. Lysa Form) müşterinin
 * seçtiği bir taban, boru boyu, rakor ya da başlık. Bir veya daha çok Lamp
 * Part'tan oluşur; her (sabit olmayan) parça ayrı renklendirilir.
 *
 * Modüller boru üzerinden birleşir: bkz. src/lib/modular.ts.
 */
export const lampModuleSchema = defineType({
  name: 'lampModule',
  title: 'Modül',
  type: 'document',

  fields: [
    defineField({
      name: 'active',
      title: 'Aktif',
      description: 'Kapalıysa bu seçenek konfigüratörde listelenmez.',
      type: 'boolean',
      initialValue: true,
    }),
    defineField({
      name: 'kind',
      title: 'Tür',
      type: 'string',
      options: {
        list: [
          { title: 'Taban', value: 'base' },
          { title: 'Boru (boy seçeneği)', value: 'pipe' },
          { title: 'Rakor (boru ile başlık arası)', value: 'fitting' },
          { title: 'Başlık', value: 'head' },
        ],
        layout: 'radio',
      },
      validation: (R) => R.required(),
    }),
    defineField({
      name: 'key',
      title: 'Modül Key',
      description: 'Benzersiz anahtar. Örn: "lysa-taban-oval"',
      type: 'slug',
      options: { source: 'key', maxLength: 60 },
      validation: (R) => R.required(),
    }),
    localizedStringField({ name: 'name', title: 'Müşteriye görünen ad', required: true }),
    defineField({
      name: 'collection',
      title: 'Koleksiyon',
      type: 'reference',
      to: [{ type: 'collection' }],
      validation: (R) => R.required(),
    }),
    defineField({
      name: 'parts',
      title: 'Parçalar',
      description:
        'Modülün tüm parçaları (Lamp Part). Tabanda alt adaptör de burada; başlıkta rakoru buraya EKLEMEYİN, ayrı bir "Rakor" modülü yapın. Boruda tek parça olur.',
      type: 'array',
      of: [defineArrayMember({ type: 'reference', to: [{ type: 'lampPart' }] })],
      validation: (R) => R.required().min(1),
    }),
    defineField({
      name: 'lengthMm',
      title: 'Boru boyu (mm)',
      description: 'Örn: 1200. Yüklenen boru dosyası sahnede bu boya uzatılır/kısaltılır.',
      type: 'number',
      hidden: ({ document }) => document?.kind !== 'pipe',
      validation: (R) =>
        R.positive().custom((v, ctx) => ((ctx.document as { kind?: string } | undefined)?.kind === 'pipe' && !v ? 'Boru boyu gerekli.' : true)),
    }),
    defineField({
      name: 'joint',
      title: 'Boru noktası (mm)',
      description:
        "Blender dosyasında boru ekseninin bu modüle değdiği nokta: tabanda borunun ALT ucunun, başlık ve rakorda ÜST ucunun merkezi (Y yukarı). Metre çalışıyorsanız 1000 ile çarpın.",
      type: 'object',
      hidden: ({ document }) => document?.kind === 'pipe',
      fields: [
        defineField({ name: 'x', type: 'number', initialValue: 0 }),
        defineField({ name: 'y', type: 'number', initialValue: 0 }),
        defineField({ name: 'z', type: 'number', initialValue: 0 }),
      ],
      options: { columns: 3 },
    }),
    defineField({
      name: 'yawDeg',
      title: 'Boru etrafında dönüş (derece)',
      description: 'Modül diğerlerine göre ters yönde çizildiyse 180. Boşsa 0.',
      type: 'number',
      hidden: ({ document }) => document?.kind === 'pipe',
    }),
    defineField({
      name: 'fittings',
      title: 'Uyan rakorlar',
      description: 'İlki varsayılandır. Birden fazlaysa müşteri Gövde adımında seçer. Boşsa başlık rakorsuz takılır.',
      type: 'array',
      hidden: ({ document }) => document?.kind !== 'head',
      of: [
        defineArrayMember({
          type: 'reference',
          to: [{ type: 'lampModule' }],
          options: { filter: 'kind == "fitting"' },
        }),
      ],
    }),
    defineField({
      name: 'images',
      title: 'Görseller',
      description: 'İlki seçim kartında gösterilir.',
      type: 'array',
      of: [defineArrayMember({ type: 'image', options: { hotspot: true } })],
      options: { layout: 'grid' },
    }),
    defineField({ name: 'sortOrder', title: 'Sort Order', type: 'number', initialValue: 0 }),
  ],

  preview: {
    select: { name: 'name', key: 'key.current', kind: 'kind', media: 'images.0' },
    prepare({ name, key, kind, media }) {
      const nameStr = Array.isArray(name)
        ? (name.find((n: { locale: string }) => n.locale === 'tr')?.value ?? name[0]?.value ?? '—')
        : '—'
      return { title: nameStr, subtitle: `[${KIND_LABEL[kind as string] ?? '?'}] ${key ?? ''}`, media }
    },
  },
})
