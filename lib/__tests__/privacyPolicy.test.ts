import { PRIVACY_POLICY } from '@/constants/privacyPolicy';

describe('privacy policy', () => {
  it('docs/privacy-policy.md matches the in-app copy (run: node scripts/export-privacy-policy.mjs)', () => {
    // Plain jest APIs only (the app's type-check has no Node types).
    const fs = jest.requireActual<{ readFileSync: (p: string, enc: 'utf8') => string }>('fs');
    const testPath = expect.getState().testPath ?? '';
    const docPath = testPath.replace(/[\\/]lib[\\/]__tests__[\\/][^\\/]+$/, '/docs/privacy-policy.md');
    const doc = fs.readFileSync(docPath, 'utf8');
    expect(doc.replace(/\r\n/g, '\n')).toBe(PRIVACY_POLICY.replace(/\r\n/g, '\n'));
  });
  it.each([
    ['coach chats', /Coach chats/],
    ['coach memory', /Coach memory/],
    ['Gemini processing', /Google's Gemini API/],
    ['restaurant location', /Location for restaurant search/],
    ['location never stored', /never store or log your location/],
    ['Places', /Google Places API/],
    ['deleting memory', /What Peter knows about me/],
    ['account deletion', /delete your account/],
  ])('covers %s', (_, re) => expect(PRIVACY_POLICY).toMatch(re));
});
