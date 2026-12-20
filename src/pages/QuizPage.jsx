import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { imageSrc, centerOnFace, shortNameOf } from '../lib/world.js'
import { useThemeSong, VolumeBar } from '../lib/themeSong.jsx'
import { topicOf, useQuizPools, buildNameIndex, guessSlug, shuffle, QUIZ_COUNTS, SONG_SECONDS } from '../lib/quiz.js'
import { sizeOf, submitRanking, savedNickname, rememberNickname, NICKNAME_MAX_LENGTH } from '../lib/quizSocial.js'
import QuizRanking from '../components/QuizRanking.jsx'
import QuizComments from '../components/QuizComments.jsx'
import settings from '../data/settings.json'

// 퀴즈 한 주제: 시작(문제 수 고르기·순위표·댓글) → 풀기(이름 입력·넘기기 → 정답 보기 → 다음) → 결과(맞힌 수·상위 %·순위에 올리기).
// 타이머·힌트는 없다(진이 정함). 한 번 입력한 답으로 바로 채점한다.

export default function QuizPage() {
  const { topic: topicId } = useParams()
  const topic = topicOf(topicId)
  const { pools, characters } = useQuizPools()
  const pool = topic ? pools[topic.id] : null
  const [run, setRun] = useState(null) // { questions, index, results: [bool], size }
  const [done, setDone] = useState(null) // { correct, total, percentile, size }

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
    setRun({ questions, index: 0, results: [], size: sizeOf(count) })
  }

  return (
    <section className="page quiz">
      <p className="quiz-back"><Link to="/quiz">← 퀴즈 목록</Link></p>
      <h1 className="page-title quiz-title">{topic.label}</h1>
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
            setDone({ correct, total: results.length, percentile: undefined, size: run.size })
            saveResult(topic.id, correct, results.length).then((percentile) => setDone((d) => d && { ...d, percentile }))
          }}
        />
      )}
      {done && <Result topic={topic} done={done} onRetry={() => setDone(null)} />}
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
      <p className="muted">이름은 전체 이름, 약칭, 원어 이름, 다른 인물과 겹치지 않는 이름 낱말 하나 모두 정답으로 칩니다. 띄어쓰기는 상관없습니다.</p>
      <p className="quiz-start-label">몇 문제를 풀까요?</p>
      <div className="quiz-counts">
        {counts.map((n) => (
          <button key={n} type="button" className="button" onClick={() => onStart(n)}>{n}개</button>
        ))}
        <button type="button" className="button primary" onClick={() => onStart(null)}>전부 ({total}개)</button>
      </div>
      <QuizRanking topic={topic.id} sizes={[...counts.map((n) => ({ id: sizeOf(n), label: n + '문제' })), ...(allRankingOn(topic.id) ? [{ id: 'all', label: '전부' }] : [])]} />
      <QuizComments topic={topic.id} />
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
      <div className="quiz-progress" role="progressbar" aria-label={`${number} / ${total}`} aria-valuemin={1} aria-valuemax={total} aria-valuenow={number}>
        <span style={{ width: `${(number / total) * 100}%` }} />
      </div>
      <QuestionView question={question} reveal={reveal} />
      {!reveal ? (
        <form className="quiz-answer" onSubmit={(e) => { e.preventDefault(); if (input.trim()) answer(false) }}>
          <input ref={inputRef} type="text" value={input} placeholder="이름" aria-label="누구일까요? 이름 입력" onChange={(e) => setInput(e.target.value)} disabled={busy} />
          <button type="submit" className="button primary" disabled={busy || !input.trim()}>확인</button>
          <button type="button" className="button" onClick={() => answer(true)} disabled={busy}>넘기기</button>
        </form>
      ) : (
        <div className={reveal.ok ? 'quiz-reveal is-right' : 'quiz-reveal is-wrong'} style={ch?.themeColor ? { '--weekly-color': ch.themeColor } : undefined}>
          {ch && (
            <div className="quiz-who">
              <Avatar character={ch} />
              <strong>{ch.name}</strong>
            </div>
          )}
          <p className="quiz-verdict">{reveal.ok ? '정답' : '오답'}</p>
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
// 테마곡 문제: 영상은 숨기고 소리만 들려준다.
// 광고가 붙은 곡이면 광고 동안은 소리를 끄고 기다린다. 광고 동안에는 곡의 재생 시간이 0초에 머물러서, 시간이 흐르기 시작하면 곡이 시작된 것으로 본다.
// 광고를 넘길 수 있게, 기다리는 동안 영상 창의 오른쪽 아래 귀퉁이(유튜브의 [건너뛰기] 버튼 자리)만 보여 준다.
const AD_NOTE_DELAY = 2000 // 이만큼 기다려도 곡이 시작되지 않으면 광고로 보고 안내 문구를 띄운다(ms)
// 건너뛰기 귀퉁이는 광고의 '○초 후에 건너뛸 수 있습니다' 카운트다운(5초)이 끝난 뒤에 보여 준다.
// 카운트다운 동안에는 건너뛰기 자리에 곡 영상 썸네일이 붙어 나와서 답이 드러난다(진이 본 화면, 2026-12-11).
const AD_CORNER_DELAY = 7000 // 누른 때부터(ms)
const AD_SKIP_WAIT = 5500 // 광고를 알아챈 때부터(ms)
const WAIT_LIMIT = 120000 // 이만큼 기다려도 곡이 시작되지 않으면 그만둔다(ms)

function SongPlayer({ videoId }) {
  const song = useThemeSong()
  const [loaded, setLoaded] = useState(false) // 영상 칸을 한 번 만들면 이 문제가 끝날 때까지 둔다(다시 듣기 때 다시 불러오면 광고가 또 나온다)
  const [phase, setPhase] = useState('off') // off | waiting | playing
  const [adStage, setAdStage] = useState('none') // none | note(안내 문구) | corner(문구 + 건너뛰기 귀퉁이)
  const frame = useRef(null)
  const volume = song?.volume ?? 50
  const volumeRef = useRef(volume) // 유튜브 소식을 받는 쪽이 늘 지금 음량을 쓰게
  volumeRef.current = volume
  // 유튜브 소식을 받는 쪽과 버튼이 함께 쓰는 상태
  const st = useRef({ ready: false, playing: false, awaitStart: false, contentDuration: 0, nowDuration: 0, nowVideoId: videoId, timers: [] })

  const command = (func, args = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
  const clearTimers = () => {
    st.current.timers.forEach(clearTimeout)
    st.current.timers = []
  }
  // 누를 때마다: 곡이 2초 안에 시작되지 않으면 광고로 보고 귀퉁이, 2분이 지나도 안 되면 그만둔다.
  const armTimers = () => {
    clearTimers()
    st.current.timers.push(
      setTimeout(() => { if (!st.current.playing) setAdStage((v) => (v === 'none' ? 'note' : v)) }, AD_NOTE_DELAY),
      // 광고를 알아채지 못했을 때만 쓴다(알아챘으면 광고 시작부터 AD_SKIP_WAIT 뒤에 보인다)
      setTimeout(() => { if (!st.current.playing && !st.current.adTimer) setAdStage('corner') }, AD_CORNER_DELAY),
      setTimeout(() => { if (!st.current.playing) setPhase('off') }, WAIT_LIMIT),
    )
  }

  useEffect(() => {
    if (!loaded) return
    const s = st.current
    const toAd = () => {
      s.playing = false
      command('setVolume', [0])
      if (!s.adTimer) {
        setAdStage((v) => (v === 'none' ? 'note' : v))
        s.adTimer = setTimeout(() => { if (!s.playing) setAdStage('corner') }, AD_SKIP_WAIT)
      }
      setPhase('waiting')
    }
    const onMessage = (e) => {
      if (e.source !== frame.current?.contentWindow) return
      let data
      try { data = JSON.parse(e.data) } catch { return }
      if (!['initialDelivery', 'onReady', 'infoDelivery'].includes(data.event)) return
      const info = data.info || {}
      if (!s.ready && data.event !== 'initialDelivery') {
        s.ready = true
        // 소리 끄기·켜기(mute)는 누른 직후에만 브라우저가 허락하므로, 지금 소리를 켜 두고 크기만 0으로 둔다. 곡이 시작되면 크기를 올린다.
        // 소리를 켜면 유튜브가 크기를 예전 값으로 되돌리므로, 켠 다음에 크기를 0으로 맞춘다.
        if (volumeRef.current > 0) command('unMute')
        command('setVolume', [0])
      }
      const duration = Number(info.progressState?.duration ?? info.duration)
      if (duration > 0) {
        if (data.event === 'initialDelivery' && !s.contentDuration) s.contentDuration = duration
        s.nowDuration = duration
      }
      if (info.videoData?.video_id) s.nowVideoId = info.videoData.video_id
      // 광고를 가르는 법: 광고가 돌면 유튜브가 알려 주는 길이(와 영상 번호)가 광고 것으로 바뀐다.
      const isAd = s.nowVideoId !== videoId || (s.contentDuration > 0 && s.nowDuration > 0 && Math.abs(s.nowDuration - s.contentDuration) > 2)
      if (isAd) {
        if (s.playing || !s.adTimer) toAd()
        return
      }
      const time = Number(info.currentTime)
      if (!Number.isFinite(time)) return
      // 다시 듣기로 처음으로 돌린 직후에는 예전 재생 시간이 한두 번 더 올 수 있어서, 처음 근처로 온 것을 본 뒤부터 센다.
      if (s.awaitStart) {
        if (time > 2) return
        s.awaitStart = false
      }
      if (!s.playing && time > 0.2) {
        s.playing = true
        command('setVolume', [volumeRef.current])
        clearTimeout(s.adTimer)
        s.adTimer = null
        setAdStage('none')
        setPhase('playing')
        clearTimers()
        s.timers.push(setTimeout(() => setPhase('off'), (SONG_SECONDS - time) * 1000 + 2000))
      }
      if (s.playing && (info.playerState === 0 || time >= SONG_SECONDS)) {
        s.playing = false
        clearTimers()
        command('pauseVideo')
        setPhase('off')
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      clearTimers()
      clearTimeout(s.adTimer)
      s.adTimer = null
    }
  }, [loaded, videoId])

  // 음량 막대를 움직이면: 곡이 나오는 중이면 바로 그 크기로(광고 중에는 0으로 두었다가 곡이 시작될 때 올린다)
  const changeVolume = (v) => {
    song?.setVolume?.(v)
    if (!st.current.playing) return
    if (v > 0) command('unMute')
    command('setVolume', [v])
  }

  function play() {
    song?.stop?.() // 다른 테마곡이 재생 중이면 멈춘다
    const s = st.current
    clearTimeout(s.adTimer)
    s.adTimer = null
    setAdStage('none')
    setPhase('waiting')
    armTimers()
    if (!loaded) {
      setLoaded(true)
      return
    }
    // 이미 불러온 영상은 처음으로 돌려 다시 튼다(광고가 다시 붙지 않게)
    s.playing = false
    s.awaitStart = true
    command('setVolume', [0])
    if (volumeRef.current > 0) command('unMute')
    command('seekTo', [0, true])
    command('playVideo')
  }

  const onFrameLoad = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*')
  const on = phase !== 'off'
  const corner = adStage === 'corner' && phase === 'waiting'
  const note = adStage !== 'none' && phase === 'waiting'
  return (
    <div className="quiz-song-box">
      <div className="quiz-song">
        <button type="button" className="button primary quiz-song-play" onClick={play}>
          {on ? '↻ 처음부터 다시' : loaded ? '▶ 다시 듣기' : '▶ 듣기'}
        </button>
        <span className="muted">
          {corner ? '광고가 끝나면 재생됩니다. [건너뛰기]가 보이면 눌러 주세요.' : note ? '광고가 끝나면 재생됩니다.' : `${SONG_SECONDS}초`}
        </span>
        {song?.setVolume && <VolumeBar volume={volume} onChange={changeVolume} />}
      </div>
      {loaded && (
        <div className={corner ? 'quiz-song-window is-corner' : 'quiz-song-window'}>
          <iframe
            ref={frame}
            onLoad={onFrameLoad}
            className="quiz-song-frame"
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&enablejsapi=1&start=0&end=${SONG_SECONDS}&controls=0&origin=${encodeURIComponent(window.location.origin)}`}
            title="테마곡 문제"
            allow="autoplay; encrypted-media"
            tabIndex={corner ? 0 : -1}
            aria-hidden={corner ? undefined : 'true'}
          />
        </div>
      )}
    </div>
  )
}

function Result({ topic, done, onRetry }) {
  return (
    <div className="quiz-result">
      <p className="quiz-score"><strong>{done.correct}</strong> / {done.total}</p>
      <p className="quiz-rank">
        {done.percentile === undefined && '순위를 계산하는 중…'}
        {typeof done.percentile === 'number' && <>상위 <strong>{done.percentile}%</strong></>}
      </p>
      <RankingSubmit topic={topic} done={done} />
      <div className="quiz-result-actions">
        <button type="button" className="button primary" onClick={onRetry}>다시 하기</button>
        <Link className="button" to="/quiz">다른 퀴즈</Link>
      </div>
    </div>
  )
}

// '전부' 순위표를 닫은 주제(settings.json quizNoAllRankingTopics). 문제 수가 계속 늘어서, 일찍 푼 사람이 불리해지기 때문이다.
const NO_ALL_RANKING = new Set(Array.isArray(settings.quizNoAllRankingTopics) ? settings.quizNoAllRankingTopics : [])
const allRankingOn = (topicId) => !NO_ALL_RANKING.has(topicId)

// 결과 화면: 닉네임을 적어 순위에 올린다. 올리면 지금 순위, 이전 기록이 더 좋으면 알림.
function RankingSubmit({ topic, done }) {
  const [nickname, setNickname] = useState(savedNickname)
  const [state, setState] = useState(null) // null | 'busy' | { rank, improved } | 'error'
  const submit = async (e) => {
    e.preventDefault()
    const nick = nickname.trim()
    if (!nick || state === 'busy') return
    setState('busy')
    const result = await submitRanking(topic.id, done.size, nick, done.correct, done.total)
    if (!result) {
      setState('error')
      return
    }
    rememberNickname(nick)
    setState(result)
  }
  if (done.size === 'all' && !allRankingOn(topic.id)) {
    return null // 이 주제의 전부 풀기는 순위에 올리지 않는다
  }
  if (state && typeof state === 'object') {
    return (
      <p className="quiz-ranking-done">
        {state.improved ? <>순위에 올렸어요. 지금 <strong>{state.rank}위</strong></> : <>이전 기록이 더 좋아요. 지금 <strong>{state.rank}위</strong></>}
      </p>
    )
  }
  return (
    <form className="quiz-ranking-form" onSubmit={submit}>
      <input
        value={nickname}
        maxLength={NICKNAME_MAX_LENGTH}
        placeholder="닉네임"
        aria-label="순위에 올릴 닉네임"
        onChange={(e) => setNickname(e.target.value)}
      />
      <button type="submit" className="button" disabled={state === 'busy' || !nickname.trim()}>순위에 올리기</button>
      {state === 'error' && <span className="quiz-comment-note">올리지 못했어요. 다시 해 주세요.</span>}
    </form>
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
