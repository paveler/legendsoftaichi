import { NextResponse } from 'next/server';
import { submitRegistration } from '@/lib/directual';
import { CLOSURE_MESSAGE, parseRegistration, PERFORMER_REGISTRATION_OPEN } from '@/lib/registration';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!PERFORMER_REGISTRATION_OPEN && (body?.role === 'athlete' || body?.role === 'group')) {
    return NextResponse.json({ error: 'registration_closed', message: CLOSURE_MESSAGE }, { status: 410 });
  }
  const parsed = parseRegistration(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: 'validation', fields: parsed.errors }, { status: 400 });
  }

  try {
    return NextResponse.json(await submitRegistration(parsed.data));
  } catch (err) {
    console.error('[register]', err);
    return NextResponse.json({ error: 'upstream' }, { status: 502 });
  }
}
