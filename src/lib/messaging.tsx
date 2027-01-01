import { supabase } from './supabase';

export type ConversationSummary = {
  conversation_id: string;
  group_name: string | null;
  conversation_created_at: string;
  participant_count: number;
  display_title: string;
  other_avatar_url: string | null;
  last_message_body: string | null;
  last_message_at: string | null;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender_identity_id: string;
  body: string;
  created_at: string;
  deleted_at: string | null;
  reply_to_message_id: string | null;
  forwarded?: boolean;
  /** An activity line such as "Ravi joined", not something a person typed. */
  is_system?: boolean;
  /** Set only while the message is still waiting to leave this phone. */
  pending?: 'waiting' | 'failed';
};

export type PinnedMessage = {
  conversation_id: string;
  message_id: string;
  pinned_by_identity_id: string;
  pinned_at: string;
};

function friendlyError(error: { message: string } | null, fallback: string): string {
  if (!error) return fallback;
  if (error.message.includes('You can only message friends')) {
    return 'You can only message friends.';
  }
  return error.message || fallback;
}

function uniqueChannelName(base: string): string {
  return `${base}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

/** Puts each group's photo where the chat list and header look for a picture. */
export async function withGroupPhotos(list: ConversationSummary[]): Promise<ConversationSummary[]> {
  const ids = list.filter((c) => c.group_name).map((c) => c.conversation_id);
  if (ids.length === 0) return list;
  const { data } = await supabase.from('conversations').select('id, photo_path').in('id', ids);
  const photos = new Map((data ?? []).map((g) => [g.id as string, g.photo_path as string | null]));
  return list.map((c) =>
    c.group_name ? { ...c, other_avatar_url: photos.get(c.conversation_id) ?? c.other_avatar_url } : c
  );
}

export async function fetchConversations(): Promise<ConversationSummary[]> {
  const { data, error } = await supabase
    .from('my_conversations_v2')
    .select('*')
    .order('last_message_at', { ascending: false, nullsFirst: false });

  if (error) throw error;
  return withGroupPhotos((data ?? []) as ConversationSummary[]);
}

export async function startOrGetConversation(
  username: string
): Promise<{ conversationId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc('start_or_get_conversation', {
    p_friend_username: username.trim().toLowerCase(),
  });

  if (error) {
    return {
      conversationId: null,
      error: friendlyError(error, 'Could not start that conversation.'),
    };
  }

  return { conversationId: data as string, error: null };
}

export async function createGroupConversation(
  name: string,
  memberUsernames: string[]
): Promise<{ conversationId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc('create_group_conversation', {
    p_name: name.trim(),
    p_member_usernames: memberUsernames.map((u) => u.trim().toLowerCase()).filter(Boolean),
  });

  if (error) {
    return {
      conversationId: null,
      error: friendlyError(error, 'Could not create that group.'),
    };
  }

  return { conversationId: data as string, error: null };
}

export async function addGroupMember(
  conversationId: string,
  username: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('add_group_member', {
    p_conversation_id: conversationId,
    p_username: username.trim().toLowerCase(),
  });

  return {
    error: error ? friendlyError(error, 'Could not add that person.') : null,
  };
}

export async function leaveConversation(
  conversationId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('leave_conversation', {
    p_conversation_id: conversationId,
  });

  return {
    error: error ? friendlyError(error, 'Could not leave that conversation.') : null,
  };
}

export async function fetchMessages(conversationId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages_for_me')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Message[];
}

export async function hideMessageForMe(messageId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('hide_message_for_me', {
    p_message_id: messageId,
  });

  return {
    error: error ? friendlyError(error, 'Could not delete that message.') : null,
  };
}

export async function deleteMessageForEveryone(
  messageId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('delete_message_for_everyone', {
    p_message_id: messageId,
  });

  return {
    error: error
      ? friendlyError(error, 'Could not delete that message for everyone.')
      : null,
  };
}

export async function sendMessage(
  conversationId: string,
  body: string,
  replyToMessageId?: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('send_message', {
    p_conversation_id: conversationId,
    p_body: body,
    p_reply_to_message_id: replyToMessageId ?? null,
  });

  return {
    error: error ? friendlyError(error, 'Could not send that message.') : null,
  };
}

export async function fetchPinnedMessages(
  conversationId: string
): Promise<PinnedMessage[]> {
  const { data, error } = await supabase
    .from('pinned_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('pinned_at', { ascending: true });

  if (error) throw error;
  return (data ?? []) as PinnedMessage[];
}

export async function pinMessage(messageId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('pin_message', {
    p_message_id: messageId,
  });

  return {
    error: error ? friendlyError(error, 'Could not pin that message.') : null,
  };
}

export async function unpinMessage(messageId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('unpin_message', {
    p_message_id: messageId,
  });

  return {
    error: error ? friendlyError(error, 'Could not unpin that message.') : null,
  };
}

/**
 * Subscribes to new messages in one conversation in real time.
 */
export function subscribeToMessages(
  conversationId: string,
  onChange: (message: Message) => void
): () => void {
  const channel = supabase
    .channel(uniqueChannelName(`messages:${conversationId}`))
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => onChange(payload.new as Message)
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => onChange(payload.new as Message)
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Subscribes to message inserts and updates across all conversations.
 * Used to refresh the conversation list automatically.
 */
export function subscribeToConversationList(
  onChange: () => void
): () => void {
  const channel = supabase
    .channel(uniqueChannelName('conversation-list-updates'))
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
      },
      () => {
        console.log('LIST: message INSERT event received');
        onChange();
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
      },
      () => {
        console.log('LIST: message UPDATE event received');
        onChange();
      }
    )
    .subscribe((status, err) => {
      console.log('LIST: subscription status:', status, err ?? '');
    });

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Subscribes to the signed-in person being added to a brand-new conversation.
 * Needed because creating a chat doesn't insert any message, so
 * subscribeToConversationList (which only watches messages) never fires for it.
 */
export function subscribeToMyNewConversations(
  myIdentityId: string,
  onNewConversation: () => void
): () => void {
  const channel = supabase
    .channel(uniqueChannelName(`new-conversations:${myIdentityId}`))
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'conversation_participants',
        filter: `identity_id=eq.${myIdentityId}`,
      },
      () => onNewConversation()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}