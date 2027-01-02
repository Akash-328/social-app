import { Ionicons } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import { Image } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MenuButton } from '../../../components/menu';
import { fetchMyCommunities, type MyCommunity } from '../../../lib/communities';
import { deleteCommunityPin, fetchCommunityPins, signPins, uploadCommunityPin, type CommunityPin } from '../../../lib/community-pins';
import { blockPerson, fetchBlocked, fetchFollowCounts, fetchFollowing, setFollowing, unblockPerson } from '../../../lib/interest-follows';
import { identityFor, useIdentities } from '../../../lib/identities';
import { pickAndCompressPhoto, type PreparedPhoto } from '../../../lib/photos';
import { publishPublicPost } from '../../../lib/public-posts';
import { createAvatarSignedUrls } from '../../../lib/profile';
import { supabase } from '../../../lib/supabase';
import { useTheme } from '../../../theme';

type Pin = { id: string; title: string; url: string; source: string; credit: string; term: string; board_id?: string | null; path?: string; yours?: boolean; ref?: string; own?: boolean; by?: string };
type Board = { id: string; name: string; owner_id: string; community_id: string | null };
type Tab = 'feed' | 'search' | 'liked' | 'boards';
const COLS = 'id,title,url,source,credit,term,board_id';

// Pins matching more of what you liked or searched come first.
function rank(pins: Pin[], words: string[]) {
  const score = (p: Pin) => words.filter((w) => `${p.title} ${p.term}`.toLowerCase().includes(w)).length;
  return [...pins].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
}
const wordsIn = (text: string) => text.toLowerCase().split(/\W+/).filter((w) => w.length > 3);

async function findPhotos(term: string): Promise<Pin[]> {
  const res = await fetch(`https://api.openverse.org/v1/images/?license=cc0,pdm&page_size=20&q=${encodeURIComponent(term)}`);
  if (!res.ok) throw new Error(res.status === 429 ? 'Too many searches. Try again later.' : 'Search failed.');
  const json = await res.json();
  return json.results.map((r: any) => ({ id: r.id, title: r.title ?? '', url: r.url, source: r.foreign_landing_url, credit: r.creator ?? '', term }));
}

// Recent searches are kept on this phone, separately for each account.
async function searchesFile() {
  const { data } = await supabase.auth.getSession();
  return `${FileSystem.documentDirectory}searches-${data.session?.user.id}.json`;
}

export default function InterestHub() {
  const { colors } = useTheme();
  const { identities } = useIdentities();
  const router = useRouter();
  const me = identityFor(identities, 'interest');
  const [avatar, setAvatar] = useState<string | null>(null);
  useEffect(() => {
    const path = me?.avatar_url;
    if (!path) return setAvatar(null);
    void createAvatarSignedUrls([path]).then((urls) => setAvatar(urls.get(path) ?? null));
  }, [me?.avatar_url]);
  const publicIdentity = identityFor(identities, 'public');
  const [postText, setPostText] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [userId, setUserId] = useState('');
  const [theirs, setTheirs] = useState<Pin[]>([]);
  const [groups, setGroups] = useState<MyCommunity[]>([]);
  const [mine, setMine] = useState<Pin[]>([]);
  const [adding, setAdding] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [ratios, setRatios] = useState<Record<string, number>>({});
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
  const [community, setCommunity] = useState<CommunityPin[]>([]);
  const [draft, setDraft] = useState<{ photo: PreparedPhoto; title: string; topic: string } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [person, setPerson] = useState<{ id: string; name: string } | null>(null);
  const [following, setFollowingIds] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<{ id: string; name: string }[]>([]);
  const [showBlocked, setShowBlocked] = useState(false);
  const [counts, setCounts] = useState({ followers: 0, following: 0 });
  const [slide, setSlide] = useState(0);
  const { width } = useWindowDimensions();
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const me = (await supabase.auth.getSession()).data.session?.user.id ?? '';
    setUserId(me);
    void fetchMyCommunities().then(setGroups).catch(() => {});
    const l = await supabase.from('liked_pins').select(`${COLS},owner_id`).order('created_at', { ascending: false });
    const b = await supabase.from('boards').select('id,name,owner_id,community_id').order('created_at');
    const error = l.error ?? b.error;
    if (error) setMessage(error.message);
    // Shared boards also return other members' rows, so keep yours apart.
    const all = await signPins((l.data ?? []) as (Pin & { owner_id: string })[]);
    const own_likes = all.filter((p) => p.owner_id === me).map(({ owner_id: _, ...p }) => p);
    setLiked(own_likes);
    setTheirs(all.filter((p) => p.owner_id !== me).map(({ owner_id: _, ...p }) => p));
    // Your own uploads are private, so each needs a temporary link.
    const own = await supabase.from('pins').select('id,owner_id,board_id,image_path,caption').order('created_at', { ascending: false });
    const rows = own.data ?? [];
    const signed = rows.length ? await supabase.storage.from('pins').createSignedUrls(rows.map((r) => r.image_path), 3600) : null;
    setMine(rows.map((r, i) => ({ id: r.id, board_id: r.board_id, path: r.image_path, title: r.caption, yours: r.owner_id === me,
      url: signed?.data?.[i]?.signedUrl ?? '', source: '', credit: '', term: '' })));
    setBoards(b.data ?? []);
    return own_likes as Pin[];
  }, []);

  useEffect(() => {
    void (async () => {
      const reports = await supabase.from('pin_reports').select('pin_id');
      setHidden((reports.data ?? []).map((r) => r.pin_id));
      const mine = await load();
      const { data, error } = await supabase.from('discover_pins').select('*').limit(400);
      if (error) return setMessage(error.message);
      const all: Pin[] = (data ?? []).map((d) => ({ id: d.id, title: d.caption, url: d.image_url, source: d.source_url, credit: d.credit, term: d.topic }));
      setDiscover(all);
      const likedWords = mine.flatMap((p) => wordsIn(`${p.title} ${p.term}`));
      setFeed(rank(all, likedWords));
      const terms: string[] = await FileSystem.readAsStringAsync(await searchesFile()).then(JSON.parse).catch(() => []);
      setSearched(terms);
      // New photos for your last two searches. A failure just leaves the starter feed.
      const fresh = (await Promise.all(terms.slice(-2).map((t) => findPhotos(t).catch(() => [])))).flat();
      const merged = [...new Map([...all, ...fresh].map((p) => [p.id, p])).values()];
      setDiscover(merged);
      setFeed(rank(merged, [...terms.flatMap(wordsIn), ...likedWords]));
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

  async function addPhoto() {
    if (!boardId || adding) return;
    setAdding(true);
    setMessage('');
    try {
      const photo = await pickAndCompressPhoto();
      if (!photo) return;
      if (!photo.photo) return setMessage(photo.error);
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setMessage('Please sign in again.');
      const path = `${data.user.id}/${Date.now()}.jpg`;
      const up = await supabase.storage.from('pins').upload(path, photo.photo.arrayBuffer, { contentType: 'image/jpeg' });
      if (up.error) return setMessage(up.error.message);
      const { error } = await supabase.from('pins').insert({ board_id: boardId, image_path: path });
      if (error) return setMessage(error.message);
      await load();
    } catch {
      setMessage('Could not add that photo.');
    } finally {
      setAdding(false);
    }
  }

  const loadCommunity = useCallback(async () => {
    try {
      setCommunity(await fetchCommunityPins(me?.id));
    } catch {
      setMessage('Could not load new pins.');
    }
  }, [me?.id]);
  useEffect(() => { void loadCommunity(); }, [loadCommunity]);

  // Counts are for the open person, or for you on the Saved page.
  const countsFor = person?.id ?? me?.id;
  useEffect(() => {
    setCounts({ followers: 0, following: 0 });
    if (!countsFor) return;
    let active = true;
    void fetchFollowCounts(countsFor).then((c) => { if (active) setCounts(c); });
    return () => { active = false; };
  }, [countsFor, following, tab]);
  useEffect(() => { if (me?.id) void fetchFollowing(me.id).then(setFollowingIds); }, [me?.id]);

  async function toggleFollow(id: string) {
    if (!me) return setMessage('Set up your Interest profile first.');
    const follow = !following.includes(id);
    const error = await setFollowing(me.id, id, follow);
    if (error) return setMessage(error);
    setFollowingIds((list) => (follow ? [...list, id] : list.filter((x) => x !== id)));
  }

  useEffect(() => { if (me?.id) void fetchBlocked(me.id).then(setBlocked); }, [me?.id]);
  const isBlocked = (pin: Pin) => blocked.some((b) => b.id === pin.by);

  function block(target: { id: string; name: string }) {
    if (!me) return setMessage('Set up your Interest profile first.');
    Alert.alert(`Block @${target.name}?`, 'Their pins are hidden for you and you stop following each other.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: async () => {
        const error = await blockPerson(target.name);
        if (error) return setMessage(error);
        setBlocked((list) => [...list, target]);
        setFollowingIds((list) => list.filter((id) => id !== target.id));
        setPerson(null);
      } },
    ]);
  }

  async function unblock(id: string) {
    const error = await unblockPerson(id);
    if (error) return setMessage(error);
    setBlocked((list) => list.filter((b) => b.id !== id));
  }

  async function choosePin() {
    const picked = await pickAndCompressPhoto();
    if (!picked) return;
    if (!picked.photo) return setMessage(picked.error);
    setMessage('');
    setDraft({ photo: picked.photo, title: '', topic: '' });
  }

  async function publishPin() {
    if (!me || !draft || publishing) return;
    setPublishing(true);
    try {
      const error = await uploadCommunityPin(me.id, draft.photo, draft.title, draft.topic);
      if (error) return setMessage(error);
      setDraft(null);
      await loadCommunity();
    } catch {
      setMessage('Could not publish that pin.');
    } finally {
      setPublishing(false);
    }
  }

  function removeMine(pin: Pin) {
    Alert.alert('Delete this photo?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (pin.own && pin.ref) {
          const failed = await deleteCommunityPin(pin.id, pin.ref);
          if (failed) return setMessage(failed);
          setOpen(null);
          return void loadCommunity();
        }
        const { error } = await supabase.from('pins').delete().eq('id', pin.id);
        if (error) return setMessage(error.message);
        await supabase.storage.from('pins').remove([pin.path!]);
        setOpen(null);
        await load();
      } },
    ]);
  }

  async function share(communityId: string | null) {
    const { error } = await supabase.from('boards').update({ community_id: communityId }).eq('id', boardId!);
    if (error) return setMessage(error.message);
    setMessage(communityId ? 'Shared. Members can see it and add photos.' : 'This board is private again.');
    await load();
  }

  function report(pin: Pin) {
    Alert.alert('Report this photo?', 'It will also be hidden for you.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report', style: 'destructive', onPress: async () => {
        const { error } = await supabase.from('pin_reports').insert({ pin_id: pin.id, url: pin.ref ?? pin.url });
        if (error && error.code !== '23505') return setMessage(error.message);
        setHidden((h) => [...h, pin.id]);
        setOpen(null);
      } },
    ]);
  }

  function go(next: Tab) {
    setPostText(null);
    setTab(next);
    setPerson(null);
    setOpen(null);
    setCount(20);
    setSelecting(false);
    setPicked([]);
    setMessage('');
    if (next === 'feed') setFeed(rank(discover, [...searched.flatMap(wordsIn), ...liked.flatMap((p) => wordsIn(`${p.title} ${p.term}`))]));
  }

  async function search(text = query) {
    const term = text.trim().toLowerCase();
    if (!term) return;
    setQuery(term);
    go('search');
    setResults([]);
    const terms = [...searched.filter((t) => t !== term), term].slice(-10);
    setSearched(terms);
    void searchesFile().then((file) => FileSystem.writeAsStringAsync(file, JSON.stringify(terms))).catch(() => {});
    setMessage('Searching…');
    try {
      const found = await findPhotos(term);
      setResults(found);
      setMessage(found.length ? '' : 'Nothing found.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Search failed.');
    }
  }

  async function toggleLike(pin: Pin) {
    // Send only the columns of a like. Feed photos can carry extra ones the table rejects.
    const row = { id: pin.id, title: pin.title, url: pin.ref ?? pin.url, source: pin.source, credit: pin.credit, term: pin.term };
    const was = liked.some((p) => p.id === pin.id);
    // Change the heart at once, then save. Put it back if saving fails.
    setLiked((list) => (was ? list.filter((p) => p.id !== pin.id) : [{ ...row, url: pin.url, ref: pin.ref }, ...list]));
    const { error } = was
      ? await supabase.from('liked_pins').delete().eq('id', pin.id)
      : await supabase.from('liked_pins').upsert(row, { onConflict: 'owner_id,id', ignoreDuplicates: true });
    if (error) {
      setMessage(error.message);
      await load();
    }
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

  const wanted = query.trim().toLowerCase();
  const matches = wanted ? community.filter((p) => `${p.title} ${p.term}`.toLowerCase().includes(wanted)) : [];
  const shown = tab === 'feed' ? [...community.filter((p) => following.includes(p.by)), ...community.filter((p) => !following.includes(p.by)), ...feed] : tab === 'search' ? [...matches, ...results] : tab === 'liked' ? liked : [...mine, ...liked, ...theirs].filter((p) => p.board_id && p.board_id === boardId);
  const board = boards.find((b) => b.id === boardId);
  const ownsBoard = board?.owner_id === userId;
  const canDelete = !!open?.own || (!!open?.path && (!!open.yours || ownsBoard));
  const chip = (label: string, onPress: () => void, active = false) => (
    <Pressable key={label} accessibilityRole="button" onPress={onPress} style={[styles.chip, { borderColor: active ? colors.interest : colors.border }]}>
      <Text style={{ color: colors.ink }}>{label}</Text>
    </Pressable>
  );
  const icon = (name: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.icon}>
      <Ionicons name={name} size={22} color="#FFFFFF" />
    </Pressable>
  );
  // Each photo keeps its own shape, which gives the staggered Pinterest look.
  const grid = (pins: Pin[]) => (
    <View style={styles.grid}>
      {[0, 1].map((col) => (
        <View key={col} style={[styles.column, { flex: 1 }]}>
          {pins.filter((_, i) => i % 2 === col).map((p) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.title || 'Pin'}
              onPress={() => {
                if (selecting) return setPicked((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]));
                setOpen(p); setPostText(null); setMessage('');
              }}>
              <Image source={{ uri: p.url }} cachePolicy="memory-disk"
                onLoad={(e) => {
                  const ratio = Math.max(0.6, Math.min(1.5, e.source.width / e.source.height));
                  // Unchanged value: return the same object so nothing re-renders.
                  setRatios((r) => (r[p.id] === ratio ? r : { ...r, [p.id]: ratio }));
                }}
                style={[styles.thumb, { aspectRatio: ratios[p.id] ?? 0.75 }, picked.includes(p.id) && { borderWidth: 4, borderColor: colors.interest }]} />
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
  const visible = shown.filter((p) => !hidden.includes(p.id) && !isBlocked(p));
  const related = open ? rank([...community, ...discover].filter((p) => p.id !== open.id && !isBlocked(p) && !hidden.includes(p.id)), wordsIn(`${open.title} ${open.term}`)).slice(0, 20) : [];
  // Search page before you search: photos grouped by topic.
  const topics = [...new Set(discover.map((p) => p.term).filter(Boolean))]
    .map((term) => ({ term, pins: discover.filter((p) => p.term === term && !hidden.includes(p.id)).slice(0, 4) }))
    .filter((t) => t.pins.length === 4)
    .slice(0, 8);
  const banners = topics.slice(0, 5);
  const showIdeas = tab === 'search' && !results.length && !matches.length && !message;
  const ideas = (
    <View style={styles.column}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={({ nativeEvent: n }) => setSlide(Math.round(n.contentOffset.x / n.layoutMeasurement.width))}>
        {banners.map((t) => (
          <Pressable key={t.term} accessibilityRole="button" accessibilityLabel={`Search ${t.term}`}
            onPress={() => void search(t.term)} style={{ width: width - 24 }}>
            <Image source={{ uri: t.pins[0].url }} style={styles.banner} contentFit="cover" cachePolicy="memory-disk" />
            <Text style={styles.bannerText}>{t.term}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.dots}>
        {banners.map((t, i) => (
          <View key={t.term} style={[styles.dot, { backgroundColor: i === slide ? colors.ink : colors.border }]} />
        ))}
      </View>
      {topics.map((t) => (
        <Pressable key={t.term} accessibilityRole="button" onPress={() => void search(t.term)} style={{ gap: 6 }}>
          <Text style={{ color: colors.muted, fontSize: 12 }}>Ideas for you</Text>
          <View style={styles.row}>
            <Text style={[styles.more, { color: colors.ink, flex: 1, textTransform: 'capitalize' }]}>{t.term}</Text>
            <Ionicons name="search" size={20} color={colors.ink} />
          </View>
          <View style={styles.strip}>
            {t.pins.map((p) => (
              <Image key={p.id} source={{ uri: p.url }} style={styles.stripImage} contentFit="cover" cachePolicy="memory-disk" />
            ))}
          </View>
        </Pressable>
      ))}
    </View>
  );
  const input = [styles.input, { color: colors.ink, borderColor: colors.border }];

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.row}>
        <MenuButton />
        {tab === 'search' ? (
          <>
            <TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => void search()} returnKeyType="search"
              placeholder="Search ideas" placeholderTextColor={colors.muted} style={input} />
            {chip('Search', () => void search())}
          </>
        ) : (
          <>
            <Text style={[styles.more, { color: colors.ink, flex: 1 }]}>{tab === 'feed' ? 'For you' : 'Saved'}</Text>
            {tab === 'feed' && me && !open ? chip('+ Pin', () => void choosePin()) : null}
          </>
        )}
      </View>
      {tab === 'feed' && draft && !open && (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.muted }}>Everyone signed in can see this pin.</Text>
          <Image source={{ uri: draft.photo.uri }} style={{ height: 160, borderRadius: 16 }} contentFit="contain" />
          {(['title', 'topic'] as const).map((key) => (
            <View key={key} style={styles.row}>
              <TextInput value={draft[key]} onChangeText={(text) => setDraft({ ...draft, [key]: text })}
                maxLength={key === 'title' ? 100 : 40} placeholder={key === 'title' ? 'Title' : 'Topic, for example food'}
                placeholderTextColor={colors.muted} style={input} />
            </View>
          ))}
          <View style={styles.row}>
            {chip(publishing ? 'Publishing…' : 'Publish', () => void publishPin(), true)}
            {chip('Cancel', () => setDraft(null))}
          </View>
        </View>
      )}
      {(tab === 'liked' || tab === 'boards') && (
        <View style={styles.row}>
          {chip('Liked', () => go('liked'), tab === 'liked')}
          {chip('Boards', () => { setBoardId(null); go('boards'); }, tab === 'boards')}
        </View>
      )}
      {message ? <Text style={{ color: colors.muted }}>{message}</Text> : null}
      {open ? (
        <ScrollView key={open.id} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View>
            <Image source={{ uri: open.url }} style={[styles.full, { aspectRatio: ratios[open.id] ?? 0.75 }]} contentFit="cover" cachePolicy="memory-disk" />
            <View style={styles.top}>{icon('arrow-back', 'Back', () => { setOpen(null); setPostText(null); setMessage(''); })}
              {canDelete ? icon('trash-outline', 'Delete photo', () => removeMine(open)) : icon('flag-outline', 'Report and hide', () => report(open))}</View>
          </View>
          <View style={styles.actions}>
            {!open.path && icon(liked.some((p) => p.id === open.id) ? 'heart' : 'heart-outline', 'Like', () => void toggleLike(open))}
            {icon('paper-plane-outline', 'Post to Public', () => setPostText((t) => (t === null ? '' : null)))}
            {!open.path && !!open.source && icon('link-outline', 'View source', () => void Linking.openURL(open.source))}
            <View style={{ flex: 1 }} />
            <Pressable accessibilityRole="button" onPress={() => void download(open)} style={[styles.save, { backgroundColor: colors.interest }]}>
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Download</Text>
            </Pressable>
          </View>
          <Text style={{ color: colors.ink }}>{open.title}{open.credit && !open.by ? ` · ${open.credit}` : ''}</Text>
          {open.by ? (
            <Pressable accessibilityRole="button" disabled={open.own}
              onPress={() => { setPerson({ id: open.by!, name: open.credit }); setOpen(null); setPostText(null); }}>
              <Text style={{ color: colors.interest, fontWeight: '700' }}>{open.own ? 'Your pin' : `@${open.credit} ›`}</Text>
            </Pressable>
          ) : null}
          {postText !== null && (
            <View style={styles.row}>
              <TextInput value={postText} onChangeText={setPostText} maxLength={500} placeholder="Say something (optional)"
                placeholderTextColor={colors.muted} style={[styles.input, { color: colors.ink, borderColor: colors.border }]} />
              {chip(posting ? 'Posting…' : 'Post', () => { if (!posting) void post(open); }, true)}
            </View>
          )}
          <Text style={[styles.more, { color: colors.ink }]}>More like this</Text>
          {grid(related)}
        </ScrollView>
      ) : person ? (
        <ScrollView contentContainerStyle={styles.page}>
          <View style={styles.row}>
            {chip('← Back', () => setPerson(null))}
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.more, { color: colors.ink }]}>@{person.name}</Text>
              <Text style={{ color: colors.muted }}>{counts.followers} followers · {counts.following} following</Text>
            </View>
            {chip(following.includes(person.id) ? 'Following' : 'Follow', () => void toggleFollow(person.id), !following.includes(person.id))}
          </View>
          {chip('Block', () => block(person))}
          {grid(community.filter((p) => p.by === person.id && !hidden.includes(p.id)))}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" scrollEventThrottle={200}
          onScroll={({ nativeEvent: n }) => {
            if (n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 600 && count < visible.length) setCount((c) => c + 20);
          }}>
          {(tab === 'liked' || (tab === 'boards' && !board)) && (
            <View style={styles.profile}>
              <View style={[styles.avatar, { backgroundColor: colors.border }]}>
                {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} /> : <Ionicons name="person" size={32} color={colors.muted} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.more, { color: colors.ink }]}>{me?.display_name || me?.username || 'You'}</Text>
                {me?.username ? <Text style={{ color: colors.muted }}>@{me.username}</Text> : null}
                <Text style={{ color: colors.muted }}>{counts.followers} followers · {counts.following} following</Text>
              </View>
              {me ? chip('Edit profile', () => router.push('/(app)/(interest)/edit-profile-interest')) : null}
            </View>
          )}
          {tab === 'liked' && blocked.length > 0 && chip(`Blocked (${blocked.length})`, () => setShowBlocked(!showBlocked))}
          {tab === 'liked' && showBlocked && blocked.map((b) => (
            <View key={b.id} style={styles.row}>
              <Text style={{ color: colors.ink, flex: 1 }}>@{b.name}</Text>
              {chip('Unblock', () => void unblock(b.id))}
            </View>
          ))}
          {tab === 'liked' && liked.length > 0 && chip(selecting ? 'Cancel' : 'Select to make a board', () => { setSelecting(!selecting); setPicked([]); })}
          {selecting && (
            <View style={styles.row}>
              <TextInput value={name} onChangeText={setName} maxLength={40} placeholder="Board name" placeholderTextColor={colors.muted} style={input} />
              {chip(`Create (${picked.length})`, () => void createBoard())}
            </View>
          )}
          {tab === 'boards' && board && chip(`← ${board.name}`, () => setBoardId(null))}
          {tab === 'boards' && !board && (
            <View style={styles.covers}>
              {boards.map((b) => {
                const pins = [...mine, ...liked, ...theirs].filter((p) => p.board_id === b.id);
                return (
                  <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={`Open ${b.name}`} onPress={() => setBoardId(b.id)} style={styles.cover}>
                    <View style={[styles.collage, { backgroundColor: colors.border }]}>
                      {pins[0] ? <Image source={{ uri: pins[0].url }} style={{ flex: 2 }} contentFit="cover" cachePolicy="memory-disk" /> : <View style={{ flex: 2 }} />}
                      <View style={{ flex: 1, gap: 2 }}>
                        {[1, 2].map((i) => pins[i]
                          ? <Image key={i} source={{ uri: pins[i].url }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory-disk" />
                          : <View key={i} style={{ flex: 1 }} />)}
                      </View>
                    </View>
                    <Text numberOfLines={1} style={{ color: colors.ink, fontWeight: '700' }}>{b.name}</Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>{pins.length} {pins.length === 1 ? 'pin' : 'pins'}{b.community_id ? ' · shared' : ''}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {tab === 'boards' && board && ownsBoard && (
            <View style={styles.wrap}>
              {board.community_id
                ? chip('Make private', () => void share(null))
                : groups.map((g) => chip(`Share with ${g.name}`, () => void share(g.community_id)))}
            </View>
          )}
          {tab === 'boards' && boardId && chip(adding ? 'Adding…' : '+ Add photo', () => void addPhoto())}
          {!visible.length && (tab === 'liked' || (tab === 'boards' && (!!board || !boards.length))) && (
            <Text style={{ color: colors.muted }}>{tab === 'liked' ? 'Like a pin and it shows up here.' : 'Make a board from Liked pins, then add your own photos.'}</Text>
          )}
          {showIdeas ? ideas : grid(visible.slice(0, count))}
        </ScrollView>
      )}
      <View style={styles.nav} pointerEvents="box-none">
        {([
          ['Home', 'home', tab === 'feed', 'feed'],
          ['Search', 'search', tab === 'search', 'search'],
          ['Saved', 'person', tab === 'liked' || tab === 'boards', 'liked'],
        ] as const).map(([label, glyph, active, next]) => (
          <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { if (next === 'search') { setQuery(''); setResults([]); setSlide(0); } go(next); }}
            style={[styles.navItem, { backgroundColor: colors.background, borderColor: active ? colors.interest : colors.border }]}>
            <Ionicons name={active ? glyph : `${glyph}-outline`} size={22} color={active ? colors.interest : colors.ink} />
            <Text style={{ color: active ? colors.interest : colors.ink, fontSize: 11 }}>{label}</Text>
          </Pressable>
        ))}
      </View>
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
  page: { gap: 10, paddingBottom: 90 },
  nav: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 10 },
  navItem: { width: 76, paddingVertical: 8, borderRadius: 18, borderWidth: 1, alignItems: 'center', gap: 2 },
  grid: { flexDirection: 'row', gap: 10 },
  thumb: { width: '100%', borderRadius: 16 },
  full: { width: '100%', borderRadius: 24 },
  top: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between' },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  more: { fontSize: 17, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  save: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 22 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  covers: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  cover: { width: '48.5%', gap: 4 },
  collage: { flexDirection: 'row', gap: 2, height: 130, borderRadius: 16, overflow: 'hidden' },
  banner: { width: '100%', height: 260, borderRadius: 20 },
  bannerText: { position: 'absolute', left: 16, right: 16, bottom: 16, color: '#FFFFFF', fontSize: 28, fontWeight: '700', textTransform: 'capitalize', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 8 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  strip: { flexDirection: 'row', gap: 2, borderRadius: 16, overflow: 'hidden' },
  stripImage: { flex: 1, height: 160 },
});
