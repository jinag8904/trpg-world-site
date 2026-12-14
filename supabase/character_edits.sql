-- 캐릭터 편집 기록 (자기 캐릭터의 한 줄짜리 칸을 사이트에서 바로 고친다)
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 편집 모드에서 저장 → 한 줄 쌓임(검증 전) → 사이트에 바로 보이고 바뀐 칸에 점이 붙음
--       → 진이 관리 화면에서 모아 보고 세계관 파일에 옮겨 적고 배포 → '검증함' 표시 → 점이 사라짐
-- 기록은 지우지 않는다. 되돌리기도 새 기록 한 줄로 쌓인다.

create table if not exists public.character_edits (
  id uuid primary key default gen_random_uuid(),
  character_slug text not null,                       -- 인물 파일 이름 (예: 헤비하라-신쥬)
  fields jsonb not null,                              -- 그 저장 시점의 고칠 수 있는 칸 전체 { "대사": "…", "취미": "…" }
  changed_keys text[] not null default '{}',          -- 이번 저장에서 바뀐 칸 이름
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 1 and 30),
  created_at timestamptz not null default now(),
  verified_at timestamptz                             -- 진이 검증한 때. 비어 있으면 검증 전
);
create index if not exists character_edits_slug_idx on public.character_edits (character_slug, created_at desc);

alter table public.character_edits enable row level security;
drop policy if exists "character_edits_read" on public.character_edits;
create policy "character_edits_read" on public.character_edits for select using (true);
grant select on public.character_edits to anon, authenticated;

-- 사이트에서 고칠 수 있는 칸 (세계관 파일의 칸 이름 그대로)
-- 앞 15칸은 한 줄짜리(이름은 supabase/site_characters.sql, 일러스트는 그림 주소. supabase/character_art.sql 참고), 다음 6칸은 긴 칸(인물 파일의 ## 칸. 외면·내면·소속은 인적사항 줄을 뺀 나머지 글),
-- 관계는 관계 칸 글 전체(사이트의 입력 줄이 파일 모양 글로 바꿔 넣는다)
-- 목록 분류는 인물 목록의 무리·유파(예: "닌자 · 히라사카", 비우면 표를 보고 나눔. supabase/character_groups.sql)
create or replace function private.editable_character_keys()
returns text[] language sql immutable
as $$ select array['이름', '한 줄 소개', '대사', '약칭', '원어 이름', '테마색', '테마곡', '일러스트',
  '직업/소속', '종족', '성별(여/남)', '나이', '취미', '버릇', '사상/신념',
  '배경 이야기', '능력', '연관 자료', '외면', '내면', '소속', '관계', '목록 분류']; $$;

-- 긴 칸 (글자 수 한도 3000자. 관계는 6000자, 나머지 칸은 300자)
create or replace function private.long_character_keys()
returns text[] language sql immutable
as $$ select array['배경 이야기', '능력', '연관 자료', '외면', '내면', '소속']; $$;

-- 이 인물을 고칠 수 있는지: 관리자이거나 그 인물의 창작자
create or replace function private.require_character_editor(p_slug text)
returns public.members language plpgsql stable security definer set search_path = public
as $$
declare m public.members; v_owner text;
begin
  m := private.require_member();
  if public.is_admin() then
    return m;
  end if;
  select c.creator_name into v_owner from public.characters c where c.slug = p_slug;
  if v_owner is null or v_owner <> m.creator_name then
    raise exception 'not_your_character' using errcode = 'P0001';
  end if;
  return m;
end;
$$;

-- 칸 값 검사: 고칠 수 있는 칸만, 값은 글자이고 300자 이하(긴 칸은 3000자, 관계는 6000자 이하)
create or replace function private.check_character_fields(p_fields jsonb, p_changed_keys text[])
returns void language plpgsql immutable
as $$
declare k text;
begin
  if jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'bad_fields' using errcode = 'P0001';
  end if;
  for k in select jsonb_object_keys(p_fields) loop
    if not (k = any (private.editable_character_keys())) then
      raise exception 'bad_field_key' using errcode = 'P0001';
    end if;
    if jsonb_typeof(p_fields -> k) <> 'string' or char_length(p_fields ->> k) >
        (case when k = '관계' then 6000 when k = any (private.long_character_keys()) then 3000 else 300 end) then
      raise exception 'bad_field_value' using errcode = 'P0001';
    end if;
  end loop;
  if coalesce(array_length(p_changed_keys, 1), 0) = 0 then
    raise exception 'no_change' using errcode = 'P0001';
  end if;
  if not (p_changed_keys <@ private.editable_character_keys()) then
    raise exception 'bad_field_key' using errcode = 'P0001';
  end if;
end;
$$;

-- 편집 저장: 칸 전체와 바뀐 칸 이름을 한 줄로 쌓는다.
create or replace function public.save_character_edit(p_character_slug text, p_fields jsonb, p_changed_keys text[])
returns uuid language plpgsql security definer set search_path = public
as $$
declare m public.members; new_id uuid;
begin
  m := private.require_character_editor(trim(p_character_slug));
  perform private.check_character_fields(p_fields, p_changed_keys);
  insert into public.character_edits (character_slug, fields, changed_keys, user_id, nickname)
  values (trim(p_character_slug), p_fields, p_changed_keys, m.user_id, m.display_name)
  returning id into new_id;
  return new_id;
end;
$$;

-- 되돌리기: 고른 기록의 칸 전체를 새 기록으로 다시 쌓는다. (바뀐 칸은 사이트가 지금 값과 비교해서 넘긴다)
create or replace function public.restore_character_edit(p_id uuid, p_changed_keys text[])
returns uuid language plpgsql security definer set search_path = public
as $$
declare e public.character_edits; m public.members; new_id uuid;
begin
  select * into e from public.character_edits where id = p_id;
  if e.id is null then
    raise exception 'edit_not_found' using errcode = 'P0001';
  end if;
  m := private.require_character_editor(e.character_slug);
  perform private.check_character_fields(e.fields, p_changed_keys);
  insert into public.character_edits (character_slug, fields, changed_keys, user_id, nickname)
  values (e.character_slug, e.fields, p_changed_keys, m.user_id, m.display_name)
  returning id into new_id;
  return new_id;
end;
$$;

-- 진만: 검증 전 기록을 한꺼번에 '검증함'으로 표시한다.
-- p_before: 관리 화면에서 목록을 불러온 때. 그 뒤에 새로 들어온 기록은 건드리지 않는다.
create or replace function public.mark_character_edits_verified(p_before timestamptz)
returns integer language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  if not public.is_admin() then
    raise exception 'admin_only' using errcode = 'P0001';
  end if;
  update public.character_edits set verified_at = now()
  where verified_at is null and created_at <= p_before;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function private.editable_character_keys() from public;
revoke all on function private.long_character_keys() from public;
revoke all on function private.require_character_editor(text) from public;
revoke all on function private.check_character_fields(jsonb, text[]) from public;
revoke all on function public.save_character_edit(text, jsonb, text[]) from public, anon;
revoke all on function public.restore_character_edit(uuid, text[]) from public, anon;
revoke all on function public.mark_character_edits_verified(timestamptz) from public, anon;
grant execute on function public.save_character_edit(text, jsonb, text[]) to authenticated;
grant execute on function public.restore_character_edit(uuid, text[]) to authenticated;
grant execute on function public.mark_character_edits_verified(timestamptz) to authenticated;
