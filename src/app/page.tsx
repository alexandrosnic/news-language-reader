import { signIn, googleEnabled } from '@/auth';
import styles from './forms.module.css';

export default function Home() {
  return (
    <main className={styles.main}>
      <h1>News in two languages</h1>
      <p>
        Read real news in your own language while a few words at a time appear in the language
        you are learning. Tap a word to see what it means.
      </p>
      <form
        className={styles.form}
        action={async (formData) => {
          'use server';
          await signIn('nodemailer', { email: formData.get('email'), redirectTo: '/feed' });
        }}
      >
        <label className={styles.field}>
          <span>Email address</span>
          <input type="email" name="email" required autoComplete="email" />
        </label>
        <button type="submit" className={styles.button}>
          Email me a sign-in link
        </button>
      </form>
      {googleEnabled && (
        <form
          action={async () => {
            'use server';
            await signIn('google', { redirectTo: '/feed' });
          }}
        >
          <button type="submit" className={styles.button}>
            Sign in with Google
          </button>
        </form>
      )}
    </main>
  );
}
