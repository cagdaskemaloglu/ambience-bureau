'use client'

import { useEffect } from 'react'

/**
 * Dil düğmesi sayfayı istemci tarafında değiştirir; kök <html lang> ise
 * yalnızca ilk yüklemede sunucuda yazılır. lang "tr" kalınca CSS
 * `uppercase` Türkçe kurala göre "i" → "İ" yapar (İngilizce sayfada
 * "DESİGN", "REGİSTER"). Dil değişince lang'i günceller.
 */
export function HtmlLang({ locale }: { locale: string }) {
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])
  return null
}
