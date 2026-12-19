import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  createSessionToken,
  getAdminSupabase,
  isPrivilegedRole,
  verifySessionToken,
} from '@/lib/adminSession'

// ログイン成功時に access_token を受け取り、署名付き HttpOnly Cookie を発行
export async function POST(req: Request) {
  try {
    const { access_token } = await req.json()
    if (!access_token || typeof access_token !== 'string') {
      return NextResponse.json({ error: 'access_token is required' }, { status: 400 })
    }

    const supabase = getAdminSupabase()
    const { data: authData, error: authError } = await supabase.auth.getUser(access_token)
    if (authError || !authData?.user) {
      return NextResponse.json({ error: 'Invalid access token' }, { status: 401 })
    }

    const userId = authData.user.id
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle()

    const role = profile?.role || 'user'
    const token = createSessionToken(userId, role)

    const res = NextResponse.json({
      success: true,
      userId,
      role,
      canAccessAdmin: isPrivilegedRole(role),
    })
    res.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS)
    return res
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// 現在のセッションと管理画面アクセス可否を返す
export async function GET() {
  try {
    const cookieStore = await cookies()
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value
    const payload = verifySessionToken(token)

    if (!payload) {
      return NextResponse.json({ authenticated: false, canAccessAdmin: false }, { status: 200 })
    }

    const supabase = getAdminSupabase()
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', payload.userId)
      .maybeSingle()

    const role = profile?.role || 'user'
    return NextResponse.json({
      authenticated: true,
      userId: payload.userId,
      role,
      canAccessAdmin: isPrivilegedRole(role),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// ログアウト時の Cookie 削除
export async function DELETE() {
  const res = NextResponse.json({ success: true })
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: 0,
  })
  return res
}
