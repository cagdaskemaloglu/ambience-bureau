-- ════════════════════════════════════════════════════════════════
-- Sipariş atölyesi — Supabase Dashboard → SQL Editor'de bir kez çalıştırın.
-- ════════════════════════════════════════════════════════════════

-- 1) Atölye alt adımı ('processing' sırasında): baskı → yazılım (ESP32) →
--    montaj → test → paketleme. NULL ise 'processing' = baskı.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS production_step TEXT;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_production_step_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_production_step_check
  CHECK (production_step IN ('printing', 'firmware', 'assembly', 'testing', 'packing'));

-- 2) Mevcut istasyona giriş anı (otomatik ilerleme süreleri buradan sayılır).
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS stage_started_at TIMESTAMPTZ;

-- 3) Otomatik ilerleme. ESKİ siparişler KAPALI başlar (false) — geçmiş
--    siparişler bir anda "teslim edildi"ye atlamasın; YENİ siparişler açık.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS auto_advance BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.orders ALTER COLUMN auto_advance SET DEFAULT true;

-- 4) Zamanlayıcı: her 15 dakikada bir süresi dolan siparişleri ilerletir.
--    Database → Extensions'tan "pg_cron" ve "pg_net" açık olmalı.
--    <GIZLI_ANAHTAR> yerine Vercel'deki CRON_SECRET (yoksa ADMIN_API_SECRET)
--    değerini yazın.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('advance-orders') where exists (select 1 from cron.job where jobname = 'advance-orders');
select cron.schedule(
  'advance-orders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://www.ambiencebureau.com/api/cron/advance-orders',
    headers := jsonb_build_object('x-cron-secret', '<GIZLI_ANAHTAR>', 'content-type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
