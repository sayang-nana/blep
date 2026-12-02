export interface QuadPost {
  id: string;
  image: string;
  caption: string;
  author: string;
  avatar: string;
  batch: string;
  location?: string;
  timestamp: string;
  tapeColor: string;
  mediaType?: 'photo' | 'video';
  videoUri?: string;
  aspectRatio?: number;
  // Permanent 2D physical tabletop coordinates:
  posX: number;
  posY: number;
  rotate: string;
  scale?: number;
  zIndex: number;

  // Compatibility aliases for existing components:
  authorId?: string;
  authorHandle?: string;
  authorName?: string;
  authorDept?: string;
  authorAvatar?: string;
  imageUrl?: string;
  locationTag?: string;
  dateStamp?: string;
  reactions?: {
    fire?: number;
    zap?: number;
    coffee?: number;
    [key: string]: any;
  };
  userReactions?: {
    fire?: boolean;
    zap?: boolean;
    coffee?: boolean;
    [key: string]: any;
  };
  sparked?: boolean;
  sparkCount?: number;
  hasSparked?: boolean;
  sparksCount?: number;
}

export type SnapLocationPill = 'Canteen' | 'Library' | 'CS Lab' | 'Quad' | 'Studio B' | 'Dorm Lounge';
