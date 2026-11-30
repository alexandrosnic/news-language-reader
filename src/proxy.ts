import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getProfile } from '@/reader/profile';

// Next.js 16 calls this convention "proxy" (it was "middleware"); it runs on Node, so the
// database session and profile lookups work here.
export default auth(async (req) => {
  const userId = req.auth?.user?.id;
  if (!userId) return NextResponse.redirect(new URL('/', req.nextUrl));
  if (req.nextUrl.pathname !== '/onboarding' && !(await getProfile(userId))) {
    return NextResponse.redirect(new URL('/onboarding', req.nextUrl));
  }
});

export const config = { matcher: ['/feed/:path*', '/onboarding/:path*', '/settings/:path*'] };
