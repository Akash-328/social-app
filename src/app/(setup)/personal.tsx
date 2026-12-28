import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { AppMark, Body, Screen, SpaceTag, TextButton, Title } from '../../components/basics';
import { IdentityForm } from '../../components/identity-form';
import { useIdentities } from '../../lib/identities';
import { supabase } from '../../lib/supabase';

export default function SetUpPersonal() {
  const router = useRouter();
  const { refresh } = useIdentities();
  const [signingOut, setSigningOut] = useState(false);
  const [suggestedUsername, setSuggestedUsername] = useState('');

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const saved = data.user?.user_metadata?.personal_username;
      if (typeof saved === 'string') setSuggestedUsername(saved);
    }).catch(() => {});
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await supabase.auth.signOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Screen>
      <AppMark />
      <SpaceTag space="personal" />
      <Title>Set up your Personal space</Title>
      <Body muted>
        For friends and close contacts, like WhatsApp or Telegram. Pick a username only the
        people you connect with here will see.
      </Body>
      <IdentityForm
        space="personal"
        submitLabel="Continue"
        initialUsername={suggestedUsername}
        onCreated={async () => {
          await refresh();
          router.replace('/more');
        }}
      />
      <TextButton
        title={signingOut ? 'Signing out…' : 'Not you? Sign out'}
        onPress={handleSignOut}
      />
    </Screen>
  );
}
