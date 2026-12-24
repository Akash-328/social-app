import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { identityFor, useIdentities } from '../../../lib/identities';


import {
  Body,
  Button,
  ErrorMessage,
  Field,
  Screen,
  TextButton,
  Title,
} from '../../../components/basics';
import {
  createGroupConversation,
  fetchConversations,
  startOrGetConversation,
  subscribeToConversationList,
  subscribeToMyNewConversations,
  type ConversationSummary,
} from '../../../lib/messaging';
import { colors } from '../../../theme';

function ConversationRow({
  conversation,
  onPress,
}: {
  conversation: ConversationSummary;
  onPress: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowInfo}>
        <Text style={styles.rowName}>
          {conversation.display_title}
          {conversation.participant_count > 2
            ? ` (${conversation.participant_count})`
            : ''}
        </Text>
        <Text style={styles.rowPreview} numberOfLines={1}>
          {conversation.last_message_body ?? 'Say hello'}
        </Text>
      </View>
      <TextButton title="Open" onPress={onPress} />
    </View>
  );
}

export default function Messages() {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [username, setUsername] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const [showGroupForm, setShowGroupForm] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupUsernames, setGroupUsernames] = useState('');
  const [groupError, setGroupError] = useState<string | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const { identities } = useIdentities();
  const myIdentity = identityFor(identities, 'personal');

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) {
      setLoading(true);
    }

    try {
      setConversations(await fetchConversations());
    } catch (error) {
      console.warn('Could not refresh conversations:', error);
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();

    // TEMPORARY DEBUG LINE - remove later
    console.log('MESSAGES SCREEN: effect ran, identity =', myIdentity?.id);

    const unsubscribeMessages = subscribeToConversationList(() => {
      void load(false);
    });

    const unsubscribeNewChats = myIdentity
      ? subscribeToMyNewConversations(myIdentity.id, () => void load(false))
      : () => {};

    return () => {
      unsubscribeMessages();
      unsubscribeNewChats();
    };
  }, [load, myIdentity?.id]);

  async function handleStart() {
    setFormError(null);
    if (!username.trim()) return;

    setStarting(true);
    try {
      const { conversationId, error } = await startOrGetConversation(username);

      if (error || !conversationId) {
        setFormError(error ?? 'Something went wrong.');
        return;
      }

      setUsername('');
      router.push({ pathname: '/conversation', params: { id: conversationId } });
    } finally {
      setStarting(false);
    }
  }

  async function handleCreateGroup() {
    setGroupError(null);
    if (!groupName.trim() || !groupUsernames.trim()) return;

    setCreatingGroup(true);
    try {
      const { conversationId, error } = await createGroupConversation(
        groupName,
        groupUsernames.split(',')
      );

      if (error || !conversationId) {
        setGroupError(error ?? 'Something went wrong.');
        return;
      }

      setGroupName('');
      setGroupUsernames('');
      setShowGroupForm(false);
      router.push({ pathname: '/conversation', params: { id: conversationId } });
    } finally {
      setCreatingGroup(false);
    }
  }

  return (
    <Screen>
      <Title>Messages TEST</Title>
      <TextButton title="Refresh" onPress={() => void load()} />

      <View style={styles.form}>
        <Field
          label="Message a friend by username"
          value={username}
          onChangeText={setUsername}
          returnKeyType="done"
          onSubmitEditing={handleStart}
          editable={!starting}
        />
        <ErrorMessage message={formError} />
        <Button
          title="Start chat"
          onPress={handleStart}
          loading={starting}
          disabled={!username.trim()}
        />
      </View>

      <TextButton
        title={showGroupForm ? 'Cancel new group' : 'Start a group chat'}
        onPress={() => setShowGroupForm((current) => !current)}
      />

      {showGroupForm && (
        <View style={styles.form}>
          <Field
            label="Group name"
            value={groupName}
            onChangeText={setGroupName}
            editable={!creatingGroup}
          />
          <Field
            label="Friends to add (usernames, comma separated)"
            value={groupUsernames}
            onChangeText={setGroupUsernames}
            editable={!creatingGroup}
          />
          <ErrorMessage message={groupError} />
          <Button
            title="Create group"
            onPress={handleCreateGroup}
            loading={creatingGroup}
            disabled={!groupName.trim() || !groupUsernames.trim()}
          />
        </View>
      )}

      {loading ? (
        <ActivityIndicator color={colors.ink} />
      ) : conversations.length === 0 ? (
        <Body muted>No conversations yet. Start one above.</Body>
      ) : (
        conversations.map((conversation) => (
          <ConversationRow
            key={conversation.conversation_id}
            conversation={conversation}
            onPress={() =>
              router.push({
                pathname: '/conversation',
                params: { id: conversation.conversation_id },
              })
            }
          />
        ))
      )}

      <TextButton title="Back to Home" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eeeeee',
  },
  rowInfo: { flex: 1, gap: 2, paddingRight: 8 },
  rowName: { fontSize: 16, fontWeight: '600', color: colors.ink },
  rowPreview: { fontSize: 14, color: colors.muted },
});