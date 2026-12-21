// /api/admin/provision — atölye yazıcısı (scripts/provision.mjs) için.
//   GET  ?order=TAB-2026-XXXXX  → siparişin akıllı lambalarının reçeteleri
//   GET  ?design=<uuid>         → tek kayıtlı tasarımın reçetesi (deneme)
//   POST { serial, firmware, recipe } → yazılan lambayı lamp_units'e kaydeder
// Yetki: x-admin-secret = ADMIN_API_SECRET (admin/orders ile aynı).
import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase/server'
import { recipeForDesign, recipesForOrder, type LampRecipe } from '@/lib/provision/recipe'

export const dynamic = 'force-dynamic'

function authorized(request: Request) {
  const secret = process.env.ADMIN_API_SECRET
  return !!secret && request.headers.get('x-admin-secret') === secret
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ORDER_RE = /^TAB-\d{4}-[0-9A-Z]{5}$/i
const SERIAL_RE = /^AB-[0-9A-F]{12}$/i

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { searchParams } = new URL(request.url)
  const order = searchParams.get('order')
  const design = searchParams.get('design')
  try {
    if (order) {
      if (!ORDER_RE.test(order)) return NextResponse.json({ error: 'bad_order_number' }, { status: 400 })
      const res = await recipesForOrder(order)
      if (!res) return NextResponse.json({ error: 'order_not_found' }, { status: 404 })
      return NextResponse.json(res)
    }
    if (design) {
      if (!UUID_RE.test(design)) return NextResponse.json({ error: 'bad_design_id' }, { status: 400 })
      const r = await recipeForDesign(design)
      if (!r) return NextResponse.json({ error: 'design_not_found' }, { status: 404 })
      return NextResponse.json({ recipes: [r], skipped: [] })
    }
    return NextResponse.json({ error: 'order_or_design_required' }, { status: 400 })
  } catch (err) {
    console.error('[admin/provision GET]', err)
    return NextResponse.json({ error: 'recipe_failed' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: { serial?: string; firmware?: string; recipe?: LampRecipe }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'bad_json' }, { status: 400 })
  }
  const { serial, firmware, recipe } = body
  if (!serial || !SERIAL_RE.test(serial) || !recipe || !Array.isArray(recipe.parts)) {
    return NextResponse.json({ error: 'serial_and_recipe_required' }, { status: 400 })
  }
  const admin = createSupabaseAdminClient() as any
  const { data, error } = await admin
    .from('lamp_units')
    .insert({
      serial: serial.toUpperCase(),
      firmware: firmware ?? null,
      order_id: recipe.orderId && UUID_RE.test(recipe.orderId) ? recipe.orderId : null,
      order_item_id: recipe.orderItemId && UUID_RE.test(recipe.orderItemId) ? recipe.orderItemId : null,
      custom_design_id: recipe.designId && UUID_RE.test(recipe.designId) ? recipe.designId : null,
      unit_index: recipe.unit ?? 1,
      recipe,
    })
    .select('id, provisioned_at')
    .single()
  if (error) {
    // Tablo henüz kurulmadıysa (supabase/migrations/20261220_lamp_units.sql)
    const missing = error.code === '42P01' || error.code === 'PGRST205'
    return NextResponse.json({ error: missing ? 'lamp_units_missing' : error.message }, { status: missing ? 503 : 500 })
  }
  return NextResponse.json({ ok: true, ...data })
}
