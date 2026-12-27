import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { nameColor, type Member } from '../../lib/groups';
import { addGroupMember, leaveConversation } from '../../lib/messaging';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../theme';

type Props = {
  visible: boolean;
  conversationId: string;
  title: string;
  description: string;
  members: Member[];
  myId: string | undefined;
  onClose: () => void;
  onChanged: () => void;
  onLeft: () => void;
};

export function GroupInfo(props: Props) {
  const { visible, conversationId, title, description, members, myId, onClose, onChanged, onLeft } = props;
  const { colors } = useTheme();
  const [name, setName] = useState(title);
  const [about, setAbout] = useState(description);
  const [username, setUsername] = useState('');
  const amAdmin = members.some((m) => m.id === myId && m.admin);

  useEffect(() => {
    if (!visible) return;
    setName(title);
    setAbout(description);
    onChanged();
    // Refresh once each time the page opens.
  }, [visible]);

  async function run(job: PromiseLike<{ error: { message: string } | string | null }>) {
    const { error } = await job;
    if (error) Alert.alert('Group', typeof error === 'string' ? error : error.message);
    else onChanged();
  }

  function options(member: Member) {
    if (!amAdmin || member.id === myId) return;
    const target = { p_conversation_id: conversationId, p_identity_id: member.id };
    Alert.alert(member.name, undefined, [
      {
        text: member.admin ? 'Dismiss as admin' : 'Make admin',
        onPress: () => void run(supabase.rpc('set_group_admin', { ...target, p_admin: !member.admin })),
      },
      {
        text: 'Remove from group',
        style: 'destructive',
        onPress: () => void run(supabase.rpc('remove_group_member', target)),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function leave() {
    Alert.alert('Leave group?', title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          const { error } = await leaveConversation(conversationId);
          if (error) Alert.alert('Group', error);
          else onLeft();
        },
      },
    ]);
  }

  const input = { color: colors.ink, borderBottomWidth: 1, borderBottomColor: colors.muted, paddingVertical: 8 };
  const link = { color: colors.personal, fontWeight: '700' as const, paddingVertical: 8 };
  const edited = name.trim() !== title || about.trim() !== description;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <Pressable onPress={onClose} hitSlop={12} style={{ padding: 16 }}>
          <Ionicons name="arrow-back" size={24} color={colors.ink} />
        </Pressable>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', gap: 6 }}>
            <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: colors.personal, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 36, fontWeight: '700' }}>{title.charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={{ color: colors.muted }}>Group · {members.length} members</Text>
          </View>

          <TextInput value={name} onChangeText={setName} editable={amAdmin} maxLength={60}
            style={[input, { fontSize: 20, fontWeight: '700' }]} />
          <TextInput value={about} onChangeText={setAbout} editable={amAdmin} multiline maxLength={500}
            placeholder={amAdmin ? 'Add group description' : 'No description'} placeholderTextColor={colors.muted} style={input} />
          {amAdmin && edited ? (
            <Pressable onPress={() => void run(supabase.rpc('update_group', { p_conversation_id: conversationId, p_name: name, p_description: about }))}>
              <Text style={link}>Save changes</Text>
            </Pressable>
          ) : null}

          {amAdmin ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <TextInput value={username} onChangeText={setUsername} autoCapitalize="none"
                placeholder="Friend’s username" placeholderTextColor={colors.muted} style={[input, { flex: 1 }]} />
              <Pressable onPress={() => { if (username.trim()) void run(addGroupMember(conversationId, username)); setUsername(''); }}>
                <Text style={link}>Add</Text>
              </Pressable>
            </View>
          ) : null}

          {members.map((member) => (
            <Pressable key={member.id} onPress={() => options(member)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: nameColor(member.id), alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>{member.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.ink, fontWeight: '600' }}>{member.id === myId ? 'You' : member.name}</Text>
                <Text style={{ color: colors.muted }}>@{member.username}</Text>
              </View>
              {member.admin ? <Text style={{ color: colors.personal, fontSize: 12 }}>Admin</Text> : null}
            </Pressable>
          ))}

          <Pressable onPress={leave}>
            <Text style={[link, { color: colors.error }]}>Leave group</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}