import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { byHue, creatorStats, reviewOf, STYLE_STEPS, STYLES, TENDENCIES } from '../lib/creatorStats.js'
import { useEditedCharacters } from '../lib/characterEdits.jsx'
import { shortNameOf } from '../lib/world.js'
import { Avatar } from './WeeklyQuestionPage.jsx'
import { Pager } from './CharacterDetailPage.jsx'

// 창작자 한 명의 결과지: 유형 → 총평 → 작풍 → 양쪽 막대 → 테마색 → 창작자 궁합
export default function CreatorPage() {
  const { name } = useParams()
  const characters = useEditedCharacters()
  const { creators, average } = useMemo(() => creatorStats(characters), [characters])
  const creator = creators.find((c) => c.name === name)
  if (!creator) {
    return (
      <section className="page">
        <h1 className="page-title">찾는 창작자가 없습니다</h1>
        <p><Link to="/creators">← 창작자 분석</Link></p>
      </section>
    )
  }
  const review = reviewOf(creator.name)
  const face = creator.characters.find((c) => c.slug === review?.character)
  const colors = byHue(creator.characters)
  // 앞뒤 창작자. 순서는 첫 화면 포스터와 같고 끝에서는 처음으로 돌아간다.
  const at = creators.indexOf(creator)
  const pagerItem = (step) => {
    const c = creators[(at + step + creators.length) % creators.length]
    return { to: `/creators/${encodeURIComponent(c.name)}`, name: c.name, label: c.name, face: c.characters.find((x) => x.slug === reviewOf(c.name)?.character) }
  }
  return (
    <section className="page creator-page">
      <p className="creator-back"><Link to="/creators">← 창작자 분석</Link></p>
      <header className="creator-head" style={face?.themeColor ? { '--creator': face.themeColor } : undefined}>
        {face && <Link className="creator-face" to={`/characters/${face.slug}`} aria-label={`대표 캐릭터 ${face.name}`}><Avatar character={face} /></Link>}
        <div>
          <p className="creator-name">{creator.name}</p>
          <h1 className="page-title">{review?.type || '아직 분석 전'}</h1>
          {review && <p className="creator-summary">{review.summary}</p>}
          {face && <p className="creator-face-name">대표 캐릭터 <Link to={`/characters/${face.slug}`}>{face.name}</Link></p>}
        </div>
      </header>
      {creators.length > 1 && <Pager what="창작자" prev={pagerItem(-1)} next={pagerItem(1)} />}

      <dl className="creator-numbers">
        <div><dt>캐릭터</dt><dd>{creator.characters.length}명</dd></div>
        <div><dt>관계</dt><dd>{creator.relationCount}개</dd></div>
        <div><dt>한 명당 관계</dt><dd>{creator.perCharacter.toFixed(1)}개</dd></div>
      </dl>

      {review && (
        <section className="creator-section">
          <h2>총평</h2>
          {review.review.map((text) => <p key={text} className="creator-review">{text}</p>)}
          <p className="creator-date">Claude(AI)가 프로필을 읽고 쓴 글입니다 · {review.date.replaceAll('-', '. ')}</p>
        </section>
      )}


      {review?.style?.length === STYLES.length && (
        <section className="creator-section">
          <h2>작풍</h2>
          <ul className="creator-styles">
            {STYLES.map(([left, right], i) => <StyleRow key={left} left={left} right={right} value={review.style[i]} />)}
          </ul>
          <p className="creator-date">Claude(AI)가 프로필을 읽고 정했습니다</p>
        </section>
      )}

      <section className="creator-section">
        <h2>종족과 성별</h2>
        <Versus left="인간" right="인간 아님" a={creator.human} b={creator.nonHuman} />
        <Versus left="여캐" right="남캐" a={creator.female} b={creator.male} />
      </section>

      {colors.length > 0 && (
        <section className="creator-section">
          <h2>테마색</h2>
          <div className="creator-colors">
            {colors.map((c) => (
              <Link key={c.slug} to={`/characters/${c.slug}`} title={c.name} aria-label={c.name} style={{ background: c.themeColor }}>
                <span>{shortNameOf(c)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {creator.partners.length > 0 && (
        <section className="creator-section">
          <h2>창작자 궁합</h2>
          <ul className="creator-partners">
            {creator.partners.map((p) => <Partner key={p.name} partner={p} average={average} />)}
          </ul>
          <p className="creator-colors-legend">
            {TENDENCIES.map((t) => <span key={t.label}><i style={{ background: t.color }} />{t.label}</span>)}
          </p>
        </section>
      )}
    </section>
  )
}

// 작풍 한 줄: 양쪽 이름 사이에서 어디쯤인지 점으로 보여 준다. 가운데면 어느 쪽도 강조하지 않는다.
function StyleRow({ left, right, value }) {
  const middle = (STYLE_STEPS + 1) / 2
  const lean = value < middle ? left : value > middle ? right : null
  const far = Math.abs(value - middle)
  const note = !lean ? `${left}과 ${right}의 가운데` : `${lean} 쪽으로 ${far >= 3 ? '많이' : far === 2 ? '꽤' : '조금'} 기움`
  return (
    <li>
      <span className={lean === left ? 'is-strong' : undefined}>{left}</span>
      <span className="creator-style-track" role="img" aria-label={note} title={note}>
        {Array.from({ length: STYLE_STEPS }, (_, i) => <i key={i} className={i + 1 === value ? 'is-on' : undefined} />)}
      </span>
      <span className={lean === right ? 'is-strong' : undefined}>{right}</span>
    </li>
  )
}

// 양쪽 막대: 두 쪽 가운데 어디로 기우는지. 모르거나 어느 쪽도 아닌 캐릭터는 세지 않는다.
function Versus({ left, right, a, b }) {
  if (a + b === 0) return null
  const share = Math.round((a / (a + b)) * 100)
  return (
    <div className="creator-versus">
      <span className={a >= b ? 'is-strong' : undefined}>{left} {share}%</span>
      <span className={b >= a ? 'is-strong' : undefined}>{right} {100 - share}%</span>
      <span className="creator-versus-bar" aria-hidden="true">
        <i className={a >= b ? 'is-strong' : undefined} style={{ flexGrow: a }} />
        <i className={b >= a ? 'is-strong' : undefined} style={{ flexGrow: b }} />
      </span>
    </div>
  )
}

// main: 창작자 평균과 견줘 가장 많이 나온 관계 (이름이 모두 받침으로 끝나서 "이"를 붙인다)
function Partner({ partner, average }) {
  const lift = partner.counts.map((n, i) => (average[i] ? n / average[i] : 0))
  const main = TENDENCIES[lift.indexOf(Math.max(...lift))].label
  return (
    <li>
      <Link to={`/creators/${encodeURIComponent(partner.name)}`}>{partner.name}</Link>
      <span className="creator-partner-note">관계 {partner.total}개 · 평균보다 {main}이 많음</span>
      <span className="creator-partner-bar">
        {TENDENCIES.map((t, i) => partner.counts[i] > 0 && (
          <i key={t.label} title={`${t.label} ${partner.counts[i]}개`} style={{ flexGrow: partner.counts[i], background: t.color }} />
        ))}
      </span>
    </li>
  )
}
