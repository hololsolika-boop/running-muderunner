-- 미친런닝 클라우드 백업: 러닝 기록 + 계정 삭제
-- Supabase 대시보드 > SQL Editor에 붙여 넣고 실행하거나, supabase CLI로 `supabase db push`.

create table if not exists public.runs (
  id          text not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  started_at  timestamptz not null,
  distance_m  integer not null default 0,
  duration_s  integer not null default 0,
  -- 앱의 SavedRun 전체 (기록, 분석, GPS 트랙, 코치 멘트). 삭제하면 null로 비운다
  data        jsonb,
  deleted     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists runs_user_updated on public.runs (user_id, updated_at);

-- updated_at은 서버 시각으로 (기기 시계가 틀려도 동기화가 꼬이지 않게)
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists runs_touch on public.runs;
create trigger runs_touch before insert or update on public.runs
for each row execute function public.touch_updated_at();

-- 본인 기록만 읽고 쓰기
alter table public.runs enable row level security;

drop policy if exists "runs: own select" on public.runs;
drop policy if exists "runs: own insert" on public.runs;
drop policy if exists "runs: own update" on public.runs;
drop policy if exists "runs: own delete" on public.runs;
create policy "runs: own select" on public.runs for select to authenticated using ((select auth.uid()) = user_id);
create policy "runs: own insert" on public.runs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "runs: own update" on public.runs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "runs: own delete" on public.runs for delete to authenticated using ((select auth.uid()) = user_id);

-- 위치정보법 제16조 제2항: 개인위치정보 수집·이용·제공 사실 확인자료 자동 기록 (최소 6개월 보관)
-- 러닝 기록(GPS 경로 포함)이 서버에 들어오거나 지워질 때마다 한 줄. 이용자는 읽기만, 쓰기는 트리거만
create table if not exists public.location_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  run_id     text not null,
  action     text not null check (action in ('collect', 'delete')),
  purpose    text not null default '러닝 기록 클라우드 백업',
  at         timestamptz not null default now()
);
create index if not exists location_log_user on public.location_log (user_id, at);
alter table public.location_log enable row level security;
drop policy if exists "location_log: own select" on public.location_log;
create policy "location_log: own select" on public.location_log for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.log_location() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted and (tg_op = 'INSERT' or not old.deleted) then
    insert into public.location_log (user_id, run_id, action) values (new.user_id, new.id, 'delete');
  elsif not new.deleted and new.data ? 'track' then
    insert into public.location_log (user_id, run_id, action) values (new.user_id, new.id, 'collect');
  end if;
  return new;
end $$;

drop trigger if exists runs_location_log on public.runs;
create trigger runs_location_log after insert or update on public.runs
for each row execute function public.log_location();

-- 6개월 지난 확인자료 지우기: Supabase > Database > Extensions에서 pg_cron을 켠 뒤 한 번 실행
-- select cron.schedule('location-log-retention', '0 4 * * *', $$delete from public.location_log where at < now() - interval '6 months'$$);

-- 앱 안 '계정 삭제' (App Store 5.1.1(v), Google Play 계정 삭제 정책)
-- 계정을 지우면 runs는 on delete cascade로 같이 지워진다
create or replace function public.delete_my_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  insert into public.location_log (user_id, run_id, action, purpose)
    select uid, id, 'delete', '계정 삭제' from public.runs where user_id = uid and not deleted;
  delete from public.runs where user_id = uid;
  delete from auth.users where id = uid;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
