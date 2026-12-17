import { isUsedUp, restFor, sendWithBackupKey } from '@/supabase/functions/_shared/geminiKey';

const env: Record<string, string | undefined> = {};
(globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => env[k] } };
const res = (status: number, body = '') => new Response(body, { status });

describe('backup Gemini key', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('treats quota and rate limits as used up, not other errors', () => {
    expect(isUsedUp(429, '')).toBe(true);
    expect(isUsedUp(403, 'The Gemini API free tier is not available for this project')).toBe(true);
    expect(isUsedUp(403, 'Quota exceeded')).toBe(true);
    expect(isUsedUp(403, 'permission denied for model')).toBe(false);
    expect(isUsedUp(400, 'API key not valid')).toBe(false);
    expect(isUsedUp(500, '')).toBe(false);
  });

  it('rests a key for a minute, or until the daily reset', () => {
    const now = Date.UTC(2026, 11, 17, 10, 0);
    expect(restFor('Resource has been exhausted (per minute)', now)).toBe(60_000);
    expect(restFor('Quota exceeded for metric GenerateRequestsPerDay', now)).toBe(Date.UTC(2026, 11, 18, 8) - now);
  });

  it('uses the backup key when the main one is used up, then skips the main key for a while', async () => {
    env.GEMINI2_API_KEY = 'backup-1';
    const send = jest.fn(async (key: string) => (key === 'main-1' ? res(429, 'quota') : res(200, 'ok')));
    expect((await sendWithBackupKey('main-1', send)).status).toBe(200);
    expect(send.mock.calls.map((c) => c[0])).toEqual(['main-1', 'backup-1']);
    send.mockClear();
    await sendWithBackupKey('main-1', send);
    expect(send.mock.calls.map((c) => c[0])).toEqual(['backup-1']);
  });

  it('does not switch keys for other errors, or without a backup', async () => {
    env.GEMINI2_API_KEY = 'backup-2';
    const bad = jest.fn(async () => res(400, 'bad request'));
    expect((await sendWithBackupKey('main-2', bad)).status).toBe(400);
    expect(bad).toHaveBeenCalledTimes(1);
    env.GEMINI2_API_KEY = undefined;
    const limited = jest.fn(async () => res(429, 'quota'));
    expect((await sendWithBackupKey('main-3', limited)).status).toBe(429);
    expect(limited).toHaveBeenCalledTimes(1);
  });
});

describe('backup Gemini model', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { fallbackModel, isBusy, DEFAULT_FALLBACK_MODEL } = require('@/supabase/functions/_shared/geminiKey');

  it('counts overload and rate limits as busy', () => {
    expect([429, 500, 503].every(isBusy)).toBe(true);
    expect([200, 400, 403, 404].some(isBusy)).toBe(false);
  });

  it('picks the default backup model, a configured one, or none if it is the same', () => {
    expect(fallbackModel('gemini-3.5-flash-lite')).toBe(DEFAULT_FALLBACK_MODEL);
    expect(fallbackModel(DEFAULT_FALLBACK_MODEL)).toBeNull();
    env.GEMINI_FALLBACK_MODEL = 'some-other-model';
    expect(fallbackModel('gemini-3.5-flash-lite')).toBe('some-other-model');
    env.GEMINI_FALLBACK_MODEL = undefined;
  });
});
