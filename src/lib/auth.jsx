// 로그인 상태와 창작자 명단을 사이트 전체에서 함께 쓴다.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import world from './world.js'

const AuthContext = createContext(null)

const creatorOfSlug = Object.fromEntries(world.characters.map((c) => [c.slug, c.creatorName || '']))

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(!supabase)
  const [members, setMembers] = useState([])
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const refreshMembers = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('members').select('user_id, creator_name, display_name')
    if (error) {
      console.warn('[auth] 창작자 명단을 불러오지 못했어요:', error)
      return
    }
    setMembers(data || [])
  }, [])

  useEffect(() => {
    refreshMembers()
  }, [refreshMembers, session])

  useEffect(() => {
    if (!supabase || !session) {
      setIsAdmin(false)
      return
    }
    supabase.rpc('is_admin').then(({ data, error }) => {
      if (error) console.warn('[auth] 관리자 확인 실패:', error)
      setIsAdmin(Boolean(data))
    })
  }, [session])

  const value = useMemo(() => {
    const userId = session?.user?.id || null
    const member = members.find((m) => m.user_id === userId) || null
    const nameOf = (id, fallback) => members.find((m) => m.user_id === id)?.display_name || fallback || '누군가'
    // 이 캐릭터에 대한 글을 처리할 수 있는지: 관리자이거나, 그 캐릭터의 창작자
    const canModerate = (slug) => isAdmin || Boolean(member && slug && creatorOfSlug[slug] && creatorOfSlug[slug] === member.creator_name)
    return { ready, session, userId, member, members, isAdmin, nameOf, canModerate, refreshMembers }
  }, [ready, session, members, isAdmin, refreshMembers])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    console.warn('[auth] AuthProvider 밖에서 useAuth를 썼어요.')
    return { ready: true, session: null, userId: null, member: null, members: [], isAdmin: false, nameOf: (_, f) => f, canModerate: () => false, refreshMembers: () => {} }
  }
  return ctx
}
