import {
  createPublicPostMediaUrls,
  fetchPublicPostMedia,
} from './public-posts';
import type {
  PublicAuthor,
  PublicPost,
  ReactionType,
} from './public/types';
import { createAvatarSignedUrls } from './profile';
import { supabase } from './supabase';
import { fetchSavedPublicPosts } from './saved-posts';

const PROFILE_ITEM_LIMIT = 100;

type RawPostRow = {
  id: string;
  identity_id: string;
  body: string;
  created_at: string;
};

export type ProfileReplyItem = {
  id: string;
  post_id: string;
  parent_comment_id: string | null;
  body: string;
  created_at: string;
  postBody: string | null;
};

/** Count of published posts for a Public profile (drafts excluded). */
export async function fetchProfilePostCount(
  identityId: string
): Promise<number> {
  const { count, error } = await supabase
    .from('public_posts')
    .select('*', { count: 'exact', head: true })
    .eq('identity_id', identityId)
    .eq('is_published', true);

  if (error) throw error;
  return count ?? 0;
}

/** Published Posts tab items for a specific profile. */
export async function fetchProfilePosts(
  identityId: string
): Promise<PublicPost[]> {
  const { data, error } = await supabase
    .from('public_posts')
    .select('id, identity_id, body, created_at')
    .eq('identity_id', identityId)
    .eq('is_published', true)
    .order('created_at', { ascending: false })
    .limit(PROFILE_ITEM_LIMIT);

  if (error) throw error;
  return buildPublicPosts((data ?? []) as RawPostRow[]);
}

/** Published posts that contain at least one image/video. */
export async function fetchProfileMediaPosts(
  identityId: string
): Promise<PublicPost[]> {
  const posts = await fetchProfilePosts(identityId);
  if (posts.length === 0) return [];

  // fetchProfilePosts already populated media; keep only posts with media.
  return posts.filter((post) => post.media.length > 0);
}

/** Owner-only Saved tab. RLS also restricts saved rows to their owner. */
export async function fetchSavedPostsForProfile(
  identityId: string
): Promise<PublicPost[]> {
  const savedRows = await fetchSavedPublicPosts(identityId);
  const postIds = savedRows.map((row) => row.post_id);
  if (postIds.length === 0) return [];

  const { data, error } = await supabase
    .from('public_posts')
    .select('id, identity_id, body, created_at')
    .in('id', postIds)
    .eq('is_published', true);

  if (error) throw error;

  const built = await buildPublicPosts((data ?? []) as RawPostRow[]);
  const orderMap = new Map(postIds.map((id, index) => [id, index]));

  return built.sort(
    (a, b) =>
      (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0)
  );
}

/** Replies tab: the profile owner's comments with their parent post context. */
export async function fetchProfileReplies(
  identityId: string
): Promise<ProfileReplyItem[]> {
  const { data: comments, error: commentsError } = await supabase
    .from('public_post_comments')
    .select('id, post_id, parent_comment_id, body, created_at')
    .eq('identity_id', identityId)
    .order('created_at', { ascending: false })
    .limit(PROFILE_ITEM_LIMIT);

  if (commentsError) throw commentsError;
  if (!comments || comments.length === 0) return [];

  const postIds = [...new Set(comments.map((comment) => comment.post_id))];

  const { data: posts, error: postsError } = await supabase
    .from('public_posts')
    .select('id, body')
    .in('id', postIds)
    .eq('is_published', true);

  if (postsError) throw postsError;

  const postBodyMap = new Map(
    (posts ?? []).map((post) => [post.id, post.body as string])
  );

  return comments.flatMap((comment) => {
    // RLS only returns published posts above; skip replies to unavailable posts.
    if (!postBodyMap.has(comment.post_id)) return [];

    return [
      {
        id: comment.id,
        post_id: comment.post_id,
        parent_comment_id: comment.parent_comment_id,
        body: comment.body,
        created_at: comment.created_at,
        postBody: postBodyMap.get(comment.post_id) ?? null,
      },
    ];
  });
}

/** Shapes raw post rows using the same author/media/reaction rules as the feed. */
async function buildPublicPosts(rows: RawPostRow[]): Promise<PublicPost[]> {
  if (rows.length === 0) return [];

  const postIds = rows.map((post) => post.id);
  const identityIds = [...new Set(rows.map((post) => post.identity_id))];

  const [
    authorsResult,
    cultivationResult,
    mediaMap,
    reactionsResult,
    commentsResult,
  ] = await Promise.all([
    supabase
      .from('identities')
      .select('id, username, display_name, avatar_url')
      .in('id', identityIds),
    supabase
      .from('public_cultivation')
      .select('identity_id, total_xp')
      .in('identity_id', identityIds),
    fetchPublicPostMedia(postIds),
    supabase
      .from('public_post_reactions')
      .select('post_id, identity_id, reaction_type')
      .in('post_id', postIds),
    supabase
      .from('public_post_comments')
      .select('post_id')
      .in('post_id', postIds),
  ]);

  if (authorsResult.error) throw authorsResult.error;
  if (cultivationResult.error) throw cultivationResult.error;
  if (reactionsResult.error) throw reactionsResult.error;
  if (commentsResult.error) throw commentsResult.error;

  const authors = authorsResult.data ?? [];
  const avatarUrls = await createAvatarSignedUrls(
    authors
      .map((author) => author.avatar_url)
      .filter((path): path is string => Boolean(path))
  );

  const cultivationMap = new Map(
    (cultivationResult.data ?? []).map((item) => [
      item.identity_id,
      item.total_xp,
    ])
  );

  const authorMap = new Map<string, PublicAuthor>(
    authors.map((author) => [
      author.id,
      {
        id: author.id,
        username: author.username,
        display_name: author.display_name,
        avatar_url: author.avatar_url
          ? avatarUrls.get(author.avatar_url) ?? null
          : null,
        cultivationXp: cultivationMap.get(author.id) ?? 0,
      },
    ])
  );

  const allMedia = [...mediaMap.values()].flat();
  const signedUrls = await createPublicPostMediaUrls(
    allMedia.map((item) => item.storage_path)
  );

  const approveCounts = new Map<string, number>();
  const disapproveCounts = new Map<string, number>();
  const myReactions = new Map<string, ReactionType>();
  const commentCounts = new Map<string, number>();

  // Determine viewer identity for myReaction display without failing if absent.
  const { data: ownIdentities } = await supabase
    .from('my_identities')
    .select('id')
    .eq('space', 'public');
  const viewerId = ownIdentities?.[0]?.id ?? null;

  for (const reaction of reactionsResult.data ?? []) {
    if (reaction.reaction_type === 'approve') {
      approveCounts.set(
        reaction.post_id,
        (approveCounts.get(reaction.post_id) ?? 0) + 1
      );
    } else if (reaction.reaction_type === 'disapprove') {
      disapproveCounts.set(
        reaction.post_id,
        (disapproveCounts.get(reaction.post_id) ?? 0) + 1
      );
    }

    if (viewerId && reaction.identity_id === viewerId) {
      myReactions.set(reaction.post_id, reaction.reaction_type);
    }
  }

  for (const comment of commentsResult.data ?? []) {
    commentCounts.set(
      comment.post_id,
      (commentCounts.get(comment.post_id) ?? 0) + 1
    );
  }

  return rows.map((post) => ({
    id: post.id,
    identity_id: post.identity_id,
    body: post.body,
    created_at: post.created_at,
    author: authorMap.get(post.identity_id),
    media: (mediaMap.get(post.id) ?? []).map((item) => ({
      ...item,
      signedUrl: signedUrls.get(item.storage_path) ?? null,
    })),
    approveCount: approveCounts.get(post.id) ?? 0,
    disapproveCount: disapproveCounts.get(post.id) ?? 0,
    commentsCount: commentCounts.get(post.id) ?? 0,
    myReaction: myReactions.get(post.id) ?? null,
  }));
}