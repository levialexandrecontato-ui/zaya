begin;
-- Tema e nome da festa informados no site + avaliações publicadas pelo admin.

create table public.booking_personalizations (
 booking_id uuid primary key references public.bookings(id) on delete cascade,
 theme text not null check (char_length(btrim(theme)) between 2 and 120),
 honoree text check (honoree is null or char_length(btrim(honoree)) between 1 and 120),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.booking_personalizations enable row level security;
alter table public.booking_personalizations force row level security;
revoke all on public.booking_personalizations from public,anon,authenticated;
grant select on public.booking_personalizations to authenticated;
create policy authorized_read on public.booking_personalizations for select to authenticated using ((select zaya_private.is_admin()) or booking_id in (select b.id from public.bookings b join public.profiles p on p.id=b.customer_id where p.auth_user_id=(select auth.uid())));

-- Gravado pelo servidor do site logo após criar a reserva (exige a chave do gateway).
create function zaya_private.booking_personalization_set(p_key text,p_code text,p_theme text,p_honoree text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_booking uuid; v_theme text:=nullif(btrim(regexp_replace(coalesce(p_theme,''),'[\x00-\x1f\x7f]+',' ','g')),''); v_honoree text:=nullif(btrim(regexp_replace(coalesce(p_honoree,''),'[\x00-\x1f\x7f]+',' ','g')),'');
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 if coalesce(p_code,'') !~ '^ZF-[0-9]{6,30}$' or v_theme is null or char_length(v_theme) not between 2 and 120 or char_length(coalesce(v_honoree,'')) > 120 then raise exception 'Invalid personalization' using errcode='22023';end if;
 select id into v_booking from public.bookings where public_code=p_code and status in ('held','awaiting_deposit');
 if v_booking is null then raise exception 'Booking not open' using errcode='22023';end if;
 insert into public.booking_personalizations(booking_id,theme,honoree) values(v_booking,v_theme,v_honoree)
 on conflict (booking_id) do update set theme=excluded.theme,honoree=excluded.honoree,updated_at=now();
 return jsonb_build_object('saved',true);
end $$;
create function public.booking_personalization_set(p_key text,p_code text,p_theme text,p_honoree text) returns jsonb language sql security invoker set search_path='' as $$select zaya_private.booking_personalization_set(p_key,p_code,p_theme,p_honoree);$$;
revoke all on function zaya_private.booking_personalization_set(text,text,text,text),public.booking_personalization_set(text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function zaya_private.booking_personalization_set(text,text,text,text),public.booking_personalization_set(text,text,text,text) to anon;

-- Avaliações de clientes: o admin cadastra e publica; o site mostra só as publicadas.
create table public.testimonials (
 id uuid primary key default gen_random_uuid(),
 customer_name text not null check (char_length(btrim(customer_name)) between 2 and 80),
 body text not null check (char_length(btrim(body)) between 5 and 600),
 rating smallint not null default 5 check (rating between 1 and 5),
 is_published boolean not null default false,
 sort_order integer not null default 0 check (sort_order between 0 and 100000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.testimonials enable row level security;
alter table public.testimonials force row level security;
revoke all on public.testimonials from public,anon,authenticated;
grant select on public.testimonials to anon,authenticated;
grant insert,update,delete on public.testimonials to authenticated;
create policy public_read on public.testimonials for select to anon using (is_published);
create policy authorized_read on public.testimonials for select to authenticated using (is_published or (select zaya_private.is_admin()));
create policy admin_insert on public.testimonials for insert to authenticated with check ((select zaya_private.is_admin()));
create policy admin_update on public.testimonials for update to authenticated using ((select zaya_private.is_admin())) with check ((select zaya_private.is_admin()));
create policy admin_delete on public.testimonials for delete to authenticated using ((select zaya_private.is_admin()));
commit;
