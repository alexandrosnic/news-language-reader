import Link from 'next/link';
import styles from '../forms.module.css';

// Placeholder until the feed is built.
export default function Feed() {
  return (
    <main className={styles.main}>
      <h1>Your feed</h1>
      <p>Your reading will appear here soon.</p>
      <Link href="/settings" className={styles.link}>
        Settings
      </Link>
    </main>
  );
}
