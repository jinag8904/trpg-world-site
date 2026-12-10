-- 완성 표시 승인
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 사이트는 칸이 채워졌는지로 은색(basic)·금색(all)을 자동 판정한다(src/lib/completeness.js).
-- 진이 인물 프로필에서 승인한 인물에게만 표시를 붙이고, 사이트에는 승인한 단계와 자동 판정 중 낮은 쪽을 보여 준다.
-- (승인한 뒤 칸이 비면 그동안은 표시를 숨기고, 다시 채우면 다시 보인다)

create table if not exists public.character_badges (
  slug text primary key references public.characters (slug) on delete cascade,
  level text not null check (level in ('basic', 'all')), -- 승인한 단계: basic = 은색, all = 금색
  approved_at timestamptz not null default now()
);

alter table public.character_badges enable row level security;

-- 누구나 읽는다(목록·프로필에 표시를 그리려고). 쓰기·지우기는 진(관리자)만.
drop policy if exists "character_badges_read" on public.character_badges;
create policy "character_badges_read" on public.character_badges for select to anon, authenticated using (true);
drop policy if exists "character_badges_admin_insert" on public.character_badges;
create policy "character_badges_admin_insert" on public.character_badges for insert to authenticated with check (public.is_admin());
drop policy if exists "character_badges_admin_update" on public.character_badges;
create policy "character_badges_admin_update" on public.character_badges for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "character_badges_admin_delete" on public.character_badges;
create policy "character_badges_admin_delete" on public.character_badges for delete to authenticated using (public.is_admin());

grant select on public.character_badges to anon, authenticated;
grant insert, update, delete on public.character_badges to authenticated;
