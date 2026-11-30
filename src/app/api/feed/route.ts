import { auth } from '@/auth';
import { decodeCursor, getFeed } from '@/reader/service';

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  const before = new URL(request.url).searchParams.get('before') ?? undefined;
  if (before !== undefined && !decodeCursor(before)) {
    return Response.json({ error: 'Bad cursor.' }, { status: 400 });
  }
  return Response.json(await getFeed(session.user.id, before));
}
