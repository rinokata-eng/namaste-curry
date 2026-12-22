const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email'
const DEFAULT_SENDER_NAME = 'NAMASTE 運営事務局'

export interface SendMailOptions {
  to: string | string[]
  subject: string
  text: string
  html?: string
  senderName?: string
  replyTo?: {
    email: string
    name?: string
  }
}

export function getBrevoFromEmail(): string {
  return process.env.BREVO_FROM_EMAIL || ''
}

export function getNotifyEmail(): string {
  return process.env.NAMASTE_NOTIFY_EMAIL || ''
}

export async function sendMail({
  to,
  subject,
  text,
  html,
  senderName = DEFAULT_SENDER_NAME,
  replyTo,
}: SendMailOptions): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY
  const fromEmail = getBrevoFromEmail()

  if (!apiKey || !fromEmail) {
    throw new Error('Mail service configuration missing')
  }

  const recipients = (Array.isArray(to) ? to : [to])
    .map((email) => email.trim())
    .filter(Boolean)
    .map((email) => ({ email }))

  if (recipients.length === 0) {
    throw new Error('Recipient email is missing')
  }

  const payload: Record<string, unknown> = {
    sender: {
      email: fromEmail,
      name: senderName,
    },
    to: recipients,
    subject,
    textContent: text,
  }

  if (html) {
    payload.htmlContent = html
  }

  if (replyTo?.email) {
    payload.replyTo = replyTo.name
      ? { email: replyTo.email, name: replyTo.name }
      : { email: replyTo.email }
  }

  const res = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!res.ok) {
    // APIキーや生のレスポンス本文・宛先などの個人情報は例外メッセージに含めない
    throw new Error(`Brevo API error: status ${res.status}`)
  }
}
