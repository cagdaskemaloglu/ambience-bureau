'use client'

import { useEffect, useState } from 'react'
import { getAllCollections, getLampModelsByCollection, getLampPartsByCollection } from '@/lib/queries'
import { useConfiguratorStore } from '@/lib/store/configurator'
import type { Stage } from '@/lib/orderStages'
import type { Collection, LampPart } from '@/types'

export type OrderLamp = {
  collectionKey: string
  parts: Array<{ slotType: 'base' | 'body' | 'head'; partId: string; materialId: string }>
  lightColor?: string | null
}

export type OrderProgress = {
  status: string
  productionStep: string | null
  stage: Stage | null
  /** Akıllı (ESP32) değilse yazılım istasyonu yok. */
  smart?: boolean
  /** Siparişin geçeceği istasyonlar (sırasıyla). */
  stages?: Stage[]
  /** Otomatik ilerlemede bir sonraki istasyona geçiş anı (ISO). */
  nextAt?: string | null
  itemCount: number
  lamp: OrderLamp | null
}

/**
 * Siparişin atölyedeki yeri. Ödeme bildirimi (PayTR) onay sayfasından
 * birkaç saniye sonra gelebilir: durum 'pending' iken kısa aralıkla,
 * sonra seyrek yoklanır (admin adımı ilerletince sahne de ilerler).
 */
export function useOrderProgress(orderNumber: string | null, demo?: string | null, demoSmart?: string | null) {
  const [data, setData] = useState<OrderProgress | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!orderNumber && !demo) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | null = null
    let tries = 0
    const qs = new URLSearchParams()
    if (orderNumber) qs.set('order', orderNumber)
    if (demo) qs.set('demo', demo)
    if (demo && demoSmart) qs.set('smart', demoSmart)

    const tick = async () => {
      tries += 1
      try {
        const res = await fetch(`/api/order-progress?${qs}`, { cache: 'no-store' })
        if (!alive) return
        if (!res.ok) {
          setFailed(true)
          if (tries < 6) timer = setTimeout(tick, 5000)
          return
        }
        const json = (await res.json()) as OrderProgress
        if (!alive) return
        setFailed(false)
        setData(json)
        timer = setTimeout(tick, json.status === 'pending' && tries < 24 ? 5000 : 60000)
      } catch {
        if (alive) setFailed(true)
      }
    }
    tick()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [orderNumber, demo, demoSmart])

  return { data, failed }
}

/**
 * Siparişteki lambayı konfigüratör store'una yükler (3B atölye sahnesi
 * LampModel ile çizer). alive(): geç dönen istek eskisinin üstüne yazmasın.
 */
export async function loadOrderLamp(lamp: OrderLamp, alive: () => boolean) {
  const collections = ((await getAllCollections()) ?? []) as Collection[]
  const col = collections.find((c) => (c.key as { current?: string } | undefined)?.current === lamp.collectionKey)
  if (!alive()) return
  const fees = {
    baseTRY: col?.hardwareBaseFeeTRY,
    baseUSD: col?.hardwareBaseFeeUSD,
    iotTRY: col?.iotFeeTRY,
    iotUSD: col?.iotFeeUSD,
  }
  const limits = { min: col?.minBodyLayers, max: col?.maxBodyLayers }
  const store = useConfiguratorStore.getState()

  if (col?.layoutMode === 'model') {
    const models = await getLampModelsByCollection(lamp.collectionKey)
    if (!alive()) return
    store.loadPreset(lamp.collectionKey, [], fees, lamp.parts, limits, { mode: 'model', hangFromCeiling: col.hangFromCeiling, models })
  } else {
    const parts: LampPart[] = await getLampPartsByCollection(lamp.collectionKey)
    if (!alive()) return
    store.loadPreset(lamp.collectionKey, parts, fees, lamp.parts, limits, { mode: col?.layoutMode, hangFromCeiling: col?.hangFromCeiling })
  }
  if (lamp.lightColor) useConfiguratorStore.getState().setLightColor(lamp.lightColor)
}
