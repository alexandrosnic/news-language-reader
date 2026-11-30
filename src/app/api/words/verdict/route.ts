import { auth } from '@/auth';
import { recordVerdict } from '@/reader/service';

const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Bad request.' }, { status: 400 });
  }
  const { lemma, meaning, verdict } = body ?? {};
  if (!text(lemma) || !text(meaning) || (verdict !== 'more' && verdict !== 'got')) {
    return Response.json({ error: 'Bad request.' }, { status: 400 });
  }
  const today = new Date().toISOString().slice(0, 10); // the server's UTC date
  return Response.json(await recordVerdict(session.user.id, { lemma, meaning }, verdict, today));
}
