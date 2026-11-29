'use client'

import { createContext } from 'react'

/**
 * Anasayfa görüntüleyicisi / gömülü stüdyo bağlamı. true iken sarkıtlar da
 * tavandan asılmaz, ayaklı lamba gibi zemine oturur (oda tavansız ve sabit).
 */
export const StudioViewContext = createContext(false)
