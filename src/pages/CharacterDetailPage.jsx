import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import world, { characterBySlug, colorForAffiliation, shortNameOf, imageSrc, centerOnFace } from '../lib/world.js'
import Markdown from '../components/Markdown.jsx'
import { characterGroups, QuestionCard } from './QuestionsPage.jsx'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import { useEditedCharacter, useEditedCharacters, factKeyOf } from '../lib/characterEdits.jsx'
import UserQuestions from '../components/UserQuestions.jsx'
import { useThemeSong, VolumeBar } from '../lib/themeSong.jsx'
import { EditDot, useCharacterEditForm, EditTopFields, EditSections, EditRelations, EditBar, RemoveCharacter } from '../components/CharacterEditor.jsx'
import { completenessOf, shownLevelOf, useCompleteBadges } from '../lib/completeness.js'
import CompleteBadge, { CompleteBadgeAdmin } from '../components/CompleteBadge.jsx'
import BackgroundList from '../components/BackgroundList.jsx'
import { splitBackgrounds } from '../lib/backgrounds.js'
import { schoolKeyOf, subKeyOf } from '../lib/characterGroups.js'
import { schoolLogoUrl } from '../lib/schoolLogos.jsx'

// 편집 상태에서 탭마다 보이는 긴 칸
const PROFILE_EDIT_KEYS = ['소속', '능력', '외면', '내면', '연관 자료']

const TABS = [
  { id: 'profile', label: '프로필' },
  { id: 'relations', label: '관계' },
  { id: 'history', label: '과거/사건' },
]

// 세 번째 탭에 모으는 칸: 배경 이야기(다듬은 인물 파일의 이름)와 예전 이름 과거/사건
const HISTORY_TITLES = ['배경 이야기', '과거/사건']

// 프로필 탭에서 빼는 칸: 관계·배경 이야기는 자기 탭이 있고, 닮은 사람은 사이트에 보이지 않게 한다.
const NOT_IN_PROFILE = ['관계', ...HISTORY_TITLES, '닮은 사람']

// 칸 안에 [미정]만 있으면 '아직 빈칸'으로 보여 준다.
const isEmpty = (md) => !md || md.replace(/^\s*-\s*/gm, '').replace(/\s+/g, '') === '[미정]'

// 링크 뒤 '#제목'으로 들어왔을 때 그 제목이 있는 탭을 연다.
function tabForSection(section) {
  if (!section) return null
  if (section === '관계') return 'relations'
  if (HISTORY_TITLES.includes(section)) return 'history'
  return 'profile'
}

export default function CharacterDetailPage() {
  const { slug } = useParams()
  const [params, setParams] = useSearchParams()
  // 사이트에서 고친 칸(검증 전)을 파일 내용 위에 덮은 인물 자료
  const { character, values, base, dotKeys, history } = useEditedCharacter(characterBySlug(slug))

  // 테마곡을 틀면 이름 쪽에 영상 칸·소리 막대가 생겨 머리 영역이 길어지고, 머리 영역에 맞춰 늘어나는 그림도 커진다.
  // 그래서 이 인물의 곡이 나오는 동안은 그림을 '영상 칸이 없을 때의 머리 높이'에 묶는다(.is-art-locked).
  // 그 높이 = 지금 머리 높이 − 영상 칸·소리 막대가 차지한 높이 (머리 영역의 최소 높이보다 작아지지는 않음).
  // 지금 모습에서 바로 계산하므로, 곡이 나오는 채로 이 페이지에 들어와도 맞는다.
  const songHere = useThemeSong()?.current?.slug === slug
  const heroRef = useRef(null)
  const [artLock, setArtLock] = useState(0)
  useLayoutEffect(() => {
    const el = heroRef.current
    if (!el || !songHere) { setArtLock(0); return }
    const measure = () => {
      // 곡이 없을 때 테마곡 칸에는 버튼 줄만 있으므로, 테마곡 칸 높이에서 버튼 줄 높이를 뺀 만큼이 늘어난 높이다.
      const box = el.querySelector('.theme-song')
      const buttons = box?.querySelector('.theme-song-buttons')
      const extra = box && buttons ? box.offsetHeight - buttons.offsetHeight : 0
      const minHeight = parseFloat(getComputedStyle(el).minHeight) || 0
      setArtLock(Math.round(Math.max(minHeight, el.offsetHeight - extra)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [songHere, slug])
  const { canModerate, isAdmin } = useAuth()
  // 완성 표시: 진이 승인한 단계(창고)와 자동 판정
  const { bySlug: approvedBySlug } = useCompleteBadges()
  const [editing, setEditing] = useState(false)
  const ed = useCharacterEditForm({ character, values, base, onSaved: () => setEditing(false) })
  // 다른 인물 페이지로 가면 편집 상태를 닫는다.
  useEffect(() => setEditing(false), [slug])
  const file = `characters/${slug}.md`
  const tab = params.get('tab') || tabForSection(params.get('s')) || 'profile'

  // 상대 쪽 관계 줄도 사이트에서 고친 내용(검증 전)으로 읽는다. 양쪽 페이지 문구가 같게 보이도록.
  const allCharacters = useEditedCharacters()
  const relationCards = useMemo(() => (character ? relationCardsOf(character, allCharacters) : null), [character, allCharacters])

  if (!character || !world.files[file]) {
    console.warn(`[CharacterDetailPage] 인물을 찾지 못했어요: ${slug}`)
    return (
      <section className="page">
        <h1 className="page-title">이 인물은 아직 기록에 없습니다</h1>
        <Link to="/characters">인물 목록으로</Link>
      </section>
    )
  }

  const autoLevel = completenessOf(character, values)
  const hit = colorForAffiliation(character.affiliation)
  // 맨 위를 칠하는 색: 인물 파일의 테마색 → 소속 세력 색 → 기본 보라. 밝은 색이면 글자를 진하게 바꾼다.
  // 닌자는 마름모 대신 유파 심볼(하위 유파가 있으면 하위 유파 것). 12-20
  const schoolLogo = schoolLogoUrl(subKeyOf(character)) || schoolLogoUrl(schoolKeyOf(character))
  const heroColor = character.themeColor || hit?.colors.stroke || HERO_DEFAULT
  const style = {
    ...(hit ? { '--f-fill': hit.colors.fill, '--f-stroke': hit.colors.stroke, '--f-text': hit.colors.text } : {}),
    '--hero': heroColor,
    '--hero-ink': isLight(heroColor) ? '#1b1d2a' : '#ffffff',
  }
  const blanks = world.blanks.find((b) => b.slug === slug)
  const sectionOf = (title) => (character.sections || []).find((s) => s.title === title)
  // 인적사항: 칸 안의 짧은 "이름: 값" 줄은 맨 위 이름 아래 줄로 모으고, 나머지 글은 프로필 탭에 칸 제목 + 글로 보여 준다.
  const { facts, sections: profileSections } = profileFacts(character, (character.sections || []).filter((s) => !NOT_IN_PROFILE.includes(s.title)))
  // 이름 두 줄: 마지막 단어(이름)는 테마색으로 크게, 앞 단어(성)는 위 줄에
  const nameWords = character.name.split(' ').filter(Boolean)
  const nameLast = nameWords.pop()

  // 뒤의 흐린 이름: 인물 파일의 원어 이름(창작자가 짧게 적음), 없으면 한국어 이름의 마지막 단어
  const watermark = character.nativeName || character.name.split(' ').filter(Boolean).pop()
  const historySections = HISTORY_TITLES.map(sectionOf).filter(Boolean)
  // 탭 이름: 과거/사건 칸만 있는 인물은 그 이름을, 아니면 배경 이야기
  // 맨 끝 '?' 탭: 빈칸 질문(있을 때, 개수는 탭 이름 옆에)과 자유 질문. 자유 질문이 있으니 모든 인물에 붙인다.
  const tabs = [
    ...TABS.map((t) => (t.id === 'history' ? { ...t, label: sectionOf('과거/사건') && !sectionOf('배경 이야기') ? '과거/사건' : '배경 이야기' } : t)),
    { id: 'blanks', label: '?', count: blanks ? blanks.items.length : null },
  ]
  const openTab = (id) => setParams(id === 'profile' ? {} : { tab: id }, { replace: true })

  return (
    <>
    <section className="page character" style={style}>
      <Link to="/characters" className="char-back"><span aria-hidden="true">←</span>인물</Link>
      <header ref={heroRef} className={artLock ? 'char-hero is-art-locked' : 'char-hero'} style={artLock ? { '--art-h': `${artLock}px` } : undefined}>
        {/* 그림 뒤의 큰 테마색 마름모 (장식, 사이트 로고 ◆에서 따옴). 닌자는 유파 심볼 */}
        <div className={character.illustration ? 'char-shape-wrap has-art' : 'char-shape-wrap'} aria-hidden="true">
          {schoolLogo ? <div className="char-shape is-logo" style={{ '--logo': `url("${schoolLogo}")` }} /> : <div className="char-shape" />}
        </div>
        {/* 뒤에 흐리게 까는 큰 이름 글자 (장식) */}
        <div className="char-watermark" aria-hidden="true" style={{ '--wm-units': textUnits(watermark) }}>{watermark}</div>
        {/* 큰 일러스트를 오른쪽 뒤에 깐다. 없는 인물은 공통 실루엣(public/silhouette.svg). */}
        <div className={character.illustration ? 'char-art' : 'char-art is-placeholder'}>
          {character.illustration ? (
            <img src={imageSrc(character.illustration)} alt={`${character.name} 일러스트`} />
          ) : (
            <img src={`${import.meta.env.BASE_URL}silhouette.svg`} alt="" />
          )}
        </div>
        <div className="char-hero-text">
          {isAdmin && <CompleteBadgeAdmin slug={character.slug} approved={approvedBySlug[character.slug]} auto={autoLevel} />}
          <CompleteBadge level={shownLevelOf(approvedBySlug[character.slug], autoLevel)} withLabel className="char-name-complete" />
          <h1 className="char-name-title">
            {nameWords.length > 0 && <span className="char-name-first">{nameWords.join(' ')}</span>}
            <span className="char-name-last">{nameLast}</span>
          </h1>
          {character.intro && (
            <div className="char-intro-row">
              <Markdown sourceFile={file} className="char-intro">{character.intro.replace(/\s*<br\s*\/?>\s*/gi, '  \n')}</Markdown>
              {dotKeys.has('한 줄 소개') && <EditDot />}
            </div>
          )}
          <dl className="char-facts">
            {facts.map((t) => (
              <div key={t.key} className="char-fact">
                <dt>{t.key}{dotKeys.has(factKeyOf(t.key)) && <EditDot />}</dt>
                {t.blank ? (
                  <dd className="blank">미정</dd>
                ) : (
                  <dd><Markdown sourceFile={file} className="inline">{t.value}</Markdown></dd>
                )}
              </div>
            ))}
          </dl>
          {/* 대표 대사: 아직 정하지 않았으면 흐린 … 로 자리만 보여 준다 */}
          {character.quote ? (
            <blockquote className="char-quote">{character.quote}{dotKeys.has('대사') && <EditDot />}</blockquote>
          ) : (
            <blockquote className="char-quote is-empty" aria-label="대표 대사 미정">…</blockquote>
          )}
          {character.themeSongs?.length > 0 && <ThemeSong key={slug} slug={slug} songs={character.themeSongs} name={character.name} hero={heroColor} heroInk={style['--hero-ink']} />}
          {supabase && canModerate(slug) && !editing && (
            <button
              type="button"
              className="char-edit-button"
              onClick={() => {
                ed.resetForms(values)
                setEditing(true)
              }}
            >
              ✎ 편집
            </button>
          )}
          {/* 이전·다음 인물: 휴대폰은 여기 한 줄, 그보다 넓으면 양쪽 화살표 */}
          <CharacterPager slug={slug} allCharacters={allCharacters} editing={editing} />
        </div>
      </header>

      {editing && <EditTopFields ed={ed} dotKeys={dotKeys} history={history} />}

      <div className="char-tabs" role="tablist" aria-label="인물 정보 나누어 보기">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className={tab === t.id ? 'char-tab active' : 'char-tab'}
            onClick={() => openTab(t.id)}
          >
            {t.label}
            {t.count > 0 && <span className="char-tab-count">{t.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'profile' && editing && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-profile" aria-labelledby="tab-profile">
          <EditSections ed={ed} keys={PROFILE_EDIT_KEYS} dotKeys={dotKeys} />
        </div>
      )}

      {tab === 'profile' && !editing && (
        <div className="panel prose char-panel char-panel-cols" role="tabpanel" id="panel-profile" aria-labelledby="tab-profile">
          {profileSections.map((s) => (
            <Section key={s.title} title={s.title} markdown={s.markdown} file={file} dot={dotKeys.has(s.title)} />
          ))}
          {profileSections.length === 0 && <p className="muted">아직 적힌 프로필이 없습니다.</p>}
        </div>
      )}

      {tab === 'relations' && editing && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-relations" aria-labelledby="tab-relations">
          <EditRelations ed={ed} character={character} dotKeys={dotKeys} />
        </div>
      )}

      {tab === 'relations' && !editing && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-relations" aria-labelledby="tab-relations">
          <section className="char-section threaded" data-thread-section="관계">
            <div className="char-section-head">
              <h2 id="s-관계">관계{dotKeys.has('관계') && <EditDot />}</h2>
            </div>
            {relationCards.people.length === 0 && relationCards.others.length === 0 && <p className="muted">아직 적힌 관계가 없습니다.</p>}
            {relationCards.people.length > 0 && (
              <ul className="rel-cards">
                {relationCards.people.map((r) => <RelationCard key={r.person.slug} rel={r} center={character} />)}
              </ul>
            )}
            {relationCards.others.length > 0 && (
              <div className="rel-others">
                <h3 className="rel-others-title">그 밖의 관계</h3>
                {relationCards.others.map((b, i) => (
                  <div key={i} className="rel-other">
                    <Markdown sourceFile={file} className="inline rel-other-head">{b.head}</Markdown>
                    {b.parts.map((p, j) => (
                      <div key={j} className={p.kind === '속마음' ? 'rel-card-thought small' : 'rel-card-meet'}>
                        {p.kind === '접점' && <span className="rel-card-meet-label">접점</span>}
                        <Markdown sourceFile={file} className="inline">{p.kind === '속마음' ? unquote(p.text) : p.text}</Markdown>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'history' && editing && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-history" aria-labelledby="tab-history">
          <EditSections ed={ed} keys={['배경 이야기']} dotKeys={dotKeys} />
        </div>
      )}

      {tab === 'history' && !editing && (
        <div className="panel prose char-panel" role="tabpanel" id="panel-history" aria-labelledby="tab-history">
          {historySections.length > 0 ? (
            historySections.map((s) => {
              // 배경 이야기 칸 맨 아래 '### 배경'은 글과 따로, 글보다 위에 배경 목록으로 보여 준다(2026-12-16)
              const { story, items } = splitBackgrounds(s.markdown)
              return (
                <div key={s.title}>
                  {items.length > 0 && (
                    <section className="char-section bg-section">
                      <div className="char-section-head"><h2 id="s-배경">배경</h2></div>
                      <BackgroundList items={items} file={file} />
                    </section>
                  )}
                  <Section title={s.title} markdown={story} file={file} dot={dotKeys.has(s.title)} />
                </div>
              )
            })
          ) : (
            <Section title="배경 이야기" markdown="" file={file} />
          )}
        </div>
      )}

      {tab === 'blanks' && (
        <div className="panel char-panel" role="tabpanel" id="panel-blanks" aria-labelledby="tab-blanks">
          {blanks && <BlankQuestions slug={character.slug} />}
          <h2 className="uq-heading">자유 질문</h2>
          <UserQuestions characterSlug={character.slug} />
        </div>
      )}
      {editing && <RemoveCharacter character={character} />}
      {editing && <EditBar ed={ed} onCancel={() => setEditing(false)} />}
    </section>
    </>
  )
}

// 이전·다음 인물로 넘어가기. 순서는 인물 목록 '전체' 탭과 같다(카드 이름 가나다순, 같으면 풀네임). 끝에서는 처음으로 돌아간다.
// 휴대폰보다 넓은 화면: 화면 양쪽 가운데에 얇은 화살표(마우스를 올리면 갈 인물의 얼굴·이름이 나온다).
// 휴대폰(640px 이하): 인적사항·편집 버튼 아래 '‹ 이전 · 다음 ›' 줄. 컴퓨터에서는 ← → 키로도 넘어간다(글 입력 중·편집 중에는 아님).
// 양쪽 화살표는 body에 그린다(페이지가 나타나는 움직임(transform) 동안 화면에 고정되지 않는 것을 막으려고).
const pathOf = (c) => `/characters/${c.slug}`

function CharacterPager({ slug, allCharacters, editing }) {
  const { prev, next } = useMemo(() => {
    const list = allCharacters
      .filter((c) => world.files[`characters/${c.slug}.md`])
      .sort((a, b) => shortNameOf(a).localeCompare(shortNameOf(b), 'ko') || a.name.localeCompare(b.name, 'ko'))
    const i = list.findIndex((c) => c.slug === slug)
    if (i < 0 || list.length < 2) return {}
    return { prev: list[(i - 1 + list.length) % list.length], next: list[(i + 1) % list.length] }
  }, [allCharacters, slug])
  if (!prev) return null
  const item = (c) => ({ to: pathOf(c), name: c.name, label: shortNameOf(c), face: c })
  return <Pager what="인물" prev={item(prev)} next={item(next)} noKeys={editing} />
}

// 넘기기 모양과 ← → 키. 창작자 분석 결과지(CreatorPage)도 함께 쓴다.
// prev·next: { to: 주소, name: 읽어 줄 이름, label: 보이는 이름, face: 얼굴을 보여 줄 인물(없으면 실루엣) }
export function Pager({ what, prev, next, noKeys }) {
  const navigate = useNavigate()
  const prevTo = prev.to
  const nextTo = next.to
  useEffect(() => {
    if (noKeys) return
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const t = e.target
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === 'ArrowLeft') navigate(prevTo)
      else if (e.key === 'ArrowRight') navigate(nextTo)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [prevTo, nextTo, noKeys, navigate])

  const side = ({ to, name, label, face: c }, dir) => (
    <Link to={to} className={`char-pager-side ${dir}`} aria-label={`${dir === 'prev' ? '이전' : '다음'} ${what}: ${name}`}>
      <span className="char-pager-arrow" aria-hidden="true">{dir === 'prev' ? '‹' : '›'}</span>
      <span className="char-pager-peek" aria-hidden="true">
        <span className={c?.illustration ? 'char-pager-face' : 'char-pager-face is-placeholder'}>
          <img key={to} src={imageSrc(c?.illustrationSmall || c?.illustration || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => c?.illustration && centerOnFace(e.currentTarget, c.illustrationFace)} />
        </span>
        <span className="char-pager-name">{label}</span>
      </span>
    </Link>
  )
  return (
    <>
      {createPortal(<nav className="char-pager" aria-label={`다른 ${what}로 넘어가기`}>{side(prev, 'prev')}{side(next, 'next')}</nav>, document.body)}
      <nav className="char-pager-row" aria-label={`다른 ${what}로 넘어가기`}>
        <Link to={prev.to}><span aria-hidden="true">‹</span> {prev.label}</Link>
        <Link to={next.to}>{next.label} <span aria-hidden="true">›</span></Link>
      </nav>
    </>
  )
}

// 이 인물의 빈칸 질문과 답변 칸. 설정 채우기 페이지와 같은 질문 카드를 쓴다.
function BlankQuestions({ slug }) {
  const group = characterGroups.find((g) => g.slug === slug)
  const [answers, setAnswers] = useState({})

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('answers')
      .select('id, question_key, nickname, body, status, user_id, character_slug, created_at')
      .eq('character_slug', slug)
      .order('created_at')
    if (error) {
      console.warn('[BlankQuestions] 답변을 불러오지 못했어요:', error)
      return
    }
    const grouped = {}
    for (const a of data || []) (grouped[a.question_key] ||= []).push(a)
    setAnswers(grouped)
  }, [slug])

  useEffect(() => {
    load()
  }, [load])

  if (!group) return null
  return (
    <div className="q-list">
      {group.questions.map((q) => (
        <QuestionCard key={q.key} q={q} characterSlug={slug} answers={answers[q.key]} onSubmitted={load} />
      ))}
    </div>
  )
}

function Section({ title, markdown, file, dot }) {
  const empty = isEmpty(markdown)
  return (
    <section className={empty ? "char-section threaded empty" : "char-section threaded"} data-thread-section={title}>
      <div className="char-section-head">
        <h2 id={`s-${title}`}>{title}{dot && <EditDot />}</h2>
      </div>
      {empty ? <p className="muted">아직 빈칸입니다.</p> : <Markdown sourceFile={file}>{markdown}</Markdown>}
    </section>
  )
}

const HERO_DEFAULT = '#e0473c'

// 인적사항: 정해진 일곱 줄(직업/소속·종족·성별·나이·취미·버릇·사상/신념)과 창작자만 맨 위 이름 아래로 모은다.
// 모은 줄은 칸 글에서 뺀다. 그 밖의 "이름: 값" 줄(과거·비밀 소속 등)은 칸 글에 그대로 둔다.
const FACT_LINE = /^- ([^:[\]]{1,12}):\s*(.+)$/
// 늘 보이는 인적사항 (인물 파일 외면 칸 맨 위: 종족·성별·나이, 내면 칸 맨 위: 취미·버릇·사상/신념)
const FIXED_FACTS = ['종족', '성별', '나이', '취미', '버릇', '사상/신념']
// 소속 칸 맨 위 '직업/소속:' 줄은 길이와 상관없이 인적사항 맨 앞에 둔다. 줄이 없으면 인물 목록 표의 공개 소속을 쓴다.
const JOB_LINE = /^- 직업\/소속:\s*(.*)$/
function profileFacts(character, sections) {
  const facts = []
  let job = null
  const rest = sections.map((s) => {
    const kept = []
    for (const line of s.markdown.split('\n')) {
      const j = JOB_LINE.exec(line)
      if (j) {
        job = j[1].trim()
        continue
      }
      const m = FACT_LINE.exec(line)
      const key = m ? m[1].replace(/\s*\([^)]*\)/g, '').trim() : ''
      if (!m || !FIXED_FACTS.includes(key)) {
        kept.push(line)
        continue
      }
      // [미정]이면 '미정' 줄로 보인다.
      const value = m[2].trim().replace(/\.$/, '')
      facts.push(value.includes('[미정]') ? { key, value: '', blank: true } : { key, value })
    }
    return { ...s, markdown: kept.join('\n').trim() }
  })
  const creator = character.creator.replace('[미정]', '미정')
  const jobValue = job ?? character.affiliation ?? ''
  const jobFact = !jobValue || /^\[미정\]$/.test(jobValue) ? { key: '직업/소속', value: '', blank: true } : { key: '직업/소속', value: jobValue }
  // 늘 보이는 줄: 직업/소속 다음에 성별·나이·취미·사상/신념. 파일에 아직 없으면 미정으로 둔다.
  const fixed = FIXED_FACTS.map((key) => facts.find((t) => t.key === key) || { key, value: '', blank: true })
  facts.splice(0, facts.length, jobFact, ...fixed)
  if (creator) facts.push({ key: '창작자', value: creator })
  // 인적사항으로 다 옮겨져 빈 칸은 숨긴다. 원래 [미정]만 있던 칸은 '아직 빈칸'으로 남긴다.
  return { facts, sections: rest.filter((s) => s.markdown) }
}

// 색 코드가 밝은 색인지 (밝으면 위에 얹는 글자를 진하게 한다)
function isLight(hex) {
  let h = String(hex).replace('#', '')
  if (h.length === 3) h = h.split('').map((x) => x + x).join('')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  if ([r, g, b].some(Number.isNaN)) return false
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6
}

// 글자 폭 어림값: 한자·한글·가나는 1, 영어 등은 0.6. 뒤의 흐린 이름이 판 너비에 들어가게 글자 크기를 정할 때 쓴다.
// 한글·한자·가나·전각 문자인지 (글자 번호 범위로 본다)
const WIDE_RANGES = [[0x1100, 0x11ff], [0x3000, 0x9fff], [0xac00, 0xd7af], [0xf900, 0xfaff], [0xff00, 0xffef]]
const isWide = (code) => WIDE_RANGES.some(([a, b]) => code >= a && code <= b)

function textUnits(text) {
  let n = 0
  for (const ch of String(text)) n += isWide(ch.codePointAt(0)) ? 1 : 0.6
  return Math.max(n, 3)
}

// 테마곡: 브라우저는 소리가 저절로 나오는 것을 막으므로 버튼을 누르면 유튜브 플레이어를 열어 재생한다.
// 플레이어는 사이트 전체에 하나만 있어서(src/lib/themeSong.jsx) 다른 페이지로 가도 계속 재생된다.
// 이 페이지에는 곡 버튼과 플레이어 자리(slot)·음량 막대만 두고, 플레이어는 그 자리 위에 겹쳐 보인다.
// 곡이 여럿이면 곡마다 버튼을 두고, 한 번에 한 곡만 튼다. 이름이 없는 곡은 "테마1"처럼 번호로 부른다.
function ThemeSong({ slug, songs, name, hero, heroInk }) {
  const { current, play, stop, volume, setVolume, setSlot, sizes, pipped, setPipped, away } = useThemeSong()
  const playing = current?.slug === slug ? current.index : -1
  const slotRef = useCallback((el) => setSlot(el ? { slug, el } : null), [slug, setSlot])
  const single = songs.length === 1
  const label = (song, i, on) => {
    if (single) return on ? '테마곡 멈추기' : '테마곡 듣기'
    return song.title || `테마${i + 1}`
  }
  const toggle = (i) => (playing === i ? stop() : play({ slug, name, songs, hero, heroInk }, i))
  return (
    <div className="theme-song">
      <div className="theme-song-buttons">
        {songs.map((s, i) => (
          <button key={i} type="button" className="theme-song-button" aria-pressed={playing === i} onClick={() => toggle(i)}>
            <span aria-hidden="true">{playing === i ? '■' : '▶'}</span>
            {label(s, i, playing === i)}
          </button>
        ))}
      </div>
      {/* 영상이 작은 창에 나가 있으면 이 자리는 빈 칸으로 남고, 가운데에 되돌리기 단추를 둔다 */}
      {playing >= 0 && (
        <div ref={slotRef} className={away ? 'theme-song-player away' : 'theme-song-player'} style={{ width: sizes.page }} aria-hidden={away ? undefined : 'true'}>
          {away && <button type="button" className="theme-song-button" onClick={() => setPipped(false)}>여기로 되돌리기</button>}
        </div>
      )}
      {/* 음량은 곡을 틀 때만 영상 바로 아래에, 영상 폭에 맞춰 둔다(곡 버튼 줄이 길어져 그림 쪽으로 넘어가지 않게).
          그 오른쪽 ⧉ 단추를 누르면 영상을 작은 창으로 내보낸다(스크롤해도 돌아오지 않음) */}
      {playing >= 0 && (
        <div className="theme-song-volume-wrap" style={{ width: sizes.page }}>
          <VolumeBar volume={volume} onChange={setVolume} />
          {!pipped && <button type="button" className="theme-song-pip" title="작은 창으로 보기" onClick={() => setPipped(true)}><span aria-hidden="true">⧉</span> 작은 창</button>}
        </div>
      )}
    </div>
  )
}

// 관계 탭의 얼굴 카드 목록. 상대마다 카드 하나: 얼굴, 이름, 관계 이름(선 색), 속마음, 접점.
// 이 인물 파일에 적힌 관계를 먼저 놓고, 상대 파일에만 적힌 관계(상대가 이 인물을 보는 마음)를 뒤에 놓는다.
// 양쪽 파일에 다 적혀 있으면 한 카드에 두 사람의 속마음을 함께 보여 준다.
// others: 인물 파일이 없는 관계(가족, 여러 사람 등)
// allCharacters: 사이트에서 고친 칸을 덮은 인물 목록
function relationCardsOf(center, allCharacters) {
  const people = new Map()
  const others = []
  const labelOf = (from, to) => (from.relations || []).find((r) => r.target === to.slug)
  const own = (center.sections || []).find((s) => s.title === '관계')?.markdown
  for (const b of relationBlocks(own)) {
    if (!b.slug) {
      others.push(b)
      continue
    }
    const person = allCharacters.find((x) => x.slug === b.slug)
    if (!person) continue
    const card = people.get(b.slug) || { person, mine: [], theirs: [], file: `characters/${center.slug}.md` }
    card.mine.push(b)
    card.rel = card.rel || labelOf(center, person)
    people.set(b.slug, card)
  }
  for (const c of allCharacters) {
    if (c.slug === center.slug) continue
    const md = (c.sections || []).find((s) => s.title === '관계')?.markdown
    const hits = relationBlocks(md).filter((b) => b.slug === center.slug)
    if (!hits.length) continue
    const card = people.get(c.slug) || { person: c, mine: [], theirs: [] }
    card.theirs.push(...hits)
    card.theirFile = `characters/${c.slug}.md`
    card.backRel = labelOf(c, center)
    people.set(c.slug, card)
  }
  return { people: [...people.values()], others }
}

// 속마음은 파일에 작은따옴표로 적혀 있다. 카드에서는 따옴표를 떼고 보여 준다.
const unquote = (text) => text.trim().replace(/^['‘]/, '').replace(/['’]$/, '')

// 카드 하나. 관계 이름은 이 인물 쪽 이름을, 없으면 상대 쪽 이름을 쓴다.
function RelationCard({ rel, center }) {
  const { person } = rel
  const partsOf = (blocks, kind) => blocks.flatMap((b) => b.parts.filter((p) => p.kind === kind))
  const myThoughts = partsOf(rel.mine, '속마음')
  const theirThoughts = partsOf(rel.theirs, '속마음')
  const meets = [...partsOf(rel.mine, '접점').map((p) => ({ ...p, file: rel.file })), ...(rel.mine.length ? [] : partsOf(rel.theirs, '접점').map((p) => ({ ...p, file: rel.theirFile })))]
  // 이름표 없이 적힌 옛 모양 줄
  const plain = [...rel.mine.flatMap((b) => (b.parts.length ? b.parts.filter((p) => !p.kind) : [{ text: b.head }])).map((p) => ({ ...p, file: rel.file }))]
  const face = (who, cls) => {
    const art = who.illustrationSmall || who.illustration
    return (
      <Link to={`/characters/${who.slug}`} className={art ? cls : `${cls} is-placeholder`} aria-label={who.name}>
        <img src={imageSrc(art || 'silhouette.svg')} alt="" loading="lazy" onLoad={(e) => art && centerOnFace(e.currentTarget, who.illustrationFace)} />
      </Link>
    )
  }
  // 말풍선 한 줄: 말하는 인물 얼굴 + 말풍선(그 인물이 상대를 보는 관계 이름·색, 속마음). 관계 줄도 속마음도 없으면 그리지 않는다.
  const bubble = (who, r, side, thoughts, file) => (r?.label || thoughts.length > 0) && (
    <div className={`rel-msg ${side}`} style={{ '--rel': r?.color || 'var(--muted)' }}>
      {face(who, 'rel-msg-face')}
      <div className="rel-bubble">
        {r?.label && <span className="rel-bubble-label">{r.label}</span>}
        {thoughts.map((t, i) => (
          <div key={i} className="rel-bubble-text"><Markdown sourceFile={file} className="inline">{unquote(t.text)}</Markdown></div>
        ))}
      </div>
    </div>
  )
  return (
    <li className="rel-card">
      <Link to={`/characters/${person.slug}`} className="rel-card-name">{person.name}</Link>
      {/* 대화창: 이 인물의 말은 왼쪽, 상대의 말은 오른쪽 */}
      {bubble(center, rel.rel, 'left', myThoughts, rel.file)}
      {bubble(person, rel.backRel, 'right', theirThoughts, rel.theirFile)}
      <div className="rel-card-body">
        {plain.map((p, i) => (
          <div key={`p${i}`} className="rel-card-plain"><Markdown sourceFile={p.file} className="inline">{p.text}</Markdown></div>
        ))}
        {meets.map((p, i) => (
          <div key={`c${i}`} className="rel-card-meet"><span className="rel-card-meet-label">접점</span><Markdown sourceFile={p.file} className="inline">{p.text}</Markdown></div>
        ))}
      </div>
    </li>
  )
}

// 관계 칸을 맨 앞 '- ' 줄 단위 덩어리로 나눈다. 하위 줄(들여쓴 줄)은 위 덩어리에 붙는다.
// head: 맨 윗줄(상대 이름 등), parts: 하위 줄을 "접점:"·"속마음:" 머리말로 나눈 것. 예전 이름 "생각:"도 속마음으로 읽는다.
function relationBlocks(markdown) {
  const blocks = []
  for (const line of String(markdown || '').split('\n')) {
    // 들여쓰지 않은 글 줄(목록 기호 없이 적은 관계)도 따로 한 관계로 본다. 앞 관계에 붙이거나 버리지 않는다.
    if (/^- /.test(line) || (line.trim() && !/^\s/.test(line))) blocks.push([line])
    else if (blocks.length && line.trim()) blocks[blocks.length - 1].push(line)
  }
  return blocks.map((lines) => {
    const parts = []
    for (const raw of lines.slice(1)) {
      const m = /^ {2}- (?:(접점|속마음|생각):\s*)?(.*)$/.exec(raw)
      if (m) parts.push({ kind: m[1] === '생각' ? '속마음' : m[1] || null, text: m[2] })
      else if (parts.length) parts[parts.length - 1].text += ' ' + raw.trim()
    }
    return {
      head: lines[0].replace(/^- /, ''),
      parts,
      // 첫 줄에서 같은 폴더의 인물 파일 링크를 찾는다.
      slug: [...lines[0].matchAll(/\]\(([^)/#]+)\.md/g)].map((m) => decodeURIComponent(m[1])).find((s) => characterBySlug(s)) || null,
    }
  })
}
