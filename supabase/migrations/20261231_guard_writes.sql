-- Tarayıcıdan (anon / üye anahtarıyla) yazmayı kapatır. Site bu tablolara
-- yalnızca sunucudan (service role) yazdığı için hiçbir akış etkilenmez.
-- 31 Aralık 2026'da canlıda çalıştırıldı.
-- Supabase → SQL Editor'da tamamını çalıştırın. Hata olursa hiçbiri uygulanmaz.
begin;

-- 1) Profil (kredi bakiyesi), sipariş ve tasarım: dışarıdan yazılamaz.
revoke insert, update, delete, truncate
  on public.profiles, public.orders, public.order_items, public.custom_designs
  from anon, authenticated;

drop policy if exists "profiles_update_own"       on public.profiles;
drop policy if exists "orders_insert_own"         on public.orders;
drop policy if exists "order_items_insert_own"    on public.order_items;
drop policy if exists "custom_designs_insert_any" on public.custom_designs;
drop policy if exists "custom_designs_update_own" on public.custom_designs;
drop policy if exists "custom_designs_delete_own" on public.custom_designs;

-- 2) Misafir tasarımları herkese görünmesin; üye yalnızca kendininkini görür.
drop policy if exists "custom_designs_select_own" on public.custom_designs;
create policy "custom_designs_select_own" on public.custom_designs
  for select using (auth.uid() = user_id);

-- 3) Kredi veren fonksiyonu yalnızca sunucu çağırabilsin.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname = 'grant_bureau_credits'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

commit;

-- 4) Rapor (yalnızca okur): sonucu kontrol edin.
select '1 kural' as konu, tablename || ' · ' || policyname as ad, cmd || ' · ' || coalesce(qual, with_check, '') as detay
  from pg_policies where schemaname = 'public'
union all
select '2 dışarıdan yazma izni', table_name || ' · ' || grantee, string_agg(privilege_type, ', ')
  from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
  group by table_name, grantee
union all
select '3 korumasız tablo', relname::text, 'RLS kapalı'
  from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity
union all
select '4 dışarıdan çağrılabilen fonksiyon', p.oid::regprocedure::text, case when p.prosecdef then 'tam yetkili' else 'normal' end
  from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
union all
select '5 zamanlanmış görev', 'pg_cron',
  case when to_regclass('cron.job') is null then 'kurulu değil'
       else query_to_xml('select jobname, schedule, active from cron.job', false, true, '')::text end
order by 1, 2;
