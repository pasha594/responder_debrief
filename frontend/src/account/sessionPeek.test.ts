import { describe, expect, it } from 'vitest';
import { FIREBASE_CONFIG } from '../app/config';
import { SESSION_KEY, providerOf, signedInFromRecord } from './sessionPeek';

describe('sessionPeek', () => {
  it("uses Firebase Auth's persistence key for this project", () => {
    expect(SESSION_KEY).toBe(`firebase:authUser:${FIREBASE_CONFIG.apiKey}:[DEFAULT]`);
  });

  it('reads the email from a stored session record', () => {
    const rec = {
      fbase_key: SESSION_KEY,
      value: { uid: 'abc123', email: 'crew@example.gov', providerData: [{ providerId: 'google.com' }] },
    };
    expect(signedInFromRecord(rec)).toEqual({ uid: 'abc123', email: 'crew@example.gov', provider: 'google' });
  });

  it('is signed in without an address when the account has none', () => {
    expect(signedInFromRecord({ value: { uid: 'abc123' } })).toEqual({ uid: 'abc123', email: null, provider: 'email' });
    expect(signedInFromRecord({ value: { uid: 'abc123', email: '' } })).toEqual({ uid: 'abc123', email: null, provider: 'email' });
  });

  it('tells Google accounts from email-link accounts', () => {
    expect(providerOf([{ providerId: 'password' }])).toBe('email');
    expect(providerOf([{ providerId: 'google.com' }, { providerId: 'password' }])).toBe('google');
    expect(providerOf(undefined)).toBe('email');
  });

  it('answers nobody for anything that is not a signed-in user', () => {
    for (const rec of [undefined, null, {}, { value: null }, { value: 'x' }, { value: { email: 'a@b.c' } }, { value: { uid: 7 } }]) {
      expect(signedInFromRecord(rec)).toBeNull();
    }
  });
});
