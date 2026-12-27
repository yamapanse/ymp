import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const secret = process.env.KEEP_ALIVE_SECRET;
  const authorization = request.headers.get('authorization');

  if (!secret || authorization !== `Bearer ${secret}`) {
    return new Response('Unauthorized', {
      status: 401,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from('profiles').select('id').limit(1);

  if (error) {
    console.error('[keep-alive] Supabase query failed:', error.message);
    return Response.json(
      { ok: false },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return Response.json(
    { ok: true },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
