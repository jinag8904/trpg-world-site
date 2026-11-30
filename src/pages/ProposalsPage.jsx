import Notice from '../components/Notice.jsx'

export default function ProposalsPage() {
  return (
    <section className="page">
      <h1 className="page-title">제안함</h1>
      <p className="muted">설정을 고치거나 새로 더하고 싶을 때 남기는 곳이에요. 제안마다 아래에서 다 같이 토론할 수 있어요.</p>
      <Notice title="제안과 토론은 아직 준비 중이에요">
        저장소를 연결하면 이 자리에서 제안을 남기고, 다른 친구의 제안에 댓글을 달 수 있게 돼요. 친구들은 공식 설정을 직접 바꾸지 않고, 진이 확인한 뒤에 반영해요.
      </Notice>
      <article className="panel">
        <h2 className="panel-title">이렇게 진행돼요</h2>
        <ol className="steps">
          <li><strong>제안</strong> 고치거나 더하고 싶은 설정과 이유를 적어요.</li>
          <li><strong>토론</strong> 다른 친구들이 댓글로 의견을 나눠요.</li>
          <li><strong>확인</strong> 진이 기존 설정과 부딪히지 않는지 살펴봐요. 캐릭터에 관한 제안은 그 캐릭터의 창작자 의견도 들어요.</li>
          <li><strong>반영</strong> 받아들인 제안은 공식 설정에 들어가고, 이 사이트에도 나타나요.</li>
        </ol>
      </article>
    </section>
  )
}
