import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorMessage } from '../../../components/basics';
import { Avatar } from '../../../components/public/Avatar';
import { respondToRequest, searchPeople, sendFriendRequest, type SearchResult } from '../../../lib/friends';
import { startOrGetConversation } from '../../../lib/messaging';
import { createAvatarSignedUrls } from '../../../lib/profile';
import { useTheme } from '../../../theme';

const LABELS = { none: 'Add', outgoing: 'Requested', incoming: 'Accept', friends: 'Message' } as const;

export default function AddFriend() {
  const { colors } = useTheme();
  const router = useRouter();
  const [urls, setUrls] = useState(new Map<string, string>());
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const term = query.trim().replace(/^@+/, '');

  const search = useCallback(
    async (text: string) => {
      // Only the newest search may update the screen.
      const ticket = ++latest.current;
      if (text.length < 3) {
        setResults([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      try {
        const found = await searchPeople(text);
        if (ticket !== latest.current) return;
        setResults(found);
        setError(null);
        const paths = found.map((p) => p.avatar_url).filter((p): p is string => Boolean(p));
        if (paths.length > 0) {
          const signed = await createAvatarSignedUrls(paths);
          if (ticket === latest.current) setUrls(new Map(signed));
        }
      } catch {
        if (ticket === latest.current) setError('Could not search. Check your connection.');
      } finally {
        if (ticket === latest.current) setSearching(false);
      }
    },
    []
  );

  useEffect(() => {
    setResults([]);
    setError(null);
    setSearching(term.length >= 3);
    const timer = setTimeout(() => search(term), 300);
    return () => clearTimeout(timer);
  }, [term, search]);

  async function handlePress(person: SearchResult) {
    setError(null);
    setBusyId(person.identity_id);
    try {
      if (person.relation === 'friends') {
        const { conversationId, error } = await startOrGetConversation(person.username);
        if (error || !conversationId) setError(error ?? 'Could not open the chat.');
        else router.push({ pathname: '/conversation', params: { id: conversationId } });
        return;
      }
      const { error } =
        person.relation === 'incoming' && person.friendship_id
          ? await respondToRequest(person.friendship_id, true)
          : await sendFriendRequest(person.username);
      await search(term);
      if (error) setError(error);
    } finally {
      setBusyId(null);
    }
  }

  const hint =
    term.length < 3 ? 'Type at least 3 letters of a username.' : searching ? '' : 'No one found.';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.ink} />
        </Pressable>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search by username"
          placeholderTextColor={colors.muted}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { color: colors.ink, borderColor: colors.border }]}
        />
      </View>
      <View style={styles.message}>
        <ErrorMessage message={error} />
      </View>
      <FlatList
        data={results}
        keyExtractor={(p) => p.identity_id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          searching ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <Text style={[styles.hint, { color: colors.muted }]}>{error ? '' : hint}</Text>
          )
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Avatar
              label={item.display_name || item.username}
              size={48}
              color={colors.personal}
              uri={item.avatar_url ? urls.get(item.avatar_url) : undefined}
            />
            <View style={styles.info}>
              <Text numberOfLines={1} style={[styles.name, { color: colors.ink }]}>
                {item.display_name || item.username}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.muted }}>
                @{item.username}
              </Text>
            </View>
            <Pressable
              onPress={() => handlePress(item)}
              disabled={busyId !== null || item.relation === 'outgoing'}
              accessibilityRole="button"
              style={[
                styles.action,
                { borderColor: colors.ink, opacity: item.relation === 'outgoing' ? 0.5 : 1 },
              ]}>
              {busyId === item.identity_id ? (
                <ActivityIndicator color={colors.ink} />
              ) : (
                <Text style={[styles.actionText, { color: colors.ink }]}>{LABELS[item.relation]}</Text>
              )}
            </Pressable>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  input: { flex: 1, minHeight: 48, borderWidth: 1.5, borderRadius: 24, paddingHorizontal: 16, fontSize: 16 },
  message: { paddingHorizontal: 16 },
  hint: { textAlign: 'center', padding: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  info: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  action: { minWidth: 96, minHeight: 40, borderWidth: 1.5, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  actionText: { fontWeight: '600' },
});
