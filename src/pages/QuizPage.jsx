import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { imageSrc, centerOnFace, shortNameOf } from '../lib/world.js'
import { useThemeSong } from '../lib/themeSong.jsx'
import { topicOf, useQuizPools, buildNameIndex, guessSlug, shuffle, QUIZ_COUNTS, SONG_SECONDS } from '../lib/quiz.js'

// 퀴즈 한 주제: 시작(문제 수 고르기) → 풀기(이름 입력·넘기기 → 정답 보기 → 다음) → 결과(맞힌 수·상위 %).
// 타이머·힌트는 없다(진이 정함). 한 번 입력한 답으로 바로 채점한다.

export default function QuizPage() {
  const { topic: topicId } = useParams()
  const topic = topicOf(topicId)
  const { pools, characters } = useQuizPools()
  const pool = topic ? pools[topic.id] : null
  const [run, setRun] = useState(null) // { questions, index, results: [bool], reveal }
  const [done, setDone] = useState(null) // { correct, total, percentile }

  if (!topic) {
    return (
      <section className="page quiz">
        <h1 className="page-title">퀴즈</h1>
        <p>없는 퀴즈입니다. <Link to="/quiz">퀴즈 목록으로</Link></p>
      </section>
    )
  }

  const start = (count) => {
    const questions = shuffle(pool).slice(0, count || pool.length)
    setDone(null)
    setRun({ questions, index: 0, results: [] })
  }

  return (
    <section className="page quiz">
      <p className="quiz-back"><Link to="/quiz">← 퀴즈 목록</Link></p>
      <h1 className="page-title quiz-title" data-wm="QUIZ">{topic.label}</h1>
      {pool === null && <p className="muted">문제를 불러오는 중…</p>}
      {pool && pool.length === 0 && <p className="muted">아직 낼 문제가 없습니다.</p>}
      {pool && pool.length > 0 && !run && !done && <StartPanel topic={topic} total={pool.length} onStart={start} />}
      {run && !done && (
        <Play
          key={run.questions[run.index].key}
          question={run.questions[run.index]}
          number={run.index + 1}
          total={run.questions.length}
          characters={characters}
          onNext={(ok) => {
            const results = [...run.results, ok]
            if (run.index + 1 < run.questions.length) {
              setRun({ ...run, index: run.index + 1, results })
              return
            }
            const correct = results.filter(Boolean).length
            setRun(null)
            setDone({ correct, total: results.length, percentile: undefined })
            saveResult(topic.id, correct, results.length).then((percentile) => setDone((d) => d && { ...d, percentile }))
          }}
        />
      )}
      {done && <Result done={done} onRetry={() => setDone(null)} />}
    </section>
  )
}

// 점수를 저장하고 상위 몇 %인지 받는다. 못 받으면 null.
async function saveResult(topic, correct, total) {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('save_quiz_result', { p_topic: topic, p_correct: correct, p_total: total })
  if (error) {
    console.warn('[퀴즈] 점수를 저장하지 못했어요:', error)
    return null
  }
  return typeof data === 'number' ? data : null
}

function StartPanel({ topic, total, onStart }) {
  const counts = QUIZ_COUNTS.filter((n) => n < total)
  return (
    <div className="quiz-start">
      <p>{topic.desc}</p>
      <p className="muted">이름은 전체 이름, 약칭, 원어 이름, 다른 인물과 겹치지 않는 이름 낱말 하나 모두 정답으로 칩니다. 띄어쓰기는 상관없습니다.</p>
      <p className="quiz-start-label">몇 문제를 풀까요?</p>
      <div className="quiz-counts">
        {counts.map((n) => (
          <button key={n} type="button" className="button" onClick={() => onStart(n)}>{n}개</button>
        ))}
        <button type="button" className="button primary" onClick={() => onStart(null)}>전부 ({total}개)</button>
      </div>
    </div>
  )
}

// 문제 하나: 이름을 입력해 확인(Enter)하거나 넘긴다 → 맞음/틀림과 정답 인물 → 다음(Enter)
function Play({ question, number, total, characters, onNext }) {
  const [input, setInput] = useState('')
  const [reveal, setReveal] = useState(null) // { ok, slug, text }
  const [busy, setBusy] = useState(false)
  const nextRef = useRef(null)
  const inputRef = useRef(null)
  const nameIndex = useMemo(() => buildNameIndex(characters, shortNameOf), [characters])
  const bySlug = useMemo(() => new Map(characters.map((c) => [c.slug, c])), [characters])

  useEffect(() => {
    if (reveal) nextRef.current?.focus()
    else inputRef.current?.focus()
  }, [reveal])

  async function answer(skip) {
    if (busy || reveal) return
    const guess = skip ? null : guessSlug(nameIndex, input)
    if (question.type !== 'answer') {
      setReveal({ ok: Boolean(guess) && guess === question.slug, slug: question.slug, text: question.reveal })
      return
    }
    // 금주의 질문 답: 누구 답인지는 창고에 물어본다.
    setBusy(true)
    const { data, error } = await supabase.rpc('check_quiz_answer', { p_answer_id: question.answerId, p_guess_slug: guess })
    setBusy(false)
    const row = Array.isArray(data) ? data[0] : data
    if (error || !row) {
      console.warn('[퀴즈] 채점하지 못했어요:', error || '답을 찾지 못함')
      setReveal({ ok: false, slug: null, text: null, failed: true })
      return
    }
    setReveal({ ok: row.correct, slug: row.character_slug, text: row.body })
  }

  const ch = reveal?.slug ? bySlug.get(reveal.slug) : null
  if (reveal?.slug && !ch) console.warn('[퀴즈] 없는 인물', reveal.slug)

  return (
    <div className="quiz-play">
      <p className="quiz-progress">{number} / {total}</p>
      <QuestionView question={question} reveal={reveal} />
      {!reveal ? (
        <form className="quiz-answer" onSubmit={(e) => { e.preventDefault(); if (input.trim()) answer(false) }}>
          <input ref={inputRef} type="text" value={input} placeholder="이름" aria-label="누구일까요? 이름 입력" onChange={(e) => setInput(e.target.value)} disabled={busy} />
          <button type="submit" className="button primary" disabled={busy || !input.trim()}>확인</button>
          <button type="button" className="button" onClick={() => answer(true)} disabled={busy}>넘기기</button>
        </form>
      ) : (
        <div className={reveal.ok ? 'quiz-reveal is-right' : 'quiz-reveal is-wrong'}>
          <p className="quiz-verdict">{reveal.ok ? '정답!' : '땡!'}</p>
          {ch && (
            <div className="quiz-who">
              <Avatar character={ch} />
              <strong>{ch.name}</strong>
            </div>
          )}
          {reveal.failed && <p className="muted">정답을 불러오지 못했습니다.</p>}
          <button ref={nextRef} type="button" className="button primary" onClick={() => onNext(reveal.ok)}>
            {number < total ? '다음' : '결과 보기'}
          </button>
        </div>
      )}
    </div>
  )
}

// 문제 모양: 정답을 보면 가렸던 이름을 드러낸다.
function QuestionView({ question, reveal }) {
  const text = reveal?.text || question.text
  if (question.type === 'answer') {
    return (
      <div className="quiz-card">
        <p className="quiz-card-label">Q. {question.question}</p>
        <blockquote className="quiz-quote">{text}</blockquote>
      </div>
    )
  }
  if (question.type === 'quote') {
    return (
      <div className="quiz-card">
        <p className="quiz-card-label">누구의 대사일까요?</p>
        <blockquote className="quiz-quote">‘{text}’</blockquote>
      </div>
    )
  }
  if (question.type === 'belief') {
    return (
      <div className="quiz-card">
        <p className="quiz-card-label">누구의 사상/신념일까요?</p>
        <blockquote className="quiz-quote">{text}</blockquote>
      </div>
    )
  }
  if (question.type === 'profile') {
    return (
      <div className="quiz-card">
        <p className="quiz-card-label">누구일까요?</p>
        <dl className="quiz-facts">
          {question.lines.map((l) => (
            <div key={l.label}>
              <dt>{l.label}</dt>
              <dd>{l.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    )
  }
  if (question.type === 'theme_song') {
    return (
      <div className="quiz-card">
        <p className="quiz-card-label">누구의 테마곡일까요?</p>
        <SongPlayer videoId={question.videoId} />
        {reveal && <p className="quiz-song-title">{question.songTitle}</p>}
      </div>
    )
  }
  console.warn('[퀴즈] 모르는 문제 종류', question.type)
  return null
}

// 테마곡 듣기: 영상은 숨기고 처음부터 SONG_SECONDS초만 들려준다. 다시 누르면 처음부터.
// 사이트 테마곡 플레이어와 같은 방식: 소리 없이 시작했다가 준비되면 음량을 맞추고 소리를 켠다(자동 재생 막힘 피하기).
function SongPlayer({ videoId }) {
  const song = useThemeSong()
  const [playCount, setPlayCount] = useState(0)
  const [playing, setPlaying] = useState(false)
  const frame = useRef(null)
  const volume = song?.volume ?? 50

  useEffect(() => {
    if (!playCount) return
    let ready = false
    const command = (func, args = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
    const onMessage = (e) => {
      if (ready || e.source !== frame.current?.contentWindow) return
      let data
      try { data = JSON.parse(e.data) } catch { return }
      if (data.event !== 'onReady' && data.event !== 'infoDelivery') return
      ready = true
      command('setVolume', [volume])
      command(volume === 0 ? 'mute' : 'unMute')
    }
    window.addEventListener('message', onMessage)
    const timer = setTimeout(() => setPlaying(false), SONG_SECONDS * 1000 + 1500)
    return () => {
      window.removeEventListener('message', onMessage)
      clearTimeout(timer)
    }
  }, [playCount, volume])

  function play() {
    song?.stop?.() // 다른 테마곡이 재생 중이면 멈춘다
    setPlaying(true)
    setPlayCount((n) => n + 1)
  }

  const onFrameLoad = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*')
  return (
    <div className="quiz-song">
      <button type="button" className="button primary quiz-song-play" onClick={play}>
        {playing ? '↻ 처음부터 다시' : playCount ? '▶ 다시 듣기' : '▶ 듣기'}
      </button>
      <span className="muted">{SONG_SECONDS}초</span>
      {playing && (
        <iframe
          key={playCount}
          ref={frame}
          onLoad={onFrameLoad}
          className="quiz-song-frame"
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&enablejsapi=1&start=0&end=${SONG_SECONDS}&controls=0&origin=${encodeURIComponent(window.location.origin)}`}
          title="테마곡 문제"
          allow="autoplay; encrypted-media"
          tabIndex={-1}
          aria-hidden="true"
        />
      )}
    </div>
  )
}

function Result({ done, onRetry }) {
  return (
    <div className="quiz-result">
      <p className="quiz-score"><strong>{done.correct}</strong> / {done.total}</p>
      <p className="quiz-rank">
        {done.percentile === undefined && '순위를 계산하는 중…'}
        {typeof done.percentile === 'number' && <>상위 <strong>{done.percentile}%</strong></>}
      </p>
      <div className="quiz-result-actions">
        <button type="button" className="button primary" onClick={onRetry}>다시 하기</button>
        <Link className="button" to="/quiz">다른 퀴즈</Link>
      </div>
    </div>
  )
}

// 동그란 얼굴 그림(없으면 실루엣). 금주의 질문과 같은 모양을 쓴다.
function Avatar({ character }) {
  const art = character?.illustrationSmall || character?.illustration
  return (
    <span className={art ? 'weekly-avatar' : 'weekly-avatar is-placeholder'} aria-hidden="true">
      <img src={imageSrc(art || 'silhouette.svg')} alt="" onLoad={(e) => art && centerOnFace(e.currentTarget, character.illustrationFace)} />
    </span>
  )
}
