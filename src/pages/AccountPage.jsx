import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import world, { characterBySlug } from '../lib/world.js'
import { removedCharacters } from '../lib/siteCharacters.js'
import RemovedCharacters from '../components/RemovedCharacters.jsx'
import { supabase, friendlyError, STATUS_LABEL } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Notice from '../components/Notice.jsx'
import CharacterCard from '../components/CharacterCard.jsx'
import NotifySettings from '../components/NotifySettings.jsx'

export default function AccountPage() {
  const { ready, session, member, isAdmin } = useAuth()
  const back = useLocation().state?.back
  const navigate = useNavigate()

  // 답변·제안 버튼에서 들어왔다면, 로그인과 창작자 등록이 끝나는 대로 보던 페이지로 돌려보낸다.
  useEffect(() => {
    if (member && back) navigate(back, { replace: true })
  }, [member, back, navigate])

  return (
    <section className="page">
      <h1 className="page-title" data-wm="ACCOUNT">{member ? '내 정보' : '로그인'}</h1>
      {!supabase && <Notice title="창고를 연결한 뒤에 열립니다">지금은 구경만 할 수 있습니다.</Notice>}
      {supabase && !ready && <p className="muted">확인하는 중…</p>}
      {supabase && ready && !session && <LoginOrSignup />}
      {supabase && ready && session && !member && <JoinForm />}
      {supabase && ready && session && member && <Profile isAdmin={isAdmin} />}
    </section>
  )
}

function LoginOrSignup() {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    if (!email.trim() || !password) return setError('이메일과 비밀번호를 모두 적어 주세요.')
    if (mode === 'signup' && password.length < 6) return setError('비밀번호는 6글자 이상으로 정해 주세요.')
    setBusy(true)
    const result =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password })
    setBusy(false)
    if (result.error) {
      console.warn('[AccountPage] 로그인/가입 실패:', result.error)
      return setError(mode === 'login' ? '로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요.' : '가입하지 못했습니다. 이미 가입한 이메일인지 확인해 주세요.')
    }
    if (mode === 'signup' && !result.data.session) {
      setInfo('가입은 됐지만 이메일 확인이 필요하다고 나옵니다. 관리자에게 알려 주세요.')
    }
  }

  return (
    <form className="form-panel acc-form" onSubmit={submit}>
      <div className="char-tabs" role="tablist" aria-label="로그인 또는 가입">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'char-tab active' : 'char-tab'} onClick={() => setMode('login')}>로그인</button>
        <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'char-tab active' : 'char-tab'} onClick={() => setMode('signup')}>가입</button>
      </div>
      <label className="field" htmlFor="acc-email">
        <span>이메일</span>
        <input id="acc-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field" htmlFor="acc-password">
        <span>비밀번호</span>
        <input id="acc-password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {info && <p className="form-ok" role="status">{info}</p>}
      <button type="submit" className="button primary acc-submit" disabled={busy}>{busy ? '확인 중…' : mode === 'login' ? '로그인' : '가입하기'}</button>
      {mode === 'signup' && <p className="muted acc-note">가입한 다음, 초대 코드로 창작자 등록을 한 번만 하면 됩니다.</p>}
    </form>
  )
}

function JoinForm() {
  const { refreshMembers } = useAuth()
  const [code, setCode] = useState('')
  const [creator, setCreator] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (!code.trim()) return setError('초대 코드를 적어 주세요.')
    if (!creator) return setError('내 창작자 이름을 골라 주세요.')
    if (!displayName.trim()) return setError('사이트에서 쓸 닉네임을 적어 주세요.')
    setBusy(true)
    const { error: err } = await supabase.rpc('join_as_creator', { p_code: code, p_creator_name: creator, p_display_name: displayName })
    setBusy(false)
    if (err) {
      console.warn('[AccountPage] 창작자 등록 실패:', err)
      return setError(friendlyError(err))
    }
    refreshMembers()
  }

  return (
    <form className="form-panel acc-form" onSubmit={submit}>
      <h2 className="acc-heading">창작자 등록</h2>
      <p className="muted acc-note">처음 한 번만 합니다. 창작자 이름은 나중에 관리자만 바꿀 수 있습니다.</p>
      <label className="field" htmlFor="join-code">
        <span>초대 코드</span>
        <input id="join-code" type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      <label className="field" htmlFor="join-creator">
        <span>내 창작자 이름</span>
        <select id="join-creator" value={creator} onChange={(e) => setCreator(e.target.value)}>
          <option value="">고르기</option>
          {world.creators.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label className="field" htmlFor="join-name">
        <span>사이트에서 쓸 닉네임</span>
        <input id="join-name" type="text" maxLength={30} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="button primary acc-submit" disabled={busy}>{busy ? '등록 중…' : '창작자로 등록'}</button>
      <button type="button" className="link-button acc-out" onClick={() => supabase.auth.signOut()}>로그아웃</button>
    </form>
  )
}

function Profile({ isAdmin }) {
  const { member, refreshMembers } = useAuth()
  const [name, setName] = useState(member.display_name)
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  // ?tab=notify로 오면 알림 설정 탭을 연다(알림 목록의 '설정' 단추)
  const location = useLocation()
  const [tab, setTab] = useState(() => (new URLSearchParams(location.search).get('tab') === 'notify' ? 'notify' : 'chars'))
  useEffect(() => {
    if (new URLSearchParams(location.search).get('tab') === 'notify') setTab('notify')
  }, [location.search, location.key])
  const [postCount, setPostCount] = useState(null)
  const mine = world.characters.filter((c) => c.creatorName === member.creator_name)

  async function save(e) {
    e.preventDefault()
    setMsg('')
    setError('')
    if (!name.trim()) return setError('닉네임을 적어 주세요.')
    const { error: err } = await supabase.rpc('update_display_name', { p_display_name: name })
    if (err) {
      console.warn('[AccountPage] 닉네임 저장 실패:', err)
      return setError(friendlyError(err))
    }
    setMsg('닉네임을 바꿨습니다.')
    setEditing(false)
    refreshMembers()
  }

  const tabs = [
    { id: 'chars', label: '내 캐릭터', count: mine.length },
    { id: 'posts', label: '내가 쓴 글', count: postCount },
    { id: 'notify', label: '알림 설정' },
  ]

  return (
    <div className="section-stack">
      <div className="acc-who">
        <p className="acc-name">{member.display_name}</p>
        <p className="acc-meta">
          창작자 <strong>{member.creator_name}</strong>
          {isAdmin && <span className="acc-badge">관리자</span>}
        </p>
        <div className="acc-links">
          <button type="button" className="link-button" onClick={() => setEditing((v) => !v)}>닉네임 바꾸기</button>
          {isAdmin && <Link to="/admin">관리 화면 →</Link>}
          <button type="button" className="link-button" onClick={() => supabase.auth.signOut()}>로그아웃</button>
        </div>
        {editing && (
          <form className="acc-inline" onSubmit={save}>
            <input aria-label="보이는 닉네임" type="text" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="button primary">저장</button>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {msg && <p className="form-ok" role="status">{msg}</p>}
      </div>

      <div className="char-tabs" role="tablist" aria-label="내 정보 나누어 보기">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'char-tab active' : 'char-tab'} onClick={() => setTab(t.id)}>
            {t.label}
            {t.count != null && <span className="char-tab-count">{t.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'chars' && (
        <div role="tabpanel" className="section-stack">
          <p className="muted acc-note">이 캐릭터들에 대한 답변과 제안은 내가 승인하거나 거절할 수 있습니다.</p>
          {mine.length === 0 ? (
            <p className="muted">세계관에 적힌 내 캐릭터가 없습니다.</p>
          ) : (
            <div className="card-grid">
              {mine.map((c) => <CharacterCard key={c.slug} character={c} />)}
            </div>
          )}
          {removedCharacters.some((c) => c.creatorName === member.creator_name) && (
            <>
              <h2 className="acc-subheading">지운 인물</h2>
              <p className="muted acc-note">정리 전까지 되살릴 수 있습니다.</p>
              <RemovedCharacters creatorName={member.creator_name} />
            </>
          )}
        </div>
      )}
      <div role="tabpanel" hidden={tab !== 'posts'}>
        <MyPosts onCount={setPostCount} />
      </div>
      {tab === 'notify' && (
        <div role="tabpanel">
          <NotifySettings isAdmin={isAdmin} />
        </div>
      )}
    </div>
  )
}

// 내가 쓴 답변과 제안. 질문이 공식 설정으로 반영돼 설정 채우기에서 사라져도 여기서 결과를 볼 수 있다.
function MyPosts({ onCount }) {
  const { userId } = useAuth()
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!userId) return
    const [a, p] = await Promise.all([
      supabase.from('answers').select('id, question_text, body, status, character_slug, admin_note, created_at').eq('user_id', userId),
      supabase.from('proposals').select('id, target, title, body, status, character_slug, admin_note, created_at').eq('user_id', userId),
    ])
    if (a.error || p.error) {
      console.warn('[AccountPage] 내 글을 불러오지 못했어요:', a.error || p.error)
      setError('내가 쓴 글을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.')
      return
    }
    const list = [
      ...(a.data || []).map((x) => ({ ...x, kind: '답변', heading: x.question_text })),
      ...(p.data || []).map((x) => ({ ...x, kind: '제안', heading: `${x.target} · ${x.title}` })),
    ].sort((x, y) => y.created_at.localeCompare(x.created_at))
    setItems(list)
    onCount?.(list.length)
    setError('')
  }, [userId, onCount])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="my-posts">
      {error && <p className="form-error" role="alert">{error}</p>}
      {items && items.length === 0 && (
        <p className="muted">아직 쓴 글이 없습니다. <Link to="/questions">설정 채우기</Link>에서 시작해 보세요.</p>
      )}
      {items && items.length > 0 && (
        <ul className="my-post-list">
          {items.map((x) => {
            const c = x.character_slug ? characterBySlug(x.character_slug) : null
            const where = x.kind === '제안' ? '/proposals' : c ? `/questions?s=${encodeURIComponent(c.name)}` : '/questions'
            return (
              <li key={x.kind + x.id} className={`my-post state-line-${x.status}`}>
                <div className="my-post-head">
                  <span className="tag">{x.kind}</span>
                  <span className={`state state-${x.status}`}>{STATUS_LABEL[x.status] || x.status}</span>
                </div>
                <p className="my-post-q">{x.heading}</p>
                <p className="my-post-body">{x.body}</p>
                {x.status === 'accepted' && (
                  <p className="form-ok">
                    공식 설정이 됐습니다.{c && <> <Link to={`/characters/${c.slug}`}>{c.name} 페이지에서 보기</Link></>}
                  </p>
                )}
                {x.admin_note && <p className="admin-note">관리자 메모: {x.admin_note}</p>}
                {x.status !== 'accepted' && <Link className="my-post-link" to={where}>글이 있는 곳으로</Link>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
