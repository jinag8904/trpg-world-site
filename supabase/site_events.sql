-- 사이트에서 사건 만들기·지우기·순서 바꾸기 (진만)
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, character_edits.sql, event_edits.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 사건 페이지에서 [+ 사건 추가]·[순서 바꾸기]·[이 사건 지우기] → 창고에 한 줄 → 사이트에 바로 보임
--       → "관리할 거 정리해줘" 때 Claude가 timeline.md에 옮기고(새 사건 칸, 순서 목록, 지운 사건) 배포
--       → 관리 화면에서 [사건 파일에 옮김으로 표시]
-- 사건 이름 칸('이름')과 세계 역사 글 칸('글')은 사건 편집 기록(event_edits)에 함께 쌓인다.
-- 사건은 처음 이름(timeline.md의 ## 제목, 사이트에서 만든 사건은 만들 때의 이름)으로 찾는다. 이름 칸을 고쳐도 이 열쇠는 그대로다.

-- 사이트에서 만든 사건
create table if not exists public.site_events (
  title text primary key check (char_length(title) between 1 and 60),
  kind text not null check (kind in ('session', 'history')),   -- session = 세션 사건(여덟 칸), history = 세계 역사(글 상자)
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  filed_at timestamptz                                          -- timeline.md에 옮긴 때. 비어 있으면 아직 사이트에만 있음
);

-- 지운 사건 (되살리면 줄을 지운다)
create table if not exists public.event_removals (
  event_title text primary key,
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  removed_at timestamptz not null default now(),
  filed_at timestamptz                                          -- timeline.md에서 지운 때. 이 뒤로는 되살릴 수 없음
);

-- 순서: 바꿀 때마다 목록 전체를 한 줄로 쌓는다. 검증 전 마지막 줄이 화면에 쓰인다.
create table if not exists public.event_orders (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('순서', '세계 역사')),
  titles text[] not null,
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  verified_at timestamptz
);
create index if not exists event_orders_kind_idx on public.event_orders (kind, created_at desc);

alter table public.site_events enable row level security;
alter table public.event_removals enable row level security;
alter table public.event_orders enable row level security;
drop policy if exists "site_events_read" on public.site_events;
create policy "site_events_read" on public.site_events for select using (true);
drop policy if exists "event_removals_read" on public.event_removals;
create policy "event_removals_read" on public.event_removals for select using (true);
drop policy if exists "event_orders_read" on public.event_orders;
create policy "event_orders_read" on public.event_orders for select using (true);
grant select on public.site_events, public.event_removals, public.event_orders to anon, authenticated;

-- 사건 편집 칸: 여덟 칸 + 이름 + 글(세계 역사). 사이트 src/lib/eventEdits.js의 EDIT_KEYS와 같게 둔다.
create or replace function private.event_field_keys()
returns text[] language sql immutable
as $$ select array['이름', '출처', '요약', '장소', '관련 인물', '사명', '도입', '전개', '결말', '글']; $$;

-- 순서 목록 확인: 빈 이름·너무 긴 이름·같은 이름 두 번은 막는다
create or replace function private.check_event_titles(p_titles text[])
returns void language plpgsql immutable
as $$
begin
  if p_titles is null or coalesce(array_length(p_titles, 1), 0) > 200 then
    raise exception 'bad_order' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_titles) t where coalesce(trim(t), '') = '' or char_length(t) > 100) then
    raise exception 'bad_order' using errcode = 'P0001';
  end if;
  if (select count(*) from unnest(p_titles)) <> (select count(distinct t) from unnest(p_titles) t) then
    raise exception 'bad_order' using errcode = 'P0001';
  end if;
end;
$$;

-- 새 사건 만들기 (진만): 사건과, 그 자리를 넣은 새 순서 목록을 함께 저장한다.
create or replace function public.create_site_event(p_kind text, p_title text, p_titles text[])
returns text language plpgsql security definer set search_path = public
as $$
declare m public.members; t text; order_kind text;
begin
  m := private.require_member();
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  if p_kind not in ('session', 'history') then
    raise exception 'bad_event' using errcode = 'P0001';
  end if;
  t := regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g');
  if t = '' or char_length(t) > 60 then
    raise exception 'bad_event_name' using errcode = 'P0001';
  end if;
  if t ~ '[\[\]()#|]' then
    raise exception 'bad_event_name_char' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.site_events where title = t) then
    raise exception 'event_name_taken' using errcode = 'P0001';
  end if;
  perform private.check_event_titles(p_titles);
  if not (t = any (p_titles)) then
    raise exception 'bad_order' using errcode = 'P0001';
  end if;
  order_kind := case when p_kind = 'history' then '세계 역사' else '순서' end;
  insert into public.site_events (title, kind, user_id, nickname) values (t, p_kind, m.user_id, m.display_name);
  insert into public.event_orders (kind, titles, user_id, nickname) values (order_kind, p_titles, m.user_id, m.display_name);
  return t;
end;
$$;

-- 순서 바꾸기 (진만)
create or replace function public.save_event_order(p_kind text, p_titles text[])
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; new_id uuid;
begin
  m := private.require_member();
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  if p_kind not in ('순서', '세계 역사') then
    raise exception 'bad_order' using errcode = 'P0001';
  end if;
  perform private.check_event_titles(p_titles);
  insert into public.event_orders (kind, titles, user_id, nickname) values (p_kind, p_titles, m.user_id, m.display_name)
  returning id into new_id;
  return new_id;
end;
$$;

-- 지우기·되살리기 (진만)
create or replace function public.remove_event(p_title text)
returns void language plpgsql security definer set search_path = public
as $$
declare m public.members;
begin
  m := private.require_member();
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_title), '') = '' or char_length(p_title) > 100 then
    raise exception 'bad_event' using errcode = 'P0001';
  end if;
  insert into public.event_removals (event_title, user_id, nickname) values (p_title, m.user_id, m.display_name)
  on conflict (event_title) do nothing;
end;
$$;

create or replace function public.restore_event(p_title text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.event_removals where event_title = p_title and filed_at is not null) then
    raise exception 'already_filed' using errcode = 'P0001';
  end if;
  delete from public.event_removals where event_title = p_title;
end;
$$;

-- 진만: 정리 때 timeline.md에 옮기고 배포한 뒤, p_before까지 들어온 새 사건·지운 사건·순서를 처리됨으로 표시한다.
create or replace function public.mark_site_events_filed(p_before timestamptz)
returns integer language plpgsql security definer set search_path = public
as $$
declare a integer; b integer; c integer;
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  update public.site_events set filed_at = now() where filed_at is null and created_at <= p_before;
  get diagnostics a = row_count;
  update public.event_removals set filed_at = now() where filed_at is null and removed_at <= p_before;
  get diagnostics b = row_count;
  update public.event_orders set verified_at = now() where verified_at is null and created_at <= p_before;
  get diagnostics c = row_count;
  return a + b + c;
end;
$$;

revoke all on function private.event_field_keys() from public;
revoke all on function private.check_event_titles(text[]) from public;
revoke all on function public.create_site_event(text, text, text[]) from public, anon;
revoke all on function public.save_event_order(text, text[]) from public, anon;
revoke all on function public.remove_event(text) from public, anon;
revoke all on function public.restore_event(text) from public, anon;
revoke all on function public.mark_site_events_filed(timestamptz) from public, anon;
grant execute on function public.create_site_event(text, text, text[]) to authenticated;
grant execute on function public.save_event_order(text, text[]) to authenticated;
grant execute on function public.remove_event(text) to authenticated;
grant execute on function public.restore_event(text) to authenticated;
grant execute on function public.mark_site_events_filed(timestamptz) to authenticated;
