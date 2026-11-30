import { auth } from '@/auth';
import { ItemNotFound, viewItem } from '@/reader/service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Asking for a view is what counts as "shown" to this reader.
export async function POST(_request: Request, ctx: RouteContext<'/api/items/[id]/view'>) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: 'No such item.' }, { status: 404 });
  const today = new Date().toISOString().slice(0, 10); // the server's UTC date
  try {
    return Response.json(await viewItem(session.user.id, id, today));
  } catch (e) {
    if (e instanceof ItemNotFound) return Response.json({ error: 'No such item.' }, { status: 404 });
    throw e;
  }
}
