import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const res = await fetch('https://zenquotes.io/api/today', {
      next: { revalidate: 86400 },
    });
    if (!res.ok) throw new Error('API error');
    const data = await res.json();
    const { q, a } = data[0];
    return NextResponse.json({ q, a });
  } catch {
    return NextResponse.json({ error: true }, { status: 502 });
  }
}
