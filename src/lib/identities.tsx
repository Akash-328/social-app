import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useAuth } from './auth';
import { supabase } from './supabase';

export type SpaceType = 'personal' | 'public' | 'interest';

export type Identity = {
  id: string;
  space: SpaceType;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  created_at: string;
};

// Matches the database's own rule (see milestone-2-identities.sql), so the app
// can reject an obviously bad username before even asking the server.
export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/** True if nobody has this username in this space yet. */
export async function isUsernameAvailable(space: SpaceType, username: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('identities')
    .select('id')
    .eq('space', space)
    .eq('username', username)
    .maybeSingle();

  if (error) throw error;
  return data === null;
}

/** Creates an identity through the database's create_identity() function. Never inserts directly. */
export async function createIdentity(
  space: SpaceType,
  username: string,
  displayName: string
): Promise<{ id: string | null; error: { message: string } | null }> {
  const { data, error } = await supabase.rpc('create_identity', {
    p_space: space,
    p_username: normalizeUsername(username),
    p_display_name: displayName.trim(),
  });

  if (error) {
    // Supabase sends our RAISE EXCEPTION text back in error.message.
    return { id: null, error: { message: error.message } };
  }
  return { id: data as string, error: null };
}

export function identityFor(identities: Identity[], space: SpaceType): Identity | null {
  return identities.find((identity) => identity.space === space) ?? null;
}

type IdentitiesState = {
  identities: Identity[];
  loading: boolean;
  hasPersonal: boolean;
  refresh: () => Promise<void>;
};

const IdentitiesContext = createContext<IdentitiesState>({
  identities: [],
  loading: true,
  hasPersonal: false,
  refresh: async () => {},
});

/** Keeps track of every identity the signed-in account owns, across all three spaces. */
export function IdentitiesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [identities, setIdentities] = useState<Identity[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!session) {
      setIdentities([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      // Make sure the restored login is fully attached before querying. Right after
      // launch, a query can otherwise go out a moment too early and come back with
      // zero rows (not an error) because nothing is attached to it yet.
      await supabase.auth.getSession();

      let { data, error } = await supabase.from('my_identities').select('*');

      // If it still comes back with nothing, try once more after a short pause,
      // in case the first attempt was simply too early.
      if (!error && (!data || data.length === 0)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        ({ data, error } = await supabase.from('my_identities').select('*'));
      }

      if (error) {
        console.error('Failed to load identities:', error.message, error);
        return;
      }
      if (data) setIdentities(data as Identity[]);
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const hasPersonal = identities.some((identity) => identity.space === 'personal');

  return (
    <IdentitiesContext.Provider value={{ identities, loading, hasPersonal, refresh }}>
      {children}
    </IdentitiesContext.Provider>
  );
}

export function useIdentities(): IdentitiesState {
  return useContext(IdentitiesContext);
}
