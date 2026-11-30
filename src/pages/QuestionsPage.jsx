import { Link } from 'react-router-dom'
import world from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import Notice from '../components/Notice.jsx'

export default function QuestionsPage() {
  return (
    <section className="page">
      <h1 className="page-title">질문함</h1>
      <p className="muted">이 세계에서 아직 정해지지 않은 것들이에요. 떠오르는 답이 있으면 남겨 주세요. 진이 모아서 하나씩 공식 설정에 반영해요.</p>
      <Notice title="답 제출은 아직 준비 중이에요">
        지금은 질문만 볼 수 있어요. 저장소를 연결하면 이 자리에서 닉네임과 초대 코드로 답을 낼 수 있게 돼요.
      </Notice>

      <article className="panel">
        <h2 className="panel-title">큰 질문 {world.openQuestions.length}개</h2>
        <ol className="question-list">
          {world.openQuestions.map((q) => (
            <li key={q}>
              <Markdown sourceFile="README.md" className="inline">{q}</Markdown>
            </li>
          ))}
        </ol>
      </article>

      <h2 className="section-heading">인물별 빈칸</h2>
      <div className="section-grid">
        {world.blanks.map((b) => (
          <article key={b.slug} className="panel" id={`s-${b.name}`}>
            <h3 className="panel-title">
              <Link to={`/characters/${b.slug}`}>{b.name}</Link>
              <span className="count">{b.items.length}</span>
            </h3>
            <ul className="blank-list">
              {b.items.map((item, i) => (
                <li key={i}>
                  <Markdown sourceFile={`characters/${b.slug}.md`} className="inline">{item}</Markdown>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}
