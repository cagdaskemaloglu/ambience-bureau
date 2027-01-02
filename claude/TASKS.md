# TASKS.md — The Ambience Bureau

> Öncelik sırasına göre değil, kategoriye göre gruplanmıştır. Bir görevi
> tamamladığınızda buradan silin ve gerekirse `CURRENT_STATUS.md`'deki
> "Çalışan Özellikler" listesine taşıyın. Yeni bir eksik/fikir bulduğunuzda
> ilgili kategoriye ekleyin.
>
> **Son gözden geçirme:** 2026-11-21.

---

## 🔴 Karar Bekleyen / Netleştirilmesi Gereken

- [ ] **Mobil uygulama <-> web sitesi "sahip olunan tasarım" API'si.**
      Uygulama STL'leri zaten siteden (`public/parts/stl/`) çekiyor, ama
      müşterinin satın aldığı tam tasarımı (parça+malzeme) öğrenemiyor.
      Karar verilmesi gerekenler:
      - Kaynak `custom_designs.design_data` mı, yoksa Sanity'deki `owned`
        ürünün `configuratorParts` alanı mı olacak?
      - Kimlik doğrulama: `certificate_no` (dossier'deki QR) ile mi,
        kullanıcı hesabıyla mı? (`registry_no` asla kimlik olarak kullanılmaz.)
- [x] **STL'lerin iki kopyası** — 20 Ara 2026: tek kaynak Sanity. Uygulamanın
      manifest'i Sanity'den canlı üretiliyor, STL'ler Sanity CDN'e yönleniyor
      (CLAUDE.md §11). Eski `public/parts/stl` kopyaları yedek olarak duruyor.
- [x] **Helical + orbital kaldırıldı (20 Ara 2026).** Koleksiyonlar askıda; akıllı seri üretim
      yalnızca extruded conduit. Sanity'den 23 belge silindi (13 helical parça, 6 Helical Nodes +
      1 Orbital ürünü, 1 drop, `helical_nodes` + `orbital_regulation` koleksiyonları); yedek
      yerelde `backups/sanity-helical-orbital-2026-12-20.json` (git dışı). Bu ürünlere bağlı test
      siparişleri (TAB-2026-032FC, 5DC64 …) ürün görselini/özelliklerini artık göstermez.
- [x] **Atölye yazıcısı (21 Ara 2026)** — CLAUDE.md §11a. Kalan: `lamp_units`
      migration'ı Supabase'de çalıştırılmalı; LED/ses/düğme seçimi siparişe/ürüne
      eklenecek (müşteri seçimi kararı bekliyor), o zamana kadar yazıcıya elle.
- [x] **Part ID'lerin düzeltilmesi (20 Ara 2026, extruded üçü yapıldı).** 138 parçadan 123'ü
      kurala uymuyor (`scripts/check-part-ids.mjs`). Lambalarda kullanılanlar
      AYNEN rapordaki ada çevrilmeli: `taban-01` → `base01`, `govde-01` → `body02`,
      `head-01` → `head01` (20 Ara 2026: yalnızca extruded akıllı üretimde; helical/orbital
      askıda — diğer ID'ler yalnızca uyarı verir, kaydı engellemez).
      Eski sipariş/taslak kayıtlarındaki `design_data.parts[].partId` metin
      olarak eski ID'de kalır (yalnızca görüntüde).
- [ ] **Daimi Envanter ürünlerinin envanter kodu düzeni.** `ENV-S-012`
      önerildi (sınıf harfi + sıra). Onaylanırsa Studio'da otomatik
      öneri (RegistryNoHint benzeri) eklenebilir.

- [ ] **Reklam pikseli (Meta):** kod `30e2a5d` commit'inde hazır, yayında değil. Reklam verme
      kararı çıkarsa çerez onayıyla birlikte ele alınacak; çerezsiz sayaç ondan bağımsız çalışıyor.

## 🟠 Teknik Borç / Sağlamlaştırma

- [ ] Sepetin tamamı krediyle karşılanırsa PayTR 0 tutarı kabul etmez; böyle bir sipariş açılamıyor.
- [ ] **Mobil uygulama:** "Blender konumu" (`layoutMode: assembled`) ve
      "Montajlı model" (`layoutMode: model`, `lampModel`) koleksiyonlarını
      ve sabit parçaları (`isFixed`) uygulamada destekleyin (`ESPTest`).
- [ ] İlk gerçek sarkıt modellerini Studio'da (Koleksiyon: Montajlı model,
      Montajlı Modeller altında 1/2/3 parçalı modeller) kurup konfigüratörde
      doğrulayın; ardından `lib/bulletinDemo.ts`'teki örnek koleksiyonları silin.
- [ ] Sipariş e-postası/admin ekranında Montajlı Model siparişlerinin parça
      adlarıyla ("Gövde — Kırmızı") okunduğunu kontrol edin (şu an satırlar
      slotType 'body' olarak kaydediliyor).

- [x] **Güvenlik:** `/api/checkout` fiyatı, adı ve para birimini sunucuda
      belirliyor (`src/lib/serverPricing.ts`, 2026-12-31).
- [x] **Güvenlik:** Supabase'de dışarıdan yazma kapatıldı (2026-12-31,
      `supabase/migrations/20261231_guard_writes.sql`).
- [x] Üründe olmayan vaatler kaldırıldı (2027-01-01): sesli komut, QR ile
      eşleştirme, uzaktan kontrol; sertifika ve ürün kartı da düzeltildi.
      Lamba yalnızca aynı Wi-Fi ağında, uygulamadan yönetilir.
- [x] "Sertifikalı" ibaresi kaldırıldı (2027-01-02, DESIGN.md): ekranda "Numaralı".
      Garanti belgesindeki kanıtsız "GÜVENLİK: SINIF II" ve sertifikadaki "hash"
      cümlesi de çıktı. Koyu temada görünmeyen form yazıları düzeltildi
      (`globals.css` → zemini olmayan input/textarea/select).
- [x] Standart lambanın (ampul + anahtar) belgeleri ayrıldı (2027-01-01):
      şablonlarda `<!--akilli-->` / `<!--standart-->` bölümleri, seçim
      `isSmartItem` (`src/lib/orders/smart.ts`). İngilizce garanti belgesi
      geri getirildi (86bf87b üzerine auth kodu yazmıştı).
- [ ] Standart lambanın ürün kartına duy tipini ve en yüksek ampul gücünü
      (W) yazın.
- [x] Sipariş kendiliğinden "Kargoda" olmuyor; paketlemede bekliyor
      (2026-12-31, bkz. `CURRENT_STATUS.md` #3a).

- [ ] Elle uygulanan tüm Supabase değişikliklerini (order_documents,
      certificate_no, order_status.received, orders.locale/tracking_number/
      admin_note, Bureau Credits kolonları + `grant_bureau_credits`,
      service_requests, storage bucket'ları) `supabase/migrations/`
      altında numaralı dosyalar olarak repoya ekleyin; `applications.sql`'i
      de README'deki kurulum adımlarına yazın.
- [ ] iyzico kalıntılarını temizleyin: `api/checkout/callback/`,
      `api/iyzico-test/`, `IyzicoPaymentForm.tsx`, `iyzipay-ts` bağımlılığı,
      `product.ts`'teki eski iyzico yorumu.
- [ ] `orders` tablosuna ayrı `paytr_*` kolonları açıp (veya mevcutları
      yeniden adlandırıp) `iyzico_payment_id`/`iyzico_token`'ın PayTR
      verisi taşımasına son verin ("Faz 4").
- [ ] `.env.local.example`'a `ADMIN_API_SECRET`, `GITHUB_REPO`,
      `GITHUB_ACTIONS_TOKEN`, `CONTACT_EMAIL` ekleyin; Vercel'de
      tanımlı olduklarını doğrulayın.
- [ ] `/api/admin/*` route'larının yetkilendirmesini (şu an
      `x-admin-secret`) Supabase Auth rolü + RLS ile güçlendirin.
- [ ] `backup.tar.gz`'yi repodan çıkarın ve `.gitignore`'a ekleyin.
- [ ] Bloom/ışık parametrelerini (`MAX_INTENSITY`, `MAX_HEAD_GLOW`,
      `luminanceThreshold`, `intensity`, `radius`) gerçek ürünlerle test
      edip nihai değerlere sabitleyin.

## 🟡 Eksik Görsel/İçerik (kod hazır, dosya/veri bekleniyor)

- [ ] Sanity Studio'da ilk Daimi Envanter ürünlerini girin (Satış Rejimi:
      Daimi Envanter, sınıf, envanter kodu, stok adedi).
- [ ] `/tr/archive/test` ve `test-2` test yazılarını yayından kaldırın
      (jüri bunları placeholder içerik olarak yakaladı).
- [ ] Siteye 1200x630 bir og:image tasarlayıp ekleyin (şu an hiçbir
      sayfada yok).

- [ ] `public/documents/google-play-qr.png` ekleyin (ya da App Store'daki
      gibi Google Play linkinden üretilecek şekilde `qr.ts`'i güncelleyin).
- [ ] Sanity Studio'da mevcut `product` kayıtlarında `netWeightKg`,
      `firmwareVersion`, `assetSubtype` alanlarını doldurun (boşsa belgede
      "—" görünür).
- [ ] Sanity Studio'da mevcut `collection` kayıtlarında
      `hardwareBaseFeeTRY/USD`, `iotFeeTRY/USD`, `minBodyLayers`,
      `maxBodyLayers` alanlarını doldurun (boşsa kod varsayılanı:
      1600 TRY / 40 USD taban, 1200 TRY / 30 USD IoT, gövde 0–5).
- [ ] Spin-frame'i olmayan configurable/owned ürünler için
      `npm run spin-frames` çalıştırın.

## 🟢 İyileştirme Fikirleri (acil değil)

- [ ] Custom Registry paneli için "E: Üç sütunlu profesyonel konfigüratör
      düzeni" seçeneği konuşuldu ama uygulanmadı.
- [ ] Bölge Bürosu / Tasarım Departmanı başvurularını admin panelinde
      listeleyip durumlarını (`new → reviewing → approved/rejected`)
      yönetme ekranı (şu an sadece veritabanına + e-postaya düşüyor).
- [ ] `owned` ürünlerin sahip adından gidilecek herkese açık profil
      sayfası (şemada `ownerUserId` hazır, "Faz 3" olarak not edilmiş;
      sayfa yok).
- [ ] E-posta gönderiminin (Resend) gerçek hacme göre ücretsiz plan
      limitlerini aşıp aşmadığını periyodik kontrol edin.
- [x] Dil karşılığı varsayılanı layout'tan kaldırıldı; sayfalar `pageMeta`
      kullanır (2027-01-01).
- [ ] Google Search Console'da site haritasını gönderin (alan adı DNS'te
      doğrulanmış: `google-site-verification` kaydı var).

## ✅ Bu listeye YENİ görev eklerken

Kısa, eyleme dönüştürülebilir cümleler kullanın ("X'i Y yap" formatında).
Bir görev birden fazla dosyayı etkiliyorsa, `ARCHITECTURE.md`'deki ilgili
bölüme referans verin ki gelecekteki bir geliştirici/AI bağlamı hızlıca
yakalayabilsin.
