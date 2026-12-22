-- SEED Fethiye — бронь столиков. Шаг 1: data model.
-- Запускать один раз в Supabase: SQL Editor → вставить весь файл → Run.
-- Функции бронирования добавим на шаге 2.

-- Расширение нужно для запрета пересекающихся броней одного столика.
create extension if not exists btree_gist;


-- ============================================================
-- 1. profiles — гости и админы
-- ============================================================
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 80),
  phone       text not null check (char_length(trim(phone)) between 7 and 30),
  role        text not null default 'guest' check (role in ('guest', 'admin')),
  created_at  timestamptz not null default now()
);

-- При регистрации профиль создаётся сам: имя и телефон берутся из формы регистрации.
-- Если их нет (пользователь создан вручную в панели) — ставятся заглушки.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, phone)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), 'Guest'),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'phone'), ''), 'unknown')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Вспомогательная функция для правил доступа: «текущий пользователь — админ?»
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;


-- ============================================================
-- 2. restaurant_tables — столики
-- ============================================================
create table public.restaurant_tables (
  id     smallint generated always as identity primary key,
  label  text not null unique,
  seats  smallint not null check (seats in (2, 4, 6))
);

insert into public.restaurant_tables (label, seats) values
  ('T1', 2), ('T2', 2), ('T3', 2), ('T4', 2),
  ('T5', 4), ('T6', 4), ('T7', 4), ('T8', 4),
  ('T9', 6), ('T10', 6);


-- ============================================================
-- 3. bookings — брони
-- ============================================================
create table public.bookings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  table_id    smallint not null references public.restaurant_tables (id),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  guests      smallint not null check (guests between 1 and 6),
  comment     text check (comment is null or char_length(comment) <= 200),
  status      text not null default 'confirmed'
              check (status in ('confirmed', 'cancelled', 'arrived', 'no_show')),
  created_at  timestamptz not null default now(),

  -- Конец брони позже начала.
  constraint bookings_time_order check (ends_at > starts_at),

  -- Главное правило: один столик нельзя занять двумя активными бронями,
  -- если их время пересекается. Отменённые брони столик не держат.
  -- Бронь 19:00–21:00 и бронь 21:00–23:00 не пересекаются — так можно.
  constraint bookings_no_overlap exclude using gist (
    table_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status in ('confirmed', 'arrived'))
);

create index bookings_starts_at_idx on public.bookings (starts_at);
create index bookings_user_id_idx  on public.bookings (user_id);


-- ============================================================
-- 4. Row Level Security — кто какие строки видит и меняет
-- ============================================================
alter table public.profiles          enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.bookings          enable row level security;

-- profiles: гость видит свой профиль, админ — все. Менять можно только свои имя и телефон.
grant select on public.profiles to authenticated;
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (name, phone) on public.profiles to authenticated;

create policy "profiles: read own or admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());

create policy "profiles: update own name and phone"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- restaurant_tables: видят все, даже без входа (нужно, чтобы показать свободное время). Менять нельзя.
grant select on public.restaurant_tables to anon, authenticated;
revoke insert, update, delete on public.restaurant_tables from anon, authenticated;

create policy "tables: read for everyone"
  on public.restaurant_tables for select to anon, authenticated
  using (true);

-- bookings: гость видит свои брони, админ — все.
-- Создавать, менять и отменять брони напрямую нельзя никому:
-- это будут делать только функции шага 2, после проверки всех правил.
grant select on public.bookings to authenticated;
revoke insert, update, delete on public.bookings from anon, authenticated;

create policy "bookings: read own or admin"
  on public.bookings for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());


-- ############################################################
-- Шаг 2: функции (то же, что в supabase/functions.sql)
-- ############################################################


-- ============================================================
-- Вспомогательные функции (только для внутреннего использования)
-- ============================================================

-- Дата + время по Фетхие → точный момент времени.
create or replace function public._slot_start(p_date date, p_time time)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (p_date + p_time) at time zone 'Europe/Istanbul';
$$;

-- Свободные столики на 2 часа с момента p_start, где помещаются гости.
-- Сначала самые маленькие: на 2, потом на 4, потом на 6.
create or replace function public._free_table_ids(p_start timestamptz, p_guests int)
returns setof smallint
language sql
stable
set search_path = ''
as $$
  select t.id
  from public.restaurant_tables t
  where t.seats >= p_guests
    and not exists (
      select 1 from public.bookings b
      where b.table_id = t.id
        and b.status in ('confirmed', 'arrived')
        and tstzrange(b.starts_at, b.ends_at) && tstzrange(p_start, p_start + interval '2 hours')
    )
  order by t.seats, t.id;
$$;


-- ============================================================
-- 1. get_available_times — свободное время на дату
-- ============================================================
create or replace function public.get_available_times(p_date date, p_guests int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_times jsonb := '[]'::jsonb;
  v_time  time;
  v_start timestamptz;
begin
  if p_guests is null or p_guests < 1 then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_guests');
  end if;
  if p_guests > 6 then
    return jsonb_build_object('ok', false, 'error_code', 'too_many_guests');
  end if;
  if p_date is null or p_date < v_today or p_date > v_today + 30 then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_date');
  end if;
  if extract(isodow from p_date) = 2 then  -- вторник
    return jsonb_build_object('ok', false, 'error_code', 'closed_day');
  end if;

  -- 12:00, 12:30 … 22:00 — всего 21 вариант
  for i in 0..20 loop
    v_time  := time '12:00' + make_interval(mins => 30 * i);
    v_start := public._slot_start(p_date, v_time);
    continue when v_start < now() + interval '1 hour';
    if exists (select 1 from public._free_table_ids(v_start, p_guests)) then
      v_times := v_times || to_jsonb(to_char(v_time, 'HH24:MI'));
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'times', v_times);
end;
$$;


-- ============================================================
-- 2. create_booking — создать бронь
-- ============================================================
create or replace function public.create_booking(
  p_date date,
  p_time time,
  p_guests int,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_today   date := (now() at time zone 'Europe/Istanbul')::date;
  v_comment text := nullif(trim(p_comment), '');
  v_start   timestamptz;
  v_table   smallint;
  v_id      uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error_code', 'not_logged_in');
  end if;
  if p_guests is null or p_guests < 1 then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_guests');
  end if;
  if p_guests > 6 then
    return jsonb_build_object('ok', false, 'error_code', 'too_many_guests');
  end if;
  if v_comment is not null and char_length(v_comment) > 200 then
    return jsonb_build_object('ok', false, 'error_code', 'comment_too_long');
  end if;
  if p_date is null or p_time is null
     or p_time < time '12:00' or p_time > time '22:00'
     or extract(minute from p_time) not in (0, 30)
     or extract(second from p_time) <> 0 then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_time');
  end if;
  if extract(isodow from p_date) = 2 then  -- вторник
    return jsonb_build_object('ok', false, 'error_code', 'closed_day');
  end if;

  v_start := public._slot_start(p_date, p_time);

  if v_start < now() + interval '1 hour' then
    return jsonb_build_object('ok', false, 'error_code', 'too_soon');
  end if;
  if p_date > v_today + 30 then
    return jsonb_build_object('ok', false, 'error_code', 'too_far');
  end if;
  if (select count(*) from public.bookings
      where user_id = v_uid and status = 'confirmed' and starts_at > now()) >= 3 then
    return jsonb_build_object('ok', false, 'error_code', 'limit_reached');
  end if;

  -- Пробуем свободные столики от самого маленького.
  -- Если столик заняли за секунду до нас, база отклонит бронь — тогда берём следующий.
  for v_table in select * from public._free_table_ids(v_start, p_guests) loop
    begin
      insert into public.bookings (user_id, table_id, starts_at, ends_at, guests, comment)
      values (v_uid, v_table, v_start, v_start + interval '2 hours', p_guests, v_comment)
      returning id into v_id;
      return jsonb_build_object('ok', true, 'booking_id', v_id);
    exception when exclusion_violation then
      null;
    end;
  end loop;

  return jsonb_build_object('ok', false, 'error_code', 'slot_taken');
end;
$$;


-- ============================================================
-- 3. cancel_booking — гость отменяет свою бронь
-- ============================================================
create or replace function public.cancel_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error_code', 'not_logged_in');
  end if;

  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'not_found');
  end if;
  if v_booking.user_id <> v_uid then
    return jsonb_build_object('ok', false, 'error_code', 'not_yours');
  end if;
  if v_booking.status <> 'confirmed' or v_booking.starts_at <= now() then
    return jsonb_build_object('ok', false, 'error_code', 'not_active');
  end if;
  if v_booking.starts_at - now() < interval '2 hours' then
    return jsonb_build_object('ok', false, 'error_code', 'too_late');
  end if;

  update public.bookings set status = 'cancelled' where id = p_booking_id;
  return jsonb_build_object('ok', true);
end;
$$;


-- ============================================================
-- 4. admin_list_bookings — все брони дня (только админ)
-- ============================================================
create or replace function public.admin_list_bookings(p_date date, p_search text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(trim(p_search), '');
  v_list   jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error_code', 'not_logged_in');
  end if;
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error_code', 'not_admin');
  end if;
  if p_date is null then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_date');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id',      b.id,
           'time',    to_char(b.starts_at at time zone 'Europe/Istanbul', 'HH24:MI'),
           'name',    p.name,
           'phone',   p.phone,
           'guests',  b.guests,
           'table',   t.label,
           'comment', b.comment,
           'status',  b.status
         ) order by b.starts_at, t.label), '[]'::jsonb)
  into v_list
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  join public.restaurant_tables t on t.id = b.table_id
  where (b.starts_at at time zone 'Europe/Istanbul')::date = p_date
    and (v_search is null
         or p.name  ilike '%' || v_search || '%'
         or p.phone ilike '%' || v_search || '%');

  return jsonb_build_object('ok', true, 'bookings', v_list);
end;
$$;


-- ============================================================
-- 5. admin_set_status — админ отмечает «пришёл», «не пришёл» или отменяет
-- ============================================================
create or replace function public.admin_set_status(p_booking_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error_code', 'not_logged_in');
  end if;
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error_code', 'not_admin');
  end if;
  if p_status is null or p_status not in ('arrived', 'no_show', 'cancelled') then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_status');
  end if;

  update public.bookings set status = p_status where id = p_booking_id;
  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
exception when exclusion_violation then
  -- например, вернуть «пришёл» отменённой брони, когда столик уже занят другой
  return jsonb_build_object('ok', false, 'error_code', 'slot_taken');
end;
$$;


-- ============================================================
-- Кто может вызывать функции
-- ============================================================
-- Вспомогательные — никто снаружи.
revoke execute on function public._slot_start(date, time)            from public, anon, authenticated;
revoke execute on function public._free_table_ids(timestamptz, int)  from public, anon, authenticated;

-- Свободное время — все, даже без входа.
revoke execute on function public.get_available_times(date, int) from public;
grant  execute on function public.get_available_times(date, int) to anon, authenticated;

-- Остальное — только вошедшие. Права админа функции проверяют сами.
revoke execute on function public.create_booking(date, time, int, text)   from public, anon;
revoke execute on function public.cancel_booking(uuid)                   from public, anon;
revoke execute on function public.admin_list_bookings(date, text)        from public, anon;
revoke execute on function public.admin_set_status(uuid, text)           from public, anon;
grant  execute on function public.create_booking(date, time, int, text)   to authenticated;
grant  execute on function public.cancel_booking(uuid)                   to authenticated;
grant  execute on function public.admin_list_bookings(date, text)        to authenticated;
grant  execute on function public.admin_set_status(uuid, text)           to authenticated;
