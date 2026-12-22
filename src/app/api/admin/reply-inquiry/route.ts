import { NextResponse } from 'next/server'
import { getAdminSupabase, requireAdminSession } from '@/lib/adminSession'
import { getBrevoFromEmail, sendMail } from '@/lib/mail'

export async function POST(req: Request) {
  try {
    const auth = await requireAdminSession()
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { inquiryId, userEmail, replyMessage, status } = await req.json()

    if (!inquiryId || !replyMessage) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const supabase = getAdminSupabase()

    // 1. inquiry_messages テーブルに管理者メッセージを追加
    const { error: msgError } = await supabase
      .from('inquiry_messages')
      .insert({
        inquiry_id: inquiryId,
        sender_type: 'admin',
        message: replyMessage,
      })

    if (msgError) throw msgError

    // 2. contact_inquiries のステータスを更新
    const { error: inqError } = await supabase
      .from('contact_inquiries')
      .update({
        status: status || 'completed',
        admin_reply: replyMessage,
        replied_at: new Date().toISOString(),
      })
      .eq('id', inquiryId)

    if (inqError) throw inqError

    // 3. ユーザーへ回答到着の通知メールを送信（失敗しても返信保存済みのため 500 にしない）
    let emailSent = false
    if (userEmail) {
      const senderEmail = getBrevoFromEmail()
      try {
        await sendMail({
          to: userEmail,
          senderName: 'NAMASTE 運営事務局',
          replyTo: senderEmail
            ? {
                email: senderEmail,
                name: 'NAMASTE 運営事務局（送信専用）',
              }
            : undefined,
          subject: '【NAMASTE】お問い合わせへの新しい回答が届きました',
          text: `NAMASTEをご利用いただきありがとうございます。

お問い合わせいただいた件について、管理者より新しい回答が追加されました。

----------------------------------------
${replyMessage}
----------------------------------------

※このメールアドレスは送信専用です。
※連続してご質問・ご返信がある場合は、NAMASTE内のマイページ（お問い合わせ履歴）よりメッセージをお送りいただけます。

----------------------------------------
NAMASTE 運営事務局
`,
        })
        emailSent = true
      } catch (mailErr) {
        console.error(
          'Reply inquiry email send failed:',
          mailErr instanceof Error ? mailErr.message : 'Unknown error'
        )
      }
    }

    return NextResponse.json({ success: true, emailSent })
  } catch (err) {
    console.error('Reply API Error:', err instanceof Error ? err.message : 'Unknown error')
    return NextResponse.json({ error: '返信処理に失敗しました。' }, { status: 500 })
  }
}
