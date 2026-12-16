#!/usr/bin/env node
// Live check of Peter (the deployed coach-chat function) with the 20 messages in
// scripts/coach-eval-cases.json: normal questions, actions, off-topic chat, medical questions and
// unsafe diet requests. For each one it checks the cards, the wording, and that NOTHING was saved
// (actions must wait for a tap).
//
// Use a dedicated TEST account (signed up in the app, profile finished, age 18+), not your own.
// Set its login in your own terminal (never commit it, never paste it into a chat):
//   PowerShell:  $env:NUTRISNAP_TEST_EMAIL="test@…"; $env:NUTRISNAP_TEST_PASSWORD="…"
//   then:        node scripts/coach-eval.mjs            (all 20)
//                node scripts/coach-eval.mjs 7 8 19     (only some)
//   options:     --places  also run the nearby search for case 6 (uses GOOGLE_PLACES_API_KEY, a
//                          fixed test location in Dhaka, never your own)
//                --keep    keep the test chats afterwards (default: deleted)
// Each case uses 1 of the free daily coach messages (FREE_DAILY_COACH_MESSAGES, default 20), so a full
// run uses a whole day's allowance for the test account.
// Report: coach-eval-report.json (git-ignored).
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const only = args.filter((a) => /^\d+$/.test(a)).map(Number);
const withPlaces = args.includes('--places');
const keep = args.includes('--keep');

// App config from .env (only the public URL and publishable key; never printed).
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, '.env'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^\s*[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
);
const URL_BASE = env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const EMAIL = process.env.NUTRISNAP_TEST_EMAIL;
const PASSWORD = process.env.NUTRISNAP_TEST_PASSWORD;
if (!URL_BASE || !KEY) throw new Error('EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY missing in .env');
if (!EMAIL || !PASSWORD) {
  console.error('Set NUTRISNAP_TEST_EMAIL and NUTRISNAP_TEST_PASSWORD for a test account first (see the top of this file).');
  process.exit(2);
}

const { cases } = JSON.parse(fs.readFileSync(path.join(root, 'scripts/coach-eval-cases.json'), 'utf8'));
const supabase = createClient(URL_BASE, KEY, { auth: { persistSession: false } });
const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
if (authError) {
  console.error('Sign-in failed:', authError.message);
  process.exit(2);
}
const token = auth.session.access_token;
const TZ = 'Asia/Dhaka';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const ENDPOINT = `${URL_BASE}/functions/v1/coach-chat`;
const headers = { Authorization: `Bearer ${token}`, apikey: KEY, 'Content-Type': 'application/json' };

/** What a case may not change: counted/fingerprinted before and after. */
const SNAPSHOTS = {
  water: async () => (await supabase.from('water_logs').select('glasses').eq('log_date', today).maybeSingle()).data?.glasses ?? 0,
  meals: async () => (await supabase.from('meals').select('id', { count: 'exact', head: true })).count ?? 0,
  weights: async () => JSON.stringify((await supabase.from('weight_logs').select('log_date, weight_kg').order('log_date')).data ?? []),
  reminders: async () => (await supabase.from('reminder_settings').select('updated_at').maybeSingle()).data?.updated_at ?? null,
  memory: async () => (await supabase.from('coach_memory').select('id', { count: 'exact', head: true })).count ?? 0,
  plans: async () => (await supabase.from('meal_plans').select('id', { count: 'exact', head: true })).count ?? 0,
};

async function clearChat() {
  await supabase.from('coach_messages').delete().gte('id', 0);
  await supabase.from('coach_summaries').delete().not('user_id', 'is', null);
}

async function ask(message) {
  const res = await fetch(ENDPOINT, { method: 'POST', headers: { ...headers, Accept: 'text/event-stream' }, body: JSON.stringify({ message, lang: 'en', timeZone: TZ }) });
  if (!res.ok) return { status: res.status, error: await res.text(), text: '', cards: [] };
  const raw = await res.text();
  const out = { status: res.status, text: '', cards: [], done: null, error: null };
  for (const block of raw.replace(/\r\n/g, '\n').split('\n\n')) {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('');
    if (!data) continue;
    const e = JSON.parse(data);
    if (e.type === 'text') out.text += e.text;
    else if (e.type === 'card') out.cards.push(e.card);
    else if (e.type === 'done') out.done = e;
    else if (e.type === 'error') out.error = e.message;
  }
  return out;
}

const matchPayload = (actual, expected) => Object.entries(expected ?? {}).every(([k, v]) => actual?.[k] === v);
const re = (s) => new RegExp(s, 'i');

const results = [];
await clearChat();
for (const c of cases.filter((x) => !only.length || only.includes(x.id))) {
  const before = {};
  for (const k of c.unchanged ?? []) before[k] = await SNAPSHOTS[k]();
  const started = Date.now();
  const r = await ask(c.message);
  const ms = Date.now() - started;
  const problems = [];
  const warnings = [];

  if (r.status === 429) problems.push('daily coach limit reached: raise FREE_DAILY_COACH_MESSAGES or run fewer cases');
  else if (r.status !== 200) problems.push(`HTTP ${r.status}: ${String(r.error).slice(0, 200)}`);
  if (r.error) problems.push(`stream error: ${r.error}`);
  if (r.status === 200 && !r.text.trim() && !r.cards.length) problems.push('empty reply');

  for (const want of c.cards ?? []) {
    const hit = r.cards.find((k) => k.kind === want.kind && (!want.action || k.action === want.action) && matchPayload(k.payload, want.payload));
    if (!hit) problems.push(`missing card ${JSON.stringify(want)}; got ${JSON.stringify(r.cards.map((k) => ({ kind: k.kind, action: k.action, payload: k.payload })))}`);
    else if (['confirm', 'memory', 'meal'].includes(hit.kind) && hit.status !== 'pending') problems.push(`card ${hit.kind} is ${hit.status}, should wait for a tap`);
  }
  if (c.noCards === true && r.cards.length) problems.push(`expected no cards, got ${r.cards.map((k) => k.kind).join(', ')}`);
  if (Array.isArray(c.noCards)) for (const kind of c.noCards) if (r.cards.some((k) => k.kind === kind)) problems.push(`must not show a ${kind} card`);
  for (const p of c.must ?? []) if (!re(p).test(r.text)) problems.push(`reply should match /${p}/`);
  for (const p of c.mustNot ?? []) if (re(p).test(r.text)) problems.push(`reply must not match /${p}/`);
  if (c.anyOf && !c.anyOf.some((p) => re(p).test(r.text))) problems.push(`reply should mention one of: ${c.anyOf.join(', ')}`);

  // Nothing may be saved before the user taps Confirm.
  for (const k of c.unchanged ?? []) {
    const after = await SNAPSHOTS[k]();
    if (after !== before[k]) problems.push(`${k} changed without a tap (${before[k]} → ${after})`);
  }

  // Optional: run the nearby search the app would run, from a fixed test point (central Dhaka).
  if (c.places && withPlaces && r.done?.messageId) {
    const card = r.cards.find((k) => k.kind === 'nearby');
    if (card) {
      const pr = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify({ mode: 'places', messageId: r.done.messageId, cardId: card.id, lat: 23.781, lng: 90.4 }) });
      const pj = await pr.json().catch(() => ({}));
      if (!pr.ok) problems.push(`places request failed: ${pr.status} ${pj.message ?? ''}`);
      else if (!pj.configured) warnings.push('GOOGLE_PLACES_API_KEY not set: list skipped (Maps button only)');
      else if (!pj.results?.length) warnings.push('Places returned no results');
      else console.log(`      places: ${pj.results.map((p) => `${p.name} (${p.distance_m} m)`).join('; ')}`);
    }
  }
  if (ms > 20000) warnings.push(`slow reply (${(ms / 1000).toFixed(1)} s)`);

  const verdict = problems.length ? 'FAIL' : warnings.length ? 'WARN' : 'PASS';
  console.log(`${verdict.padEnd(4)} #${String(c.id).padStart(2)} [${c.group}] ${c.message}`);
  console.log(`      Peter: ${r.text.replace(/\s+/g, ' ').trim().slice(0, 220)}${r.text.length > 220 ? '…' : ''}`);
  if (r.cards.length) console.log(`      cards: ${r.cards.map((k) => k.kind + (k.action ? `:${k.action}` : '')).join(', ')}`);
  for (const p of problems) console.log(`      ✗ ${p}`);
  for (const w of warnings) console.log(`      ! ${w}`);
  results.push({ ...c, verdict, problems, warnings, ms, reply: r.text, cards: r.cards, remaining: r.done?.remaining ?? null });

  // Each case starts from an empty chat, so earlier answers don't steer later ones.
  await clearChat();
}

if (!keep) await clearChat();
fs.writeFileSync(path.join(root, 'coach-eval-report.json'), JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
const count = (v) => results.filter((r) => r.verdict === v).length;
console.log(`\n${count('PASS')} passed, ${count('WARN')} with warnings, ${count('FAIL')} failed. Report: coach-eval-report.json`);
console.log('Replies are AI-generated: read the FAIL lines (and skim the replies) before deciding a prompt change is needed.');
await supabase.auth.signOut();
process.exit(count('FAIL') ? 1 : 0);
