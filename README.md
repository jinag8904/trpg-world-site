# TRPG 통합세계 사이트

친구들과 함께한 TRPG 세계관을 구경하고, 빈칸에 답하고, 설정을 제안하는 사이트.

- 설정 원본: `C:/Users/hamme/OneDrive/덕질/세계관/TRPG-통합세계` (경로는 `site.config.json`)
- `src/data/world.json`은 스크립트가 만든다. 직접 고치지 않는다.

## 실행
- `npm run dev` : 설정 원본을 읽어 데이터를 만들고, 개발 서버를 켠다 (http://localhost:5173)
- `npm run data` : 데이터만 다시 만든다
- `npm run build` : 데이터를 만들고 `dist/`에 배포용 파일을 만든다

## 아직 없는 것
- 질문함 답 제출, 제안함, 토론, 관리 화면: 저장소(Supabase 등)를 연결한 뒤 만든다.
