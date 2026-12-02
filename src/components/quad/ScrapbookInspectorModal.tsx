import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Dimensions,
  FlatList,
  Platform,
  StatusBar,
  Animated,
  Easing,
  ActivityIndicator,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system/legacy';
import { Video, ResizeMode } from './SafeVideo';
import { X } from 'lucide-react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QuadPost } from '../../types/quad';
import { useVaultStore } from '../../store/vaultStore';
import { toggleQuadPostReaction, PEER_PROFILE_CACHE } from '../../services/backendService';
import { isCurrentUser } from '../../data/mockStudentProfiles';
import { CuteHeartBurst } from './CuteHeartBurst';
import { SafetyActionSheet, type SafetyTarget } from '../safety/SafetyActionSheet';

const { width: WIN_WIDTH, height: WIN_HEIGHT } = Dimensions.get('window');
const SCREEN_WIDTH = WIN_WIDTH > 0 ? WIN_WIDTH : 390;
const SCREEN_HEIGHT = WIN_HEIGHT > 0 ? WIN_HEIGHT : 844;

const BASE_REACTION_EMOJIS = ['❤️', '🔥', '😭'] as const;
const CUSTOM_REACTION_EMOJIS = [
  '❤️', '🔥', '😭', '✨', '😂', '⚡', '🎉', '💯', 
  '🫡', '👀', '🤌', '🫶', '💀', '💖', '🫠', '🥳', '🚀'
] as const;

interface ReactionEntry {
  count: number;
  userReacted: boolean;
}

function parsePostReactions(rawReactions: any, currentUserHandle?: string): Record<string, ReactionEntry> {
  const result: Record<string, ReactionEntry> = {
    '❤️': { count: 0, userReacted: false },
    '🔥': { count: 0, userReacted: false },
    '😭': { count: 0, userReacted: false },
  };

  if (!rawReactions || typeof rawReactions !== 'object') return result;

  const cleanCurrent = (currentUserHandle || 'alexrivera').replace(/^@/, '').toLowerCase().trim();

  // Legacy format support (fire, coffee, zap)
  const legacyMap: Record<string, string> = {
    fire: '🔥',
    coffee: '☕',
    zap: '⚡',
  };

  for (const [key, val] of Object.entries(rawReactions)) {
    const emoji = legacyMap[key] || key;
    let count = 0;
    let users: string[] = [];

    if (typeof val === 'number') {
      count = val;
    } else if (val && typeof val === 'object') {
      count = typeof (val as any).count === 'number' ? (val as any).count : 0;
      users = Array.isArray((val as any).users) ? (val as any).users : [];
    }

    const userReacted = users.some(
      (u) => String(u).replace(/^@/, '').toLowerCase().trim() === cleanCurrent
    );

    result[emoji] = {
      count: Math.max(0, count),
      userReacted,
    };
  }

  return result;
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}



const isVideoUrl = (url?: string): boolean => {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.webm') || clean.endsWith('.m4v');
};

interface ScrapbookCardMediaProps {
  item: QuadPost;
  isCurrentPage: boolean;
  photoUrl: string;
  isVideo: boolean;
  onImageError: () => void;
}

const ScrapbookCardMedia: React.FC<ScrapbookCardMediaProps> = ({
  item,
  isCurrentPage,
  photoUrl,
  isVideo: propIsVideo,
  onImageError,
}) => {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!isCurrentPage) {
      setIsReady(false);
    }
  }, [isCurrentPage]);

  const isMediaVideo =
    propIsVideo ||
    (item as any).type === 'video' ||
    (item as any).type === 'reel' ||
    item.mediaType === 'video' ||
    !!item.videoUri ||
    isVideoUrl(item.imageUrl) ||
    isVideoUrl(item.image) ||
    isVideoUrl((item as any).mediaUri) ||
    isVideoUrl(photoUrl);

  const videoUri =
    item.videoUri ||
    (item as any).mediaUri ||
    (isMediaVideo ? (item.imageUrl || item.image || photoUrl) : undefined);

  if (isMediaVideo && videoUri) {
    const isPhotoUrlVideo = isVideoUrl(photoUrl);

    return (
      <View style={StyleSheet.absoluteFill}>
        {/* 1. Base thumbnail fallback: only rendered if photoUrl is a valid image (not a raw video file) */}
        {!isPhotoUrlVideo && photoUrl ? (
          <Image
            source={{ uri: photoUrl }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onError={onImageError}
          />
        ) : null}

        {/* 2. Video layer: ONLY mounted when this slide is the active current page to prevent MediaCodec decoder exhaustion */}
        {isCurrentPage && (
          <Video
            source={{ uri: videoUri }}
            fallbackUri={!isPhotoUrlVideo ? photoUrl : undefined}
            style={StyleSheet.absoluteFill}
            resizeMode={ResizeMode.COVER}
            isLooping={true}
            isMuted={false}
            shouldPlay={true}
            useNativeControls={false}
            onReadyForDisplay={() => setIsReady(true)}
            onPlaybackStatusUpdate={(status: any) => {
              if (status?.isLoaded && status?.isPlaying && !isReady) {
                setIsReady(true);
              }
            }}
            onError={onImageError}
          />
        )}

        {/* 3. Small 15s video badge */}
        <View style={styles.videoBadge}>
          <Text style={styles.videoBadgeText}>15s</Text>
        </View>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: photoUrl }}
      onError={onImageError}
      style={{ width: '100%', height: '100%' }}
      resizeMode="cover"
    />
  );
};

interface ScrapbookInspectorModalProps {
  visible: boolean;
  clusterTitle?: string;
  posts?: QuadPost[];
  allPosts?: QuadPost[];
  activePost?: QuadPost | null;
  initialIndex?: number;
  onClose: () => void;
  onToggleSpark?: (postId: string) => void;
  onDeletePost?: (postId: string) => void;
  onToggleReaction?: (postId: string, emoji: string, forceAdd?: boolean) => void;
  onOpenProfile?: (author?: any) => void;
}

export const ScrapbookInspectorModal: React.FC<ScrapbookInspectorModalProps> = ({
  visible,
  clusterTitle = 'Campus Scrapbook',
  posts,
  allPosts,
  activePost,
  initialIndex = 0,
  onClose,
  onToggleSpark,
  onDeletePost,
  onToggleReaction,
  onOpenProfile,
}) => {
  const insets = useSafeAreaInsets();
  const effectivePosts = allPosts || posts || [];

  const currentUserProfile = useVaultStore((state) => state.userProfile);
  const currentUserId = useVaultStore((state) => state.currentUserId);
  const currentHandle = currentUserProfile?.username || 'alexrivera';

  const [isCustomReactionOpen, setIsCustomReactionOpen] = useState(false);
  const [pickerPostId, setPickerPostId] = useState<string | null>(null);
  const [safetyTarget, setSafetyTarget] = useState<SafetyTarget | null>(null);

  const calculatedInitialIndex = activePost
    ? Math.max(0, effectivePosts.findIndex((p) => p.id === activePost.id))
    : initialIndex;

  const [currentIndex, setCurrentIndex] = useState(calculatedInitialIndex);
  const flatListRef = useRef<FlatList<QuadPost>>(null);

  const totalPosts = effectivePosts.length;
  const visibleDots = useMemo(() => {
    if (totalPosts <= 7) {
      return Array.from({ length: totalPosts }, (_, i) => i);
    }
    const start = Math.max(0, Math.min(currentIndex - 3, totalPosts - 7));
    return Array.from({ length: 7 }, (_, i) => start + i);
  }, [currentIndex, totalPosts]);

  // Track sparked post IDs during this session
  const [sparkedPostIds, setSparkedPostIds] = useState<string[]>(() =>
    effectivePosts.filter((p) => p.sparked).map((p) => p.id)
  );

  const [imageErrorMap, setImageErrorMap] = useState<Record<string, boolean>>({});

  // Cute Heart Reaction Burst State per Post (Clean Dismissal, No Bleed across posts)
  const lastTapRef = useRef<Record<string, number>>({});
  const [burstingPostId, setBurstingPostId] = useState<string | null>(null);
  const [burstKey, setBurstKey] = useState<number>(0);

  const handleBurstFinish = () => {
    setBurstingPostId(null);
  };

  // Discord-style reactions state per post ID
  const [postReactions, setPostReactions] = useState<Record<string, Record<string, ReactionEntry>>>(() => {
    const initial: Record<string, Record<string, ReactionEntry>> = {};
    effectivePosts.forEach((post) => {
      initial[post.id] = parsePostReactions(post.reactions, currentHandle);
    });
    return initial;
  });

  // Sync state when effectivePosts updates (e.g. from real-time Supabase postgres_changes)
  useEffect(() => {
    setPostReactions((prev) => {
      const next = { ...prev };
      effectivePosts.forEach((post) => {
        if (post.reactions) {
          next[post.id] = parsePostReactions(post.reactions, currentHandle);
        }
      });
      return next;
    });
  }, [effectivePosts, currentHandle]);

  const [downloadingPostId, setDownloadingPostId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const toastTimeoutRef = useRef<any>(null);

  const showToast = (msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    Animated.timing(toastOpacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();

    toastTimeoutRef.current = setTimeout(() => {
      Animated.timing(toastOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start(() => {
        setToastMessage(null);
      });
    }, 2200);
  };

  const handleToggleReaction = (postId: string, emoji: string) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    setPostReactions((prev) => {
      const postMap = prev[postId] || {
        '❤️': { count: 0, userReacted: false },
        '🔥': { count: 0, userReacted: false },
        '😭': { count: 0, userReacted: false },
      };
      const current = postMap[emoji] || { count: 0, userReacted: false };
      const nextUserReacted = !current.userReacted;
      const nextCount = nextUserReacted ? current.count + 1 : Math.max(0, current.count - 1);

      return {
        ...prev,
        [postId]: {
          ...postMap,
          [emoji]: {
            count: nextCount,
            userReacted: nextUserReacted,
          },
        },
      };
    });

    // Real-time update to parent QuadFeedScreen (which persists to Supabase and updates in-memory board items)
    onToggleReaction?.(postId, emoji, false);
  };

  const handleDownloadMedia = async (post: QuadPost) => {
    try {
      setDownloadingPostId(post.id);
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {}

      let permissionGranted = false;
      try {
        // Request write-only permission specifically for photo & video (excluding audio)
        const perm = await MediaLibrary.requestPermissionsAsync(true, ['photo', 'video'] as any);
        permissionGranted = perm.granted || perm.status === 'granted';
      } catch (pErr) {
        console.warn('MediaLibrary permissions fallback:', pErr);
        // On modern Android scoped storage, write-only creation can succeed without read permissions
        permissionGranted = true;
      }

      if (!permissionGranted) {
        showToast('Camera roll permission needed');
        setDownloadingPostId(null);
        return;
      }

      const rawUri = post.videoUri || post.imageUrl || post.image || '';
      if (!rawUri) {
        showToast('Media source unavailable');
        setDownloadingPostId(null);
        return;
      }

      const isRemote = rawUri.startsWith('http://') || rawUri.startsWith('https://');
      let localUri = rawUri;

      if (isRemote) {
        const isVid = post.mediaType === 'video' || !!post.videoUri;
        const fileExt = isVid ? '.mp4' : '.jpg';
        const fileDest = `${FileSystem.cacheDirectory}sparks_dl_${Date.now()}${fileExt}`;
        const downloadRes = await FileSystem.downloadAsync(rawUri, fileDest);
        localUri = downloadRes.uri;
      }

      if ((MediaLibrary as any).Asset?.create) {
        await (MediaLibrary as any).Asset.create(localUri);
      } else if (MediaLibrary.saveToLibraryAsync) {
        await MediaLibrary.saveToLibraryAsync(localUri);
      } else if ((MediaLibrary as any).createAssetAsync) {
        await (MediaLibrary as any).createAssetAsync(localUri);
      }

      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}
      showToast('Saved to Camera Roll! ✨');
    } catch (error) {
      console.warn('Error saving to media library:', error);
      showToast('Could not save media');
    } finally {
      setDownloadingPostId(null);
    }
  };

  useEffect(() => {
    if (visible) {
      setCurrentIndex(calculatedInitialIndex);
      // Wait for layout before scrolling
      const timer = setTimeout(() => {
        flatListRef.current?.scrollToIndex({
          index: calculatedInitialIndex,
          animated: false,
        });
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [visible, calculatedInitialIndex]);

  // Confirmed Double-Tap: Gives instant +1 to ❤️ reaction (counted in stats) & plays cute heart pop
  const handleDoubleTap = (postId: string) => {
    const now = Date.now();
    const last = lastTapRef.current[postId] || 0;
    const DOUBLE_TAP_DELAY = 300;

    if (now - last < DOUBLE_TAP_DELAY) {
      lastTapRef.current[postId] = 0; // Guard against a 3rd tap triggering a second double-tap
      triggerHeartReaction(postId);
    } else {
      lastTapRef.current[postId] = now;
    }
  };

  const triggerHeartReaction = (postId: string) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}

    // 1. Immediately and synchronously increment heart reaction in local state for instant UI update
    setPostReactions((prev) => {
      const postMap = prev[postId] || {
        '❤️': { count: 0, userReacted: false },
        '🔥': { count: 0, userReacted: false },
        '😭': { count: 0, userReacted: false },
      };
      const current = postMap['❤️'] || { count: 0, userReacted: false };
      const nextCount = (current.count || 0) + 1;
      return {
        ...prev,
        [postId]: {
          ...postMap,
          '❤️': {
            count: nextCount,
            userReacted: true,
          },
        },
      };
    });

    // 2. Play cute burst animation on THIS specific post
    setBurstingPostId(postId);
    setBurstKey(Date.now());

    // 3. Persist reaction to backend & sync parent state (guaranteed add)
    onToggleReaction?.(postId, '❤️', true);
  };

  // Single Tap on Bottom Pill Button: Toggles on/off by exactly 1
  const handleToggleSparkPill = (postId: string, e?: any) => {
    e?.stopPropagation?.();
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    const isAlreadySparked = sparkedPostIds.includes(postId);
    if (isAlreadySparked) {
      setSparkedPostIds((prev) => prev.filter((id) => id !== postId));
    } else {
      setSparkedPostIds((prev) => [...prev, postId]);
      setBurstingPostId(postId);
      setBurstKey(Date.now());
    }
    onToggleSpark?.(postId);
  };

  const handleMomentumScrollEnd = (event: any) => {
    const offsetX = event.nativeEvent.contentOffset.x;
    const nextIndex = Math.round(offsetX / SCREEN_WIDTH);
    if (nextIndex >= 0 && nextIndex < effectivePosts.length) {
      setCurrentIndex(nextIndex);
    }
    // Dismiss heart burst immediately when swiping finishes
    setBurstingPostId(null);
  };

  if (!visible || effectivePosts.length === 0) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <StatusBar barStyle="light-content" {...({ backgroundColor: '#0F172A' } as any)} />

        {/* Floating Success/Status Toast */}
        {toastMessage && (
          <Animated.View style={[styles.toastContainer, { opacity: toastOpacity }]}>
            <Ionicons name="checkmark-circle" size={16} color="#10B981" />
            <Text style={styles.toastText}>{toastMessage}</Text>
          </Animated.View>
        )}

        {/* Top Header Bar with Solid Background and High zIndex */}
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <View style={{ flex: 1 }} />

          <View style={styles.headerRightRow}>
            <View style={styles.topCounterCapsule}>
              <Ionicons name="albums-outline" size={13} color="#A78BFA" />
              <Text style={styles.topCounterText}>
                <Text style={styles.topCounterCurrent}>{currentIndex + 1}</Text>
                <Text style={styles.topCounterDivider}> / </Text>
                <Text style={styles.topCounterTotal}>{effectivePosts.length}</Text>
              </Text>
            </View>

            {(() => {
              const activeItem = effectivePosts[currentIndex];
              const activeIsOwner = activeItem
                ? Boolean(
                    isCurrentUser(activeItem) ||
                    ((activeItem as any).authorId && currentUserId && (activeItem as any).authorId === currentUserId)
                  )
                : true;
              if (!activeItem || activeIsOwner) return null;
              return (
                <TouchableOpacity
                  onPress={() => {
                    const aHandle = String((activeItem as any).authorHandle || activeItem.authorName || activeItem.author || 'student').replace(/^@/, '');
                    setSafetyTarget({
                      targetType: 'quad',
                      targetId: activeItem.id,
                      authorId: String((activeItem as any).authorId || aHandle),
                      authorHandle: aHandle,
                      authorName: activeItem.authorName || activeItem.author || aHandle,
                      authorAvatar: activeItem.authorAvatar || (activeItem as any).avatar || '',
                    });
                  }}
                  style={styles.closeButton}
                  activeOpacity={0.75}
                  accessibilityLabel="Report or block user"
                >
                  <Ionicons name="ellipsis-horizontal" size={17} color="#FFFFFF" />
                </TouchableOpacity>
              );
            })()}

            <TouchableOpacity
              onPress={() => {
                try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                onClose();
              }}
              style={styles.closeButton}
              activeOpacity={0.75}
              accessibilityLabel="Close media viewer"
            >
              <X size={17} color="#FFFFFF" strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Horizontal Leafing FlatList */}
        <FlatList
          ref={flatListRef}
          data={effectivePosts}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={1}
          initialScrollIndex={
            calculatedInitialIndex >= 0 && calculatedInitialIndex < effectivePosts.length
              ? calculatedInitialIndex
              : 0
          }
          onScrollToIndexFailed={(info) => {
            setTimeout(() => {
              flatListRef.current?.scrollToIndex({
                index: info.index,
                animated: false,
              });
            }, 60);
          }}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          onScrollBeginDrag={() => {
            setBurstingPostId(null);
          }}
          getItemLayout={(_, index) => ({
            length: SCREEN_WIDTH,
            offset: SCREEN_WIDTH * index,
            index,
          })}
          contentContainerStyle={styles.flatListContent}
          renderItem={({ item, index }) => {
            const isCurrentPage = index === currentIndex;
            const isSparked = sparkedPostIds.includes(item.id) || !!item.sparked || !!item.hasSparked;
            const fallbackUri = 'https://images.unsplash.com/photo-1525921429624-479b6a26d84d?auto=format&fit=crop&w=600&q=80';
            const rawPhotoUrl = item.image || item.imageUrl || (item as any).uri || fallbackUri;
            const photoUrl = imageErrorMap[item.id] ? fallbackUri : rawPhotoUrl;

            const keyId = (item as any).authorId ? String((item as any).authorId).replace(/^@/, '').toLowerCase().trim() : '';
            const keyName = (item.authorName || item.author) ? String(item.authorName || item.author).replace(/^@/, '').toLowerCase().trim() : '';
            const keyHandle = (item as any).authorHandle ? String((item as any).authorHandle).replace(/^@/, '').toLowerCase().trim() : '';

            const cachedPeer = (keyId ? PEER_PROFILE_CACHE.get(keyId) : null) ||
                               (keyHandle ? PEER_PROFILE_CACHE.get(keyHandle) : null) ||
                               (keyName ? PEER_PROFILE_CACHE.get(keyName) : null) ||
                               (keyId === 'user-alex' || keyName === 'alex rivera' || keyName === 'alexrivera' ? (PEER_PROFILE_CACHE.get('user-alex') || PEER_PROFILE_CACHE.get('alexrivera')) : null) ||
                               (keyId === 'user-nana' || keyName === 'nana kim' || keyName === 'nana' ? (PEER_PROFILE_CACHE.get('user-nana') || PEER_PROFILE_CACHE.get('nana')) : null);

            const isOwner = Boolean(
              isCurrentUser(item) ||
              ((item as any).authorId && currentUserId && (item as any).authorId === currentUserId) ||
              (!(item as any).authorId && item.author && currentUserProfile?.name && item.author.trim().toLowerCase() === currentUserProfile.name.trim().toLowerCase()) ||
              (!(item as any).authorId && item.authorName && currentUserProfile?.name && item.authorName.trim().toLowerCase() === currentUserProfile.name.trim().toLowerCase())
            );

            const authorName = isOwner
              ? (currentUserProfile?.name || 'Campus Student')
              : (cachedPeer?.name || item.authorName || item.author || 'Campus Student');

            const authorHandle = isOwner
              ? (currentUserProfile?.username || 'student')
              : (cachedPeer?.username || (item as any).authorHandle || keyHandle || (keyId ? keyId.replace(/^user-/, '') : '') || keyName || 'student');

            const authorAvatar = isOwner
              ? (currentUserProfile?.avatarUri || item.authorAvatar || '')
              : (cachedPeer?.avatarUri || item.authorAvatar || item.avatar || '');

            const authorDept = isOwner
              ? (currentUserProfile?.department || item.batch || item.authorDept || '')
              : (cachedPeer?.department || item.batch || item.authorDept || '');

            const locationTag = item.location || item.locationTag || 'Campus';
            const currentSparkCount = item.sparkCount ?? item.sparksCount ?? 0;

            const isVideo =
              item.mediaType === 'video' ||
              (item as any).type === 'video' ||
              (item as any).type === 'reel' ||
              !!item.videoUri ||
              isVideoUrl(rawPhotoUrl) ||
              isVideoUrl(item.image) ||
              isVideoUrl(item.imageUrl) ||
              isVideoUrl((item as any).mediaUri);
            // True intended aspect ratio:
            // Reel / Video: 9:16 (0.5625)
            // Portrait: 3:4 (0.75) or 4:5 (0.8)
            // Square: 1:1 (1.0)
            const ratio = item.aspectRatio || (isVideo ? 9 / 16 : 4 / 5);

            const contentWidth = Math.min(SCREEN_WIDTH - 40, 360);
            const maxMediaHeight = Math.min(SCREEN_HEIGHT * 0.46, 390);

            let cardWidth = contentWidth;
            let mediaHeight = Math.round(cardWidth / ratio);
            if (mediaHeight > maxMediaHeight) {
              mediaHeight = Math.round(maxMediaHeight);
              cardWidth = Math.round(mediaHeight * ratio);
            }

            return (
              <View style={styles.pageContainer}>
                {/* Single shared vertical container with full contentWidth */}
                <View style={[styles.cardWrapper, { width: contentWidth }]}>
                  {/* Media Frame in Intended Ratio (Clean, Unobscured, Centered) */}
                  <TouchableOpacity
                    activeOpacity={0.96}
                    onPress={() => handleDoubleTap(item.id)}
                    style={[
                      styles.modernMediaFrame,
                      { width: cardWidth, height: mediaHeight, alignSelf: 'center' },
                    ]}
                  >
                    <ScrapbookCardMedia
                      item={item}
                      isCurrentPage={isCurrentPage}
                      photoUrl={photoUrl}
                      isVideo={isVideo}
                      onImageError={() => {
                        setImageErrorMap((prev) => ({ ...prev, [item.id]: true }));
                      }}
                    />

                    {/* Reel Badge if video */}
                    {isVideo && (
                      <View style={styles.videoIndicatorBadge}>
                        <Ionicons name="videocam" size={11} color="#FFFFFF" />
                        <Text style={styles.videoIndicatorText}>REEL</Text>
                      </View>
                    )}

                    {/* Cute Reanimated Heart Burst on THIS Post Only */}
                    {burstingPostId === item.id && (
                      <CuteHeartBurst key={burstKey} onFinish={handleBurstFinish} />
                    )}
                  </TouchableOpacity>

                  {/* Modern Sleek Info & Actions Row */}
                  <View style={styles.modernInfoBar}>
                    <View style={styles.authorMetaRow}>
                      {/* Left Side: Avatar + Details (flex: 1, marginRight: 10) */}
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => {
                          try {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          } catch {}
                          onOpenProfile?.({
                            ...item,
                            authorId: (item as any).authorId || keyId,
                            authorHandle: authorHandle,
                            authorName: authorName,
                            authorAvatar: authorAvatar,
                            authorDept: authorDept,
                            batch: authorDept,
                          });
                        }}
                        style={styles.authorLeftBlock}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityLabel={`View ${authorName}'s profile`}
                      >
                        {authorAvatar ? (
                          <Image source={{ uri: authorAvatar }} style={styles.authorAvatar} />
                        ) : (
                          <View style={styles.avatarPlaceholder}>
                            <Text style={styles.avatarInitials}>
                              {(authorName || 'CS').slice(0, 2).toUpperCase()}
                            </Text>
                          </View>
                        )}

                        <View style={styles.authorMetaCol}>
                          <View style={styles.authorNameRow}>
                            <Text style={styles.authorNameText} numberOfLines={1} ellipsizeMode="tail">
                              {authorName}
                            </Text>
                            <Text style={styles.authorHandleText} numberOfLines={1}>
                              @{String(authorHandle).replace(/^@/, '')}
                            </Text>
                            {authorDept ? (
                              <View style={styles.deptBadge}>
                                <Text style={styles.deptText} numberOfLines={1}>{authorDept}</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={styles.locationText} numberOfLines={1} ellipsizeMode="tail">
                            📍 {locationTag} · {item.dateStamp || item.timestamp || 'Just now'}
                          </Text>
                        </View>
                      </TouchableOpacity>

                      {currentSparkCount >= 15 && (
                        <View style={styles.trendingBadge}>
                          <Text style={styles.trendingText}>🔥 TRENDING</Text>
                        </View>
                      )}
                    </View>

                    {item.caption ? (
                      <Text style={styles.captionText} numberOfLines={2}>
                        {item.caption}
                      </Text>
                    ) : null}

                    {/* Single Clean Action & Reaction Row Directly Under Caption */}
                    <View style={styles.staticActionRow}>
                      {/* Left Side: Discord-Style Reaction Pills + Inline '+ ☺' */}
                      <View style={styles.reactionPillsCluster}>
                        {(() => {
                          const postReactionsMap = postReactions[item.id] || {
                            '❤️': { count: 0, userReacted: false },
                            '🔥': { count: 0, userReacted: false },
                            '😭': { count: 0, userReacted: false },
                          };

                          // Discord behavior: Show 3 base reactions always + any extra emoji reacted to
                          const displayedEmojis: string[] = ['❤️', '🔥', '😭'];
                          Object.keys(postReactionsMap).forEach((e) => {
                            if (!displayedEmojis.includes(e)) {
                              const entry = postReactionsMap[e];
                              if (entry && (entry.count > 0 || entry.userReacted)) {
                                displayedEmojis.push(e);
                              }
                            }
                          });

                          return displayedEmojis.map((emoji) => {
                            const reaction = postReactionsMap[emoji];
                            const count = reaction?.count ?? 0;
                            const userReacted = Boolean(reaction?.userReacted);

                            return (
                              <TouchableOpacity
                                key={emoji}
                                activeOpacity={0.75}
                                onPress={() => handleToggleReaction(item.id, emoji)}
                                style={[
                                  styles.reactionPill,
                                  userReacted && styles.reactionPillActive,
                                ]}
                                accessibilityLabel={`React with ${emoji}`}
                              >
                                <Text style={styles.reactionPillEmoji}>{emoji}</Text>
                                <Text
                                  style={[
                                    styles.reactionPillCount,
                                    userReacted && styles.reactionPillCountActive,
                                  ]}
                                >
                                  {count}
                                </Text>
                              </TouchableOpacity>
                            );
                          });
                        })()}

                        {/* Inline Add Emoji Button '+ ☺' */}
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={() => {
                            setPickerPostId(item.id);
                            setIsCustomReactionOpen(true);
                          }}
                          style={styles.inlineAddReactionBtn}
                          accessibilityLabel="Add reaction"
                        >
                          <Ionicons name="add" size={13} color="rgba(255, 255, 255, 0.75)" />
                          <Ionicons name="happy-outline" size={13} color="rgba(255, 255, 255, 0.75)" />
                        </TouchableOpacity>
                      </View>

                      {/* Right Side: Subtle Download Button */}
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => handleDownloadMedia(item)}
                        disabled={downloadingPostId === item.id}
                        style={styles.subtleDownloadBtn}
                        accessibilityLabel="Save media to camera roll"
                      >
                        {downloadingPostId === item.id ? (
                          <ActivityIndicator size="small" color="#A78BFA" />
                        ) : (
                          <>
                            <Ionicons name="download-outline" size={14} color="#E4E4E7" />
                            <Text style={styles.subtleDownloadText}>Save</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>
            );
          }}
        />

        {/* Elevated Floating Navigation Dock (Clean Flex Layout with Defined Spacing) */}
        <View style={[styles.bottomDockContainer, { marginBottom: insets.bottom + 12 }]}>
          <View style={styles.floatingIndicatorDock}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                if (currentIndex > 0) {
                  const prevIdx = currentIndex - 1;
                  flatListRef.current?.scrollToIndex({ index: prevIdx, animated: true });
                  setCurrentIndex(prevIdx);
                  try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                }
              }}
              disabled={currentIndex === 0}
              style={[styles.dockNavBtn, currentIndex === 0 && { opacity: 0.25 }]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="chevron-back" size={14} color="#FFFFFF" />
            </TouchableOpacity>

            <View style={styles.dockDotsTrack}>
              {visibleDots.map((dotIdx) => {
                const isActive = dotIdx === currentIndex;
                const dist = Math.abs(dotIdx - currentIndex);
                return (
                  <View
                    key={`dot-${dotIdx}`}
                    style={[
                      styles.dynamicDot,
                      isActive && styles.dynamicDotActive,
                      dist === 1 && !isActive && styles.dynamicDotNear,
                      dist > 1 && !isActive && styles.dynamicDotFar,
                    ]}
                  />
                );
              })}
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                if (currentIndex < effectivePosts.length - 1) {
                  const nextIdx = currentIndex + 1;
                  flatListRef.current?.scrollToIndex({ index: nextIdx, animated: true });
                  setCurrentIndex(nextIdx);
                  try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                }
              }}
              disabled={currentIndex === effectivePosts.length - 1}
              style={[styles.dockNavBtn, currentIndex === effectivePosts.length - 1 && { opacity: 0.25 }]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Discord/Pebble-Style Custom Reaction Choice Modal */}
        <Modal
          visible={isCustomReactionOpen}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setIsCustomReactionOpen(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setIsCustomReactionOpen(false)}
            style={styles.customReactionBackdrop}
          >
            <View style={styles.customReactionPopup}>
              <View style={styles.customReactionHeader}>
                <Text style={styles.customReactionTitle}>React to Scrapbook</Text>
                <TouchableOpacity
                  onPress={() => setIsCustomReactionOpen(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={18} color="rgba(255, 255, 255, 0.6)" />
                </TouchableOpacity>
              </View>
              <View style={styles.customReactionGrid}>
                {CUSTOM_REACTION_EMOJIS.map((emoji) => (
                  <TouchableOpacity
                    key={`custom-${emoji}`}
                    activeOpacity={0.75}
                    onPress={() => {
                      const targetId = pickerPostId || effectivePosts[currentIndex]?.id;
                      if (targetId) {
                        handleToggleReaction(targetId, emoji);
                      }
                      setIsCustomReactionOpen(false);
                    }}
                    style={styles.customEmojiBtn}
                  >
                    <Text style={styles.customEmojiText}>{emoji}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </TouchableOpacity>
        </Modal>

        <SafetyActionSheet
          visible={Boolean(safetyTarget)}
          target={safetyTarget}
          onClose={() => setSafetyTarget(null)}
          onActionDone={() => onClose()}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#09090B', // 100% solid dark background completely stops canvas bleed
    justifyContent: 'space-between',
    zIndex: 99999,
    elevation: 999,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 14,
    backgroundColor: '#09090B', // 100% solid dark obsidian container completely blocks canvas text
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 1000,
    zIndex: 100000,
  },
  headerLeftCol: {
    flex: 1,
    paddingRight: 12,
    justifyContent: 'center',
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.3)',
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.3)',
  },
  livePulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
    elevation: 2,
  },
  headerPillText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#DDD6FE',
    letterSpacing: 0.7,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: -0.4,
  },
  clusterTitleText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: -0.4,
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topCounterCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  topCounterText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  topCounterCurrent: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  topCounterDivider: {
    color: 'rgba(255, 255, 255, 0.4)',
    fontWeight: '400',
  },
  topCounterTotal: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontWeight: '600',
  },
  inspectorDeleteButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  flatListContent: {
    alignItems: 'center',
  },
  pageContainer: {
    width: SCREEN_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  cardWrapper: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  modernMediaFrame: {
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#09090B',
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCardPhoto: {
    width: '100%',
    height: '100%',
  },
  videoIndicatorBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  videoIndicatorText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  videoBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 10,
  },
  videoBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  sparkBurstContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 150,
  },
  heartGlowCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(20, 20, 24, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 45, 85, 0.45)',
    shadowColor: '#FF2D55',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.85,
    shadowRadius: 22,
    elevation: 12,
    position: 'relative',
  },
  miniHeartFloating: {
    position: 'absolute',
    top: -4,
    right: -4,
    transform: [{ rotate: '18deg' }],
  },
  miniSparkleFloating: {
    position: 'absolute',
    bottom: 8,
    left: 2,
    transform: [{ rotate: '-12deg' }],
  },
  sparkGlowRing: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(24, 24, 27, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 45, 85, 0.5)',
    shadowColor: '#FF2D55',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.7,
    shadowRadius: 20,
    elevation: 8,
  },
  modernInfoBar: {
    width: '100%',
    marginTop: 14,
    flexDirection: 'column',
    paddingHorizontal: 2,
  },
  authorMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  authorLeftBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
  },
  authorAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#27272A',
  },
  avatarPlaceholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#3F3F46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F4F4F5',
  },
  authorMetaCol: {
    flex: 1,
    flexShrink: 1,
    marginLeft: 10,
    justifyContent: 'center',
  },
  authorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  authorNameText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FAFAFA',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  authorHandleText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.65)',
    flexShrink: 1,
  },
  deptBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    flexShrink: 0,
  },
  deptText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#E4E4E7',
  },
  locationText: {
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.6)',
    marginTop: 2,
  },
  trendingBadge: {
    flexShrink: 0,
    backgroundColor: 'rgba(249, 115, 22, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.4)',
    alignSelf: 'center',
  },
  trendingText: {
    color: '#FB923C',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  captionText: {
    fontSize: 13.5,
    color: '#E4E4E7',
    fontWeight: '400',
    lineHeight: 19,
    marginTop: 8,
  },
  staticActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    width: '100%',
  },
  reactionPillsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
    flexShrink: 1,
    flex: 1,
  },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 14,
    paddingHorizontal: 6.5,
    paddingVertical: 4,
  },
  reactionPillActive: {
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    borderColor: '#8B5CF6',
  },
  reactionPillEmoji: {
    fontSize: 12,
  },
  reactionPillCount: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D4D4D8',
  },
  reactionPillCountActive: {
    color: '#C4B5FD',
  },
  inlineAddReactionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 14,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  subtleDownloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    flexShrink: 0,
    marginLeft: 6,
  },
  subtleDownloadText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#F4F4F5',
    letterSpacing: 0.2,
  },
  bottomDockContainer: {
    alignItems: 'center',
    marginTop: 16,
  },
  floatingIndicatorDock: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 24,
    backgroundColor: 'rgba(24, 24, 27, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
    gap: 10,
  },
  dockNavBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  dockDotsTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  dynamicDot: {
    height: 6,
    borderRadius: 3,
  },
  dynamicDotActive: {
    width: 18,
    backgroundColor: '#8B5CF6',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 3,
  },
  dynamicDotNear: {
    width: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  dynamicDotFar: {
    width: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  toastContainer: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 104 : 92,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 1000,
  },
  toastText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  customReactionBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  customReactionPopup: {
    backgroundColor: '#18181B',
    borderRadius: 24,
    padding: 20,
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 10,
  },
  customReactionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 16,
  },
  customReactionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F4F4F5',
    letterSpacing: -0.2,
  },
  customReactionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  customEmojiBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  customEmojiText: {
    fontSize: 24,
  },
});
