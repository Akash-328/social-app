import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { identityFor, useIdentities, type SpaceType } from '../lib/identities';
import { createAvatarSignedUrl, pickAndUploadAvatar, updateProfile, BIO_MAX_LENGTH } from '../lib/profile';
import { useTheme } from '../theme';
import { Body, Button, ErrorMessage, Field, Screen, SpaceTag, TextButton, Title } from './basics';

export function EditProfileScreen({ space }: { space: SpaceType }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { identities, refresh } = useIdentities();
  const identity = identityFor(identities, space);

  const [displayName, setDisplayName] = useState(identity?.display_name ?? '');
  const [bio, setBio] = useState(identity?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingAvatarPath, setPendingAvatarPath] = useState<string | null>(null);

  // Show the current avatar, if one is already set.
  useState(() => {
    if (identity?.avatar_url) {
      createAvatarSignedUrl(identity.avatar_url).then(setAvatarUrl);
    }
  });

  if (!identity) {
    return (
      <Screen>
        <Title>Profile</Title>
        <Body muted>Set up this space's identity first.</Body>
        <TextButton title="Back" onPress={() => router.back()} />
      </Screen>
    );
  }

  async function handleChoosePhoto() {
    setError(null);
    setUploadingPhoto(true);
    try {
      const { path, error: uploadError } = await pickAndUploadAvatar(identity!.id);
      if (uploadError) {
        setError(uploadError);
        return;
      }
      if (path) {
        setPendingAvatarPath(path);
        const url = await createAvatarSignedUrl(path);
        setAvatarUrl(url);
      }
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      const { error: saveError } = await updateProfile(identity!.id, {
        displayName,
        bio,
        avatarPath: pendingAvatarPath ?? undefined,
      });
      if (saveError) {
        setError(saveError);
        return;
      }
      await refresh();
      router.back();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <SpaceTag space={space} />
      <Title>Edit profile</Title>

      <View style={styles.avatarRow}>
        {avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatarPlaceholder, { backgroundColor: colors[space] }]}>
            <Text style={styles.avatarPlaceholderText}>
              {(displayName || identity.username).charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
        <TextButton
          title={uploadingPhoto ? 'Uploading…' : 'Change photo'}
          onPress={handleChoosePhoto}
        />
      </View>

      <Body muted>@{identity.username}</Body>

      <View style={styles.form}>
        <Field label="Display name" value={displayName} onChangeText={setDisplayName} editable={!saving} />
        <Field label={`Bio (${bio.length}/${BIO_MAX_LENGTH})`} value={bio} onChangeText={setBio} editable={!saving} />
        <ErrorMessage message={error} />
        <Button title="Save" onPress={handleSave} loading={saving} disabled={uploadingPhoto} />
      </View>

      <TextButton title="Cancel" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatarRow: { alignItems: 'center', gap: 8 },
  avatar: { width: 96, height: 96, borderRadius: 48 },
  avatarPlaceholder: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  avatarPlaceholderText: { color: '#ffffff', fontSize: 36, fontWeight: '700' },
  form: { gap: 8 },
});
