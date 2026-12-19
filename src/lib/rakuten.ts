const RAKUTEN_AFFILIATE_ID = '5b21d19e.b9f7e420.5b21d19f.cb353343'

/**
 * 楽天URLであればアフィリエイトURLに変換して返す。
 * 既に hb.afl.rakuten.co.jp のリンクや非楽天URLはそのまま返す。
 */
export function toRakutenAffiliateUrl(rawUrl?: string | null): {
  url: string
  isRakutenLink: boolean
} {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { url: '', isRakutenLink: false }
  }

  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { url: '', isRakutenLink: false }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { url: trimmed, isRakutenLink: false }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { url: trimmed, isRakutenLink: false }
  }

  const host = parsed.hostname.toLowerCase()

  // 既にアフィリエイト変換済みの場合は二重付与しない（ただしPR表記判定のため true）
  if (host === 'hb.afl.rakuten.co.jp') {
    return { url: trimmed, isRakutenLink: true }
  }

  // 楽天ドメイン（rakuten.co.jp およびそのサブドメイン）のみ変換
  if (host === 'rakuten.co.jp' || host.endsWith('.rakuten.co.jp')) {
    const encoded = encodeURIComponent(trimmed)
    return {
      url: `https://hb.afl.rakuten.co.jp/ichiba/${RAKUTEN_AFFILIATE_ID}/?pc=${encoded}&link_type=text`,
      isRakutenLink: true,
    }
  }

  return { url: trimmed, isRakutenLink: false }
}
