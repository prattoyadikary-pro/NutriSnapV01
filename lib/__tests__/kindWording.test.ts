// Motivation and reminder wording must stay kind: no shame, guilt, pressure or "failure" language.
import { bn } from '@/lib/i18n/bn';
import { en } from '@/lib/i18n/en';

const AREAS = /^(motivation|badge|recap|reminders|notif|coach|tip|memory|water\.goalReached|meals\.empty)/;
const EN_BANNED =
  /\b(fail|failed|failure|failing|guilt|guilty|shame|ashamed|lazy|bad|cheat|naughty|lose|losing|lost|broke|break your|ruin|behind|disappoint\w*|should have|must|warning)\b/i;
// Bangla: অপরাধবোধ (guilt), লজ্জা (shame), ব্যর্থ (failed), খারাপ (bad), অলস (lazy), নষ্ট হয়েছে (ruined)
const BN_BANNED = /(অপরাধবোধ|লজ্জা|ব্যর্থ|খারাপ|অলস|নষ্ট হয়েছে|হারিয়ে ফেলেছেন)/;

describe('kind wording', () => {
  const keys = (Object.keys(en) as (keyof typeof en)[]).filter((k) => AREAS.test(k));

  it('covers the motivation and reminder strings', () => {
    expect(keys.length).toBeGreaterThan(100);
  });

  it.each(keys)('%s (English) is kind', (k) => {
    expect(en[k]).not.toMatch(EN_BANNED);
    expect(en[k]).not.toMatch(/!{2,}/); // no shouting
  });

  it.each(keys)('%s (Bangla) is kind', (k) => {
    expect(bn[k]).not.toMatch(BN_BANNED);
  });
});
