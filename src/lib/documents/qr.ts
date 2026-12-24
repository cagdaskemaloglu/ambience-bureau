import QRCode from 'qrcode'
import { APP_STORE_URL, GOOGLE_PLAY_URL } from '@/lib/storeLinks'

export async function buildDossierQrImgTag(dossierUrl: string): Promise<string> {
  try {
    const dataUrl = await QRCode.toDataURL(dossierUrl, { margin: 0, width: 164 })
    return `<img src="${dataUrl}" alt="QR" style="width:82px;height:82px;" />`
  } catch (err) {
    console.error('[documents/qr] QR üretilemedi:', err)
    return '[ QR ]'
  }
}

export async function buildAppStoreQrImgTag(): Promise<string> {
  try {
    const dataUrl = await QRCode.toDataURL(APP_STORE_URL, { margin: 0, width: 164 })
    return `<img src="${dataUrl}" alt="App Store QR" style="width:82px;height:82px;" />`
  } catch (err) {
    console.error('[documents/qr] App Store QR üretilemedi:', err)
    return '[ QR ]'
  }
}

export async function buildGooglePlayQrImgTag(): Promise<string> {
  try {
    const dataUrl = await QRCode.toDataURL(GOOGLE_PLAY_URL, { margin: 0, width: 164 })
    return `<img src="${dataUrl}" alt="Google Play QR" style="width:82px;height:82px;" />`
  } catch (err) {
    console.error('[documents/qr] Google Play QR üretilemedi:', err)
    return '[ QR ]'
  }
}
