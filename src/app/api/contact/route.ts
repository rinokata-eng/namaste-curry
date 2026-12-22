import { NextResponse } from 'next/server'
import { getBrevoFromEmail, getNotifyEmail, sendMail } from '@/lib/mail'

export async function POST(request: Request) {
  try {
    const { name, email, message } = await request.json()

    if (!name || !email || !message) {
      return NextResponse.json(
        { error: '必須項目が入力されていません。' },
        { status: 400 }
      )
    }

    const notifyEmail = getNotifyEmail()
    const fromEmail = getBrevoFromEmail()
    if (!process.env.BREVO_API_KEY || !fromEmail || !notifyEmail) {
      console.error('Contact mail configuration missing')
      return NextResponse.json(
        { error: 'メールの送信に失敗しました。' },
        { status: 500 }
      )
    }

    await sendMail({
      to: notifyEmail,
      senderName: 'NAMASTE 運営事務局',
      replyTo: { email },
      subject: `【NAMASTE】お問い合わせがありました（${name}様）`,
      text: `
バルマ名: ${name}
メールアドレス: ${email}

【お問い合わせ内容】
${message}
      `,
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error(
      'Contact email send error:',
      error instanceof Error ? error.message : 'Unknown error'
    )
    return NextResponse.json(
      { error: 'メールの送信に失敗しました。' },
      { status: 500 }
    )
  }
}
