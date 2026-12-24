import { useRouter } from 'expo-router';

import { AppMark, Body, Screen, SpaceTag, Title } from '../../components/basics';
import { IdentityForm } from '../../components/identity-form';
import { useIdentities } from '../../lib/identities';

export default function SetUpPublic() {
  const router = useRouter();
  const { refresh } = useIdentities();

  return (
    <Screen>
      <AppMark />
      <SpaceTag space="public" />
      <Title>Set up your Public space</Title>
      <Body muted>
        For discovery, like Instagram. Anyone signed in can find this username and follow you.
      </Body>
      <IdentityForm
        space="public"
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
