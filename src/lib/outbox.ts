import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { readCache, writeCache } from './cache';
import type { Message } from './messaging';
import { supabase } from './supabase';

/** Messages written on this phone that the server has not accepted yet. */
export type Outgoing = Message & { pending: 'waiting' | 'failed'; problem?: string };

const RETRY_MS = 5_000;
const TIMEOUT_MS = 15_000;

let owner: string | null = null;
let queue: Outgoing[] = [];
let flushing = false;
const listeners = new Set<() => void>();
const sentListeners = new Set<(message: Message) => void>();

function update(next: Outgoing[]) {
  queue = next;
  if (owner) writeCache(`outbox:${owner}`, queue);
  listeners.forEach((listener) => listener());
}

// The id is chosen here, so a retry can never create a second copy.
const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });

/** Sends waiting messages one at a time, oldest first, so order is kept. */
async function flush() {
  if (flushing || !owner) return;
  flushing = true;
  try {
    let next = queue.find((m) => m.pending === 'waiting');
    while (next) {
      const item = next;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
      const { error } = await supabase
        .rpc('send_message_once', {
          p_id: item.id,
          p_conversation_id: item.conversation_id,
          p_body: item.body,
          p_reply_to_message_id: item.reply_to_message_id,
        })
        .abortSignal(controller.signal);
      clearTimeout(timeout);

      if (!error) {
        const { pending: _, problem: __, ...message } = item;
        sentListeners.forEach((listener) => listener(message));
        update(queue.filter((m) => m.id !== item.id));
      } else if (error.code === 'P0001' || /^(22|23|42)/.test(error.code ?? '')) {
        // The server or database refused this message (for example, blocked). Retrying will not
        // help, so mark it failed and let the messages behind it go.
        update(queue.map((m) => (m.id === item.id ? { ...m, pending: 'failed', problem: error.message } : m)));
      } else {
        break; // No connection or a passing fault: keep it and try again shortly.
      }
      next = queue.find((m) => m.pending === 'waiting');
    }
  } finally {
    flushing = false;
  }
}

export function queueMessage(
  conversationId: string,
  senderIdentityId: string,
  body: string,
  replyToId: string | null
) {
  update([
    ...queue,
    {
      id: newId(),
      conversation_id: conversationId,
      sender_identity_id: senderIdentityId,
      body,
      created_at: new Date().toISOString(),
      deleted_at: null,
      reply_to_message_id: replyToId,
      pending: 'waiting',
    },
  ]);
  void flush();
}

export function retryMessage(id: string) {
  update(queue.map((m) => (m.id === id ? { ...m, pending: 'waiting', problem: undefined } : m)));
  void flush();
}

export function discardMessage(id: string) {
  update(queue.filter((m) => m.id !== id));
}

export function onMessageSent(listener: (message: Message) => void) {
  sentListeners.add(listener);
  return () => {
    sentListeners.delete(listener);
  };
}

export function useOutbox() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => queue
  );
}

/** Mounted once while signed in: restores unsent messages and keeps trying. */
export function useOutboxSender(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    owner = userId;
    queue = [];
    void readCache<Outgoing[]>(`outbox:${userId}`).then((saved) => {
      if (owner !== userId || !saved?.length) return;
      update([...saved, ...queue]);
      void flush();
    });
    const timer = setInterval(() => void flush(), RETRY_MS);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flush();
    });
    return () => {
      clearInterval(timer);
      appState.remove();
      owner = null;
      queue = [];
    };
  }, [userId]);
}
