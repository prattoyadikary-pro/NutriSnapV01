import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { findCountry } from '@/constants/countries';
import { parseMealAnalysis, type MealAnalysis } from '@/lib/meals';
import type { Profile } from '@/lib/profile';
import { requireSupabase } from '@/lib/supabase';

/** Longest side sent to Gemini. Big enough to recognise food, small enough to upload fast. */
const MAX_SIDE = 1024;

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

export class ScanError extends Error {
  constructor(
    message: string,
    public kind: 'limit' | 'network' | 'server' | 'auth',
  ) {
    super(message);
  }
}

/** Send a photo to the "analyze-meal" Edge Function (which calls Gemini) and clean the result. */
export async function analyzeMealPhoto(imageBase64: string, profile: Profile | null): Promise<MealAnalysis> {
  const { data, error } = await requireSupabase().functions.invoke('analyze-meal', {
    body: {
      image: imageBase64,
      mimeType: 'image/jpeg',
      country: findCountry(profile?.countryCode)?.name,
      diet: profile?.diet,
    },
  });

  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 429) {
      throw new ScanError("We've hit today's free scanning limit. Please try again later.", 'limit');
    }
    if (status === 401) throw new ScanError('Please log in again to scan meals.', 'auth');
    if (/fetch|network/i.test(error.message)) {
      throw new ScanError("Can't reach the server. Please check your internet connection.", 'network');
    }
    throw new ScanError("Sorry, we couldn't analyse that photo. Please try again.", 'server');
  }
  return parseMealAnalysis(data);
}
