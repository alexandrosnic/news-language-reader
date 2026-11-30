import { auth } from '@/auth';
import { ProfileError, saveProfile } from '@/reader/profile';

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Please fill in every field.' }, { status: 400 });
  }
  try {
    await saveProfile(session.user.id, body);
  } catch (e) {
    if (e instanceof ProfileError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
  return Response.json({ ok: true });
}
