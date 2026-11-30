import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import ProfileForm from '../ProfileForm';
import { formOptions } from '../profile-fields';
import { HOME_LANGS, TARGET_LANGS } from '@/config/languages';
import { getProfile } from '@/reader/profile';
import styles from '../forms.module.css';

async function OnboardingContent() {
  const session = await auth();
  if (!session?.user?.id) redirect('/');
  const profile = await getProfile(session.user.id);
  const homeLang = HOME_LANGS[0];
  return (
    <main className={styles.main}>
      <h1>Set up your reading</h1>
      <ProfileForm
        {...formOptions()}
        initial={profile ?? { homeLang, targetLang: TARGET_LANGS.find((l) => l !== homeLang) ?? '', sourceIds: [] }}
      />
    </main>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense>
      <OnboardingContent />
    </Suspense>
  );
}
