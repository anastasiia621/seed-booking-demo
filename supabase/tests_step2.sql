-- Проверки шага 2. Запускать в SQL Editor по одной (каждая — новый запрос).
-- Строки begin … set local role — «притворяемся» тестовым гостем.
-- rollback в конце — всё сделанное в проверке отменяется.

-- ===== Проверка 1: правила (ничего не сохраняет) =====
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from public.profiles limit 1)::text, 'role', 'authenticated')::text, true);
set local role authenticated;
select
  public.get_available_times('2027-01-10', 2)    as "1_время",
  public.get_available_times('2027-01-12', 2)    as "2_вторник",
  public.get_available_times('2027-01-10', 7)    as "3_семь_гостей",
  public.create_booking('2027-01-10', '23:00', 2) as "4_в_23_00",
  public.create_booking('2027-01-10', '19:15', 2) as "5_в_19_15",
  public.create_booking('2020-01-01', '19:00', 2) as "6_прошлое",
  public.create_booking('2027-06-02', '19:00', 2) as "7_далеко",
  public.admin_list_bookings('2027-01-10')        as "8_админка_гостем";
rollback;


-- ===== Проверка 2: создаём 4 брони (сохраняет) =====
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from public.profiles limit 1)::text, 'role', 'authenticated')::text, true);
set local role authenticated;
select
  public.create_booking('2027-01-10', '19:00', 2, 'test') as "1_двое",
  public.create_booking('2027-01-10', '19:00', 5)         as "2_пятеро",
  public.create_booking('2027-01-11', '19:00', 2)         as "3_третья",
  public.create_booking('2027-01-13', '19:00', 2)         as "4_четвёртая";
commit;


-- ===== Проверка 3: какие столики выбрались =====
select to_char(b.starts_at at time zone 'Europe/Istanbul', 'DD.MM HH24:MI') as "время",
       t.label as "столик", t.seats as "мест", b.guests as "гостей", b.status as "статус"
from public.bookings b
join public.restaurant_tables t on t.id = b.table_id
order by b.starts_at, t.label;


-- ===== Проверка 4: отмена — можно и слишком поздно (ничего не сохраняет) =====
begin;
insert into public.bookings (user_id, table_id, starts_at, ends_at, guests, comment)
select id, 3, now() + interval '1 hour', now() + interval '3 hours', 2, 'late'
from public.profiles limit 1;
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from public.profiles limit 1)::text, 'role', 'authenticated')::text, true);
set local role authenticated;
select
  public.cancel_booking((select id from public.bookings where guests = 5)) as "1_отмена_заранее",
  public.cancel_booking((select id from public.bookings where comment = 'late')) as "2_отмена_за_час";
rollback;


-- ===== Проверка 5: админ (ничего не сохраняет) =====
begin;
update public.profiles set role = 'admin' where id = (select id from public.profiles limit 1);
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from public.profiles limit 1)::text, 'role', 'authenticated')::text, true);
set local role authenticated;
select
  public.admin_list_bookings('2027-01-10') as "1_список_дня",
  public.admin_set_status((select id from public.bookings where comment = 'test'), 'arrived') as "2_пришёл",
  public.admin_set_status((select id from public.bookings where comment = 'test'), 'hello')   as "3_странный_статус";
rollback;


-- ===== Уборка: удалить тестовые брони =====
delete from public.bookings;
