-- ════════════════════════════════════════════════════════════════
-- Ziyaret sayacı — Supabase Dashboard → SQL Editor'de bir kez çalıştırın.
-- Yalnızca GÜNLÜK TOPLAMLAR tutulur: "2 Ocak, kaynak, instagram, 14" gibi.
-- Kişi, IP adresi, çerez ya da oturum kaydı YOKTUR.
-- Tekrar çalıştırmak zarar vermez; sayılar silinmez.
-- ════════════════════════════════════════════════════════════════
begin;

create table if not exists public.site_stats (
  day    date    not null,
  metric text    not null,             -- ziyaret, kaynak, cihaz, ulke, dil, adim, urun
  key    text    not null default '',  -- ör. instagram, telefon, TR, sepet
  n      integer not null default 0,
  primary key (day, metric, key)
);

-- Yalnızca sunucu (service role) erişir; politika YOK = tarayıcıdan okunamaz/yazılamaz.
alter table public.site_stats enable row level security;
revoke all on public.site_stats from anon, authenticated;
grant select, insert, update, delete on public.site_stats to service_role;

-- [{"m":"kaynak","k":"instagram"}, ...] → bugünün (Türkiye saati) sayılarını 1 artırır.
-- Sıralama sabit: aynı anda gelen iki ziyaret birbirini kilitlemesin.
create or replace function public.count_site(p_rows jsonb) returns void
language sql set search_path = '' as $$
  insert into public.site_stats as s (day, metric, key, n)
  select (now() at time zone 'Europe/Istanbul')::date, r.m, r.k, 1
    from (select distinct e->>'m' as m, coalesce(e->>'k', '') as k
            from jsonb_array_elements(p_rows) as e) as r
   where r.m is not null
   order by r.m, r.k
  on conflict (day, metric, key) do update set n = s.n + 1;
$$;
revoke execute on function public.count_site(jsonb) from public, anon, authenticated;
grant execute on function public.count_site(jsonb) to service_role;

commit;

select 'Ziyaret sayacı hazır' as sonuc, count(*) as kayit from public.site_stats;
