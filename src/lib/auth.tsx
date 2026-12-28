import type { AuthError, Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { clearCache } from './cache';
import { sessionStore, supabase } from './supabase';

type AuthState = { session: Session | null; loading: boolean };

const AuthContext = createContext<AuthState>({ session: null, loading: true });

/** Keeps track of whether someone is signed in, for the whole app. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    let active = true;

    // Read any saved login from the phone's secure store.
    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        let session = data.session;
        // Offline with an expired login: stay signed in with the saved one.
        // It refreshes by itself once the network is back.
        if (!session && error?.name === 'AuthRetryableFetchError') {
          const key = (supabase.auth as unknown as { storageKey: string }).storageKey;
          const saved = await sessionStore.getItem(key);
          session = saved ? (JSON.parse(saved) as Session) : null;
        }
        if (active) setState({ session, loading: false });
      })
      .catch(() => {
        if (active) setState({ session: null, loading: false });
      });

    // Keep this callback simple: it only stores the new session.
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      // getSession above decides the starting state.
      if (event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT') void clearCache();
      if (active) setState({ session, loading: false });
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

/** Turns a technical sign-in error into plain words. Never says whether an email is registered. */
export function friendlyAuthError(error: AuthError, mode: 'sign-up' | 'log-in'): string {
  // The real reason goes to the terminal for debugging. People see plain words.
  console.warn('Auth error:', error.code, error.message);

  if (error.name === 'AuthRetryableFetchError') {
    return 'We can’t reach the server. Check your internet connection and try again.';
  }

  switch (error.code) {
    case 'invalid_credentials':
      return 'That email or password isn’t right.';
    case 'email_exists':
    case 'user_already_exists':
      return 'This email already has an account. Try signing in instead.';
    case 'email_not_confirmed':
      return 'Please confirm your email first. Check your inbox for our message.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many attempts for now. Please wait a while and try again.';
    case 'email_address_not_authorized':
      return 'Sign-up is limited to approved testers right now.';
    case 'email_address_invalid':
      return 'Please check that your email address is correct.';
    case 'weak_password':
      return 'Please choose a stronger password, with at least 8 characters.';
    default:
      return mode === 'sign-up'
        ? 'We couldn’t create your account. Please try again.'
        : 'We couldn’t log you in. Please try again.';
  }
}
