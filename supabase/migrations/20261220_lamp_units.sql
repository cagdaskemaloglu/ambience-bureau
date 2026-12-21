-- ════════════════════════════════════════════════════════════════
-- Üretilen akıllı lambalar — Supabase Dashboard → SQL Editor'de bir kez çalıştırın.
-- Atölye yazıcısı (scripts/provision.mjs) her lambaya siparişin parça/malzeme
-- reçetesini yazdıktan sonra buraya kaydeder: hangi seri no hangi siparişin
-- kaçıncı lambası, hangi firmware ile, tam olarak ne yazıldı.
-- Aynı kart yeniden yazılırsa YENİ satır eklenir (geçmiş korunur).
-- ════════════════════════════════════════════════════════════════
create table if not exists public.lamp_units (
  id               uuid primary key default gen_random_uuid(),
  serial           text not null,                 -- /whoami serial, ör. AB-489D31E5EE68
  firmware         text,
  order_id         uuid references public.orders(id) on delete set null,
  order_item_id    uuid references public.order_items(id) on delete set null,
  custom_design_id uuid references public.custom_designs(id) on delete set null,
  unit_index       integer not null default 1,     -- kalemdeki adet içinde kaçıncı lamba
  recipe           jsonb not null,                 -- yazılan reçetenin tamamı
  provisioned_at   timestamptz not null default now()
);
create index if not exists lamp_units_serial_idx on public.lamp_units (serial);
create index if not exists lamp_units_order_idx  on public.lamp_units (order_id);

-- Yalnızca sunucu (service role) erişir; politika YOK = istemciden okunamaz/yazılamaz.
alter table public.lamp_units enable row level security;
