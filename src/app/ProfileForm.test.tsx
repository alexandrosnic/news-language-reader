// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProfileForm from './ProfileForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const props = {
  homeLangs: [{ code: 'en', name: 'English' }],
  targetLangs: [{ code: 'de', name: 'German' }],
  sourcesByHome: { en: [{ id: 'a', name: 'Source A', licence: 'CC BY 4.0' }] },
  initial: { homeLang: 'en', targetLang: 'de', sourceIds: ['a'] },
};

describe('ProfileForm', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('a rejected fetch re-enables Save and shows a message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    render(<ProfileForm {...props} />);
    const save = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(save);
    await screen.findByRole('alert');
    expect(screen.getByRole('alert').textContent).toMatch(/something went wrong/i);
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
  });

  it("shows the server's message for a 400", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Choose at least one source.' }), { status: 400 })),
    );
    render(<ProfileForm {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Choose at least one source.');
  });
});
