import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  createIdentity,
  isUsernameAvailable,
  normalizeUsername,
  USERNAME_PATTERN,
  type SpaceType,
} from '../lib/identities';
import { useTheme } from '../theme';
import { Button, ErrorMessage, Field, TextButton } from './basics';

type Availability = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

type Props = {
  space: SpaceType;
  submitLabel: string;
  onCreated: (identityId: string) => void;
  onSkip?: () => void;
  initialUsername?: string;
};

/** Username + optional display name, with a live "available / taken" check as you type. */
export function IdentityForm({ space, submitLabel, onCreated, onSkip, initialUsername }: Props) {
  const { colors } = useTheme();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [availability, setAvailability] = useState<Availability>('idle');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const latestRequest = useRef(0);
  const initialUsernameApplied = useRef(false);

  useEffect(() => {
    if (initialUsername && !initialUsernameApplied.current) {
      setUsername(normalizeUsername(initialUsername));
      initialUsernameApplied.current = true;
    }
  }, [initialUsername]);

  useEffect(() => {
    const clean = normalizeUsername(username);

    if (!clean) {
      setAvailability('idle');
      return;
    }
    if (!USERNAME_PATTERN.test(clean)) {
      setAvailability('invalid');
      return;
    }

    setAvailability('checking');
    const thisRequest = ++latestRequest.current;

    const timer = setTimeout(() => {
      isUsernameAvailable(space, clean)
        .then((available) => {
          if (latestRequest.current === thisRequest) {
            setAvailability(available ? 'available' : 'taken');
          }
        })
        .catch(() => {
          if (latestRequest.current === thisRequest) setAvailability('idle');
        });
    }, 450);

    return () => clearTimeout(timer);
  }, [username, space]);

  async function handleSubmit() {
    const clean = normalizeUsername(username);

    if (!USERNAME_PATTERN.test(clean)) {
      setError('Usernames are 3 to 20 characters: lowercase letters, numbers and underscore.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      // One more check right before creating, to close the gap since the last keystroke check.
      const stillAvailable = await isUsernameAvailable(space, clean);
      if (!stillAvailable) {
        setAvailability('taken');
        setError('That username was just taken. Try another.');
        return;
      }

      const { id, error: createError } = await createIdentity(
        space,
        clean,
        displayName.trim() || clean
      );

      if (createError || !id) {
        setError(createError?.message ?? 'Something went wrong. Please try again.');
        return;
      }

      onCreated(id);
    } catch {
      setError('We can’t reach the server. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const hint =
    availability === 'checking'
      ? 'Checking...'
      : availability === 'available'
        ? 'Available'
        : availability === 'taken'
          ? 'Already taken'
          : availability === 'invalid'
            ? 'Lowercase letters, numbers and underscore, 3-20 characters'
            : '3 to 20 characters: lowercase letters, numbers and underscore';

  const hintColor =
    availability === 'available'
      ? colors.personal
      : availability === 'taken' || availability === 'invalid'
        ? colors.error
        : colors.muted;

  const canSubmit = availability === 'available' && !submitting;

  return (
    <View style={styles.form}>
      <Field
        label="Username"
        value={username}
        onChangeText={setUsername}
        returnKeyType="next"
        editable={!submitting}
      />
      <Text style={[styles.hint, { color: hintColor }]}>{hint}</Text>

      <Field
        label="Display name (optional)"
        value={displayName}
        onChangeText={setDisplayName}
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
        editable={!submitting}
      />

      <ErrorMessage message={error} />

      <View style={styles.actions}>
        <Button title={submitLabel} onPress={handleSubmit} loading={submitting} disabled={!canSubmit} />
        {onSkip && <TextButton title="Skip for now" onPress={onSkip} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  hint: { fontSize: 14, marginTop: -4 },
  actions: { gap: 4, marginTop: 8 },
});
