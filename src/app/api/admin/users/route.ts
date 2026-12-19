import { NextResponse } from 'next/server'
import { getAdminSupabase, requireAdminSession } from '@/lib/adminSession'

export async function GET() {
  try {
    const auth = await requireAdminSession()
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const supabaseAdmin = getAdminSupabase()

    // Auth ユーザー一覧からメールアドレスを正確にマッピング
    let authUsersMap: Record<string, string> = {}
    try {
      const { data: authData } = await supabaseAdmin.auth.admin.listUsers()
      if (authData && authData.users) {
        authData.users.forEach((u) => {
          if (u.id && u.email) {
            authUsersMap[u.id] = u.email
          }
        })
      }
    } catch (e) {
      // 権限エラー時はスキップ
    }

    const { data: profiles, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id, username, bio, avatar_url, rank, created_at, user_id_str, role, last_login_at, balma_rank')
      .order('created_at', { ascending: false })

    if (profileError) throw profileError

    const formattedUsers = await Promise.all(
      (profiles || []).map(async (profile) => {
        const { data: recipes } = await supabaseAdmin
          .from('recipes')
          .select('id')
          .eq('profile_id', profile.id)

        const recipeCount = recipes ? recipes.length : 0

        let totalLikes = 0
        if (recipes && recipes.length > 0) {
          const recipeIds = recipes.map((r) => r.id)
          const { count: likeCount } = await supabaseAdmin
            .from('recipe_likes')
            .select('*', { count: 'exact', head: true })
            .in('recipe_id', recipeIds)

          if (likeCount !== null) {
            totalLikes = likeCount
          }
        }

        return {
          ...profile,
          email: authUsersMap[profile.id] || profile.email || 'メール未登録',
          recipe_count: recipeCount,
          like_count: totalLikes,
        }
      })
    )

    return NextResponse.json({ users: formattedUsers })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
