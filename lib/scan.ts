import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { parseMealAnalysis, type MealAnalysis } from '@/lib/meals';
import { requireSupabase } from '@/lib/supabase';

/**
 * Meal photo scanning.
 *
 * 1. preparePhoto: shrink to 1024 px JPEG.
 * 2. uploadMealPhoto: save it to the private "meal-photos" bucket under the user's folder.
 * 3. analyzeMealPhoto: the "analyze-meal" Edge Function loads it and asks Google Gemini.
 *    The Gemini key lives only on the server (Supabase secret), never in the app.
 */

/** Longest side of the photo. Big enough to recognise food, small enough to upload fast. */
const MAX_SIDE = 1024;
export const PHOTO_BUCKET = 'meal-photos';

/** Shrink and compress a photo, returning base64 JPEG. */
export async function preparePhoto(uri: string, width: number, height: number): Promise<string> {
  const scale = Math.min(1, MAX_SIDE / Math.max(width || MAX_SIDE, height || MAX_SIDE));
  const context = ImageManipulator.manipulate(uri);
  if (scale < 1) context.resize({ width: Math.round(width * scale) });
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!result.base64) throw new Error('Could not read the photo.');
  return result.base64;
}

export type ScanErrorKind = 'limit' | 'network' | 'server' | 'auth';

export class ScanError extends Error {
  constructor(
    message: string,
    public kind: ScanErrorKind,
  ) {
    super(message);
  }
}

const NETWORK_MESSAGE = "Can't reach the server. Please check your internet connection.";
const GENERIC_MESSAGE = "Sorry, we couldn't analyse that photo. Please try again.";

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Upload the prepared photo to '<user id>/<time>-<random>.jpg'. Returns its path. */
export async function uploadMealPhoto(base64: string, userId: string): Promise<string> {
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const { error } = await requireSupabase()
    .storage.from(PHOTO_BUCKET)
    // React Native uploads need an ArrayBuffer (not a Blob/File).
    .upload(path, base64ToBytes(base64).buffer as ArrayBuffer, { contentType: 'image/jpeg', upsert: false });
  if (error) {
    console.warn('Photo upload failed', error);
    if (/fetch|network/i.test(error.message)) throw new ScanError(NETWORK_MESSAGE, 'network');
    throw new ScanError(GENERIC_MESSAGE, 'server');
  }
  return path;
}

/** Remove a photo that won't be logged (retake, failed scan). Best effort. */
export async function deleteMealPhoto(path: string): Promise<void> {
  try {
    await requireSupabase().storage.from(PHOTO_BUCKET).remove([path]);
  } catch {
    // Not worth bothering the user about.
  }
}

function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** Ask the "analyze-meal" Edge Function to analyse an uploaded photo, and clean the result. */
export async function analyzeMealPhoto(photoPath: string): Promise<MealAnalysis> {
  const { data, error } = await requireSupabase().functions.invoke('analyze-meal', {
    body: { photoPath, timeZone: deviceTimeZone() },
  });

  if (error) {
    const response = (error as { context?: unknown }).context;
    if (response instanceof Response) {
      let message: string | undefined;
      try {
        const body = (await response.json()) as { message?: unknown };
        if (typeof body.message === 'string') message = body.message;
      } catch {
        // no JSON body
      }
      if (response.status === 429) {
        throw new ScanError(message ?? "You've used today's free scans. They reset at midnight.", 'limit');
      }
      if (response.status === 401) throw new ScanError('Please log in again to scan meals.', 'auth');
      throw new ScanError(message ?? GENERIC_MESSAGE, 'server');
    }
    if (/fetch|network/i.test(error.message)) throw new ScanError(NETWORK_MESSAGE, 'network');
    throw new ScanError(GENERIC_MESSAGE, 'server');
  }
  return parseMealAnalysis(data);
}
