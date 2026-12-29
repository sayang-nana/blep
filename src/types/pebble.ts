export type PebbleMediaType = 'photo' | 'video';

export type PebbleClipStyle = 'flower' | 'neko' | 'heart' | 'star';

export interface PebbleViewer {
  id: string;
  name: string;
  handle: string;
  avatar: string;
  reaction?: string;
  timeAgo: string;
}

export interface PebbleComment {
  id: string;
  dropId: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  body: string;
  replyToHandle?: string;
  likedBy: string[];
  createdAt: number;
}

export interface PebbleReactionsBreakdown {
  flame?: number;
  sparkle?: number;
  laugh?: number;
  bolt?: number;
  heart?: number;
  [key: string]: number | undefined;
}

export interface PebbleTaggedFriend {
  id: string;
  name: string;
  handle: string;
  avatar: string;
  department?: string;
}

export interface PebbleMoment {
  id: string;
  authorId?: string;
  authorHandle: string;
  authorName: string;
  authorAvatar: string;
  authorClass?: string;
  imageUri: string;
  thumbnailUri?: string;
  videoUri?: string;
  mediaType?: PebbleMediaType;
  audience?: 'campus' | 'friends';
  campusId?: string;
  isMirrored?: boolean;
  duration?: number; // e.g. 15 for 15s clips
  caption: string;
  location?: string;
  createdAt: number;
  timeAgo: string;
  sparksCount: number;
  viewsCount?: number;
  reactions?: PebbleReactionsBreakdown;
  viewers?: PebbleViewer[];
  taggedFriends?: PebbleTaggedFriend[];
  clipStyle?: PebbleClipStyle;
  hasSeen?: boolean;
  isUserPinned?: boolean;
}
