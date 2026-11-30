import { describe, expect, it } from 'vitest';
import { decide } from './redirects';

describe('decide', () => {
  it.each(['/feed', '/onboarding', '/settings'])('signed out on %s goes to /', (pathname) => {
    expect(decide({ signedIn: false, hasProfile: false, pathname })).toBe('/');
  });
  it.each(['/feed', '/settings'])('signed in without profile on %s goes to /onboarding', (pathname) => {
    expect(decide({ signedIn: true, hasProfile: false, pathname })).toBe('/onboarding');
  });
  it('signed in without profile may stay on /onboarding', () => {
    expect(decide({ signedIn: true, hasProfile: false, pathname: '/onboarding' })).toBeNull();
  });
  it.each(['/feed', '/onboarding', '/settings'])('signed in with profile passes on %s', (pathname) => {
    expect(decide({ signedIn: true, hasProfile: true, pathname })).toBeNull();
  });
});
