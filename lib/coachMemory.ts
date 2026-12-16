/** "What Peter knows about me": the facts in coach_memory. Users can read and delete their own. */
import { useCallback, useEffect, useState } from 'react';

import { requireSupabase } from '@/lib/supabase';

export type Memory = { id: number; fact: string; createdAt: string };

export async function listMemories(): Promise<Memory[]> {
  const { data, error } = await requireSupabase().from('coach_memory').select('id, fact, created_at').order('id', { ascending: false });
  if (error) throw new Error("Couldn't load what Peter remembers. Check your internet connection.");
  return ((data ?? []) as { id: number; fact: string; created_at: string }[]).map((r) => ({ id: r.id, fact: r.fact, createdAt: r.created_at }));
}

export async function deleteMemory(id: number): Promise<void> {
  const { error } = await requireSupabase().from('coach_memory').delete().eq('id', id);
  if (error) throw new Error("Couldn't delete that. Please try again.");
}

export async function deleteAllMemories(): Promise<void> {
  const { error } = await requireSupabase().from('coach_memory').delete().gte('id', 0);
  if (error) throw new Error("Couldn't delete everything. Please try again.");
}

export function useMemories() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setMemories(await listMemories());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Loading from the server once when the screen opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  const remove = useCallback(async (id: number) => {
    await deleteMemory(id);
    setMemories((m) => m.filter((x) => x.id !== id));
  }, []);

  const removeAll = useCallback(async () => {
    await deleteAllMemories();
    setMemories([]);
  }, []);

  return { memories, loading, error, reload, remove, removeAll };
}
