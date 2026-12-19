import crypto from 'crypto'
import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'

export const SESSION_COOKIE_NAME = 'namaste_session'
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7 // 7日間

export type AllowedRole = 'user' | 'staff' | 'admin'

export interface SessionPayload {
  userId: string
  role: string
  exp: number
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 16) {
    throw new Error('SESSION_SECRET is not configured (minimum 16 chars required).')
  }
  return secret
}

function sign(data: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url')
}

export function createSessionToken(userId: string, role: string): string {
  const payload: SessionPayload = {
    userId,
    role,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC,
  }
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const signature = sign(encodedPayload)
  return `${encodedPayload}.${signature}`
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token || !token.includes('.')) return null
  const [encodedPayload, providedSig] = token.split('.')
  if (!encodedPayload || !providedSig) return null

  try {
    const expectedSig = sign(encodedPayload)
    const a = Buffer.from(providedSig, 'utf8')
    const b = Buffer.from(expectedSig, 'utf8')
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null
    }

    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionPayload

    if (!decoded?.userId || !decoded?.exp) return null
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null

    return decoded
  } catch {
    return null
  }
}

export function isPrivilegedRole(role?: string | null): boolean {
  if (!role) return false
  return role === 'admin' || role === 'staff'
}

export function getAdminSupabase() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  })
}

/**
 * Cookie を検証し、さらに DB 上の最新 profiles.role を確認して
 * admin / staff のみ許可する。
 */
export async function requireAdminSession(): Promise<
  | { ok: true; session: SessionPayload; role: string }
  | { ok: false; status: 401 | 403; error: string }
> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const payload = verifySessionToken(token)

  if (!payload) {
    return { ok: false, status: 401, error: 'Unauthorized: ログインが必要です。' }
  }

  const supabase = getAdminSupabase()
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', payload.userId)
    .maybeSingle()

  if (error || !profile) {
    return { ok: false, status: 401, error: 'Unauthorized: ユーザー情報が見つかりません。' }
  }

  if (!isPrivilegedRole(profile.role)) {
    return { ok: false, status: 403, error: 'Forbidden: 管理者権限がありません。' }
  }

  return { ok: true, session: payload, role: profile.role }
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_MAX_AGE_SEC,
}
