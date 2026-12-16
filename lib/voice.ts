/**
 * Voice for the coach: speech-to-text for the mic button (expo-speech-recognition, needs a
 * development or store build: in Expo Go the mic is simply hidden) and read-aloud (expo-speech).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';

type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

/** The native module, or null where it isn't built in (Expo Go, web). */
const recognition: SpeechModule | null = (() => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition') as typeof import('expo-speech-recognition');
    return mod.ExpoSpeechRecognitionModule ?? null;
  } catch {
    return null;
  }
})();

export const voiceInputSupported = recognition !== null;

const LOCALES = { en: 'en-US', bn: 'bn-BD' } as const;

/**
 * Mic input: start() asks for permission (first time), then fills `transcript` live.
 * `onFinal` gets the final text when the user stops talking.
 */
export function useVoiceInput(lang: 'en' | 'bn', onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<'permission' | 'unavailable' | null>(null);
  const finalRef = useRef(onFinal);
  useEffect(() => {
    finalRef.current = onFinal;
  });

  useEffect(() => {
    if (!recognition) return;
    const subs = [
      recognition.addListener('result', (e) => {
        const text = e.results[0]?.transcript ?? '';
        setTranscript(text);
        if (e.isFinal && text.trim()) finalRef.current(text.trim());
      }),
      recognition.addListener('end', () => setListening(false)),
      recognition.addListener('error', (e) => {
        setListening(false);
        if (e.error === 'not-allowed') setError('permission');
        else if (e.error !== 'no-speech' && e.error !== 'aborted') setError('unavailable');
      }),
    ];
    return () => {
      subs.forEach((s) => s.remove());
      recognition.abort();
    };
  }, []);

  const start = useCallback(async () => {
    if (!recognition) return;
    setError(null);
    setTranscript('');
    const perm = await recognition.requestPermissionsAsync();
    if (!perm.granted) {
      setError('permission');
      return;
    }
    if (!recognition.isRecognitionAvailable()) {
      setError('unavailable');
      return;
    }
    Speech.stop();
    recognition.start({ lang: LOCALES[lang], interimResults: true, continuous: false, addsPunctuation: true });
    setListening(true);
  }, [lang]);

  const stop = useCallback(() => {
    recognition?.stop();
  }, []);

  return { supported: voiceInputSupported, listening, transcript, error, start, stop };
}

// ---------------------------------------------------------------------------
// Read aloud
// ---------------------------------------------------------------------------

const SPEAK_KEY = 'nutrisnap.coach.readAloud.v1';
let speakOn = false;
const listeners = new Set<(v: boolean) => void>();
AsyncStorage.getItem(SPEAK_KEY)
  .then((v) => {
    speakOn = v === '1';
    listeners.forEach((l) => l(speakOn));
  })
  .catch(() => undefined);

/** The "Read replies aloud" setting (off by default). */
export function useReadAloud() {
  const [on, setOn] = useState(speakOn);
  useEffect(() => {
    listeners.add(setOn);
    return () => {
      listeners.delete(setOn);
    };
  }, []);
  const set = useCallback((v: boolean) => {
    speakOn = v;
    listeners.forEach((l) => l(v));
    AsyncStorage.setItem(SPEAK_KEY, v ? '1' : '0').catch(() => undefined);
    if (!v) Speech.stop();
  }, []);
  return [on, set] as const;
}

export function speak(text: string, lang: 'en' | 'bn') {
  Speech.stop();
  if (text.trim()) Speech.speak(text, { language: LOCALES[lang], rate: 1 });
}

export const stopSpeaking = () => Speech.stop();
