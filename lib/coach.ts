/**
 * Client for the coach-chat Edge Function (Peter). Replies stream as Server-Sent Events, so text
 * appears as it's written. The Gemini key stays on the server; the app only sends the user's login.
 * Tool results arrive as cards (see supabase/functions/coach-chat/cards.ts); anything that saves
 * data is only a proposal until the user taps Confirm (lib/coachActions.ts).
 */
import { fetch } from 'expo/fetch';

import { parseEvents, type Card, type CoachEvent, type Place } from '@/lib/coachFormat';
import { requireSupabase } from '@/lib/supabase';

export type { CoachEvent } from '@/lib/coachFormat';

export type CoachMessage = {
  id: string;
  /** Database id (null until the server has saved it). */
  dbId: number | null;
  role: 'user' | 'assistant';
  content: string;
  cards: Card[];
  createdAt: string;
};

export type PhotoAttachment = {
  photo_path: string;
  items: { name: string; local_name: string | null; grams: number; calories: number; protein_g: number; carbs_g: number; fat_g: number; fibre_g: number }[];
};

const URL_BASE = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const ENDPOINT = `${URL_BASE}/functions/v1/coach-chat`;

async function token(): Promise<string | null> {
  const { data } = await requireSupabase().auth.getSession();
  return data.session?.access_token ?? null;
}

const headers = (t: string) => ({ Authorization: `Bearer ${t}`, apikey: KEY, 'Content-Type': 'application/json' });

/** Send a message (optionally with an analysed meal photo) and receive Peter's reply piece by piece. */
export async function sendCoachMessage(
  message: string,
  lang: 'en' | 'bn',
  onEvent: (e: CoachEvent) => void,
  options: { signal?: AbortSignal; attachment?: PhotoAttachment } = {},
): Promise<void> {
  const { signal, attachment } = options;
  const t = await token();
  if (!t) {
    onEvent({ type: 'error', message: 'Please log in again.' });
    return;
  }
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { ...headers(t), Accept: 'text/event-stream' },
      body: JSON.stringify({ message, lang, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(attachment ? { attachment } : {}) }),
      signal,
    });
  } catch {
    if (!signal?.aborted) onEvent({ type: 'error', message: lang === 'bn' ? 'ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।' : 'Check your internet connection and try again.' });
    return;
  }
  if (!res.ok) {
    let body: { error?: string; message?: string } = {};
    try {
      body = await res.json();
    } catch {
      // not JSON
    }
    if (res.status === 429 && body.error === 'daily_limit') onEvent({ type: 'limit', message: body.message ?? '' });
    else if (res.status === 403 && body.error === 'age') onEvent({ type: 'unavailable', message: body.message ?? '' });
    else onEvent({ type: 'error', message: body.message ?? "Sorry, Peter couldn't answer this time. Please try again." });
    return;
  }
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  const emit = (events: CoachEvent[]) => {
    for (const e of events) {
      if (e.type === 'done' || e.type === 'error') finished = true;
      onEvent(e);
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseEvents(buffer);
      buffer = rest;
      emit(events);
    }
    emit(parseEvents(`${buffer}\n\n`).events);
  } catch {
    if (signal?.aborted) return;
  }
  if (!finished && !signal?.aborted) onEvent({ type: 'error', message: lang === 'bn' ? 'সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন।' : 'The connection dropped. Please try again.' });
}

type Row = { id: number; role: 'user' | 'assistant'; content: string; tool_calls: { card?: Card }[] | null; created_at: string };

/** Recent conversation, oldest first. */
export async function loadCoachHistory(limit = 60): Promise<CoachMessage[]> {
  const { data, error } = await requireSupabase()
    .from('coach_messages')
    .select('id, role, content, tool_calls, created_at')
    .order('id', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).reverse().map((r) => ({
    id: String(r.id),
    dbId: r.id,
    role: r.role,
    content: r.content,
    cards: (r.tool_calls ?? []).flatMap((t) => (t.card ? [t.card] : [])),
    createdAt: r.created_at,
  }));
}

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const t = await token();
  if (!t) throw new Error('Please log in again.');
  let res;
  try {
    res = await fetch(ENDPOINT, { method: 'POST', headers: headers(t), body: JSON.stringify(body) });
  } catch {
    throw new Error('Check your internet connection and try again.');
  }
  const json = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(json.message ?? 'Something went wrong. Please try again.');
  return json;
}

/** The user tapped Remember on a memory card: the server saves the fact. */
export function rememberFact(messageId: number, cardId: string, lang: 'en' | 'bn') {
  return post<{ ok: true }>({ mode: 'remember', messageId, cardId, lang });
}

/** Today's tip from Peter, or null (none today, or the coach isn't available). Never throws. */
export async function fetchDailyTip(lang: 'en' | 'bn'): Promise<{ tip: string | null; retry: boolean }> {
  try {
    const res = await post<{ tip: string | null; retry?: boolean }>({ mode: 'tip', lang, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    return { tip: typeof res.tip === 'string' && res.tip.trim() ? res.tip.trim() : null, retry: !!res.retry };
  } catch {
    return { tip: null, retry: true };
  }
}

/** Record what happened to a card, so the history (and Peter) know it was confirmed or cancelled. */
export async function resolveCard(messageId: number | null, cardId: string, status: 'confirmed' | 'cancelled' | 'failed' | 'done', result?: string) {
  if (messageId === null) return;
  try {
    await post({ mode: 'resolve', messageId, cardId, status, result });
  } catch (e) {
    // The action itself already happened; only the chat record is behind.
    console.warn('Saving card status failed', e instanceof Error ? e.message : e);
  }
}

/**
 * Nearby places for a find_nearby_food card. The location is sent for this one search only:
 * the server neither stores nor logs it. `configured: false` means no Places key is set.
 */
export function fetchNearby(messageId: number, cardId: string, lat: number, lng: number) {
  return post<{ configured: boolean; results: Place[] }>({ mode: 'places', messageId, cardId, lat, lng });
}

/** Delete the whole conversation (and Peter's summary of it). */
export async function clearCoachHistory(): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('coach_messages').delete().gte('id', 0);
  if (error) throw new Error(error.message);
  await supabase.from('coach_summaries').delete().not('user_id', 'is', null);
}
