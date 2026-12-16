/**
 * POST /api/ask: "Tanya Pilah". The on-device detector is unsure, so the photo goes to a vision LLM.
 * The key stays server-side. The answer is validated against the unit's category list, so the model
 * can never invent a category or a price. Best-effort per-IP rate limit (per warm instance).
 */
// No import attribute: this is an Edge function, bundled with the JSON inlined, and Vercel's bundler
// rejects `with { type: 'json' }`.
import taxonomy from '../src/taxonomy.json'

const CATEGORIES = taxonomy.ledger_categories.map((c) => c.key)
const MAX_BYTES = 900_000
const hits = new Map<string, number[]>()
// Only the app itself may call this (a script can still fake the header: this stops casual reuse, not a determined one).
const ORIGINS = [/^https:\/\/pilah-iota\.vercel\.app$/, /^https:\/\/pilah-[a-z0-9-]+-nurettebayosas-projects\.vercel\.app$/, /^http:\/\/localhost:\d+$/]
// A ceiling per warm instance per day, so one visitor can't spend the whole free Gemini quota.
const DAILY_CAP = 300
let day = '', served = 0

const SYSTEM = `Kamu membantu petugas bank sampah di Indonesia memilah sampah dari foto.
Kategori yang boleh dipakai (key): ${CATEGORIES.join(', ')}.
Aturan: sampah berlapis (sachet, bungkus mi, kemasan snack), styrofoam, tisu, popok dan puntung = "residu".
Baterai, lampu, obat, kaleng cat/pestisida = "b3". Sisa makanan dan daun = "organik".
Kalau barang kotor berminyak (kardus pizza, kresek berlemak), sebut di "persiapan" dan pakai "residu" bila tidak bisa dibersihkan.
Jawab JSON saja: {"items":[{"nama":"nama barang dalam bahasa sehari-hari","kategori":"key","yakin":0-1,"persiapan":"satu kalimat"}],"catatan":"opsional, satu kalimat"}.
Maksimal 6 item. Jangan mengarang harga.`

interface Item { nama: string; kategori: string; yakin: number; persiapan: string }

export function validate(raw: unknown): { items: Item[]; catatan?: string } {
  const r = (raw ?? {}) as { items?: unknown; catatan?: unknown }
  const items = (Array.isArray(r.items) ? r.items : []).slice(0, 6).flatMap((x) => {
    const it = x as Partial<Item>
    if (typeof it.nama !== 'string' || typeof it.kategori !== 'string' || !CATEGORIES.includes(it.kategori)) return []
    const yakin = typeof it.yakin === 'number' ? Math.max(0, Math.min(1, it.yakin)) : 0.5
    return [{ nama: it.nama.slice(0, 60), kategori: it.kategori, yakin, persiapan: String(it.persiapan ?? '').slice(0, 160) }]
  })
  return { items, ...(typeof r.catatan === 'string' ? { catatan: r.catatan.slice(0, 200) } : {}) }
}

function limited(ip: string, perMinute = 6): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000)
  recent.push(now)
  hits.set(ip, recent)
  return recent.length > perMinute
}

export default async function handler(req: Request): Promise<Response> {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  let image: string
  let en = false
  try {
    const b = (await req.json()) as { image: string; lang?: string }
    image = b.image
    en = b.lang === 'en'
  } catch {
    return json({ error: 'Body must be JSON {image: dataURL, lang?: "id"|"en"}' }, 400)
  }
  const say = (id: string, english: string) => (en ? english : id)
  const origin = req.headers.get('origin') ?? ''
  if (!ORIGINS.some((o) => o.test(origin))) return json({ error: 'Forbidden' }, 403)
  const today = new Date().toISOString().slice(0, 10)
  if (today !== day) { day = today; served = 0 }
  if (++served > DAILY_CAP) return json({ error: say('Tanya Pilah sudah dipakai banyak hari ini. Coba lagi besok.', 'Ask Pilah has been used a lot today. Try again tomorrow.') }, 429)
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'anon'
  if (limited(ip)) return json({ error: say('Terlalu sering. Coba lagi sebentar.', 'Too many requests. Try again in a minute.') }, 429)
  const key = process.env.GEMINI_API_KEY
  if (!key) return json({ error: say('Tanya Pilah belum diaktifkan di server ini.', 'Ask Pilah is not switched on for this server.') }, 503)
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) return json({ error: say('Gambar tidak valid', 'Invalid image') }, 400)
  if (image.length * 0.75 > MAX_BYTES) return json({ error: say('Gambar terlalu besar', 'Image too large') }, 413)

  const body = {
    model: 'gemini-2.5-flash',
    temperature: 0.1,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: en ? `${SYSTEM}
Tulis nilai "nama", "persiapan" dan "catatan" dalam bahasa Inggris (English). Key JSON dan "kategori" tetap seperti di atas.` : SYSTEM },
      { role: 'user', content: [{ type: 'text', text: 'Pilah barang di foto ini.' }, { type: 'image_url', image_url: { url: image } }] },
    ],
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    }).catch(() => null)
    if (!r) continue
    if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 1200)); continue }
    if (!r.ok) return json({ error: say(`Model menolak (${r.status})`, `The model refused (${r.status})`) }, 502)
    const data = (await r.json()) as { choices?: { message?: { content?: string } }[] }
    const text = data.choices?.[0]?.message?.content ?? ''
    try {
      const m = text.match(/\{[\s\S]*\}/)
      return json(validate(JSON.parse(m ? m[0] : text)))
    } catch {
      return json({ error: say('Jawaban model tidak bisa dibaca', 'Could not read the model answer') }, 502)
    }
  }
  return json({ error: say('Layanan sedang sibuk. Coba lagi.', 'The service is busy. Try again.') }, 503)
}

export const config = { runtime: 'edge' }
