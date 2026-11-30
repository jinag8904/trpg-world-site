import Notice from '../components/Notice.jsx'

export default function AdminPage() {
  return (
    <section className="page">
      <h1 className="page-title">관리</h1>
      <p className="muted">진 전용 화면이에요. 들어온 답과 제안을 모아 보고, 반영함·보류함을 표시해요.</p>
      <Notice title="저장소를 연결한 뒤에 열려요">
        제출과 토론 기능이 생기면 여기서 모아 볼 수 있어요.
      </Notice>
    </section>
  )
}
