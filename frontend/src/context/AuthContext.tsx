import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, getStoredToken, setStoredToken } from '@/lib/api'
import { isSupabaseClientConfigured, supabase } from '@/lib/supabase'
import type { Organization, UserProfile } from '@/types/api'

interface AuthContextValue {
  user: UserProfile | null
  organizations: Organization[]
  activeOrg: Organization | null
  setActiveOrgId: (id: string) => void
  isLoading: boolean
  login: (email: string, password: string) => Promise<UserProfile>
  register: (payload: {
    email: string
    password: string
    full_name: string
    phone?: string
    job_title?: string
  }) => Promise<UserProfile>
  logout: () => Promise<void>
  refreshAuth: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

const ACTIVE_ORG_KEY = 'grantready_active_org_id'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(
    localStorage.getItem(ACTIVE_ORG_KEY)
  )
  const [isLoading, setIsLoading] = useState(true)

  const setActiveOrgId = useCallback((id: string) => {
    setActiveOrgIdState(id)
    localStorage.setItem(ACTIVE_ORG_KEY, id)
  }, [])

  const refreshAuth = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      setOrganizations([])
      setIsLoading(false)
      return
    }
    try {
      const me = await api.getMe()
      setUser(me)
      const orgs = await api.listOrganizations()
      setOrganizations(orgs)
      if (orgs.length > 0 && (!activeOrgId || !orgs.some((o) => o.id === activeOrgId))) {
        setActiveOrgId(orgs[0].id)
      }
    } catch {
      setStoredToken(null)
      setUser(null)
      setOrganizations([])
    } finally {
      setIsLoading(false)
    }
  }, [activeOrgId, setActiveOrgId])

  useEffect(() => {
    if (isSupabaseClientConfigured && supabase) {
      supabase.auth.getSession().then(({ data }) => {
        if (data.session?.access_token) {
          setStoredToken(data.session.access_token)
        }
        refreshAuth()
      })
      const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
        setStoredToken(session?.access_token || null)
        refreshAuth()
      })
      return () => sub.subscription.unsubscribe()
    } else {
      refreshAuth()
    }
  }, [refreshAuth])

  const login = async (email: string, password: string): Promise<UserProfile> => {
    if (isSupabaseClientConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error || !data.session) {
        throw new Error(error?.message || 'Supabase sign-in failed')
      }
      setStoredToken(data.session.access_token)
      const me = await api.getMe()
      setUser(me)
      const orgs = await api.listOrganizations()
      setOrganizations(orgs)
      if (orgs[0]) setActiveOrgId(orgs[0].id)
      return me
    }
    const res = await api.login({ email, password })
    setStoredToken(res.access_token)
    setUser(res.user)
    const orgs = await api.listOrganizations()
    setOrganizations(orgs)
    if (orgs[0]) setActiveOrgId(orgs[0].id)
    return res.user
  }

  const register = async (payload: {
    email: string
    password: string
    full_name: string
    phone?: string
    job_title?: string
  }): Promise<UserProfile> => {
    if (isSupabaseClientConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: payload.email,
        password: payload.password,
        options: { data: { full_name: payload.full_name } },
      })
      if (error) throw new Error(error.message)
      if (data.session?.access_token) {
        setStoredToken(data.session.access_token)
        const me = await api.getMe()
        setUser(me)
        return me
      }
    }
    const res = await api.register(payload)
    setStoredToken(res.access_token)
    setUser(res.user)
    setOrganizations([])
    return res.user
  }

  const logout = async () => {
    if (isSupabaseClientConfigured && supabase) {
      await supabase.auth.signOut()
    }
    setStoredToken(null)
    localStorage.removeItem(ACTIVE_ORG_KEY)
    setUser(null)
    setOrganizations([])
    setActiveOrgIdState(null)
  }

  const activeOrg = organizations.find((o) => o.id === activeOrgId) || organizations[0] || null

  return (
    <AuthContext.Provider
      value={{
        user,
        organizations,
        activeOrg,
        setActiveOrgId,
        isLoading,
        login,
        register,
        logout,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
