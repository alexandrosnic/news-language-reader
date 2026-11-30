import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { auth, signOut } from '@/auth';
import { countKnown } from '@/reader/service';
import { getProfile } from '@/reader/profile';
import ProfileForm from '../ProfileForm';
import { formOptions } from '../profile-fields';
import styles from '../forms.module.css';

async function SettingsContent() {
  const session = await auth();
  if (!session?.user?.id) redirect('/');
  const profile = await getProfile(session.user.id);
  if (!profile) redirect('/onboarding');
  const known = await countKnown(session.user.id);
  return (
    <main className={styles.main}>
      <h1>Settings</h1>
      <p>{known} words known</p>
      <ProfileForm {...formOptions()} initial={profile} />
      <form
        action={async () => {
          'use server';
          await signOut({ redirectTo: '/' });
        }}
      >
        <button type="submit" className={styles.button}>
          Sign out
        </button>
      </form>
    </main>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsContent />
    </Suspense>
  );
}
