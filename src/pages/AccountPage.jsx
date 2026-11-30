import { useState } from 'react'
import { Link } from 'react-router-dom'
import world from '../lib/world.js'
import { supabase, friendlyError } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'
import Notice from '../components/Notice.jsx'

export default function AccountPage() {
  const { ready, session, member, isAdmin } = useAuth()

  return (
    <section className="page">
      <h1 className="page-title">{member ? '내 정보' : '로그인'}</h1>
      {!supabase && <Notice title="창고를 연결한 뒤에 열려요">지금은 구경만 할 수 있어요.</Notice>}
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
      return setError(mode === 'login' ? '로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.' : '가입하지 못했어요. 이미 가입한 이메일인지 확인해 주세요.')
    }
    if (mode === 'signup' && !result.data.session) {
      setInfo('가입은 됐지만 이메일 확인이 필요하다고 나와요. 진에게 알려 주세요.')
    }
  }

  return (
    <form className="panel form-panel narrow" onSubmit={submit}>
      <div className="map-tabs" role="tablist" aria-label="로그인 또는 가입">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'map-tab active' : 'map-tab'} onClick={() => setMode('login')}>로그인</button>
        <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'map-tab active' : 'map-tab'} onClick={() => setMode('signup')}>처음이에요 (가입)</button>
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
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={busy}>{busy ? '확인 중…' : mode === 'login' ? '로그인' : '가입하기'}</button>
      </div>
      {mode === 'signup' && <p className="muted">가입한 다음, 초대 코드로 창조자 등록을 한 번만 하면 돼요.</p>}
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
      console.warn('[AccountPage] 창조자 등록 실패:', err)
      return setError(friendlyError(err))
    }
    refreshMembers()
  }

  return (
    <form className="panel form-panel narrow" onSubmit={submit}>
      <h2 className="panel-title">창조자 등록 (처음 한 번만)</h2>
      <p className="muted">진에게 받은 초대 코드를 넣고, 내 캐릭터들에 적힌 창작자 이름을 골라 주세요. 창작자 이름은 나중에 진만 바꿀 수 있어요.</p>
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
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={busy}>{busy ? '등록 중…' : '창조자로 등록'}</button>
        <button type="button" className="button" onClick={() => supabase.auth.signOut()}>로그아웃</button>
      </div>
    </form>
  )
}

function Profile({ isAdmin }) {
  const { member, refreshMembers } = useAuth()
  const [name, setName] = useState(member.display_name)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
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
    setMsg('닉네임을 바꿨어요.')
    refreshMembers()
  }

  return (
    <div className="grid-2">
      <form className="panel form-panel" onSubmit={save}>
        <h2 className="panel-title">{member.display_name}</h2>
        <p className="muted">창작자 이름: <strong>{member.creator_name}</strong>{isAdmin && ' · 관리자'}</p>
        <label className="field" htmlFor="prof-name">
          <span>보이는 닉네임</span>
          <input id="prof-name" type="text" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {msg && <p className="form-ok" role="status">{msg}</p>}
        <div className="form-actions">
          <button type="submit" className="button primary">닉네임 저장</button>
          {isAdmin && <Link className="button" to="/admin">관리 화면</Link>}
          <button type="button" className="button" onClick={() => supabase.auth.signOut()}>로그아웃</button>
        </div>
      </form>
      <article className="panel">
        <h2 className="panel-title">내 캐릭터 {mine.length}명</h2>
        <p className="muted">이 캐릭터들에 대한 답과 제안은 내가 승인·보류할 수 있어요.</p>
        <ul className="link-list">
          {mine.map((c) => <li key={c.slug}><Link to={`/characters/${c.slug}`}>{c.name}</Link></li>)}
        </ul>
      </article>
    </div>
  )
}
