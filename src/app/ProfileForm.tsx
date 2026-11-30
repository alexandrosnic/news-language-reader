'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from './forms.module.css';

export interface SourceOption {
  id: string;
  name: string;
  licence: string;
}
export interface LangOption {
  code: string;
  name: string;
}

interface Props {
  homeLangs: LangOption[];
  targetLangs: LangOption[];
  sourcesByHome: Record<string, SourceOption[]>;
  initial: { homeLang: string; targetLang: string; sourceIds: string[] };
}

const FALLBACK_ERROR = 'Something went wrong. Please try again.';

export default function ProfileForm({ homeLangs, targetLangs, sourcesByHome, initial }: Props) {
  const router = useRouter();
  const [homeLang, setHomeLang] = useState(initial.homeLang);
  const [targetLang, setTargetLang] = useState(initial.targetLang);
  const [sourceIds, setSourceIds] = useState<string[]>(initial.sourceIds);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const available = sourcesByHome[homeLang] ?? [];
  const chosen = sourceIds.filter((id) => available.some((s) => s.id === id));
  const targets = targetLangs.filter((l) => l.code !== homeLang);
  const targetValue = targets.some((l) => l.code === targetLang) ? targetLang : (targets[0]?.code ?? '');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ homeLang, targetLang: targetValue, sourceIds: chosen }),
      });
      if (res.ok) {
        router.push('/feed');
        router.refresh();
        return;
      }
      const data = await res.json().catch(() => ({}));
      setError(typeof data.error === 'string' ? data.error : FALLBACK_ERROR);
    } catch {
      setError(FALLBACK_ERROR);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      <label className={styles.field}>
        <span>Your language</span>
        <select value={homeLang} onChange={(e) => {
            setHomeLang(e.target.value);
            if (e.target.value === targetLang) setTargetLang('');
          }}>
          {homeLangs.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Language to learn</span>
        <select value={targetValue} onChange={(e) => setTargetLang(e.target.value)}>
          {targets.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className={styles.field}>
        <legend>News sources</legend>
        {available.length === 0 ? (
          <p>No sources are available yet.</p>
        ) : (
          available.map((s) => (
            <label key={s.id} className={styles.check}>
              <input
                type="checkbox"
                checked={chosen.includes(s.id)}
                onChange={(e) =>
                  setSourceIds(e.target.checked ? [...chosen, s.id] : chosen.filter((id) => id !== s.id))
                }
              />
              <span>
                {s.name}
                <small>{s.licence}</small>
              </span>
            </label>
          ))
        )}
      </fieldset>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <button type="submit" className={styles.button} disabled={busy || chosen.length === 0}>
        Save
      </button>
    </form>
  );
}
