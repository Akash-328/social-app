import { useRouter } from 'expo-router';

import { AppMark, Body, Screen, SpaceTag, Title } from '../../components/basics';
import { IdentityForm } from '../../components/identity-form';
import { useIdentities } from '../../lib/identities';

export default function SetUpInterest() {
  const router = useRouter();
  const { refresh } = useIdentities();

  return (
    <Screen>
      <AppMark />
      <SpaceTag space="interest" />
      <Title>Set up your Interest space</Title>
      <Body muted>
        For communities, like Reddit or Discord. This identity is about what you connect with,
        not who you are.
      </Body>
      <IdentityForm
        space="interest"
        submitLabel="Create"
        onSkip={() => router.back()}
        onCreated={async () => {
          await refresh();
          router.back();
        }}
      />
    </Screen>
  );
}
