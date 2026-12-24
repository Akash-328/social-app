
import type { PublicPostMedia } from '../public-posts';

export type FeedTab = 'following' | 'discover' | 'popular';

export type FeedSort = 'newest' | 'discussed';

export type ReactionType = 'approve' | 'disapprove';

export type PublicAuthor = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  cultivationXp: number;
};

export type FeedMedia = PublicPostMedia & {
  signedUrl: string | null;
};

export type PublicPost = {
  id: string;
  identity_id: string;
  body: string;
  created_at: string;
  author?: PublicAuthor;
  media: FeedMedia[];
  approveCount: number;
  disapproveCount: number;
  commentsCount: number;
  myReaction: ReactionType | null;
};

export type PublicComment = {
  id: string;
  post_id: string;
  identity_id: string;
  parent_comment_id: string | null;
  body: string;
  created_at: string;
  author?: PublicAuthor;
};
