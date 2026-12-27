import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorMessage, Field, Screen, TextButton, Title } from '../../../components/basics';
import { supabase } from '../../../lib/supabase';

export default function JoinGroup() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(params.code ?? '');
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  async function join() {
    setJoining(true);
    setError(null);
    const { data, error: joinError } = await supabase.rpc('join_group', { p_code: code.trim() });
    setJoining(false);
    if (joinError) return setError(joinError.message);
    router.replace({ pathname: '/conversation', params: { id: data as string } });
  }

  return (
    <Screen>
      <Title>Join a group</Title>
      <Field label="Invite code" value={code} onChangeText={setCode} />
      <ErrorMessage message={error} />
      <Button title="Join group" onPress={join} loading={joining} disabled={!code.trim()} />
      <TextButton title="Cancel" onPress={() => router.back()} />
    </Screen>
  );
}