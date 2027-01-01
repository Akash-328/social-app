import { decode } from 'base64-arraybuffer';
import { Image } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MenuButton } from '../../../components/menu';
import { identityFor, useIdentities } from '../../../lib/identities';
import { publishPublicPost } from '../../../lib/public-posts';
import { supabase } from '../../../lib/supabase';
import { useTheme } from '../../../theme';

type Pin = { id: string; title: string; url: string; source: string; credit: string; term: string; board_id?: string | null };
type Board = { id: string; name: string };
type Tab = 'feed' | 'search' | 'liked' | 'boards';
const COLS = 'id,title,url,source,credit,term,board_id';

// Pins matching more of what you liked or searched come first.
function rank(pins: Pin[], words: string[]) {
  const score = (p: Pin) => words.filter((w) => `${p.title} ${p.term}`.toLowerCase().includes(w)).length;
  return [...pins].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
}
const wordsIn = (text: string) => text.toLowerCase().split(/\W+/).filter((w) => w.length > 3);

export default function InterestHub() {
  const { colors } = useTheme();
  const { identities } = useIdentities();
  const publicIdentity = identityFor(identities, 'public');
  const [postText, setPostText] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [tab, setTab] = useState<Tab>('feed');
  const [discover, setDiscover] = useState<Pin[]>([]);
  const [feed, setFeed] = useState<Pin[]>([]);
  const [results, setResults] = useState<Pin[]>([]);
  const [liked, setLiked] = useState<Pin[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [open, setOpen] = useState<Pin | null>(null);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [count, setCount] = useState(20);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const l = await supabase.from('liked_pins').select(COLS).order('created_at', { ascending: false });
    const b = await supabase.from('boards').select('id,name').order('created_at');
    const error = l.error ?? b.error;
    if (error) setMessage(error.message);
    setLiked(l.data ?? []);
    setBoards(b.data ?? []);
    return (l.data ?? []) as Pin[];
  }, []);

  useEffect(() => {
    void (async () => {
      const mine = await load();
      const { data, error } = await supabase.from('discover_pins').select('*').limit(400);
      if (error) return setMessage(error.message);
      const all: Pin[] = (data ?? []).map((d) => ({ id: d.id, title: d.caption, url: d.image_url, source: d.source_url, credit: d.credit, term: d.topic }));
      setDiscover(all);
      setFeed(rank(all, mine.flatMap((p) => wordsIn(`${p.title} ${p.term}`))));
    })();
  }, [load]);

  // Nothing reaches Public unless you press Post here.
  async function post(pin: Pin) {
    if (!publicIdentity) return setMessage('Set up your Public identity first.');
    setPosting(true);
    setMessage('Posting…');
    try {
      const file = await FileSystem.downloadAsync(pin.url, `${FileSystem.cacheDirectory}post-${pin.id}.jpg`);
      if (file.status !== 200) throw new Error();
      const small = await ImageManipulator.manipulateAsync(file.uri, [{ resize: { width: 1600 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG });
      const bytes = decode(await FileSystem.readAsStringAsync(small.uri, { encoding: FileSystem.EncodingType.Base64 }));
      const result = await publishPublicPost(publicIdentity.id, postText ?? '', {
        type: 'image', arrayBuffer: bytes, mimeType: 'image/jpeg', extension: 'jpg',
        fileSizeBytes: bytes.byteLength, width: small.width, height: small.height, durationMs: null,
      });
      if (result.error) return setMessage(result.error);
      setPostText(null);
      setMessage('Posted to Public.');
    } catch {
      setMessage('Could not post that photo.');
    } finally {
      setPosting(false);
    }
  }

  function go(next: Tab) {
    setPostText(null);
    setTab(next);
    setOpen(null);
    setCount(20);
    setSelecting(false);
    setPicked([]);
    setMessage('');
    if (next === 'feed') setFeed(rank(discover, [...searched, ...liked.flatMap((p) => wordsIn(`${p.title} ${p.term}`))]));
  }

  async function search() {
    const term = query.trim().toLowerCase();
    if (!term) return;
    go('search');
    setResults([]);
    setSearched((s) => [...s, ...wordsIn(term)].slice(-10));
    setMessage('Searching…');
    try {
      const res = await fetch(`https://api.openverse.org/v1/images/?license=cc0,pdm&page_size=20&q=${encodeURIComponent(term)}`);
      if (!res.ok) throw new Error(res.status === 429 ? 'Too many searches. Try again later.' : 'Search failed.');
      const json = await res.json();
      setResults(json.results.map((r: any) => ({ id: r.id, title: r.title ?? '', url: r.url, source: r.foreign_landing_url, credit: r.creator ?? '', term })));
      setMessage(json.results.length ? '' : 'Nothing found.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Search failed.');
    }
  }

  async function toggleLike(pin: Pin) {
    const { board_id: _, ...row } = pin;
    const { error } = liked.some((p) => p.id === pin.id)
      ? await supabase.from('liked_pins').delete().eq('id', pin.id)
      : await supabase.from('liked_pins').insert(row);
    if (error) return setMessage(error.message);
    await load();
  }

  async function createBoard() {
    if (!name.trim() || !picked.length) return setMessage('Name the board and select at least one pin.');
    const { data, error } = await supabase.from('boards').insert({ name: name.trim() }).select('id').single();
    if (error) return setMessage(error.message);
    const moved = await supabase.from('liked_pins').update({ board_id: data.id }).in('id', picked);
    if (moved.error) return setMessage(moved.error.message);
    setName('');
    await load();
    go('boards');
    setBoardId(data.id);
  }

  async function download(pin: Pin) {
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) return setMessage('Photo access was not allowed.');
      setMessage('Downloading…');
      const file = await FileSystem.downloadAsync(pin.url, `${FileSystem.cacheDirectory}pin-${pin.id}.jpg`);
      if (file.status !== 200) throw new Error();
      await MediaLibrary.saveToLibraryAsync(file.uri);
      setMessage('Saved to your gallery.');
    } catch {
      setMessage('Could not download that photo.');
    }
  }

  const shown = tab === 'feed' ? feed : tab === 'search' ? results : tab === 'liked' ? liked : liked.filter((p) => p.board_id && p.board_id === boardId);
  const chip = (label: string, onPress: () => void, active = false) => (
    <Pressable key={label} accessibilityRole="button" onPress={onPress} style={[styles.chip, { borderColor: active ? colors.interest : colors.border }]}>
      <Text style={{ color: colors.ink }}>{label}</Text>
    </Pressable>
  );
  const input = [styles.input, { color: colors.ink, borderColor: colors.border }];

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.row}>
        <MenuButton />
        <TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => void search()} returnKeyType="search"
          placeholder="Search ideas" placeholderTextColor={colors.muted} style={input} />
        {chip('Search', () => void search())}
      </View>
      <View style={styles.row}>
        {chip('For you', () => go('feed'), tab === 'feed')}
        {chip('Liked', () => go('liked'), tab === 'liked')}
        {chip('Boards', () => go('boards'), tab === 'boards')}
      </View>
      {message ? <Text style={{ color: colors.muted }}>{message}</Text> : null}
      {open ? (
        <ScrollView contentContainerStyle={styles.column}>
          <Image source={{ uri: open.url }} style={styles.full} contentFit="contain" />
          <Text style={{ color: colors.ink }}>{open.title}</Text>
          {chip(liked.some((p) => p.id === open.id) ? '♥ Liked' : '♡ Like', () => void toggleLike(open))}
          {chip('Download', () => void download(open))}
          {chip(open.credit ? `Source: ${open.credit}` : 'View source', () => void Linking.openURL(open.source))}
          {postText === null ? (
            chip('Post to Public', () => setPostText(''))
          ) : (
            <>
              <TextInput value={postText} onChangeText={setPostText} maxLength={500} placeholder="Say something (optional)"
                placeholderTextColor={colors.muted} style={[styles.input, { flex: 0, color: colors.ink, borderColor: colors.border }]} />
              {chip(posting ? 'Posting…' : 'Post now', () => { if (!posting) void post(open); }, true)}
              {chip('Cancel', () => setPostText(null))}
            </>
          )}
          {chip('Back', () => { setOpen(null); setPostText(null); setMessage(''); })}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled">
          {tab === 'liked' && liked.length > 0 && chip(selecting ? 'Cancel' : 'Select to make a board', () => { setSelecting(!selecting); setPicked([]); })}
          {selecting && (
            <View style={styles.row}>
              <TextInput value={name} onChangeText={setName} maxLength={40} placeholder="Board name" placeholderTextColor={colors.muted} style={input} />
              {chip(`Create (${picked.length})`, () => void createBoard())}
            </View>
          )}
          {tab === 'boards' && <View style={styles.wrap}>{boards.map((b) => chip(b.name, () => setBoardId(b.id), b.id === boardId))}</View>}
          {!shown.length && (tab === 'liked' || tab === 'boards') && (
            <Text style={{ color: colors.muted }}>{tab === 'liked' ? 'Like a pin and it shows up here.' : 'Make boards from your Liked pins.'}</Text>
          )}
          <View style={styles.grid}>
            {[0, 1].map((col) => (
              <View key={col} style={[styles.column, { flex: 1 }]}>
                {shown.slice(0, count).filter((_, i) => i % 2 === col).map((p) => (
                  <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.title || 'Pin'}
                    onPress={() => (selecting ? setPicked((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id])) : setOpen(p))}>
                    <Image source={{ uri: p.url }} style={[styles.thumb, picked.includes(p.id) && { borderWidth: 4, borderColor: colors.interest }]} />
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
          {shown.length > count && chip('Show more', () => setCount((c) => c + 20))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  column: { gap: 10, paddingBottom: 12 },
  grid: { flexDirection: 'row', gap: 10 },
  thumb: { width: '100%', aspectRatio: 3 / 4, borderRadius: 16 },
  full: { width: '100%', height: 400 },
});
