/** Pure helpers for the coach chat (tested in lib/__tests__/coachChat.test.ts). */

export type CoachEvent =
  | { type: 'text'; text: string }
  | { type: 'action'; name: string; ok: boolean; detail: string }
  | { type: 'done'; remaining: number | null }
  | { type: 'limit'; message: string }
  | { type: 'error'; message: string };

/** Split an SSE buffer into complete JSON events; returns the unfinished rest. */
export function parseEvents(buffer: string): { events: CoachEvent[]; rest: string } {
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: CoachEvent[] = [];
  for (const block of blocks) {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('');
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as CoachEvent);
    } catch {
      // ignore a broken event
    }
  }
  return { events, rest };
}

/** Light formatting for replies: **bold** segments and "* " bullets. */
export function formatReply(text: string): { text: string; bold: boolean }[] {
  const clean = text.replace(/^[ \t]*[*-][ \t]+/gm, '• ');
  const out: { text: string; bold: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/gs;
  let last = 0;
  for (const m of clean.matchAll(re)) {
    if (m.index! > last) out.push({ text: clean.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = m.index! + m[0].length;
  }
  if (last < clean.length) out.push({ text: clean.slice(last), bold: false });
  return out;
}
