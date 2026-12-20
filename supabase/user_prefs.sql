-- 사용자 설정 (2026-12-19)
-- 계정마다 한 줄. 지금은 휴대폰 아래 탭에 둘 메뉴 넷(bottom_tabs)만 둔다.
-- 나중에 음량·영상 크기·알림 같은 개인 설정도 칸을 더해 여기에 둔다.
-- 각자 자기 줄만 읽고 쓴다. 로그인하지 않은 사람은 브라우저에만 기억한다 (src/lib/userPrefs.js).
-- Supabase SQL Editor에서 실행한다. 여러 번 실행해도 된다.

create table if not exists public.user_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  bottom_tabs text[] check (bottom_tabs is null or (cardinality(bottom_tabs) between 1 and 6)),
  updated_at timestamptz not null default now()
);

alter table public.user_prefs enable row level security;

drop policy if exists "user_prefs 내 것 읽기" on public.user_prefs;
create policy "user_prefs 내 것 읽기" on public.user_prefs
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "user_prefs 내 것 만들기" on public.user_prefs;
create policy "user_prefs 내 것 만들기" on public.user_prefs
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "user_prefs 내 것 고치기" on public.user_prefs;
create policy "user_prefs 내 것 고치기" on public.user_prefs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.user_prefs from anon;
grant select, insert, update on public.user_prefs to authenticated;
