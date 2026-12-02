export type PebbleMediaType = 'photo' | 'video';

export interface PebbleViewer {
  id: string;
  name: string;
  handle: string;
  avatar: string;
  reaction?: string;
  timeAgo: string;
}

export interface PebbleReactionsBreakdown {
  flame?: number;
  sparkle?: number;
  laugh?: number;
  bolt?: number;
  heart?: number;
  [key: string]: number | undefined;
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
  duration?: number; // e.g. 15 for 15s clips
  caption: string;
  location?: string;
  createdAt: number;
  timeAgo: string;
  sparksCount: number;
  viewsCount?: number;
  reactions?: PebbleReactionsBreakdown;
  viewers?: PebbleViewer[];
  hasSeen?: boolean;
  isUserPinned?: boolean;
}
