import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { useSyncExternalStore } from 'react';

/** Chat sounds and vibration, with the person's on/off choice remembered on the phone. */
export type Feedback = { sounds: boolean; vibration: boolean };

const KEY = '@chat_feedback';
let current: Feedback = { sounds: true, vibration: true };
const listeners = new Set<() => void>();

void AsyncStorage.getItem(KEY)
  .then((saved) => {
    if (!saved) return;
    current = { ...current, ...(JSON.parse(saved) as Partial<Feedback>) };
    listeners.forEach((listener) => listener());
  })
  .catch(() => {});

export function setFeedback(change: Partial<Feedback>) {
  current = { ...current, ...change };
  listeners.forEach((listener) => listener());
  void AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => {});
}

export function useFeedback() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current
  );
}

export const feedbackSettings = () => current;

// Older builds may lack the audio part; stay silent there instead of crashing.
const Audio = requireOptionalNativeModule('ExpoAudio')
  ? (require('expo-audio') as typeof import('expo-audio'))
  : null;

const FILES = {
  sent: require('../../assets/sounds/sent.wav'),
  received: require('../../assets/sounds/received.wav'),
  typing: require('../../assets/sounds/typing.wav'),
};
const players = new Map<keyof typeof FILES, import('expo-audio').AudioPlayer>();

export function playSound(name: keyof typeof FILES) {
  if (!Audio || !current.sounds) return;
  try {
    if (players.size === 0) {
      // Never stop the person's music for a tiny blip.
      void Audio.setAudioModeAsync({ interruptionMode: 'mixWithOthers', playsInSilentMode: false }).catch(() => {});
    }
    let player = players.get(name);
    if (!player) {
      player = Audio.createAudioPlayer(FILES[name]);
      players.set(name, player);
    }
    void player.seekTo(0);
    player.play();
  } catch (error) {
    console.warn('Could not play sound:', error);
  }
}
