-- 퀴즈: 주제별로 인물을 맞히는 놀이. 로그인 없이 누구나 풀고, 점수는 모두 쌓아서 "상위 몇 %"를 낸다.
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, weekly_questions.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 주제(topic): answer(금주의 질문 답), quote(대사), profile(인적사항), belief(사상/신념), theme_song(테마곡), mixed(종합)
-- 대사·인적사항·사상/신념·테마곡 문제는 사이트가 세계관 데이터로 만든다. 금주의 질문 답 문제만 창고에서 꺼낸다:
-- 지난 답은 진만 보는 것이라(weekly_answers 읽기 규칙), 누구 답인지는 빼고 보내고 답을 낸 뒤에만 알려 준다.

create table if not exists public.quiz_results (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('answer', 'quote', 'profile', 'belief', 'theme_song', 'mixed')),
  correct integer not null check (correct >= 0),
  total integer not null check (total between 1 and 1000),
  created_at timestamptz not null default now(),
  check (correct <= total)
);

-- 점수 표는 함수로만 쓰고 읽는다(직접 읽기·쓰기 막음).
alter table public.quiz_results enable row level security;
revoke all on public.quiz_results from anon, authenticated;

-- 답 속 그 인물의 이름(전체 이름과 이름 낱말)을 ○○로 가린다. 긴 것부터 바꾼다.
create or replace function private.mask_character_name(p_body text, p_name text)
returns text language plpgsql immutable
as $$
declare
  v_body text := p_body;
  w text;
begin
  if p_name is null or p_name = '' then return v_body; end if;
  for w in
    select t from (
      select p_name as t
      union
      select regexp_split_to_table(p_name, '\s+')
    ) words
    where t <> ''
    order by char_length(t) desc
  loop
    if char_length(w) = 1 then
      -- 한 글자 이름(예: 앤)은 다른 낱말 속 글자까지 가리지 않게, 앞뒤에 글자가 붙지 않은 것만 가린다.
      v_body := regexp_replace(v_body, '(^|[^가-힣A-Za-z])' || w || '(?=[^가-힣A-Za-z]|$)', '\1○○', 'g');
    else
      v_body := replace(v_body, w, '○○');
    end if;
  end loop;
  return v_body;
end;
$$;

-- 금주의 질문 답 문제: 지난 주들의 답(이번 주 답은 빼고). 누구 답인지는 보내지 않는다.
create or replace function public.quiz_answer_questions()
returns table (id uuid, question_body text, body text)
language sql stable security definer set search_path = public
as $$
  select a.id, r.question_body, private.mask_character_name(a.body, c.name)
  from public.weekly_answers a
  join public.weekly_rounds r on r.week_start = a.week_start
  left join public.characters c on c.slug = a.character_slug
  where a.week_start < public.current_week_start();
$$;

-- 금주의 질문 답 문제 채점: 고른 인물(p_guess_slug, 못 고르면 null)이 맞는지와 정답 인물, 가리지 않은 답을 돌려준다.
create or replace function public.check_quiz_answer(p_answer_id uuid, p_guess_slug text)
returns table (correct boolean, character_slug text, body text)
language sql stable security definer set search_path = public
as $$
  select coalesce(a.character_slug = p_guess_slug, false), a.character_slug, a.body
  from public.weekly_answers a
  where a.id = p_answer_id and a.week_start < public.current_week_start();
$$;

-- 점수 저장: 저장하고 같은 주제에서 상위 몇 %인지 돌려준다(맞힌 비율로 비교, 문제 수가 달라도 같이 본다).
-- 상위 % = (나보다 비율이 높은 기록 수 + 1) / 같은 주제 기록 수 × 100, 올림.
create or replace function public.save_quiz_result(p_topic text, p_correct integer, p_total integer)
returns integer language plpgsql security definer set search_path = public
as $$
declare
  v_ratio numeric;
  v_higher integer;
  v_all integer;
begin
  insert into public.quiz_results (topic, correct, total) values (p_topic, p_correct, p_total);
  v_ratio := p_correct::numeric / p_total;
  select count(*) filter (where correct::numeric / total > v_ratio), count(*)
    into v_higher, v_all
  from public.quiz_results where topic = p_topic;
  return ceil((v_higher + 1) * 100.0 / v_all)::integer;
end;
$$;

revoke all on function private.mask_character_name(text, text) from public;
revoke all on function public.quiz_answer_questions() from public;
revoke all on function public.check_quiz_answer(uuid, text) from public;
revoke all on function public.save_quiz_result(text, integer, integer) from public;
grant execute on function public.quiz_answer_questions() to anon, authenticated;
grant execute on function public.check_quiz_answer(uuid, text) to anon, authenticated;
grant execute on function public.save_quiz_result(text, integer, integer) to anon, authenticated;
