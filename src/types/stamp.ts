export interface StampMomentItem {
  id: string;
  mediaUri: string;
  thumbnailUri?: string;
  mediaType: 'image' | 'video';
  videoUri?: string;
  caption?: string;
  location?: string;
  createdAt?: string;
  sparksEarned?: number;
  authorName?: string;
  authorHandle?: string;
  authorAvatar?: string;
}

export interface StampDayRecord {
  dateString: string; // e.g. "2026-11-01"
  dayNumber: number;
  hasDrop: boolean;
  thumbnailUri?: string;
  mediaUri?: string;
  mediaType?: 'image' | 'video';
  videoUri?: string;
  promptTitle?: string;
  caption?: string;
  location?: string;
  sparksEarned?: number;
  tiltDeg?: number; // Pre-calculated stable tilt between -2 and 2
  authorName?: string;
  authorHandle?: string;
  authorAvatar?: string;
  // Multi-media Memory Archive support
  moments?: StampMomentItem[];
  dropCount?: number;
}

export interface MonthArchiveData {
  year: number;
  month: number; // 0-indexed (0 = Jan, 10 = Nov, etc.)
  monthName: string;
  monthNumberStr: string; // e.g. "11", "04"
  daysInMonth: number;
  firstDayOfWeek: number; // 0 = Sunday, 1 = Monday, etc.
  days: StampDayRecord[];
  stampedDays: StampDayRecord[];
  latestStamps: StampDayRecord[];
  streakCount: number;
  totalMinted: number;
}

