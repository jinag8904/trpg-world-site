-- 금주의 질문 답변 모아 보기: 지난 주와 이번 주의 모든 답을 누가 썼는지와 함께 내보낸다.
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- weekly_questions.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- weekly_answers 읽기 규칙(지난 답은 진만)은 그대로 두고, 이 함수만 모든 답을 보여 준다.
-- 진이 정함(2026-12-15): 지난 답을 누가 썼는지 누구나 본다. 퀴즈 정답을 여기서 찾아볼 수 있어도 괜찮다.
-- 같은 질문이 다른 주에 또 나오면 사이트가 question_id(없으면 질문 글)로 한 질문으로 묶는다.

create or replace function public.weekly_answer_archive()
returns table (
  id uuid,
  week_start date,
  question_id uuid,
  question_body text,
  character_slug text,
  body text,
  user_id uuid,
  nickname text,
  updated_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  select a.id, a.week_start, r.question_id, r.question_body, a.character_slug, a.body, a.user_id, a.nickname, a.updated_at
  from public.weekly_answers a
  join public.weekly_rounds r on r.week_start = a.week_start
  where a.week_start <= public.current_week_start()
  order by a.week_start desc, a.updated_at desc;
$$;

revoke all on function public.weekly_answer_archive() from public;
grant execute on function public.weekly_answer_archive() to anon, authenticated;

-- 지난 질문에도 답하기 (진이 정함 2026-12-15): 모아 보기의 질문별 화면에서 쓴다.
-- 이번 주 질문용 save_weekly_answer(p_character_slug, p_body)와 이름이 같고, 어느 주 질문인지(p_week_start)만 더 받는다.
-- 자기 캐릭터의 답은 어느 주 것이든 언제든 고치고 지울 수 있다.
create or replace function public.save_weekly_answer(p_week_start date, p_character_slug text, p_body text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  m public.members;
  v_owner text;
  v_max integer;
  v_body text := trim(coalesce(p_body, ''));
  new_id uuid;
begin
  m := private.require_member();
  select c.creator_name into v_owner from public.characters c where c.slug = trim(p_character_slug);
  if v_owner is null or v_owner <> m.creator_name then
    raise exception 'not_your_character' using errcode = 'P0001';
  end if;
  if p_week_start is null or p_week_start > public.current_week_start()
     or not exists (select 1 from public.weekly_rounds where week_start = p_week_start) then
    raise exception 'no_question' using errcode = 'P0001';
  end if;
  select coalesce(nullif(value, '')::integer, 200) into v_max from private.settings where key = 'weekly_answer_max_length';
  v_max := coalesce(v_max, 200);
  if char_length(v_body) = 0 or char_length(v_body) > v_max then
    raise exception 'bad_body' using errcode = 'P0001';
  end if;
  insert into public.weekly_answers (week_start, character_slug, body, user_id, nickname)
  values (p_week_start, trim(p_character_slug), v_body, m.user_id, m.display_name)
  on conflict (week_start, character_slug)
  do update set body = excluded.body, user_id = excluded.user_id, nickname = excluded.nickname, updated_at = now()
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.delete_weekly_answer(p_week_start date, p_character_slug text)
returns void language plpgsql security definer set search_path = public
as $$
declare m public.members; v_owner text;
begin
  m := private.require_member();
  select c.creator_name into v_owner from public.characters c where c.slug = trim(p_character_slug);
  if v_owner is null or v_owner <> m.creator_name then
    raise exception 'not_your_character' using errcode = 'P0001';
  end if;
  delete from public.weekly_answers
  where week_start = p_week_start and character_slug = trim(p_character_slug);
end;
$$;

revoke all on function public.save_weekly_answer(date, text, text) from public, anon;
revoke all on function public.delete_weekly_answer(date, text) from public, anon;
grant execute on function public.save_weekly_answer(date, text, text) to authenticated;
grant execute on function public.delete_weekly_answer(date, text) to authenticated;
