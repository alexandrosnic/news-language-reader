// Where to send a visitor to a protected page, or null to let the request through.
export function decide(input: { signedIn: boolean; hasProfile: boolean; pathname: string }): string | null {
  if (!input.signedIn) return '/';
  if (!input.hasProfile && input.pathname !== '/onboarding') return '/onboarding';
  return null;
}
