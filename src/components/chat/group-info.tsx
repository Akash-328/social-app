import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Switch, Alert, Modal, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchFriends, type FriendEntry } from '../../lib/friends';
import { nameColor, type Member } from '../../lib/groups';
import { addGroupMember, leaveConversation } from '../../lib/messaging';
import { pickAndUploadAvatar } from '../../lib/profile';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../theme';

type Props = {
  visible: boolean;
  conversationId: string;
  title: string;
  description: string;
  photoUrl: string | null;
  members: Member[];
  myId: string | undefined;
  onClose: () => void;
  onChanged: () => void;
  onLeft: () => void;
};

function GroupSettings({ conversationId, myId, amAdmin }: { conversationId: string; myId?: string; amAdmin: boolean }) {
  const { colors } = useTheme();
  const [muted, setMuted] = useState<boolean | null>(null);
  const [adminsOnly, setAdminsOnly] = useState<boolean | null>(null);

  useEffect(() => {
    if (!myId) return;
    void supabase.from('conversation_participants').select('muted')
      .eq('conversation_id', conversationId).eq('identity_id', myId).maybeSingle()
      .then(({ data }) => data && setMuted(data.muted));
    void supabase.from('conversations').select('admins_only').eq('id', conversationId).maybeSingle()
      .then(({ data }) => data && setAdminsOnly(data.admins_only));
  }, [conversationId, myId]);

  async function change(name: string, args: object, value: boolean, set: (v: boolean) => void) {
    set(value);
    const { error } = await supabase.rpc(name, args);
    if (error) {
      set(!value);
      Alert.alert('Group', error.message);
    }
  }

  const row = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } as const;
  return (
    <View style={{ gap: 8 }}>
      <View style={row}>
        <Text style={{ color: colors.ink, fontWeight: '600' }}>Mute notifications</Text>
        <Switch value={muted ?? false} disabled={muted === null}
          onValueChange={(v) => void change('set_group_muted', { p_conversation_id: conversationId, p_muted: v }, v, setMuted)} />
      </View>
      {amAdmin ? (
        <View style={row}>
          <Text style={{ color: colors.ink, fontWeight: '600' }}>Only admins can send</Text>
          <Switch value={adminsOnly ?? false} disabled={adminsOnly === null}
            onValueChange={(v) => void change('set_group_admins_only', { p_conversation_id: conversationId, p_on: v }, v, setAdminsOnly)} />
        </View>
      ) : null}
    </View>
  );
}

export function GroupInfo(props: Props) {
  const { visible, conversationId, title, description, photoUrl, members, myId, onClose, onChanged, onLeft } = props;
  const { colors } = useTheme();
  const [name, setName] = useState(title);
  const [about, setAbout] = useState(description);
  const [friends, setFriends] = useState<FriendEntry[] | null>(null);
  const amAdmin = members.some((m) => m.id === myId && m.admin);

  useEffect(() => {
    if (!visible) return;
    setName(title);
    setAbout(description);
    setFriends(null);
    onChanged();
    // Refresh once each time the page opens.
  }, [visible]);

  async function run(job: PromiseLike<{ error: { message: string } | string | null }>) {
    const { error } = await job;
    if (error) Alert.alert('Group', typeof error === 'string' ? error : error.message);
    else onChanged();
  }

  const [uploading, setUploading] = useState(false);

  async function changePhoto() {
    if (!myId) return;
    setUploading(true);
    try {
      const { path, error } = await pickAndUploadAvatar(myId);
      if (error) return Alert.alert('Group', error);
      if (!path) return;
      const result = await supabase.rpc('set_group_photo', { p_conversation_id: conversationId, p_path: path });
      if (result.error || !result.data) {
        return Alert.alert('Group', result.error?.message ?? 'Only admins can change the photo.');
      }
      onChanged();
    } finally {
      setUploading(false);
    }
  }

  async function toggleFriends() {
    if (friends) return setFriends(null);
    try {
      setFriends(await fetchFriends());
    } catch {
      Alert.alert('Group', 'Could not load your friends.');
    }
  }

  async function shareInvite(reset: boolean) {
    const { data, error } = await supabase.rpc('get_group_invite', { p_conversation_id: conversationId, p_reset: reset });
    if (error) return Alert.alert('Group', error.message);
    await Share.share({
      message: `Join my group “${title}” on Social\nhttps://akash-328.github.io/social-app/?code=${data}`,
    });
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
  const addable = friends?.filter((f) => !members.some((m) => m.id === f.identity_id));
  const edited = name.trim() !== title || about.trim() !== description;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <Pressable onPress={onClose} hitSlop={12} style={{ padding: 16 }}>
          <Ionicons name="arrow-back" size={24} color={colors.ink} />
        </Pressable>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', gap: 6 }}>
            <Pressable onPress={() => void changePhoto()} disabled={!amAdmin || uploading} style={{ alignItems: 'center' }}>
              <View style={{ width: 88, height: 88, borderRadius: 44, overflow: 'hidden', backgroundColor: colors.personal, alignItems: 'center', justifyContent: 'center' }}>
                {uploading ? (
                  <ActivityIndicator color="#fff" />
                ) : photoUrl ? (
                  <Image source={{ uri: photoUrl }} style={{ width: 88, height: 88 }} />
                ) : (
                  <Text style={{ color: '#fff', fontSize: 36, fontWeight: '700' }}>{title.charAt(0).toUpperCase()}</Text>
                )}
              </View>
              {amAdmin ? <Text style={link}>Change photo</Text> : null}
            </Pressable>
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

          <GroupSettings conversationId={conversationId} myId={myId} amAdmin={amAdmin} />

          {amAdmin ? (
            <View>
              <Pressable onPress={() => void toggleFriends()}>
                <Text style={link}>{friends ? 'Close' : 'Add members'}</Text>
              </Pressable>
              {addable?.length === 0 ? <Text style={{ color: colors.muted }}>All your friends are already here.</Text> : null}
              {addable?.map((friend) => (
                <Pressable key={friend.identity_id} onPress={() => void run(addGroupMember(conversationId, friend.username))}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: colors.ink }}>{friend.display_name || friend.username}</Text>
                  <Text style={link}>Add</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => void shareInvite(false)}>
                <Text style={link}>Invite via link</Text>
              </Pressable>
              <Pressable onPress={() => void shareInvite(true)}>
                <Text style={link}>Reset link and share new one</Text>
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