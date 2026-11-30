import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getProfile } from '@/reader/profile';
import { getFeed } from '@/reader/service';
import FeedList from './FeedList';
import './feed.css';

async function FeedContent() {
  const session = await auth();
  if (!session?.user?.id) redirect('/');
  if (!(await getProfile(session.user.id))) redirect('/onboarding');
  const entries = await getFeed(session.user.id);
  return (
    <main className="feed-main">
      <header className="feed-header">
        <h1>Your feed</h1>
        <Link href="/settings" className="feed-link feed-settings">
          Settings
        </Link>
      </header>
      <FeedList initial={entries} />
    </main>
  );
}

export default function Feed() {
  return (
    <Suspense>
      <FeedContent />
    </Suspense>
  );
}
