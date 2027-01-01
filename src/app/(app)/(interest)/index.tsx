import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MenuButton } from '../../../components/menu';
import { useTheme } from '../../../theme';

// Sample pins; colour blocks stand in for photos.
const PINS = ['Room|Warm desk lamp|210|#d9a066', 'Room|Plant corner|150|#7fa66a', 'Food|Quick noodles|170|#d9776a',
  'Study|Tidy notes|230|#7b93c9', 'Room|Wall shelves|190|#a68b7c', 'Food|Mango lassi|220|#e8b84a', 'Study|Focus setup|140|#8d7bb5']
  .map((row) => {
    const [board, title, height, color] = row.split('|');
    return { board, title, color, height: Number(height) };
  });
const BOARDS = ['All', 'Room', 'Food', 'Study', 'Saved'];

export default function InterestHub() {
  const { colors } = useTheme();
  const [board, setBoard] = useState('All');
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState<string[]>([]);

  const pins = PINS.filter((p) => board === 'All' || (board === 'Saved' ? saved.includes(p.title) : p.board === board));
  const pin = PINS.find((p) => p.title === open);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.row}>
        <MenuButton />
        <Text style={[styles.heading, { color: colors.ink }]}>Interest</Text>
      </View>
      {pin ? (
        <View style={styles.detail}>
          <View style={[styles.image, { height: 360, backgroundColor: pin.color }]} />
          <Text style={[styles.heading, { color: colors.ink }]}>{pin.title}</Text>
          <Pressable accessibilityRole="button" style={[styles.chip, { borderColor: colors.interest }]}
            onPress={() => setSaved((s) => (s.includes(pin.title) ? s.filter((t) => t !== pin.title) : [...s, pin.title]))}>
            <Text style={{ color: colors.ink }}>{saved.includes(pin.title) ? 'Saved (tap to remove)' : 'Save'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.chip} onPress={() => setOpen(null)}>
            <Text style={{ color: colors.muted }}>Back</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.chips}>
            {BOARDS.map((b) => (
              <Pressable key={b} accessibilityRole="button" onPress={() => setBoard(b)}
                style={[styles.chip, { borderColor: b === board ? colors.interest : colors.border }]}>
                <Text style={{ color: colors.ink }}>{b}</Text>
              </Pressable>
            ))}
          </View>
          <ScrollView contentContainerStyle={styles.grid}>
            {[0, 1].map((col) => (
              <View key={col} style={styles.column}>
                {pins.filter((_, i) => i % 2 === col).map((p) => (
                  <Pressable key={p.title} accessibilityRole="button" onPress={() => setOpen(p.title)}>
                    <View style={[styles.image, { height: p.height, backgroundColor: p.color }]} />
                    <Text style={[styles.caption, { color: colors.ink }]}>{p.title}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { fontSize: 22, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 10 },
  chip: { borderWidth: 1, borderColor: 'transparent', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center' },
  grid: { flexDirection: 'row', gap: 10, paddingBottom: 24 },
  column: { flex: 1, gap: 12 },
  image: { borderRadius: 16 },
  caption: { marginTop: 5, fontSize: 13 },
  detail: { gap: 12, paddingTop: 12 },
});
