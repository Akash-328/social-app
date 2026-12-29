import { useRouter } from 'expo-router';
import { useState } from 'react';

import { signOutOfDevice } from '../../lib/push-notifications';
import { AppMark, Body, Screen, SpaceTag, TextButton, Title } from '../../components/basics';
import { IdentityForm } from '../../components/identity-form';
import { useIdentities } from '../../lib/identities';

export default function SetUpPersonal() {
  const router = useRouter();
  const { refresh } = useIdentities();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOutOfDevice();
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
