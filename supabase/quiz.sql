-- 퀴즈: 주제별로 인물을 맞히는 놀이. 로그인 없이 누구나 풀고, 점수는 모두 쌓아서 "상위 몇 %"를 낸다.
-- Supabase 대시보드 → SQL Editor에 이 파일 내용을 통째로 붙여 넣고 Run 한다.
-- schema.sql, weekly_questions.sql을 먼저 실행해 둔 창고에서 돌린다. 여러 번 실행해도 망가지지 않는다.
--
-- 주제(topic): answer(금주의 질문 답), quote(대사), profile(인적사항), belief(사상/신념), theme_song(테마곡), mixed(종합)
-- 대사·인적사항·사상/신념·테마곡 문제는 사이트가 세계관 데이터로 만든다. 금주의 질문 답 문제만 창고에서 꺼낸다:
-- 누구 답인지는 빼고 보내고 답을 낸 뒤에만 알려 준다. 검토한 답만 낸다(아래).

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

-- 금주의 질문 답 문제는 검토한 답만 낸다(진이 정함 2026-12-15).
-- 지난 답은 처음엔 퀴즈에 들어가지 않는다. 진이 관리를 맡기면 Claude가 검토 전 답을 꺼내
-- 이름을 가린 글(src/lib/quiz.js maskName의 자동 가리기 + 눈으로 고침)을 quiz_body에 넣고 quiz_checked_at을 찍는다.
-- 검토한 뒤 답을 고치면(updated_at이 더 늦으면) 다시 검토할 때까지 빠진다.
alter table public.weekly_answers add column if not exists quiz_body text;
alter table public.weekly_answers add column if not exists quiz_checked_at timestamptz;

-- 예전 함수(창고가 이름을 가리던 것)는 지운다.
drop function if exists public.quiz_answer_questions(jsonb, text[]);
drop function if exists public.quiz_answer_questions();
drop function if exists private.mask_character_name(text, text[], text[]);
drop function if exists private.mask_character_name(text, text);

-- 금주의 질문 답 문제: 지난 주들의 검토한 답(이번 주 답은 빼고). 누구 답인지는 보내지 않는다.
create or replace function public.quiz_answer_questions()
returns table (id uuid, question_body text, body text)
language sql stable security definer set search_path = public
as $$
  select a.id, r.question_body, a.quiz_body
  from public.weekly_answers a
  join public.weekly_rounds r on r.week_start = a.week_start
  where a.week_start < public.current_week_start()
    and a.quiz_checked_at is not null
    and a.quiz_checked_at >= a.updated_at
    and coalesce(trim(a.quiz_body), '') <> '';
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

revoke all on function public.quiz_answer_questions() from public;
revoke all on function public.check_quiz_answer(uuid, text) from public;
revoke all on function public.save_quiz_result(text, integer, integer) from public;
grant execute on function public.quiz_answer_questions() to anon, authenticated;
grant execute on function public.check_quiz_answer(uuid, text) to anon, authenticated;
grant execute on function public.save_quiz_result(text, integer, integer) to anon, authenticated;
