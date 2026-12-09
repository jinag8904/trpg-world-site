# TRPG 통합세계 사이트

친구들과 함께한 TRPG 세계관을 구경하고, 빈칸에 답하고, 설정을 제안하는 사이트.

- 설정 원본: 진의 세계관 폴더. 경로는 `site.config.json`에 적는다. 이 파일은 Git에 올리지 않으니, 처음에는 `site.config.example.json`을 복사해 만들고 `worldDir`을 채운다.
- `src/data/world.json`은 스크립트가 만든다. 직접 고치지 않는다.

## 실행
- `npm run dev` : 설정 원본을 읽어 데이터를 만들고, 개발 서버를 켠다 (http://localhost:5173)
- `npm run data` : 데이터와 `supabase/characters.sql`만 다시 만든다
- `npm run build` : 데이터를 만들고 `dist/`에 배포용 파일을 만든다
- `npm run deploy` : 배포용 파일을 만들어 `gh-pages` 브랜치에 올린다. 1~2분 뒤 https://jinag8904.github.io/trpg-world-site/ 에 반영된다. 세계관 파일을 고친 뒤에는 이걸 다시 실행한다.
- `npm run inbox` : 관리자가 처리할 것을 한꺼번에 뽑는다. 처리 전 답변·자유 질문 답·수정 제안(새로 들어옴·승인됨·보류함)은 반영할 자리(세계관 파일 › 항목)별로, 관리자가 마지막으로 확인한 뒤 달린 댓글, 검증 전 캐릭터 편집까지 함께 나온다(`npm run inbox -- all`은 상태와 상관없이 전부). Claude에게 "관리할 거 정리해줘"라고 하면 이걸로 모아 반영한다.

## 창고(Supabase) 연결
1. Supabase에서 프로젝트를 만든다.
2. Authentication → Providers → Email에서 **Confirm email**을 끈다. (친구들이 가입하자마자 로그인할 수 있게)
3. SQL Editor에 `supabase/schema.sql` 내용을 붙여 넣고 Run 한다. 여러 번 실행해도 괜찮다.
4. 같은 파일 맨 아래 주석을 보고 차례대로 한다.
   - 초대 코드 정하기
   - `supabase/characters.sql` 실행하기 (`npm run data`가 만든다. 캐릭터가 바뀔 때마다 다시 실행)
   - 사이트에서 가입하고 창작자 이름 '진'으로 등록한 뒤, 관리자 등록 줄 실행하기
5. `.env.example`을 복사해 `.env.local`을 만들고, 프로젝트 주소(https://<프로젝트 ID>.supabase.co)와 Publishable key를 채운다.
6. `npm run dev`를 다시 켠다.

- `.env.local`은 Git에 올라가지 않는다.
- Secret key(sb_secret_)는 어디에도 넣지 않는다.

## 참여와 승인 흐름
- 친구들은 계정 페이지에서 이메일·비밀번호로 가입하고, 처음 한 번만 초대 코드를 넣고 자기 창작자 이름을 골라 등록한다.
- 사이트에 보이는 닉네임은 본인이 바꾸고, 창작자 이름은 진만 관리 화면에서 바꾼다.
- 상태: 새로 들어옴 → 승인됨 → 반영됨. 거절됨도 있다. 답변·제안 카드에는 승인·거절 버튼만 있고, 켜진 버튼을 다시 누르면 취소된다.
  - 인물에 대한 답·제안은 그 인물의 창작자가, 세계 전체에 대한 것은 진이 승인한다.
  - 반영됨은 관리자만 관리 화면에서 표시한다. Claude와 검증하고 세계관 파일에 적은 뒤 표시한다.

## 최근 바뀐 것 (홈)
- 최근 7일 동안의 캐릭터 편집과 새 제안(거절된 것 빼고)을 홈에 보여 준다. 새로 저장하면 배포 없이 바로 나온다.
- 같은 날 같은 사람이 같은 인물을 고친 것은 한 줄로 묶는다. 묶인 편집이 모두 검증됐거나 제안이 반영됨이면 "반영됨", 아니면 "반영 전".
- 맨 위의 마지막 배포 시각은 배포할 때 만든 데이터 시각이다.
- 기간·처음 보이는 줄 수는 `src/data/settings.json`(`recentDays`, `recentInitialRows`).
- 사이트 새 기능 소식은 `src/data/siteNews.json`에 배포할 때 한 줄씩 적는다(`date`, `text`). 작은 수정은 적지 않는다.

## 금주의 질문
- `supabase/weekly_questions.sql`을 SQL Editor에서 실행해 둔다(2026-12-09 실행함).
- 진이 관리 화면 "금주의 질문" 탭에서 질문 목록을 쌓는다. 매주 월요일 0시(한국 시간)에 다음 순서 질문으로 바뀌고, 끝까지 가면 처음부터 다시.
- 로그인한 창작자가 자기 캐릭터마다 답 하나(200자, `weeklyAnswerMaxLength` / DB `private.settings`의 `weekly_answer_max_length`). 그 주 안에는 고치고 지울 수 있다.
- 이번 주 답만 누구나 보고, 지난 답은 관리자만 본다(나중에 "누구 답일까?" 퀴즈에 쓴다). 답은 프로필에 기록하지 않는다.
