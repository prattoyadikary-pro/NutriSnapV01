import { useEffect, useMemo, useState } from 'react';

import { PHOTO_BUCKET } from '@/lib/scan';
import { requireSupabase } from '@/lib/supabase';

/** Signed links to private meal photos last an hour; we reuse them for 50 minutes. */
const LINK_SECONDS = 3600;
const REUSE_MS = 50 * 60 * 1000;
const cache = new Map<string, { url: string; expires: number }>();

function cached(path: string): string | undefined {
  const hit = cache.get(path);
  return hit && hit.expires > Date.now() ? hit.url : undefined;
}

/** Temporary links for meal photos (the bucket is private), keyed by photo path. */
export function useMealPhotoUrls(paths: string[]): Record<string, string> {
  const key = [...new Set(paths)].sort().join('|');
  // Bumped when new links arrive, so the result below is worked out again.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const missing = (key ? key.split('|') : []).filter((p) => !cached(p));
    if (missing.length === 0) return;
    requireSupabase()
      .storage.from(PHOTO_BUCKET)
      .createSignedUrls(missing, LINK_SECONDS)
      .then(({ data, error }) => {
        if (error) {
          console.warn('Could not load meal photos', error);
          return;
        }
        for (const row of data ?? []) {
          if (row.path && row.signedUrl) cache.set(row.path, { url: row.signedUrl, expires: Date.now() + REUSE_MS });
        }
        if (!cancelled) setVersion((v) => v + 1);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return useMemo(() => {
    void version;
    const out: Record<string, string> = {};
    for (const p of key ? key.split('|') : []) {
      const url = cached(p);
      if (url) out[p] = url;
    }
    return out;
  }, [key, version]);
}
