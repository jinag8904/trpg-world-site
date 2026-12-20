-- 재생목록 (2026-12-19)
-- 창작자 등록을 마친 친구가 테마곡 재생목록을 만든다. 공개/비공개를 고른다.
-- 보기: 공개는 모두, 비공개는 만든 사람과 진(관리자). 고치기·지우기: 만든 사람과 진.
-- tracks: 곡 목록. [{"slug": "인세인", "videoId": "abc123"}, ...] 순서대로.
-- 창작자별 자동 재생목록은 이 표에 두지 않는다(사이트가 인물 파일로 그때그때 만든다).
-- Supabase SQL Editor에서 실행한다. 여러 번 실행해도 된다.

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  color text not null default '#e0a84e' check (color ~ '^#[0-9a-fA-F]{6}$'),
  is_public boolean not null default true,
  tracks jsonb not null default '[]'::jsonb check (jsonb_typeof(tracks) = 'array' and jsonb_array_length(tracks) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists playlists_owner_idx on public.playlists (owner_id);

alter table public.playlists enable row level security;

drop policy if exists "playlists 보기" on public.playlists;
create policy "playlists 보기" on public.playlists
  for select to anon, authenticated
  using (is_public or owner_id = auth.uid() or public.is_admin());

drop policy if exists "playlists 만들기" on public.playlists;
create policy "playlists 만들기" on public.playlists
  for insert to authenticated
  with check (owner_id = auth.uid() and exists (select 1 from public.members m where m.user_id = auth.uid()));

drop policy if exists "playlists 고치기" on public.playlists;
create policy "playlists 고치기" on public.playlists
  for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists "playlists 지우기" on public.playlists;
create policy "playlists 지우기" on public.playlists
  for delete to authenticated
  using (owner_id = auth.uid() or public.is_admin());

revoke all on public.playlists from anon;
grant select on public.playlists to anon;
grant select, insert, update, delete on public.playlists to authenticated;
