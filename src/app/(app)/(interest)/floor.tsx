import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Screen, TextButton, Title } from '../../../components/basics';
import { useTheme } from '../../../theme';

// Preview only: fake data, nothing is saved.
const ROOMS = [
  { id: 'lounge', name: 'Lounge', about: 'Casual hangout', tint: '#f2a65a', top: 0, left: 0, people: ['A', 'R', 'M'] },
  { id: 'silent', name: 'Silent Room', about: 'Study or work together', tint: '#6c8cff', top: 150, left: 70, people: ['S', 'K'] },
];
const FOCUS_MS = 25 * 60 * 1000;

export default function FloorPreview() {
  const router = useRouter();
  const { colors } = useTheme();
  const [list, setList] = useState(false);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  // Only the end time is stored; the countdown is worked out on the phone.
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  const [pan] = useState(() =>
    PanResponder.create({
      // Small movements stay taps, so rooms remain tappable.
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 8,
      onPanResponderMove: (_, g) => setDrag({ x: g.dx, y: g.dy }),
      onPanResponderRelease: (_, g) => {
        setOffset((o) => ({ x: o.x + g.dx, y: o.y + g.dy }));
        setDrag({ x: 0, y: 0 });
      },
      onPanResponderTerminate: () => setDrag({ x: 0, y: 0 }),
    }),
  );

  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [endsAt]);

  const room = ROOMS.find((r) => r.id === roomId);
  const left = endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : FOCUS_MS / 1000;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  function startFocus() {
    const t = Date.now();
    setNow(t);
    setEndsAt(t + FOCUS_MS);
  }

  return (
    <Screen scroll={false}>
      <View style={styles.page}>
        <View style={styles.bar}>
          <TextButton title="Back" onPress={() => router.back()} />
          <TextButton title={list ? 'Floor view' : 'List view'} onPress={() => setList(!list)} />
        </View>
        <Title>Living Spaces</Title>
        <Body muted>Preview with sample people.</Body>

        {list ? (
          <View style={styles.stage}>
            {ROOMS.map((r) => (
              <Pressable key={r.id} accessibilityRole="button" style={[styles.row, { borderColor: r.tint }]} onPress={() => setRoomId(r.id)}>
                <Text style={[styles.name, { color: colors.ink }]}>{r.name}</Text>
                <Text style={{ color: colors.muted }}>{r.people.length} here</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={[styles.stage, styles.clip]} {...pan.panHandlers}>
            <View style={[styles.floor, { transform: [{ translateX: offset.x + drag.x }, { translateY: offset.y + drag.y }, { scale: zoom }] }]}>
              {ROOMS.map((r) => (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Enter ${r.name}, ${r.people.length} here`}
                  onPress={() => setRoomId(r.id)}
                  style={[styles.room, { top: r.top, left: r.left }]}>
                  {/* A square turned 45 degrees then flattened looks isometric. */}
                  <View style={[styles.tile, styles.edge, { backgroundColor: r.tint }]} />
                  <View style={[styles.tile, { backgroundColor: colors.background, borderColor: r.tint }]} />
                  <View style={[styles.tile, { backgroundColor: r.tint, opacity: roomId === r.id ? 0.45 : 0.2 }]} />
                  <View style={styles.faces}>
                    {r.people.map((p) => (
                      <View key={p} style={[styles.face, { backgroundColor: r.tint }]}>
                        <Text style={styles.initial}>{p}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={[styles.name, { color: colors.ink }]}>{r.name}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {!list && (
          <View style={styles.bar}>
            <TextButton title="Zoom out" onPress={() => setZoom((z) => Math.max(0.6, z - 0.2))} />
            <TextButton title="Recenter" onPress={() => { setZoom(1); setOffset({ x: 0, y: 0 }); }} />
            <TextButton title="Zoom in" onPress={() => setZoom((z) => Math.min(1.8, z + 0.2))} />
          </View>
        )}

        {room && (
          <View style={styles.panel}>
            <Body>You are in the {room.name}. {room.about}.</Body>
            {room.id === 'silent' && (
              <>
                <Text style={[styles.clock, { color: colors.ink }]}>{clock}</Text>
                <Button title={endsAt ? 'Stop timer' : 'Start 25 minutes'} onPress={endsAt ? () => setEndsAt(null) : startFocus} />
              </>
            )}
            <TextButton title="Leave room" onPress={() => setRoomId(null)} />
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 20, gap: 10 },
  bar: { flexDirection: 'row', justifyContent: 'space-between' },
  stage: { flex: 1, gap: 12, justifyContent: 'center' },
  clip: { overflow: 'hidden', alignItems: 'center' },
  floor: { width: 310, height: 300 },
  room: { position: 'absolute', width: 240, height: 144, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tile: { position: 'absolute', width: 170, height: 170, top: -13, borderWidth: 2, borderColor: 'transparent', borderRadius: 14, transform: [{ scaleY: 0.6 }, { rotate: '45deg' }] },
  edge: { top: -3, opacity: 0.6 },
  faces: { flexDirection: 'row', gap: 4 },
  face: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#1b1b1f', fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', justifyContent: 'space-between', borderWidth: 2, borderRadius: 12, padding: 16 },
  panel: { gap: 8 },
  clock: { fontSize: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
