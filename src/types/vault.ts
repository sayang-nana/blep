export interface CampusVaultDrop {
  id: string;
  authorId?: string;
  authorHandle: string; // e.g. "@ryan", "@annelor", "@alex"
  authorName: string;
  authorAvatar: string;
  authorClass?: string;
  location?: string;
  teaserHook: string; // e.g. "Backstage rehearsal disaster uncensored"
  mediaUri: string;
  thumbnailUri?: string;
  mediaType: 'photo' | 'video';
  videoUri?: string;
  aspectRatio: '9:16' | '2:3' | '3:4' | '1:1';
  unlockPrice: number; // default 15 ✨
  unlockCount: number; // velocity / popularity
  isSparkedHoloKing?: boolean; // Slot A: #1 velocity
  isContender?: boolean; // Slot C: #2 velocity (amber ring glow)
  isFreshDrop?: boolean; // Slot B: <30m old (glowing green pill ✨ Fresh Drop)
  isUserDrop?: boolean; // User's own submission: prepended with 'Your Drop' badge
  textNote?: string; // Optional text note (for anonymous confessions)
  createdAt: number; // epoch timestamp
  expiresAt: number; // createdAt + 24 * 60 * 60 * 1000
  isUnlocked?: boolean; // whether unlocked by the user
  isFreePost?: boolean; // whether post is an open campus sneak peek (free to view)
}

export type VaultSlotType = 'holoKing' | 'contender' | 'freshDrop' | 'standard';
