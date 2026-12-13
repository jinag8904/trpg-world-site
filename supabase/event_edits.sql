-- 사건 편집 기록 (진만 사이트에서 사건의 여덟 칸을 고친다)
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, character_edits.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 사건 편집에서 저장 → 한 줄 쌓임(검증 전) → 사이트에 바로 보이고 바뀐 칸에 점이 붙음
--       → "관리할 거 정리해줘" 때 timeline.md에 옮겨 적고 배포 → '검증함' 표시 → 점이 사라짐
-- 기록은 지우지 않는다.

create table if not exists public.event_edits (
  id uuid primary key default gen_random_uuid(),
  event_title text not null,                          -- 사건 이름 (timeline.md의 ## 제목. 예: 뇌신초래)
  fields jsonb not null,                              -- 그 저장 시점의 여덟 칸 전체 { "출처": "…", "전개": "…" } (값은 파일 모양 글)
  changed_keys text[] not null default '{}',          -- 이번 저장에서 바뀐 칸 이름
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  verified_at timestamptz                             -- 진이 검증한 때. 비어 있으면 검증 전
);
create index if not exists event_edits_title_idx on public.event_edits (event_title, created_at desc);

alter table public.event_edits enable row level security;
drop policy if exists "event_edits_read" on public.event_edits;
create policy "event_edits_read" on public.event_edits for select using (true);
grant select on public.event_edits to anon, authenticated;

-- 사건 편집 칸: 이름 + 여덟 칸(timeline.md의 칸 이름 그대로) + 글(세계 역사). 사이트 src/lib/eventEdits.js의 EDIT_KEYS, supabase/site_events.sql과 같게 둔다
create or replace function private.event_field_keys()
returns text[] language sql immutable
as $$ select array['이름', '출처', '요약', '장소', '관련 인물', '사명', '도입', '전개', '결말', '글']; $$;

-- 편집 저장 (진만): 칸 값은 글이고 칸마다 4000자 이하
create or replace function public.save_event_edit(p_event_title text, p_fields jsonb, p_changed_keys text[])
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; k text; new_id uuid;
begin
  m := private.require_member();
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_event_title), '') = '' or char_length(p_event_title) > 100 then
    raise exception 'bad_event' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'bad_fields' using errcode = 'P0001';
  end if;
  for k in select jsonb_object_keys(p_fields) loop
    if not (k = any (private.event_field_keys())) then
      raise exception 'bad_field_key' using errcode = 'P0001';
    end if;
    if jsonb_typeof(p_fields -> k) <> 'string' or char_length(p_fields ->> k) > 4000 then
      raise exception 'bad_field_value' using errcode = 'P0001';
    end if;
  end loop;
  if coalesce(array_length(p_changed_keys, 1), 0) = 0 then
    raise exception 'no_change' using errcode = 'P0001';
  end if;
  if not (p_changed_keys <@ private.event_field_keys()) then
    raise exception 'bad_field_key' using errcode = 'P0001';
  end if;
  insert into public.event_edits (event_title, fields, changed_keys, user_id, nickname)
  values (trim(p_event_title), p_fields, p_changed_keys, m.user_id, m.display_name)
  returning id into new_id;
  return new_id;
end;
$$;

-- 진만: 검증 전 기록을 한꺼번에 '검증함'으로 표시한다. p_before 뒤에 들어온 기록은 건드리지 않는다.
create or replace function public.mark_event_edits_verified(p_before timestamptz)
returns integer language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  update public.event_edits set verified_at = now()
  where verified_at is null and created_at <= p_before;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function private.event_field_keys() from public;
revoke all on function public.save_event_edit(text, jsonb, text[]) from public, anon;
revoke all on function public.mark_event_edits_verified(timestamptz) from public, anon;
grant execute on function public.save_event_edit(text, jsonb, text[]) to authenticated;
grant execute on function public.mark_event_edits_verified(timestamptz) to authenticated;
