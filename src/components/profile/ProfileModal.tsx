import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Image,
  StyleSheet,
  Platform,
  ScrollView,
  TextInput,
  Dimensions,
  StatusBar,
  PanResponder,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Animated as RNAnimated,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { safeHaptics } from '../../utils/haptics';
import { useVaultStore } from '../../store/vaultStore';
import { StudentProfileData } from '../../data/mockStudentProfiles';
import { ProfileQrModal, QrHalftoneStyle } from './ProfileQrModal';
import { SafetyActionSheet, type SafetyTarget } from '../safety/SafetyActionSheet';
import { LegalModal, type LegalDocType } from '../safety/LegalModal';
import { FeedbackUpdatesModal, type FeedbackTabKey } from './FeedbackUpdatesModal';
import { MicroHintPill } from '../common/MicroHintPill';
import { useOneTimeHint } from '../../utils/onboardingHints';
import { supabase } from '../../lib/supabase';
import { APPROVED_ADMIN_EMAILS } from '../../utils/campusAuth';
import {
  uploadMediaToSupabase,
  syncRemoteProfile,
  fetchUserRealStats,
  UserRealStats,
  fetchProfilePinnedPhotos,
  saveProfilePinnedPhoto,
  updateProfilePinnedPhotoOrder,
  deleteProfilePinnedPhoto,
  fetchCampusFriendships,
} from '../../services/backendService';
import Animated, {
  SharedValue,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSpring,
  withSequence,
  Easing,
  cancelAnimation,
  LinearTransition,
  FadeIn,
  FadeOut,
  runOnJS,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IosEmoji, IOS_EMOJI_PRESETS, IosEmojiData } from './IosEmoji';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const STAGE_WIDTH = SCREEN_WIDTH - 40;
const STAGE_HEIGHT = 440;

// ============================================================
// Retro Pixel Cursor Component (Classic 8-bit Macintosh/PC Pointer)
// Symmetrical, perfectly balanced uniform black stroke on all sides
// ============================================================
export const PixelCursor: React.FC<{ size?: number }> = ({ size = 18 }) => {
  return (
    <Svg width={size} height={size * 1.3} viewBox="0 0 16 20" fill="none">
      <Path
        d="M1.5 1.5 L1.5 14.8 L4.8 11.6 L7.6 17.6 L9.6 16.6 L6.8 10.6 L11.6 10.6 Z"
        fill="#FFFFFF"
        stroke="#000000"
        strokeWidth={1.0}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
};

// ============================================================
// Resilient Album Art Component with Instant Fallback
// ============================================================
export const AlbumArtView: React.FC<{
  uri?: string;
  color?: string;
  emoji?: string;
  size?: number;
  borderRadius?: number;
  borderColor?: string;
}> = ({
  uri,
  color,
  emoji = '🎵',
  size = 42,
  borderRadius = 8,
  borderColor,
}) => {
    const [loadError, setLoadError] = useState(false);

    useEffect(() => {
      setLoadError(false);
    }, [uri]);

    if (uri && !loadError) {
      return (
        <Image
          source={{ uri }}
          style={{
            width: size,
            height: size,
            borderRadius,
            borderWidth: borderColor ? 1 : 0,
            borderColor: borderColor || 'transparent',
            backgroundColor: '#E4E4E7',
          }}
          resizeMode="cover"
          onError={() => setLoadError(true)}
        />
      );
    }

    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius,
          borderWidth: borderColor ? 1 : 0,
          borderColor: borderColor || 'transparent',
          backgroundColor: color || '#B45309',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: Math.max(Math.floor(size * 0.45), 14) }}>
          {emoji}
        </Text>
      </View>
    );
  };

// ============================================================
// Instagram-Style Audio Waveform Hook Scrubber Component
// "Bit Waves" visualizer with interactive sliding window
// ============================================================
// ============================================================
// Deterministic Unique Waveform Generator
// Gives each track its own authentic acoustic waveform fingerprint
// based on song title, artist, and audio characteristics
// ============================================================
export const getSongWaveformBars = (song: ProfileSong | null | undefined, count = 42): number[] => {
  if (!song) return [14, 20, 26, 32, 28, 22, 18, 24, 30, 38, 44, 40, 30, 20];

  let hash = 0;
  const str = `${song.title}__${song.artist}__${song.id || ''}`;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }

  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = i / (count - 1); // 0.0 to 1.0 along the 30s audio preview
    const pseudo1 = Math.abs(Math.sin(hash * 9301 + i * 49297 + 233280)) % 1;
    const pseudo2 = Math.abs(Math.cos(hash * 49297 + i * 9301 + 12345)) % 1;

    // Natural musical dynamics: intro transient -> rising verse -> punchy hook peaks -> drop
    let energy = 0.45;
    if (x >= 0.15 && x <= 0.48) {
      energy = 0.82 + 0.18 * Math.sin((x - 0.15) / 0.33 * Math.PI);
    } else if (x >= 0.58 && x <= 0.88) {
      energy = 0.88 + 0.12 * Math.sin((x - 0.58) / 0.3 * Math.PI);
    } else {
      energy = 0.42 + 0.22 * Math.sin(x * Math.PI);
    }

    const h = Math.round(10 + energy * 30 + pseudo1 * 10 - pseudo2 * 4);
    bars.push(Math.max(8, Math.min(48, h)));
  }

  return bars;
};

// ============================================================
// AESTHETIC PROFILE ANTHEM PLAYER WIDGET (Spotify / iOS Style)
// ============================================================
export const ProfileAnthemCard: React.FC<{
  song: ProfileSong;
  player: any;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onChangeTrack?: () => void;
  onRemoveTrack?: () => void;
  isCustomizing?: boolean;
  isDocked?: boolean;
  theme: CornerTheme;
  isDark?: boolean;
}> = ({
  song,
  player,
  isPlaying,
  onTogglePlay,
  onChangeTrack,
  onRemoveTrack,
  isCustomizing = false,
  isDocked = false,
  theme,
  isDark = false,
}) => {
    const [progress, setProgress] = useState(0); // 0 to 1
    const [trackBarWidth, setTrackBarWidth] = useState(160);

    // Smooth 60fps real-time progress tracking across the 30s hook
    useEffect(() => {
      if (!isPlaying) return;

      let animId: number;
      const updateProgress = () => {
        try {
          if (player && typeof player.currentTime === 'number') {
            const cur = player.currentTime;
            const dur = 30; // 30-second viral hook
            if (cur >= dur || cur < 0) {
              setProgress(0);
            } else {
              setProgress(Math.max(0, Math.min(1, cur / dur)));
            }
          }
        } catch { }
        animId = requestAnimationFrame(updateProgress);
      };

      animId = requestAnimationFrame(updateProgress);
      return () => {
        cancelAnimationFrame(animId);
      };
    }, [isPlaying, player]);

    // Tap anywhere on progress bar to seek through 30s hook
    const handleSeek = (evt: any) => {
      if (trackBarWidth <= 0) return;
      const tapX = evt.nativeEvent.locationX;
      const fraction = Math.max(0, Math.min(1, tapX / trackBarWidth));
      const targetSec = fraction * 30;
      try {
        player.currentTime = targetSec;
        setProgress(fraction);
        player.play();
      } catch { }
      safeHaptics.selection();
    };

    // Card background: blend theme with subtle aesthetic tint
    const cardBgColor = isDark
      ? theme.cardBg
      : theme.id === 'matcha'
        ? '#E2EBD8'
        : theme.cardBg;

    return (
      <View
        style={[
          styles.anthemWidgetContainer,
          {
            backgroundColor: cardBgColor,
            borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
          },
          isDocked && styles.anthemWidgetDocked,
        ]}
      >
        {/* 1. Left-Side Album Artwork with Seamless Gradient Fade */}
        <View style={styles.anthemWidgetArtworkWrap} pointerEvents="none">
          {song.artworkUrl ? (
            <Image
              source={{ uri: song.artworkUrl }}
              style={styles.anthemWidgetArtworkImg}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.anthemWidgetArtworkImg,
                { backgroundColor: song.coverColor || theme.accent },
              ]}
            />
          )}

          {/* Soft Linear Gradient Dissolve into Card Background */}
          <LinearGradient
            colors={[
              'transparent',
              isDark ? 'rgba(24, 26, 34, 0.45)' : 'rgba(255, 255, 255, 0.45)',
              cardBgColor,
            ]}
            start={{ x: 0.15, y: 0.5 }}
            end={{ x: 0.98, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />

          {/* Top-Left Floating Badge / Emoji Sticker */}
          <View style={styles.anthemWidgetStickerBadge}>
            <Text style={{ fontSize: 11 }}>{song.iconEmoji || '🌻'}</Text>
          </View>
        </View>

        {/* 2. Top-Right Edit Icons (Only in Customize Mode - Just Icons, No Bulky Pills) */}
        {isCustomizing && (
          <View style={styles.anthemCardEditIconsRow}>
            {onChangeTrack && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={onChangeTrack}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={[
                  styles.anthemCardIconBtn,
                  { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)' },
                ]}
              >
                <Ionicons name="swap-horizontal" size={13} color={theme.textPrimary} />
              </TouchableOpacity>
            )}

            {onRemoveTrack && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={onRemoveTrack}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={[
                  styles.anthemCardIconBtn,
                  { backgroundColor: 'rgba(239, 68, 68, 0.12)' },
                ]}
              >
                <Ionicons name="trash-outline" size={12} color="#EF4444" />
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* 3. Centered Track Metadata & Media Controls */}
        <View style={styles.anthemWidgetContent}>
          {/* Song Title (Bold, Prominent) */}
          <Text
            style={[
              styles.anthemWidgetTitle,
              { color: theme.textPrimary },
            ]}
            numberOfLines={1}
          >
            {song.title}
          </Text>

          {/* Artist / Subtitle */}
          <Text
            style={[
              styles.anthemWidgetArtist,
              { color: theme.textSecondary },
            ]}
            numberOfLines={1}
          >
            {song.artist} – {song.title}
          </Text>

          {/* Interactive 30-Second Progress Bar */}
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={handleSeek}
            onLayout={(e) => setTrackBarWidth(e.nativeEvent.layout.width)}
            style={styles.anthemWidgetProgressBarTouchArea}
          >
            <View
              style={[
                styles.anthemWidgetProgressBarBg,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.18)'
                    : 'rgba(0, 0, 0, 0.12)',
                },
              ]}
            >
              <View
                style={[
                  styles.anthemWidgetProgressBarFill,
                  {
                    width: `${progress * 100}%`,
                    backgroundColor: theme.accent,
                  },
                ]}
              />
            </View>
          </TouchableOpacity>

          {/* Single Center Play/Pause Button (No Spotify skipping) */}
          <View style={styles.anthemWidgetControlsRow}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={onTogglePlay}
              hitSlop={{ top: 10, bottom: 10, left: 14, right: 14 }}
              style={styles.anthemWidgetCenterPlayBtn}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={22}
                color={theme.textPrimary}
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };







export interface CornerTheme {
  id: string;
  name: string;
  bg: string;
  cardBg: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  borderColor: string;
}

export const CORNER_THEMES: CornerTheme[] = [
  {
    id: 'parchment',
    name: 'Parchment Studio',
    bg: '#FBF9F5',
    cardBg: '#FFFFFF',
    textPrimary: '#1C1917',
    textSecondary: '#78716C',
    accent: '#B45309',
    borderColor: '#E7E5E4',
  },
  {
    id: 'studio-white',
    name: 'Clean Studio',
    bg: '#FFFFFF',
    cardBg: '#F8F8F8',
    textPrimary: '#09090B',
    textSecondary: '#71717A',
    accent: '#18181B',
    borderColor: '#E4E4E7',
  },
  {
    id: 'sky',
    name: 'Morning Sky',
    bg: '#F0F7FF',
    cardBg: '#FFFFFF',
    textPrimary: '#0C4A6E',
    textSecondary: '#0284C7',
    accent: '#0284C7',
    borderColor: '#BAE6FD',
  },
  {
    id: 'matcha',
    name: 'Matcha Calm',
    bg: '#F4F8F3',
    cardBg: '#FFFFFF',
    textPrimary: '#14532D',
    textSecondary: '#16A34A',
    accent: '#16A34A',
    borderColor: '#DCFCE7',
  },
  {
    id: 'blush',
    name: 'Sunset Blush',
    bg: '#FFF5F5',
    cardBg: '#FFFFFF',
    textPrimary: '#881337',
    textSecondary: '#E11D48',
    accent: '#E11D48',
    borderColor: '#FFE4E6',
  },
  {
    id: 'midnight',
    name: 'Midnight Loft',
    bg: '#0F1117',
    cardBg: '#181A22',
    textPrimary: '#F4F4F5',
    textSecondary: '#A1A1AA',
    accent: '#A78BFA',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
];

export interface ProfileSong {
  id?: string;
  title: string;
  artist: string;
  vibe?: string;
  category?: 'trending' | 'hits' | 'pop' | 'rnb' | 'indie';
  coverColor?: string;
  iconEmoji?: string;
  artworkUrl?: string;
  previewUrl?: string;
  startOffset?: number; // User-selected start point in seconds
  duration?: number; // Total song duration in seconds (e.g. 195s)
  clipDuration?: number; // 30s or 15s (default 30)
  hookStartTime?: number; // Timestamp of viral hook in full song (e.g. 48s)
}

export const getSongKey = (song: ProfileSong | null | undefined): string => {
  if (!song) return '';
  if (song.id) return String(song.id);
  if (song.previewUrl) return song.previewUrl;
  return `${song.title}:::${song.artist}:::${song.artworkUrl || ''}`;
};

export const INSTA_TRENDING_TABS = [
  { id: 'all', label: '🔥 All Trending' },
  { id: 'hits', label: '✨ Campus Top' },
  { id: 'pop', label: '🌸 Pop & Gen-Z' },
  { id: 'rnb', label: '🌙 Late Night' },
  { id: 'indie', label: '🎧 Indie / Lo-Fi' },
] as const;

export const SEARCH_HINTS = [
  'Frank Ocean',
  'Billie Eilish',
  'Sabrina Carpenter',
  'Chappell Roan',
  'Charli XCX',
  'SZA',
  'Steve Lacy',
  'Kendrick Lamar',
];

// ============================================================
// Global In-Memory Trending Cache (0ms Instant Load, No Flash)
// ============================================================
export const GLOBAL_TRENDING_CACHE: Record<string, ProfileSong[]> = {};
let IS_FETCHING_GLOBAL_TRENDING = false;

export const prefetchTrendingSongs = async () => {
  if (GLOBAL_TRENDING_CACHE['all'] && GLOBAL_TRENDING_CACHE['all'].length > 0) return;
  if (IS_FETCHING_GLOBAL_TRENDING) return;
  IS_FETCHING_GLOBAL_TRENDING = true;
  try {
    const res = await fetch('https://itunes.apple.com/us/rss/topsongs/limit=25/json');
    if (res.ok) {
      const data = await res.json();
      const entries = data.feed?.entry || [];
      if (entries.length > 0) {
        GLOBAL_TRENDING_CACHE['all'] = entries.map((e: any, idx: number) => {
          const audioLink =
            e.link?.find((l: any) => l.attributes?.type?.includes('audio'))?.attributes?.href ||
            e.link?.[1]?.attributes?.href;
          const artwork =
            e['im:image']?.[2]?.label || e['im:image']?.[1]?.label || e['im:image']?.[0]?.label;
          return {
            id: `top-${idx}-${e.id?.attributes?.['im:id'] || idx}`,
            title: e['im:name']?.label || 'Unknown Track',
            artist: e['im:artist']?.label || 'Unknown Artist',
            vibe: e.category?.attributes?.label || 'Top Trending Chart',
            category: 'trending',
            artworkUrl: artwork ? artwork.replace('170x170', '300x300') : undefined,
            previewUrl: audioLink,
            coverColor: '#B45309',
            iconEmoji: '🔥',
            startOffset: 0,
            duration: 30,
            clipDuration: 15,
            hookStartTime: 0,
          };
        });
      }
    }
  } catch {
  } finally {
    IS_FETCHING_GLOBAL_TRENDING = false;
  }
};

// Start background prefetch immediately on bundle load
prefetchTrendingSongs();

// ============================================================
// Dynamic Live Internet Audio Resolver (Apple Music / iTunes API)
// Always queries the internet for real-time live audio streams & album artwork!
// Songs are NOT predefined; they stream live from the web at runtime.
// ============================================================
export const LIVE_AUDIO_CACHE: Record<string, { previewUrl: string; artworkUrl?: string }> = {};

export const fetchLiveSongFromInternet = async (
  title: string,
  artist?: string
): Promise<{ previewUrl: string; artworkUrl?: string } | null> => {
  if (!title) return null;
  const cleanTitle = title.trim();
  const cleanArtist = (artist || '').trim();
  const cacheKey = `${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;

  if (LIVE_AUDIO_CACHE[cacheKey]) {
    return LIVE_AUDIO_CACHE[cacheKey];
  }

  const query = [cleanTitle, cleanArtist].filter(Boolean).join(' ');
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=1`
    );
    if (res.ok) {
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        const item = data.results[0];
        const previewUrl = item.previewUrl;
        const artworkUrl = item.artworkUrl100
          ? item.artworkUrl100.replace('100x100bb', '600x600bb')
          : undefined;

        if (previewUrl) {
          const result = { previewUrl, artworkUrl };
          LIVE_AUDIO_CACHE[cacheKey] = result;
          return result;
        }
      }
    }
  } catch (err) {
    console.warn('Live internet song query failed:', err);
  }
  return null;
};

export const DEMO_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
];

export type SocialPlatformType =
  | 'instagram'
  | 'spotify'
  | 'twitter'
  | 'github'
  | 'youtube'
  | 'linkedin'
  | 'discord'
  | 'website';

export interface SocialLink {
  id: string;
  platform: SocialPlatformType;
  value: string;
}

export interface PlatformConfig {
  id: SocialPlatformType;
  label: string;
  iconName: keyof typeof Ionicons.glyphMap;
  placeholder: string;
  prefix: string;
  color: string;
}

export const SOCIAL_PLATFORMS: PlatformConfig[] = [
  { id: 'instagram', label: 'Instagram', iconName: 'logo-instagram', placeholder: 'username', prefix: '@', color: '#E1306C' },
  { id: 'spotify', label: 'Spotify', iconName: 'musical-notes', placeholder: 'username or artist', prefix: '', color: '#1DB954' },
  { id: 'twitter', label: 'X (Twitter)', iconName: 'logo-twitter', placeholder: 'handle', prefix: '@', color: '#000000' },
  { id: 'github', label: 'GitHub', iconName: 'logo-github', placeholder: 'username', prefix: 'github.com/', color: '#24292E' },
  { id: 'youtube', label: 'YouTube', iconName: 'logo-youtube', placeholder: 'channel', prefix: '@', color: '#FF0000' },
  { id: 'linkedin', label: 'LinkedIn', iconName: 'logo-linkedin', placeholder: 'profile-name', prefix: 'in/', color: '#0A66C2' },
  { id: 'discord', label: 'Discord', iconName: 'logo-discord', placeholder: 'username', prefix: '', color: '#5865F2' },
  { id: 'website', label: 'Website / Portfolio', iconName: 'globe-outline', placeholder: 'yourdomain.com', prefix: 'https://', color: '#6366F1' },
];

export const DEFAULT_SOCIAL_LINKS: SocialLink[] = [];

export interface PlacedIosEmoji {
  id: string;
  emojiId: string;
  title: string;
  char: string;
  code: string;
  x: number;
  y: number;
  rotation: number;
  size: number;
}

const DEFAULT_PLACED_EMOJIS: PlacedIosEmoji[] = [
  {
    id: 'item-camera',
    emojiId: 'camera',
    title: 'Camera',
    char: '📷',
    code: '1f4f7',
    x: STAGE_WIDTH / 2 - 24,
    y: 14,
    rotation: -4,
    size: 46,
  },
  {
    id: 'item-laptop',
    emojiId: 'laptop',
    title: 'MacBook',
    char: '💻',
    code: '1f4bb',
    x: 20,
    y: 95,
    rotation: -10,
    size: 48,
  },
  {
    id: 'item-vinyl',
    emojiId: 'vinyl',
    title: 'Vinyl Disc',
    char: '💿',
    code: '1f4bf',
    x: STAGE_WIDTH - 66,
    y: 24,
    rotation: 0,
    size: 48,
  },
  {
    id: 'item-pushpin',
    emojiId: 'pushpin',
    title: 'Dorm Pin',
    char: '📌',
    code: '1f4cc',
    x: STAGE_WIDTH - 42,
    y: 165,
    rotation: 14,
    size: 42,
  },
  {
    id: 'item-coffee',
    emojiId: 'coffee',
    title: 'Latte Cup',
    char: '☕',
    code: '2615',
    x: 24,
    y: STAGE_HEIGHT - 78,
    rotation: 5,
    size: 46,
  },
  {
    id: 'item-discoball',
    emojiId: 'discoball',
    title: 'Disco Ball',
    char: '🪩',
    code: '1fa89',
    x: STAGE_WIDTH - 66,
    y: STAGE_HEIGHT - 78,
    rotation: -4,
    size: 48,
  },
];

// ============================================================
// Disco Ball Sparkles Definition & Component
// ============================================================
const DISCO_SPARKLES = [
  { id: 1, angle: 25, dist: 38, icon: '✦', color: '#FDE047', size: 14 },
  { id: 2, angle: 80, dist: 44, icon: '✨', color: '#C084FC', size: 15 },
  { id: 3, angle: 135, dist: 36, icon: '✦', color: '#38BDF8', size: 13 },
  { id: 4, angle: 195, dist: 42, icon: '✨', color: '#F472B6', size: 15 },
  { id: 5, angle: 260, dist: 38, icon: '✦', color: '#FBBF24', size: 14 },
  { id: 6, angle: 320, dist: 44, icon: '✨', color: '#E879F9', size: 16 },
];

const DiscoSparkleParticle: React.FC<{
  sparkle: typeof DISCO_SPARKLES[0];
  progress: SharedValue<number>;
}> = ({ sparkle, progress }) => {
  const rad = (sparkle.angle * Math.PI) / 180;
  const dx = Math.cos(rad) * sparkle.dist;
  const dy = Math.sin(rad) * sparkle.dist;

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const transX = dx * p;
    const transY = dy * p;
    const scale = p === 0 ? 0 : p < 0.3 ? (p / 0.3) * 1.3 : Math.max(0, (1 - (p - 0.3) / 0.7) * 1.3);
    const opacity = p === 0 ? 0 : p < 0.6 ? 1 : Math.max(0, 1 - (p - 0.6) / 0.4);
    const rotate = `${p * 240}deg`;

    return {
      transform: [
        { translateX: transX },
        { translateY: transY },
        { scale },
        { rotate },
      ],
      opacity,
    };
  });

  return (
    <Animated.Text
      style={[
        styles.discoSparkleParticle,
        { color: sparkle.color, fontSize: sparkle.size },
        animStyle,
      ]}
      pointerEvents="none"
    >
      {sparkle.icon}
    </Animated.Text>
  );
};

// ============================================================
// Draggable iOS Emoji Component
// ============================================================
interface DraggableIosEmojiProps {
  item: PlacedIosEmoji;
  onUpdatePosition: (id: string, x: number, y: number) => void;
  onRemove: (id: string) => void;
  onTap: (item: PlacedIosEmoji) => void;
  isCustomizing: boolean;
  isEditable?: boolean;
  stageWidth: number;
  stageHeight: number;
  setScrollEnabled: (enabled: boolean) => void;
  animatedVinylStyle?: any;
  isPlayingSong?: boolean;
  hasSong?: boolean;
}

const DraggableIosEmoji: React.FC<DraggableIosEmojiProps> = ({
  item,
  onUpdatePosition,
  onRemove,
  onTap,
  isCustomizing,
  isEditable = false,
  stageWidth,
  stageHeight,
  setScrollEnabled,
  animatedVinylStyle,
  isPlayingSong,
  hasSong = false,
}) => {
  const isVinyl = item.emojiId === 'vinyl' || item.char === '💿';
  const isDisco = item.emojiId === 'discoball' || item.char === '🪩';

  // Native Animated.ValueXY for 60/120fps direct hardware transforms with ZERO React re-renders
  const pan = useRef(new RNAnimated.ValueXY({ x: item.x, y: item.y })).current;
  const scaleAnim = useRef(new RNAnimated.Value(1)).current;
  const currentPos = useRef({ x: item.x, y: item.y });
  const isEditableRef = useRef(isEditable);
  isEditableRef.current = isEditable;

  useEffect(() => {
    pan.setValue({ x: item.x, y: item.y });
    currentPos.current = { x: item.x, y: item.y };
  }, [item.x, item.y]);

  // Pill tilt style
  const animatedPillMorphStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: '-3deg' }],
  }));

  // Disco Ball Sparkle Spin values
  const discoRotation = useSharedValue(0);
  const discoScale = useSharedValue(1);
  const sparkleProgress = useSharedValue(0);

  const triggerDiscoSpin = () => {
    safeHaptics.impactLight();
    discoRotation.value = withTiming(discoRotation.value + 720, {
      duration: 850,
      easing: Easing.out(Easing.cubic),
    });
    discoScale.value = withSequence(
      withTiming(1.22, { duration: 140, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 710, easing: Easing.out(Easing.cubic) })
    );
    sparkleProgress.value = 0;
    sparkleProgress.value = withTiming(1, {
      duration: 850,
      easing: Easing.out(Easing.cubic),
    });
  };

  const animatedDiscoBallStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${discoRotation.value}deg` },
      { scale: discoScale.value },
    ],
  }));

  const animatedDiscoGlowStyle = useAnimatedStyle(() => {
    const p = sparkleProgress.value;
    const opacity = p === 0 ? 0 : p < 0.35 ? p * 2.2 : Math.max(0, (1 - (p - 0.35) / 0.65) * 0.75);
    const scale = 0.85 + p * 0.7;
    return {
      opacity: Math.max(0, Math.min(0.75, opacity)),
      transform: [{ scale }],
    };
  });

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => isEditableRef.current,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => {
        if (!isEditableRef.current) return false;
        return Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3;
      },
      onMoveShouldSetPanResponderCapture: (_, gesture) => {
        if (!isEditableRef.current) return false;
        return Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3;
      },
      onPanResponderGrant: () => {
        if (!isEditableRef.current) return;
        pan.setOffset({
          x: currentPos.current.x,
          y: currentPos.current.y,
        });
        pan.setValue({ x: 0, y: 0 });
        setScrollEnabled(false);
        RNAnimated.spring(scaleAnim, {
          toValue: 1.15,
          friction: 6,
          tension: 120,
          useNativeDriver: true,
        }).start();
        safeHaptics.impactLight();
      },
      onPanResponderMove: (_, gesture) => {
        if (!isEditableRef.current) return;
        const maxX = stageWidth - item.size - 2;
        const maxY = stageHeight - item.size - 2;
        const rawX = currentPos.current.x + gesture.dx;
        const rawY = currentPos.current.y + gesture.dy;
        const clampedDx = Math.max(2, Math.min(maxX, rawX)) - currentPos.current.x;
        const clampedDy = Math.max(2, Math.min(maxY, rawY)) - currentPos.current.y;
        // Direct native animated update - ZERO React component re-renders!
        pan.setValue({ x: clampedDx, y: clampedDy });
      },
      onPanResponderRelease: (_, gesture) => {
        if (!isEditableRef.current) return;
        pan.flattenOffset();
        setScrollEnabled(true);
        RNAnimated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          tension: 120,
          useNativeDriver: true,
        }).start();

        const totalDist = Math.hypot(gesture.dx, gesture.dy);
        if (totalDist < 5) {
          // Tap detected!
          pan.setValue({ x: currentPos.current.x, y: currentPos.current.y });
          if (isDisco) {
            triggerDiscoSpin();
          }
          onTap(item);
        } else {
          // Drag completed!
          const maxX = stageWidth - item.size - 2;
          const maxY = stageHeight - item.size - 2;
          const finalX = Math.round(Math.max(2, Math.min(maxX, currentPos.current.x + gesture.dx)));
          const finalY = Math.round(Math.max(2, Math.min(maxY, currentPos.current.y + gesture.dy)));
          currentPos.current = { x: finalX, y: finalY };
          pan.setValue({ x: finalX, y: finalY });
          onUpdatePosition(item.id || item.emojiId, finalX, finalY);
          safeHaptics.impactLight();
        }
      },
      onPanResponderTerminate: () => {
        pan.flattenOffset();
        setScrollEnabled(true);
        RNAnimated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          tension: 120,
          useNativeDriver: true,
        }).start();
        pan.setValue({ x: currentPos.current.x, y: currentPos.current.y });
      },
    })
  ).current;

  // When outside customize mode (or viewing another student's profile), emojis are locked in place
  if (!isEditable) {
    if (isVinyl) {
      return (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => onTap(item)}
          style={[
            styles.emojiStickerAnchor,
            {
              left: 0,
              top: 0,
              width: item.size,
              height: item.size,
              transform: [
                { translateX: item.x },
                { translateY: item.y },
                { rotate: `${item.rotation || 0}deg` },
              ],
              zIndex: 20,
            },
          ]}
        >
          <View style={styles.vinylEmojiContainer}>
            <Animated.View style={animatedVinylStyle}>
              <IosEmoji char={item.char} code={item.code} size={item.size} />
            </Animated.View>

            {/* Curious "play?" / "♫" Floating Purple Pill Sticker (Only when song is attached) */}
            {hasSong && (
              <Animated.View
                layout={LinearTransition.duration(240).easing(Easing.bezier(0.25, 0.1, 0.25, 1))}
                style={[
                  styles.vinylCuriousPill,
                  isPlayingSong && styles.vinylPlayingActivePill,
                  animatedPillMorphStyle,
                ]}
                pointerEvents="none"
              >
                {isPlayingSong ? (
                  <Animated.View
                    key="music-note-active"
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(120)}
                    style={styles.vinylInnerMusicState}
                  >
                    <Ionicons name="musical-notes" size={8.5} color="#FFFFFF" />
                  </Animated.View>
                ) : (
                  <Animated.View
                    key="play-prompt-paused"
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(120)}
                    style={styles.vinylInnerPlayState}
                  >
                    <Text style={styles.vinylCuriousPillText}>play?</Text>
                    <Ionicons name="play" size={6.5} color="#FFFFFF" />
                  </Animated.View>
                )}
              </Animated.View>
            )}
          </View>
        </TouchableOpacity>
      );
    }

    if (isDisco) {
      return (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            triggerDiscoSpin();
            onTap(item);
          }}
          style={[
            styles.emojiStickerAnchor,
            {
              left: 0,
              top: 0,
              width: item.size,
              height: item.size,
              transform: [
                { translateX: item.x },
                { translateY: item.y },
                { rotate: `${item.rotation || 0}deg` },
              ],
              zIndex: 20,
            },
          ]}
        >
          <View style={styles.discoEmojiContainer}>
            {/* Ambient Radiant Glow */}
            <Animated.View
              style={[styles.discoAuraGlow, animatedDiscoGlowStyle]}
              pointerEvents="none"
            />

            {/* Sparkle Burst Particles */}
            {DISCO_SPARKLES.map((sparkle) => (
              <DiscoSparkleParticle
                key={`disco-sp-${sparkle.id}`}
                sparkle={sparkle}
                progress={sparkleProgress}
              />
            ))}

            {/* Spinning Disco Ball */}
            <Animated.View style={animatedDiscoBallStyle}>
              <IosEmoji char={item.char} code={item.code} size={item.size} />
            </Animated.View>
          </View>
        </TouchableOpacity>
      );
    }

    return (
      <View
        pointerEvents="none"
        style={[
          styles.emojiStickerAnchor,
          {
            left: 0,
            top: 0,
            width: item.size,
            height: item.size,
            transform: [
              { translateX: item.x },
              { translateY: item.y },
              { rotate: `${item.rotation || 0}deg` },
            ],
            zIndex: 20,
          },
        ]}
      >
        <IosEmoji char={item.char} code={item.code} size={item.size} />
      </View>
    );
  }

  return (
    <RNAnimated.View
      {...panResponder.panHandlers}
      style={[
        styles.emojiStickerAnchor,
        {
          left: 0,
          top: 0,
          width: item.size,
          height: item.size,
          transform: [
            { translateX: pan.x },
            { translateY: pan.y },
            { rotate: `${item.rotation || 0}deg` },
            { scale: scaleAnim },
          ],
          zIndex: 30,
        },
      ]}
    >
      <View>
        {isVinyl ? (
          <View style={styles.vinylEmojiContainer}>
            <Animated.View style={animatedVinylStyle}>
              <IosEmoji char={item.char} code={item.code} size={item.size} />
            </Animated.View>

            {/* Curious "play?" / "♫" Floating Purple Pill Sticker (Only when song is attached) */}
            {hasSong && (
              <Animated.View
                layout={LinearTransition.duration(240).easing(Easing.bezier(0.25, 0.1, 0.25, 1))}
                style={[
                  styles.vinylCuriousPill,
                  isPlayingSong && styles.vinylPlayingActivePill,
                  animatedPillMorphStyle,
                ]}
                pointerEvents="none"
              >
                {isPlayingSong ? (
                  <Animated.View
                    key="music-note-active"
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(120)}
                    style={styles.vinylInnerMusicState}
                  >
                    <Ionicons name="musical-notes" size={8.5} color="#FFFFFF" />
                  </Animated.View>
                ) : (
                  <Animated.View
                    key="play-prompt-paused"
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(120)}
                    style={styles.vinylInnerPlayState}
                  >
                    <Text style={styles.vinylCuriousPillText}>play?</Text>
                    <Ionicons name="play" size={6.5} color="#FFFFFF" />
                  </Animated.View>
                )}
              </Animated.View>
            )}
          </View>
        ) : isDisco ? (
          <View style={styles.discoEmojiContainer}>
            {/* Ambient Radiant Glow */}
            <Animated.View
              style={[styles.discoAuraGlow, animatedDiscoGlowStyle]}
              pointerEvents="none"
            />

            {/* Sparkle Burst Particles */}
            {DISCO_SPARKLES.map((sparkle) => (
              <DiscoSparkleParticle
                key={`disco-sp-${sparkle.id}`}
                sparkle={sparkle}
                progress={sparkleProgress}
              />
            ))}

            {/* Spinning Disco Ball */}
            <Animated.View style={animatedDiscoBallStyle}>
              <IosEmoji char={item.char} code={item.code} size={item.size} />
            </Animated.View>
          </View>
        ) : (
          <IosEmoji char={item.char} code={item.code} size={item.size} />
        )}
      </View>

      {/* Delete Chip in Customize Mode */}
      {isCustomizing && (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => onRemove(item.id || item.emojiId)}
          style={styles.deleteBadgeChip}
          hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
        >
          <Ionicons name="close" size={11} color="#FFFFFF" />
        </TouchableOpacity>
      )}
    </RNAnimated.View>
  );
};

// ============================================================
// Scrapbook Post Model & Presets (Multi-Ratio Support)
// ============================================================
export interface ScrapbookPostItem {
  id: string;
  imageUri: string;
  aspectRatio: number; // width / height
  rotation?: string; // Subtle paper tilt e.g. '-2.5deg'
  caption?: string;
  location?: string;
  dateLabel?: string;
  sparksCount?: number;
  isFeedDrop?: boolean;
}

export const MAX_SCRAPBOOK_SNAPS = 4;

export const DEFAULT_SCRAPBOOK_POSTS: ScrapbookPostItem[] = [
  {
    id: 'sb-1',
    imageUri: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=800&auto=format&fit=crop&q=80',
    aspectRatio: 3 / 4,
    rotation: '-2.5deg',
  },
  {
    id: 'sb-2',
    imageUri: 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?w=800&auto=format&fit=crop&q=80',
    aspectRatio: 16 / 9,
    rotation: '2deg',
  },
  {
    id: 'sb-3',
    imageUri: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&auto=format&fit=crop&q=80',
    aspectRatio: 9 / 16,
    rotation: '-1.5deg',
  },
  {
    id: 'sb-4',
    imageUri: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=800&auto=format&fit=crop&q=80',
    aspectRatio: 1,
    rotation: '2.5deg',
  },
];

// ============================================================
// Main Profile Modal Component
// ============================================================
export interface ProfileModalProps {
  visible: boolean;
  onClose: () => void;
  streakCount?: number;
  stampsCount?: number;
  snapsCount?: number;
  initialScrapbookPosts?: ScrapbookPostItem[];
  isOwner?: boolean;
  profileData?: StudentProfileData | null;
  onOpenScannedProfile?: (identifier: string, campusId?: string) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  visible,
  onClose,
  streakCount = 5,
  stampsCount = 18,
  snapsCount = 12,
  initialScrapbookPosts,
  isOwner = true,
  profileData,
  onOpenScannedProfile,
}) => {
  const insets = useSafeAreaInsets();

  const effectiveIsOwner = profileData ? (profileData.isOwner ?? false) : isOwner;

  // ScrollView lock when dragging emojis
  const [scrollEnabled, setScrollEnabled] = useState(true);

  // Real-Time Gamified Campus Stats
  const currentUserId = useVaultStore((s) => s.currentUserId);
  const storeStreak = useVaultStore((s) => s.streakCount);
  const storeVaultDrops = useVaultStore((s) => s.vaultDrops);
  const storePebbleMoments = useVaultStore((s) => s.pebbleMoments);
  const hasDroppedToday = useVaultStore((s) => s.hasDroppedToday);
  const savedProfile = useVaultStore((s) => s.userProfile);
  const friendships = useVaultStore((s) => s.friendships);
  const sendFriendRequestTo = useVaultStore((s) => s.sendFriendRequestTo);
  const acceptFriendRequestById = useVaultStore((s) => s.acceptFriendRequestById);
  const removeFriendshipById = useVaultStore((s) => s.removeFriendshipById);
  const [realStats, setRealStats] = useState<UserRealStats | null>(null);
  const [isFounderSession, setIsFounderSession] = useState(false);
  const [isOwnerFriendsModalOpen, setIsOwnerFriendsModalOpen] = useState(false);
  const [friendsSearchQuery, setFriendsSearchQuery] = useState('');
  const [crewSheetTab, setCrewSheetTab] = useState<'all' | 'mutual'>('all');
  const [friendActionConfirm, setFriendActionConfirm] = useState<{
    mode: 'cancel' | 'unfriend';
    friendshipId: string;
    name: string;
    avatar?: string;
  } | null>(null);
  const [peerFriendsList, setPeerFriendsList] = useState<
    Array<{ friendshipId: string; id: string; name: string; handle: string; avatar: string; department: string }>
  >([]);

  const acceptedFriends = useMemo(() => {
    const me = (currentUserId || '').toLowerCase().trim();
    const myHandle = (savedProfile?.username || '').replace(/^@/, '').toLowerCase().trim();
    const seen = new Set<string>();
    const list: Array<{ friendshipId: string; id: string; name: string; handle: string; avatar: string; department: string }> = [];
    for (const f of friendships || []) {
      if (f.status !== 'accepted') continue;
      const reqId = (f.requesterId || '').toLowerCase().trim();
      const reqH = (f.requesterHandle || '').replace(/^@/, '').toLowerCase().trim();
      const isRequesterMe = (me && reqId === me) || (myHandle && reqH === myHandle);
      const id = isRequesterMe ? f.addresseeId : f.requesterId;
      const handle = (isRequesterMe ? f.addresseeHandle : f.requesterHandle) || '';
      const key = (handle.replace(/^@/, '').toLowerCase().trim() || id.toLowerCase().trim());
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({
        friendshipId: f.id,
        id,
        name: (isRequesterMe ? f.addresseeName : f.requesterName) || 'Friend',
        handle,
        avatar: (isRequesterMe ? f.addresseeAvatar : f.requesterAvatar) || '',
        department: (isRequesterMe ? f.addresseeDepartment : f.requesterDepartment) || '',
      });
    }
    return list;
  }, [friendships, currentUserId, savedProfile?.username]);

  useEffect(() => {
    if (!visible || !effectiveIsOwner) {
      setIsFounderSession(false);
      return;
    }
    useVaultStore.getState().refreshFriendships().catch(() => {});
    let mounted = true;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!mounted) return;
        const email = (data?.user?.email || '').trim().toLowerCase();
        const matchesCurrentUser = Boolean(data?.user?.id && data.user.id === currentUserId);
        setIsFounderSession(Boolean(email && APPROVED_ADMIN_EMAILS[email] && matchesCurrentUser));
      })
      .catch(() => {
        if (mounted) setIsFounderSession(false);
      });
    return () => {
      mounted = false;
    };
  }, [visible, effectiveIsOwner, currentUserId]);

  // Profile Identity
  const [name, setName] = useState(profileData?.name || savedProfile?.name || 'Alex Rivera');
  const [username, setUsername] = useState(profileData?.username || savedProfile?.username || 'alexrivera');
  const [discriminator, setDiscriminator] = useState(profileData?.discriminator || savedProfile?.discriminator || '4821');
  const [bioTagline, setBioTagline] = useState(profileData?.bioTagline || savedProfile?.bioTagline || 'Designer & maker');
  const [department, setDepartment] = useState(profileData?.department || savedProfile?.department || "Design & CS '26");
  const [avatarTag, setAvatarTag] = useState(profileData?.avatarTag || savedProfile?.avatarTag || "that's me");
  const [avatarUri, setAvatarUri] = useState(profileData?.avatarUri || (effectiveIsOwner ? savedProfile?.avatarUri : '') || '');

  // Active Resolved Data:
  // When viewing another student (effectiveIsOwner === false), directly derive from profileData!
  // When viewing own profile (effectiveIsOwner === true), use local state.
  const activeName = !effectiveIsOwner ? (profileData?.name || 'Campus Student') : name;
  const activeUsername = !effectiveIsOwner ? (profileData?.username || 'student') : username;
  const activeDiscriminator = !effectiveIsOwner ? (profileData?.discriminator || '7412') : discriminator;
  const activeBio = !effectiveIsOwner ? (profileData?.bioTagline || 'Capturing moments across campus') : bioTagline;
  const activeDepartment = !effectiveIsOwner ? (profileData?.department || "Campus '26") : department;
  const activeAvatarTag = !effectiveIsOwner ? (profileData?.avatarTag || "that's them") : avatarTag;
  const activeAvatarUri = !effectiveIsOwner ? (profileData?.avatarUri || avatarUri) : avatarUri;

  const peerTargetId = (profileData as any)?.id || `user-${String(activeUsername || '').replace(/^@/, '').toLowerCase().trim()}`;
  const peerFriendship = useMemo(() => {
    if (effectiveIsOwner) return null;
    const me = (currentUserId || '').toLowerCase().trim();
    const myHandle = (savedProfile?.username || '').replace(/^@/, '').toLowerCase().trim();
    const targetId = String(peerTargetId || '').toLowerCase().trim();
    const targetHandle = String(activeUsername || '').replace(/^@/, '').toLowerCase().trim();
    const matches = (friendships || []).filter((f) => {
      const reqId = (f.requesterId || '').toLowerCase().trim();
      const addrId = (f.addresseeId || '').toLowerCase().trim();
      const reqH = (f.requesterHandle || '').replace(/^@/, '').toLowerCase().trim();
      const addrH = (f.addresseeHandle || '').replace(/^@/, '').toLowerCase().trim();
      const isReqMe = (me && reqId === me) || (myHandle && reqH === myHandle);
      const isAddrMe = (me && addrId === me) || (myHandle && addrH === myHandle);
      const isReqTarget = (targetId && reqId === targetId) || (targetHandle && reqH === targetHandle);
      const isAddrTarget = (targetId && addrId === targetId) || (targetHandle && addrH === targetHandle);
      return (isReqMe && isAddrTarget) || (isAddrMe && isReqTarget);
    });
    return matches.find((f) => f.status === 'accepted') || matches[0] || null;
  }, [effectiveIsOwner, friendships, currentUserId, savedProfile?.username, peerTargetId, activeUsername]);

  const peerFriendStatus: 'none' | 'outgoing' | 'incoming' | 'friends' = useMemo(() => {
    if (!peerFriendship) return 'none';
    if (peerFriendship.status === 'accepted') return 'friends';
    const me = (currentUserId || '').toLowerCase().trim();
    const myHandle = (savedProfile?.username || '').replace(/^@/, '').toLowerCase().trim();
    const reqId = (peerFriendship.requesterId || '').toLowerCase().trim();
    const reqH = (peerFriendship.requesterHandle || '').replace(/^@/, '').toLowerCase().trim();
    return (me && reqId === me) || (myHandle && reqH === myHandle) ? 'outgoing' : 'incoming';
  }, [peerFriendship, currentUserId, savedProfile?.username]);

  useEffect(() => {
    if (!visible || effectiveIsOwner) {
      setPeerFriendsList([]);
      return;
    }
    let mounted = true;
    const targetId = String(peerTargetId || '').trim();
    const targetHandle = String(activeUsername || '').replace(/^@/, '').trim();
    fetchCampusFriendships(targetId, targetHandle)
      .then((rows) => {
        if (!mounted) return;
        const tIdLower = targetId.toLowerCase();
        const tHLower = targetHandle.toLowerCase();
        const seen = new Set<string>();
        const mapped: Array<{ friendshipId: string; id: string; name: string; handle: string; avatar: string; department: string }> = [];
        for (const f of rows || []) {
          if (f.status !== 'accepted') continue;
          const reqId = (f.requesterId || '').toLowerCase().trim();
          const reqH = (f.requesterHandle || '').replace(/^@/, '').toLowerCase().trim();
          const isReqTarget = (tIdLower && reqId === tIdLower) || (tHLower && reqH === tHLower);
          const id = isReqTarget ? f.addresseeId : f.requesterId;
          const handle = (isReqTarget ? f.addresseeHandle : f.requesterHandle) || '';
          const key = (handle.replace(/^@/, '').toLowerCase().trim() || id.toLowerCase().trim());
          if (!key || seen.has(key)) continue;
          seen.add(key);
          mapped.push({
            friendshipId: f.id,
            id,
            name: (isReqTarget ? f.addresseeName : f.requesterName) || 'Friend',
            handle,
            avatar: (isReqTarget ? f.addresseeAvatar : f.requesterAvatar) || '',
            department: (isReqTarget ? f.addresseeDepartment : f.requesterDepartment) || '',
          });
        }
        setPeerFriendsList(mapped);
      })
      .catch(() => {
        if (mounted) setPeerFriendsList([]);
      });
    return () => {
      mounted = false;
    };
  }, [visible, effectiveIsOwner, peerTargetId, activeUsername]);

  const mutualFriends = useMemo(() => {
    if (effectiveIsOwner) return [];
    const myIds = new Set(acceptedFriends.map((f) => f.id.toLowerCase().trim()).filter(Boolean));
    const myHandles = new Set(
      acceptedFriends.map((f) => f.handle.replace(/^@/, '').toLowerCase().trim()).filter(Boolean)
    );
    return peerFriendsList.filter((pf) => {
      const pId = pf.id.toLowerCase().trim();
      const pH = pf.handle.replace(/^@/, '').toLowerCase().trim();
      return (pId && myIds.has(pId)) || (pH && myHandles.has(pH));
    });
  }, [effectiveIsOwner, acceptedFriends, peerFriendsList]);

  const displayedCrew = effectiveIsOwner ? acceptedFriends : peerFriendsList;

  const handlePeerFriendAction = () => {
    safeHaptics.impactLight();
    if (peerFriendStatus === 'none') {
      sendFriendRequestTo({
        id: peerTargetId,
        handle: activeUsername,
        name: activeName,
        avatar: activeAvatarUri,
        department: activeDepartment,
      });
      showToast(`Friend request sent to ${activeName} ✨`);
    } else if (peerFriendStatus === 'incoming' && peerFriendship) {
      acceptFriendRequestById(peerFriendship.id);
      showToast(`You and ${activeName} are now friends 🤝`);
    } else if (peerFriendStatus === 'outgoing' && peerFriendship) {
      setFriendActionConfirm({
        mode: 'cancel',
        friendshipId: peerFriendship.id,
        name: activeName,
        avatar: activeAvatarUri,
      });
    } else if (peerFriendStatus === 'friends' && peerFriendship) {
      setFriendActionConfirm({
        mode: 'unfriend',
        friendshipId: peerFriendship.id,
        name: activeName,
        avatar: activeAvatarUri,
      });
    }
  };

  const isEshanOwner = useMemo(() => {
    if (!effectiveIsOwner) return false;
    if (isFounderSession) return true;
    const uname = String(savedProfile?.username || username || '')
      .replace(/^@/, '')
      .trim()
      .toLowerCase();
    const dname = String(savedProfile?.name || name || '')
      .trim()
      .toLowerCase();
    return (
      uname === 'eshan' ||
      uname === 'esnan' ||
      uname.startsWith('eshan') ||
      uname.startsWith('esnan') ||
      dname === 'eshan' ||
      dname.startsWith('eshan ')
    );
  }, [effectiveIsOwner, isFounderSession, savedProfile?.username, savedProfile?.name, username, name]);

  // Fetch authentic real-time stats from Supabase whenever the profile opens or target changes
  useEffect(() => {
    if (!visible) return;
    let isMounted = true;
    fetchUserRealStats(
      {
        id: effectiveIsOwner ? currentUserId : (profileData?.id || undefined),
        username: activeUsername,
        name: activeName,
      },
      effectiveIsOwner
    ).then((stats) => {
      if (isMounted && stats) {
        setRealStats(stats);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [visible, effectiveIsOwner, currentUserId, profileData?.id, activeUsername, activeName]);

  const effectiveStreak = realStats
    ? realStats.streakCount
    : !effectiveIsOwner
      ? (profileData?.streakCount ?? 0)
      : (storeStreak ?? streakCount ?? 0);

  const activeHasDroppedToday = realStats
    ? realStats.hasDroppedToday
    : (effectiveIsOwner ? hasDroppedToday : false);

  const effectiveStamps = realStats
    ? realStats.dropsCount
    : !effectiveIsOwner
      ? (profileData?.stampsCount ?? 0)
      : (storeVaultDrops?.length ?? stampsCount ?? 0);

  const effectiveSnaps = realStats
    ? realStats.snapsCount
    : !effectiveIsOwner
      ? (profileData?.snapsCount ?? profileData?.moments?.length ?? 0)
      : (snapsCount ?? 0);

  // Real-time Reactions (Pebble reactions + Quad Scrapbook reactions/sparks + live Vibe boost)
  const baseReactions = useMemo(() => {
    if (realStats) return realStats.reactionsCount;
    if (effectiveIsOwner) {
      // Quick local fallback before Supabase responds
      let localTotal = 0;
      (storePebbleMoments || []).forEach((m) => {
        if (m.reactions) {
          Object.values(m.reactions).forEach((v: any) => {
            localTotal += typeof v === 'number' ? v : (v?.count || 0);
          });
        }
      });
      return localTotal;
    }
    return profileData?.sparksCount ?? 0;
  }, [realStats, effectiveIsOwner, storePebbleMoments, profileData]);

  const activeReactions = baseReactions;

  // Real-time Campus Reach (Total eyes/views across all Pebble drops)
  const effectiveReach = useMemo(() => {
    let totalViews = 0;
    if (realStats) {
      totalViews = realStats.campusReach;
    } else if (effectiveIsOwner) {
      (storePebbleMoments || []).forEach((m) => {
        totalViews += Math.max(m.viewsCount || 0, m.viewers?.length || 0);
      });
    }
    return totalViews >= 1000 ? `${(totalViews / 1000).toFixed(1)}k` : `${totalViews}`;
  }, [realStats, effectiveIsOwner, storePebbleMoments]);

  const handleReactionsInfo = () => {
    safeHaptics.impactLight();
    const drops = realStats?.dropsCount ?? 0;
    const snaps = realStats?.snapsCount ?? 0;
    showToast(`⚡ ${activeReactions} real reactions (${drops} Pebble · ${snaps} Quad)`);
  };

  const handleRerollDiscriminator = () => {
    if (!effectiveIsOwner) return;
    safeHaptics.impactMedium();
    const newTag = Math.floor(1000 + Math.random() * 9000).toString();
    setDiscriminator(newTag);
    showToast(`New Tag: #${newTag} 🎲`);
  };

  // Dynamic Social Links (Discord / Bento style)
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>(() =>
    savedProfile?.socialLinks && savedProfile.socialLinks.length > 0 ? savedProfile.socialLinks : DEFAULT_SOCIAL_LINKS
  );
  const [isSocialSheetOpen, setIsSocialSheetOpen] = useState(false);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [isGearMenuOpen, setIsGearMenuOpen] = useState(false);
  const [isBlockedListOpen, setIsBlockedListOpen] = useState(false);
  const [isStandingOpen, setIsStandingOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackInitialTab, setFeedbackInitialTab] = useState<FeedbackTabKey>('updates');
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [safetyTarget, setSafetyTarget] = useState<SafetyTarget | null>(null);
  const blockedUsers = useVaultStore((s) => s.blockedUsers);
  const unblockUser = useVaultStore((s) => s.unblockUser);
  const accountStatus = useVaultStore((s) => s.accountStatus);
  const standingRisk = useVaultStore((s) => s.standingRisk);
  const underReviewPosts = useVaultStore((s) => s.underReviewPosts);
  const isAccountLocked =
    accountStatus === 'restricted' ||
    accountStatus === 'pending_review' ||
    accountStatus === 'suspended';

  const standingMeta = useMemo(() => {
    if (accountStatus === 'suspended') {
      return {
        label: 'Suspended',
        headline: 'Your account is Suspended',
        subtitle: 'Suspended • Account disabled',
        summary: 'Your account was permanently suspended for violating ble;p community guidelines.',
        color: '#DC2626',
        bg: '#FEF2F2',
        border: '#FECACA',
        icon: 'ban' as const,
        tierIndex: 3,
      };
    }
    if (accountStatus === 'restricted' || accountStatus === 'pending_review') {
      return {
        label: 'Limited',
        headline: 'Your account is Limited',
        subtitle: 'Limited • Identity check in progress',
        summary: 'Posting and profile edits are paused while your campus identity verification is reviewed.',
        color: '#D97706',
        bg: '#FFFBEB',
        border: '#FDE68A',
        icon: 'alert-circle' as const,
        tierIndex: 1,
      };
    }
    if (standingRisk.isAtRisk) {
      return {
        label: 'At Risk',
        headline: 'Your account is At Risk',
        subtitle: 'At risk • Recent safety warning',
        summary:
          standingRisk.reason ||
          'Your account has a recent safety warning. Further violations may result in suspension.',
        color: '#EA580C',
        bg: '#FFF7ED',
        border: '#FED7AA',
        icon: 'warning' as const,
        tierIndex: 2,
      };
    }
    return {
      label: 'All Good',
      headline: 'Your account is All Good',
      subtitle: 'All good • No violations or limits',
      summary:
        'Thanks for keeping ble;p safe! You have full access to Pebble, Scrapbook, and Desk customization.',
      color: '#10B981',
      bg: '#ECFDF5',
      border: '#A7F3D0',
      icon: 'shield-checkmark' as const,
      tierIndex: 0,
    };
  }, [accountStatus, standingRisk]);

  const blockedMatch = useMemo(() => {
    if (effectiveIsOwner) return undefined;
    const cleanHandle = (activeUsername || '').replace(/^@/, '').toLowerCase().trim();
    const targetId = ((profileData as any)?.id || '').toLowerCase().trim();
    return blockedUsers.find(
      (b) =>
        (targetId && b.blockedId.toLowerCase() === targetId) ||
        (cleanHandle && b.blockedHandle === cleanHandle)
    );
  }, [effectiveIsOwner, blockedUsers, activeUsername, profileData]);
  const [selectedPlatform, setSelectedPlatform] = useState<SocialPlatformType>('instagram');
  const [socialInputValue, setSocialInputValue] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Profile Anthem Audio Engine (expo-video + Live Trending & Search)
  const [selectedSong, setSelectedSong] = useState<ProfileSong | null>(() => savedProfile?.anthem || null);
  const activeSocials = !effectiveIsOwner ? ((profileData?.socialLinks as SocialLink[]) || DEFAULT_SOCIAL_LINKS) : socialLinks;
  const activeSong = !effectiveIsOwner ? (profileData?.anthem || null) : selectedSong;
  const [isPlayingSong, setIsPlayingSong] = useState(false);
  const [activeTrendingTab, setActiveTrendingTab] = useState<string>('all');
  const [liveTrendingSongs, setLiveTrendingSongs] = useState<ProfileSong[]>(
    () => GLOBAL_TRENDING_CACHE['all'] || []
  );
  const [isLoadingTrending, setIsLoadingTrending] = useState(false);
  const [onlineResults, setOnlineResults] = useState<ProfileSong[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const player = useVideoPlayer(activeSong?.previewUrl || '', (p) => {
    p.loop = true;
    p.muted = false;
  });

  // Track the currently loaded audio preview URL
  const lastLoadedPreviewUrlRef = useRef<string | null>(activeSong?.previewUrl || null);

  // Keep player synchronized with playing state events
  useEffect(() => {
    if (!player) return;
    const playSub = (player as any).addListener?.('playingChange', (event: any) => {
      const isPlay = event?.isPlaying ?? (player as any).playing;
      setIsPlayingSong(Boolean(isPlay));
    });
    return () => {
      playSub?.remove?.();
    };
  }, [player]);

  // Keep player audio source synchronized when activeSong changes
  useEffect(() => {
    const preview = activeSong?.previewUrl;
    if (preview && preview !== lastLoadedPreviewUrlRef.current) {
      lastLoadedPreviewUrlRef.current = preview;
      try {
        if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
          (player as any).replaceAsync(preview).then(() => {
            try {
              if (activeSong?.startOffset) {
                player.currentTime = activeSong.startOffset;
              }
            } catch { }
          }).catch(() => { });
        } else {
          player.replace(preview);
        }
      } catch { }
    }
  }, [activeSong?.previewUrl, player]);

  // Corner Ambience Theme
  const [theme, setTheme] = useState<CornerTheme>(() => {
    if (!effectiveIsOwner && (profileData as any)?.themeId) {
      return CORNER_THEMES.find((t) => t.id === (profileData as any).themeId) || CORNER_THEMES[0];
    }
    return CORNER_THEMES.find((t) => t.id === savedProfile?.themeId) || CORNER_THEMES[0];
  });

  // Placed Bare iOS Emojis on Desk
  const [placedEmojis, setPlacedEmojis] = useState<PlacedIosEmoji[]>(() => {
    return savedProfile?.placedEmojis && savedProfile.placedEmojis.length > 0
      ? savedProfile.placedEmojis
      : DEFAULT_PLACED_EMOJIS;
  });
  const activeEmojis = !effectiveIsOwner ? ((profileData?.placedEmojis as PlacedIosEmoji[]) || DEFAULT_PLACED_EMOJIS) : placedEmojis;

  // In-Place Customize Mode State (NO STATIC FORM)
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [showCustomizeHint, dismissCustomizeHint] = useOneTimeHint(
    'profile_customize_v1',
    Boolean(visible && effectiveIsOwner && !isCustomizing),
    { delayMs: 650, autoDismissMs: 5000 }
  );
  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [isEditingBubble, setIsEditingBubble] = useState(false);
  const [isStickersOpen, setIsStickersOpen] = useState(false);
  const [isSongSheetOpen, setIsSongSheetOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'all' | 'genz' | 'gear' | 'lifestyle' | 'vibes'>('all');

  // Custom song input state inside song sheet
  const [customSongTitle, setCustomSongTitle] = useState('');
  const [customSongArtist, setCustomSongArtist] = useState('');
  const [songSearchQuery, setSongSearchQuery] = useState('');
  const [auditioningSongKey, setAuditioningSongKey] = useState<string | null>(null);

  // Toast feedback helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  };

  // Synchronize identity & student desk with profileData when viewing another student's profile
  useEffect(() => {
    if (profileData) {
      setName(profileData.name || 'Campus Student');
      setUsername(profileData.username || 'student');
      setDiscriminator(profileData.discriminator || '7412');
      setBioTagline(profileData.bioTagline || 'Capturing moments across campus');
      setDepartment(profileData.department || "Campus '26");
      setAvatarTag(profileData.avatarTag || "that's them");
      setAvatarUri(profileData.avatarUri || '');
      if (profileData.socialLinks && profileData.socialLinks.length > 0) {
        setSocialLinks(profileData.socialLinks as SocialLink[]);
      }
      if ((profileData as any)?.themeId) {
        const matchingTheme = CORNER_THEMES.find((t) => t.id === (profileData as any).themeId);
        if (matchingTheme) setTheme(matchingTheme);
      }
      if (profileData.placedEmojis && profileData.placedEmojis.length > 0) {
        setPlacedEmojis(
          profileData.placedEmojis.map((e) => ({
            ...e,
            rotation: e.rotation ?? 0,
          }))
        );
      }
      if (profileData.anthem) {
        setSelectedSong(profileData.anthem);
        // If previewUrl already exists, immediately load into audio player!
        if (profileData.anthem.previewUrl && profileData.anthem.previewUrl !== lastLoadedPreviewUrlRef.current) {
          lastLoadedPreviewUrlRef.current = profileData.anthem.previewUrl;
          try {
            if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
              (player as any).replaceAsync(profileData.anthem.previewUrl);
            } else {
              player.replace(profileData.anthem.previewUrl);
            }
          } catch { }
        }
        // Dynamically fetch live stream and real album artwork from the internet if missing
        if (profileData.anthem.title && (!profileData.anthem.previewUrl || !profileData.anthem.artworkUrl)) {
          fetchLiveSongFromInternet(profileData.anthem.title, profileData.anthem.artist).then((live) => {
            if (live?.previewUrl && profileData?.anthem) {
              profileData.anthem.previewUrl = live.previewUrl;
              if (live.artworkUrl) {
                profileData.anthem.artworkUrl = live.artworkUrl;
              }
              if (live.previewUrl !== lastLoadedPreviewUrlRef.current) {
                lastLoadedPreviewUrlRef.current = live.previewUrl;
                try {
                  if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
                    (player as any).replaceAsync(live.previewUrl);
                  } else {
                    player.replace(live.previewUrl);
                  }
                } catch { }
              }
            }
          });
        }
      } else {
        setSelectedSong(null);
      }
    } else {
      const currentSaved = useVaultStore.getState().userProfile;
      setName(currentSaved.name);
      setUsername(currentSaved.username);
      setDiscriminator(currentSaved.discriminator);
      setBioTagline(currentSaved.bioTagline);
      setDepartment(currentSaved.department);
      setAvatarTag(currentSaved.avatarTag);
      setAvatarUri(currentSaved.avatarUri);
      if (currentSaved.socialLinks && currentSaved.socialLinks.length > 0) {
        setSocialLinks(currentSaved.socialLinks);
      }
      setSelectedSong(currentSaved.anthem || null);
      if (currentSaved.placedEmojis && currentSaved.placedEmojis.length > 0) {
        setPlacedEmojis(currentSaved.placedEmojis);
      }
      if (currentSaved.themeId) {
        const matchingTheme = CORNER_THEMES.find((t) => t.id === currentSaved.themeId);
        if (matchingTheme) setTheme(matchingTheme);
      }
      if (currentSaved.anthem?.previewUrl && currentSaved.anthem.previewUrl !== lastLoadedPreviewUrlRef.current) {
        lastLoadedPreviewUrlRef.current = currentSaved.anthem.previewUrl;
        try {
          if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
            (player as any).replaceAsync(currentSaved.anthem.previewUrl);
          } else {
            player.replace(currentSaved.anthem.previewUrl);
          }
        } catch { }
      }
    }
    setIsCustomizing(false);
    setIsEditingName(false);
    setIsEditingUsername(false);
    setIsEditingBio(false);
    setIsEditingBubble(false);
  }, [profileData, visible]);

  // Pause anthem song playback when profile is closed or hidden
  useEffect(() => {
    if (!visible) {
      try {
        player.pause();
      } catch { }
      setIsPlayingSong(false);
    }
  }, [visible, player]);

  // Pinned Desk 4-Slot Independent Photo Showcase (stored in profile_pinned_photos)
  const [scrapbookPosts, setScrapbookPosts] = useState<ScrapbookPostItem[]>(
    () => initialScrapbookPosts || []
  );
  const [peerPinnedPhotos, setPeerPinnedPhotos] = useState<ScrapbookPostItem[]>([]);
  const [selectedPostForInspect, setSelectedPostForInspect] = useState<ScrapbookPostItem | null>(null);
  const [isScrapbookManagerOpen, setIsScrapbookManagerOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  // Hydrate Pinned Desk photos from dedicated profile_pinned_photos Supabase table
  useEffect(() => {
    if (!visible) return;
    let isMounted = true;
    if (effectiveIsOwner) {
      setScrapbookPosts([]);
    } else {
      setPeerPinnedPhotos([]);
    }
    fetchProfilePinnedPhotos({
      id: effectiveIsOwner ? currentUserId : (profileData as any)?.id,
      username: activeUsername,
    }).then((rows) => {
      if (!isMounted) return;
      const mapped: ScrapbookPostItem[] = rows.slice(0, MAX_SCRAPBOOK_SNAPS).map((r) => ({
        id: r.id,
        imageUri: r.imageUri,
        aspectRatio: r.aspectRatio,
        rotation: r.rotation,
        caption: r.caption,
        isFeedDrop: false,
      }));
      if (effectiveIsOwner) {
        setScrapbookPosts(mapped);
      } else {
        setPeerPinnedPhotos(mapped);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [visible, effectiveIsOwner, currentUserId, activeUsername]);

  // Pinned desk polaroids: Independent 4-slot user showcase (not related to Pebble or Scrapbook)
  const deskPolaroids = useMemo(() => {
    if (!effectiveIsOwner) {
      return peerPinnedPhotos;
    }

    return scrapbookPosts;
  }, [scrapbookPosts, peerPinnedPhotos, effectiveIsOwner]);

  const handleAddScrapbookSnap = async () => {
    if (scrapbookPosts.length >= MAX_SCRAPBOOK_SNAPS) {
      safeHaptics.impactMedium();
      showToast(`Desk is full (${MAX_SCRAPBOOK_SNAPS}/${MAX_SCRAPBOOK_SNAPS}). Open manager to swap or unpin!`);
      setIsScrapbookManagerOpen(true);
      return;
    }

    try {
      safeHaptics.impactLight();
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.granted) {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: false, // retain native ratio
          quality: 0.9,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          const asset = result.assets[0];
          const rawW = asset.width || 4;
          const rawH = asset.height || 3;
          const ratio = rawW / rawH;

          const rotations = ['-2.5deg', '2deg', '-1.5deg', '2.5deg', '-2deg', '1.8deg'];
          const randomRotation = rotations[Math.floor(Math.random() * rotations.length)];

          const newPost: ScrapbookPostItem = {
            id: `pinned-${currentUserId || 'user'}-${Date.now()}`,
            imageUri: asset.uri,
            aspectRatio: ratio,
            rotation: randomRotation,
          };
          setScrapbookPosts((prev) => [newPost, ...prev].slice(0, MAX_SCRAPBOOK_SNAPS));
          safeHaptics.success();
          showToast(`Pinned photo to desk! (${Math.min(scrapbookPosts.length + 1, MAX_SCRAPBOOK_SNAPS)}/${MAX_SCRAPBOOK_SNAPS}) ✨`);

          // Persist to dedicated profile_pinned_photos table
          saveProfilePinnedPhoto(currentUserId || 'user-alex', {
            id: newPost.id,
            imageUri: newPost.imageUri,
            aspectRatio: newPost.aspectRatio,
            rotation: newPost.rotation || '-1.5deg',
            sortOrder: 0,
          }).then((cloudUri) => {
            if (cloudUri && cloudUri !== newPost.imageUri) {
              setScrapbookPosts((prev) =>
                prev.map((p) => (p.id === newPost.id ? { ...p, imageUri: cloudUri } : p))
              );
            }
          });
          return;
        }
      } else {
        showToast('Photo library access needed');
      }
    } catch {
      showToast('Could not open photos');
    }
  };

  const handleMoveScrapbookPost = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= scrapbookPosts.length) return;
    safeHaptics.impactLight();
    const next = [...scrapbookPosts];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setScrapbookPosts(next);
    updateProfilePinnedPhotoOrder(
      next.map((p, i) => ({ id: p.id, sortOrder: i }))
    ).catch(() => { });
  };

  const handleReplaceScrapbookPhoto = async (id: string) => {
    try {
      safeHaptics.impactLight();
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.granted) {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: false,
          quality: 0.9,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          const asset = result.assets[0];
          const rawW = asset.width || 4;
          const rawH = asset.height || 3;
          const ratio = rawW / rawH;
          const existingIdx = scrapbookPosts.findIndex((p) => p.id === id);
          const existingItem = existingIdx >= 0 ? scrapbookPosts[existingIdx] : undefined;

          setScrapbookPosts((prev) =>
            prev.map((p) =>
              p.id === id
                ? { ...p, imageUri: asset.uri, aspectRatio: ratio }
                : p
            )
          );
          safeHaptics.success();
          showToast('Replaced photo! 📸');

          saveProfilePinnedPhoto(currentUserId || 'user-alex', {
            id,
            imageUri: asset.uri,
            aspectRatio: ratio,
            rotation: existingItem?.rotation || '-1.5deg',
            sortOrder: existingIdx >= 0 ? existingIdx : 0,
          }).then((cloudUri) => {
            if (cloudUri && cloudUri !== asset.uri) {
              setScrapbookPosts((prev) =>
                prev.map((p) => (p.id === id ? { ...p, imageUri: cloudUri } : p))
              );
            }
          });
        }
      }
    } catch {
      showToast('Could not open photos');
    }
  };

  const handleRemoveScrapbookPost = (id: string) => {
    safeHaptics.impactMedium();
    setScrapbookPosts((prev) => prev.filter((p) => p.id !== id));
    if (selectedPostForInspect?.id === id) {
      setSelectedPostForInspect(null);
    }
    deleteProfilePinnedPhoto(id).catch(() => { });
    showToast('Photo removed from desk');
  };

  // Social link handlers
  const handleOpenAddSocial = () => {
    safeHaptics.impactLight();
    const existing = socialLinks.map((s) => s.platform);
    const available = SOCIAL_PLATFORMS.find((p) => !existing.includes(p.id)) || SOCIAL_PLATFORMS[0];
    setSelectedPlatform(available.id);
    setSocialInputValue('');
    setEditingLinkId(null);
    setIsSocialSheetOpen(true);
  };

  const handleOpenEditSocial = (link: SocialLink) => {
    safeHaptics.impactLight();
    setSelectedPlatform(link.platform);
    setSocialInputValue(link.value);
    setEditingLinkId(link.id);
    setIsSocialSheetOpen(true);
  };

  const handleSocialPress = async (link: SocialLink) => {
    safeHaptics.impactLight();
    if (isCustomizing) {
      handleOpenEditSocial(link);
      return;
    }

    const cfg = SOCIAL_PLATFORMS.find((p) => p.id === link.platform);
    if (!cfg) return;

    const raw = (link.value || '').trim();
    if (!raw) return;
    const cleanHandle = raw.replace(/^@+/, '').replace(/^https?:\/\//i, '').trim();

    // If user pasted a full URL/path directly, normalize to https://
    let targetUrl: string | null = null;
    if (/^https?:\/\//i.test(raw)) {
      targetUrl = raw;
    } else if (link.platform === 'instagram') {
      const slug = cleanHandle.replace(/^(www\.)?instagram\.com\//i, '');
      targetUrl = `https://instagram.com/${slug}`;
    } else if (link.platform === 'spotify') {
      if (/^(open\.)?spotify\.com\//i.test(cleanHandle)) {
        targetUrl = `https://${cleanHandle}`;
      } else {
        targetUrl = `https://open.spotify.com/search/${encodeURIComponent(cleanHandle)}`;
      }
    } else if (link.platform === 'twitter') {
      const slug = cleanHandle.replace(/^(www\.)?(twitter|x)\.com\//i, '');
      targetUrl = `https://x.com/${slug}`;
    } else if (link.platform === 'github') {
      const slug = cleanHandle.replace(/^(www\.)?github\.com\//i, '');
      targetUrl = `https://github.com/${slug}`;
    } else if (link.platform === 'youtube') {
      if (/^(www\.)?(youtube\.com|youtu\.be)\//i.test(cleanHandle)) {
        targetUrl = `https://${cleanHandle}`;
      } else {
        targetUrl = `https://youtube.com/@${cleanHandle}`;
      }
    } else if (link.platform === 'linkedin') {
      if (/^(www\.)?linkedin\.com\//i.test(cleanHandle)) {
        targetUrl = `https://${cleanHandle}`;
      } else {
        const slug = cleanHandle.replace(/^in\//i, '');
        targetUrl = `https://linkedin.com/in/${slug}`;
      }
    } else if (link.platform === 'website') {
      targetUrl = `https://${cleanHandle}`;
    } else if (link.platform === 'discord') {
      showToast(`Discord: ${raw}`);
      return;
    }

    if (!targetUrl) {
      showToast(`${cfg.prefix}${cleanHandle} on ${cfg.label}`);
      return;
    }

    try {
      const canOpen = await Linking.canOpenURL(targetUrl);
      if (canOpen) {
        await Linking.openURL(targetUrl);
      } else {
        await Linking.openURL(targetUrl);
      }
    } catch {
      showToast(`Couldn't open ${cfg.label} link`);
    }
  };

  const handleSaveSocialLink = () => {
    const cleanVal = socialInputValue.trim().replace(/^@/, '').replace(/^https?:\/\//, '');
    if (!cleanVal) return;
    safeHaptics.success();

    if (editingLinkId) {
      setSocialLinks((prev) => {
        const next = prev.map((s) =>
          s.id === editingLinkId ? { ...s, platform: selectedPlatform, value: cleanVal } : s
        );
        if (effectiveIsOwner) {
          useVaultStore.getState().setUserProfile({ socialLinks: next });
        }
        return next;
      });
      showToast('Updated link ✨');
    } else {
      const newLink: SocialLink = {
        id: `soc-${Date.now()}`,
        platform: selectedPlatform,
        value: cleanVal,
      };
      setSocialLinks((prev) => {
        const next = [...prev, newLink];
        if (effectiveIsOwner) {
          useVaultStore.getState().setUserProfile({ socialLinks: next });
        }
        return next;
      });
      showToast('Added link to profile ✨');
    }
    setIsSocialSheetOpen(false);
    setEditingLinkId(null);
    setSocialInputValue('');
  };

  const handleRemoveSocialLink = (id: string) => {
    safeHaptics.impactMedium();
    setSocialLinks((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (effectiveIsOwner) {
        useVaultStore.getState().setUserProfile({ socialLinks: next });
      }
      return next;
    });
    setIsSocialSheetOpen(false);
    setEditingLinkId(null);
    setSocialInputValue('');
    showToast('Removed link');
  };

  // Reanimated Canvas Spring Zoom & Vinyl Spin
  const canvasScale = useSharedValue(1);
  const vinylRotation = useSharedValue(0);

  useEffect(() => {
    canvasScale.value = withTiming(isCustomizing ? 0.98 : 1, {
      duration: 320,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
    });
  }, [isCustomizing]);

  const animatedCanvasStyle = useAnimatedStyle(() => ({
    transform: [{ scale: canvasScale.value }],
  }));

  // Smooth Continuous Turntable Spin by Default (Spins faster when playing)
  useEffect(() => {
    cancelAnimation(vinylRotation);
    vinylRotation.value = withRepeat(
      withTiming(vinylRotation.value + 360, {
        duration: isPlayingSong ? 2600 : 7200,
        easing: Easing.linear,
      }),
      -1,
      false
    );
  }, [isPlayingSong]);

  const animatedVinylStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${vinylRotation.value % 360}deg` }],
  }));

  // Reanimated "That's Me" Pill Wiggle Animation
  const pillRotation = useSharedValue(-8.5);
  const pillScale = useSharedValue(1);

  const handlePillPress = () => {
    safeHaptics.impactLight();

    // Playful snappy spring wiggle sequence (matches Pinterest sticker pin interaction)
    pillScale.value = withSequence(
      withTiming(1.14, { duration: 80 }),
      withTiming(1, { duration: 150 })
    );

    pillRotation.value = withSequence(
      withTiming(-18, { duration: 55 }),
      withTiming(-1, { duration: 65 }),
      withTiming(-15, { duration: 60 }),
      withTiming(-4, { duration: 60 }),
      withTiming(-8.5, { duration: 75 })
    );

    if (isCustomizing) {
      setIsEditingBubble(true);
    }
  };

  const animatedPillStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${pillRotation.value}deg` },
      { scale: pillScale.value },
    ],
  }));

  // Toggle Song Playback (from Vinyl Disc Emoji or Desk Anthem Pill)
  const handleToggleSong = async () => {
    safeHaptics.impactLight();

    const targetSong = activeSong;
    // If no anthem is attached yet: strictly do NOT play anything!
    if (!targetSong) {
      showToast(effectiveIsOwner ? 'No song added to your profile 💿' : 'No song attached to this profile');
      return;
    }

    if (isPlayingSong) {
      try {
        player.pause();
      } catch { }
      setIsPlayingSong(false);
    } else {
      try {
        let streamUrl = targetSong.previewUrl;

        // Dynamically fetch live stream and artwork from internet if not yet resolved
        if (!streamUrl || !streamUrl.startsWith('https://')) {
          showToast('Streaming live track ♫...');
          const live = await fetchLiveSongFromInternet(targetSong.title, targetSong.artist);
          if (live?.previewUrl) {
            streamUrl = live.previewUrl;
            targetSong.previewUrl = live.previewUrl;
            if (live.artworkUrl) {
              targetSong.artworkUrl = live.artworkUrl;
            }
          }
        }

        if (streamUrl) {
          if (streamUrl !== lastLoadedPreviewUrlRef.current) {
            lastLoadedPreviewUrlRef.current = streamUrl;
            if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
              await (player as any).replaceAsync(streamUrl);
            } else {
              player.replace(streamUrl);
            }
          }
        }

        try {
          player.muted = false;
          player.loop = true;
        } catch { }

        try {
          if (typeof targetSong.startOffset === 'number' && targetSong.startOffset > 0) {
            player.currentTime = targetSong.startOffset;
          }
        } catch { }

        player.play();
        setIsPlayingSong(true);
        showToast(`♫ ${targetSong.title} · ${targetSong.artist}`);
      } catch (err) {
        console.warn('Playback interrupted, querying live stream directly from internet...', err);
        try {
          const live = await fetchLiveSongFromInternet(targetSong.title, targetSong.artist);
          if (live?.previewUrl) {
            targetSong.previewUrl = live.previewUrl;
            if (live.artworkUrl) targetSong.artworkUrl = live.artworkUrl;
            lastLoadedPreviewUrlRef.current = live.previewUrl;
            if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
              await (player as any).replaceAsync(live.previewUrl);
            } else {
              player.replace(live.previewUrl);
            }
            player.muted = false;
            player.play();
            setIsPlayingSong(true);
            showToast(`♫ ${targetSong.title} · ${targetSong.artist}`);
            return;
          }
        } catch (retryErr) {
          console.error('Final live playback attempt failed:', retryErr);
        }
        setIsPlayingSong(false);
        showToast('Could not stream audio');
      }
    }
  };

  // Remove Anthem from Profile (Zero-Pressure / Clean Desk)
  const handleRemoveAnthem = () => {
    safeHaptics.impactMedium();
    try {
      player.pause();
    } catch { }
    setIsPlayingSong(false);
    setSelectedSong(null);
    if (effectiveIsOwner) {
      useVaultStore.getState().setUserAnthem(null);
    }
    showToast('Anthem removed from desk ✨');
  };

  // Select and equip track directly (resolves stream dynamically from internet)
  const handleSelectSong = async (song: ProfileSong) => {
    safeHaptics.impactLight();
    const durSec = 30;
    const clipDur = 15;
    const hookStart = song.hookStartTime ?? 0;
    const offset = song.startOffset !== undefined && song.startOffset >= 0 ? song.startOffset : hookStart;

    let previewUrl = song.previewUrl;
    let artworkUrl = song.artworkUrl;

    if (!previewUrl && song.title) {
      showToast('Finding live track on the web ♫...');
      const live = await fetchLiveSongFromInternet(song.title, song.artist === 'Custom Pick' ? '' : song.artist);
      if (live?.previewUrl) {
        previewUrl = live.previewUrl;
        if (live.artworkUrl) artworkUrl = live.artworkUrl;
      }
    }

    const songWithOffset: ProfileSong = {
      ...song,
      artworkUrl,
      previewUrl,
      startOffset: offset,
      clipDuration: clipDur,
      duration: durSec,
      hookStartTime: hookStart,
    };
    setSelectedSong(songWithOffset);
    if (effectiveIsOwner) {
      useVaultStore.getState().setUserAnthem(songWithOffset);
    }
    lastLoadedPreviewUrlRef.current = previewUrl || null;
    setIsSongSheetOpen(false);
    try {
      if (previewUrl) {
        if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
          await (player as any).replaceAsync(previewUrl);
        } else {
          player.replace(previewUrl);
        }
        try {
          player.currentTime = offset;
        } catch { }
        player.muted = false;
        player.play();
        setIsPlayingSong(true);
        showToast(`Anthem: ${song.title} ♫`);
      }
    } catch {
      setIsPlayingSong(true);
    }
  };

  const handleNextTrack = () => {
    safeHaptics.impactLight();
    const songs = liveTrendingSongs.length > 0 ? liveTrendingSongs : GLOBAL_TRENDING_CACHE['all'] || [];
    if (songs.length === 0) {
      setIsSongSheetOpen(true);
      return;
    }
    const currentKey = getSongKey(selectedSong);
    const curIdx = songs.findIndex((s) => getSongKey(s) === currentKey);
    const nextIdx = (curIdx + 1) % songs.length;
    handleSelectSong(songs[nextIdx]);
  };

  const handlePrevTrack = () => {
    safeHaptics.impactLight();
    try {
      if (player && typeof player.currentTime === 'number' && player.currentTime > 2) {
        player.currentTime = 0;
        player.play();
        return;
      }
    } catch { }
    const songs = liveTrendingSongs.length > 0 ? liveTrendingSongs : GLOBAL_TRENDING_CACHE['all'] || [];
    if (songs.length === 0) return;
    const currentKey = getSongKey(selectedSong);
    const curIdx = songs.findIndex((s) => getSongKey(s) === currentKey);
    const prevIdx = (curIdx - 1 + songs.length) % songs.length;
    handleSelectSong(songs[prevIdx]);
  };

  // --- INSTAGRAM-STYLE 2-TAP SONG PICKER ---
  // Tap 1: Play preview with || indicator on the row
  // Tap 2 (tapped again while playing): Equip track and open Bit Waves trimmer!
  const handleSongRowTap = async (song: ProfileSong) => {
    const songKey = getSongKey(song);
    const isThisSongPlaying = auditioningSongKey === songKey && isPlayingSong;

    if (!isThisSongPlaying) {
      // Tap 1: Start playing preview in-place
      safeHaptics.selection();
      setAuditioningSongKey(songKey);
      try {
        if (song.previewUrl) {
          if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
            await (player as any).replaceAsync(song.previewUrl);
          } else {
            player.replace(song.previewUrl);
          }
          const offset = song.startOffset || 0;
          if (offset > 0) {
            try { player.currentTime = offset; } catch { }
          }
          player.muted = false;
          player.play();
          setIsPlayingSong(true);
        }
      } catch {
        setIsPlayingSong(true);
      }
    } else {
      // Tap 2: Tapped again while playing -> Equip & Open Bit Waves!
      handleEquipSongAndOpenBitWaves(song);
    }
  };

  const handleEquipSongAndOpenBitWaves = async (song: ProfileSong) => {
    safeHaptics.impactMedium();
    const durSec = 30;
    const clipDur = 15;
    const hookStart = song.hookStartTime ?? 0;
    const offset = song.startOffset !== undefined && song.startOffset >= 0 ? song.startOffset : hookStart;
    const songWithOffset: ProfileSong = {
      ...song,
      startOffset: offset,
      clipDuration: clipDur,
      duration: durSec,
      hookStartTime: hookStart,
    };
    setSelectedSong(songWithOffset);
    if (effectiveIsOwner) {
      useVaultStore.getState().setUserAnthem(songWithOffset);
    }
    lastLoadedPreviewUrlRef.current = song.previewUrl || null;
    setIsSongSheetOpen(false); // Closes song sheet -> Profile Anthem Drawer with Bit Waves is shown!
    showToast(`Anthem: ${song.title} ♫`);

    if (song.previewUrl) {
      try {
        if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
          await (player as any).replaceAsync(song.previewUrl);
        } else {
          player.replace(song.previewUrl);
        }
        player.currentTime = offset;
        player.muted = false;
        player.play();
        setIsPlayingSong(true);
      } catch { }
    }
  };

  const handleToggleAuditionPlay = (song: ProfileSong) => {
    safeHaptics.impactLight();
    const songKey = getSongKey(song);
    if (auditioningSongKey === songKey && isPlayingSong) {
      try { player.pause(); } catch { }
      setIsPlayingSong(false);
    } else {
      handleSongRowTap(song);
    }
  };

  // Preview track inside modal without closing
  const handlePreviewSongInSheet = async (song: ProfileSong) => {
    safeHaptics.impactLight();
    const songKey = getSongKey(song);
    const selectedKey = getSongKey(selectedSong);
    if (selectedKey === songKey && isPlayingSong) {
      try {
        player.pause();
      } catch { }
      setIsPlayingSong(false);
    } else {
      const offset = song.startOffset || 0;
      const songWithOffset: ProfileSong = { ...song, startOffset: offset };
      setSelectedSong(songWithOffset);
      try {
        if (song.previewUrl) {
          if ('replaceAsync' in player && typeof (player as any).replaceAsync === 'function') {
            await (player as any).replaceAsync(song.previewUrl);
          } else {
            player.replace(song.previewUrl);
          }
          if (offset > 0) {
            try {
              player.currentTime = offset;
            } catch { }
            setTimeout(() => {
              try {
                if (player.currentTime < offset - 0.5) {
                  player.currentTime = offset;
                }
              } catch { }
            }, 80);
          }
          player.muted = false;
          player.play();
          setIsPlayingSong(true);
        }
      } catch {
        setIsPlayingSong(true);
      }
    }
  };

  useEffect(() => {
    if (!visible && player) {
      try {
        player.pause();
      } catch { }
      setIsPlayingSong(false);
    }
  }, [visible, player]);

  // Online iTunes search with debouncing
  const handleSearchSongQuery = (query: string) => {
    setSongSearchQuery(query);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    if (!query.trim()) {
      setOnlineResults([]);
      setIsSearchingOnline(false);
      return;
    }

    setIsSearchingOnline(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const resp = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(query.trim())}&entity=song&limit=10`
        );
        if (resp.ok) {
          const data = await resp.json();
          if (data.results && Array.isArray(data.results)) {
            const formatted: ProfileSong[] = data.results.map((item: any, idx: number) => {
              const uniqueId = item.trackId
                ? `search-${item.trackId}`
                : `search-${idx}-${item.collectionId || 'c'}-${encodeURIComponent(item.previewUrl || item.trackName || String(idx))}`;
              return {
                id: uniqueId,
                title: item.trackName,
                artist: item.artistName,
                vibe: item.primaryGenreName || 'Apple Music',
                artworkUrl: item.artworkUrl100?.replace('100x100', '300x300') || item.artworkUrl60,
                previewUrl: item.previewUrl,
                coverColor: theme.accent,
                iconEmoji: '🎵',
                startOffset: 0,
                duration: 30,
                clipDuration: 15,
                hookStartTime: 0,
              };
            });
            setOnlineResults(formatted);
          }
        }
      } catch {
        // network fallback
      } finally {
        setIsSearchingOnline(false);
      }
    }, 350);
  };

  // Fetch real-time live trending charts from Apple Music RSS / Search API
  const fetchLiveTrendingSongs = useCallback(async (tab: string) => {
    // If already in memory cache, show instantly with 0ms delay and no flash
    if (GLOBAL_TRENDING_CACHE[tab] && GLOBAL_TRENDING_CACHE[tab].length > 0) {
      setLiveTrendingSongs(GLOBAL_TRENDING_CACHE[tab]);
      setIsLoadingTrending(false);
    } else {
      setIsLoadingTrending(true);
    }

    try {
      if (tab === 'all') {
        const res = await fetch('https://itunes.apple.com/us/rss/topsongs/limit=25/json');
        if (res.ok) {
          const data = await res.json();
          const entries = data.feed?.entry || [];
          if (entries.length > 0) {
            const formatted: ProfileSong[] = entries.map((e: any, idx: number) => {
              const audioLink =
                e.link?.find((l: any) => l.attributes?.type?.includes('audio'))?.attributes?.href ||
                e.link?.[1]?.attributes?.href;
              const artwork =
                e['im:image']?.[2]?.label || e['im:image']?.[1]?.label || e['im:image']?.[0]?.label;
              const trackTitle = e['im:name']?.label || 'Unknown Track';
              const artistName = e['im:artist']?.label || 'Unknown Artist';
              return {
                id: `top-${idx}-${e.id?.attributes?.['im:id'] || idx}`,
                title: trackTitle,
                artist: artistName,
                vibe: e.category?.attributes?.label || 'Top Trending Chart',
                category: 'trending',
                artworkUrl: artwork ? artwork.replace('170x170', '300x300') : undefined,
                previewUrl: audioLink,
                coverColor: theme.accent,
                iconEmoji: '🔥',
                startOffset: 0,
                duration: 30,
                clipDuration: 15,
                hookStartTime: 0,
              };
            });
            GLOBAL_TRENDING_CACHE['all'] = formatted;
            setLiveTrendingSongs(formatted);
            return;
          }
        }
      } else {
        const tabQueries: Record<string, string> = {
          hits: 'top+charts+billboard',
          pop: 'pop+hits+chart',
          rnb: 'rnb+soul+hits',
          indie: 'indie+bedroom+pop+lofi',
        };
        const query = tabQueries[tab] || 'trending+hits';
        const res = await fetch(`https://itunes.apple.com/search?term=${query}&entity=song&limit=25`);
        if (res.ok) {
          const data = await res.json();
          if (data.results && Array.isArray(data.results) && data.results.length > 0) {
            const formatted: ProfileSong[] = data.results.map((item: any) => {
              return {
                id: `item-${item.trackId}`,
                title: item.trackName,
                artist: item.artistName,
                vibe: item.primaryGenreName || 'Apple Music',
                category: tab as any,
                artworkUrl: item.artworkUrl100?.replace('100x100', '300x300') || item.artworkUrl60,
                previewUrl: item.previewUrl,
                coverColor: theme.accent,
                iconEmoji: '🎵',
                startOffset: 0,
                duration: 30,
                clipDuration: 15,
                hookStartTime: 0,
              };
            });
            GLOBAL_TRENDING_CACHE[tab] = formatted;
            setLiveTrendingSongs(formatted);
            return;
          }
        }
      }
    } catch {
      // Retain existing cache
    } finally {
      setIsLoadingTrending(false);
    }
  }, [theme.accent]);

  useEffect(() => {
    if (isSongSheetOpen) {
      fetchLiveTrendingSongs(activeTrendingTab);
    }
  }, [isSongSheetOpen, activeTrendingTab, fetchLiveTrendingSongs]);

  // Tap Item Interaction
  const handleTapEmoji = (item: PlacedIosEmoji) => {
    if (item.emojiId === 'vinyl' || item.char === '💿') {
      handleToggleSong();
    } else if (item.emojiId === 'discoball' || item.char === '🪩') {
      showToast('🪩 Disco mode ✨');
    } else {
      safeHaptics.selection();
    }
  };

  // Update Coordinates
  const handleUpdateEmojiPosition = (id: string, x: number, y: number) => {
    if (!id) return;
    setPlacedEmojis((prev) => {
      const next = prev.map((it) => (it.id === id || it.emojiId === id ? { ...it, x, y } : it));
      return next;
    });
    if (effectiveIsOwner) {
      try {
        const current = useVaultStore.getState().userProfile.placedEmojis || [];
        const next = current.map((it: any) => (it.id === id || it.emojiId === id ? { ...it, x, y } : it));
        useVaultStore.getState().setUserProfile({ placedEmojis: next });
      } catch { }
    }
  };

  // Remove Item
  const handleRemoveEmoji = (id: string) => {
    if (!id) return;
    try {
      safeHaptics.impactMedium();
    } catch { }
    setPlacedEmojis((prev) => {
      const next = prev.filter((it) => it.id !== id && it.emojiId !== id);
      return next;
    });
    if (effectiveIsOwner) {
      try {
        const current = useVaultStore.getState().userProfile.placedEmojis || [];
        const next = current.filter((it: any) => it.id !== id && it.emojiId !== id);
        useVaultStore.getState().setUserProfile({ placedEmojis: next });
      } catch (err) {
        console.warn('Error saving emoji removal:', err);
      }
    }
    showToast('Sticker removed');
  };

  // Add iOS Emoji to Desk
  const handleAddEmoji = (preset: IosEmojiData) => {
    try {
      safeHaptics.impactLight();
    } catch { }

    const seed = (placedEmojis.length * 43) % 60;
    const spawnX = Math.max(10, Math.min(STAGE_WIDTH - preset.width - 10, 20 + seed * 3.4));
    const spawnY = Math.max(10, Math.min(STAGE_HEIGHT - preset.height - 10, 20 + (seed % 40) * 4));

    const newItem: PlacedIosEmoji = {
      id: `item-${preset.id}-${Date.now()}`,
      emojiId: preset.id,
      title: preset.name,
      char: preset.char,
      code: preset.code,
      x: spawnX,
      y: spawnY,
      rotation: preset.defaultRotation || (Math.random() * 16 - 8),
      size: preset.width,
    };

    setPlacedEmojis((prev) => [...prev, newItem]);
    if (effectiveIsOwner) {
      try {
        const current = useVaultStore.getState().userProfile.placedEmojis || [];
        useVaultStore.getState().setUserProfile({ placedEmojis: [...current, newItem] });
      } catch { }
    }
    showToast(`Added ${preset.char}`);
  };

  // Reset to Default Layout
  const handleResetDesk = () => {
    safeHaptics.success();
    setPlacedEmojis(DEFAULT_PLACED_EMOJIS);
    if (effectiveIsOwner) {
      useVaultStore.getState().setUserProfile({ placedEmojis: DEFAULT_PLACED_EMOJIS });
    }
  };

  // Enter/Exit Customize Mode
  const handleToggleCustomize = () => {
    if (!effectiveIsOwner) return;
    if (isAccountLocked) {
      setIsCustomizing(false);
      showToast('Customization disabled while account is restricted or suspended.');
      return;
    }
    if (!isCustomizing) {
      safeHaptics.impactMedium();
      setIsCustomizing(true);
      showToast('Customizing corner ✨');
    } else {
      safeHaptics.success();
      setIsCustomizing(false);
      setIsEditingName(false);
      setIsEditingUsername(false);
      setIsEditingBio(false);
      setIsEditingBubble(false);
      setIsStickersOpen(false);
      setIsSongSheetOpen(false);
      setIsSocialSheetOpen(false);
      useVaultStore.getState().setUserProfile({
        name,
        username,
        discriminator,
        bioTagline,
        department,
        avatarTag,
        avatarUri,
        socialLinks,
        placedEmojis,
        themeId: theme.id,
        anthem: selectedSong,
      });
      showToast('Changes saved ✨');
    }
  };

  // Pick / Cycle Avatar Photo
  // Pick Avatar Photo from Camera Roll
  const handlePickAvatar = async () => {
    try {
      safeHaptics.impactLight();
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Please allow camera roll access to change your profile photo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (result.canceled || !result.assets || !result.assets[0]?.uri) {
        // User dismissed or cancelled: keep existing avatar intact!
        return;
      }
      const pickedUri = result.assets[0].uri;
      setAvatarUri(pickedUri);
      if (effectiveIsOwner) {
        showToast('Uploading profile photo...');
        const cloudUrl = await uploadMediaToSupabase(pickedUri, 'avatars');
        if (cloudUrl) {
          setAvatarUri(cloudUrl);
          useVaultStore.getState().setUserProfile({ avatarUri: cloudUrl });
          showToast('Profile photo saved!');
        } else {
          showToast('Upload failed — check connection and try again.');
        }
      }
    } catch (err) {
      console.warn('Error picking avatar:', err);
    }
  };

  if (!visible) return null;

  const isDark = theme.id === 'midnight';

  const filteredPresets = IOS_EMOJI_PRESETS.filter((p) => {
    if (activeCategory === 'all') return true;
    return p.category === activeCategory;
  });

  const displaySongs =
    songSearchQuery.trim().length > 0 && onlineResults.length > 0
      ? onlineResults
      : liveTrendingSongs.filter((s) => {
        if (!songSearchQuery.trim()) return true;
        return (
          s.title.toLowerCase().includes(songSearchQuery.toLowerCase()) ||
          s.artist.toLowerCase().includes(songSearchQuery.toLowerCase()) ||
          (s.vibe && s.vibe.toLowerCase().includes(songSearchQuery.toLowerCase()))
        );
      });

  const dismissX = useRef(new RNAnimated.Value(0)).current;
  const dismissY = useRef(new RNAnimated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      dismissX.setValue(0);
      dismissY.setValue(0);
    }
  }, [visible, dismissX, dismissY]);

  const headerDragDownPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, g) =>
        g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onMoveShouldSetPanResponder: (_evt, g) =>
        g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_evt, g) => {
        if (g.dy > 0) {
          dismissY.setValue(g.dy);
        }
      },
      onPanResponderRelease: (_evt, g) => {
        if (g.dy > 45 || g.vy > 0.3) {
          safeHaptics.impactLight();
          RNAnimated.timing(dismissY, {
            toValue: Dimensions.get('window').height,
            duration: 160,
            useNativeDriver: true,
          }).start(() => onCloseRef.current());
        } else {
          RNAnimated.spring(dismissY, {
            toValue: 0,
            damping: 22,
            stiffness: 280,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        RNAnimated.spring(dismissY, {
          toValue: 0,
          damping: 22,
          stiffness: 280,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  const leftEdgeBackPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, g) =>
        g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.15,
      onMoveShouldSetPanResponder: (_evt, g) =>
        g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.15,
      onPanResponderMove: (_evt, g) => {
        if (g.dx > 0) {
          dismissX.setValue(g.dx);
        }
      },
      onPanResponderRelease: (_evt, g) => {
        if (g.dx > 55 || g.vx > 0.35) {
          safeHaptics.impactLight();
          RNAnimated.timing(dismissX, {
            toValue: Dimensions.get('window').width,
            duration: 160,
            useNativeDriver: true,
          }).start(() => onCloseRef.current());
        } else {
          RNAnimated.spring(dismissX, {
            toValue: 0,
            damping: 22,
            stiffness: 280,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        RNAnimated.spring(dismissX, {
          toValue: 0,
          damping: 22,
          stiffness: 280,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  const backdropOpacity = dismissY.interpolate({
    inputRange: [0, Dimensions.get('window').height * 0.6],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  return (
    <Modal visible={visible} animationType="slide" transparent={true} statusBarTranslucent onRequestClose={onClose}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <RNAnimated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: 'rgba(15, 15, 18, 0.28)',
            opacity: backdropOpacity,
          },
        ]}
      />
      <RNAnimated.View
        style={[
          styles.rootContainer,
          {
            backgroundColor: theme.bg,
            paddingTop: insets.top,
            transform: [{ translateX: dismissX }, { translateY: dismissY }],
          },
        ]}
      >
        {/* Left-edge iOS/Instagram swipe back strip */}
        <View
          {...leftEdgeBackPan.panHandlers}
          style={{
            position: 'absolute',
            top: insets.top + 56,
            bottom: 0,
            left: 0,
            width: 36,
            zIndex: 120,
          }}
        />

        {/* Hidden Audio Player VideoView Surface (Enables Native Audio Streaming on Android/iOS) */}
        <VideoView
          player={player}
          style={styles.hiddenAudioVideoView}
          nativeControls={false}
        />

        {/* Top Sheet Drag Handle Bar + Header (swipe down from top to close any profile) */}
        <View collapsable={false} {...headerDragDownPan.panHandlers} style={{ zIndex: 20 }}>
          <View style={styles.sheetDragHandleWrap}>
            <View
              style={[
                styles.sheetDragHandle,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.24)'
                    : 'rgba(24, 24, 27, 0.16)',
                },
              ]}
            />
          </View>
          <View style={styles.topBar}>
            {/* Left spacer keeps corner title perfectly centered */}
            <View style={{ width: 38, height: 38 }} />

          {/* Center: Perfectly Centered Corner Title */}
          <View style={styles.cornerTitleWrapper} pointerEvents="none">
            <Text style={[styles.cornerTitleSpark, { color: theme.accent }]}>✦</Text>
            <Text style={[styles.cornerTitleText, { color: theme.textSecondary }]}>
              {isCustomizing
                ? 'CUSTOMIZING CORNER'
                : effectiveIsOwner
                  ? 'WELCOME TO MY CORNER'
                  : `${activeName.toUpperCase()}'S CORNER`}
            </Text>
            <Text style={[styles.cornerTitleSpark, { color: theme.accent }]}>✦</Text>
          </View>

          {/* Right: Gear Settings (or Done when customizing) for Owner, ••• Safety menu for Visitor */}
          {effectiveIsOwner ? (
            <View style={{ position: 'relative' }}>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  dismissCustomizeHint();
                  if (isCustomizing) {
                    handleToggleCustomize();
                  } else {
                    safeHaptics.impactLight();
                    setIsGearMenuOpen(true);
                  }
                }}
                style={[
                  styles.circleActionBtn,
                  {
                    backgroundColor: isCustomizing ? theme.accent : theme.cardBg,
                    borderColor: isCustomizing ? theme.accent : theme.borderColor,
                  },
                ]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel={isCustomizing ? 'Finish customizing' : 'Profile settings'}
              >
                <Ionicons
                  name={isCustomizing ? 'checkmark' : 'settings-outline'}
                  size={18}
                  color={isCustomizing ? '#FFFFFF' : theme.textPrimary}
                />
              </TouchableOpacity>
              <MicroHintPill
                visible={showCustomizeHint}
                text="Tap to customize your desk"
                icon="sparkles"
                arrow="top-right"
                onDismiss={dismissCustomizeHint}
                style={{
                  position: 'absolute',
                  top: 44,
                  right: -4,
                  alignItems: 'flex-end',
                }}
              />
            </View>
          ) : (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                safeHaptics.impactLight();
                const cleanHandle = (activeUsername || 'student').replace(/^@/, '');
                setSafetyTarget({
                  targetType: 'profile',
                  targetId: (profileData as any)?.id || cleanHandle,
                  authorId: (profileData as any)?.id || cleanHandle,
                  authorHandle: cleanHandle,
                  authorName: activeName || cleanHandle,
                  authorAvatar: activeAvatarUri,
                });
              }}
              style={[
                styles.circleActionBtn,
                { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
              ]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel="Report or block profile"
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={theme.textPrimary} />
            </TouchableOpacity>
          )}
          </View>
        </View>

        {!effectiveIsOwner && blockedMatch ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 }}>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                backgroundColor: theme.cardBg,
                borderWidth: 1.5,
                borderColor: theme.borderColor,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <Ionicons name="ban-outline" size={28} color={theme.textSecondary} />
            </View>
            <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary, marginBottom: 6 }}>
              You blocked @{blockedMatch.blockedHandle || activeUsername}
            </Text>
            <Text style={{ fontSize: 13.5, color: theme.textSecondary, textAlign: 'center', lineHeight: 20, marginBottom: 20 }}>
              Their Pebble moments, Scrapbook pins, and Profile Desk are hidden from your feed.
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                safeHaptics.impactLight();
                unblockUser(blockedMatch.blockedId);
                showToast(`Unblocked @${blockedMatch.blockedHandle || activeUsername}`);
              }}
              style={{
                paddingHorizontal: 24,
                paddingVertical: 12,
                borderRadius: 24,
                backgroundColor: theme.accent,
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' }}>
                Unblock @{blockedMatch.blockedHandle || activeUsername}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView
            scrollEnabled={scrollEnabled}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: insets.bottom + (isCustomizing ? 140 : 48) },
            ]}
          >
            {/* ============================================================ */}
            {/* 1. SEAMLESS CORNER CANVAS (Draggable Emojis & Avatar)        */}
            {/* ============================================================ */}
            <TouchableOpacity
              activeOpacity={1}
              onLongPress={!isCustomizing && effectiveIsOwner && !isAccountLocked ? handleToggleCustomize : undefined}
              delayLongPress={320}
              style={styles.deskStageWrapper}
            >
              {/* Guide hint when in customize mode */}
              {isCustomizing && (
                <View style={styles.decoratingGuideRow}>
                  <Ionicons name="move-outline" size={12} color={theme.textSecondary} />
                  <Text style={[styles.decoratingGuideText, { color: theme.textSecondary }]}>
                    Drag emojis · Tap props or name to edit
                  </Text>
                </View>
              )}

              <Animated.View
                style={[
                  styles.cornerCanvasStage,
                  animatedCanvasStyle,
                  isCustomizing && [
                    styles.cornerCanvasStageCustomizing,
                    { borderColor: theme.borderColor },
                  ],
                ]}
              >
                {/* ============================================================ */}
                {/* ANCHORED DESK CENTERPIECE (Avatar, Tilted Pill, Name, Handle, Socials) */}
                {/* Fixed in place: user cannot move this centerpiece!           */}
                {/* ============================================================ */}
                <View style={styles.anchoredCenterpiece} pointerEvents="box-none">
                  {/* 1. Squircle Avatar + Tilted Olive Pill */}
                  <View style={styles.avatarCardCenter}>
                    <TouchableOpacity
                      activeOpacity={isCustomizing ? 0.75 : 1}
                      onPress={isCustomizing ? handlePickAvatar : undefined}
                      style={[
                        styles.avatarFrame,
                        { borderColor: isDark ? theme.cardBg : '#FFFFFF' },
                      ]}
                    >
                      <Image source={{ uri: activeAvatarUri }} style={styles.avatarPhoto} />
                      {isCustomizing && (
                        <View style={styles.avatarEditCameraBadge}>
                          <Ionicons name="camera" size={13} color="#FFFFFF" />
                        </View>
                      )}
                    </TouchableOpacity>

                    {/* Tilted "that's me" / "that's them" Capsule Pill with Retro Pixel Cursor & Playful Wiggle */}
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={handlePillPress}
                      style={styles.tiltedPillAnchor}
                    >
                      <Animated.View style={animatedPillStyle}>
                        <View style={styles.tiltedPillCapsule}>
                          {isEditingBubble ? (
                            <View style={styles.inlineBubbleEditRow}>
                              <TextInput
                                value={avatarTag}
                                onChangeText={setAvatarTag}
                                onBlur={() => setIsEditingBubble(false)}
                                onSubmitEditing={() => setIsEditingBubble(false)}
                                autoFocus
                                maxLength={22}
                                placeholder="that's me"
                                placeholderTextColor="rgba(255,255,255,0.7)"
                                style={styles.tiltedPillInput}
                              />
                              <TouchableOpacity onPress={() => setIsEditingBubble(false)}>
                                <Ionicons name="checkmark-circle" size={13} color="#FFFFFF" />
                              </TouchableOpacity>
                            </View>
                          ) : (
                            <View style={styles.tiltedPillContent}>
                              <Text style={styles.tiltedPillText}>{activeAvatarTag}</Text>
                              {isCustomizing && (
                                <Ionicons name="pencil" size={10.5} color="#FFF7D2" style={{ marginLeft: 4 }} />
                              )}
                            </View>
                          )}
                        </View>

                        {/* Retro Pixel Pointer Arrow */}
                        <View style={styles.retroCursorWrap} pointerEvents="none">
                          <PixelCursor size={18} />
                        </View>
                      </Animated.View>
                    </TouchableOpacity>
                  </View>

                  {/* 2. "Hi, I'm {activeName}" Inside the Canvas */}
                  <View style={styles.canvasNameBlockWrap}>
                    {isEditingName ? (
                      <View style={styles.inlineNameEditBox}>
                        <Text style={[styles.profileTitle, { color: theme.textPrimary }]}>Hi, I'm </Text>
                        <TextInput
                          value={name}
                          onChangeText={setName}
                          onBlur={() => setIsEditingName(false)}
                          onSubmitEditing={() => setIsEditingName(false)}
                          autoFocus
                          style={[
                            styles.inlineNameInput,
                            {
                              color: theme.textPrimary,
                              borderBottomColor: theme.accent,
                            },
                          ]}
                        />
                        <TouchableOpacity
                          onPress={() => setIsEditingName(false)}
                          style={styles.nameDoneIconBtn}
                        >
                          <Ionicons name="checkmark-circle" size={20} color="#10B981" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        activeOpacity={isCustomizing ? 0.75 : 1}
                        onPress={() => isCustomizing && setIsEditingName(true)}
                        style={styles.titleClickWrapper}
                      >
                        <Text style={[styles.profileTitle, { color: theme.textPrimary }]}>
                          Hi, I'm {activeName}
                        </Text>
                        {isCustomizing && (
                          <View style={[styles.editPencilBadge, { backgroundColor: theme.cardBg }]}>
                            <Ionicons name="pencil" size={13} color={theme.accent} />
                          </View>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* 3. Unique Handle (@username#4821 Discord style) */}
                  <View style={styles.canvasUsernameWrap}>
                    {isEditingUsername ? (
                      <View style={styles.inlineUsernameEditBox}>
                        <Text style={[styles.atSymbol, { color: theme.textSecondary }]}>@</Text>
                        <TextInput
                          value={username}
                          onChangeText={(txt) => setUsername(txt.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                          onBlur={() => setIsEditingUsername(false)}
                          onSubmitEditing={() => setIsEditingUsername(false)}
                          autoFocus
                          maxLength={18}
                          autoCapitalize="none"
                          placeholder="username"
                          placeholderTextColor={theme.textSecondary}
                          style={[
                            styles.inlineUsernameInput,
                            { color: theme.textPrimary, borderBottomColor: theme.accent },
                          ]}
                        />
                        {/* Reroll 4-digit Discriminator Tag */}
                        <TouchableOpacity
                          activeOpacity={0.75}
                          onPress={handleRerollDiscriminator}
                          style={[
                            styles.discriminatorRerollBtn,
                            { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                          ]}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Text style={[styles.discriminatorTagText, { color: theme.accent }]}>
                            #{discriminator}
                          </Text>
                          <Ionicons name="dice-outline" size={13} color={theme.accent} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setIsEditingUsername(false)}>
                          <Ionicons name="checkmark-circle" size={18} color="#10B981" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => {
                          if (isCustomizing) {
                            setIsEditingUsername(true);
                          } else {
                            safeHaptics.impactLight();
                            setIsQrModalOpen(true);
                          }
                        }}
                        style={styles.usernamePill}
                        hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
                        accessibilityLabel={isCustomizing ? 'Edit username' : 'Open profile QR code'}
                      >
                        <Text style={[styles.usernameText, { color: theme.textSecondary }]}>
                          @{activeUsername}
                          <Text style={[styles.usernameDiscriminator, { color: theme.accent }]}>
                            #{activeDiscriminator}
                          </Text>
                        </Text>
                        {isCustomizing ? (
                          <Ionicons name="pencil" size={12} color={theme.accent} style={{ marginLeft: 4.5 }} />
                        ) : (
                          <Ionicons name="qr-code-outline" size={13} color={theme.accent} style={{ marginLeft: 5.5 }} />
                        )}
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Student Class/Department Badge + Cross-Campus Badge (if visiting another college) */}
                  {(Boolean(activeDepartment) || (!effectiveIsOwner && Boolean(profileData?.campusId))) && (() => {
                    const viewerCampus = (useVaultStore.getState().campusId || 'parul.edu').trim().toLowerCase();
                    const peerCampus = (profileData?.campusId || '').trim().toLowerCase();
                    const isCrossCampus = !effectiveIsOwner && Boolean(peerCampus) && peerCampus !== viewerCampus;
                    const campusLabel = peerCampus
                      .replace(/\.(edu|ac\.in|edu\.in|org|com)$/i, '')
                      .replace(/[._-]+/g, ' ')
                      .replace(/\b\w/g, (ch) => ch.toUpperCase());
                    return (
                      <View style={styles.studentMetaBadgeRow}>
                        {Boolean(activeDepartment) && (
                          <View
                            style={[
                              styles.studentDeptBadge,
                              { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' },
                            ]}
                          >
                            <Text style={[styles.studentDeptBadgeText, { color: theme.textSecondary }]}>
                              {activeDepartment}
                            </Text>
                          </View>
                        )}
                        {isCrossCampus && Boolean(campusLabel) && (
                          <View
                            style={[
                              styles.studentDeptBadge,
                              {
                                backgroundColor: isDark ? 'rgba(99,102,241,0.18)' : 'rgba(99,102,241,0.10)',
                                borderWidth: 1,
                                borderColor: isDark ? 'rgba(129,140,248,0.32)' : 'rgba(99,102,241,0.22)',
                              },
                            ]}
                          >
                            <Text style={[styles.studentDeptBadgeText, { color: isDark ? '#A5B4FC' : '#4F46E5' }]}>
                              🎓 {campusLabel}
                            </Text>
                          </View>
                        )}
                      </View>
                    );
                  })()}

                  {/* Unified Polaroid-Fan Crew Pill (Shows Crew + Mutuals, plus Embedded + Add / ✓ on Peer Desks) */}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      alignSelf: 'center',
                      marginTop: 8,
                      marginBottom: 2,
                      paddingLeft: 10,
                      paddingRight: effectiveIsOwner ? 11 : 5,
                      paddingVertical: 4.5,
                      borderRadius: 24,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.82)',
                      borderWidth: 1,
                      borderColor: theme.borderColor,
                      shadowColor: '#000',
                      shadowOpacity: 0.05,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 2 },
                      elevation: 2,
                    }}
                  >
                    {/* Left Zone: Open Crew & Mutuals Sheet */}
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => {
                        safeHaptics.impactLight();
                        setFriendsSearchQuery('');
                        setCrewSheetTab(!effectiveIsOwner && mutualFriends.length > 0 ? 'mutual' : 'all');
                        setIsOwnerFriendsModalOpen(true);
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        paddingVertical: 1.5,
                        paddingRight: effectiveIsOwner ? 0 : 8,
                      }}
                    >
                      {/* Mini Fanned Polaroid Stack (Dynamic width so 1/2/3 cards hug tightly) */}
                      {(() => {
                        const previewList =
                          !effectiveIsOwner && mutualFriends.length > 0
                            ? mutualFriends.slice(0, 3)
                            : displayedCrew.slice(0, 3);
                        const stackWidth =
                          previewList.length <= 1 ? 24 : previewList.length === 2 ? 31 : 38;
                        return (
                          <View style={{ width: stackWidth, height: 26, justifyContent: 'center', alignItems: 'center' }}>
                            {previewList.length === 0 ? (
                              <View
                                style={{
                                  width: 24,
                                  height: 24,
                                  borderRadius: 7,
                                  backgroundColor: `${theme.accent}18`,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  transform: [{ rotate: '-6deg' }],
                                }}
                              >
                                <Ionicons name="people" size={13} color={theme.accent} />
                              </View>
                            ) : (
                              previewList.map((f, idx) => {
                                const tilts = previewList.length === 1 ? ['-4deg'] : ['-10deg', '3deg', '11deg'];
                                const offsets = [
                                  { left: 0, top: 2 },
                                  { left: 7, top: 0 },
                                  { left: 14, top: 2 },
                                ];
                                return (
                                  <View
                                    key={f.friendshipId || f.id}
                                    style={{
                                      position: 'absolute',
                                      left: offsets[idx]?.left ?? idx * 7,
                                      top: offsets[idx]?.top ?? 1,
                                      width: 20,
                                      height: 24,
                                      padding: 1.5,
                                      paddingBottom: 3.5,
                                      borderRadius: 4,
                                      backgroundColor: '#FFFFFF',
                                      borderWidth: 0.5,
                                      borderColor: 'rgba(0,0,0,0.12)',
                                      shadowColor: '#000',
                                      shadowOpacity: 0.14,
                                      shadowRadius: 2,
                                      shadowOffset: { width: 0, height: 1 },
                                      elevation: 2 + idx,
                                      transform: [{ rotate: tilts[idx] || '0deg' }],
                                    }}
                                  >
                                    {f.avatar ? (
                                      <Image source={{ uri: f.avatar }} style={{ width: '100%', height: '100%', borderRadius: 2 }} />
                                    ) : (
                                      <View
                                        style={{
                                          width: '100%',
                                          height: '100%',
                                          borderRadius: 2,
                                          backgroundColor: theme.accent,
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                        }}
                                      >
                                        <Text style={{ color: '#FFFFFF', fontSize: 7, fontWeight: '800' }}>
                                          {f.name.slice(0, 1).toUpperCase()}
                                        </Text>
                                      </View>
                                    )}
                                  </View>
                                );
                              })
                            )}
                          </View>
                        );
                      })()}

                      <View style={{ justifyContent: 'center', paddingRight: 4 }}>
                        <Text
                          numberOfLines={1}
                          ellipsizeMode="clip"
                          style={{
                            fontSize: 12.5,
                            fontWeight: '700',
                            color: theme.textPrimary,
                            includeFontPadding: false,
                          }}
                        >
                          {`${displayedCrew.length} Crew`}
                        </Text>
                        {!effectiveIsOwner && mutualFriends.length > 0 && (
                          <Text
                            numberOfLines={1}
                            ellipsizeMode="clip"
                            style={{
                              fontSize: 10.5,
                              fontWeight: '600',
                              color: theme.textSecondary,
                              opacity: 0.78,
                              includeFontPadding: false,
                            }}
                          >
                            {`${mutualFriends.length} mutual`}
                          </Text>
                        )}
                      </View>

                      {effectiveIsOwner && (
                        <Ionicons name="chevron-forward" size={13} color={theme.textSecondary} />
                      )}
                    </TouchableOpacity>

                    {/* Right Zone (Peer Desk Only): Compact Icon-Only Relationship Chip */}
                    {!effectiveIsOwner && (
                      <>
                        <View
                          style={{
                            width: StyleSheet.hairlineWidth,
                            height: 18,
                            backgroundColor: theme.borderColor,
                            marginRight: 6,
                          }}
                        />
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={handlePeerFriendAction}
                          accessibilityLabel={
                            peerFriendStatus === 'friends'
                              ? 'Friends'
                              : peerFriendStatus === 'outgoing'
                              ? 'Request sent'
                              : peerFriendStatus === 'incoming'
                              ? 'Accept friend request'
                              : 'Add friend'
                          }
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 14,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor:
                              peerFriendStatus === 'friends'
                                ? isDark
                                  ? 'rgba(16, 185, 129, 0.22)'
                                  : '#ECFDF5'
                                : peerFriendStatus === 'outgoing'
                                ? isDark
                                  ? 'rgba(255,255,255,0.1)'
                                  : '#F4F4F5'
                                : theme.accent,
                          }}
                        >
                          <Ionicons
                            name={
                              peerFriendStatus === 'friends'
                                ? 'checkmark'
                                : peerFriendStatus === 'outgoing'
                                ? 'time-outline'
                                : 'person-add'
                            }
                            size={13.5}
                            color={
                              peerFriendStatus === 'friends'
                                ? '#10B981'
                                : peerFriendStatus === 'outgoing'
                                ? theme.textSecondary
                                : '#FFFFFF'
                            }
                          />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>

                  {/* 4. Minimalist Dynamic Social Links Row (Discord / Bento Style) */}
                  <View style={styles.canvasSocialsRow}>
                    {activeSocials.map((link) => {
                      const cfg =
                        SOCIAL_PLATFORMS.find((p) => p.id === link.platform) ||
                        SOCIAL_PLATFORMS[0];
                      return (
                        <TouchableOpacity
                          key={link.id}
                          activeOpacity={0.65}
                          onPress={() => handleSocialPress(link)}
                          style={styles.socialTile}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name={cfg.iconName} size={19} color={theme.textPrimary} />
                        </TouchableOpacity>
                      );
                    })}

                    {/* Add Link (+) button in Customize Mode */}
                    {isCustomizing && (
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={handleOpenAddSocial}
                        style={[
                          styles.socialAddTile,
                          { borderColor: theme.borderColor, backgroundColor: theme.cardBg },
                        ]}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="add" size={14} color={theme.accent} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                {/* Draggable Real Apple iOS Emojis */}
                {(activeEmojis || []).map((it) => (
                  <DraggableIosEmoji
                    key={it.id}
                    item={it as PlacedIosEmoji}
                    onUpdatePosition={handleUpdateEmojiPosition}
                    onRemove={handleRemoveEmoji}
                    onTap={handleTapEmoji}
                    isCustomizing={isCustomizing && effectiveIsOwner}
                    isEditable={isCustomizing && effectiveIsOwner}
                    stageWidth={STAGE_WIDTH}
                    stageHeight={STAGE_HEIGHT}
                    setScrollEnabled={setScrollEnabled}
                    animatedVinylStyle={animatedVinylStyle}
                    isPlayingSong={isPlayingSong}
                    hasSong={Boolean(activeSong)}
                  />
                ))}
              </Animated.View>
            </TouchableOpacity>

            {/* In-Place Customize Drawer (Always Open Under Canvas in Customize Mode) */}
            {isCustomizing && (
              <View
                style={[
                  styles.presetDrawerContainer,
                  {
                    backgroundColor: theme.cardBg,
                    borderColor: theme.borderColor,
                    borderBottomLeftRadius: 0,
                    borderBottomRightRadius: 0,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    marginBottom: 0,
                  },
                ]}
              >
                {/* 1. Ambience Color Palette Row */}
                <View style={styles.customizeDrawerHeader}>
                  <View style={styles.paletteHeaderLeft}>
                    <Ionicons name="color-palette" size={13} color={theme.accent} />
                    <Text style={[styles.paletteHeaderText, { color: theme.textSecondary }]}>
                      AMBIENCE
                    </Text>
                  </View>

                  {/* Swatches */}
                  <View style={styles.themeSwatchesRow}>
                    {CORNER_THEMES.map((t) => {
                      const isSelected = theme.id === t.id;
                      return (
                        <TouchableOpacity
                          key={t.id}
                          activeOpacity={0.75}
                          onPress={() => {
                            safeHaptics.selection();
                            setTheme(t);
                            if (effectiveIsOwner) {
                              useVaultStore.getState().setUserProfile({ themeId: t.id });
                            }
                          }}
                          style={[
                            styles.themeCircleBtn,
                            {
                              backgroundColor: t.bg,
                              borderColor: isSelected ? theme.accent : theme.borderColor,
                            },
                            isSelected && styles.themeCircleSelected,
                          ]}
                        >
                          <View style={[styles.themeInnerDot, { backgroundColor: t.accent }]} />
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Reset Canvas Button */}
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={handleResetDesk}
                    style={[styles.resetDeskBtn, { borderColor: theme.borderColor, backgroundColor: theme.bg }]}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Ionicons name="refresh" size={11} color={theme.textSecondary} />
                    <Text style={[styles.resetDeskText, { color: theme.textSecondary }]}>Reset</Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.drawerDivider, { backgroundColor: theme.borderColor }]} />
                {/* Category Tabs */}
                <View style={styles.presetCategoryRow}>
                  <View style={styles.presetFilterTabs}>
                    {(['all', 'genz', 'gear', 'lifestyle', 'vibes'] as const).map((cat) => (
                      <TouchableOpacity
                        key={cat}
                        activeOpacity={0.8}
                        onPress={() => {
                          safeHaptics.selection();
                          setActiveCategory(cat);
                        }}
                        style={[
                          styles.presetTabBtn,
                          activeCategory === cat && { backgroundColor: theme.accent },
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetTabBtnText,
                            {
                              color:
                                activeCategory === cat
                                  ? isDark
                                    ? '#09090B'
                                    : '#FFFFFF'
                                  : theme.textSecondary,
                            },
                          ]}
                        >
                          {cat === 'genz' ? 'GEN Z' : cat.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Horizontal Shelf of iOS Emojis */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.presetsScrollContent}
                >
                  {filteredPresets.map((preset) => (
                    <TouchableOpacity
                      key={preset.id}
                      activeOpacity={0.8}
                      onPress={() => handleAddEmoji(preset)}
                      style={[
                        styles.presetEmojiTile,
                        { backgroundColor: theme.bg, borderColor: theme.borderColor },
                      ]}
                    >
                      <IosEmoji char={preset.char} code={preset.code} size={28} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* ============================================================ */}
            {/* 2. PROFILE ANTHEM (Docked with Zero Gap to Emoji Drawer)      */}
            {/* ============================================================ */}
            {(activeSong || isCustomizing) && (
              <View
                style={[
                  styles.sectionBlock,
                  isCustomizing && {
                    marginTop: 0,
                    marginBottom: 18,
                  },
                ]}
              >
                {activeSong ? (
                  <ProfileAnthemCard
                    song={activeSong as ProfileSong}
                    player={player}
                    isPlaying={isPlayingSong}
                    onTogglePlay={handleToggleSong}
                    onChangeTrack={() => {
                      setAuditioningSongKey(selectedSong ? getSongKey(selectedSong) : null);
                      setIsSongSheetOpen(true);
                    }}
                    onRemoveTrack={handleRemoveAnthem}
                    isCustomizing={isCustomizing}
                    isDocked={isCustomizing}
                    theme={theme}
                    isDark={isDark}
                  />
                ) : isCustomizing ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      setAuditioningSongKey(null);
                      setIsSongSheetOpen(true);
                    }}
                    style={[
                      styles.anthemEmptyCard,
                      {
                        backgroundColor: theme.cardBg,
                        borderColor: theme.borderColor,
                        borderTopLeftRadius: 0,
                        borderTopRightRadius: 0,
                        borderTopWidth: 0,
                        marginTop: 0,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.anthemEmptyIconWrap,
                        { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.accent + '15' },
                      ]}
                    >
                      <Ionicons name="musical-notes" size={18} color={theme.accent} />
                    </View>
                    <Text style={[styles.anthemEmptyTitle, { color: theme.textPrimary }]}>
                      Pick a song
                    </Text>
                    <View
                      style={[
                        styles.anthemEmptyAddIcon,
                        { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)' },
                      ]}
                    >
                      <Ionicons name="add" size={16} color={theme.textPrimary} />
                    </View>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}

            {/* ============================================================ */}
            {/* 4. REAL-TIME CAMPUS STATS BAR (High-Signal Campus Flex)     */}
            {/* ============================================================ */}
            <View style={styles.sectionBlock}>
              <View style={[styles.statsRow, { backgroundColor: theme.cardBg, borderColor: theme.borderColor }]}>
                {/* 1. Day Streak */}
                <View style={styles.statCol}>
                  <View style={styles.statIconWrap}>
                    <Ionicons name="flame" size={17} color="#F97316" />
                  </View>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>{effectiveStreak}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Day Streak</Text>
                  <Text
                    style={[
                      styles.statSubBadge,
                      { color: activeHasDroppedToday ? '#10B981' : theme.textSecondary },
                    ]}
                  >
                    {activeHasDroppedToday ? '● ACTIVE' : 'DROP TODAY'}
                  </Text>
                </View>

                <View style={[styles.statDivider, { backgroundColor: theme.borderColor }]} />

                {/* 2. Campus Reach (Audience & Views on Deck) */}
                <View style={styles.statCol}>
                  <View style={styles.statIconWrap}>
                    <Ionicons name="eye-outline" size={17} color="#0284C7" />
                  </View>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>{effectiveReach}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Campus Reach</Text>
                  <Text style={[styles.statSubBadge, { color: '#0284C7' }]}>EYES ON DECK</Text>
                </View>

                <View style={[styles.statDivider, { backgroundColor: theme.borderColor }]} />

                {/* 3. Real-Time Reactions (Pebble + Quad) */}
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={handleReactionsInfo}
                  style={styles.statCol}
                  accessibilityLabel="Reactions breakdown"
                >
                  <View style={styles.statIconWrap}>
                    <Ionicons name="flash" size={16} color="#EAB308" />
                  </View>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>{activeReactions}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Reactions</Text>
                  <Text style={[styles.statSubBadge, { color: '#EAB308' }]}>PEBBLE + QUAD</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* ============================================================ */}
            {/* 5. SCRAPBOOK PHOTO STRIP / POLAROID CAROUSEL FOOTER          */}
            {/* ============================================================ */}
            {/* ============================================================ */}
            {/* 5. PINNED DESK: 2-COLUMN GRID POLAROID STYLE                 */}
            {/* ============================================================ */}
            {(!effectiveIsOwner && deskPolaroids.length === 0) ? null : (
              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <View style={styles.scrapbookHeaderLeft}>
                    <Text style={[styles.sectionSectionTitle, { color: theme.textPrimary }]}>PINNED DESK</Text>
                    <View
                      style={[
                        styles.scrapbookCountTag,
                        { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' },
                      ]}
                    >
                      <Text style={[styles.scrapbookCountTagText, { color: theme.textSecondary }]}>
                        {deskPolaroids.length} pinned
                      </Text>
                    </View>
                  </View>

                  {effectiveIsOwner && (
                    <View style={styles.scrapbookHeaderRightActions}>
                      {/* Manage Desk Snaps Button */}
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => {
                          safeHaptics.impactLight();
                          setIsScrapbookManagerOpen(true);
                        }}
                        style={[
                          styles.manageSnapHeaderBtn,
                          {
                            borderColor: theme.borderColor,
                            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)',
                          },
                        ]}
                      >
                        <Ionicons name="options-outline" size={13} color={theme.textSecondary} />
                        <Text style={[styles.manageSnapHeaderText, { color: theme.textSecondary }]}>
                          Manage
                        </Text>
                      </TouchableOpacity>

                      {/* Pin Snap Button */}
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={handleAddScrapbookSnap}
                        style={[
                          styles.addSnapHeaderBtn,
                          {
                            borderColor: theme.accent,
                            backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : 'rgba(217, 119, 6, 0.08)',
                          },
                        ]}
                      >
                        <Ionicons name="add" size={14} color={theme.accent} />
                        <Text style={[styles.addSnapHeaderText, { color: theme.accent }]}>Pin</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {/* Zero Posts State */}
                {deskPolaroids.length === 0 ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handleAddScrapbookSnap}
                    style={[
                      styles.scrapbookEmptyBox,
                      { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                    ]}
                  >
                    <View
                      style={[
                        styles.scrapbookEmptyIconWrap,
                        { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' },
                      ]}
                    >
                      <Ionicons name="camera-outline" size={24} color={theme.textSecondary} />
                    </View>
                    <Text style={[styles.scrapbookEmptyTitle, { color: theme.textPrimary }]}>
                      No polaroids pinned to desk
                    </Text>
                    <Text style={[styles.scrapbookEmptySub, { color: theme.textSecondary }]}>
                      Pin up to 4 of your favorite photos to customize your profile
                    </Text>
                    <View style={[styles.scrapbookEmptyBtn, { backgroundColor: theme.accent }]}>
                      <Ionicons name="add" size={15} color="#FFFFFF" />
                      <Text style={styles.scrapbookEmptyBtnText}>Pin your first photo</Text>
                    </View>
                  </TouchableOpacity>
                ) : deskPolaroids.length === 1 ? (
                  /* Single Photo Hero Showcase (Natural Ratio, Centered) */
                  (() => {
                    const post = deskPolaroids[0];
                    const rotAngle = post.rotation || '-1.2deg';
                    const safeRatio = Math.min(Math.max(post.aspectRatio || 0.8, 0.68), 1.45);
                    return (
                      <TouchableOpacity
                        key={post.id}
                        activeOpacity={0.88}
                        onPress={() => {
                          safeHaptics.impactLight();
                          setSelectedPostForInspect(post);
                        }}
                        style={[
                          styles.polaroidGridCard,
                          styles.polaroidSingleHeroCard,
                          { transform: [{ rotate: rotAngle }] },
                        ]}
                      >
                        <View style={styles.polaroidCardWashiTape} />
                        <View style={[styles.polaroidSinglePhotoWrap, { aspectRatio: safeRatio }]}>
                          <Image
                            source={{ uri: post.imageUri }}
                            style={styles.polaroidGridPhotoImg}
                            resizeMode="cover"
                          />
                          {isCustomizing && !post.isFeedDrop && (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={(e) => {
                                e.stopPropagation?.();
                                handleRemoveScrapbookPost(post.id);
                              }}
                              style={styles.polaroidGridDeleteBtn}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                              <Ionicons name="close" size={12} color="#FFFFFF" />
                            </TouchableOpacity>
                          )}
                        </View>
                        <View style={styles.polaroidGridChin}>
                          {post.caption ? (
                            <Text numberOfLines={2} style={styles.polaroidGridCaption}>
                              {post.caption}
                            </Text>
                          ) : (
                            <Text style={styles.polaroidFilmStamp}>NO. 01</Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })()
                ) : (
                  /* 2-Column Grid Polaroid Style (2 to 4 photos) */
                  <View style={styles.polaroidTwoColGrid}>
                    {[0, 1].map((colOffset) => (
                      <View key={`col-${colOffset}`} style={styles.polaroidGridCol}>
                        {deskPolaroids.filter((_, i) => i % 2 === colOffset).map((post, colIdx) => {
                          const globalIdx = colIdx * 2 + colOffset;
                          const rotAngle = post.rotation || (globalIdx % 2 === 0 ? '-1.8deg' : '1.5deg');

                          return (
                            <TouchableOpacity
                              key={post.id}
                              activeOpacity={0.88}
                              onPress={() => {
                                safeHaptics.impactLight();
                                setSelectedPostForInspect(post);
                              }}
                              style={[
                                styles.polaroidGridCard,
                                { transform: [{ rotate: rotAngle }] },
                              ]}
                            >
                              {/* Washi Tape Strip */}
                              <View style={styles.polaroidCardWashiTape} />

                              {/* Image Box */}
                              <View style={styles.polaroidGridPhotoWrap}>
                                <Image
                                  source={{ uri: post.imageUri }}
                                  style={styles.polaroidGridPhotoImg}
                                  resizeMode="cover"
                                />

                                {/* Customize Delete Button */}
                                {isCustomizing && !post.isFeedDrop && (
                                  <TouchableOpacity
                                    activeOpacity={0.8}
                                    onPress={(e) => {
                                      e.stopPropagation?.();
                                      handleRemoveScrapbookPost(post.id);
                                    }}
                                    style={styles.polaroidGridDeleteBtn}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  >
                                    <Ionicons name="close" size={12} color="#FFFFFF" />
                                  </TouchableOpacity>
                                )}
                              </View>

                              {/* Polaroid Bottom Chin */}
                              <View style={styles.polaroidGridChin}>
                                {post.caption ? (
                                  <Text numberOfLines={2} style={styles.polaroidGridCaption}>
                                    {post.caption}
                                  </Text>
                                ) : (
                                  <Text style={styles.polaroidFilmStamp}>
                                    NO. 0{globalIdx + 1}
                                  </Text>
                                )}
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {isEshanOwner && (
              <View style={{ marginHorizontal: 20, marginTop: 20, marginBottom: 36, gap: 10 }}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    try { safeHaptics.impactLight(); } catch { }
                    onClose();
                    useVaultStore.getState().setIsCampusPassOpen(true);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 14,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: 'rgba(139, 92, 246, 0.4)',
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                  }}
                >
                  <Ionicons name="swap-horizontal" size={18} color="#8B5CF6" />
                  <Text style={{ color: '#8B5CF6', fontSize: 14, fontWeight: '700' }}>
                    Switch Student Account (Dev)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    try { safeHaptics.impactMedium(); } catch { }
                    onClose();
                    useVaultStore.getState().signOut();
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 14,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: 'rgba(239, 68, 68, 0.35)',
                    backgroundColor: 'rgba(239, 68, 68, 0.08)',
                  }}
                >
                  <Ionicons name="log-out-outline" size={18} color="#EF4444" />
                  <Text style={{ color: '#EF4444', fontSize: 14, fontWeight: '700' }}>
                    Log Out
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        )}

        {/* ============================================================ */}
        {/* 7. SONG PICKER HALF-SHEET MODAL                              */}
        {/* ============================================================ */}
        {isSongSheetOpen && (
          <Modal
            visible={isSongSheetOpen}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setIsSongSheetOpen(false)}
          >
            <KeyboardAvoidingView
              behavior="padding"
              style={styles.songModalBackdrop}
            >
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => setIsSongSheetOpen(false)}
                style={StyleSheet.absoluteFill}
              />
              <View
                style={[
                  styles.songModalSheet,
                  {
                    backgroundColor: theme.cardBg,
                    borderColor: theme.borderColor,
                    paddingBottom: Math.max(insets.bottom, 16) + 12,
                  },
                ]}
              >
                <View style={styles.sheetHandle} />

                <View style={styles.songSheetHeader}>
                  <View>
                    <Text style={[styles.songSheetTitle, { color: theme.textPrimary }]}>
                      FEATURED PROFILE ANTHEM
                    </Text>
                    <Text style={[styles.songSheetSubtitle, { color: theme.textSecondary }]}>
                      Pick a track that defines your vibe on campus
                    </Text>
                  </View>
                  <View style={styles.songSheetHeaderRight}>
                    {selectedSong && (
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => {
                          handleRemoveAnthem();
                          setIsSongSheetOpen(false);
                        }}
                        style={styles.clearAnthemBtn}
                      >
                        <Text style={styles.clearAnthemBtnText}>Remove</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      onPress={() => setIsSongSheetOpen(false)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="close-circle" size={22} color={theme.textSecondary} />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Instant Search Bar */}
                <View
                  style={[
                    styles.songSearchBar,
                    {
                      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F4F4F5',
                      borderColor: theme.borderColor,
                    },
                  ]}
                >
                  <Ionicons name="search" size={15} color={theme.textSecondary} />
                  <TextInput
                    value={songSearchQuery}
                    onChangeText={handleSearchSongQuery}
                    placeholder="Search any artist, song, or vibe..."
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.songSearchInput, { color: theme.textPrimary }]}
                  />
                  {songSearchQuery.length > 0 && (
                    <TouchableOpacity onPress={() => handleSearchSongQuery('')}>
                      <Ionicons name="close-circle" size={16} color={theme.textSecondary} />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Instagram-Style Trending Category Pills */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.instaTabsScrollRow}
                >
                  {INSTA_TRENDING_TABS.map((tab) => {
                    const isActive = activeTrendingTab === tab.id;
                    return (
                      <TouchableOpacity
                        key={tab.id}
                        activeOpacity={0.75}
                        onPress={() => {
                          safeHaptics.selection();
                          setActiveTrendingTab(tab.id);
                        }}
                        style={[
                          styles.instaTabBadge,
                          {
                            backgroundColor: isActive
                              ? theme.accent
                              : isDark
                                ? 'rgba(255,255,255,0.06)'
                                : '#F4F4F5',
                            borderColor: isActive ? theme.accent : theme.borderColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.instaTabBadgeText,
                            { color: isActive ? '#FFFFFF' : theme.textPrimary },
                          ]}
                        >
                          {tab.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Trending Search Hints */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.searchHintsRow}
                >
                  <Text style={[styles.hintsLabel, { color: theme.textSecondary }]}>ARTISTS</Text>
                  {SEARCH_HINTS.map((hint) => {
                    const isActive = songSearchQuery.toLowerCase() === hint.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={hint}
                        activeOpacity={0.7}
                        onPress={() => {
                          safeHaptics.selection();
                          handleSearchSongQuery(hint);
                        }}
                        style={[
                          styles.hintPill,
                          {
                            backgroundColor: isActive
                              ? theme.accent
                              : isDark
                                ? 'rgba(255,255,255,0.06)'
                                : '#F4F4F5',
                            borderColor: isActive ? theme.accent : theme.borderColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.hintPillText,
                            { color: isActive ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          {hint}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Loading / Online Catalog Indicator */}
                {(isSearchingOnline || isLoadingTrending) && (
                  <View style={styles.onlineSearchIndicatorRow}>
                    <ActivityIndicator size="small" color={theme.accent} />
                    <Text style={[styles.onlineSearchIndicatorText, { color: theme.textSecondary }]}>
                      {isSearchingOnline ? 'Searching online music catalog...' : 'Loading live Apple Music charts...'}
                    </Text>
                  </View>
                )}

                {/* Quick 1-Tap Add Custom Song when searching for something unlisted */}
                {songSearchQuery.trim().length > 1 &&
                  !displaySongs.some(
                    (s) => s.title.toLowerCase() === songSearchQuery.trim().toLowerCase()
                  ) && (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => {
                        handleSelectSong({
                          title: songSearchQuery.trim(),
                          artist: 'Custom Pick',
                          vibe: 'Custom',
                          coverColor: theme.accent,
                          iconEmoji: '🎵',
                        });
                        setSongSearchQuery('');
                      }}
                      style={[
                        styles.directCustomSongBanner,
                        { borderColor: theme.accent, backgroundColor: theme.bg },
                      ]}
                    >
                      <Ionicons name="add-circle" size={20} color={theme.accent} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.directCustomTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                          Set "{songSearchQuery.trim()}" as Anthem
                        </Text>
                        <Text style={[styles.directCustomSub, { color: theme.textSecondary }]}>
                          Custom track
                        </Text>
                      </View>
                      <Ionicons name="arrow-forward" size={16} color={theme.accent} />
                    </TouchableOpacity>
                  )}

                {/* Tracks List (Instagram Trending Layout) */}
                <ScrollView
                  style={styles.songOptionsScroll}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <View style={styles.songOptionsList}>
                    {displaySongs.map((song, idx) => {
                      const songKey = getSongKey(song);
                      const isPlayingThis = auditioningSongKey === songKey && isPlayingSong;
                      const isEquipped = selectedSong ? getSongKey(selectedSong) === songKey : false;

                      return (
                        <TouchableOpacity
                          key={`${songKey}-${idx}`}
                          activeOpacity={0.75}
                          onPress={() => handleSongRowTap(song)}
                          style={[
                            styles.songSheetOptionRow,
                            {
                              backgroundColor: isPlayingThis
                                ? isDark
                                  ? 'rgba(255, 255, 255, 0.08)'
                                  : 'rgba(0, 0, 0, 0.035)'
                                : theme.bg,
                              borderColor: isPlayingThis ? theme.accent : theme.borderColor,
                              borderWidth: isPlayingThis ? 1.5 : 1,
                            },
                          ]}
                        >
                          <View style={styles.songOptionLeft}>
                            {/* Artwork with Instagram-Style || / Play Button Overlay */}
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => handleToggleAuditionPlay(song)}
                              style={styles.songArtworkThumbWrap}
                            >
                              <AlbumArtView
                                uri={song.artworkUrl}
                                color={song.coverColor || theme.accent}
                                emoji={song.iconEmoji || '💿'}
                                size={44}
                                borderRadius={9}
                              />
                              <View
                                style={[
                                  styles.songArtworkPlayOverlay,
                                  isPlayingThis
                                    ? { backgroundColor: theme.accent, borderColor: '#FFFFFF' }
                                    : { backgroundColor: 'rgba(15, 23, 42, 0.75)', borderColor: 'rgba(255,255,255,0.7)' },
                                ]}
                              >
                                <Ionicons
                                  name={isPlayingThis ? 'pause' : 'play'}
                                  size={11}
                                  color="#FFFFFF"
                                />
                              </View>
                            </TouchableOpacity>

                            <View style={styles.songTextWrap}>
                              <Text
                                style={[
                                  styles.songSheetSongTitle,
                                  { color: isPlayingThis ? theme.accent : theme.textPrimary },
                                ]}
                                numberOfLines={1}
                              >
                                {song.title}
                              </Text>
                              <View style={styles.songSheetArtistRow}>
                                <Text
                                  style={[styles.songSheetSongArtist, { color: theme.textSecondary }]}
                                  numberOfLines={1}
                                >
                                  {song.artist}
                                </Text>
                                {isPlayingThis ? (
                                  <View
                                    style={[
                                      styles.peakHookBadge,
                                      { backgroundColor: theme.accent + '22' },
                                    ]}
                                  >
                                    <Ionicons name="musical-notes" size={9} color={theme.accent} />
                                    <Text style={[styles.peakHookBadgeText, { color: theme.accent }]}>
                                      Tap again to select
                                    </Text>
                                  </View>
                                ) : song.vibe ? (
                                  <View
                                    style={[
                                      styles.peakHookBadge,
                                      { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#F4F4F5' },
                                    ]}
                                  >
                                    <Text style={[styles.peakHookBadgeText, { color: theme.textSecondary }]}>
                                      {song.vibe}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                            </View>
                          </View>

                          <View style={styles.songOptionRight}>
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => {
                                if (isPlayingThis) {
                                  handleEquipSongAndOpenBitWaves(song);
                                } else {
                                  handleSongRowTap(song);
                                }
                              }}
                              style={[
                                styles.songEquipBtn,
                                isPlayingThis
                                  ? { backgroundColor: theme.accent, borderColor: theme.accent }
                                  : { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                              ]}
                            >
                              {isPlayingThis ? (
                                <>
                                  <Text style={styles.songEquipBtnTextActive}>Use</Text>
                                  <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
                                </>
                              ) : isEquipped ? (
                                <>
                                  <Ionicons name="checkmark" size={12} color={theme.accent} />
                                  <Text style={[styles.songEquipBtnText, { color: theme.accent }]}>Equipped</Text>
                                </>
                              ) : (
                                <Ionicons name="play" size={12} color={theme.textSecondary} />
                              )}
                            </TouchableOpacity>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </Modal>
        )}

        {/* ============================================================ */}
        {/* 8. SOCIAL LINKS HALF-SHEET MODAL (Dynamic Bento / Discord)    */}
        {/* ============================================================ */}
        {isSocialSheetOpen && (
          <Modal
            visible={isSocialSheetOpen}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setIsSocialSheetOpen(false)}
          >
            <KeyboardAvoidingView
              behavior="padding"
              style={styles.songModalBackdrop}
            >
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => setIsSocialSheetOpen(false)}
                style={StyleSheet.absoluteFill}
              />
              <View
                style={[
                  styles.songModalSheet,
                  {
                    backgroundColor: theme.cardBg,
                    borderColor: theme.borderColor,
                    paddingBottom: Math.max(insets.bottom, 16) + 12,
                  },
                ]}
                onStartShouldSetResponder={() => true}
              >
                <View style={styles.sheetHandle} />

                <View style={styles.songSheetHeader}>
                  <View>
                    <Text style={[styles.songSheetTitle, { color: theme.textPrimary }]}>
                      {editingLinkId ? 'EDIT LINK' : 'ADD SOCIAL LINK'}
                    </Text>
                    <Text style={[styles.socialSheetSubtitle, { color: theme.textSecondary }]}>
                      {editingLinkId
                        ? 'Update your handle or remove this link'
                        : 'Choose platform and enter handle to pin to desk'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setIsSocialSheetOpen(false)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close-circle" size={22} color={theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                {/* Platform Selector (Horizontal Badges) */}
                <Text style={[styles.socialFieldSectionLabel, { color: theme.textSecondary }]}>
                  SELECT PLATFORM
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.platformSelectorRow}
                >
                  {SOCIAL_PLATFORMS.map((platform) => {
                    const isSelected = selectedPlatform === platform.id;
                    return (
                      <TouchableOpacity
                        key={platform.id}
                        activeOpacity={0.75}
                        onPress={() => {
                          safeHaptics.selection();
                          setSelectedPlatform(platform.id);
                        }}
                        style={[
                          styles.platformSelectorPill,
                          {
                            backgroundColor: isSelected ? theme.accent : theme.bg,
                            borderColor: isSelected ? theme.accent : theme.borderColor,
                          },
                        ]}
                      >
                        <Ionicons
                          name={platform.iconName}
                          size={15}
                          color={isSelected ? '#FFFFFF' : theme.textPrimary}
                        />
                        <Text
                          style={[
                            styles.platformSelectorText,
                            { color: isSelected ? '#FFFFFF' : theme.textPrimary },
                          ]}
                        >
                          {platform.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Dynamic Handle / URL Input */}
                {(() => {
                  const activeConfig =
                    SOCIAL_PLATFORMS.find((p) => p.id === selectedPlatform) || SOCIAL_PLATFORMS[0];
                  return (
                    <View style={styles.socialInputSectionWrap}>
                      <Text style={[styles.socialFieldSectionLabel, { color: theme.textSecondary }]}>
                        {activeConfig.label.toUpperCase()} HANDLE / USERNAME
                      </Text>
                      <View
                        style={[
                          styles.socialDynamicInputBox,
                          { borderColor: theme.borderColor, backgroundColor: theme.bg },
                        ]}
                      >
                        {!!activeConfig.prefix && (
                          <Text style={[styles.socialInputPrefix, { color: theme.textSecondary }]}>
                            {activeConfig.prefix}
                          </Text>
                        )}
                        <TextInput
                          value={socialInputValue}
                          onChangeText={setSocialInputValue}
                          placeholder={activeConfig.placeholder}
                          placeholderTextColor={theme.textSecondary}
                          autoCapitalize="none"
                          autoCorrect={false}
                          style={[styles.socialDynamicInputText, { color: theme.textPrimary }]}
                        />
                      </View>
                    </View>
                  );
                })()}

                {/* Action Buttons: Save & Optional Delete */}
                <View style={styles.socialModalActionButtons}>
                  {editingLinkId && (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => handleRemoveSocialLink(editingLinkId)}
                      style={[styles.socialDeleteBtn, { borderColor: '#EF4444' }]}
                    >
                      <Ionicons name="trash-outline" size={17} color="#EF4444" />
                      <Text style={styles.socialDeleteBtnText}>Remove</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={handleSaveSocialLink}
                    style={[
                      styles.socialSaveBtn,
                      { backgroundColor: theme.accent },
                      !editingLinkId && { flex: 1 },
                    ]}
                  >
                    <Ionicons name="checkmark" size={17} color="#FFFFFF" />
                    <Text style={styles.socialSaveBtnText}>
                      {editingLinkId ? 'Save Changes' : 'Add Link to Desk'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </KeyboardAvoidingView>
          </Modal>
        )}

        {/* ============================================================ */}
        {/* SCRAPBOOK FULLSCREEN INSPECTION MODAL                        */}
        {/* ============================================================ */}
        {selectedPostForInspect && (
          <Modal
            visible={!!selectedPostForInspect}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setSelectedPostForInspect(null)}
          >
            <View style={styles.inspectBackdrop}>
              {/* Tap backdrop to dismiss */}
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => setSelectedPostForInspect(null)}
                style={StyleSheet.absoluteFill}
              />

              {/* Top Navigation Bar */}
              <View style={[styles.inspectTopBar, { paddingTop: Math.max(insets.top, 20) + 10 }]}>
                <View style={{ flex: 1 }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {effectiveIsOwner && (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => {
                        handleRemoveScrapbookPost(selectedPostForInspect.id);
                      }}
                      style={styles.inspectDeleteBtn}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      accessibilityLabel="Delete desk polaroid"
                    >
                      <Ionicons name="trash-outline" size={18} color="#EF4444" />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      safeHaptics.impactLight();
                      setSelectedPostForInspect(null);
                    }}
                    style={styles.inspectCloseBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="close" size={20} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Uncropped Photo Display Center */}
              <View style={styles.inspectImageCenter} pointerEvents="box-none">
                <Image
                  source={{ uri: selectedPostForInspect.imageUri }}
                  style={styles.inspectFullPhoto}
                  resizeMode="contain"
                />
              </View>

              {/* Bottom Card Strip */}
              <View
                style={[
                  styles.inspectFooter,
                  { paddingBottom: Math.max(insets.bottom, 16) + 16 },
                ]}
              >
                <View style={styles.inspectAuthorRow}>
                  <Image source={{ uri: avatarUri }} style={styles.inspectAvatar} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.inspectAuthorName}>{name}</Text>
                    <Text style={styles.inspectMetaText}>Desk Polaroid</Text>
                  </View>
                </View>
              </View>
            </View>
          </Modal>
        )}

        {/* ============================================================ */}
        {/* SCRAPBOOK MANAGEMENT BOTTOM SHEET MODAL                      */}
        {/* ============================================================ */}
        {isScrapbookManagerOpen && (
          <Modal
            visible={isScrapbookManagerOpen}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => {
              setIsScrapbookManagerOpen(false);
            }}
          >
            <View style={styles.managerModalBackdrop}>
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => {
                  setIsScrapbookManagerOpen(false);
                }}
                style={StyleSheet.absoluteFill}
              />

              <View
                style={[
                  styles.managerModalSheet,
                  {
                    backgroundColor: theme.cardBg,
                    borderColor: theme.borderColor,
                    paddingBottom: Math.max(insets.bottom, 16) + 12,
                  },
                ]}
              >
                {/* Handle Bar */}
                <View style={styles.sheetHandleBar} />

                {/* Sheet Header */}
                <View style={styles.managerSheetHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.managerSheetTitle, { color: theme.textPrimary }]}>
                      Manage Desk Snaps
                    </Text>
                    {/* Visual Slot Dots Indicator */}
                    <View style={styles.slotDotsRow}>
                      {Array.from({ length: MAX_SCRAPBOOK_SNAPS }).map((_, i) => (
                        <View
                          key={i}
                          style={[
                            styles.slotDot,
                            {
                              backgroundColor:
                                i < scrapbookPosts.length
                                  ? theme.accent
                                  : isDark
                                    ? 'rgba(255,255,255,0.15)'
                                    : '#E5E7EB',
                            },
                          ]}
                        />
                      ))}
                      <Text style={[styles.slotCounterText, { color: theme.textSecondary }]}>
                        {scrapbookPosts.length} of {MAX_SCRAPBOOK_SNAPS} slots used
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      setIsScrapbookManagerOpen(false);
                    }}
                    style={[
                      styles.managerCloseBtn,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' },
                    ]}
                  >
                    <Ionicons name="close" size={18} color={theme.textPrimary} />
                  </TouchableOpacity>
                </View>

                {/* Snaps List */}
                <ScrollView
                  style={styles.managerItemsList}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {scrapbookPosts.length === 0 ? (
                    <View style={styles.managerEmptyBox}>
                      <Ionicons name="images-outline" size={32} color={theme.textSecondary} />
                      <Text style={[styles.managerEmptyText, { color: theme.textSecondary }]}>
                        No polaroids pinned. Add up to 4 photos to showcase on your desk!
                      </Text>
                    </View>
                  ) : (
                    scrapbookPosts.map((item, index) => {
                      const isFirst = index === 0;
                      const isLast = index === scrapbookPosts.length - 1;

                      return (
                        <View
                          key={item.id}
                          style={[
                            styles.managerItemRow,
                            {
                              backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
                              borderColor: theme.borderColor,
                            },
                          ]}
                        >
                          {/* Left: Thumbnail & Hero Lead Badge */}
                          <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={() => {
                              setSelectedPostForInspect(item);
                            }}
                            style={styles.managerThumbWrap}
                          >
                            <Image source={{ uri: item.imageUri }} style={styles.managerThumbImg} />
                            {isFirst && (
                              <View style={[styles.leadBadge, { backgroundColor: theme.accent }]}>
                                <Text style={styles.leadBadgeText}>HERO</Text>
                              </View>
                            )}
                          </TouchableOpacity>

                          {/* Middle: Slot Position */}
                          <View style={styles.managerInfoCol}>
                            <Text style={[styles.managerSlotTitle, { color: theme.textPrimary }]}>
                              {isFirst ? 'Hero Polaroid (Lead)' : `Polaroid #${index + 1}`}
                            </Text>
                            <Text style={[styles.managerSlotSubtitle, { color: theme.textSecondary }]}>
                              Tap thumbnail to preview
                            </Text>
                          </View>

                          {/* Right: Actions (Move Up, Move Down, Swap, Delete) */}
                          <View style={styles.managerActionsRow}>
                            {/* Reorder Up */}
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() => handleMoveScrapbookPost(index, 'up')}
                              disabled={isFirst}
                              style={[
                                styles.managerActionIconBtn,
                                isFirst && { opacity: 0.25 },
                              ]}
                            >
                              <Ionicons name="chevron-up" size={16} color={theme.textPrimary} />
                            </TouchableOpacity>

                            {/* Reorder Down */}
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() => handleMoveScrapbookPost(index, 'down')}
                              disabled={isLast}
                              style={[
                                styles.managerActionIconBtn,
                                isLast && { opacity: 0.25 },
                              ]}
                            >
                              <Ionicons name="chevron-down" size={16} color={theme.textPrimary} />
                            </TouchableOpacity>

                            {/* Swap Photo */}
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() => handleReplaceScrapbookPhoto(item.id)}
                              style={styles.managerActionIconBtn}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <Ionicons name="camera-reverse-outline" size={16} color="#0284C7" />
                            </TouchableOpacity>

                            {/* Delete Snap */}
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() => handleRemoveScrapbookPost(item.id)}
                              style={styles.managerActionIconBtn}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <Ionicons name="trash-outline" size={16} color="#EF4444" />
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                {/* Footer Controls */}
                <View style={styles.managerFooterRow}>
                  {scrapbookPosts.length < MAX_SCRAPBOOK_SNAPS ? (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={handleAddScrapbookSnap}
                      style={[
                        styles.managerAddMoreBtn,
                        {
                          borderColor: theme.accent,
                          backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : 'rgba(217, 119, 6, 0.08)',
                        },
                      ]}
                    >
                      <Ionicons name="add" size={16} color={theme.accent} />
                      <Text style={[styles.managerAddMoreBtnText, { color: theme.accent }]}>
                        Pin Another Photo ({MAX_SCRAPBOOK_SNAPS - scrapbookPosts.length} slots left)
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.managerFullBar}>
                      <Ionicons name="checkmark-circle" size={16} color="#10B981" />
                      <Text style={[styles.managerFullBarText, { color: theme.textSecondary }]}>
                        All {MAX_SCRAPBOOK_SNAPS} desk slots filled!
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      setIsScrapbookManagerOpen(false);
                    }}
                    style={[styles.managerDoneBtn, { backgroundColor: theme.accent }]}
                  >
                    <Text style={styles.managerDoneBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>
        )}

        {/* Halftone Photo QR Share & Scan Modal */}
        <ProfileQrModal
          visible={isQrModalOpen}
          onClose={() => setIsQrModalOpen(false)}
          name={activeName}
          username={activeUsername}
          discriminator={activeDiscriminator}
          department={activeDepartment}
          campusId={effectiveIsOwner ? (useVaultStore.getState().campusId || 'parul.edu') : profileData?.campusId}
          avatarUri={activeAvatarUri}
          qrPhotoUri={effectiveIsOwner ? savedProfile?.qrPhotoUri : profileData?.qrPhotoUri}
          qrStyle={((effectiveIsOwner ? savedProfile?.qrStyle : profileData?.qrStyle) as QrHalftoneStyle) || 'dark'}
          isOwner={effectiveIsOwner}
          theme={theme}
          onUpdateQrCustomization={({ qrPhotoUri, qrStyle }) => {
            if (!effectiveIsOwner) return;
            useVaultStore.getState().setUserProfile({ qrPhotoUri, qrStyle });
            if (qrPhotoUri && !qrPhotoUri.startsWith('http')) {
              uploadMediaToSupabase(qrPhotoUri, 'avatars')
                .then((cloudUrl) => {
                  if (cloudUrl) {
                    useVaultStore.getState().setUserProfile({ qrPhotoUri: cloudUrl });
                  }
                })
                .catch(() => { });
            }
          }}
          onScanProfile={(identifier, scannedCampusId) => {
            setIsQrModalOpen(false);
            onOpenScannedProfile?.(identifier, scannedCampusId);
          }}
        />

        {/* Owner Gear Settings Sheet (Customize Corner, Blocked Accounts, Log Out) */}
        <Modal
          visible={isGearMenuOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsGearMenuOpen(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setIsGearMenuOpen(false)}
            style={{
              flex: 1,
              backgroundColor: 'rgba(24,24,27,0.5)',
              justifyContent: 'flex-end',
            }}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={(e) => e.stopPropagation()}
              style={{
                backgroundColor: theme.cardBg,
                borderTopLeftRadius: 26,
                borderTopRightRadius: 26,
                paddingHorizontal: 20,
                paddingTop: 12,
                paddingBottom: insets.bottom + 24,
                borderTopWidth: 1,
                borderColor: theme.borderColor,
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: theme.borderColor,
                  alignSelf: 'center',
                  marginBottom: 14,
                }}
              />
              <Text style={{ fontSize: 17, fontWeight: '800', color: theme.textPrimary, marginBottom: 12 }}>
                Desk Settings
              </Text>

              {!isAccountLocked && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    setIsGearMenuOpen(false);
                    handleToggleCustomize();
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 14,
                    borderBottomWidth: 1,
                    borderColor: theme.borderColor,
                  }}
                >
                  <Ionicons name="sparkles-outline" size={20} color={theme.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                      Customize Corner
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      Arrange emojis, theme, anthem &amp; pinned photos
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setIsGearMenuOpen(false);
                  setIsStandingOpen(true);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                  borderBottomWidth: 1,
                  borderColor: theme.borderColor,
                }}
              >
                <Ionicons name={standingMeta.icon} size={20} color={standingMeta.color} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                    Account Standing
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    {underReviewPosts.length > 0
                      ? `${underReviewPosts.length} post${underReviewPosts.length > 1 ? 's' : ''} hidden & under review`
                      : standingMeta.subtitle}
                  </Text>
                </View>
                <View
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 999,
                    backgroundColor: standingMeta.bg,
                    borderWidth: 1,
                    borderColor: standingMeta.border,
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: standingMeta.color }}>
                    {standingMeta.label}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setIsGearMenuOpen(false);
                  setIsBlockedListOpen(true);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                  borderBottomWidth: 1,
                  borderColor: theme.borderColor,
                }}
              >
                <Ionicons name="ban-outline" size={20} color={theme.textPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                    Blocked Accounts
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    {blockedUsers.length === 0
                      ? 'No blocked classmates'
                      : `${blockedUsers.length} blocked`}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setIsGearMenuOpen(false);
                  setFeedbackInitialTab('updates');
                  setIsFeedbackOpen(true);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                  borderBottomWidth: 1,
                  borderColor: theme.borderColor,
                }}
              >
                <Ionicons name="sparkles-outline" size={20} color={theme.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                    Updates, Bugs &amp; Devs
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    What&apos;s new, report bugs &amp; reach us
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setIsGearMenuOpen(false);
                  setIsAboutOpen(true);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                  borderBottomWidth: 1,
                  borderColor: theme.borderColor,
                }}
              >
                <Ionicons name="information-circle-outline" size={20} color={theme.textPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                    About
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Privacy Policy, Terms &amp; App Info
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setIsGearMenuOpen(false);
                  onClose();
                  useVaultStore.getState().signOut();
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                  borderBottomWidth: 1,
                  borderColor: theme.borderColor,
                }}
              >
                <Ionicons name="log-out-outline" size={20} color="#EF4444" />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#EF4444', flex: 1 }}>
                  Log Out
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setIsGearMenuOpen(false);
                  setIsDeleteConfirmOpen(true);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                }}
              >
                <Ionicons name="trash-outline" size={20} color="#DC2626" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#DC2626' }}>
                    Delete Account
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                    Permanently erase profile, Pebble &amp; Scrapbook posts
                  </Text>
                </View>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Instagram-style Blocked Accounts Management Screen */}
        <Modal
          visible={isBlockedListOpen}
          animationType="slide"
          transparent={false}
          onRequestClose={() => setIsBlockedListOpen(false)}
        >
          <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 18,
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderColor: theme.borderColor,
              }}
            >
              <TouchableOpacity
                onPress={() => setIsBlockedListOpen(false)}
                style={[
                  styles.circleActionBtn,
                  { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                ]}
              >
                <Ionicons name="arrow-back" size={20} color={theme.textPrimary} />
              </TouchableOpacity>
              <Text style={{ fontSize: 16.5, fontWeight: '800', color: theme.textPrimary }}>
                Blocked Accounts
              </Text>
              <View style={{ width: 38 }} />
            </View>

            <ScrollView
              contentContainerStyle={{ padding: 18, gap: 10, paddingBottom: insets.bottom + 32 }}
            >
              {blockedUsers.length === 0 ? (
                <View style={{ alignItems: 'center', paddingTop: 64, paddingHorizontal: 24 }}>
                  <Ionicons name="shield-checkmark-outline" size={42} color={theme.textSecondary} />
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: '700',
                      color: theme.textPrimary,
                      marginTop: 12,
                      marginBottom: 6,
                    }}
                  >
                    No blocked accounts
                  </Text>
                  <Text style={{ fontSize: 13, color: theme.textSecondary, textAlign: 'center' }}>
                    Anyone you block from a Pebble, Scrapbook post, or Profile Desk will show up here.
                  </Text>
                </View>
              ) : (
                blockedUsers.map((entry) => (
                  <View
                    key={entry.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      backgroundColor: theme.cardBg,
                      borderWidth: 1,
                      borderColor: theme.borderColor,
                      borderRadius: 16,
                      padding: 12,
                    }}
                  >
                    {entry.blockedAvatar ? (
                      <Image
                        source={{ uri: entry.blockedAvatar }}
                        style={{ width: 42, height: 42, borderRadius: 21 }}
                      />
                    ) : (
                      <View
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 21,
                          backgroundColor: theme.borderColor,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ fontWeight: '800', color: theme.textPrimary }}>
                          {(entry.blockedName || entry.blockedHandle || 'S')[0].toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14.5, fontWeight: '700', color: theme.textPrimary }}>
                        {entry.blockedName || entry.blockedHandle}
                      </Text>
                      {Boolean(entry.blockedHandle) && (
                        <Text style={{ fontSize: 12.5, color: theme.textSecondary }}>
                          @{entry.blockedHandle}
                        </Text>
                      )}
                    </View>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => {
                        safeHaptics.impactLight();
                        unblockUser(entry.blockedId);
                        showToast(`Unblocked @${entry.blockedHandle || entry.blockedName}`);
                      }}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 999,
                        borderWidth: 1.2,
                        borderColor: theme.borderColor,
                        backgroundColor: theme.bg,
                      }}
                    >
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.textPrimary }}>
                        Unblock
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </Modal>

        {/* Discord-style Account Standing Modal */}
        <Modal
          visible={isStandingOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setIsStandingOpen(false)}
        >
          <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 12 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 20,
                paddingBottom: 14,
                borderBottomWidth: 1,
                borderColor: theme.borderColor,
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary }}>
                Account Standing
              </Text>
              <TouchableOpacity
                onPress={() => setIsStandingOpen(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: theme.cardBg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="close" size={20} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
              <View
                style={{
                  backgroundColor: theme.cardBg,
                  borderRadius: 20,
                  padding: 18,
                  borderWidth: 1.5,
                  borderColor: standingMeta.border,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      backgroundColor: standingMeta.bg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name={standingMeta.icon} size={24} color={standingMeta.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 17, fontWeight: '800', color: theme.textPrimary }}>
                      {standingMeta.headline}
                    </Text>
                  </View>
                </View>

                <Text style={{ fontSize: 13.5, lineHeight: 19.5, color: theme.textSecondary, marginBottom: 16 }}>
                  {standingMeta.summary}
                </Text>

                {/* 4-tier Discord-style Standing Meter */}
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                  {[
                    { key: 'All Good', color: '#10B981' },
                    { key: 'Limited', color: '#F59E0B' },
                    { key: 'At Risk', color: '#EA580C' },
                    { key: 'Suspended', color: '#DC2626' },
                  ].map((tier, idx) => {
                    const isActive = idx === standingMeta.tierIndex;
                    const isPassed = idx <= standingMeta.tierIndex;
                    return (
                      <View key={tier.key} style={{ flex: 1, alignItems: 'center' }}>
                        <View
                          style={{
                            width: '100%',
                            height: isActive ? 8 : 6,
                            borderRadius: 4,
                            backgroundColor: isPassed ? tier.color : theme.borderColor,
                            opacity: isActive ? 1 : isPassed ? 0.55 : 0.45,
                            marginBottom: 6,
                          }}
                        />
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: isActive ? '800' : '600',
                            color: isActive ? tier.color : theme.textSecondary,
                          }}
                        >
                          {tier.key}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {underReviewPosts.length > 0 && (
                <View
                  style={{
                    backgroundColor: theme.cardBg,
                    borderRadius: 20,
                    padding: 18,
                    borderWidth: 1.5,
                    borderColor: '#FDE68A',
                    gap: 12,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="eye-off-outline" size={18} color="#D97706" />
                    <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#92400E' }}>
                      Posts Under Review ({underReviewPosts.length})
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12.5, lineHeight: 18, color: theme.textSecondary }}>
                    These posts received multiple reports and are temporarily hidden from campus while moderators review them. If no guidelines were broken, they will reappear automatically.
                  </Text>
                  {underReviewPosts.map((post) => (
                    <View
                      key={post.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        padding: 10,
                        borderRadius: 12,
                        backgroundColor: theme.bg,
                        borderWidth: 1,
                        borderColor: theme.borderColor,
                      }}
                    >
                      {Boolean(post.mediaUri) && (
                        <Image
                          source={{ uri: post.mediaUri }}
                          style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#E5E7EB' }}
                        />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: theme.textPrimary }}>
                          {post.caption}
                        </Text>
                        <Text style={{ fontSize: 11.5, color: '#D97706', fontWeight: '700', marginTop: 2 }}>
                          {post.targetType === 'pebble' ? 'Pebble' : 'Scrapbook'} • Hidden &amp; In Review
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              <View
                style={{
                  backgroundColor: theme.cardBg,
                  borderRadius: 20,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: theme.borderColor,
                  gap: 12,
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}>
                  What keeps your standing All Good
                </Text>
                {[
                  { icon: 'id-card-outline' as const, text: 'Use your real name — never impersonate another student.' },
                  { icon: 'heart-outline' as const, text: 'Keep Pebble & Scrapbook respectful — no harassment or NSFW.' },
                  { icon: 'sparkles-outline' as const, text: 'No spam or abusive reporting on campus boards.' },
                ].map((rule, idx) => (
                  <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name={rule.icon} size={18} color={theme.accent} />
                    <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: theme.textSecondary }}>
                      {rule.text}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        </Modal>

        {/* Instagram-style About Modal (Privacy Policy, Terms of Service, App Updates) */}
        <Modal
          visible={isAboutOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setIsAboutOpen(false)}
        >
          <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 12 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 20,
                paddingBottom: 14,
                borderBottomWidth: 1,
                borderColor: theme.borderColor,
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: '800', color: theme.textPrimary }}>
                About
              </Text>
              <TouchableOpacity
                onPress={() => setIsAboutOpen(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: theme.cardBg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="close" size={20} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <View style={{ padding: 20 }}>
              <View
                style={{
                  backgroundColor: theme.cardBg,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: theme.borderColor,
                  overflow: 'hidden',
                }}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    setIsAboutOpen(false);
                    setLegalDoc('privacy');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    padding: 16,
                    borderBottomWidth: 1,
                    borderColor: theme.borderColor,
                  }}
                >
                  <Ionicons name="lock-closed-outline" size={20} color={theme.textPrimary} />
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                    Privacy Policy
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    setIsAboutOpen(false);
                    setLegalDoc('terms');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    padding: 16,
                    borderBottomWidth: 1,
                    borderColor: theme.borderColor,
                  }}
                >
                  <Ionicons name="document-text-outline" size={20} color={theme.textPrimary} />
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                    Terms of Service
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    setIsAboutOpen(false);
                    setFeedbackInitialTab('updates');
                    setIsFeedbackOpen(true);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    padding: 16,
                  }}
                >
                  <Ionicons name="sparkles-outline" size={20} color={theme.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
                      App Updates
                    </Text>
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      ble;p v1.0.4 · Tap to view changelog
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: '#ECFDF5',
                      borderWidth: 1,
                      borderColor: '#A7F3D0',
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#10B981' }}>
                      Up to date
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <LegalModal
          visible={Boolean(legalDoc)}
          initialDoc={legalDoc || 'privacy'}
          onClose={() => setLegalDoc(null)}
        />

        <FeedbackUpdatesModal
          visible={isFeedbackOpen}
          initialTab={feedbackInitialTab}
          onClose={() => setIsFeedbackOpen(false)}
          userId={currentUserId || undefined}
          username={savedProfile?.username || undefined}
          campusId={savedProfile?.campusId || undefined}
          onOpenDevProfile={(handle) => {
            setIsFeedbackOpen(false);
            onOpenScannedProfile?.(handle);
          }}
          theme={theme}
        />

        {/* Themed Campus Crew Polaroid Grid Modal */}
        <Modal
          visible={isOwnerFriendsModalOpen}
          transparent={false}
          animationType="slide"
          onRequestClose={() => setIsOwnerFriendsModalOpen(false)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: theme.bg,
              paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 36 : 12),
              paddingBottom: insets.bottom,
            }}
          >
            {/* Header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12 }}>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setIsOwnerFriendsModalOpen(false)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: theme.cardBg,
                  borderWidth: 1,
                  borderColor: theme.borderColor,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="arrow-back" size={19} color={theme.textPrimary} />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 19, fontWeight: '800', color: theme.textPrimary, letterSpacing: -0.3 }}>
                  {effectiveIsOwner ? 'Your Crew' : `${activeName.split(' ')[0]}'s Crew`}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {displayedCrew.length} {displayedCrew.length === 1 ? 'friend' : 'friends'}
                  {!effectiveIsOwner && mutualFriends.length > 0 ? ` · ${mutualFriends.length} mutual` : ''}
                </Text>
              </View>
              {!effectiveIsOwner && (
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={handlePeerFriendAction}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 13,
                    paddingVertical: 8,
                    borderRadius: 16,
                    backgroundColor:
                      peerFriendStatus === 'friends'
                        ? isDark
                          ? 'rgba(16, 185, 129, 0.22)'
                          : '#ECFDF5'
                        : peerFriendStatus === 'outgoing'
                        ? theme.cardBg
                        : theme.accent,
                    borderWidth: 1,
                    borderColor:
                      peerFriendStatus === 'friends'
                        ? 'rgba(16, 185, 129, 0.4)'
                        : peerFriendStatus === 'outgoing'
                        ? theme.borderColor
                        : theme.accent,
                  }}
                >
                  <Ionicons
                    name={
                      peerFriendStatus === 'friends'
                        ? 'checkmark-circle'
                        : peerFriendStatus === 'outgoing'
                        ? 'time-outline'
                        : 'person-add'
                    }
                    size={14}
                    color={
                      peerFriendStatus === 'friends'
                        ? '#10B981'
                        : peerFriendStatus === 'outgoing'
                        ? theme.textSecondary
                        : '#FFFFFF'
                    }
                  />
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: '800',
                      color:
                        peerFriendStatus === 'friends'
                          ? '#10B981'
                          : peerFriendStatus === 'outgoing'
                          ? theme.textSecondary
                          : '#FFFFFF',
                    }}
                  >
                    {peerFriendStatus === 'friends'
                      ? 'Friends'
                      : peerFriendStatus === 'outgoing'
                      ? 'Requested'
                      : peerFriendStatus === 'incoming'
                      ? 'Accept'
                      : 'Add Friend'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Mutual | All Crew Filter on Peer Desks */}
            {!effectiveIsOwner && mutualFriends.length > 0 && (
              <View
                style={{
                  flexDirection: 'row',
                  marginHorizontal: 18,
                  marginBottom: 12,
                  padding: 3,
                  borderRadius: 16,
                  backgroundColor: theme.cardBg,
                  borderWidth: 1,
                  borderColor: theme.borderColor,
                }}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setCrewSheetTab('mutual')}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 13,
                    alignItems: 'center',
                    backgroundColor: crewSheetTab === 'mutual' ? theme.accent : 'transparent',
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: crewSheetTab === 'mutual' ? '#FFFFFF' : theme.textSecondary }}>
                    Mutual ({mutualFriends.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setCrewSheetTab('all')}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 13,
                    alignItems: 'center',
                    backgroundColor: crewSheetTab === 'all' ? theme.accent : 'transparent',
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: crewSheetTab === 'all' ? '#FFFFFF' : theme.textSecondary }}>
                    All Crew ({displayedCrew.length})
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {displayedCrew.length > 4 && (
              <View style={{ paddingHorizontal: 18, marginBottom: 12 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: theme.cardBg,
                    borderWidth: 1,
                    borderColor: theme.borderColor,
                    borderRadius: 14,
                    paddingHorizontal: 12,
                    height: 40,
                    gap: 8,
                  }}
                >
                  <Ionicons name="search" size={16} color={theme.textSecondary} />
                  <TextInput
                    value={friendsSearchQuery}
                    onChangeText={setFriendsSearchQuery}
                    placeholder="Find a friend..."
                    placeholderTextColor={theme.textSecondary}
                    style={{ flex: 1, fontSize: 14, color: theme.textPrimary }}
                  />
                </View>
              </View>
            )}

            <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
              {(() => {
                const baseList =
                  !effectiveIsOwner && crewSheetTab === 'mutual' ? mutualFriends : displayedCrew;
                const filtered = baseList.filter((f) => {
                  const q = friendsSearchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return f.name.toLowerCase().includes(q) || f.handle.toLowerCase().includes(q);
                });

                if (filtered.length === 0) {
                  return (
                    <View style={{ alignItems: 'center', paddingTop: 56, paddingHorizontal: 28, gap: 10 }}>
                      <View
                        style={{
                          width: 58,
                          height: 58,
                          borderRadius: 29,
                          backgroundColor: theme.cardBg,
                          borderWidth: 1,
                          borderColor: theme.borderColor,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name="people-outline" size={26} color={theme.accent} />
                      </View>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
                        No friends here yet
                      </Text>
                      <Text style={{ fontSize: 13.5, color: theme.textSecondary, textAlign: 'center', lineHeight: 19 }}>
                        Tap Add Friend on any classmate’s Desk or scan their QR code to grow your crew.
                      </Text>
                    </View>
                  );
                }

                const mutualSet = new Set(mutualFriends.map((m) => m.id.toLowerCase()));
                return (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
                    {filtered.map((friend, idx) => {
                      const tilt = idx % 2 === 0 ? '-1.2deg' : '1.2deg';
                      const isMutual = !effectiveIsOwner && mutualSet.has(friend.id.toLowerCase());
                      return (
                        <TouchableOpacity
                          key={friend.friendshipId || friend.id}
                          activeOpacity={0.84}
                          onPress={() => {
                            safeHaptics.impactLight();
                            setIsOwnerFriendsModalOpen(false);
                            onOpenScannedProfile?.(friend.handle || friend.id);
                          }}
                          style={{
                            width: '48%',
                            padding: 10,
                            paddingBottom: 14,
                            borderRadius: 16,
                            backgroundColor: theme.cardBg,
                            borderWidth: 1,
                            borderColor: theme.borderColor,
                            shadowColor: '#000',
                            shadowOpacity: 0.08,
                            shadowRadius: 8,
                            shadowOffset: { width: 0, height: 3 },
                            elevation: 3,
                            transform: [{ rotate: tilt }],
                          }}
                        >
                          {/* Photo Frame */}
                          <View
                            style={{
                              width: '100%',
                              aspectRatio: 1,
                              borderRadius: 11,
                              overflow: 'hidden',
                              backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F4F4F5',
                              marginBottom: 9,
                            }}
                          >
                            {friend.avatar ? (
                              <Image source={{ uri: friend.avatar }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                            ) : (
                              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: `${theme.accent}20` }}>
                                <Text style={{ fontSize: 24, fontWeight: '800', color: theme.accent }}>
                                  {friend.name.slice(0, 2).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            {isMutual && (
                              <View
                                style={{
                                  position: 'absolute',
                                  top: 6,
                                  left: 6,
                                  paddingHorizontal: 7,
                                  paddingVertical: 3,
                                  borderRadius: 8,
                                  backgroundColor: 'rgba(24, 24, 27, 0.78)',
                                }}
                              >
                                <Text style={{ color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' }}>MUTUAL</Text>
                              </View>
                            )}
                            {effectiveIsOwner && (
                              <TouchableOpacity
                                activeOpacity={0.8}
                                onPress={(e) => {
                                  e.stopPropagation?.();
                                  safeHaptics.impactLight();
                                  setFriendActionConfirm({
                                    mode: 'unfriend',
                                    friendshipId: friend.friendshipId,
                                    name: friend.name,
                                    avatar: friend.avatar,
                                  });
                                }}
                                style={{
                                  position: 'absolute',
                                  top: 6,
                                  right: 6,
                                  width: 24,
                                  height: 24,
                                  borderRadius: 12,
                                  backgroundColor: 'rgba(24, 24, 27, 0.68)',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Ionicons name="close" size={13} color="#FFFFFF" />
                              </TouchableOpacity>
                            )}
                          </View>

                          <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '800', color: theme.textPrimary }}>
                            {friend.name}
                          </Text>
                          <Text numberOfLines={1} style={{ fontSize: 12, color: theme.textSecondary, marginTop: 1 }}>
                            {friend.handle ? `@${friend.handle.replace(/^@/, '')}` : 'Campus crew'}
                          </Text>
                          {Boolean(friend.department) && (
                            <Text numberOfLines={1} style={{ fontSize: 10.5, fontWeight: '700', color: theme.accent, marginTop: 4 }}>
                              {friend.department}
                            </Text>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                );
              })()}
            </ScrollView>
          </View>
        </Modal>

        {/* Themed Friend Action Confirmation Sheet (Cancel Request / Unfriend) */}
        <Modal
          visible={Boolean(friendActionConfirm)}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setFriendActionConfirm(null)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setFriendActionConfirm(null)}
            style={{
              flex: 1,
              backgroundColor: 'rgba(0, 0, 0, 0.45)',
              justifyContent: 'center',
              alignItems: 'center',
              paddingHorizontal: 28,
            }}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={(e) => e.stopPropagation?.()}
              style={{
                width: '100%',
                maxWidth: 320,
                borderRadius: 24,
                backgroundColor: theme.cardBg,
                borderWidth: 1,
                borderColor: theme.borderColor,
                padding: 20,
                alignItems: 'center',
                shadowColor: '#000',
                shadowOpacity: 0.18,
                shadowRadius: 18,
                shadowOffset: { width: 0, height: 8 },
                elevation: 10,
              }}
            >
              {friendActionConfirm?.avatar ? (
                <Image
                  source={{ uri: friendActionConfirm.avatar }}
                  style={{ width: 52, height: 52, borderRadius: 26, marginBottom: 12 }}
                />
              ) : (
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    backgroundColor: `${theme.accent}18`,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 12,
                  }}
                >
                  <Ionicons
                    name={friendActionConfirm?.mode === 'cancel' ? 'time-outline' : 'person-remove-outline'}
                    size={24}
                    color={theme.accent}
                  />
                </View>
              )}

              <Text style={{ fontSize: 17, fontWeight: '800', color: theme.textPrimary, textAlign: 'center' }}>
                {friendActionConfirm?.mode === 'cancel'
                  ? `Cancel request to ${friendActionConfirm.name}?`
                  : `Remove ${friendActionConfirm?.name} from Crew?`}
              </Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary, textAlign: 'center', lineHeight: 18, marginTop: 6, marginBottom: 18 }}>
                {friendActionConfirm?.mode === 'cancel'
                  ? 'You can always send them another request later.'
                  : 'You won’t see each other’s Friends-only Pebbles anymore.'}
              </Text>

              <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setFriendActionConfirm(null)}
                  style={{
                    flex: 1,
                    paddingVertical: 11,
                    borderRadius: 14,
                    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F4F4F5',
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.textPrimary }}>Keep</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => {
                    if (!friendActionConfirm) return;
                    safeHaptics.impactMedium();
                    const target = friendActionConfirm;
                    setFriendActionConfirm(null);
                    removeFriendshipById(target.friendshipId);
                    showToast(
                      target.mode === 'cancel'
                        ? `Cancelled request to ${target.name}`
                        : `Removed ${target.name} from Crew`
                    );
                  }}
                  style={{
                    flex: 1,
                    paddingVertical: 11,
                    borderRadius: 14,
                    backgroundColor: '#EF4444',
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#FFFFFF' }}>
                    {friendActionConfirm?.mode === 'cancel' ? 'Cancel' : 'Remove'}
                  </Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Delete Account Confirmation Modal */}
        <Modal
          visible={isDeleteConfirmOpen}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!isDeletingAccount) setIsDeleteConfirmOpen(false);
          }}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => !isDeletingAccount && setIsDeleteConfirmOpen(false)}
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.55)',
              justifyContent: 'center',
              padding: 24,
            }}
          >
            <TouchableOpacity
              activeOpacity={1}
              style={{
                backgroundColor: theme.cardBg,
                borderRadius: 24,
                padding: 22,
                borderWidth: 1.5,
                borderColor: '#FECACA',
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 16,
                  backgroundColor: '#FEE2E2',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                }}
              >
                <Ionicons name="trash-outline" size={24} color="#DC2626" />
              </View>
              <Text style={{ fontSize: 19, fontWeight: '800', color: theme.textPrimary, marginBottom: 8 }}>
                Delete your account?
              </Text>
              <Text style={{ fontSize: 13.5, lineHeight: 20, color: theme.textSecondary, marginBottom: 20 }}>
                This will permanently delete your <Text style={{ fontWeight: '800', color: theme.textPrimary }}>@{activeUsername}</Text> Desk, Pebble drops, and Scrapbook posts. This cannot be undone.
              </Text>

              <TouchableOpacity
                activeOpacity={0.85}
                disabled={isDeletingAccount}
                onPress={async () => {
                  setIsDeletingAccount(true);
                  const res = await useVaultStore.getState().deleteAccount();
                  setIsDeletingAccount(false);
                  if (!res.success) {
                    showToast(res.error || 'Could not delete account.');
                    return;
                  }
                  setIsDeleteConfirmOpen(false);
                  onClose();
                }}
                style={{
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: '#DC2626',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 10,
                  opacity: isDeletingAccount ? 0.65 : 1,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>
                  {isDeletingAccount ? 'Deleting Account...' : 'Delete Permanently'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isDeletingAccount}
                onPress={() => setIsDeleteConfirmOpen(false)}
                style={{
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: theme.bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: theme.borderColor,
                }}
              >
                <Text style={{ color: theme.textPrimary, fontSize: 14.5, fontWeight: '700' }}>
                  Keep Account
                </Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Visitor Report & Block Sheet */}
        <SafetyActionSheet
          visible={Boolean(safetyTarget)}
          target={safetyTarget}
          onClose={() => setSafetyTarget(null)}
        />

        {/* Floating Toast Feedback Bar */}
        {toastMessage && (
          <View style={styles.floatingToastBar} pointerEvents="none">
            <Text style={styles.floatingToastText}>{toastMessage}</Text>
          </View>
        )}
      </RNAnimated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
  },
  sheetDragHandleWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 0,
  },
  sheetDragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 4,
    height: 42,
    zIndex: 10,
    position: 'relative',
  },
  circleActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    zIndex: 10,
  },
  cornerTitleWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    zIndex: 1,
  },
  cornerTitleSpark: {
    fontSize: 11,
    fontWeight: '800',
  },
  cornerTitleText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },

  // ============================================================
  // 1. SEAMLESS CORNER CANVAS
  // ============================================================
  deskStageWrapper: {
    marginBottom: 16,
    alignItems: 'center',
  },
  cornerCanvasStage: {
    width: STAGE_WIDTH,
    height: STAGE_HEIGHT,
    borderRadius: 28,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  cornerCanvasStageCustomizing: {
    borderStyle: 'dashed',
    borderWidth: 1.5,
  },
  decoratingGuideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
  },
  decoratingGuideText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
    opacity: 0.7,
  },
  // Anchored Desk Centerpiece
  anchoredCenterpiece: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 15,
    paddingTop: 8,
  },
  avatarCardCenter: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 15,
  },
  avatarFrame: {
    width: 122,
    height: 122,
    borderRadius: 36,
    borderWidth: 3.5,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
    backgroundColor: '#E7E5E4',
    position: 'relative',
  },
  avatarPhoto: {
    width: '100%',
    height: '100%',
  },
  avatarEditCameraBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },

  // Tilted "that's me" Olive Capsule Pill
  tiltedPillAnchor: {
    position: 'absolute',
    bottom: -11,
    right: -18,
    zIndex: 25,
  },
  tiltedPillCapsule: {
    backgroundColor: '#857422',
    paddingHorizontal: 13,
    paddingVertical: 5.5,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 5,
    elevation: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiltedPillContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tiltedPillText: {
    color: '#FFF7D2',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  tiltedPillInput: {
    color: '#FFF7D2',
    fontSize: 12,
    fontWeight: '700',
    padding: 0,
    minWidth: 54,
  },
  retroCursorWrap: {
    position: 'absolute',
    bottom: -13,
    right: 12,
    zIndex: 30,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 6,
  },
  inlineBubbleEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },

  // Centerpiece Name Block
  canvasNameBlockWrap: {
    marginTop: 22,
    alignItems: 'center',
  },

  // Centerpiece Username Handle
  canvasUsernameWrap: {
    marginTop: 2,
    alignItems: 'center',
  },
  usernamePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  studentMetaBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  studentDeptBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  studentDeptBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  studentSpotBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  studentSpotBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  studentBioText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    textAlign: 'center',
    paddingHorizontal: 6,
    maxWidth: 280,
  },
  bioClickWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 6,
    paddingHorizontal: 8,
    maxWidth: 320,
  },
  inlineBioEditBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 12,
    maxWidth: 320,
    alignSelf: 'center',
  },
  inlineBioInput: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderBottomWidth: 1.5,
    minWidth: 160,
    maxWidth: 260,
  },
  bioDoneIconBtn: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  usernameText: {
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: 0.25,
  },
  inlineUsernameEditBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  atSymbol: {
    fontSize: 14,
    fontWeight: '700',
  },
  inlineUsernameInput: {
    fontSize: 14,
    fontWeight: '600',
    borderBottomWidth: 1.5,
    paddingVertical: 1,
    paddingHorizontal: 4,
    minWidth: 90,
  },
  usernameDiscriminator: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  discriminatorRerollBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 12,
    borderWidth: 1,
    marginLeft: 4,
  },
  discriminatorTagText: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  // Centerpiece Minimalist Social Links (Frameless & Cohesive Spacing)
  canvasSocialsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 12,
  },
  socialTile: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    backgroundColor: 'transparent',
  },
  socialEditDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  socialAddTile: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Emojis Anchor
  emojiStickerAnchor: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 3,
  },
  deleteBadgeChip: {
    position: 'absolute',
    top: -7,
    right: -7,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    zIndex: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 6,
  },
  vinylEmojiContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Curious "play?" / "♫" Floating Sticker Pill (Aesthetic Purple Palette)
  vinylCuriousPill: {
    position: 'absolute',
    bottom: -6,
    right: -6,
    backgroundColor: '#8B5CF6',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  vinylPlayingActivePill: {
    paddingHorizontal: 4.5,
    paddingVertical: 2.5,
    minWidth: 17,
    minHeight: 17,
  },
  vinylInnerPlayState: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
  },
  vinylInnerMusicState: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  vinylCuriousPillText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  // Disco Ball Sparkle Spin Styles
  discoEmojiContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  discoAuraGlow: {
    position: 'absolute',
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(192, 132, 252, 0.42)',
    zIndex: -1,
  },
  discoSparkleParticle: {
    position: 'absolute',
    fontWeight: '900',
    zIndex: 10,
    textShadowColor: 'rgba(255, 255, 255, 0.85)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },

  // Sticker Shelf
  presetDrawerContainer: {
    width: STAGE_WIDTH,
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    marginTop: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  customizeDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  paletteHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  paletteHeaderText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  themeSwatchesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  themeCircleBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  themeCircleSelected: {
    borderWidth: 2,
    transform: [{ scale: 1.12 }],
  },
  themeInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  resetDeskBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
  },
  resetDeskText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  drawerDivider: {
    height: 1,
    width: '100%',
    marginBottom: 8,
    opacity: 0.6,
  },
  presetCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  presetFilterTabs: {
    flexDirection: 'row',
    gap: 6,
  },
  presetTabBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  presetTabBtnText: {
    fontSize: 9,
    fontWeight: '800',
  },
  presetsScrollContent: {
    gap: 8,
    paddingRight: 6,
    paddingVertical: 2,
  },
  presetEmojiTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  anthemWidgetContainer: {
    height: 142,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 3,
  },
  anthemWidgetDocked: {
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderTopWidth: 0,
    marginTop: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  anthemWidgetArtworkWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '46%',
    overflow: 'hidden',
  },
  anthemWidgetArtworkImg: {
    width: '100%',
    height: '100%',
  },
  anthemWidgetStickerBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 25,
    height: 25,
    borderRadius: 12.5,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
    elevation: 1,
  },
  anthemWidgetContent: {
    marginLeft: '35%',
    paddingRight: 18,
    paddingLeft: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anthemWidgetTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
    maxWidth: '92%',
  },
  anthemWidgetArtist: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 3,
    marginBottom: 10,
    opacity: 0.82,
  },
  anthemWidgetProgressBarTouchArea: {
    width: '84%',
    height: 16,
    justifyContent: 'center',
  },
  anthemWidgetProgressBarBg: {
    height: 4.5,
    borderRadius: 2.5,
    overflow: 'hidden',
    width: '100%',
  },
  anthemWidgetProgressBarFill: {
    height: '100%',
    borderRadius: 2.5,
  },
  anthemCardEditIconsRow: {
    position: 'absolute',
    top: 9,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    zIndex: 10,
  },
  anthemCardIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anthemWidgetControlsRow: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
  },
  anthemWidgetCenterPlayBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  anthemEmptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  anthemEmptyIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anthemEmptyTitle: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    letterSpacing: -0.1,
  },
  anthemEmptyAddIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Instagram-style Waveform Scrubber ("Bit Waves")
  waveformContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150, 150, 150, 0.25)',
  },
  waveformBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  waveformActiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 2,
  },
  waveformActiveBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  waveformHintText: {
    fontSize: 10.5,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  waveformBox: {
    height: 60,
    borderRadius: 14,
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  waveformBarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: '100%',
    paddingHorizontal: 8,
  },
  instaScrubberTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  instaDurationPillCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  instaDurationPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  instaMiniTrackContainer: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  instaMiniTrackBg: {
    height: 2.5,
    borderRadius: 1.5,
    position: 'relative',
    width: '100%',
  },
  instaMiniHookDot: {
    position: 'absolute',
    top: -2,
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
    marginLeft: -3,
  },
  instaMiniActivePill: {
    position: 'absolute',
    top: -1.5,
    left: 0,
    height: 5.5,
    width: 14,
    borderRadius: 3,
  },
  instaCirclePlayBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  windowFrameOnHook: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#EC4899',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 8,
    elevation: 5,
  },
  windowFrameOffHook: {
    borderRadius: 14,
    borderWidth: 2,
  },
  waveformWindowFrame: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 14,
    borderWidth: 2,
    justifyContent: 'center',
  },
  waveformGripHandle: {
    position: 'absolute',
    top: '50%',
    marginTop: -14,
    width: 5,
    height: 28,
    borderRadius: 999,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playheadNeedleContainer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  playheadNeedleLine: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    width: 2,
    borderRadius: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.5,
    shadowRadius: 2,
  },
  playheadNeedleCap: {
    position: 'absolute',
    top: 1,
    width: 6,
    height: 6,
    borderRadius: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.5,
    shadowRadius: 1.5,
  },
  waveformScaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
    paddingHorizontal: 4,
  },
  waveformScaleLabel: {
    fontSize: 9,
    fontWeight: '600',
  },
  waveformControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  waveformNudgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  waveformNudgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  waveformNudgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  waveformAuditionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  waveformAuditionPillText: {
    fontSize: 11,
    fontWeight: '700',
  },

  // ============================================================
  // 2. IN-PLACE USER EDITORIAL IDENTITY
  // ============================================================
  identitySection: {
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 4,
  },
  titleClickWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 6,
  },
  profileTitle: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  editPencilBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  inlineNameEditBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  inlineNameInput: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 27,
    fontWeight: '800',
    borderBottomWidth: 2,
    paddingBottom: 2,
    minWidth: 120,
  },
  nameDoneIconBtn: {
    marginLeft: 6,
  },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  tagPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  // ============================================================
  // 3. PROFILE ANTHEM
  // ============================================================
  sectionBlock: {
    marginBottom: 18,
    width: '100%',
  },
  anthemPlayerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  anthemDiscThumbWrap: {
    position: 'relative',
    marginRight: 14,
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anthemAlbumCoverSquare: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    zIndex: 2,
    backgroundColor: '#E4E4E7',
  },
  anthemVinylPeek: {
    position: 'absolute',
    top: 3,
    right: -7,
    width: 42,
    height: 42,
    borderRadius: 21,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anthemVinylOuterRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#18181B',
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anthemVinylCenterLabel: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  hiddenAudioVideoView: {
    width: 1,
    height: 1,
    opacity: 0,
    position: 'absolute',
    top: -100,
  },
  anthemPlayOverlay: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    zIndex: 5,
  },
  anthemPlayOverlayActive: {
    backgroundColor: '#8B5CF6',
  },
  anthemMeta: {
    flex: 1,
  },
  anthemLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  anthemLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  anthemLiveIndicator: {
    fontSize: 9,
    fontWeight: '800',
    color: '#10B981',
  },
  anthemTitle: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  anthemArtist: {
    fontSize: 12,
    fontWeight: '600',
  },
  audioWavePill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anthemEditActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  anthemTrashChip: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ============================================================
  // 4. STATS BAR (Campus Reach & Reactions)
  // ============================================================
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderRadius: 20,
    paddingVertical: 14,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIconWrap: {
    marginBottom: 3,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  statSubBadge: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  statDivider: {
    width: 1,
    height: 32,
  },

  // ============================================================
  // 5. PINNED TO MY DESK PHOTOCARD
  // ============================================================
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  sectionSubtitle: {
    fontSize: 11,
    fontWeight: '600',
  },

  // ============================================================
  // 5. SCRAPBOOK PHOTO STRIP & POLAROID STYLES
  // ============================================================
  scrapbookHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrapbookCountTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  scrapbookCountTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scrapbookHeaderRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  manageSnapHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 14,
    borderWidth: 1,
  },
  manageSnapHeaderText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  addSnapHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 14,
    borderWidth: 1,
  },
  addSnapHeaderText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  snapFullBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  snapFullBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 0.5,
  },

  // Empty State
  scrapbookEmptyBox: {
    marginTop: 10,
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrapbookEmptyIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  scrapbookEmptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  scrapbookEmptySub: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 14,
    paddingHorizontal: 16,
    lineHeight: 17,
  },
  scrapbookEmptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
  },
  scrapbookEmptyBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },

  // 2-Column Grid Polaroid Style
  polaroidTwoColGrid: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
    width: '100%',
  },
  polaroidGridCol: {
    flex: 1,
    gap: 14,
  },
  polaroidGridCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    paddingTop: 8,
    paddingHorizontal: 7,
    paddingBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    shadowColor: '#2C2520',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
    position: 'relative',
    marginBottom: 4,
  },
  polaroidCardWashiTape: {
    position: 'absolute',
    top: -6,
    alignSelf: 'center',
    width: 38,
    height: 12,
    backgroundColor: 'rgba(251, 146, 60, 0.45)',
    borderRadius: 2,
    borderWidth: 0.5,
    borderColor: 'rgba(234, 88, 12, 0.3)',
    zIndex: 10,
  },
  polaroidGridPhotoWrap: {
    width: '100%',
    height: 142,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: '#1E1E24',
    position: 'relative',
  },
  polaroidSingleHeroCard: {
    width: '100%',
    maxWidth: 300,
    alignSelf: 'center',
    marginTop: 12,
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: 12,
  },
  polaroidSinglePhotoWrap: {
    width: '100%',
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#1E1E24',
    position: 'relative',
  },
  polaroidGridPhotoImg: {
    width: '100%',
    height: '100%',
  },
  polaroidGridDeleteBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(239, 68, 68, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 4,
  },
  polaroidGridChin: {
    paddingTop: 8,
    paddingHorizontal: 2,
  },
  polaroidFilmStamp: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: '#A1A1AA',
    textAlign: 'right',
    paddingVertical: 2,
  },
  polaroidGridCaption: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    color: '#1C1917',
    fontStyle: 'italic',
    letterSpacing: -0.2,
    marginBottom: 5,
  },
  polaroidGridMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  feedInheritedPill: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  feedInheritedPillText: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#EA580C',
    letterSpacing: 0.3,
  },
  polaroidLocationText: {
    fontSize: 9.5,
    color: '#78716C',
    fontWeight: '600',
    flex: 1,
  },
  polaroidSparksCount: {
    fontSize: 10,
    fontWeight: '700',
    color: '#EA580C',
  },

  // Single Hero Photocard (Full screen width with proper Polaroid chin & crisp corners)
  singlePhotocardCard: {
    marginTop: 10,
    borderRadius: 6, // Crisp, authentic photo paper corners
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 28, // Classic Polaroid chin
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 5,
  },
  singlePhotoWrap: {
    width: '100%',
    borderRadius: 3, // Crisp photo corners
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1E1E24',
  },
  singlePhotoImg: {
    width: '100%',
    height: '100%',
  },
  polaroidChinSpacer: {
    height: 4,
  },
  photocardDeleteBtn: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(239, 68, 68, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },

  // Multi-Photo Polaroid Carousel Spread (Crisp corners & authentic Polaroid framing)
  carouselContainerWrap: {
    marginTop: 6,
    marginHorizontal: -16,
  },
  polaroidCarouselScroll: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  polaroidSpreadCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 6, // Crisp photo paper corners
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 22, // Classic polaroid bottom chin
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 5,
    position: 'relative',
  },
  carouselWashiTape: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    width: 44,
    height: 14,
    backgroundColor: 'rgba(254, 205, 211, 0.88)',
    borderRadius: 2,
    borderWidth: 0.8,
    borderColor: 'rgba(244, 63, 94, 0.35)',
    zIndex: 10,
  },
  carouselPhotoWrap: {
    borderRadius: 3, // Crisp photo inside
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1E1E24',
  },
  carouselPhotoImg: {
    width: '100%',
    height: '100%',
  },
  carouselPolaroidChin: {
    height: 2,
  },
  carouselDeleteBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(239, 68, 68, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 12,
  },

  // Fullscreen Inspection Modal
  inspectBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 12, 0.95)',
    justifyContent: 'space-between',
  },
  inspectTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    zIndex: 20,
  },
  inspectDeleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  inspectCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inspectImageCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 20,
  },
  inspectFullPhoto: {
    width: '100%',
    height: '100%',
  },
  inspectFooter: {
    paddingHorizontal: 20,
    backgroundColor: 'rgba(24, 24, 27, 0.88)',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 16,
  },
  inspectAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  inspectAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  inspectAuthorName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  inspectMetaText: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '500',
  },
  inspectSparkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  inspectSparkCount: {
    color: '#F59E0B',
    fontSize: 13,
    fontWeight: '800',
  },
  inspectCaptionText: {
    color: '#F4F4F5',
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
    fontStyle: 'italic',
  },

  // Scrapbook Management Sheet
  managerModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  managerModalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    maxHeight: '85%',
  },
  sheetHandleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  managerSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  managerSheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  slotDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  slotDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  slotCounterText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginLeft: 4,
  },
  managerCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  managerItemsList: {
    paddingHorizontal: 20,
    maxHeight: 320,
  },
  managerEmptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    gap: 8,
  },
  managerEmptyText: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 240,
    lineHeight: 18,
  },
  managerItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
    gap: 12,
  },
  managerThumbWrap: {
    width: 52,
    height: 52,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E5E7EB',
  },
  managerThumbImg: {
    width: '100%',
    height: '100%',
  },
  leadBadge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leadBadgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  managerInfoCol: {
    flex: 1,
    justifyContent: 'center',
    gap: 3,
  },
  managerSlotTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  managerSlotSubtitle: {
    fontSize: 11,
    fontWeight: '500',
  },
  managerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  managerActionIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  managerFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  managerAddMoreBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  managerAddMoreBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  managerFullBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  managerFullBarText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  managerDoneBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  managerDoneBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // Legacy washi tape fallback
  photocardCard: {
    marginTop: 10,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
    transform: [{ rotate: '-1deg' }],
  },
  washiTapeStrip: {
    position: 'absolute',
    top: -9,
    alignSelf: 'center',
    width: 60,
    height: 18,
    backgroundColor: 'rgba(254, 205, 211, 0.85)',
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.3)',
    zIndex: 10,
  },
  photocardPhoto: {
    width: '100%',
    height: 170,
    borderRadius: 12,
    marginBottom: 10,
  },
  photocardFooter: {
    paddingHorizontal: 4,
    paddingBottom: 2,
  },
  photocardCaption: {
    fontSize: 13,
    fontWeight: '700',
    color: '#18181B',
    lineHeight: 18,
    marginBottom: 2,
  },
  photocardDate: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#A1A1AA',
  },

  // ============================================================
  // 7. SONG PICKER HALF-SHEET MODAL
  // ============================================================
  songModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  songModalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    width: '100%',
    maxHeight: '88%',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  songSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  songSheetTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  songSheetSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  songSheetHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  clearAnthemBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
  clearAnthemBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#EF4444',
  },
  songSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  songSearchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 0,
  },
  instaTabsScrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 8,
    paddingHorizontal: 2,
  },
  instaTabBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  instaTabBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  searchHintsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 8,
    paddingHorizontal: 2,
  },
  hintsLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginRight: 2,
  },
  hintPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  hintPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  onlineSearchIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  onlineSearchIndicatorText: {
    fontSize: 11,
    fontWeight: '500',
  },
  songArtworkThumbWrap: {
    position: 'relative',
    width: 42,
    height: 42,
    borderRadius: 8,
  },
  songArtworkThumb: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: '#E4E4E7',
  },
  songArtworkPlayOverlay: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(24, 24, 27, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
    elevation: 2,
  },
  songArtworkPlayOverlayActive: {
    backgroundColor: '#10B981',
  },
  songEquipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  songEquipBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  songEquipBtnTextActive: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  directCustomSongBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    marginBottom: 10,
  },
  directCustomTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  directCustomSub: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  songOptionsScroll: {
    maxHeight: Math.min(SCREEN_HEIGHT * 0.52, 460),
    marginBottom: 0,
  },
  songOptionsList: {
    gap: 7,
    paddingBottom: 4,
  },
  songSheetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  songOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  songDiscBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  songDiscEmoji: {
    fontSize: 15,
  },
  songTextWrap: {
    flex: 1,
  },
  songSheetSongTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 1,
  },
  songSheetSongArtist: {
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
  },
  songSheetArtistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  peakHookBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  peakHookBadgeText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#D97706',
    letterSpacing: 0.2,
  },
  songOptionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  songVibeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  songVibeBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  customSongFooter: {
    borderTopWidth: 1,
    borderTopColor: '#E4E4E7',
    paddingTop: 10,
  },
  customSongLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  customSongInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customSongTextInput: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 11.5,
    fontWeight: '600',
  },
  addCustomSongBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Social Links Editor Half-Sheet (Bento / Discord Dynamic)
  socialSheetSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 2,
    letterSpacing: 0.1,
  },
  socialFieldSectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
    marginTop: 10,
  },
  platformSelectorRow: {
    gap: 8,
    paddingBottom: 4,
  },
  platformSelectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 7.5,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6.5,
  },
  platformSelectorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  socialInputSectionWrap: {
    marginTop: 10,
  },
  socialDynamicInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  socialInputPrefix: {
    fontSize: 14,
    fontWeight: '700',
  },
  socialDynamicInputText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    padding: 0,
  },
  socialModalActionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  socialDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 6,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  socialDeleteBtnText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '700',
  },
  socialSaveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 14,
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  socialSaveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },

  // Floating Toast Bar
  floatingToastBar: {
    position: 'absolute',
    top: 55,
    alignSelf: 'center',
    backgroundColor: 'rgba(24, 24, 27, 0.94)',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    zIndex: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 8,
  },
  floatingToastText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
});
