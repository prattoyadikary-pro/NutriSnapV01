import { friendlyAuthError, validateCode, validateEmail, validateNewPassword } from '@/lib/authErrors';

describe('validateEmail', () => {
  it.each(['name@example.com', ' rahim.uddin@mail.co.bd ', 'a+b@x.io'])('accepts %s', (email) => {
    expect(validateEmail(email)).toBeNull();
  });
  it.each(['', '   ', 'name', 'name@', 'name@example', 'na me@example.com'])('rejects "%s"', (email) => {
    expect(validateEmail(email)).not.toBeNull();
  });
});

describe('validateNewPassword', () => {
  it('requires 8+ characters with letters and numbers', () => {
    expect(validateNewPassword('')).toMatch(/choose a password/);
    expect(validateNewPassword('abc12')).toMatch(/at least 8/);
    expect(validateNewPassword('abcdefgh')).toMatch(/letters and numbers/);
    expect(validateNewPassword('12345678')).toMatch(/letters and numbers/);
    expect(validateNewPassword('banana42')).toBeNull();
  });
});

describe('validateCode', () => {
  it('accepts 6 to 10 digit codes', () => {
    expect(validateCode('123456')).toBeNull();
    expect(validateCode(' 12345678 ')).toBeNull();
    expect(validateCode('12345')).not.toBeNull();
    expect(validateCode('12a456')).not.toBeNull();
    expect(validateCode('')).toMatch(/enter the code/);
  });
});

describe('friendlyAuthError', () => {
  it('maps Supabase error codes to friendly text', () => {
    expect(friendlyAuthError({ code: 'invalid_credentials' })).toMatch(/don't match/);
    expect(friendlyAuthError({ code: 'user_already_exists' })).toMatch(/already exists/);
    expect(friendlyAuthError({ code: 'otp_expired' })).toMatch(/expired/);
    expect(friendlyAuthError({ code: 'over_email_send_rate_limit' })).toMatch(/wait a minute/);
  });
  it('explains a sign-in provider that is switched off', () => {
    expect(friendlyAuthError({ code: 'provider_disabled' })).toMatch(/isn't switched on/);
    expect(friendlyAuthError(new Error('Unsupported provider: provider is not enabled'))).toMatch(/isn't switched on/);
    expect(friendlyAuthError(new Error('Unacceptable audience in id_token: [host.exp.Exponent]'))).toMatch(/Apple/);
  });
  it('explains network problems', () => {
    expect(friendlyAuthError(new TypeError('Network request failed'))).toMatch(/internet connection/);
  });
  it('never shows raw technical messages', () => {
    expect(friendlyAuthError(new Error('JWT expired at 1234 xyz'))).toBe('Something went wrong. Please try again.');
    expect(friendlyAuthError(null)).toBe('Something went wrong. Please try again.');
  });
});
