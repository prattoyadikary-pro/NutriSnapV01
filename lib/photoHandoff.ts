/**
 * Hands a photo taken on the camera screen back to the Scan tab
 * (Expo Router params are strings only, so the photo travels here).
 */
export type TakenPhoto = { uri: string; width: number; height: number };

type Listener = (photo: TakenPhoto) => void;
let listener: Listener | null = null;

/** Listen for a photo from the camera screen. Returns a function that stops listening. */
export function onPhotoTaken(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function deliverPhoto(photo: TakenPhoto): void {
  listener?.(photo);
}
