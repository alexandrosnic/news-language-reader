import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { decide } from '@/redirects';
import { getProfile } from '@/reader/profile';

// Next.js 16 calls this convention "proxy" (it was "middleware"); it runs on Node, so the
// database session and profile lookups work here.
export default auth(async (req) => {
  const userId = req.auth?.user?.id;
  const target = decide({
    signedIn: Boolean(userId),
    hasProfile: userId ? Boolean(await getProfile(userId)) : false,
    pathname: req.nextUrl.pathname,
  });
  if (target) return NextResponse.redirect(new URL(target, req.nextUrl));
});

export const config = { matcher: ['/feed/:path*', '/onboarding/:path*', '/settings/:path*'] };
