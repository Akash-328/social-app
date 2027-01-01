import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MenuButton } from '../../../components/menu';
import { pickAndCompressPhoto } from '../../../lib/photos';
import { supabase } from '../../../lib/supabase';
import { useTheme } from '../../../theme';

type Board = { id: string; name: string };
type Pin = { id: string; board_id: string; image_path: string; caption: string; url?: string; credit?: string; source?: string; savedId?: string };
const TOPICS = ['Room', 'Food', 'Study', 'Outfits'];

export default function InterestHub() {
  const { colors } = useTheme();
  const [boards, setBoards] = useState<Board[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [boardId, setBoardId] = useState<string | null>(TOPICS[0]);
  const [count, setCount] = useState(20);
  const [discover, setDiscover] = useState<Pin[]>([]);
  const [open, setOpen] = useState<Pin | null>(null);
  const [name, setName] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const b = await supabase.from('boards').select('id,name').order('created_at');
    const p = await supabase.from('pins').select('id,board_id,image_path,caption').order('created_at', { ascending: false }).limit(60);
    const error = b.error ?? p.error;
    if (error) return setMessage(error.message);
    const rows: Pin[] = p.data ?? [];
    if (rows.length) {
      const signed = await supabase.storage.from('pins').createSignedUrls(rows.map((r) => r.image_path), 3600);
      rows.forEach((r, i) => { r.url = signed.data?.[i]?.signedUrl ?? undefined; });
    }
    const saved = await supabase.from('saved_pins').select('board_id, discover_pins(*)').order('created_at', { ascending: false });
    if (saved.error) return setMessage(saved.error.message);
    for (const row of saved.data as any[]) {
      const d = row.discover_pins;
      rows.unshift({ id: `s${row.board_id}${d.id}`, savedId: d.id, board_id: row.board_id, image_path: '', caption: d.caption,
        url: d.image_url, credit: d.credit, source: d.source_url });
    }
    setBoards(b.data ?? []);
    setPins(rows);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void supabase.from('discover_pins').select('*').limit(400).then(({ data, error }) => {
      if (error) return setMessage(error.message);
      setDiscover((data ?? []).map((d) => ({ id: `d${d.id}`, board_id: d.topic, image_path: '', caption: d.caption,
        url: d.image_url, credit: d.credit, source: d.source_url })));
    });
  }, []);

  async function createBoard() {
    if (!name.trim()) return;
    const { data, error } = await supabase.from('boards').insert({ name: name.trim() }).select('id').single();
    if (error) return setMessage(error.message);
    setName('');
    setMessage('');
    setBoardId(data.id);
    await load();
  }

  async function addPin() {
    if (!boardId) return;
    setBusy(true);
    setMessage('');
    try {
      const picked = await pickAndCompressPhoto();
      if (!picked) return;
      if (!picked.photo) return setMessage(picked.error);
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setMessage('Please sign in again.');
      const path = `${data.user.id}/${Date.now()}.jpg`;
      const up = await supabase.storage.from('pins').upload(path, picked.photo.arrayBuffer, { contentType: 'image/jpeg' });
      if (up.error) return setMessage(up.error.message);
      const { error } = await supabase.from('pins').insert({ board_id: boardId, image_path: path, caption: caption.trim() });
      if (error) return setMessage(error.message);
      setCaption('');
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not add that photo.');
    } finally {
      setBusy(false);
    }
  }

  async function removePin(pin: Pin) {
    const { error } = await supabase.from('pins').delete().eq('id', pin.id);
    if (error) return setMessage(error.message);
    await supabase.storage.from('pins').remove([pin.image_path]);
    setOpen(null);
    await load();
  }

  async function savePin(pin: Pin, board: Board) {
    const { error } = await supabase.from('saved_pins').insert({ board_id: board.id, discover_id: pin.id.slice(1) });
    // 23505 means it is already on that board
    if (error && error.code !== '23505') return setMessage(error.message);
    setMessage('');
    setOpen(null);
    await load();
  }

  async function unsavePin(pin: Pin) {
    const { error } = await supabase.from('saved_pins').delete().eq('board_id', pin.board_id).eq('discover_id', pin.savedId!);
    if (error) return setMessage(error.message);
    setOpen(null);
    await load();
  }

  const isTopic = TOPICS.includes(boardId ?? '');
  const shown = (isTopic ? discover : pins).filter((p) => !boardId || p.board_id === boardId);
  const button = (label: string, onPress: () => void, active = false) => (
    <Pressable key={label} accessibilityRole="button" onPress={onPress} disabled={busy}
      style={[styles.chip, { borderColor: active ? colors.interest : colors.border }]}>
      <Text style={{ color: colors.ink }}>{label}</Text>
    </Pressable>
  );
  const input = (value: string, onChange: (v: string) => void, hint: string, max: number) => (
    <TextInput value={value} onChangeText={onChange} placeholder={hint} placeholderTextColor={colors.muted} maxLength={max}
      style={[styles.input, { color: colors.ink, borderColor: colors.border }]} />
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.row}>
        <MenuButton />
        <Text style={[styles.heading, { color: colors.ink }]}>Interest</Text>
      </View>
      {message ? <Text style={{ color: colors.error }}>{message}</Text> : null}
      {open ? (
        <ScrollView contentContainerStyle={styles.column}>
          <Image source={{ uri: open.url }} style={styles.full} contentFit="contain" />
          <Text style={{ color: colors.ink }}>{open.caption}</Text>
          {open.source && button(open.credit ? `Source: ${open.credit}` : 'View source', () => void Linking.openURL(open.source!))}
          {open.savedId ? (
            button('Remove from board', () => void unsavePin(open))
          ) : !open.source ? (
            button('Delete pin', () => void removePin(open))
          ) : boards.length ? (
            boards.map((b) => (
              <View key={b.id}>{button(`Save to ${b.name}`, () => void savePin(open, b))}</View>
            ))
          ) : (
            <Text style={{ color: colors.muted }}>Create a board under My pins to save this.</Text>
          )}
          {button('Back', () => setOpen(null))}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled">
          <View style={styles.chips}>
            {TOPICS.map((t) => button(t, () => { setBoardId(t); setCount(20); }, boardId === t))}
            {button('My pins', () => setBoardId(null), !boardId)}
            {boards.map((b) => (
              <Pressable key={b.id} accessibilityRole="button" onPress={() => setBoardId(b.id)}
                style={[styles.chip, { borderColor: b.id === boardId ? colors.interest : colors.border }]}>
                <Text style={{ color: colors.ink }}>{b.name}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            {input(name, setName, 'New board name', 40)}
            {button('Create', () => void createBoard())}
          </View>
          {isTopic ? (
            <Text style={{ color: colors.muted }}>Public domain photos found through Openverse.</Text>
          ) : boardId ? (
            <View style={styles.row}>
              {input(caption, setCaption, 'Caption (optional)', 200)}
              {button(busy ? 'Adding…' : 'Add photo', () => void addPin())}
            </View>
          ) : (
            <Text style={{ color: colors.muted }}>Pick or create a board to add photos.</Text>
          )}
          <View style={styles.grid}>
            {[0, 1].map((col) => (
              <View key={col} style={[styles.column, { flex: 1 }]}>
                {shown.slice(0, count).filter((_, i) => i % 2 === col).map((p) => (
                  <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.caption || 'Pin'} onPress={() => setOpen(p)}>
                    <Image source={{ uri: p.url }} style={styles.thumb} />
                    <Text style={{ color: colors.ink }}>{p.caption}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
          {shown.length > count && button('Show more', () => setCount((c) => c + 20))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heading: { fontSize: 22, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  column: { gap: 12, paddingVertical: 8 },
  grid: { flexDirection: 'row', gap: 10 },
  thumb: { width: '100%', aspectRatio: 3 / 4, borderRadius: 16 },
  full: { width: '100%', height: 420 },
});
