/**
 * Client for the coach-chat Edge Function (Nuri). Replies stream as Server-Sent Events, so text
 * appears as it's written. The Gemini key stays on the server; the app only sends the user's login.
 */
import { fetch } from 'expo/fetch';

import { parseEvents } from '@/lib/coachFormat';
import { requireSupabase } from '@/lib/supabase';

export type CoachAction = { name: string; ok: boolean; detail: string };
export type CoachMessage = { id: string; role: 'user' | 'assistant'; content: string; actions: CoachAction[]; createdAt: string };

export type { CoachEvent } from '@/lib/coachFormat';
import type { CoachEvent } from '@/lib/coachFormat';

const URL_BASE = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** Send a message and receive Nuri's reply piece by piece. Resolves when the reply is finished. */
export async function sendCoachMessage(message: string, lang: 'en' | 'bn', onEvent: (e: CoachEvent) => void, signal?: AbortSignal): Promise<void> {
  const { data } = await requireSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    onEvent({ type: 'error', message: 'Please log in again.' });
    return;
  }
  let res;
  try {
    res = await fetch(`${URL_BASE}/functions/v1/coach-chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: KEY, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ message, lang, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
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
    else onEvent({ type: 'error', message: body.message ?? "Sorry, Nuri couldn't answer this time. Please try again." });
    return;
  }
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseEvents(buffer);
      buffer = rest;
      for (const e of events) {
        if (e.type === 'done' || e.type === 'error') finished = true;
        onEvent(e);
      }
    }
    const { events } = parseEvents(`${buffer}\n\n`);
    for (const e of events) {
      if (e.type === 'done' || e.type === 'error') finished = true;
      onEvent(e);
    }
  } catch {
    if (signal?.aborted) return;
  }
  if (!finished && !signal?.aborted) onEvent({ type: 'error', message: lang === 'bn' ? 'সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন।' : 'The connection dropped. Please try again.' });
}

/** Recent conversation, oldest first. */
export async function loadCoachHistory(limit = 60): Promise<CoachMessage[]> {
  const { data, error } = await requireSupabase()
    .from('coach_messages')
    .select('id, role, content, tool_calls, created_at')
    .order('id', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: number; role: 'user' | 'assistant'; content: string; tool_calls: { name: string; ok: boolean; summary: string }[] | null; created_at: string }[])
    .reverse()
    .map((r) => ({
      id: String(r.id),
      role: r.role,
      content: r.content,
      actions: (r.tool_calls ?? []).map((t) => ({ name: t.name, ok: t.ok, detail: t.summary })),
      createdAt: r.created_at,
    }));
}

/** Delete the whole conversation (and Nuri's summary of it). */
export async function clearCoachHistory(): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('coach_messages').delete().gte('id', 0);
  if (error) throw new Error(error.message);
  await supabase.from('coach_summaries').delete().not('user_id', 'is', null);
}
