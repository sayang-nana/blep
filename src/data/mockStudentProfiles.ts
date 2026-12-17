import { PebbleMoment } from '../types/pebble';

let vaultStoreInstance: any = null;
export const registerVaultStore = (store: any) => {
  vaultStoreInstance = store;
};

const getVaultState = () => {
  if (vaultStoreInstance?.getState) return vaultStoreInstance.getState();
  if (typeof globalThis !== 'undefined' && (globalThis as any).__vaultStore?.getState) {
    return (globalThis as any).__vaultStore.getState();
  }
  return null;
};

export interface StudentProfileData {
  id?: string;
  name: string;
  username: string;
  discriminator: string;
  avatarUri: string;
  department: string;
  campusId?: string;
  bioTagline: string;
  avatarTag: string;
  streakCount: number;
  stampsCount: number;
  sparksCount: number;
  snapsCount: number;
  isOwner?: boolean;
  themeId?: string;
  qrPhotoUri?: string;
  qrStyle?: 'dark' | 'light' | 'accent';
  socialLinks?: Array<{
    id: string;
    platform: 'instagram' | 'spotify' | 'discord' | 'github' | 'x' | 'soundcloud';
    value: string;
  }>;
  anthem?: {
    id: string;
    title: string;
    artist: string;
    coverColor?: string;
    iconEmoji?: string;
    previewUrl?: string;
    artworkUrl?: string;
    startOffset?: number;
    duration?: number;
  };
  placedEmojis?: Array<{
    id: string;
    emojiId: string;
    title: string;
    char: string;
    code: string;
    x: number;
    y: number;
    rotation?: number;
    size: number;
  }>;
  moments: Array<{
    id: string;
    imageUri: string;
    caption: string;
    location: string;
    dateLabel?: string;
    sparksCount: number;
  }>;
}

export const MOCK_STUDENT_PROFILES: Record<string, StudentProfileData> = {
  'niraha.in': {
    name: 'Niraha',
    username: 'niraha.in',
    discriminator: '2604',
    avatarUri: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=85',
    department: "Communication Design '26",
    bioTagline: 'Visual designer & 35mm film addict. Catching afternoon breezes by the coast.',
    avatarTag: 'taking photos',
    streakCount: 14,
    stampsCount: 28,
    sparksCount: 342,
    snapsCount: 9,
    isOwner: false,
    socialLinks: [
      { id: 'nir-1', platform: 'instagram', value: 'niraha.in' },
      { id: 'nir-2', platform: 'spotify', value: 'niraha' },
    ],
    anthem: {
      id: 'niraha-anthem',
      title: 'Pink + White',
      artist: 'Frank Ocean',
      coverColor: '#F472B6',
      iconEmoji: '🌊',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bb/45/68/bb4568f3-68cd-619d-fbcb-4e179916545d/BlondCover-Final.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/ba/11/dc/ba11dccd-16d2-9cd8-13f0-85b73acc0a09/mzaf_1304250511099243436.plus.aac.p.m4a',
      startOffset: 0,
      duration: 30,
    },
    placedEmojis: [
      {
        id: 'nir-cam',
        emojiId: 'camera',
        title: 'Camera',
        char: '📷',
        code: '1f4f7',
        x: 28,
        y: 22,
        rotation: -6,
        size: 46,
      },
      {
        id: 'nir-wave',
        emojiId: 'wave',
        title: 'Wave',
        char: '🌊',
        code: '1f30a',
        x: 236,
        y: 26,
        rotation: 5,
        size: 44,
      },
      {
        id: 'nir-pal',
        emojiId: 'palette',
        title: 'Palette',
        char: '🎨',
        code: '1f3a8',
        x: 22,
        y: 330,
        rotation: -8,
        size: 44,
      },
      {
        id: 'nir-coffee',
        emojiId: 'coffee',
        title: 'Coffee',
        char: '☕',
        code: '2615',
        x: 242,
        y: 332,
        rotation: 4,
        size: 42,
      },
    ],
    moments: [
      {
        id: 'nir-m1',
        imageUri: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?w=1080&auto=format&fit=crop&q=85',
        caption: 'coastal breeze after the afternoon seminar ended 🌊✨',
        location: 'West Shore Beach',
        dateLabel: '2h ago',
        sparksCount: 142,
      },
      {
        id: 'nir-m2',
        imageUri: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=1080&auto=format&fit=crop&q=85',
        caption: 'studio lighting study on brutalist angles',
        location: 'Design Pavilion',
        dateLabel: 'Yesterday',
        sparksCount: 96,
      },
      {
        id: 'nir-m3',
        imageUri: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=1080&auto=format&fit=crop&q=85',
        caption: 'typography archive run before finals week',
        location: 'Main Stacks',
        dateLabel: '3d ago',
        sparksCount: 104,
      },
    ],
  },
  'sora_t': {
    name: 'Sora Takahashi',
    username: 'sora_t',
    discriminator: '9182',
    avatarUri: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    department: "Architecture & Spatial Arts '25",
    bioTagline: 'Studio all-nighters, brutalist concrete, and too many espresso shots. @rohan collab.',
    avatarTag: 'drafting models',
    streakCount: 22,
    stampsCount: 46,
    sparksCount: 512,
    snapsCount: 14,
    isOwner: false,
    socialLinks: [
      { id: 'sora-1', platform: 'instagram', value: 'sora.arch' },
      { id: 'sora-2', platform: 'discord', value: 'sora#9182' },
    ],
    anthem: {
      id: 'sora-anthem',
      title: 'Nights',
      artist: 'Frank Ocean',
      coverColor: '#6366F1',
      iconEmoji: '🌙',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bb/45/68/bb4568f3-68cd-619d-fbcb-4e179916545d/BlondCover-Final.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/f1/f4/be/f1f4bec8-3665-4440-cc0c-08626e4ba7eb/mzaf_10767063445979032310.plus.aac.p.m4a',
      startOffset: 0,
      duration: 30,
    },
    placedEmojis: [
      {
        id: 'sora-vinyl',
        emojiId: 'vinyl',
        title: 'Vinyl',
        char: '💿',
        code: '1f4bf',
        x: 235,
        y: 28,
        rotation: 0,
        size: 46,
      },
      {
        id: 'sora-moon',
        emojiId: 'moon',
        title: 'Moon',
        char: '🌙',
        code: '1f319',
        x: 26,
        y: 25,
        rotation: -10,
        size: 42,
      },
      {
        id: 'sora-coffee',
        emojiId: 'coffee',
        title: 'Coffee',
        char: '☕',
        code: '2615',
        x: 240,
        y: 330,
        rotation: 5,
        size: 42,
      },
    ],
    moments: [
      {
        id: 'sora-m1',
        imageUri: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1080&auto=format&fit=crop&q=85',
        caption: "can't believe we pulled this off at 2 AM 💀 @rohan",
        location: 'Fine Arts Rooftop',
        dateLabel: '3h ago',
        sparksCount: 198,
      },
      {
        id: 'sora-m2',
        imageUri: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1080&auto=format&fit=crop&q=85',
        caption: 'structural pavilion daylight test #final',
        location: 'Arch Courtyard',
        dateLabel: '2d ago',
        sparksCount: 165,
      },
      {
        id: 'sora-m3',
        imageUri: 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?w=1080&auto=format&fit=crop&q=85',
        caption: 'balsa wood truss structural load stress test 📐',
        location: 'Workshop B',
        dateLabel: '5d ago',
        sparksCount: 142,
      },
    ],
  },
  'maya_k': {
    name: 'Maya Kapoor',
    username: 'maya_k',
    discriminator: '5521',
    avatarUri: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    department: "Biochemistry & Pre-Med '26",
    bioTagline: 'Unanimous chemistry boycott in favor of afternoon tennis & iced matcha.',
    avatarTag: 'in the sun',
    streakCount: 9,
    stampsCount: 19,
    sparksCount: 219,
    snapsCount: 7,
    isOwner: false,
    socialLinks: [
      { id: 'maya-1', platform: 'instagram', value: 'mayakapoor' },
    ],
    anthem: {
      id: 'maya-anthem',
      title: 'Good Days',
      artist: 'SZA',
      coverColor: '#F59E0B',
      iconEmoji: '☀️',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/62/93/13/6293132e-20ff-67ab-3d1f-96bb6797a6ba/196589564955.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/9b/32/fe/9b32fec3-fbfb-db0f-3dcf-bb089d412f23/mzaf_15200324731067771849.plus.aac.p.m4a',
      startOffset: 0,
      duration: 30,
    },
    placedEmojis: [
      {
        id: 'maya-tennis',
        emojiId: 'tennis',
        title: 'Tennis',
        char: '🎾',
        code: '1f3be',
        x: 25,
        y: 28,
        rotation: 12,
        size: 44,
      },
      {
        id: 'maya-sun',
        emojiId: 'sun',
        title: 'Sun',
        char: '☀️',
        code: '2600',
        x: 238,
        y: 28,
        rotation: 0,
        size: 44,
      },
      {
        id: 'maya-plant',
        emojiId: 'plant',
        title: 'Plant',
        char: '🌿',
        code: '1f33f',
        x: 26,
        y: 332,
        rotation: -6,
        size: 42,
      },
    ],
    moments: [
      {
        id: 'maya-m1',
        imageUri: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?w=1080&auto=format&fit=crop&q=85',
        caption: 'unanimous chemistry boycott in favor of afternoon sunlight 🌿🎾',
        location: 'Quad Courts',
        dateLabel: '5h ago',
        sparksCount: 88,
      },
      {
        id: 'maya-m2',
        imageUri: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=1080&auto=format&fit=crop&q=85',
        caption: 'matcha latte marathon at the courtyard cafe 🍵✨',
        location: 'Courtyard Cafe',
        dateLabel: '1d ago',
        sparksCount: 142,
      },
      {
        id: 'maya-m3',
        imageUri: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=1080&auto=format&fit=crop&q=85',
        caption: 'biochem study group survived organic synthesis exam 🧪🎉',
        location: 'Science Library',
        dateLabel: '3d ago',
        sparksCount: 195,
      },
    ],
  },
  'ryan.s': {
    name: 'Ryan Sterling',
    username: 'ryan.s',
    discriminator: '1024',
    avatarUri: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    department: "Computer Science '27",
    bioTagline: 'Systems hacker, ferry commuter, building low-latency peer-to-peer toys.',
    avatarTag: 'on the ferry',
    streakCount: 15,
    stampsCount: 32,
    sparksCount: 410,
    snapsCount: 11,
    isOwner: false,
    socialLinks: [
      { id: 'ryan-1', platform: 'github', value: 'ryansterling' },
      { id: 'ryan-2', platform: 'x', value: 'ryans_dev' },
    ],
    anthem: {
      id: 'ryan-anthem',
      title: 'Midnight City',
      artist: 'M83',
      coverColor: '#0EA5E9',
      iconEmoji: '🚢',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/73/c6/ed/73c6edb3-924c-27f0-28f8-1470906d6780/cover.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/74/a2/d3/74a2d361-c6bb-9880-a8d1-d999833d2891/mzaf_15783493292556356203.plus.aac.p.m4a',
      startOffset: 0,
      duration: 30,
    },
    placedEmojis: [
      {
        id: 'ryan-ship',
        emojiId: 'ship',
        title: 'Ship',
        char: '🚢',
        code: '1f6a2',
        x: 236,
        y: 28,
        rotation: 4,
        size: 44,
      },
      {
        id: 'ryan-laptop',
        emojiId: 'laptop',
        title: 'Laptop',
        char: '💻',
        code: '1f4bb',
        x: 26,
        y: 26,
        rotation: -6,
        size: 44,
      },
      {
        id: 'ryan-spark',
        emojiId: 'lightning',
        title: 'Lightning',
        char: '⚡',
        code: '26a1',
        x: 238,
        y: 330,
        rotation: -4,
        size: 42,
      },
    ],
    moments: [
      {
        id: 'ryan-m1',
        imageUri: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1080&auto=format&fit=crop&q=85',
        caption: 'sunset ferry crossing back from the weekend research trip 🚢🌅',
        location: 'Harbor Ferry',
        dateLabel: '7h ago',
        sparksCount: 167,
      },
      {
        id: 'ryan-m2',
        imageUri: 'https://images.unsplash.com/photo-1517486808906-6ca8b3f04846?w=1080&auto=format&fit=crop&q=85',
        caption: 'midnight terminal hacking in CS lab 304 💻⚡',
        location: 'CS Lab 304',
        dateLabel: '2d ago',
        sparksCount: 215,
      },
      {
        id: 'ryan-m3',
        imageUri: 'https://images.unsplash.com/photo-1498243691581-b145c3f54a5a?w=1080&auto=format&fit=crop&q=85',
        caption: 'ferry deck cold morning air clearing the mind 🌊',
        location: 'Harbor Terminal',
        dateLabel: '4d ago',
        sparksCount: 178,
      },
    ],
  },
  'annelor': {
    name: 'Anne Lor',
    username: 'annelor',
    discriminator: '3419',
    avatarUri: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=150&auto=format&fit=crop&q=80',
    department: "Comparative Literature '26",
    bioTagline: 'Silkscreen studio covered in orange ink, poetry chapbooks, and espresso cups.',
    avatarTag: 'ink on hands',
    streakCount: 21,
    stampsCount: 38,
    sparksCount: 289,
    snapsCount: 10,
    isOwner: false,
    socialLinks: [
      { id: 'anne-1', platform: 'instagram', value: 'anne_lor' },
    ],
    anthem: {
      id: 'anne-anthem',
      title: 'Coffee',
      artist: 'beabadoobee',
      coverColor: '#D97706',
      iconEmoji: '☕',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/9a/9e/05/9a9e0570-bee1-20b5-e512-38b5e1168a76/192641174858_Cover.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/ad/a8/35/ada83596-5e76-e480-def6-b882ca10bfcb/mzaf_9038352204269951733.plus.aac.p.m4a',
      startOffset: 0,
      duration: 30,
    },
    placedEmojis: [
      {
        id: 'anne-palette',
        emojiId: 'palette',
        title: 'Palette',
        char: '🎨',
        code: '1f3a8',
        x: 236,
        y: 26,
        rotation: 6,
        size: 44,
      },
      {
        id: 'anne-coffee',
        emojiId: 'coffee',
        title: 'Coffee',
        char: '☕',
        code: '2615',
        x: 26,
        y: 28,
        rotation: -8,
        size: 44,
      },
      {
        id: 'anne-book',
        emojiId: 'sparkles',
        title: 'Sparkles',
        char: '✨',
        code: '2728',
        x: 238,
        y: 330,
        rotation: 0,
        size: 42,
      },
    ],
    moments: [
      {
        id: 'anne-m1',
        imageUri: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=1080&auto=format&fit=crop&q=85',
        caption: 'silkscreen studio covered in orange ink and coffee cups ☕🎨',
        location: 'Studio 4B',
        dateLabel: '9h ago',
        sparksCount: 114,
      },
      {
        id: 'anne-m2',
        imageUri: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=1080&auto=format&fit=crop&q=85',
        caption: 'poetry chapbook letterpress binding night 📖✨',
        location: 'Print Shop',
        dateLabel: '2d ago',
        sparksCount: 160,
      },
      {
        id: 'anne-m3',
        imageUri: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=1080&auto=format&fit=crop&q=85',
        caption: 'cinnamon tea & rain outside the library window ☕🌧️',
        location: 'Library Nook',
        dateLabel: '4d ago',
        sparksCount: 145,
      },
    ],
  },
  'rohan.wav': {
    name: 'Rohan Mehta',
    username: 'rohan.wav',
    discriminator: '8080',
    avatarUri: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=150&auto=format&fit=crop&q=80',
    department: "Music Production '25",
    bioTagline: 'Modular synths and late night recording sessions. Basement acoustic resident.',
    avatarTag: 'patching cords',
    streakCount: 14,
    stampsCount: 29,
    sparksCount: 375,
    snapsCount: 8,
    isOwner: false,
    socialLinks: [
      { id: 'rohan-1', platform: 'soundcloud', value: 'rohanmehta' },
      { id: 'rohan-2', platform: 'spotify', value: 'rohan.wav' },
    ],
    anthem: {
      id: 'rohan-anthem',
      title: 'Resonance',
      artist: 'HOME',
      coverColor: '#8B5CF6',
      iconEmoji: '🎛️',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/4f/13/65/4f1365b0-e97c-c469-c438-2f7d8f204355/872133025584_cover.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/33/bb/1a/33bb1a1a-1448-3118-6891-639e61784145/mzaf_3810752549913623044.plus.aac.p.m4a',
      startOffset: 0,
      duration: 30,
    },
    placedEmojis: [
      {
        id: 'rohan-disco',
        emojiId: 'discoball',
        title: 'Disco Ball',
        char: '🪩',
        code: '1faa9',
        x: 236,
        y: 28,
        rotation: 0,
        size: 46,
      },
      {
        id: 'rohan-flash',
        emojiId: 'lightning',
        title: 'Flash',
        char: '⚡',
        code: '26a1',
        x: 26,
        y: 28,
        rotation: -8,
        size: 44,
      },
    ],
    moments: [
      {
        id: 'rohan-m1',
        imageUri: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=1080&auto=format&fit=crop&q=85',
        caption: 'midnight analog patch that made the sound lab floor shake 🎛️⚡',
        location: 'Basement Lab',
        dateLabel: '12h ago',
        sparksCount: 131,
      },
      {
        id: 'rohan-m2',
        imageUri: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1080&auto=format&fit=crop&q=85',
        caption: 'acoustic resonance check before open mic 🎸',
        location: 'Basement Lab',
        dateLabel: '2d ago',
        sparksCount: 188,
      },
      {
        id: 'rohan-m3',
        imageUri: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=1080&auto=format&fit=crop&q=85',
        caption: 'mixing desk at 3 AM with headphones on 🎧',
        location: 'Audio Studio B',
        dateLabel: '4d ago',
        sparksCount: 210,
      },
    ],
  },
};

/**
 * Detects whether an author or moment belongs to the currently logged in user.
 * Strictly uses immutable account IDs so a user renaming themselves (e.g. Nana renaming to Alex)
 * can NEVER steal or confuse posts across accounts.
 */
export const isCurrentUser = (authorOrMoment?: any): boolean => {
  if (!authorOrMoment) return false;

  const vaultState = getVaultState();
  const currentProfile = vaultState?.userProfile;
  const currentUserId = vaultState?.currentUserId;
  const curUid = currentUserId ? currentUserId.trim().toLowerCase() : 'user-alex';
  const currentCleanHandle = currentProfile?.username
    ? String(currentProfile.username).replace(/^@/, '').trim().toLowerCase()
    : '';

  const isAlexAccount = curUid === 'user-alex' || curUid === 'alexrivera' || curUid === 'alex.rivera';
  const isNanaAccount = curUid === 'user-nana' || curUid === 'nana' || curUid === 'nana kim';

  // 1. Strict Immutable Account ID check (Highest Priority - NEVER overridden by isUserPinned)
  const rawAuthorId = authorOrMoment.authorId || authorOrMoment.author_id;
  if (rawAuthorId) {
    const cleanId = String(rawAuthorId).trim().toLowerCase();
    // Cross-account isolation: Nana can NEVER claim Alex/Baby posts even if she renames herself
    if (isNanaAccount && (cleanId === 'user-alex' || cleanId === 'alexrivera' || cleanId === 'alex.rivera')) {
      return false;
    }
    if (isAlexAccount && (cleanId === 'user-nana' || cleanId === 'nana' || cleanId === 'nana.kim')) {
      return false;
    }
    if (cleanId === curUid) return true;
    if (isAlexAccount && (cleanId === 'user-alex' || cleanId === 'alexrivera')) return true;
    if (isNanaAccount && (cleanId === 'user-nana' || cleanId === 'nana')) return true;
    // If an explicit authorId is present and does not match the current account, it belongs to another user
    return false;
  }

  // 2. Author handle / username check
  const rawHandle =
    typeof authorOrMoment === 'string'
      ? authorOrMoment
      : (authorOrMoment.authorHandle || authorOrMoment.author_handle || authorOrMoment.username || authorOrMoment.handle || authorOrMoment.author);

  if (rawHandle) {
    const cleanHandle = String(rawHandle).replace(/^@/, '').trim().toLowerCase();
    // Cross-account isolation by handle
    if (isNanaAccount && (cleanHandle === 'alexrivera' || cleanHandle === 'alex.rivera' || cleanHandle === 'ilovbigguys' || cleanHandle === 'user-alex')) {
      return false;
    }
    if (isAlexAccount && (cleanHandle === 'nana' || cleanHandle === 'nana.kim' || cleanHandle === 'user-nana')) {
      return false;
    }
    if (currentCleanHandle && cleanHandle === currentCleanHandle) return true;
    if (isAlexAccount && (cleanHandle === 'alexrivera' || cleanHandle === 'alex.rivera' || cleanHandle === 'user-alex' || cleanHandle === 'ilovbigguys')) return true;
    if (isNanaAccount && (cleanHandle === 'nana' || cleanHandle === 'nana.kim' || cleanHandle === 'user-nana')) return true;
  }

  // 3. Fallback ownership flags only when no conflicting authorId/handle matched
  if (authorOrMoment.isOwner === true) return true;
  if (authorOrMoment.isUserPinned === true && !rawAuthorId && !rawHandle) return true;

  return false;
};

/**
 * Resolves a full student profile from either an existing registry match or a dynamic author moment.
 */
export const getStudentProfile = (authorOrMoment?: PebbleMoment | any): StudentProfileData => {
  if (
    !authorOrMoment ||
    isCurrentUser(authorOrMoment) ||
    authorOrMoment.nativeEvent ||
    authorOrMoment._dispatchInstances ||
    typeof authorOrMoment === 'boolean'
  ) {
    const saved = getVaultState()?.userProfile;
    return {
      name: saved?.name || 'Alex Rivera',
      username: saved?.username || 'alexrivera',
      discriminator: saved?.discriminator || '4821',
      avatarUri: saved?.avatarUri || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
      department: saved?.department || "Design & CS '26",
      bioTagline: saved?.bioTagline || 'Designer & maker',
      avatarTag: saved?.avatarTag || "that's me",
      streakCount: 5,
      stampsCount: 18,
      sparksCount: 48,
      snapsCount: 12,
      isOwner: true,
      anthem: saved?.anthem || undefined,
      socialLinks: saved?.socialLinks,
      placedEmojis: saved?.placedEmojis,
      moments: [],
    };
  }

  // Handle can be a string or object property
  const rawHandle =
    typeof authorOrMoment === 'string'
      ? authorOrMoment
      : (authorOrMoment.authorHandle || authorOrMoment.username || authorOrMoment.author || authorOrMoment.authorName || '');

  const cleanHandle = String(rawHandle).replace(/^@/, '').trim().toLowerCase();

  // Find in registry by exact or substring match
  const matchKey = Object.keys(MOCK_STUDENT_PROFILES).find(
    (k) =>
      k.toLowerCase() === cleanHandle ||
      cleanHandle.includes(k.toLowerCase()) ||
      k.toLowerCase().includes(cleanHandle)
  );

  if (matchKey) {
    const found = MOCK_STUDENT_PROFILES[matchKey];
    if (authorOrMoment.imageUri && !found.moments.some((m) => m.imageUri === authorOrMoment.imageUri)) {
      return {
        ...found,
        isOwner: false,
        moments: [
          {
            id: `moment-${authorOrMoment.id || Date.now()}`,
            imageUri: authorOrMoment.imageUri,
            caption: authorOrMoment.caption || 'Campus Lately Moment',
            location: authorOrMoment.location || 'Campus',
            dateLabel: authorOrMoment.timeAgo || 'Just now',
            sparksCount: authorOrMoment.sparksCount || 12,
          },
          ...found.moments,
        ],
      };
    }
    return { ...found, isOwner: false };
  }

  // Deterministic 4-digit discriminator from username so it is NEVER random on tap!
  let hash = 0;
  for (let i = 0; i < cleanHandle.length; i++) {
    hash = (hash * 31 + cleanHandle.charCodeAt(i)) % 9000;
  }
  const stableDiscriminator = String(1000 + Math.abs(hash));

  // Dynamic resolution for any campus student or peer
  const name = authorOrMoment.authorName || authorOrMoment.name || cleanHandle || 'Campus Student';
  const avatar =
    authorOrMoment.authorAvatar ||
    authorOrMoment.avatar ||
    authorOrMoment.avatarUri ||
    '';
  const classTag = authorOrMoment.authorClass || authorOrMoment.batch || "Campus '26";
  const spot = authorOrMoment.location || '☕ Main Campus Quad';
  const caption = authorOrMoment.caption || 'Capturing moments across campus';

  return {
    name,
    username: cleanHandle || name.toLowerCase().replace(/\s+/g, '_'),
    discriminator: stableDiscriminator,
    avatarUri: avatar,
    department: classTag,
    bioTagline: caption,
    avatarTag: "that's them",
    streakCount: 14,
    stampsCount: 22,
    sparksCount: authorOrMoment.sparksCount || 98,
    snapsCount: 4,
    isOwner: false,
    themeId: authorOrMoment.themeId,
    anthem: authorOrMoment.anthem,
    placedEmojis: authorOrMoment.placedEmojis,
    socialLinks: authorOrMoment.socialLinks,
    moments: authorOrMoment.imageUri
      ? [
          {
            id: `moment-${authorOrMoment.id || Date.now()}`,
            imageUri: authorOrMoment.imageUri,
            caption,
            location: spot,
            dateLabel: authorOrMoment.timeAgo || 'Today',
            sparksCount: authorOrMoment.sparksCount || 12,
          },
        ]
      : [],
  };
};
