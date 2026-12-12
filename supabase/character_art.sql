-- 캐릭터 그림(일러스트) 올리기
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, character_edits.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 흐름: 편집 모드에서 그림을 고름 → 배경 지우기·그림자 손보기 → 브라우저가 webp(안 되면 png나 jpg)로 줄여 큰 그림·작은 그림 두 장을 저장소에 올림
--       → 편집 칸 '일러스트'에 큰 그림 주소와 얼굴 자리를 적어 저장(다른 칸처럼 검증 전 기록)
--       → 진이 '모두 검증함' 할 때 Claude가 그림을 세계관 폴더 images/에 내려받고 인물 파일 '일러스트:' 줄에 적음
-- 저장소 안 파일 이름: <인물 파일 이름을 16진수로 바꾼 폴더>/<올린 시각>.webp, 작은 그림은 <올린 시각>-small.webp
--   (저장소 파일 이름에 한글을 쓸 수 없어서 폴더 이름을 16진수로 바꾼다)
-- 다시 올려도 예전 그림은 지우지 않는다(편집 기록의 '되돌리기'가 예전 주소를 쓰므로).

-- 그림 저장소: 누구나 볼 수 있다. 한 장 5MB까지, webp·png·jpg만(png는 webp를 못 만드는 브라우저에서 투명한 그림을 올릴 때).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('character-art', 'character-art', true, 5242880, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 이 인물을 고칠 수 있는지(오류 대신 참/거짓): 관리자이거나 그 인물의 창작자
create or replace function public.can_edit_character(p_slug text)
returns boolean language plpgsql stable security definer set search_path = public
as $$
declare v_me text; v_owner text;
begin
  if public.is_admin() then
    return true;
  end if;
  select m.creator_name into v_me from public.members m where m.user_id = auth.uid();
  if v_me is null then
    return false;
  end if;
  select c.creator_name into v_owner from public.characters c where c.slug = p_slug;
  return v_owner is not null and v_owner = v_me;
end;
$$;
revoke all on function public.can_edit_character(text) from public, anon;
grant execute on function public.can_edit_character(text) to authenticated;

-- 올리기: 그 인물을 고칠 수 있는 사람만, 그 인물 폴더에만. 덮어쓰기·지우기는 진이 대시보드에서만 한다.
drop policy if exists "character_art_insert" on storage.objects;
create policy "character_art_insert" on storage.objects for insert to authenticated
with check (
  bucket_id = 'character-art'
  and public.can_edit_character(convert_from(decode((storage.foldername(name))[1], 'hex'), 'UTF8'))
);

-- 편집 칸에 '일러스트'를 더한다 (character_edits.sql의 같은 함수와 같게 둔다)
create or replace function private.editable_character_keys()
returns text[] language sql immutable
as $$ select array['이름', '한 줄 소개', '대사', '약칭', '원어 이름', '테마색', '테마곡', '일러스트',
  '직업/소속', '종족', '성별(여/남)', '나이', '취미', '버릇', '사상/신념',
  '배경 이야기', '능력', '연관 자료', '외면', '내면', '소속', '관계']; $$;
