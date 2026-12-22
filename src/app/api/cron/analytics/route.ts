import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getBrevoFromEmail, getNotifyEmail, sendMail } from "@/lib/mail";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json({ error: "Supabase URL or Key is missing" }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const oneHourAgoMs = now.getTime() - 60 * 60 * 1000;

  try {
    // 0. 未確認ユーザーの自動削除（登録から1時間以上経過してもメール未確認）
    let deletedUnconfirmedCount = 0;
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error("Unconfirmed user cleanup skipped: SUPABASE_SERVICE_ROLE_KEY is missing");
    } else {
      try {
        const perPage = 100;
        let page = 1;

        while (true) {
          const { data: usersData, error: listError } = await supabase.auth.admin.listUsers({
            page,
            perPage,
          });

          if (listError) {
            console.error("Unconfirmed user listUsers error:", listError.message);
            break;
          }

          const users = usersData?.users || [];
          const targets = users.filter((u) => {
            if (u.email_confirmed_at) return false;
            if (!u.created_at) return false;
            return new Date(u.created_at).getTime() <= oneHourAgoMs;
          });

          for (const target of targets) {
            const { error: deleteError } = await supabase.auth.admin.deleteUser(target.id);
            if (deleteError) {
              console.error(`Failed to delete unconfirmed user (${target.id}):`, deleteError.message);
            } else {
              deletedUnconfirmedCount += 1;
            }
          }

          if (users.length < perPage) break;
          page += 1;
        }
      } catch (cleanupErr) {
        console.error(
          "Unconfirmed user cleanup error:",
          cleanupErr instanceof Error ? cleanupErr.message : "Unknown error"
        );
      }
    }

    // 1. お問い合わせ集計
    const { count: todayInquiries } = await supabase
      .from("contact_inquiries")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfToday);

    const { count: yesterdayInquiries } = await supabase
      .from("contact_inquiries")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfYesterday)
      .lt("created_at", startOfToday);

    const { count: weeklyInquiries } = await supabase
      .from("contact_inquiries")
      .select("*", { count: "exact", head: true })
      .gte("created_at", sevenDaysAgo);

    const { count: pendingInquiries } = await supabase
      .from("contact_inquiries")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending");

    const { count: totalInquiries } = await supabase
      .from("contact_inquiries")
      .select("*", { count: "exact", head: true });

    // 2. レシピデータから総PV数・総いいね数を直接集計
    const { data: recipeStats } = await supabase
      .from("recipes")
      .select("pv_count, likes_count")
      .is("deleted_at", null);

    const totalPV = recipeStats ? recipeStats.reduce((sum, r) => sum + (r.pv_count || 0), 0) : 0;
    const totalLikes = recipeStats ? recipeStats.reduce((sum, r) => sum + (r.likes_count || 0), 0) : 0;

    // いいねの過去ログ集計
    const { count: todayLikes } = await supabase
      .from("recipe_likes")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfToday);

    const { count: yesterdayLikes } = await supabase
      .from("recipe_likes")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfYesterday)
      .lt("created_at", startOfToday);

    const { count: weeklyLikes } = await supabase
      .from("recipe_likes")
      .select("*", { count: "exact", head: true })
      .gte("created_at", sevenDaysAgo);

    // お気に入り保存数
    const { count: totalFavorites } = await supabase
      .from("recipe_bookmarks")
      .select("*", { count: "exact", head: true });

    const { count: todayFavorites } = await supabase
      .from("recipe_bookmarks")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfToday);

    const { count: yesterdayFavorites } = await supabase
      .from("recipe_bookmarks")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfYesterday)
      .lt("created_at", startOfToday);

    const { count: weeklyFavorites } = await supabase
      .from("recipe_bookmarks")
      .select("*", { count: "exact", head: true })
      .gte("created_at", sevenDaysAgo);

    // レシピ新規投稿数
    const { count: todayRecipes } = await supabase
      .from("recipes")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfToday);

    const { count: yesterdayRecipes } = await supabase
      .from("recipes")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfYesterday)
      .lt("created_at", startOfToday);

    const { count: weeklyRecipes } = await supabase
      .from("recipes")
      .select("*", { count: "exact", head: true })
      .gte("created_at", sevenDaysAgo);

    // 3. ユーザーアクティビティ
    const { count: todayUsers } = await supabase
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfToday);

    const { count: yesterdayUsers } = await supabase
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startOfYesterday)
      .lt("created_at", startOfToday);

    const { count: weeklyUsers } = await supabase
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .gte("created_at", sevenDaysAgo);

    const { count: totalUsers } = await supabase
      .from("profiles")
      .select("*", { count: "exact", head: true });

    const formatDiff = (today: number = 0, yesterday: number = 0) => {
      const diff = today - yesterday;
      return diff >= 0 ? `+${diff}` : `${diff}`;
    };

    const dateStr = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`;

    const emailText = [
      "NAMASTE 運営事務局様",
      "",
      "本日のサイト利用状況をお知らせします。",
      "",
      "----------------------------------------",
      "■ お問い合わせ (Inquiries)",
      "----------------------------------------",
      `・新規お問い合わせ： ${todayInquiries || 0} 件\n  （前日比: ${formatDiff(todayInquiries || 0, yesterdayInquiries || 0)}件 / 過去7日間: ${weeklyInquiries || 0}件）`,
      `・未対応ステータス： ${pendingInquiries || 0} 件`,
      `・累計お問い合わせ数： ${totalInquiries || 0} 件`,
      "",
      "----------------------------------------",
      "■ レシピエンゲージメント (Engagement)",
      "----------------------------------------",
      `・総PV数（ページ閲覧）： ${totalPV} 回\n  （前日比: +0回 / 過去7日間: +0回）`,
      `・総いいね数： ${totalLikes} 件\n  （前日比: ${formatDiff(todayLikes || 0, yesterdayLikes || 0)}件 / 過去7日間: +${weeklyLikes || 0}件）`,
      `・総お気に入り保存数： ${totalFavorites || 0} 件\n  （前日比: ${formatDiff(todayFavorites || 0, yesterdayFavorites || 0)}件 / 過去7日間: +${weeklyFavorites || 0}件）`,
      `・新規レシピ投稿数： ${todayRecipes || 0} 件\n  （前日比: ${formatDiff(todayRecipes || 0, yesterdayRecipes || 0)}件 / 過去7日間: +${weeklyRecipes || 0}件）`,
      "",
      "----------------------------------------",
      "■ ユーザーアクティビティ (Users)",
      "----------------------------------------",
      `・新規会員登録： ${todayUsers || 0} 名\n  （前日比: ${formatDiff(todayUsers || 0, yesterdayUsers || 0)}名 / 過去7日間: +${weeklyUsers || 0}名）`,
      `・累計会員数： ${totalUsers || 0} 名`,
      `・未確認アカウントの自動削除： ${deletedUnconfirmedCount} 件`,
      "",
      "----------------------------------------",
      "管理画面はこちら：",
      "https://namaste-curry-seven.vercel.app/admin"
    ].join("\n");

    const notifyEmail = getNotifyEmail()
    const fromEmail = getBrevoFromEmail()

    if (!process.env.BREVO_API_KEY || !fromEmail || !notifyEmail) {
      console.error('Analytics cron mail configuration missing')
      return NextResponse.json({ error: 'Mail configuration missing' }, { status: 500 })
    }

    await sendMail({
      to: notifyEmail,
      senderName: 'NAMASTE 運営事務局',
      subject: `【NAMASTE】日次アナリティクスレポート（${dateStr}）`,
      text: emailText,
    })

    return NextResponse.json({ success: true, message: 'Analytics email sent successfully' })
  } catch (err) {
    console.error('Analytics Cron Error:', err instanceof Error ? err.message : 'Unknown error')
    return NextResponse.json({ error: 'Analytics email send failed' }, { status: 500 })
  }
}
