import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  StyleSheet,
  StatusBar,
  Platform,
  Modal,
  Dimensions,
  Animated as RNAnimated,
} from 'react-native';
import { Haptics } from '../utils/haptics';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Gesture,
  GestureDetector,
  Directions,
} from 'react-native-gesture-handler';
import Animated, {
  SharedValue,
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
  runOnJS,
  useFrameCallback,
  FadeInUp,
  FadeInDown,
  FadeOutUp,
} from 'react-native-reanimated';

import { INITIAL_QUAD_POSTS } from '../data/mockData';
import {
  POSTER_OCEANS,
  POSTER_BASKETBALL,
  POSTER_FLOWER,
  POSTER_GLACIER,
  POSTER_CLASSROOM,
  VIDEO_OCEANS,
  VIDEO_BASKETBALL,
  VIDEO_FLOWER,
  VIDEO_GLACIER,
  VIDEO_CLASSROOM,
} from '../data/videoPosters';
import { QuadPost } from '../types';
import { ScrapbookInspectorModal } from '../components/quad/ScrapbookInspectorModal';
import { CuteHeartBurst } from '../components/quad/CuteHeartBurst';
import { isCurrentUser } from '../data/mockStudentProfiles';
import { SnapUploadModal } from '../components/quad/SnapUploadModal';
import { saveRemoteQuadSnap, updateRemoteQuadItem, deleteRemoteQuadItem, toggleQuadPostReaction, uploadMediaToSupabase, notifyFriendsOfQuadDrop, notifyQuadStackAction, PEER_PROFILE_CACHE, fetchRemoteProfile, getActiveCampusId } from '../services/backendService';
import { TextBubbleModal, TextBubbleData } from '../components/quad/TextBubbleModal';
import { ScrapbookStickerDrawer, RemoteStickerItem, STICKER_BUCKET_PUBLIC_BASE } from '../components/quad/ScrapbookStickerDrawer';
import { Video, ResizeMode } from '../components/quad/SafeVideo';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { NavTabKey } from '../components/navigation/FloatingNavBar';
import { useVaultStore } from '../store/vaultStore';

const { width: WIN_WIDTH, height: WIN_HEIGHT } = Dimensions.get('window');
const SCREEN_WIDTH = WIN_WIDTH > 0 ? WIN_WIDTH : 390;
const SCREEN_HEIGHT = WIN_HEIGHT > 0 ? WIN_HEIGHT : 844;

// 2D Spatial Canvas Dimensions (Expanded for generous breathing room)
const CANVAS_WIDTH = 2700;
const CANVAS_HEIGHT = 3550;

// Center target cluster: true geometric center of the Scrapbook sheet
const TARGET_SCALE = 0.50;
const CLUSTER_CENTER_X = CANVAS_WIDTH / 2;
const CLUSTER_CENTER_Y = CANVAS_HEIGHT / 2;

// Correct camera translation accounting for React Native's (CANVAS_WIDTH/2, CANVAS_HEIGHT/2) transform origin:
export const calculateCameraTranslation = (
  targetX: number,
  targetY: number,
  scaleVal: number,
  winW: number,
  winH: number
) => {
  const w = winW > 0 ? winW : 390;
  const h = winH > 0 ? winH : 844;
  const tx = w / 2 - CANVAS_WIDTH / 2 - (targetX - CANVAS_WIDTH / 2) * scaleVal;
  const ty = h / 2 - CANVAS_HEIGHT / 2 - (targetY - CANVAS_HEIGHT / 2) * scaleVal;
  return { tx, ty };
};

const defaultCam = calculateCameraTranslation(
  CLUSTER_CENTER_X,
  CLUSTER_CENTER_Y,
  TARGET_SCALE,
  SCREEN_WIDTH,
  SCREEN_HEIGHT
);
const INITIAL_TRANSLATE_X = defaultCam.tx;
const INITIAL_TRANSLATE_Y = defaultCam.ty;

const TARGET_X = INITIAL_TRANSLATE_X;
const TARGET_Y = INITIAL_TRANSLATE_Y;
const INITIAL_SCALE = TARGET_SCALE;

// Multi-Step Zoom Snapping Levels: 35% -> 50% -> 85%
const ZOOM_LEVELS = [0.35, 0.50, 0.85];

const isVideoUrl = (url?: string): boolean => {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0].toLowerCase();
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.m4v') ||
    clean.endsWith('.3gp') ||
    clean.endsWith('.mkv') ||
    clean.includes('/video/') ||
    clean.includes('videocache') ||
    clean.includes('experience-data') ||
    clean.includes('cameracache') ||
    clean.includes('/snaps/video') ||
    url.toLowerCase().includes('.mp4?') ||
    url.toLowerCase().includes('.mov?')
  );
};

const videoThumbnailCache = new Map<string, string>();

export interface FilmRollItem {
  id: string;
  authorName: string;
  authorAvatar: string;
  thumbnailUri: string;
  videoUri?: string;
  caption?: string;
  spot?: string;
  isViewed?: boolean;
  sparksCount?: number;
  hasSparked?: boolean;
}

export interface CanvasStackItem {
  id: string;
  mediaUri: string;
  caption?: string;
  videoUri?: string;
  thumbnailUri?: string;
  authorId?: string;
  authorName?: string;
  authorAvatar?: string;
  authorClass?: string;
  spot?: string;
  tapeColor?: string;
}

export interface CanvasItem {
  id: string;
  type: 'polaroid' | 'reel' | 'sticker' | 'stack' | 'text_bubble';
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation: string; // e.g., '0deg'
  scale?: number;
  authorId?: string;
  mediaUri?: string;
  videoUri?: string;
  thumbnailUri?: string;
  isMirrored?: boolean;
  authorName?: string;
  authorAvatar?: string;
  authorClass?: string;
  caption?: string;
  stickerEmoji?: string;
  sparksCount?: number;
  hasSparked?: boolean;
  spot?: string;
  tapeColor?: string;
  stackItems?: CanvasStackItem[];
  isPinned?: boolean;
  reactions?: Record<string, any>;

  // Text Bubble properties
  bubbleText?: string;
  bubbleStyle?: 'speech' | 'dymo' | 'postit' | 'glow' | 'modern' | 'typewriter' | 'sign_wall';
  bubbleColor?: string;
  bubbleTextColor?: string;
  bubbleFillMode?: 'solid' | 'transparent' | 'frosted' | 'outline' | 'lined';
  bubbleAlign?: 'left' | 'center' | 'right';
  bubbleFontSize?: number;
}

export const MOCK_FILM_ROLLS: FilmRollItem[] = [
  {
    id: 'roll-1',
    authorName: 'Elena Rostova',
    authorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100',
    thumbnailUri: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=300',
    spot: 'Main Library',
    caption: 'Finals study grind with the crew 📚☕',
    sparksCount: 24,
    hasSparked: false,
  },
  {
    id: 'roll-2',
    authorName: 'Liam Vance',
    authorAvatar: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=100',
    thumbnailUri: POSTER_CLASSROOM,
    videoUri: VIDEO_CLASSROOM,
    spot: 'CS Lab',
    caption: 'Debugging sprint in CS hall 💻',
    sparksCount: 17,
    hasSparked: false,
  },
  {
    id: 'roll-3',
    authorName: 'Maya Patel',
    authorAvatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=100',
    thumbnailUri: POSTER_FLOWER,
    videoUri: VIDEO_FLOWER,
    spot: 'Greenhouse',
    caption: 'Campus greenhouse blooming ✨🌸',
    sparksCount: 12,
    hasSparked: false,
  },
  {
    id: 'roll-4',
    authorName: 'Sora Takahashi',
    authorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100',
    thumbnailUri: POSTER_OCEANS,
    videoUri: VIDEO_OCEANS,
    spot: 'Pacific Bluff',
    caption: 'Coastal waters & seabird study 🌊',
    sparksCount: 31,
    hasSparked: true,
  },
];

/**
 * Automatically consolidates cards by author:
 * Any author with more than one post is automatically grouped into a single multi-photo stack deck.
 * Guarantees no author ever appears on multiple separate cards across the canvas board.
 */
export const consolidateCardsByAuthor = (items: CanvasItem[]): CanvasItem[] => {
  const authorMap = new Map<string, CanvasItem>();
  const nonAuthorItems: CanvasItem[] = [];

  for (const item of items) {
    if (item.type === 'sticker' || !item.authorName) {
      nonAuthorItems.push(item);
      continue;
    }

    const key = item.authorName.trim().toLowerCase();
    const existing = authorMap.get(key);

    if (!existing) {
      // First card by this author
      const stack = item.stackItems && item.stackItems.length > 0
        ? [...item.stackItems]
        : [];
      authorMap.set(key, {
        ...item,
        stackItems: stack,
      });
    } else {
      // Merge this post into existing author stack!
      const currentStack: CanvasStackItem[] = existing.stackItems && existing.stackItems.length > 0
        ? [...existing.stackItems]
        : [
          {
            id: existing.id,
            mediaUri: existing.mediaUri || existing.thumbnailUri || '',
            caption: existing.caption,
            videoUri: existing.videoUri,
            thumbnailUri: existing.thumbnailUri,
          },
        ];

      const newPhotos: CanvasStackItem[] = item.stackItems && item.stackItems.length > 0
        ? item.stackItems
        : [
          {
            id: item.id,
            mediaUri: item.mediaUri || item.thumbnailUri || '',
            caption: item.caption,
            videoUri: item.videoUri,
            thumbnailUri: item.thumbnailUri,
          },
        ];

      for (const p of newPhotos) {
        if (!currentStack.some((existingPhoto) => existingPhoto.mediaUri === p.mediaUri && existingPhoto.caption === p.caption)) {
          currentStack.push(p);
        }
      }

      authorMap.set(key, {
        ...existing,
        sparksCount: (existing.sparksCount || 0) + (item.sparksCount || 0),
        hasSparked: existing.hasSparked || item.hasSparked,
        stackItems: currentStack,
      });
    }
  }

  return [...Array.from(authorMap.values()), ...nonAuthorItems];
};

// Curated Initial Spatial Items Across the Canvas Board (298px Base Width, 98px Gutters, 98px Vertical Gap)
// Column 1: x = 120, Column 2: x = 516, Column 3: x = 912, Column 4: x = 1308, Column 5: x = 1704, Column 6: x = 2100
// Base Heights: Square: 298x310, Portrait: 298x388, Tall/Reel: 298x468
export const INITIAL_CANVAS_ITEMS: CanvasItem[] = [];

interface FannedStackCardProps {
  stackItem: CanvasStackItem;
  parentCard: CanvasItem;
  index: number;
  total: number;
  canvasScale?: SharedValue<number>;
  fanProgress: SharedValue<number>;
  onUnstack: (stackItem: CanvasStackItem, offset: { x: number; y: number }) => void;
}

const FannedStackCard: React.FC<FannedStackCardProps> = ({
  stackItem,
  parentCard,
  index,
  total,
  canvasScale,
  fanProgress,
  onUnstack,
}) => {
  // Horizontal spread offset for fan out
  const targetOffsetX = (index - (total - 1) / 2) * 235;
  const targetRotation = `${(index - (total - 1) / 2) * 3}deg`;

  const isStackItemVideo =
    Boolean(stackItem.videoUri) ||
    isVideoUrl(stackItem.mediaUri) ||
    isVideoUrl(stackItem.thumbnailUri);
  const resolvedVideoUri =
    stackItem.videoUri ||
    (isStackItemVideo ? (stackItem.mediaUri || stackItem.thumbnailUri) : undefined);
  const rawThumb = stackItem.thumbnailUri || stackItem.mediaUri;
  const existingImageThumb = rawThumb && !isVideoUrl(rawThumb) ? rawThumb : undefined;

  const [fannedThumb, setFannedThumb] = useState<string | undefined>(() => {
    if (existingImageThumb) return existingImageThumb;
    if (resolvedVideoUri && videoThumbnailCache.has(resolvedVideoUri)) {
      return videoThumbnailCache.get(resolvedVideoUri);
    }
    return undefined;
  });

  useEffect(() => {
    let isMounted = true;
    if (isStackItemVideo && resolvedVideoUri && !existingImageThumb && !fannedThumb) {
      if (videoThumbnailCache.has(resolvedVideoUri)) {
        setFannedThumb(videoThumbnailCache.get(resolvedVideoUri));
        return;
      }
      VideoThumbnails.getThumbnailAsync(resolvedVideoUri, { time: 100, quality: 0.8 })
        .then((res) => {
          if (res?.uri) {
            videoThumbnailCache.set(resolvedVideoUri, res.uri);
            if (isMounted) setFannedThumb(res.uri);
          }
        })
        .catch(() => {
          VideoThumbnails.getThumbnailAsync(resolvedVideoUri, { time: 0, quality: 0.8 })
            .then((res) => {
              if (res?.uri) {
                videoThumbnailCache.set(resolvedVideoUri, res.uri);
                if (isMounted) setFannedThumb(res.uri);
              }
            })
            .catch(() => { });
        });
    }
    return () => {
      isMounted = false;
    };
  }, [isStackItemVideo, resolvedVideoUri, existingImageThumb, fannedThumb]);

  const validFannedThumb = existingImageThumb || fannedThumb;

  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const isDragging = useSharedValue(false);
  const isPastThreshold = useSharedValue(false);

  const triggerLiftHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { }
  };

  const triggerThresholdHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch { }
  };

  const triggerDropHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
  };

  const handleQuickUnstack = () => {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch { }
    onUnstack(stackItem, { x: targetOffsetX + 140, y: 120 });
  };

  const unstackTapGesture = Gesture.Tap()
    .runOnJS(true)
    .onEnd(() => {
      handleQuickUnstack();
    });

  const panGesture = Gesture.Pan()
    .minDistance(10)
    .onStart(() => {
      'worklet';
      isDragging.value = true;
      runOnJS(triggerLiftHaptic)();
    })
    .onUpdate((e) => {
      'worklet';
      const scaleVal = canvasScale ? canvasScale.value : 1;
      dragX.value = e.translationX / scaleVal;
      dragY.value = e.translationY / scaleVal;

      const dist = Math.hypot(dragX.value, dragY.value);
      if (dist > 75 && !isPastThreshold.value) {
        isPastThreshold.value = true;
        runOnJS(triggerThresholdHaptic)();
      } else if (dist <= 75 && isPastThreshold.value) {
        isPastThreshold.value = false;
      }
    })
    .onEnd(() => {
      'worklet';
      isDragging.value = false;
      const dist = Math.hypot(dragX.value, dragY.value);
      if (dist > 75) {
        const finalOffsetX = targetOffsetX + dragX.value;
        const finalOffsetY = dragY.value;
        runOnJS(onUnstack)(stackItem, { x: finalOffsetX, y: finalOffsetY });
      } else {
        dragX.value = withSpring(0, { damping: 15 });
        dragY.value = withSpring(0, { damping: 15 });
        isPastThreshold.value = false;
        runOnJS(triggerDropHaptic)();
      }
    });

  const animatedStyle = useAnimatedStyle(() => {
    const fProg = fanProgress ? fanProgress.value : 0;
    const dX = dragX ? dragX.value : 0;
    const dY = dragY ? dragY.value : 0;
    const isDrag = isDragging ? isDragging.value : false;
    const isPast = isPastThreshold ? isPastThreshold.value : false;

    const spreadX = targetOffsetX * fProg;
    const spreadY = (Math.abs(index - (total - 1) / 2) * 8) * fProg;
    const translateX = spreadX + dX;
    const translateY = spreadY + dY;

    return {
      position: 'absolute',
      left: 24,
      top: 24,
      width: 250,
      height: 330,
      transform: [
        { translateX },
        { translateY },
        { rotate: isDrag ? '0deg' : targetRotation },
        { scale: withSpring(isDrag ? 1.08 : 1, { damping: 15 }) },
      ] as any,
      zIndex: isDrag ? 9999 : 10 + index,
      borderColor: isPast ? '#8B5CF6' : 'rgba(255, 255, 255, 0.7)',
      borderWidth: isPast ? 2.5 : 1,
      shadowColor: isPast ? '#8B5CF6' : '#1E293B',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDrag ? 0.35 : 0.16,
      shadowRadius: isDrag ? 18 : 10,
      elevation: isDrag ? 12 : 5,
    };
  });

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.fannedCardContainer, animatedStyle]}>
        {validFannedThumb ? (
          <Image
            source={{ uri: validFannedThumb }}
            style={styles.fannedCardImage}
            resizeMode="cover"
          />
        ) : isStackItemVideo && resolvedVideoUri ? (
          <Video
            source={{ uri: resolvedVideoUri }}
            style={styles.fannedCardImage}
            resizeMode={ResizeMode.COVER}
            isLooping
            isMuted={true}
            shouldPlay={false}
            useNativeControls={false}
          />
        ) : (
          <Image
            source={{ uri: stackItem.thumbnailUri || stackItem.mediaUri }}
            style={styles.fannedCardImage}
            resizeMode="cover"
          />
        )}

        {(stackItem.videoUri || isStackItemVideo) && (
          <View style={styles.fannedVideoBadge}>
            <Ionicons name="videocam" size={13} color="#FFFFFF" />
          </View>
        )}

        {/* 1-Tap Unstack Action */}
        <GestureDetector gesture={unstackTapGesture}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={handleQuickUnstack}
            style={styles.fannedQuickUnstackBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="arrow-redo" size={12} color="#FFFFFF" />
            <Text style={styles.fannedQuickUnstackText}>Unstack</Text>
          </TouchableOpacity>
        </GestureDetector>

        {/* Bottom card caption pill */}
        <View style={styles.fannedCardBottomPill}>
          <Text numberOfLines={1} style={styles.fannedCardCaption}>
            {stackItem.caption || parentCard.caption || 'Canvas photo'}
          </Text>
          <Text style={styles.fannedDragHint}>Drag card out or tap ↗</Text>
        </View>
      </Animated.View>
    </GestureDetector>
  );
};

interface DraggableCanvasCardProps {
  item: CanvasItem;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string;
  isEditing: boolean;
  onStartEditing: (id: string) => void;
  onCommitEdit: (id: string, updates: { scale: number; rotation: string; x: number; y: number }) => void;
  onUpdateDraft?: (id: string, updates: { scale: number; rotation: string; x: number; y: number }) => void;
  onUpdatePosition: (
    id: string,
    newX: number,
    newY: number,
    editUpdates?: { scale?: number; rotation?: string }
  ) => void;
  isFanned?: boolean;
  onToggleFan?: (expand: boolean) => void;
  canvasScale?: SharedValue<number>;
  canvasTranslateX?: SharedValue<number>;
  canvasTranslateY?: SharedValue<number>;
  isDraggingAnyCard?: SharedValue<boolean>;
  activeDragPointerX?: SharedValue<number>;
  activeDragPointerY?: SharedValue<number>;
  onPress: (item: CanvasItem) => void;
  onToggleSpark: (itemId: string) => void;
  isHeartBursting?: boolean;
  heartBurstKey?: number;
  onHeartBurstFinish?: () => void;
  isActiveVideo?: boolean;
  isInspectorOpen?: boolean;
  onUnstackItem?: (parentCardId: string, stackItem: CanvasStackItem, offset: { x: number; y: number }) => void;
  onOpenStackInspector?: (item: CanvasItem, initialIndex?: number) => void;
  onTogglePin?: (id: string) => void;
  onShowWarning?: (message: string, icon?: string) => void;
  isFreshDrop?: boolean;
  onDismissFreshDrop?: () => void;
  onEditTextBubble?: (item: CanvasItem) => void;
  onDeleteItem?: (id: string) => void;
}

const areCardPropsEqual = (
  prevProps: DraggableCanvasCardProps,
  nextProps: DraggableCanvasCardProps
) => {
  return (
    prevProps.item === nextProps.item &&
    prevProps.currentUserAvatar === nextProps.currentUserAvatar &&
    prevProps.currentUserName === nextProps.currentUserName &&
    prevProps.isEditing === nextProps.isEditing &&
    prevProps.isFanned === nextProps.isFanned &&
    prevProps.isHeartBursting === nextProps.isHeartBursting &&
    prevProps.heartBurstKey === nextProps.heartBurstKey &&
    prevProps.isActiveVideo === nextProps.isActiveVideo &&
    prevProps.isInspectorOpen === nextProps.isInspectorOpen &&
    prevProps.onUnstackItem === nextProps.onUnstackItem &&
    prevProps.onOpenStackInspector === nextProps.onOpenStackInspector &&
    prevProps.currentUserId === nextProps.currentUserId &&
    prevProps.currentUserName === nextProps.currentUserName &&
    prevProps.onTogglePin === nextProps.onTogglePin &&
    prevProps.onShowWarning === nextProps.onShowWarning &&
    prevProps.isFreshDrop === nextProps.isFreshDrop &&
    prevProps.onDismissFreshDrop === nextProps.onDismissFreshDrop &&
    prevProps.onEditTextBubble === nextProps.onEditTextBubble &&
    prevProps.onDeleteItem === nextProps.onDeleteItem
  );
};

const DraggableCanvasCard = React.memo<DraggableCanvasCardProps>(({
  item,
  currentUserId,
  currentUserName,
  currentUserAvatar,
  isEditing,
  onStartEditing,
  onCommitEdit,
  onUpdateDraft,
  onUpdatePosition,
  isFanned,
  onToggleFan,
  canvasScale,
  canvasTranslateX,
  canvasTranslateY,
  isDraggingAnyCard,
  activeDragPointerX,
  activeDragPointerY,
  onPress,
  onToggleSpark,
  isHeartBursting = false,
  heartBurstKey = 0,
  onHeartBurstFinish,
  isActiveVideo = false,
  isInspectorOpen = false,
  onUnstackItem,
  onOpenStackInspector,
  onTogglePin,
  onShowWarning,
  isFreshDrop = false,
  onDismissFreshDrop,
  onEditTextBubble,
  onDeleteItem,
}) => {
  const isSharedStarter = item.id.startsWith('starter-');
  const isOwner = Boolean(
    isSharedStarter ||
    isCurrentUser(item) ||
    (item.authorId && currentUserId && item.authorId === currentUserId) ||
    (!item.authorId && item.authorName && currentUserName && item.authorName.trim().toLowerCase() === currentUserName.trim().toLowerCase())
  );

  const posX = useSharedValue(item.x);
  const posY = useSharedValue(item.y);
  const dragStartX = useSharedValue(item.x);
  const dragStartY = useSharedValue(item.y);
  const isDragging = useSharedValue(false);

  // Edge auto-panning pointer tracking shared values
  const currentPointerX = useSharedValue(-1);
  const currentPointerY = useSharedValue(-1);
  const grabOffsetX = useSharedValue(0);
  const grabOffsetY = useSharedValue(0);

  // Card transform shared values for live continuous scale & rotation
  const cardScale = useSharedValue(item.scale ?? 1.0);
  const cardRotationDeg = useSharedValue(parseFloat(item.rotation) || 0);

  // When canvas auto-pans under card, update card's canvas coordinates so it stays glued under finger
  useFrameCallback(() => {
    'worklet';
    if (!isDragging || !isDragging.value) return;
    if (!currentPointerX || currentPointerX.value < 0 || !currentPointerY || currentPointerY.value < 0) return;
    const scaleVal = (canvasScale && canvasScale.value > 0) ? canvasScale.value : 1;
    const curTx = canvasTranslateX ? canvasTranslateX.value : 0;
    const curTy = canvasTranslateY ? canvasTranslateY.value : 0;
    const grabX = grabOffsetX ? grabOffsetX.value : 0;
    const grabY = grabOffsetY ? grabOffsetY.value : 0;
    if (posX && posY) {
      posX.value = (currentPointerX.value - grabX - curTx) / scaleVal;
      posY.value = (currentPointerY.value - grabY - curTy) / scaleVal;
    }
  });

  // Local HUD state for instant text chip updates
  const [hudScale, setHudScale] = useState<number>(item.scale ?? 1.0);
  const [hudRot, setHudRot] = useState<number>(parseFloat(item.rotation) || 0);
  const [isActivelyDragging, setIsActivelyDragging] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      cardScale.value = item.scale ?? 1.0;
      cardRotationDeg.value = parseFloat(item.rotation) || 0;
      setHudScale(item.scale ?? 1.0);
      setHudRot(parseFloat(item.rotation) || 0);
    }
  }, [item.scale, item.rotation, isEditing]);

  const updateHudState = (s: number, r: number) => {
    setHudScale(s);
    setHudRot(r);
  };

  // Multi-photo Stack & Expand state
  const isStack = !!(item.stackItems && item.stackItems.length > 1);
  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded = isStack && (isFanned !== undefined ? isFanned : internalExpanded);
  const fanProgress = useSharedValue(0);

  useEffect(() => {
    if (isExpanded) {
      fanProgress.value = withSpring(1, { damping: 24, stiffness: 100, mass: 0.8 });
    } else {
      fanProgress.value = withSpring(0, { damping: 22, stiffness: 100 });
    }
  }, [isExpanded]);

  useEffect(() => {
    if (!isStack && isExpanded) {
      setInternalExpanded(false);
      onToggleFan?.(false);
    }
  }, [isStack, isExpanded, onToggleFan]);

  const triggerFanOutHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch { }
  };

  // Stack expansion / fan-out (triggered by hold or Stack Badge tap)
  const handleExpandStack = useCallback(() => {
    if (isStack && !isExpanded) {
      triggerFanOutHaptic();
      isDragging.value = false;
      setInternalExpanded(true);
      onToggleFan?.(true);
      if (onUpdateDraft) {
        onUpdateDraft(item.id, {
          scale: cardScale.value,
          rotation: `${cardRotationDeg.value.toFixed(1)}deg`,
          x: Math.round(posX.value),
          y: Math.round(posY.value),
        });
      }
    }
  }, [isStack, isExpanded, onToggleFan, onUpdateDraft, item.id, cardScale, cardRotationDeg, posX, posY]);

  // Subtle floating Done badge / collapse handler for fanned stack:
  // sets isCardEditing = false, unlocks canvas panning, and saves { scale, rotation, x, y } to the post
  const handleDoneFanned = useCallback(() => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    setInternalExpanded(false);
    onToggleFan?.(false);
    onCommitEdit(item.id, {
      scale: cardScale.value,
      rotation: `${cardRotationDeg.value.toFixed(1)}deg`,
      x: Math.round(posX.value),
      y: Math.round(posY.value),
    });
  }, [item.id, onToggleFan, onCommitEdit, cardScale, cardRotationDeg, posX, posY]);


  // Sync if item coordinates change externally when not dragging or editing
  useEffect(() => {
    if (!isDragging.value && !isEditing) {
      if (Math.abs(posX.value - item.x) > 1 || Math.abs(posY.value - item.y) > 1) {
        posX.value = withTiming(item.x, { duration: 340, easing: Easing.out(Easing.cubic) });
        posY.value = withTiming(item.y, { duration: 340, easing: Easing.out(Easing.cubic) });
      }
    }
  }, [item.x, item.y, isEditing]);

  const triggerLiftHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { }
  };

  const triggerDropHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
  };

  const triggerMediumHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { }
  };

  const fanningHoldTimerRef = useRef<any>(null);

  const cancelFanningHoldTimer = useCallback(() => {
    if (fanningHoldTimerRef.current) {
      clearTimeout(fanningHoldTimerRef.current);
      fanningHoldTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelFanningHoldTimer();
    };
  }, [cancelFanningHoldTimer]);

  // 2. Triggering Edit Mode (Long-press ~350ms): Medium haptic and set isCardEditing = true
  // For stacks: holding for 430ms more after the 350ms resize triggers fanning out the stack
  const handleStartEditing = useCallback(() => {
    if (!isOwner || isExpanded) return;
    if (isFreshDrop && onDismissFreshDrop) {
      onDismissFreshDrop();
    }
    if (!isEditing) {
      triggerMediumHaptic();
      onStartEditing(item.id);
    }

    if (isStack) {
      cancelFanningHoldTimer();
      fanningHoldTimerRef.current = setTimeout(() => {
        fanningHoldTimerRef.current = null;
        handleExpandStack();
      }, 430);
    }
  }, [isOwner, isEditing, isExpanded, onStartEditing, item.id, isStack, cancelFanningHoldTimer, handleExpandStack]);

  const longPressGesture = Gesture.LongPress()
    .runOnJS(true)
    .enabled(Boolean((isOwner || isStack) && !isExpanded))
    .minDuration(isEditing ? 430 : 550)
    .maxDistance(18)
    .onStart(() => {
      try {
        if (isDragging && isDragging.value) {
          return;
        }
        // Non-owners can long-press a stack ONLY to fan it out (never enter edit mode)
        if (!isOwner && isStack) {
          handleExpandStack();
          return;
        }
        handleStartEditing();
      } catch (err) {
        console.warn('longPressGesture onStart warning:', err);
      }
    })
    .onEnd(() => {
      try {
        cancelFanningHoldTimer();
      } catch { }
    })
    .onFinalize(() => {
      try {
        cancelFanningHoldTimer();
      } catch { }
    });

  // Subtle notification when a contributor tries to drag or modify an author's pinned card
  const handlePinnedDragAttempt = useCallback(() => {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } catch { }
    onShowWarning?.('Pinned Memory • Only its author can unlock or move this post', 'lock-closed');
  }, [onShowWarning]);

  // Permission model:
  // - Any contributor can reposition / move an unpinned card
  // - Pinned cards can only be moved if unpinned by their author
  // - Stacks cannot be dragged while fanned / expanded
  const canDrag = !isExpanded;

  // Card translation Pan Gesture:
  // Requires a brief deliberate hold (200ms) when not in edit mode
  // so quick swipes across the screen traverse the 2D canvas without accidentally moving cards!
  // In edit mode, dragging is instant (0ms) so you can fluidly reposition cards once selected.
  const dragGesture = Gesture.Pan()
    .enabled(canDrag)
    .activateAfterLongPress(isEditing ? 0 : 200)
    .onStart((e) => {
      'worklet';
      runOnJS(setIsActivelyDragging)(true);
      if (item.isPinned && !isOwner) {
        runOnJS(handlePinnedDragAttempt)();
        return;
      }
      if (dragStartX && posX) dragStartX.value = posX.value;
      if (dragStartY && posY) dragStartY.value = posY.value;

      const scaleVal = (canvasScale && canvasScale.value > 0) ? canvasScale.value : 1;
      const curTx = canvasTranslateX ? canvasTranslateX.value : 0;
      const curTy = canvasTranslateY ? canvasTranslateY.value : 0;

      const curPosX = posX ? posX.value : item.x;
      const curPosY = posY ? posY.value : item.y;

      if (grabOffsetX) grabOffsetX.value = e.absoluteX - (curPosX * scaleVal + curTx);
      if (grabOffsetY) grabOffsetY.value = e.absoluteY - (curPosY * scaleVal + curTy);
      if (currentPointerX) currentPointerX.value = e.absoluteX;
      if (currentPointerY) currentPointerY.value = e.absoluteY;

      runOnJS(cancelFanningHoldTimer)();
    })
    .onUpdate((e) => {
      'worklet';
      if (item.isPinned && !isOwner) return;

      if (currentPointerX) currentPointerX.value = e.absoluteX;
      if (currentPointerY) currentPointerY.value = e.absoluteY;
      if (activeDragPointerX) activeDragPointerX.value = e.absoluteX;
      if (activeDragPointerY) activeDragPointerY.value = e.absoluteY;

      // Only enter dragging state once finger actually starts moving
      if (isDragging && !isDragging.value) {
        if (Math.hypot(e.translationX, e.translationY) > 4) {
          isDragging.value = true;
          if (isDraggingAnyCard) isDraggingAnyCard.value = true;
          runOnJS(triggerLiftHaptic)();
        } else {
          return;
        }
      }

      const scaleVal = (canvasScale && canvasScale.value > 0) ? canvasScale.value : 1;
      const curTx = canvasTranslateX ? canvasTranslateX.value : 0;
      const curTy = canvasTranslateY ? canvasTranslateY.value : 0;

      const grabX = grabOffsetX ? grabOffsetX.value : 0;
      const grabY = grabOffsetY ? grabOffsetY.value : 0;

      const newX = (e.absoluteX - grabX - curTx) / scaleVal;
      const newY = (e.absoluteY - grabY - curTy) / scaleVal;
      if (posX) posX.value = newX;
      if (posY) posY.value = newY;
      if (isEditing && onUpdateDraft) {
        const curScale = cardScale ? cardScale.value : 1.0;
        const curRot = cardRotationDeg ? `${cardRotationDeg.value.toFixed(1)}deg` : '0deg';
        runOnJS(onUpdateDraft)(item.id, {
          scale: curScale,
          rotation: curRot,
          x: Math.round(newX),
          y: Math.round(newY),
        });
      }
    })
    .onEnd(() => {
      'worklet';
      runOnJS(setIsActivelyDragging)(false);
      if (isDraggingAnyCard) isDraggingAnyCard.value = false;
      if (activeDragPointerX) activeDragPointerX.value = -1;
      if (activeDragPointerY) activeDragPointerY.value = -1;
      if (currentPointerX) currentPointerX.value = -1;
      if (currentPointerY) currentPointerY.value = -1;

      if (item.isPinned && !isOwner) return;
      if (!isDragging || !isDragging.value) return;
      isDragging.value = false;
      const cardW = item.width ?? 298;
      const cardH = item.height ?? 388;
      const curX = posX ? posX.value : item.x;
      const curY = posY ? posY.value : item.y;
      const clampedX = Math.min(Math.max(Math.round(curX), 60), CANVAS_WIDTH - cardW - 60);
      const clampedY = Math.min(Math.max(Math.round(curY), 60), CANVAS_HEIGHT - cardH - 60);
      if (posX) posX.value = clampedX;
      if (posY) posY.value = clampedY;

      const editUpdates = isEditing
        ? {
          scale: cardScale ? cardScale.value : 1.0,
          rotation: cardRotationDeg ? `${cardRotationDeg.value.toFixed(1)}deg` : '0deg',
        }
        : undefined;

      // Always trigger onUpdatePosition so cards can fold into stacks even while in edit mode!
      runOnJS(onUpdatePosition)(item.id, clampedX, clampedY, editUpdates);
      runOnJS(triggerDropHaptic)();

      if (isEditing && onUpdateDraft) {
        const curScale = cardScale ? cardScale.value : 1.0;
        const curRot = cardRotationDeg ? `${cardRotationDeg.value.toFixed(1)}deg` : '0deg';
        runOnJS(onUpdateDraft)(item.id, {
          scale: curScale,
          rotation: curRot,
          x: clampedX,
          y: clampedY,
        });
      }
    })
    .onFinalize(() => {
      'worklet';
      runOnJS(setIsActivelyDragging)(false);
      if (isDragging) isDragging.value = false;
      if (isDraggingAnyCard) isDraggingAnyCard.value = false;
      if (activeDragPointerX) activeDragPointerX.value = -1;
      if (activeDragPointerY) activeDragPointerY.value = -1;
      if (currentPointerX) currentPointerX.value = -1;
      if (currentPointerY) currentPointerY.value = -1;
    });

  const cardGesture = (isOwner || isStack)
    ? Gesture.Simultaneous(dragGesture, longPressGesture)
    : dragGesture;

  // 3. Interactive Corner Bracket Grab Handle: Resize (0.85 - 1.6) & Tilt (-15deg to +15deg with 0deg snap)
  const startScale = useSharedValue(1);
  const startRotDeg = useSharedValue(0);
  const isSnappedAtZero = useSharedValue(false);

  const triggerSnapHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
  };

  const handlePanGesture = Gesture.Pan()
    .onStart(() => {
      'worklet';
      startScale.value = cardScale.value;
      startRotDeg.value = cardRotationDeg.value;
      isSnappedAtZero.value = Math.abs(cardRotationDeg.value) < 1.0;
    })
    .onUpdate((e) => {
      'worklet';
      const cScale = canvasScale ? canvasScale.value : 1;
      const dx = e.translationX / cScale;
      const dy = e.translationY / cScale;

      const cardW = item.width ?? 298;
      const cardH = item.height ?? 388;
      const cx = cardW / 2;
      const cy = cardH / 2;
      const baseR = Math.hypot(cx, cy);
      const baseAngle = Math.atan2(cy, cx);

      const rStart = baseR * startScale.value;
      const angleStart = baseAngle + (startRotDeg.value * Math.PI / 180);
      const hxStart = rStart * Math.cos(angleStart);
      const hyStart = rStart * Math.sin(angleStart);

      const curX = hxStart + dx;
      const curY = hyStart + dy;

      // Distance from center (cx, cy) scales the card: strictly clamped between 0.85 and 1.6
      const curDist = Math.hypot(curX, curY);
      const rawScale = curDist / baseR;
      const clampedScale = Math.min(Math.max(rawScale, 0.85), 1.6);
      cardScale.value = clampedScale;

      // Circular motion Math.atan2(y - cy, x - cx) maps to card rotation (-15deg to +15deg)
      const curAngle = Math.atan2(curY, curX);
      let deltaRad = curAngle - baseAngle;
      let rotDeg = deltaRad * (180 / Math.PI);
      while (rotDeg > 180) rotDeg -= 360;
      while (rotDeg < -180) rotDeg += 360;

      let clampedRot = Math.min(Math.max(rotDeg, -15), 15);

      // Light haptic snap when passing through 0deg
      if (Math.abs(clampedRot) < 1.2) {
        clampedRot = 0;
        if (!isSnappedAtZero.value) {
          isSnappedAtZero.value = true;
          runOnJS(triggerSnapHaptic)();
        }
      } else if (Math.abs(rotDeg) >= 2.0) {
        isSnappedAtZero.value = false;
      }

      cardRotationDeg.value = clampedRot;

      runOnJS(updateHudState)(clampedScale, clampedRot);

      if (onUpdateDraft) {
        runOnJS(onUpdateDraft)(item.id, {
          scale: clampedScale,
          rotation: `${clampedRot.toFixed(1)}deg`,
          x: Math.round(posX.value),
          y: Math.round(posY.value),
        });
      }
    })
    .onEnd(() => {
      'worklet';
      if (onUpdateDraft) {
        runOnJS(onUpdateDraft)(item.id, {
          scale: cardScale.value,
          rotation: `${cardRotationDeg.value.toFixed(1)}deg`,
          x: Math.round(posX.value),
          y: Math.round(posY.value),
        });
      }
    });

  // 4. Exit & Commit Handler for Done Button
  const handleCommitAndExit = useCallback(() => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    onCommitEdit(item.id, {
      scale: cardScale.value,
      rotation: `${cardRotationDeg.value.toFixed(1)}deg`,
      x: Math.round(posX.value),
      y: Math.round(posY.value),
    });
  }, [item.id, onCommitEdit, cardScale, cardRotationDeg, posX, posY]);

  const cachedPeerProfile = useMemo(() => {
    const keyId = item.authorId ? item.authorId.replace(/^@/, '').toLowerCase().trim() : '';
    const keyName = item.authorName ? item.authorName.replace(/^@/, '').toLowerCase().trim() : '';
    return (keyId ? PEER_PROFILE_CACHE.get(keyId) : null) ||
      (keyName ? PEER_PROFILE_CACHE.get(keyName) : null) ||
      (keyId === 'user-alex' || keyName === 'alex rivera' || keyName === 'alexrivera' ? (PEER_PROFILE_CACHE.get('user-alex') || PEER_PROFILE_CACHE.get('alexrivera')) : null) ||
      (keyId === 'user-nana' || keyName === 'nana kim' || keyName === 'nana' ? (PEER_PROFILE_CACHE.get('user-nana') || PEER_PROFILE_CACHE.get('nana')) : null) ||
      null;
  }, [item.authorId, item.authorName]);

  const displayAuthorName = isOwner
    ? (currentUserName || item.authorName || 'Campus Student')
    : (cachedPeerProfile?.name || item.authorName || 'Campus Student');

  const cachedPeerAvatar = cachedPeerProfile?.avatarUri || null;

  const rawAuthorAvatar = isOwner
    ? (currentUserAvatar || cachedPeerAvatar || item.authorAvatar)
    : (cachedPeerAvatar || item.authorAvatar);

  const cardWidth = item.width ?? 298;
  const cardHeight = item.height ?? 388;
  const [imageError, setImageError] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [rawAuthorAvatar]);

  const displayAvatar = (!avatarError && rawAuthorAvatar && typeof rawAuthorAvatar === 'string' && rawAuthorAvatar.trim().length > 0)
    ? rawAuthorAvatar.trim()
    : null;

  useEffect(() => {
    if (!isActiveVideo) {
      setIsVideoReady(false);
    }
  }, [isActiveVideo]);

  const fallbackCover = 'https://images.unsplash.com/photo-1525921429624-479b6a26d84d?w=600';
  const effectiveUri = imageError
    ? fallbackCover
    : (item.mediaUri || item.thumbnailUri || fallbackCover);

  // Video resolution and dynamic thumbnail generation with caching
  const isCardVideo =
    item.type === 'reel' ||
    (item.type as any) === 'video' ||
    (item as any).mediaType === 'video' ||
    Boolean(item.videoUri) ||
    isVideoUrl(item.mediaUri) ||
    isVideoUrl(item.thumbnailUri);
  const resolvedVideoUri =
    item.videoUri ||
    (isCardVideo ? (item.mediaUri || item.thumbnailUri) : undefined);
  const rawThumb = item.thumbnailUri || item.mediaUri;
  const existingImageThumb = rawThumb && !isVideoUrl(rawThumb) ? rawThumb : undefined;

  const [generatedThumb, setGeneratedThumb] = useState<string | undefined>(() => {
    if (existingImageThumb) return existingImageThumb;
    if (resolvedVideoUri && videoThumbnailCache.has(resolvedVideoUri)) {
      return videoThumbnailCache.get(resolvedVideoUri);
    }
    return undefined;
  });

  useEffect(() => {
    let isMounted = true;
    if (isCardVideo && resolvedVideoUri && !existingImageThumb && !generatedThumb) {
      if (videoThumbnailCache.has(resolvedVideoUri)) {
        setGeneratedThumb(videoThumbnailCache.get(resolvedVideoUri));
        return;
      }
      VideoThumbnails.getThumbnailAsync(resolvedVideoUri, { time: 100, quality: 0.8 })
        .then((res) => {
          if (res?.uri) {
            videoThumbnailCache.set(resolvedVideoUri, res.uri);
            if (isMounted) {
              setGeneratedThumb(res.uri);
            }
          }
        })
        .catch(() => {
          VideoThumbnails.getThumbnailAsync(resolvedVideoUri, { time: 0, quality: 0.8 })
            .then((res) => {
              if (res?.uri) {
                videoThumbnailCache.set(resolvedVideoUri, res.uri);
                if (isMounted) setGeneratedThumb(res.uri);
              }
            })
            .catch(() => { });
        });
    }
    return () => {
      isMounted = false;
    };
  }, [isCardVideo, resolvedVideoUri, existingImageThumb, generatedThumb]);

  const validImageThumb = existingImageThumb || generatedThumb;

  const animatedStyle = useAnimatedStyle(() => {
    const rot = isExpanded ? '0deg' : `${cardRotationDeg ? cardRotationDeg.value : 0}deg`;
    const sc = (cardScale ? cardScale.value : 1) * ((isDragging && isDragging.value) ? 1.04 : 1);
    const isTextBubble = item.type === 'text_bubble';
    const isSticker = item.type === 'sticker';
    const baseZ = isTextBubble ? 80 : isSticker ? 50 : 10;
    const baseElevation = isTextBubble ? 7 : isSticker ? 5 : 3;

    const tx = posX ? posX.value : item.x;
    const ty = posY ? posY.value : item.y;

    return {
      position: 'absolute',
      left: 0,
      top: 0,
      width: cardWidth,
      height: cardHeight,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: rot },
        { scale: sc },
      ] as any,
      zIndex: isEditing ? 3000 : isExpanded ? 2800 : (isDragging && isDragging.value) ? 999 : isHeartBursting ? 150 : baseZ,
      shadowColor: '#1E293B',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: (isDragging && isDragging.value) ? 0.25 : 0.08,
      shadowRadius: (isDragging && isDragging.value) ? 20 : 10,
      elevation: (isDragging && isDragging.value) ? 10 : baseElevation,
      overflow: 'visible',
    };
  });

  // Interactive Corner Bracket HUD component
  const renderCornerBracketHUD = () => {
    if (!isEditing) return null;
    return (
      <View pointerEvents="box-none" style={styles.hudOverlay}>
        {/* Floating Top Action Row: Pin/Lock Toggle, Delete, & Done Button */}
        <View pointerEvents="box-none" style={styles.editingActionsRow}>
          {/* Author Pin / Lock Toggle */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => onTogglePin?.(item.id)}
            style={[styles.editingPinPill, item.isPinned && styles.editingPinPillActive]}
          >
            <Ionicons
              name={item.isPinned ? "lock-closed" : "lock-open-outline"}
              size={12}
              color={item.isPinned ? "#FFFFFF" : "#E2E8F0"}
            />
            <Text style={[styles.editingPinPillText, item.isPinned && styles.editingPinPillTextActive]}>
              {item.isPinned ? "Pinned" : "Pin"}
            </Text>
          </TouchableOpacity>

          {/* Delete Button (Photos, Videos, Text Bubbles, Stickers — hidden while stacked) */}
          {onDeleteItem && !isStack && (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => onDeleteItem(item.id)}
              style={styles.editingDeletePill}
            >
              <Ionicons name="trash-outline" size={12} color="#EF4444" />
              <Text style={styles.editingDeletePillText}>Delete</Text>
            </TouchableOpacity>
          )}

          {/* Floating Done Badge */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleCommitAndExit}
            style={styles.editingDonePill}
          >
            <Ionicons name="checkmark-sharp" size={13} color="#FFFFFF" />
            <Text style={styles.editingDonePillText}>Done</Text>
          </TouchableOpacity>
        </View>

        {/* Live Scale & Tilt HUD Chip */}
        <View pointerEvents="none" style={styles.editingLiveHudChip}>
          <Text style={styles.editingLiveHudText}>
            {Math.round(hudScale * 100)}%
            {'  •  '}
            {Math.abs(hudRot) < 0.2
              ? '0.0°'
              : hudRot > 0
                ? `+${hudRot.toFixed(1)}°`
                : `${hudRot.toFixed(1)}°`}
          </Text>
          {Math.abs(hudRot) < 0.2 && (
            <View style={styles.editingSnapDot} />
          )}
        </View>

        {/* Dashed Bounding Guide Frame */}
        <View pointerEvents="none" style={styles.hudBoundingGuide} />

        {/* Top-Left Corner Bracket ⌜ */}
        <View pointerEvents="none" style={[styles.cornerBracket, styles.bracketTopLeft]} />

        {/* Top-Right Corner Bracket ⌝ */}
        <View pointerEvents="none" style={[styles.cornerBracket, styles.bracketTopRight]} />

        {/* Bottom-Left Corner Bracket ⌞ */}
        <View pointerEvents="none" style={[styles.cornerBracket, styles.bracketBottomLeft]} />

        {/* Bottom-Right Enlarged Tactile Grab Pill Handle ⌟ */}
        <GestureDetector gesture={handlePanGesture}>
          <View style={styles.tactileGrabHandle}>
            <View style={styles.grabHandleInner}>
              <View style={styles.grabCornerBracketIcon} />
            </View>
          </View>
        </GestureDetector>
      </View>
    );
  };

  if (item.type === 'sticker') {
    const isImageSticker = Boolean(item.mediaUri);
    return (
      <GestureDetector gesture={isImageSticker ? cardGesture : dragGesture}>
        <Animated.View style={[animatedStyle, isImageSticker && { shadowOpacity: 0, elevation: 0 }]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              } catch { }
            }}
            style={isImageSticker ? styles.stickerImageCard : styles.stickerCard}
          >
            {isImageSticker ? (
              <Image
                source={{ uri: item.mediaUri }}
                style={styles.stickerImageFill}
                resizeMode="contain"
              />
            ) : (
              <Text style={styles.stickerEmojiText}>{item.stickerEmoji}</Text>
            )}
          </TouchableOpacity>
          {isImageSticker && renderCornerBracketHUD()}
        </Animated.View>
      </GestureDetector>
    );
  }

  // Text Bubble Canvas Item (Instagram Stories style typography & decorative bubbles)
  if (item.type === 'text_bubble' && item.bubbleStyle === 'sign_wall') {
    return (
      <GestureDetector gesture={cardGesture}>
        <Animated.View style={[animatedStyle, { shadowOpacity: 0, elevation: 0 }]}>
          <View style={styles.starterSignCard}>
            <View pointerEvents="none" style={styles.starterMarkerBar} />
            <Text style={styles.starterSignTitle}>SIGN{'\n'}THE WALL</Text>
            <Text style={styles.starterSignSub}>
              {item.bubbleText || 'drop your photo, note, or doodle to decorate this place'}
            </Text>
          </View>
          {renderCornerBracketHUD()}
        </Animated.View>
      </GestureDetector>
    );
  }

  if (item.type === 'text_bubble') {
    const bubbleStyle = item.bubbleStyle || 'speech';
    const fillMode = item.bubbleFillMode || 'solid';
    const isSolid = fillMode === 'solid';
    const isFrosted = fillMode === 'frosted';
    const isTransparent = fillMode === 'transparent';
    const isOutline = fillMode === 'outline';
    const isLined = fillMode === 'lined';
    const bgColor = item.bubbleColor || '#18181B';
    const textColor = item.bubbleTextColor || '#FFFFFF';
    const alignment = item.bubbleAlign || 'center';

    const getBubbleFontFamily = () => {
      if (bubbleStyle === 'dymo' || bubbleStyle === 'typewriter') {
        return Platform.OS === 'ios' ? 'Courier' : 'monospace';
      }
      return Platform.OS === 'ios' ? 'System' : 'sans-serif';
    };

    const neonColor = bgColor === '#18181B' ? '#C084FC' : bgColor;

    return (
      <GestureDetector gesture={cardGesture}>
        <Animated.View style={animatedStyle}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => {
              if (isOwner && onEditTextBubble) {
                onEditTextBubble(item);
              }
            }}
            style={[
              styles.textBubbleCardBase,
              bubbleStyle === 'speech' && [
                styles.textBubbleSpeechCard,
                isOutline
                  ? {
                    backgroundColor: 'transparent',
                    borderWidth: 2.5,
                    borderColor: bgColor === '#18181B' ? '#FFFFFF' : bgColor,
                  }
                  : {
                    backgroundColor: bgColor,
                    borderWidth: bgColor === '#FFFFFF' ? 1 : 0,
                    borderColor: 'rgba(0, 0, 0, 0.08)',
                  },
              ],
              bubbleStyle === 'dymo' && [
                styles.textBubbleDymoCard,
                {
                  backgroundColor: isFrosted ? '#FFFFFF' : (bgColor === '#FFFFFF' ? '#18181B' : bgColor),
                  borderColor: isFrosted ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.28)',
                },
              ],
              bubbleStyle === 'postit' && [
                styles.textBubblePostitCard,
                {
                  backgroundColor: bgColor === '#18181B' ? '#FEF08A' : bgColor,
                },
              ],
              bubbleStyle === 'glow' && [
                styles.textBubbleGlowCard,
                isSolid
                  ? {
                    backgroundColor: '#0B0D13',
                    borderColor: neonColor,
                    borderWidth: 2,
                    shadowColor: neonColor,
                    shadowOpacity: 0.95,
                    shadowRadius: 18,
                    elevation: 8,
                  }
                  : {
                    backgroundColor: 'transparent',
                    borderWidth: 0,
                    shadowColor: neonColor,
                    shadowOpacity: 1,
                    shadowRadius: 18,
                    elevation: 0,
                  },
              ],
              bubbleStyle === 'modern' && [
                styles.textBubbleModernCard,
                isFrosted
                  ? {
                    backgroundColor: 'rgba(255, 255, 255, 0.18)',
                    borderWidth: 1,
                    borderColor: 'rgba(255, 255, 255, 0.35)',
                  }
                  : isTransparent
                    ? {
                      backgroundColor: 'transparent',
                      borderWidth: 0,
                    }
                    : {
                      backgroundColor: bgColor,
                      borderWidth: 0,
                    },
              ],
              bubbleStyle === 'typewriter' && [
                styles.textBubbleTypewriterCard,
                isTransparent
                  ? {
                    backgroundColor: 'transparent',
                    borderLeftWidth: 0,
                  }
                  : {
                    backgroundColor: '#FAF8F5',
                    borderLeftWidth: 4,
                    borderLeftColor: bgColor,
                  },
              ],
            ]}
          >
            {/* Speech Bubble Comic Tail */}
            {bubbleStyle === 'speech' && (
              <View
                style={[
                  styles.speechBubbleTail,
                  {
                    borderTopColor: isOutline
                      ? (bgColor === '#18181B' ? '#FFFFFF' : bgColor)
                      : bgColor,
                  },
                ]}
              />
            )}

            {/* Post-It Pin Graphic */}
            {bubbleStyle === 'postit' && (
              <View style={styles.postitPin}>
                <View style={styles.postitPinHead} />
              </View>
            )}

            {/* Post-It Lined Paper Rule Lines */}
            {bubbleStyle === 'postit' && isLined && (
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <View style={[styles.ruledLine, { top: 38 }]} />
                <View style={[styles.ruledLine, { top: 66 }]} />
                <View style={[styles.ruledLine, { top: 94 }]} />
                <View style={[styles.ruledLine, { top: 122 }]} />
              </View>
            )}

            <Text
              style={[
                styles.textBubbleCardContent,
                {
                  fontSize: item.bubbleFontSize || 16,
                  fontFamily: getBubbleFontFamily(),
                  color:
                    bubbleStyle === 'glow'
                      ? '#FFFFFF'
                      : bubbleStyle === 'modern' && isFrosted
                        ? '#FFFFFF'
                        : bubbleStyle === 'speech' && isOutline
                          ? '#FFFFFF'
                          : textColor,
                  textAlign: alignment,
                  letterSpacing: bubbleStyle === 'dymo' ? 2.5 : 0,
                  textTransform: bubbleStyle === 'dymo' ? 'uppercase' : 'none',
                  textShadowColor:
                    bubbleStyle === 'glow'
                      ? neonColor
                      : isFrosted || isTransparent
                        ? 'rgba(0,0,0,0.45)'
                        : undefined,
                  textShadowOffset: bubbleStyle === 'glow' ? { width: 0, height: 0 } : { width: 0, height: 1 },
                  textShadowRadius: bubbleStyle === 'glow' ? 14 : 3,
                },
              ]}
            >
              {item.bubbleText || 'Thought...'}
            </Text>
          </TouchableOpacity>

          {renderCornerBracketHUD()}
        </Animated.View>
      </GestureDetector>
    );
  }

  // Multi-photo Stack state
  const [activeStackIndex, setActiveStackIndex] = useState(0);
  const totalStack = isStack ? item.stackItems!.length : 1;
  const currentStackPhoto = isStack ? item.stackItems![activeStackIndex % totalStack] : null;
  const nextStackPhoto = isStack && totalStack > 1 ? item.stackItems![(activeStackIndex + 1) % totalStack] : null;
  const thirdStackPhoto = isStack && totalStack > 2 ? item.stackItems![(activeStackIndex + 2) % totalStack] : null;

  const stackAuthorId = currentStackPhoto?.authorId || item.authorId;
  const stackAuthorNameRaw = currentStackPhoto?.authorName || item.authorName;
  const stackAuthorAvatarRaw = currentStackPhoto?.authorAvatar || item.authorAvatar;
  const stackIsOwner = isStack
    ? Boolean(
      isCurrentUser({ authorId: stackAuthorId, authorName: stackAuthorNameRaw } as any) ||
      (stackAuthorId && currentUserId && stackAuthorId === currentUserId) ||
      (!stackAuthorId && stackAuthorNameRaw && currentUserName && stackAuthorNameRaw.trim().toLowerCase() === currentUserName.trim().toLowerCase())
    )
    : isOwner;
  const stackPeerProfile = useMemo(() => {
    const keyId = stackAuthorId ? stackAuthorId.replace(/^@/, '').toLowerCase().trim() : '';
    const keyName = stackAuthorNameRaw ? stackAuthorNameRaw.replace(/^@/, '').toLowerCase().trim() : '';
    return (keyId ? PEER_PROFILE_CACHE.get(keyId) : null) ||
      (keyName ? PEER_PROFILE_CACHE.get(keyName) : null) ||
      null;
  }, [stackAuthorId, stackAuthorNameRaw]);
  const stackDisplayAuthorName = stackIsOwner
    ? (currentUserName || stackAuthorNameRaw || 'Campus Student')
    : (stackPeerProfile?.name || stackAuthorNameRaw || 'Campus Student');
  const stackRawAvatar = stackIsOwner
    ? (currentUserAvatar || stackPeerProfile?.avatarUri || stackAuthorAvatarRaw)
    : (stackPeerProfile?.avatarUri || stackAuthorAvatarRaw);
  const stackDisplayAvatar =
    stackRawAvatar && typeof stackRawAvatar === 'string' && stackRawAvatar.trim().length > 0
      ? stackRawAvatar.trim()
      : null;

  const isStackVideo =
    (currentStackPhoto as any)?.type === 'reel' ||
    (currentStackPhoto as any)?.type === 'video' ||
    (currentStackPhoto as any)?.mediaType === 'video' ||
    Boolean(currentStackPhoto?.videoUri) ||
    isVideoUrl(currentStackPhoto?.mediaUri) ||
    isVideoUrl(currentStackPhoto?.thumbnailUri);
  const resolvedStackVideoUri =
    currentStackPhoto?.videoUri ||
    (isStackVideo ? (currentStackPhoto?.mediaUri || currentStackPhoto?.thumbnailUri) : undefined);
  const rawStackThumb = currentStackPhoto?.thumbnailUri || currentStackPhoto?.mediaUri;
  const existingStackImageThumb = rawStackThumb && !isVideoUrl(rawStackThumb) ? rawStackThumb : undefined;

  const [generatedStackThumb, setGeneratedStackThumb] = useState<string | undefined>(() => {
    if (existingStackImageThumb) return existingStackImageThumb;
    if (resolvedStackVideoUri && videoThumbnailCache.has(resolvedStackVideoUri)) {
      return videoThumbnailCache.get(resolvedStackVideoUri);
    }
    return undefined;
  });

  useEffect(() => {
    let isMounted = true;
    if (isStackVideo && resolvedStackVideoUri && !existingStackImageThumb && !generatedStackThumb) {
      if (videoThumbnailCache.has(resolvedStackVideoUri)) {
        setGeneratedStackThumb(videoThumbnailCache.get(resolvedStackVideoUri));
        return;
      }
      VideoThumbnails.getThumbnailAsync(resolvedStackVideoUri, { time: 100, quality: 0.8 })
        .then((res) => {
          if (res?.uri) {
            videoThumbnailCache.set(resolvedStackVideoUri, res.uri);
            if (isMounted) {
              setGeneratedStackThumb(res.uri);
            }
          }
        })
        .catch(() => {
          VideoThumbnails.getThumbnailAsync(resolvedStackVideoUri, { time: 0, quality: 0.8 })
            .then((res) => {
              if (res?.uri) {
                videoThumbnailCache.set(resolvedStackVideoUri, res.uri);
                if (isMounted) setGeneratedStackThumb(res.uri);
              }
            })
            .catch(() => { });
        });
    }
    return () => {
      isMounted = false;
    };
  }, [isStackVideo, resolvedStackVideoUri, existingStackImageThumb, generatedStackThumb]);

  const validStackImageThumb = existingStackImageThumb || generatedStackThumb;

  const lastStackTapRef = useRef<number>(0);
  const singleStackTapTimerRef = useRef<any>(null);

  // Gesture on Stack:
  // - Single tap: cycles the stack photos directly on the canvas card
  // - Double tap: opens the modal showing ONLY this stack's contents (cycles only stack contents)
  const handleStackCardPress = useCallback(() => {
    const now = Date.now();
    const last = lastStackTapRef.current;

    if (now - last < 300) {
      // Double tap detected!
      if (singleStackTapTimerRef.current) {
        clearTimeout(singleStackTapTimerRef.current);
        singleStackTapTimerRef.current = null;
      }
      lastStackTapRef.current = 0;
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch { }
      // Open modal showing ONLY this stack's contents
      onOpenStackInspector?.(item, activeStackIndex);
    } else {
      lastStackTapRef.current = now;
      if (singleStackTapTimerRef.current) {
        clearTimeout(singleStackTapTimerRef.current);
      }
      singleStackTapTimerRef.current = setTimeout(() => {
        singleStackTapTimerRef.current = null;
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch { }
        setActiveStackIndex((prev) => (prev + 1) % totalStack);
      }, 240);
    }
  }, [item, activeStackIndex, totalStack, onOpenStackInspector]);

  const handleCardPressAction = () => {
    if (isStack) {
      handleStackCardPress();
    } else {
      onPress(item);
    }
  };

  const getInitials = (name?: string) => {
    if (!name) return 'AC';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Render Multi-Photo Stack Deck (Multiple Photos by a Particular Account)
  if (isStack && nextStackPhoto) {
    const initials = getInitials(displayAuthorName);
    const stackInitials = getInitials(stackDisplayAuthorName);

    // Expanded Fanned View: user can drag individual cards out or tap unstack
    if (isExpanded) {
      return (
        <Animated.View style={animatedStyle}>
          {/* Header Action Bar: Stack Title & Hint + Done Button */}
          <View style={styles.expandedHeaderOverlay}>
            <View style={styles.expandedStackTitlePill}>
              <Ionicons name="albums" size={17} color="#A78BFA" />
              <Text style={styles.expandedStackTitleText}>
                STACK ({totalStack})
              </Text>
              <View style={styles.expandedDividerDot} />
              <Text style={styles.expandedStackHintText}>
                Drag card out to detach
              </Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleDoneFanned}
              style={styles.expandedDoneButton}
            >
              <Ionicons name="checkmark-circle" size={15} color="#FFFFFF" />
              <Text style={styles.expandedDoneButtonText}>Done</Text>
            </TouchableOpacity>
          </View>

          {/* Fanned Stack Cards */}
          <View style={styles.expandedCardsContainer}>
            {item.stackItems!.map((sItem, idx) => (
              <FannedStackCard
                key={sItem.id || `fanned-${idx}`}
                stackItem={sItem}
                parentCard={item}
                index={idx}
                total={totalStack}
                canvasScale={canvasScale}
                fanProgress={fanProgress}
                onUnstack={(targetItem, offset) => {
                  onUnstackItem?.(item.id, targetItem, offset);
                }}
              />
            ))}
          </View>
        </Animated.View>
      );
    }

    // Default Collapsed Stack Deck
    return (
      <GestureDetector gesture={cardGesture}>
        <Animated.View style={animatedStyle}>
          <View style={styles.stackOuterWrap}>
            {/* Third Underlay Card (if 3+ photos, angled peeking top-right) */}
            {thirdStackPhoto && (
              <View pointerEvents="none" style={[styles.stackUnderlayCard, styles.stackThirdCard]}>
                <Image
                  source={{ uri: thirdStackPhoto.mediaUri }}
                  style={styles.stackImage}
                  resizeMode="cover"
                />
              </View>
            )}

            {/* Second Underlay Card (peeking out rotated -11° to top-left) */}
            <View pointerEvents="none" style={[styles.stackUnderlayCard, styles.stackSecondCard]}>
              <Image
                source={{ uri: nextStackPhoto.mediaUri }}
                style={styles.stackImage}
                resizeMode="cover"
              />
            </View>

            {/* Top / Front Card */}
            <TouchableOpacity
              activeOpacity={0.92}
              onPress={handleCardPressAction}
              style={styles.stackFrontCard}
            >
              {(() => {
                if (isStackVideo && resolvedStackVideoUri) {
                  const canPlayStackVideo = isActiveVideo && !isEditing && !isActivelyDragging && !isInspectorOpen;

                  return (
                    <View style={StyleSheet.absoluteFill}>
                      {/* 1. Base thumbnail fallback: real image URL or dark placeholder */}
                      {validStackImageThumb ? (
                        <Image
                          source={{ uri: validStackImageThumb }}
                          style={styles.stackImage}
                          resizeMode="cover"
                          onError={() => setImageError(true)}
                        />
                      ) : (
                        <Video
                          source={{ uri: resolvedStackVideoUri }}
                          style={StyleSheet.absoluteFill}
                          resizeMode={ResizeMode.COVER}
                          isLooping
                          isMuted={true}
                          shouldPlay={false}
                          useNativeControls={false}
                        />
                      )}

                      {/* 2. Video layer: ONLY mounted when active center video to prevent LMK shutdown */}
                      {canPlayStackVideo && (
                        <Video
                          source={{ uri: resolvedStackVideoUri }}
                          fallbackUri={validStackImageThumb}
                          style={StyleSheet.absoluteFill}
                          resizeMode={ResizeMode.COVER}
                          isLooping
                          isMuted={true}
                          shouldPlay={true}
                          useNativeControls={false}
                          onReadyForDisplay={() => setIsVideoReady(true)}
                          onPlaybackStatusUpdate={(status) => {
                            if (status?.isLoaded && status?.isPlaying && !isVideoReady) {
                              setIsVideoReady(true);
                            }
                          }}
                          onError={() => setImageError(true)}
                        />
                      )}
                    </View>
                  );
                }

                return (
                  <Image
                    source={{ uri: currentStackPhoto?.mediaUri || effectiveUri }}
                    style={styles.stackImage}
                    resizeMode="cover"
                    onError={() => setImageError(true)}
                  />
                );
              })()}

              {(currentStackPhoto?.videoUri || isVideoUrl(currentStackPhoto?.mediaUri) || isVideoUrl(currentStackPhoto?.thumbnailUri)) && (
                <View style={styles.videoBadge}>
                  <Ionicons name={isActiveVideo ? "play" : "videocam"} size={13} color="#FFFFFF" style={{ marginLeft: 1 }} />
                </View>
              )}

              {/* Top Left Badges (Pinned & Spot) */}
              <View style={styles.cardTopLeftBadges}>
                {item.isPinned && !isEditing && (
                  <View style={styles.cardPinnedBadge}>
                    <Ionicons name="lock-closed" size={10} color="#FBBF24" />
                    <Text style={styles.cardPinnedBadgeText}>Pinned</Text>
                  </View>
                )}
                {item.spot ? (
                  <View style={styles.cardLocationBadge}>
                    <Text numberOfLines={1} style={styles.cardLocationBadgeText}>
                      {item.spot}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Floating Pill: [Profile Avatar / Initials] Author / Caption (synced to active stack item) */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => onOpenStackInspector ? onOpenStackInspector(item, activeStackIndex) : onPress(item)}
                style={styles.stackPill}
              >
                {stackDisplayAvatar ? (
                  <Image
                    source={{ uri: stackDisplayAvatar }}
                    style={styles.stackPillAvatar}
                    onError={() => setAvatarError(true)}
                  />
                ) : (
                  <View style={styles.stackPillInitialsBadge}>
                    <Text style={styles.stackPillInitialsText}>{stackInitials}</Text>
                  </View>
                )}
                <View style={styles.stackPillTextCol}>
                  <Text numberOfLines={1} style={styles.stackPillAuthorName}>
                    {stackDisplayAuthorName}
                  </Text>
                  <Text numberOfLines={1} style={styles.stackPillCaption}>
                    {currentStackPhoto?.caption || item.caption || 'Campus moments'}
                  </Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={handleExpandStack}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.stackCountBadge}
                >
                  <Ionicons name="albums" size={17} color="#64748B" />
                  <Text style={styles.stackCountText}>{totalStack}</Text>
                </TouchableOpacity>
              </TouchableOpacity>

              {/* Cute Heart Burst Pop on Card */}
              {isHeartBursting && (
                <CuteHeartBurst key={heartBurstKey} onFinish={onHeartBurstFinish} />
              )}
            </TouchableOpacity>
          </View>

          {/* Fresh Drop Spotlight Aura (Diffuse ambient glow outside overflow boundary) */}
          {isFreshDrop && <View pointerEvents="none" style={styles.freshDropAura} />}

          {/* Fresh Drop Badge (Fully unclipped and prominent above card) */}
          {isFreshDrop && !isEditing && (
            <Animated.View
              entering={FadeInUp.duration(260)}
              exiting={FadeOutUp.duration(200)}
              pointerEvents="none"
              style={styles.freshDropBadge}
            >
              <Ionicons name="sparkles" size={11} color="#FFFFFF" />
              <Text style={styles.freshDropBadgeText}>JUST DROPPED • YOURS</Text>
            </Animated.View>
          )}

          {renderCornerBracketHUD()}
        </Animated.View>
      </GestureDetector>
    );
  }

  return (
    <GestureDetector gesture={cardGesture}>
      <Animated.View style={animatedStyle}>
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={() => onPress(item)}
          style={styles.galleryCard}
        >
          {(() => {
            if (isCardVideo && resolvedVideoUri) {
              const canPlayVideo = isActiveVideo && !isEditing && !isActivelyDragging && !isInspectorOpen;

              return (
                <View style={StyleSheet.absoluteFill}>
                  {/* 1. Base thumbnail fallback: only rendered if a valid image URL exists */}
                  {validImageThumb ? (
                    <Image
                      source={{ uri: validImageThumb }}
                      style={styles.photoImage}
                      resizeMode="cover"
                      onError={() => setImageError(true)}
                    />
                  ) : (
                    <Video
                      source={{ uri: resolvedVideoUri }}
                      style={[StyleSheet.absoluteFill, item.isMirrored && { transform: [{ scaleX: -1 }] }]}
                      resizeMode={ResizeMode.COVER}
                      isLooping
                      isMuted={true}
                      shouldPlay={false}
                      useNativeControls={false}
                    />
                  )}

                  {/* 2. Video layer: ONLY mounted when active center video to prevent native decoder crash and OOM */}
                  {canPlayVideo && (
                    <Video
                      source={{ uri: resolvedVideoUri }}
                      fallbackUri={validImageThumb}
                      style={[StyleSheet.absoluteFill, item.isMirrored && { transform: [{ scaleX: -1 }] }]}
                      resizeMode={ResizeMode.COVER}
                      isLooping
                      isMuted={true}
                      shouldPlay={true}
                      useNativeControls={false}
                      onReadyForDisplay={() => setIsVideoReady(true)}
                      onPlaybackStatusUpdate={(status) => {
                        if (status?.isLoaded && status?.isPlaying && !isVideoReady) {
                          setIsVideoReady(true);
                        }
                      }}
                      onError={() => setImageError(true)}
                    />
                  )}
                </View>
              );
            }

            return (
              <Image
                source={{ uri: effectiveUri }}
                style={styles.photoImage}
                resizeMode="cover"
                onError={() => setImageError(true)}
              />
            );
          })()}

          {/* Top Left Badges (Pinned & Spot) */}
          <View style={styles.cardTopLeftBadges}>
            {item.isPinned && !isEditing && (
              <View style={styles.cardPinnedBadge}>
                <Ionicons name="lock-closed" size={10} color="#FBBF24" />
                <Text style={styles.cardPinnedBadgeText}>Pinned</Text>
              </View>
            )}
            {item.spot ? (
              <View style={styles.cardLocationBadge}>
                <Text numberOfLines={1} style={styles.cardLocationBadgeText}>
                  {item.spot}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Video Indicator Pill (Top Right) */}
          {(item.type === 'reel' || item.videoUri || isVideoUrl(item.mediaUri) || isVideoUrl(item.thumbnailUri)) && (
            <View style={styles.videoBadge}>
              <Ionicons name={isActiveVideo ? "play" : "videocam"} size={13} color="#FFFFFF" style={{ marginLeft: 1 }} />
            </View>
          )}

          {/* Floating Author + Caption Pill (Anchored lower-left) */}
          {(item.authorName || item.caption) && (
            <View style={styles.floatingAuthorPill}>
              {displayAvatar ? (
                <Image
                  source={{ uri: displayAvatar }}
                  style={styles.pillAvatar}
                  onError={() => setAvatarError(true)}
                />
              ) : (
                <View style={styles.pillAvatarPlaceholder}>
                  <Text style={styles.pillAvatarInitials}>
                    {getInitials(displayAuthorName)}
                  </Text>
                </View>
              )}
              <View style={styles.pillTextCol}>
                <Text numberOfLines={1} style={styles.pillAuthorName}>
                  {displayAuthorName}
                </Text>
                {item.caption ? (
                  <Text numberOfLines={1} style={styles.pillCaption}>
                    {item.caption}
                  </Text>
                ) : null}
              </View>
            </View>
          )}

          {/* Cute Heart Burst Pop on Card */}
          {isHeartBursting && (
            <CuteHeartBurst key={heartBurstKey} onFinish={onHeartBurstFinish} />
          )}
        </TouchableOpacity>

        {/* Fresh Drop Spotlight Aura (Diffuse ambient glow outside overflow boundary) */}
        {isFreshDrop && <View pointerEvents="none" style={styles.freshDropAura} />}

        {/* Fresh Drop Badge (Fully unclipped and prominent above card) */}
        {isFreshDrop && !isEditing && (
          <Animated.View
            entering={FadeInUp.duration(260)}
            exiting={FadeOutUp.duration(200)}
            pointerEvents="none"
            style={styles.freshDropBadge}
          >
            <Ionicons name="sparkles" size={11} color="#FFFFFF" />
            <Text style={styles.freshDropBadgeText}>JUST DROPPED • YOURS</Text>
          </Animated.View>
        )}

        {renderCornerBracketHUD()}
      </Animated.View>
    </GestureDetector>
  );
}, areCardPropsEqual);
export const DraggableCanvasItem = DraggableCanvasCard;

export interface QuadFeedScreenProps {
  boardItems?: CanvasItem[];
  onUpdateBoardItems?: React.Dispatch<React.SetStateAction<CanvasItem[]>>;
  posts?: QuadPost[];
  onUpdatePosts?: React.Dispatch<React.SetStateAction<QuadPost[]>>;
  filmRolls?: FilmRollItem[];
  onUpdateFilmRolls?: React.Dispatch<React.SetStateAction<FilmRollItem[]>>;
  currentUser?: { id?: string; name: string; avatar: string };
  onNavigateTab?: (tab: NavTabKey) => void;
  onOpenSnapModal?: () => void;
  onOpenProfile?: (author?: any) => void;
  onPostToVault?: (vaultData: any) => void;
  hasDroppedToday?: boolean;
  freshDropId?: string | null;
  onClearFreshDrop?: () => void;
  focusTarget?: { id: string; nonce: number } | null;
  onClearFocusTarget?: () => void;
}

export const QuadFeedScreen: React.FC<QuadFeedScreenProps> = React.memo(({
  boardItems: externalBoardItems,
  onUpdateBoardItems: externalOnUpdateBoardItems,
  posts: externalPosts,
  onUpdatePosts: externalOnUpdatePosts,
  filmRolls: externalFilmRolls,
  onUpdateFilmRolls: externalOnUpdateFilmRolls,
  currentUser = {
    id: 'user-alex',
    name: 'Alex Rivera',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100',
  },
  onNavigateTab,
  onOpenSnapModal,
  onOpenProfile,
  onPostToVault,
  hasDroppedToday = false,
  freshDropId: externalFreshDropId,
  onClearFreshDrop,
  focusTarget,
  onClearFocusTarget,
}) => {
  const insets = useSafeAreaInsets();
  const safeTop = Math.max(
    insets.top,
    Platform.OS === 'android' ? (StatusBar.currentHeight || 28) : 0
  );
  const currentUserId = currentUser.id || 'user-alex';
  const currentUserName = currentUser.name || 'Alex Rivera';

  const [internalPosts, setInternalPosts] = useState<QuadPost[]>(INITIAL_QUAD_POSTS);
  const posts = externalPosts || internalPosts;
  const setPosts = externalOnUpdatePosts || setInternalPosts;

  const [internalFilmRolls, setInternalFilmRolls] = useState<FilmRollItem[]>(MOCK_FILM_ROLLS);
  const filmRolls = externalFilmRolls || internalFilmRolls;
  const setFilmRolls = externalOnUpdateFilmRolls || setInternalFilmRolls;

  const [internalBoardItems, setInternalBoardItems] = useState<CanvasItem[]>([]);
  const boardItems = externalBoardItems || internalBoardItems;
  const setBoardItems = externalOnUpdateBoardItems || setInternalBoardItems;
  const setCanvasItems = setBoardItems;
  const canvasItems = boardItems;
  const blockedUsers = useVaultStore((s) => s.blockedUsers);

  // Exact 100%-accurate camera pan/zoom jump when tapping any Scrapbook notification
  const handledFocusNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!focusTarget?.id) return;
    if (handledFocusNonceRef.current === focusTarget.nonce) return;

    // Match top-level card OR any item folded inside a stack
    const targetCard = boardItems.find(
      (c) =>
        c.id === focusTarget.id ||
        (Array.isArray(c.stackItems) && c.stackItems.some((s) => s.id === focusTarget.id))
    );
    if (!targetCard) return;

    handledFocusNonceRef.current = focusTarget.nonce;

    const vw = viewportLayoutRef.current.width > 0 ? viewportLayoutRef.current.width : SCREEN_WIDTH;
    const vh = viewportLayoutRef.current.height > 0 ? viewportLayoutRef.current.height : SCREEN_HEIGHT;
    const cardW = targetCard.width ?? 298;
    const cardH = targetCard.height ?? 388;
    const centerX = targetCard.x + cardW / 2;
    const centerY = targetCard.y + cardH / 2;
    const zoomScale = 0.85;
    const cam = calculateCameraTranslation(centerX, centerY, zoomScale, vw, vh);

    // Cancel editing/fanned states so the target card is unobstructed
    setEditingCardId(null);
    setFannedStackId(null);

    // Mark layout initialized so initial camera effect never overrides our jump
    hasInitializedLayoutRef.current = true;

    currentScale.value = withSpring(zoomScale, { damping: 18, stiffness: 150 });
    canvasTranslateX.value = withSpring(cam.tx, { damping: 18, stiffness: 150 });
    canvasTranslateY.value = withSpring(cam.ty, { damping: 18, stiffness: 150 });

    // Subtle visual highlight pulse using freshDropId glow
    setFreshDropId(targetCard.id);

    // If the target is inside a stack, briefly fan it open once landed
    if (targetCard.id !== focusTarget.id && Array.isArray(targetCard.stackItems) && targetCard.stackItems.length > 1) {
      setTimeout(() => {
        setFannedStackId(targetCard.id);
      }, 420);
    }

    onClearFocusTarget?.();
  }, [focusTarget, boardItems, onClearFocusTarget]);
  const hiddenPostIds = useVaultStore((s) => s.hiddenPostIds);

  const isEntryVisible = useCallback(
    (entry: { id: string; authorId?: string; authorName?: string }) => {
      const isMine = Boolean(
        (entry.authorId && currentUserId && entry.authorId === currentUserId) ||
        (!entry.authorId && entry.authorName && currentUserName && entry.authorName.trim().toLowerCase() === currentUserName.trim().toLowerCase())
      );
      if (isMine) return true;
      const blockedIds = new Set(blockedUsers.map((b) => b.blockedId.toLowerCase()));
      const blockedHandles = new Set(
        blockedUsers.map((b) => b.blockedHandle.replace(/^@/, '').toLowerCase()).filter(Boolean)
      );
      const hiddenSet = new Set(hiddenPostIds);
      if (hiddenSet.has(entry.id)) return false;
      const aId = (entry.authorId || '').toLowerCase().trim();
      const aName = (entry.authorName || '').toLowerCase().trim();
      if (aId && (blockedIds.has(aId) || blockedHandles.has(aId.replace(/^user-/, '')))) {
        return false;
      }
      if (aName && blockedHandles.has(aName)) return false;
      return true;
    },
    [blockedUsers, hiddenPostIds, currentUserId, currentUserName]
  );

  const isBoardItemVisible = useCallback(
    (item: CanvasItem) => {
      if (item.stackItems && item.stackItems.length > 0) {
        return item.stackItems.some((s) => isEntryVisible(s));
      }
      return isEntryVisible(item);
    },
    [isEntryVisible]
  );

  const visibleBoardItems = useMemo(() => {
    const result: CanvasItem[] = [];
    for (const item of boardItems || []) {
      if (item.stackItems && item.stackItems.length > 1) {
        const visibleStack = item.stackItems.filter((s) => isEntryVisible(s));
        if (visibleStack.length === 0) continue;
        if (visibleStack.length === 1) {
          const only = visibleStack[0];
          result.push({
            ...item,
            id: only.id,
            type: only.videoUri ? 'reel' : 'polaroid',
            mediaUri: only.mediaUri,
            videoUri: only.videoUri,
            thumbnailUri: only.thumbnailUri,
            caption: only.caption,
            authorId: only.authorId || item.authorId,
            authorName: only.authorName || item.authorName,
            authorAvatar: only.authorAvatar || item.authorAvatar,
            authorClass: only.authorClass || item.authorClass,
            spot: only.spot ?? item.spot,
            tapeColor: only.tapeColor ?? item.tapeColor,
            stackItems: undefined,
          });
        } else if (!isEntryVisible(item)) {
          const lead = visibleStack[0];
          result.push({
            ...item,
            id: lead.id,
            mediaUri: lead.mediaUri,
            videoUri: lead.videoUri,
            thumbnailUri: lead.thumbnailUri,
            caption: lead.caption,
            authorId: lead.authorId || item.authorId,
            authorName: lead.authorName || item.authorName,
            authorAvatar: lead.authorAvatar || item.authorAvatar,
            authorClass: lead.authorClass || item.authorClass,
            spot: lead.spot ?? item.spot,
            tapeColor: lead.tapeColor ?? item.tapeColor,
            stackItems: visibleStack,
          });
        } else {
          result.push({
            ...item,
            stackItems: visibleStack,
          });
        }
      } else if (isEntryVisible(item)) {
        result.push(item);
      }
    }
    return result;
  }, [boardItems, isEntryVisible]);
  const [zoomPercent, setZoomPercent] = useState<number>(50);
  const calculateActiveCenterVideoRef = useRef<() => void>(() => { });

  // Keep user-owned board items' author avatars updated when profile picture changes
  useEffect(() => {
    if (!currentUser?.avatar) return;
    setBoardItems((prev) => {
      let hasChanges = false;
      const updated = prev.map((item) => {
        if (
          isCurrentUser(item) ||
          item.authorId === currentUserId ||
          item.authorName?.trim().toLowerCase() === currentUserName.trim().toLowerCase()
        ) {
          if (item.authorAvatar !== currentUser.avatar) {
            hasChanges = true;
            return { ...item, authorAvatar: currentUser.avatar };
          }
        }
        return item;
      });
      return hasChanges ? updated : prev;
    });
  }, [currentUser?.avatar, currentUserId, currentUserName, setBoardItems]);

  // Prefetch peer profiles for all authors on the Scrapbook canvas
  useEffect(() => {
    const authors = Array.from(
      new Set(
        (boardItems || [])
          .map((item) => item.authorId || item.authorName)
          .filter(Boolean)
      )
    );
    authors.forEach((a) => {
      fetchRemoteProfile(String(a)).catch(() => { });
    });
  }, [boardItems]);

  // Anti-Griefing Warning Toast Banner State & Visible Feedback
  const [warningToast, setWarningToast] = useState<{ message: string; icon?: string } | null>(null);
  const toastTimerRef = useRef<any>(null);

  const showWarningToast = useCallback((message: string, icon = 'shield-half') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setWarningToast({ message, icon });
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } catch { }
    toastTimerRef.current = setTimeout(() => {
      setWarningToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Fresh Drop Tracking & Spotlight Aura State
  const [internalFreshDropId, setInternalFreshDropId] = useState<string | null>(null);
  const activeFreshDropId = externalFreshDropId !== undefined ? externalFreshDropId : internalFreshDropId;
  const setFreshDropId = setInternalFreshDropId;
  const lastHandledDropIdRef = useRef<string | null>(null);
  const freshDropAuraTimerRef = useRef<any>(null);

  // Instantly dismiss Golden Aura & Badge (e.g. when moving/editing card or after 15s)
  const handleDismissFreshDropAura = useCallback(() => {
    if (freshDropAuraTimerRef.current) {
      clearTimeout(freshDropAuraTimerRef.current);
      freshDropAuraTimerRef.current = null;
    }
    setInternalFreshDropId(null);
    onClearFreshDrop?.();
  }, [onClearFreshDrop]);

  useEffect(() => {
    return () => {
      if (freshDropAuraTimerRef.current) clearTimeout(freshDropAuraTimerRef.current);
    };
  }, []);

  // Smooth Camera Fly-To: smoothly glides the camera viewport directly to any card (e.g. freshly dropped post)
  const handleFlyToCard = useCallback((targetCard: CanvasItem) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { }

    const curW = viewportLayoutRef.current.width > 0 ? viewportLayoutRef.current.width : SCREEN_WIDTH;
    const curH = viewportLayoutRef.current.height > 0 ? viewportLayoutRef.current.height : SCREEN_HEIGHT;
    const cardW = targetCard.width ?? 298;
    const cardH = targetCard.height ?? 388;
    const targetCenterX = targetCard.x + cardW / 2;
    const targetCenterY = targetCard.y + cardH / 2;
    const targetZoom = 0.68;

    const cam = calculateCameraTranslation(targetCenterX, targetCenterY, targetZoom, curW, curH);

    canvasTranslateX.value = withSpring(cam.tx, { damping: 22, stiffness: 85, mass: 0.9 });
    canvasTranslateY.value = withSpring(cam.ty, { damping: 22, stiffness: 85, mass: 0.9 });
    currentScale.value = withSpring(targetZoom, { damping: 24, stiffness: 85 });
    prevTranslationX.value = cam.tx;
    prevTranslationY.value = cam.ty;
    savedScale.value = targetZoom;
    setZoomPercent(Math.round(targetZoom * 100));

    setTimeout(() => {
      calculateActiveCenterVideoRef.current();
    }, 250);
  }, []);

  // Automatically watch for incoming fresh drops (from App.tsx or local modal)
  useEffect(() => {
    if (!activeFreshDropId) return;
    if (lastHandledDropIdRef.current === activeFreshDropId) return;

    const targetCard = boardItems.find((c) => c.id === activeFreshDropId);
    if (targetCard) {
      lastHandledDropIdRef.current = activeFreshDropId;

      // Activate Golden Aura & Badge with 15-second auto-fade lifespan
      if (freshDropAuraTimerRef.current) clearTimeout(freshDropAuraTimerRef.current);
      freshDropAuraTimerRef.current = setTimeout(() => {
        handleDismissFreshDropAura();
      }, 15000);

      // Smoothly fly camera to center directly on the fresh post
      const timer = setTimeout(() => {
        handleFlyToCard(targetCard);
        showWarningToast('✨ Fresh Drop Minted! Centered on your board — hold & drag to position', 'sparkles');
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [activeFreshDropId, boardItems, handleFlyToCard, showWarningToast, handleDismissFreshDropAura]);

  // 1. Author-Only Card Freeform Resize & Tilt State
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [fannedStackId, setFannedStackId] = useState<string | null>(null);
  const pendingCardEditRef = useRef<{ id: string; scale: number; rotation: string; x: number; y: number } | null>(null);

  const handleStartEditing = useCallback((id: string) => {
    setEditingCardId(id);
    const card = boardItems.find((c) => c.id === id);
    if (card) {
      pendingCardEditRef.current = {
        id: card.id,
        scale: card.scale ?? 1.0,
        rotation: card.rotation || '0deg',
        x: card.x,
        y: card.y,
      };
    }
  }, [boardItems]);

  const handleUpdateDraft = useCallback(
    (id: string, updates: { scale: number; rotation: string; x: number; y: number }) => {
      pendingCardEditRef.current = { id, ...updates };
    },
    []
  );

  const handleCommitCardEdit = useCallback(
    (id: string, updates: { scale: number; rotation: string; x: number; y: number }) => {
      updateRemoteQuadItem(id, updates).catch(() => { });
      setBoardItems((prev) =>
        prev.map((card) =>
          card.id === id
            ? {
              ...card,
              scale: updates.scale,
              rotation: updates.rotation,
              x: updates.x,
              y: updates.y,
            }
            : card
        )
      );
      setPosts((prev) =>
        prev.map((post) =>
          post.id === id
            ? {
              ...post,
              scale: updates.scale,
              rotate: updates.rotation,
              posX: updates.x,
              posY: updates.y,
            }
            : post
        )
      );
      setEditingCardId(null);
      setFannedStackId(null);
      pendingCardEditRef.current = null;
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch { }
    },
    [setPosts]
  );

  const handleExitCardEditing = useCallback(() => {
    if (!editingCardId) return;
    const draft = pendingCardEditRef.current;
    if (draft && draft.id === editingCardId) {
      handleCommitCardEdit(editingCardId, draft);
    } else {
      setEditingCardId(null);
    }
  }, [editingCardId, handleCommitCardEdit]);

  const handleExitFannedStack = useCallback(() => {
    if (!fannedStackId) return;
    const targetId = fannedStackId;
    const stackCard = boardItems.find((c) => c.id === targetId);
    if (stackCard) {
      const draft = pendingCardEditRef.current;
      const updates =
        draft && draft.id === targetId
          ? { scale: draft.scale, rotation: draft.rotation, x: draft.x, y: draft.y }
          : {
            scale: stackCard.scale ?? 1.0,
            rotation: stackCard.rotation || '0deg',
            x: stackCard.x,
            y: stackCard.y,
          };
      handleCommitCardEdit(targetId, updates);
    } else {
      setFannedStackId(null);
      setEditingCardId(null);
    }
  }, [fannedStackId, boardItems, handleCommitCardEdit]);

  // Author Pin / Lock Toggle: locks card at its exact coordinate so other users cannot move or stack it
  const handleTogglePin = useCallback((cardId: string) => {
    setBoardItems((prev) =>
      prev.map((c) => {
        if (c.id !== cardId) return c;
        const nextPinned = !c.isPinned;
        try {
          Haptics.impactAsync(nextPinned ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
        } catch { }
        setTimeout(() => {
          showWarningToast(
            nextPinned
              ? 'Post Pinned • Locked in place and protected from movement'
              : 'Post Unpinned • Contributors can now reposition it',
            nextPinned ? 'lock-closed' : 'lock-open-outline'
          );
        }, 50);
        updateRemoteQuadItem(cardId, { isPinned: nextPinned }).catch(() => { });
        return { ...c, isPinned: nextPinned };
      })
    );
  }, [showWarningToast]);

  // 2. Collaborative Canvas Interaction & Anti-Griefing Protection:
  // - Stacking Over Shadowing: Dropping directly on an unpinned card folds into a shared stack deck
  // - Author Z-Index Protection ("Cannot Cover"): Dropping over a pinned card or attempting to cover another post (>30% overlap)
  //   triggers Magnetic Repulsion with an on-screen warning banner, smoothly repelling to clear space
  // - Bounding Box Safeguard: Cards are strictly clamped inside the active visible board [60, CANVAS - 60]
  const updateCardPosition = useCallback(
    (draggedId: string, newX: number, newY: number, editUpdates?: { scale?: number; rotation?: string }) => {
      setBoardItems((prev) => {
        const draggedCard = prev.find((it) => it.id === draggedId);
        if (!draggedCard || draggedCard.type === 'sticker' || draggedCard.type === 'text_bubble') {
          updateRemoteQuadItem(draggedId, {
            x: newX,
            y: newY,
            ...(editUpdates?.scale ? { scale: editUpdates.scale } : {}),
            ...(editUpdates?.rotation ? { rotation: editUpdates.rotation } : {}),
          }).catch(() => { });
          return prev.map((card) =>
            card.id === draggedId
              ? {
                ...card,
                x: newX,
                y: newY,
                ...(editUpdates?.scale ? { scale: editUpdates.scale } : {}),
                ...(editUpdates?.rotation ? { rotation: editUpdates.rotation } : {}),
              }
              : card
          );
        }

        const draggedW = (draggedCard.width ?? 298) * (editUpdates?.scale ?? draggedCard.scale ?? 1.0);
        const draggedH = (draggedCard.height ?? 388) * (editUpdates?.scale ?? draggedCard.scale ?? 1.0);
        const dragCenterX = newX + draggedW / 2;
        const dragCenterY = newY + draggedH / 2;

        const isDraggedOwner = Boolean(
          (draggedCard.authorId && draggedCard.authorId === currentUserId) ||
          (draggedCard.authorName && currentUserName && draggedCard.authorName.trim().toLowerCase() === currentUserName.trim().toLowerCase())
        );

        // 1. Check for stack target directly beneath the drop point (center distance < 135px)
        // Skip items that are hidden/blocked for this user so dragging onto an emptied spot never stacks onto an invisible card.
        const targetCard = prev.find((it) => {
          if (it.id === draggedId || it.type === 'sticker' || it.type === 'text_bubble') return false;
          if (!isBoardItemVisible(it)) return false;
          const targetW = (it.width ?? 298) * (it.scale ?? 1.0);
          const targetH = (it.height ?? 388) * (it.scale ?? 1.0);
          const targetCenterX = it.x + targetW / 2;
          const targetCenterY = it.y + targetH / 2;
          const distance = Math.hypot(dragCenterX - targetCenterX, dragCenterY - targetCenterY);
          return distance < 135;
        });

        const isTargetPinnedBlocked = !!targetCard && targetCard.isPinned && !isDraggedOwner;

        if (targetCard && !isTargetPinnedBlocked) {
          // If the card was in edit mode, exit edit mode now that it folded into a stack
          setEditingCardId(null);
          pendingCardEditRef.current = null;

          // Trigger folder-style success haptic
          try {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch { }

          // Collect all photos from dragged card
          const draggedThumb = draggedCard.thumbnailUri || (draggedCard.videoUri ? videoThumbnailCache.get(draggedCard.videoUri) : undefined);
          const draggedPhotos: CanvasStackItem[] =
            draggedCard.stackItems && draggedCard.stackItems.length > 0
              ? draggedCard.stackItems.map((s) => ({
                ...s,
                authorId: s.authorId || draggedCard.authorId,
                authorName: s.authorName || draggedCard.authorName,
                authorAvatar: s.authorAvatar || draggedCard.authorAvatar,
                authorClass: s.authorClass || draggedCard.authorClass,
                spot: s.spot ?? draggedCard.spot,
                tapeColor: s.tapeColor || draggedCard.tapeColor,
                thumbnailUri: s.thumbnailUri || (s.videoUri ? videoThumbnailCache.get(s.videoUri) : undefined),
              }))
              : [
                {
                  id: draggedCard.id,
                  mediaUri: draggedCard.mediaUri || draggedCard.thumbnailUri || '',
                  caption: draggedCard.caption || '',
                  videoUri: draggedCard.videoUri,
                  thumbnailUri: draggedThumb,
                  authorId: draggedCard.authorId,
                  authorName: draggedCard.authorName,
                  authorAvatar: draggedCard.authorAvatar,
                  authorClass: draggedCard.authorClass,
                  spot: draggedCard.spot,
                  tapeColor: draggedCard.tapeColor,
                },
              ];

          // Target card's existing stack
          const targetThumb = targetCard.thumbnailUri || (targetCard.videoUri ? videoThumbnailCache.get(targetCard.videoUri) : undefined);
          const targetPhotos: CanvasStackItem[] =
            targetCard.stackItems && targetCard.stackItems.length > 0
              ? targetCard.stackItems.map((s) => ({
                ...s,
                authorId: s.authorId || targetCard.authorId,
                authorName: s.authorName || targetCard.authorName,
                authorAvatar: s.authorAvatar || targetCard.authorAvatar,
                authorClass: s.authorClass || targetCard.authorClass,
                spot: s.spot ?? targetCard.spot,
                tapeColor: s.tapeColor || targetCard.tapeColor,
                thumbnailUri: s.thumbnailUri || (s.videoUri ? videoThumbnailCache.get(s.videoUri) : undefined),
              }))
              : [
                {
                  id: targetCard.id,
                  mediaUri: targetCard.mediaUri || targetCard.thumbnailUri || '',
                  caption: targetCard.caption || '',
                  videoUri: targetCard.videoUri,
                  thumbnailUri: targetThumb,
                  authorId: targetCard.authorId,
                  authorName: targetCard.authorName,
                  authorAvatar: targetCard.authorAvatar,
                  authorClass: targetCard.authorClass,
                  spot: targetCard.spot,
                  tapeColor: targetCard.tapeColor,
                },
              ];

          // Combine photos into target without duplicates
          for (const p of draggedPhotos) {
            if (!targetPhotos.some((tp) => tp.mediaUri === p.mediaUri && tp.caption === p.caption)) {
              targetPhotos.push(p);
            }
          }

          const updatedTarget: CanvasItem = {
            ...targetCard,
            stackItems: targetPhotos,
            sparksCount: (targetCard.sparksCount || 0) + (draggedCard.sparksCount || 0),
            hasSparked: targetCard.hasSparked || draggedCard.hasSparked,
          };

          deleteRemoteQuadItem(draggedId).catch(() => { });
          updateRemoteQuadItem(targetCard.id, {
            stackItems: targetPhotos,
            sparksCount: updatedTarget.sparksCount,
          }).catch(() => { });

          // Notify target card owner when someone else stacks onto their post
          notifyQuadStackAction({
            action: 'stack',
            targetAuthorId: targetCard.authorId,
            actorId: currentUserId,
            actorName: currentUserName,
            actorAvatar: currentUser.avatar,
            targetCardId: targetCard.id,
            targetPreviewUri: targetCard.thumbnailUri || targetCard.mediaUri,
          }).catch(() => { });

          // Remove draggedCard, update targetCard to be a stack
          return prev
            .filter((it) => it.id !== draggedId)
            .map((it) => (it.id === targetCard.id ? updatedTarget : it));
        }

        // 2. Anti-Griefing: Author Z-Index Protection ("Cannot Cover") & Magnetic Repulsion
        // Cannot cover a pinned memory (>0% overlap) or loosely smother another memory (>30% overlap).
        // Magnetically push card away along displacement vector to clear space with tactile warning.
        let resolvedX = newX;
        let resolvedY = newY;
        let didRepel = false;
        let repelReason: 'pinned' | 'overlap' = isTargetPinnedBlocked ? 'pinned' : 'overlap';

        for (const other of prev) {
          if (other.id === draggedId || other.type === 'sticker' || other.type === 'text_bubble') continue;
          if (!isBoardItemVisible(other)) continue;
          const otherW = (other.width ?? 298) * (other.scale ?? 1.0);
          const otherH = (other.height ?? 388) * (other.scale ?? 1.0);

          const xOverlap = Math.max(0, Math.min(resolvedX + draggedW, other.x + otherW) - Math.max(resolvedX, other.x));
          const yOverlap = Math.max(0, Math.min(resolvedY + draggedH, other.y + otherH) - Math.max(resolvedY, other.y));
          const overlapArea = xOverlap * yOverlap;
          const cardArea = draggedW * draggedH;
          const otherArea = otherW * otherH;
          const overlapRatio = Math.max(overlapArea / cardArea, overlapArea / otherArea);

          const isOtherOwner = Boolean(
            (other.authorId && other.authorId === currentUserId) ||
            (other.authorName && currentUserName && other.authorName.trim().toLowerCase() === currentUserName.trim().toLowerCase())
          );
          const isBothOwnedByUser = isDraggedOwner && isOtherOwner;

          const isOverPinned = other.isPinned && overlapArea > 0;
          // Non-authors cannot smother another author's card (>30% overlap).
          // Allow author to collage their own memories unless one is pinned.
          const isCovering = !isBothOwnedByUser && overlapRatio > 0.30;

          if ((isOverPinned || isCovering || isTargetPinnedBlocked) && overlapArea > 0) {
            didRepel = true;
            if (isOverPinned || isTargetPinnedBlocked) repelReason = 'pinned';

            let dx = (resolvedX + draggedW / 2) - (other.x + otherW / 2);
            let dy = (resolvedY + draggedH / 2) - (other.y + otherH / 2);
            if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
              dx = 20;
              dy = 20;
            }
            const dist = Math.hypot(dx, dy) || 1;
            const nx = dx / dist;
            const ny = dy / dist;

            // Decisive ~200px magnetic repulsion (firm ~190px-215px pushback: clearly shows you can't cover)
            const pushDist = isOverPinned || isTargetPinnedBlocked
              ? Math.round(205 + Math.min(overlapRatio, 1) * 25) // ~205px - 230px for pinned
              : Math.round(190 + Math.min(overlapRatio, 1) * 25);  // ~190px - 215px for overlap

            resolvedX += nx * pushDist;
            resolvedY += ny * pushDist;
          }
        }

        // Hard Anti-Slingshot Guard: cap total displacement at max 240px so cards never slingshot into the void
        if (didRepel) {
          const totalDispX = resolvedX - newX;
          const totalDispY = resolvedY - newY;
          const totalDispDist = Math.hypot(totalDispX, totalDispY);
          if (totalDispDist > 240) {
            const factor = 240 / totalDispDist;
            resolvedX = newX + totalDispX * factor;
            resolvedY = newY + totalDispY * factor;
          }
        }

        if (didRepel || isTargetPinnedBlocked) {
          try {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          } catch { }
          const toastMsg = repelReason === 'pinned'
            ? 'Pinned Memory • Cannot overlap or cover a locked post'
            : 'Magnetic Repulsion • Cards cannot cover each other without stacking';
          const toastIcon = repelReason === 'pinned' ? 'lock-closed' : 'magnet';
          setTimeout(() => {
            showWarningToast(toastMsg, toastIcon);
          }, 40);
        }

        // 3. Bounding Box Safeguard (No Void Dumping)
        // Clamp strictly within visible canvas boundaries [60, CANVAS_WIDTH - draggedW - 60]
        const clampedX = Math.min(Math.max(Math.round(resolvedX), 60), CANVAS_WIDTH - draggedW - 60);
        const clampedY = Math.min(Math.max(Math.round(resolvedY), 60), CANVAS_HEIGHT - draggedH - 60);

        if (draggedId === activeFreshDropId) {
          handleDismissFreshDropAura();
        }

        updateRemoteQuadItem(draggedId, {
          x: clampedX,
          y: clampedY,
          ...(editUpdates?.scale ? { scale: editUpdates.scale } : {}),
          ...(editUpdates?.rotation ? { rotation: editUpdates.rotation } : {}),
        }).catch(() => { });

        return prev.map((card) => {
          if (card.id !== draggedId) return card;
          return {
            ...card,
            x: clampedX,
            y: clampedY,
            ...(editUpdates?.scale ? { scale: editUpdates.scale } : {}),
            ...(editUpdates?.rotation ? { rotation: editUpdates.rotation } : {}),
          };
        });
      });
      setTimeout(() => {
        calculateActiveCenterVideoRef.current();
      }, 50);
    },
    [currentUserId, currentUserName, showWarningToast, activeFreshDropId, isBoardItemVisible]
  );

  // 3. Canvas Interaction: "Unstack / Detach from Deck"
  // When an author drags a card out of an expanded stack or taps unstack,
  // the card detaches into its own standalone card on the canvas at the dropped position!
  const handleUnstackItem = useCallback(
    (parentCardId: string, unstackedItem: CanvasStackItem, dropOffset: { x: number; y: number }) => {
      setBoardItems((prev) => {
        const parentCard = prev.find((it) => it.id === parentCardId);
        if (!parentCard || !parentCard.stackItems) return prev;

        // Filter out unstackedItem from stackItems
        const remainingStack = parentCard.stackItems.filter(
          (it) => it.id !== unstackedItem.id && it.mediaUri !== unstackedItem.mediaUri
        );

        const parentW = parentCard.width ?? 298;
        const parentH = parentCard.height ?? 388;
        const targetX = parentCard.x + (dropOffset.x || 160);
        const targetY = parentCard.y + (dropOffset.y || 80);

        const clampedX = Math.min(Math.max(Math.round(targetX), 40), CANVAS_WIDTH - parentW - 40);
        const clampedY = Math.min(Math.max(Math.round(targetY), 40), CANVAS_HEIGHT - parentH - 40);

        const newCardId = (unstackedItem.id && unstackedItem.id !== parentCardId)
          ? unstackedItem.id
          : `card-${Date.now()}`;

        const newStandaloneCard: CanvasItem = {
          id: newCardId,
          type: unstackedItem.videoUri ? 'reel' : 'polaroid',
          x: clampedX,
          y: clampedY,
          width: parentW,
          height: parentH,
          rotation: `${(Math.random() * 6 - 3).toFixed(1)}deg`,
          mediaUri: unstackedItem.mediaUri,
          videoUri: unstackedItem.videoUri,
          thumbnailUri: unstackedItem.thumbnailUri || unstackedItem.mediaUri,
          authorName: unstackedItem.authorName || parentCard.authorName,
          authorAvatar: unstackedItem.authorAvatar || parentCard.authorAvatar,
          authorClass: unstackedItem.authorClass || parentCard.authorClass,
          authorId: unstackedItem.authorId || parentCard.authorId,
          caption: unstackedItem.caption || parentCard.caption || '',
          sparksCount: Math.max(1, Math.floor((parentCard.sparksCount || 10) / 2)),
          hasSparked: false,
          spot: unstackedItem.spot ?? parentCard.spot,
          tapeColor: unstackedItem.tapeColor || parentCard.tapeColor,
        };

        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch { }

        // Persist the unstacked standalone card to Supabase
        saveRemoteQuadSnap(newStandaloneCard).catch(() => { });

        // Notify the unstacked card's author (or parent owner) if someone else unstacked it
        notifyQuadStackAction({
          action: 'unstack',
          targetAuthorId: unstackedItem.authorId || parentCard.authorId,
          actorId: currentUserId,
          actorName: currentUserName,
          actorAvatar: currentUser.avatar,
          targetCardId: newStandaloneCard.id,
          targetPreviewUri: newStandaloneCard.thumbnailUri || newStandaloneCard.mediaUri,
        }).catch(() => { });

        // If only 1 item remaining in stack, unwrap into a single standalone card
        if (remainingStack.length <= 1) {
          const lastItem = remainingStack[0];
          const updatedParent: CanvasItem = {
            ...parentCard,
            type: (lastItem?.videoUri || parentCard.videoUri) ? 'reel' : 'polaroid',
            mediaUri: lastItem ? lastItem.mediaUri : parentCard.mediaUri,
            videoUri: lastItem?.videoUri || undefined,
            thumbnailUri: lastItem?.thumbnailUri || lastItem?.mediaUri || parentCard.thumbnailUri,
            caption: lastItem?.caption || parentCard.caption,
            authorId: lastItem?.authorId || parentCard.authorId,
            authorName: lastItem?.authorName || parentCard.authorName,
            authorAvatar: lastItem?.authorAvatar || parentCard.authorAvatar,
            authorClass: lastItem?.authorClass || parentCard.authorClass,
            spot: lastItem?.spot ?? parentCard.spot,
            tapeColor: lastItem?.tapeColor || parentCard.tapeColor,
            stackItems: undefined,
          };
          saveRemoteQuadSnap(updatedParent).catch(() => { });
          setFannedStackId(null);
          return [newStandaloneCard, ...prev.map((c) => (c.id === parentCardId ? updatedParent : c))];
        }

        // If 2+ items still remain in stack
        const updatedParent: CanvasItem = {
          ...parentCard,
          stackItems: remainingStack,
          mediaUri: remainingStack[0].mediaUri,
          videoUri: remainingStack[0].videoUri,
          thumbnailUri: remainingStack[0].thumbnailUri || remainingStack[0].mediaUri,
          caption: remainingStack[0].caption || parentCard.caption,
        };
        saveRemoteQuadSnap(updatedParent).catch(() => { });
        return [newStandaloneCard, ...prev.map((c) => (c.id === parentCardId ? updatedParent : c))];
      });

      setTimeout(() => {
        calculateActiveCenterVideoRef.current();
      }, 60);
    },
    []
  );

  const handleUnstackFromInspector = useCallback(
    (post: QuadPost) => {
      const parentCard = boardItems.find(
        (c) =>
          c.stackItems &&
          c.stackItems.some(
            (s) =>
              s.id === post.id ||
              s.mediaUri === post.image ||
              s.mediaUri === post.imageUrl
          )
      );

      if (parentCard && parentCard.stackItems) {
        const stackItem =
          parentCard.stackItems.find(
            (s) =>
              s.id === post.id ||
              s.mediaUri === post.image ||
              s.mediaUri === post.imageUrl
          ) || {
            id: post.id,
            mediaUri: post.image || post.imageUrl || '',
            caption: post.caption,
            videoUri: post.videoUri,
          };

        handleUnstackItem(parentCard.id, stackItem, { x: 180, y: 120 });
        setInspectorOpen(false);
      }
    },
    [boardItems, handleUnstackItem]
  );
  const inspectableItems = useMemo(
    () => boardItems.filter((item) => item.type !== 'sticker'),
    [boardItems]
  );

  // Mapped inspection array so IDs and order exactly match inspectable cards
  const inspectionPosts: QuadPost[] = useMemo(() => {
    return inspectableItems.map((item) => {
      const isOwner = Boolean(
        isCurrentUser(item) ||
        (item.authorId && currentUserId && item.authorId === currentUserId) ||
        (!item.authorId && item.authorName && currentUserName && item.authorName.trim().toLowerCase() === currentUserName.trim().toLowerCase())
      );
      const keyId = item.authorId ? item.authorId.replace(/^@/, '').toLowerCase().trim() : '';
      const keyName = item.authorName ? item.authorName.replace(/^@/, '').toLowerCase().trim() : '';
      const cachedPeer = (keyId ? PEER_PROFILE_CACHE.get(keyId) : null) ||
        (keyName ? PEER_PROFILE_CACHE.get(keyName) : null) ||
        (keyId === 'user-alex' || keyName === 'alex rivera' || keyName === 'alexrivera' ? (PEER_PROFILE_CACHE.get('user-alex') || PEER_PROFILE_CACHE.get('alexrivera')) : null) ||
        (keyId === 'user-nana' || keyName === 'nana kim' || keyName === 'nana' ? (PEER_PROFILE_CACHE.get('user-nana') || PEER_PROFILE_CACHE.get('nana')) : null);

      const authorName = isOwner ? (currentUserName || item.authorName || 'Campus Student') : (cachedPeer?.name || item.authorName || 'Campus Student');
      const authorAvatar = (isOwner && currentUser.avatar)
        ? currentUser.avatar
        : (cachedPeer?.avatarUri || item.authorAvatar || (isOwner ? currentUser.avatar : '') || '');
      const authorHandle = isOwner
        ? ((currentUser as any)?.username || (currentUser as any)?.handle || currentUserName?.replace(/\s+/g, '').toLowerCase() || 'student')
        : (cachedPeer?.username || (item as any).authorHandle || keyId || keyName?.replace(/\s+/g, '').toLowerCase() || 'student');
      const authorDept = isOwner
        ? (cachedPeer?.department || (currentUser as any)?.department || item.authorClass || "CS '27")
        : (cachedPeer?.department || item.authorClass || "CS '27");

      return {
        id: item.id,
        authorId: item.authorId || (isOwner ? currentUserId : undefined),
        authorHandle: authorHandle,
        author: authorName,
        authorName: authorName,
        avatar: authorAvatar,
        authorAvatar: authorAvatar,
        batch: authorDept,
        authorDept: authorDept,
        location: item.spot || 'Campus Spot',
        locationTag: item.spot || 'Campus Spot',
        timestamp: 'Just now',
        caption: item.caption || '',
        image: item.mediaUri || item.thumbnailUri || 'https://images.unsplash.com/photo-1525921429624-479b6a26d84d?w=600',
        imageUrl: item.mediaUri || item.thumbnailUri || 'https://images.unsplash.com/photo-1525921429624-479b6a26d84d?w=600',
        videoUri: item.videoUri,
        mediaType: (item.type === 'reel' || !!item.videoUri) ? 'video' : 'photo',
        aspectRatio: item.width && item.height ? item.width / item.height : (item.type === 'reel' || !!item.videoUri ? 9 / 16 : 4 / 5),
        sparked: item.hasSparked || false,
        sparkCount: item.sparksCount || 1,
        sparksCount: item.sparksCount || 1,
        posX: item.x,
        posY: item.y,
        rotate: item.rotation,
        zIndex: 10,
        tapeColor: item.tapeColor || '#BAE6FD',
        reactions: item.reactions,
      };
    });
  }, [inspectableItems, currentUser.avatar, currentUserId, currentUserName]);

  // Inspection modal state with active post index
  const [activePostIndex, setActivePostIndex] = useState<number>(0);
  const [activePost, setActivePost] = useState<QuadPost | null>(null);
  const [isInspectorOpen, setInspectorOpen] = useState(false);
  const [stackInspectionPosts, setStackInspectionPosts] = useState<QuadPost[] | null>(null);
  const [stackClusterTitle, setStackClusterTitle] = useState<string>('Campus Scrapbook');

  // Double-tap or inspect on stack: only show this stack's contents (cycles only stack contents)
  const handleOpenStackInspector = useCallback(
    (item: CanvasItem, initialIndex = 0) => {
      if (!item.stackItems || item.stackItems.length === 0) return;

      setFannedStackId(null);

      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch { }

      const isOwner = Boolean(
        isCurrentUser(item) ||
        (item.authorId && currentUserId && item.authorId === currentUserId) ||
        (!item.authorId && item.authorName && currentUserName && item.authorName.trim().toLowerCase() === currentUserName.trim().toLowerCase())
      );
      const keyId = item.authorId ? item.authorId.replace(/^@/, '').toLowerCase().trim() : '';
      const keyName = item.authorName ? item.authorName.replace(/^@/, '').toLowerCase().trim() : '';
      const cachedPeer = (keyId ? PEER_PROFILE_CACHE.get(keyId) : null) ||
        (keyName ? PEER_PROFILE_CACHE.get(keyName) : null) ||
        (keyId === 'user-alex' || keyName === 'alex rivera' || keyName === 'alexrivera' ? (PEER_PROFILE_CACHE.get('user-alex') || PEER_PROFILE_CACHE.get('alexrivera')) : null) ||
        (keyId === 'user-nana' || keyName === 'nana kim' || keyName === 'nana' ? (PEER_PROFILE_CACHE.get('user-nana') || PEER_PROFILE_CACHE.get('nana')) : null);

      const authorName = isOwner ? (currentUserName || item.authorName || 'Campus Student') : (cachedPeer?.name || item.authorName || 'Campus Student');
      const authorAvatar = (isOwner && currentUser.avatar)
        ? currentUser.avatar
        : (cachedPeer?.avatarUri || item.authorAvatar || (isOwner ? currentUser.avatar : '') || '');
      const authorHandle = isOwner
        ? ((currentUser as any)?.username || (currentUser as any)?.handle || currentUserName?.replace(/\s+/g, '').toLowerCase() || 'student')
        : (cachedPeer?.username || (item as any).authorHandle || keyId || keyName?.replace(/\s+/g, '').toLowerCase() || 'student');
      const authorDept = isOwner
        ? (cachedPeer?.department || (currentUser as any)?.department || item.authorClass || "CS '27")
        : (cachedPeer?.department || item.authorClass || "CS '27");

      const stackPosts: QuadPost[] = item.stackItems.map((sItem, idx) => {
        const sKeyId = sItem.id ? String(sItem.id).replace(/^@/, '').toLowerCase().trim() : '';
        const sKeyName = sItem.authorName ? String(sItem.authorName).replace(/^@/, '').toLowerCase().trim() : '';
        const sCachedAvatar = (sKeyId ? PEER_PROFILE_CACHE.get(sKeyId)?.avatarUri : null) ||
          (sKeyName ? PEER_PROFILE_CACHE.get(sKeyName)?.avatarUri : null) ||
          authorAvatar;

        return {
          id: sItem.id || `${item.id}-stack-${idx}`,
          authorId: (sItem as any).authorId || item.authorId || (isOwner ? currentUserId : undefined),
          authorHandle: (sItem as any).authorHandle || authorHandle,
          author: sItem.authorName || authorName,
          authorName: sItem.authorName || authorName,
          avatar: sItem.authorAvatar || sCachedAvatar || authorAvatar,
          authorAvatar: sItem.authorAvatar || sCachedAvatar || authorAvatar,
          batch: authorDept,
          authorDept: authorDept,
          location: item.spot || 'Campus Spot',
          locationTag: item.spot || 'Campus Spot',
          timestamp: `Photo ${idx + 1} of ${item.stackItems!.length}`,
          caption: sItem.caption || item.caption || '',
          image: sItem.thumbnailUri || sItem.mediaUri,
          imageUrl: sItem.thumbnailUri || sItem.mediaUri,
          videoUri: sItem.videoUri,
          mediaType: sItem.videoUri ? 'video' : 'photo',
          aspectRatio: item.width && item.height ? item.width / item.height : (sItem.videoUri ? 9 / 16 : 4 / 5),
          sparked: item.hasSparked || false,
          sparkCount: item.sparksCount || 1,
          sparksCount: item.sparksCount || 1,
          posX: item.x,
          posY: item.y,
          rotate: '0deg',
          zIndex: 10,
          tapeColor: item.tapeColor || '#BAE6FD',
          reactions: (sItem as any).reactions || item.reactions,
        };
      });

      const safeIndex = Math.min(Math.max(0, initialIndex), stackPosts.length - 1);
      setStackInspectionPosts(stackPosts);
      setStackClusterTitle(`${item.authorName || 'Author'}'s Stack`);
      setActivePostIndex(safeIndex);
      setActivePost(stackPosts[safeIndex]);
      setInspectorOpen(true);
    },
    [currentUser.avatar]
  );

  // Keep open stack inspection posts synced with live real-time reaction changes from Supabase
  useEffect(() => {
    if (!stackInspectionPosts) return;
    setStackInspectionPosts((prev) => {
      if (!prev) return null;
      let changed = false;
      const updated = prev.map((p) => {
        let match: any = boardItems.find((b) => b.id === p.id);
        if (!match) {
          for (const b of boardItems) {
            if (b.stackItems) {
              const found = b.stackItems.find((s) => s.id === p.id);
              if (found) {
                match = found;
                break;
              }
            }
          }
        }
        if (match && match.reactions && JSON.stringify(match.reactions) !== JSON.stringify(p.reactions)) {
          changed = true;
          return {
            ...p,
            reactions: match.reactions,
            sparksCount: match.sparksCount ?? p.sparksCount,
            sparkCount: match.sparksCount ?? p.sparkCount,
          };
        }
        return p;
      });
      return changed ? updated : prev;
    });
  }, [boardItems, stackInspectionPosts]);

  const [isSnapModalVisible, setIsSnapModalVisible] = useState(false);
  const isUploadOpen = isSnapModalVisible;
  const setUploadOpen = setIsSnapModalVisible;
  const [isCreationMenuOpen, setIsCreationMenuOpen] = useState(false);

  // Cute heart pop burst on cards (Reanimated & failsafe)
  const [activeHeartCardId, setActiveHeartCardId] = useState<string | null>(null);
  const [heartBurstKey, setHeartBurstKey] = useState<number>(0);

  // Single vs Double-Tap Debouncer
  const lastTapRef = useRef<Record<string, number>>({});
  const singleTapTimerRef = useRef<Record<string, any>>({});
  const isSubmittingRef = useRef<boolean>(false);
  const isDroppingRef = useRef<boolean>(false);
  const hasInitializedLayoutRef = useRef<boolean>(false);
  const viewportLayoutRef = useRef<{ width: number; height: number }>({
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  });

  // Canvas camera offset must remain stable across re-renders
  const canvasTranslateX = useSharedValue(INITIAL_TRANSLATE_X);
  const canvasTranslateY = useSharedValue(INITIAL_TRANSLATE_Y);
  const currentScale = useSharedValue(TARGET_SCALE);

  const prevTranslationX = useSharedValue(INITIAL_TRANSLATE_X);
  const prevTranslationY = useSharedValue(INITIAL_TRANSLATE_Y);
  const savedScale = useSharedValue(TARGET_SCALE);
  const lastActiveVideoCheckTime = useSharedValue(0);

  // Canvas Edge Auto-Panning during item drag (Figma / Miro style continuous edge glides)
  const isDraggingAnyCard = useSharedValue(false);
  const activeDragPointerX = useSharedValue(-1);
  const activeDragPointerY = useSharedValue(-1);

  // Continuous 60/120 FPS UI-thread Edge Auto-Panning while holding cards near screen edges
  useFrameCallback(() => {
    'worklet';
    if (!isDraggingAnyCard || !isDraggingAnyCard.value) return;
    if (!activeDragPointerX || !activeDragPointerY) return;
    const px = activeDragPointerX.value;
    const py = activeDragPointerY.value;
    if (px < 0 || py < 0) return;

    const EDGE_MARGIN_X = 52;
    const EDGE_MARGIN_TOP = 95;
    const EDGE_MARGIN_BOTTOM = 120;
    const MAX_SPEED = 14;

    let vx = 0;
    let vy = 0;

    // Horizontal Edge Pan
    if (px < EDGE_MARGIN_X) {
      const ratio = (EDGE_MARGIN_X - px) / EDGE_MARGIN_X;
      vx = MAX_SPEED * Math.min(Math.max(ratio, 0.08), 1);
    } else if (px > SCREEN_WIDTH - EDGE_MARGIN_X) {
      const ratio = (px - (SCREEN_WIDTH - EDGE_MARGIN_X)) / EDGE_MARGIN_X;
      vx = -MAX_SPEED * Math.min(Math.max(ratio, 0.08), 1);
    }

    // Vertical Edge Pan
    if (py < EDGE_MARGIN_TOP) {
      const ratio = (EDGE_MARGIN_TOP - py) / EDGE_MARGIN_TOP;
      vy = MAX_SPEED * Math.min(Math.max(ratio, 0.08), 1);
    } else if (py > SCREEN_HEIGHT - EDGE_MARGIN_BOTTOM) {
      const ratio = (py - (SCREEN_HEIGHT - EDGE_MARGIN_BOTTOM)) / EDGE_MARGIN_BOTTOM;
      vy = -MAX_SPEED * Math.min(Math.max(ratio, 0.08), 1);
    }

    if (vx === 0 && vy === 0) return;

    const curScale = (currentScale && currentScale.value > 0) ? currentScale.value : TARGET_SCALE;
    const curW = SCREEN_WIDTH;
    const curH = SCREEN_HEIGHT;

    // Camera limits: keep within canvas bounds [60, CANVAS_WIDTH - 60]
    const maxTx = curW / 2 - CANVAS_WIDTH / 2 - (60 - CANVAS_WIDTH / 2) * curScale;
    const minTx = curW / 2 - CANVAS_WIDTH / 2 - (CANVAS_WIDTH - 60 - CANVAS_WIDTH / 2) * curScale;
    const maxTy = curH / 2 - CANVAS_HEIGHT / 2 - (60 - CANVAS_HEIGHT / 2) * curScale;
    const minTy = curH / 2 - CANVAS_HEIGHT / 2 - (CANVAS_HEIGHT - 60 - CANVAS_HEIGHT / 2) * curScale;

    if (!canvasTranslateX || !canvasTranslateY) return;

    const nextTx = Math.min(Math.max(canvasTranslateX.value + vx, minTx), maxTx);
    const nextTy = Math.min(Math.max(canvasTranslateY.value + vy, minTy), maxTy);

    if (nextTx !== canvasTranslateX.value || nextTy !== canvasTranslateY.value) {
      canvasTranslateX.value = nextTx;
      canvasTranslateY.value = nextTy;
      if (prevTranslationX) prevTranslationX.value = nextTx;
      if (prevTranslationY) prevTranslationY.value = nextTy;
    }
  });

  // Single Viewport-Center Active Video State (Strictly 1 video hardware decoder in entire app)
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const activeVideoIdRef = useRef<string | null>(null);
  const boardItemsRef = useRef(boardItems);
  useEffect(() => {
    boardItemsRef.current = boardItems;
  }, [boardItems]);

  const calculateActiveCenterVideo = useCallback(() => {
    const curW = viewportLayoutRef.current.width > 0 ? viewportLayoutRef.current.width : SCREEN_WIDTH;
    const curH = viewportLayoutRef.current.height > 0 ? viewportLayoutRef.current.height : SCREEN_HEIGHT;
    const curScale = currentScale.value > 0 ? currentScale.value : TARGET_SCALE;

    // Viewport center in Canvas coordinates
    const viewCenterX = CANVAS_WIDTH / 2 + (curW / 2 - CANVAS_WIDTH / 2 - canvasTranslateX.value) / curScale;
    const viewCenterY = CANVAS_HEIGHT / 2 + (curH / 2 - CANVAS_HEIGHT / 2 - canvasTranslateY.value) / curScale;

    // Viewport visible diagonal radius in canvas units
    const viewportHalfDiag = Math.hypot(curW / 2, curH / 2) / curScale;
    const maxPlaybackDistance = viewportHalfDiag * 0.95;

    let closestId: string | null = null;
    let minDistance = Infinity;

    for (const item of boardItemsRef.current) {
      const hasVideo =
        Boolean(item.videoUri) ||
        item.type === 'reel' ||
        (item.type as any) === 'video' ||
        isVideoUrl(item.mediaUri) ||
        isVideoUrl(item.thumbnailUri) ||
        (item.stackItems && item.stackItems.some((s) => Boolean(s.videoUri) || isVideoUrl(s.mediaUri) || isVideoUrl(s.thumbnailUri)));
      if (!hasVideo) continue;

      const cardW = item.width ?? 298;
      const cardH = item.height ?? 468;
      const cardCenterX = item.x + cardW / 2;
      const cardCenterY = item.y + cardH / 2;

      const dist = Math.hypot(cardCenterX - viewCenterX, cardCenterY - viewCenterY);
      if (dist < minDistance) {
        minDistance = dist;
        closestId = item.id;
      }
    }

    const nextActiveId = minDistance <= maxPlaybackDistance ? closestId : null;
    if (activeVideoIdRef.current !== nextActiveId) {
      activeVideoIdRef.current = nextActiveId;
      setActiveVideoId(nextActiveId);
    }
  }, [canvasTranslateX, canvasTranslateY, currentScale]);

  useEffect(() => {
    calculateActiveCenterVideoRef.current = calculateActiveCenterVideo;
  }, [calculateActiveCenterVideo]);

  // FORCE RE-CENTER ON MOUNT:
  useEffect(() => {
    // Lock the canvas camera precisely on mount (prevents blank paper default)
    canvasTranslateX.value = INITIAL_TRANSLATE_X;
    canvasTranslateY.value = INITIAL_TRANSLATE_Y;
    prevTranslationX.value = INITIAL_TRANSLATE_X;
    prevTranslationY.value = INITIAL_TRANSLATE_Y;
    currentScale.value = TARGET_SCALE;
    savedScale.value = TARGET_SCALE;

    const timer = setTimeout(() => {
      calculateActiveCenterVideo();
    }, 200);
    return () => clearTimeout(timer);
  }, [calculateActiveCenterVideo]);

  // Backward-compatible aliases for existing references
  const translationX = canvasTranslateX;
  const translationY = canvasTranslateY;
  const scale = currentScale;

  const updateZoomBadge = useCallback((nextPercent: number) => {
    setZoomPercent(nextPercent);
  }, []);

  // 1. Pan Gesture (X & Y 2D Translation) - Disabled while card is in edit mode or stack is fanned
  const panGesture = Gesture.Pan()
    .enabled(!editingCardId && !fannedStackId)
    .minDistance(6)
    .onStart(() => {
      'worklet';
      prevTranslationX.value = translationX.value;
      prevTranslationY.value = translationY.value;
    })
    .onUpdate((e) => {
      'worklet';
      translationX.value = prevTranslationX.value + e.translationX;
      translationY.value = prevTranslationY.value + e.translationY;
      const now = Date.now();
      if (now - lastActiveVideoCheckTime.value > 300) {
        lastActiveVideoCheckTime.value = now;
        runOnJS(calculateActiveCenterVideo)();
      }
    })
    .onEnd(() => {
      'worklet';
      prevTranslationX.value = translationX.value;
      prevTranslationY.value = translationY.value;
      runOnJS(calculateActiveCenterVideo)();
    });

  // 2. Pinch Gesture (Scale bounded between 0.4x and 1.5x) - Disabled while card is in edit mode or stack is fanned
  const pinchGesture = Gesture.Pinch()
    .enabled(!editingCardId && !fannedStackId)
    .onStart(() => {
      'worklet';
      savedScale.value = scale.value;
    })
    .onUpdate((e) => {
      'worklet';
      const nextScale = Math.min(Math.max(savedScale.value * e.scale, 0.4), 1.5);
      scale.value = nextScale;
      runOnJS(updateZoomBadge)(Math.round(nextScale * 100));
    })
    .onEnd(() => {
      'worklet';
      savedScale.value = scale.value;
      runOnJS(calculateActiveCenterVideo)();
    });

  const canvasGesture = Gesture.Simultaneous(panGesture, pinchGesture);

  // Animated Board Transform
  const boardAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateX: translationX ? translationX.value : 0 },
        { translateY: translationY ? translationY.value : 0 },
        { scale: scale ? scale.value : 1 },
      ] as any,
    };
  });

  // 1. Make Zoom Snapping Snappy & Natural (No Wobble)
  const handleCycleZoom = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }

    const current = scale.value;
    let next = 0.85;
    if (current <= 0.40) next = 0.50;
    else if (current <= 0.65) next = 0.85;
    else next = 0.35;

    // Snappy, natural ease without spring wobble
    scale.value = withTiming(next, {
      duration: 260,
      easing: Easing.out(Easing.cubic),
    });
    savedScale.value = next;
    setZoomPercent(Math.round(next * 100));
    setTimeout(() => {
      calculateActiveCenterVideo();
    }, 280);
  };

  // Recenter Board Button (Top Header)
  const handleResetZoom = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { }

    const cam = calculateCameraTranslation(
      CLUSTER_CENTER_X,
      CLUSTER_CENTER_Y,
      TARGET_SCALE,
      viewportLayoutRef.current.width,
      viewportLayoutRef.current.height
    );

    scale.value = withSpring(TARGET_SCALE, { damping: 14, stiffness: 100 });
    savedScale.value = TARGET_SCALE;
    canvasTranslateX.value = withSpring(cam.tx);
    canvasTranslateY.value = withSpring(cam.ty);
    prevTranslationX.value = cam.tx;
    prevTranslationY.value = cam.ty;
    setZoomPercent(Math.round(TARGET_SCALE * 100));
    setTimeout(() => {
      calculateActiveCenterVideo();
    }, 320);
  };

  // Dismiss heart burst cleanly when animation completes
  const handleHeartBurstFinish = useCallback(() => {
    setActiveHeartCardId(null);
  }, []);

  // In handleCardDoubleTap: Gives instant +1 to ❤️ reaction (counted in stats) & triggers cute heart burst
  const handleCardDoubleTap = (postId: string) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { }

    const handle = (currentUser as any).handle || currentUserName || 'alexrivera';
    const cleanUser = String(handle).replace(/^@/, '').toLowerCase().trim();

    // 1. Optimistically update board items with +1 ❤️ reaction and stats
    setBoardItems((prev) =>
      prev.map((item) => {
        if (item.id === postId) {
          const currentReactions = item.reactions || {};
          const currentHeart = currentReactions['❤️'] || { count: 0, users: [] };
          const users: string[] = Array.isArray(currentHeart.users) ? currentHeart.users : [];
          const hasUser = users.some(
            (u) => String(u).replace(/^@/, '').toLowerCase().trim() === cleanUser
          );
          const nextCount = hasUser ? (currentHeart.count || 1) : (currentHeart.count || 0) + 1;
          const nextUsers = hasUser ? users : [...users, cleanUser];
          const nextReactions = {
            ...currentReactions,
            '❤️': {
              count: nextCount,
              users: nextUsers,
            },
          };
          return {
            ...item,
            reactions: nextReactions,
            hasSparked: true,
            sparksCount: item.hasSparked ? item.sparksCount : (item.sparksCount ?? 0) + 1,
          };
        }
        return item;
      })
    );

    // 2. Optimistically update posts state
    setPosts((prev) =>
      prev.map((item) => {
        if (item.id === postId) {
          const alreadySparked = !!(item.sparked ?? item.hasSparked);
          const currentCount = item.sparkCount ?? item.sparksCount ?? 0;
          return {
            ...item,
            sparked: true,
            hasSparked: true,
            sparkCount: alreadySparked ? currentCount : currentCount + 1,
            sparksCount: alreadySparked ? currentCount : currentCount + 1,
          };
        }
        return item;
      })
    );

    // 3. Persist reaction to Supabase database (forceAdd ensures ❤️ is guaranteed added)
    toggleQuadPostReaction(postId, '❤️', handle, true).then((updatedReactions) => {
      if (updatedReactions) {
        setBoardItems((prev) =>
          prev.map((it) => (it.id === postId ? { ...it, reactions: updatedReactions } : it))
        );
      }
    }).catch(() => { });

    // 4. Trigger high-quality Reanimated cute heart burst
    setActiveHeartCardId(postId);
    setHeartBurstKey(Date.now());
  };

  // Strict Single Increment Handler: Toggles on/off by exactly 1
  const toggleSingleSpark = (postId: string) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }

    setCanvasItems((prev) =>
      prev.map((item) => {
        if (item.id === postId) {
          const nextSparked = !item.hasSparked;
          const currentCount = item.sparksCount ?? 0;
          const nextCount = nextSparked ? currentCount + 1 : Math.max(0, currentCount - 1);
          updateRemoteQuadItem(postId, { sparksCount: nextCount }).catch(() => { });
          return {
            ...item,
            hasSparked: nextSparked,
            sparksCount: nextCount,
          };
        }
        return item;
      })
    );

    setPosts((prev) =>
      prev.map((p) => {
        if (p.id === postId) {
          const isSparked = p.sparked ?? p.hasSparked ?? false;
          const currentCount = p.sparkCount ?? p.sparksCount ?? 0;
          return {
            ...p,
            sparked: !isSparked,
            hasSparked: !isSparked,
            sparkCount: isSparked ? Math.max(0, currentCount - 1) : currentCount + 1,
            sparksCount: isSparked ? Math.max(0, currentCount - 1) : currentCount + 1,
          };
        }
        return p;
      })
    );
  };

  // 1. Fix the Tap-to-Inspect Bug: Sets activePostIndex using the exact index of tapped item
  const handleOpenCard = (item: CanvasItem) => {
    if (item.type === 'sticker') return;

    // If card is a stack, open the stack-only inspection viewer
    if (item.stackItems && item.stackItems.length > 1) {
      handleOpenStackInspector(item, 0);
      return;
    }

    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }

    // Find the exact index in full inspection array
    const foundIndex = inspectableItems.findIndex((b) => b.id === item.id);
    if (foundIndex !== -1) {
      setStackInspectionPosts(null);
      setActivePostIndex(foundIndex);
      setActivePost(inspectionPosts[foundIndex]);
      setInspectorOpen(true);
    }
  };

  // Card Press Handler with Single vs Double Tap separation
  const handleCardPress = (item: CanvasItem) => {
    const now = Date.now();
    const last = lastTapRef.current[item.id] || 0;

    if (now - last < 300) {
      // Double tap detected!
      if (singleTapTimerRef.current[item.id]) {
        clearTimeout(singleTapTimerRef.current[item.id]);
        delete singleTapTimerRef.current[item.id];
      }
      lastTapRef.current[item.id] = 0;
      handleCardDoubleTap(item.id);
    } else {
      lastTapRef.current[item.id] = now;
      if (singleTapTimerRef.current[item.id]) {
        clearTimeout(singleTapTimerRef.current[item.id]);
      }
      singleTapTimerRef.current[item.id] = setTimeout(() => {
        delete singleTapTimerRef.current[item.id];
        handleOpenCard(item);
      }, 240);
    }
  };

  // Snap Creation Modal Callback
  const handleOpenCapture = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    setIsSnapModalVisible(true);
  };

  // Text Bubble Creation & Editing State
  const [isTextModalVisible, setIsTextModalVisible] = useState(false);
  const [editingTextBubbleItem, setEditingTextBubbleItem] = useState<CanvasItem | null>(null);
  const [isStickerDrawerVisible, setIsStickerDrawerVisible] = useState(false);
  const [isGuideVisible, setIsGuideVisible] = useState(false);

  const handleOpenTextBubble = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    setEditingTextBubbleItem(null);
    setIsTextModalVisible(true);
  };

  const handleDeleteCanvasItem = useCallback((itemId: string) => {
    const targetItem = boardItems.find((it) => it.id === itemId);
    if (targetItem?.stackItems && targetItem.stackItems.length > 1) {
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } catch { }
      showWarningToast('Unstack items before deleting', 'layers-outline');
      return;
    }

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch { }

    setBoardItems((prev) => {
      // 1. Remove top-level card
      const remaining = prev.filter((it) => it.id !== itemId);
      // 2. Also check if item is inside any stack
      return remaining.map((it) => {
        if (it.type === 'stack' && it.stackItems) {
          const filteredStack = it.stackItems.filter((s) => s.id !== itemId);
          return {
            ...it,
            stackItems: filteredStack,
            stackCount: filteredStack.length,
          };
        }
        return it;
      });
    });

    setPosts((prev) => prev.filter((it) => it.id !== itemId));
    setFilmRolls((prev) => prev.filter((it) => it.id !== itemId));

    if (stackInspectionPosts) {
      setStackInspectionPosts((prev) => (prev ? prev.filter((p) => p.id !== itemId) : null));
    }

    if (editingCardId === itemId) {
      setEditingCardId(null);
    }
    if (fannedStackId === itemId) {
      setFannedStackId(null);
    }
    const mediaUriToDelete = targetItem?.mediaUri || (targetItem as any)?.videoUri;
    deleteRemoteQuadItem(itemId, mediaUriToDelete).catch(() => { });
    showWarningToast('🗑️ Item removed from Scrapbook', 'trash-outline');
  }, [boardItems, editingCardId, fannedStackId, stackInspectionPosts, setBoardItems, setPosts, setFilmRolls, showWarningToast]);

  const handleTogglePostReaction = useCallback((postId: string, emoji: string, forceAdd = false) => {
    const handle = (currentUser as any).handle || currentUserName || 'alexrivera';
    const cleanUser = String(handle).replace(/^@/, '').toLowerCase().trim();

    // 1. Synchronously update boardItems so reactions and spark count increment (+1) or decrement (-1) instantly
    setBoardItems((prev) =>
      prev.map((it) => {
        if (it.id !== postId) {
          // Check if postId is inside stackItems
          if (it.stackItems && it.stackItems.some((s) => s.id === postId)) {
            const nextStack = it.stackItems.map((s) => {
              if (s.id !== postId) return s;
              const currentReactions = (s as any).reactions || {};
              const entry = currentReactions[emoji] || { count: 0, users: [] };
              const users: string[] = Array.isArray(entry.users) ? entry.users : [];
              const hasUser = users.some((u) => String(u).replace(/^@/, '').toLowerCase().trim() === cleanUser);

              let nextCount: number;
              let nextUsers: string[];
              if (hasUser && !forceAdd) {
                // Discord toggle off: -1 reaction
                nextCount = Math.max(0, (entry.count || 1) - 1);
                nextUsers = users.filter((u) => String(u).replace(/^@/, '').toLowerCase().trim() !== cleanUser);
              } else if (!hasUser) {
                // Toggle on: +1 reaction
                nextCount = (entry.count || 0) + 1;
                nextUsers = [...users, cleanUser];
              } else {
                nextCount = entry.count || 1;
                nextUsers = users;
              }

              return {
                ...s,
                reactions: {
                  ...currentReactions,
                  [emoji]: { count: nextCount, users: nextUsers },
                },
              };
            });
            return {
              ...it,
              stackItems: nextStack,
            };
          }
          return it;
        }

        const currentReactions = it.reactions || {};
        const entry = currentReactions[emoji] || { count: 0, users: [] };
        const users: string[] = Array.isArray(entry.users) ? entry.users : [];
        const hasUser = users.some((u) => String(u).replace(/^@/, '').toLowerCase().trim() === cleanUser);

        let nextCount: number;
        let nextUsers: string[];
        let nextSparkCount = it.sparksCount ?? 0;
        let nextHasSparked = it.hasSparked;

        if (hasUser && !forceAdd) {
          // Discord toggle off: -1 reaction
          nextCount = Math.max(0, (entry.count || 1) - 1);
          nextUsers = users.filter((u) => String(u).replace(/^@/, '').toLowerCase().trim() !== cleanUser);
          if (emoji === '❤️') {
            nextSparkCount = Math.max(0, nextSparkCount - 1);
            nextHasSparked = false;
          }
        } else if (!hasUser) {
          // Toggle on: +1 reaction
          nextCount = (entry.count || 0) + 1;
          nextUsers = [...users, cleanUser];
          if (emoji === '❤️') {
            nextSparkCount = nextSparkCount + 1;
            nextHasSparked = true;
          }
        } else {
          nextCount = entry.count || 1;
          nextUsers = users;
          if (emoji === '❤️') {
            nextHasSparked = true;
          }
        }

        return {
          ...it,
          reactions: {
            ...currentReactions,
            [emoji]: { count: nextCount, users: nextUsers },
          },
          hasSparked: nextHasSparked,
          sparksCount: nextSparkCount,
        };
      })
    );

    // 2. Synchronously update stackInspectionPosts if modal is open
    setStackInspectionPosts((prev) => {
      if (!prev) return null;
      return prev.map((p) => {
        if (p.id !== postId) return p;
        const currentReactions = (p as any).reactions || {};
        const entry = currentReactions[emoji] || { count: 0, users: [] };
        const users: string[] = Array.isArray(entry.users) ? entry.users : [];
        const hasUser = users.some((u) => String(u).replace(/^@/, '').toLowerCase().trim() === cleanUser);

        let nextCount: number;
        let nextUsers: string[];
        let nextSparkCount = p.sparksCount ?? p.sparkCount ?? 0;
        let nextSparked = p.sparked ?? p.hasSparked;

        if (hasUser && !forceAdd) {
          // Discord toggle off: -1 reaction
          nextCount = Math.max(0, (entry.count || 1) - 1);
          nextUsers = users.filter((u) => String(u).replace(/^@/, '').toLowerCase().trim() !== cleanUser);
          if (emoji === '❤️') {
            nextSparkCount = Math.max(0, nextSparkCount - 1);
            nextSparked = false;
          }
        } else if (!hasUser) {
          // Toggle on: +1 reaction
          nextCount = (entry.count || 0) + 1;
          nextUsers = [...users, cleanUser];
          if (emoji === '❤️') {
            nextSparkCount = nextSparkCount + 1;
            nextSparked = true;
          }
        } else {
          nextCount = entry.count || 1;
          nextUsers = users;
          if (emoji === '❤️') {
            nextSparked = true;
          }
        }

        return {
          ...p,
          reactions: {
            ...currentReactions,
            [emoji]: { count: nextCount, users: nextUsers },
          },
          sparked: nextSparked,
          hasSparked: nextSparked,
          sparkCount: nextSparkCount,
          sparksCount: nextSparkCount,
        };
      });
    });

    // 3. Persist to Supabase database with forceAdd parameter
    toggleQuadPostReaction(postId, emoji, handle, forceAdd).then((updatedReactions) => {
      if (updatedReactions) {
        setBoardItems((prev) =>
          prev.map((it) => (it.id === postId ? { ...it, reactions: updatedReactions } : it))
        );
      }
    }).catch(() => { });
  }, [currentUser, currentUserName, setBoardItems, setStackInspectionPosts]);

  const handleEditTextBubble = useCallback((item: CanvasItem) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    setEditingTextBubbleItem(item);
    setIsTextModalVisible(true);
  }, []);

  // Shared campus starter items (spawned once on the 0 -> 1 post transition; anyone on campus can move/resize/delete)
  const spawnCampusStarterIfNeeded = (existingItems: CanvasItem[]) => {
    if (existingItems.length > 0) return;
    const campusId = getActiveCampusId();
    const signId = `starter-sign-${campusId}`;
    const daisyId = `starter-daisy-${campusId}`;

    const signCard: CanvasItem = {
      id: signId,
      type: 'text_bubble',
      x: Math.round(CLUSTER_CENTER_X - 310),
      y: Math.round(CLUSTER_CENTER_Y - 190),
      width: 620,
      height: 340,
      rotation: '0deg',
      scale: 1.0,
      authorId: currentUserId || 'campus-starter',
      authorName: 'Campus Wall',
      bubbleText: 'drop your photo, note, or doodle to decorate this place',
      bubbleStyle: 'sign_wall',
      bubbleColor: 'transparent',
      bubbleTextColor: '#18181B',
      bubbleFillMode: 'transparent',
      bubbleAlign: 'center',
      bubbleFontSize: 28,
    };

    const daisySticker: CanvasItem = {
      id: daisyId,
      type: 'sticker',
      x: Math.round(CLUSTER_CENTER_X + 170),
      y: Math.round(CLUSTER_CENTER_Y - 235),
      width: 128,
      height: 128,
      rotation: '12deg',
      scale: 1.0,
      authorId: currentUserId || 'campus-starter',
      authorName: 'Campus Wall',
      mediaUri: `${STICKER_BUCKET_PUBLIC_BASE}/white_daisy.png`,
      caption: 'White Daisy',
    };

    setBoardItems((prev) => {
      const hasSign = prev.some((it) => it.id === signId);
      const hasDaisy = prev.some((it) => it.id === daisyId);
      const additions: CanvasItem[] = [];
      if (!hasSign) additions.push(signCard);
      if (!hasDaisy) additions.push(daisySticker);
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
    saveRemoteQuadSnap(signCard).catch(() => { });
    saveRemoteQuadSnap(daisySticker).catch(() => { });
  };

  const handleSaveTextBubble = (data: TextBubbleData) => {
    if (editingTextBubbleItem) {
      // Edit existing text bubble
      const updatedBubble: CanvasItem = {
        ...editingTextBubbleItem,
        bubbleText: data.text,
        bubbleStyle: data.style,
        bubbleColor: data.color,
        bubbleTextColor: data.textColor,
        bubbleFillMode: data.fillMode,
        bubbleAlign: data.alignment,
        bubbleFontSize: data.fontSize,
      };
      setBoardItems((prev) =>
        prev.map((it) => (it.id === editingTextBubbleItem.id ? { ...it, ...updatedBubble } : it))
      );
      saveRemoteQuadSnap(updatedBubble).catch(() => { });
      setEditingTextBubbleItem(null);
      showWarningToast('✨ Text Bubble updated!', 'checkmark-circle');
      return;
    }

    // New Text Bubble: drop at exact center of user's current viewport!
    const curW = viewportLayoutRef.current.width > 0 ? viewportLayoutRef.current.width : SCREEN_WIDTH;
    const curH = viewportLayoutRef.current.height > 0 ? viewportLayoutRef.current.height : SCREEN_HEIGHT;
    const curScale = currentScale.value > 0 ? currentScale.value : TARGET_SCALE;

    // Invert the camera formula to find exact center of user's screen in canvas coordinates (where user is currently looking!):
    const viewCenterX = CANVAS_WIDTH / 2 + (curW / 2 - CANVAS_WIDTH / 2 - canvasTranslateX.value) / curScale;
    const viewCenterY = CANVAS_HEIGHT / 2 + (curH / 2 - CANVAS_HEIGHT / 2 - canvasTranslateY.value) / curScale;

    const bubbleW = data.style === 'postit' ? 180 : 210;
    const bubbleH = data.style === 'postit' ? 160 : 75;

    const dropX = Math.min(Math.max(Math.round(viewCenterX - bubbleW / 2), 60), CANVAS_WIDTH - bubbleW - 60);
    const dropY = Math.min(Math.max(Math.round(viewCenterY - bubbleH / 2), 60), CANVAS_HEIGHT - bubbleH - 60);

    const newBubble: CanvasItem = {
      id: `bubble-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      type: 'text_bubble',
      x: dropX,
      y: dropY,
      width: bubbleW,
      height: bubbleH,
      rotation: data.style === 'postit' ? '-2deg' : '0deg',
      scale: 1.0,
      authorId: currentUserId,
      authorName: currentUserName,
      bubbleText: data.text,
      bubbleStyle: data.style,
      bubbleColor: data.color,
      bubbleTextColor: data.textColor,
      bubbleFillMode: data.fillMode,
      bubbleAlign: data.alignment,
      bubbleFontSize: data.fontSize,
    };

    const wasEmpty = visibleBoardItems.length === 0;
    setBoardItems((prev) => [...prev, newBubble]);
    if (wasEmpty) spawnCampusStarterIfNeeded(visibleBoardItems);
    setFreshDropId(newBubble.id);
    saveRemoteQuadSnap(newBubble).catch(() => { });
    notifyFriendsOfQuadDrop(newBubble).catch(() => { });
    showWarningToast('💬 Text Bubble dropped right here!', 'chatbubble-ellipses');
  };

  const handleOpenCutoutSticker = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    setIsStickerDrawerVisible(true);
  };

  const handleSelectRemoteSticker = async (sticker: RemoteStickerItem) => {
    const curW = viewportLayoutRef.current.width > 0 ? viewportLayoutRef.current.width : SCREEN_WIDTH;
    const curH = viewportLayoutRef.current.height > 0 ? viewportLayoutRef.current.height : SCREEN_HEIGHT;
    const curScale = currentScale.value > 0 ? currentScale.value : TARGET_SCALE;

    const viewCenterX = CANVAS_WIDTH / 2 + (curW / 2 - CANVAS_WIDTH / 2 - canvasTranslateX.value) / curScale;
    const viewCenterY = CANVAS_HEIGHT / 2 + (curH / 2 - CANVAS_HEIGHT / 2 - canvasTranslateY.value) / curScale;

    const rawW = sticker.width && sticker.width > 0 ? sticker.width : 1;
    const rawH = sticker.height && sticker.height > 0 ? sticker.height : 1;
    const maxSide = 140;
    const scaleFactor = maxSide / Math.max(rawW, rawH);
    const sW = Math.max(48, Math.round(rawW * scaleFactor));
    const sH = Math.max(48, Math.round(rawH * scaleFactor));

    const dropX = Math.min(Math.max(Math.round(viewCenterX - sW / 2), 60), CANVAS_WIDTH - sW - 60);
    const dropY = Math.min(Math.max(Math.round(viewCenterY - sH / 2), 60), CANVAS_HEIGHT - sH - 60);

    const stickerId = `sticker-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const randomTilt = `${Math.round((Math.random() - 0.5) * 16)}deg`;

    const newSticker: CanvasItem = {
      id: stickerId,
      type: 'sticker',
      x: dropX,
      y: dropY,
      width: sW,
      height: sH,
      rotation: randomTilt,
      scale: 1.0,
      authorId: currentUserId,
      authorName: currentUserName,
      mediaUri: sticker.url,
      caption: sticker.label,
    };

    const wasEmpty = visibleBoardItems.length === 0;
    setBoardItems((prev) => [...prev, newSticker]);
    if (wasEmpty) spawnCampusStarterIfNeeded(visibleBoardItems);
    setFreshDropId(newSticker.id);
    showWarningToast(`Pinned ${sticker.label}!`, 'sparkles');

    if (sticker.isLocal) {
      const uploadedUrl = await uploadMediaToSupabase(sticker.url, 'snaps');
      if (uploadedUrl) {
        const syncedSticker = { ...newSticker, mediaUri: uploadedUrl };
        setBoardItems((prev) =>
          prev.map((it) => (it.id === stickerId ? syncedSticker : it))
        );
        saveRemoteQuadSnap(syncedSticker).catch(() => { });
      }
    } else {
      saveRemoteQuadSnap(newSticker).catch(() => { });
    }
  };

  const handleToggleCreationMenu = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    setIsCreationMenuOpen((prev) => !prev);
  };

  const handleSelectSnapPhoto = () => {
    setIsCreationMenuOpen(false);
    handleOpenCapture();
  };

  const handleSelectTextBubble = () => {
    setIsCreationMenuOpen(false);
    handleOpenTextBubble();
  };

  const handleSelectCutoutSticker = () => {
    setIsCreationMenuOpen(false);
    handleOpenCutoutSticker();
  };

  const handleCreatePost = (data: {
    uri?: string;
    mediaUri?: string;
    imageUrl?: string;
    videoUri?: string;
    mediaType?: 'photo' | 'video';
    isMirrored?: boolean;
    type?: string;
    thumbnailUri?: string;
    caption?: string;
    captionText?: string;
    spot?: string;
    tapeColor?: string;
    selectedTapeColor?: string;
  }) => {
    if (isDroppingRef.current) return;
    isDroppingRef.current = true;

    const curW = viewportLayoutRef.current.width > 0 ? viewportLayoutRef.current.width : 390;
    const curH = viewportLayoutRef.current.height > 0 ? viewportLayoutRef.current.height : 844;
    // Invert the camera formula to find exact center of user's screen in canvas coords:
    const viewCenterX = CANVAS_WIDTH / 2 + (curW / 2 - CANVAS_WIDTH / 2 - canvasTranslateX.value) / currentScale.value;
    const viewCenterY = CANVAS_HEIGHT / 2 + (curH / 2 - CANVAS_HEIGHT / 2 - canvasTranslateY.value) / currentScale.value;

    const resolvedMediaUri = data.uri || data.mediaUri || data.imageUrl || data.videoUri || '';
    const isVideo =
      data.mediaType === 'video' ||
      (data as any)?.type === 'video' ||
      (data as any)?.type === 'reel' ||
      Boolean(data.videoUri) ||
      isVideoUrl(resolvedMediaUri);
    const resolvedVideoUri = isVideo ? (data.videoUri || resolvedMediaUri) : undefined;

    const cardWidth = 298;
    const cardHeight = isVideo ? 468 : 388;
    const newId = `user-post-${Date.now()}`;
    const initialThumb = data.thumbnailUri;

    const newCard: CanvasItem = {
      id: newId,
      type: isVideo ? 'reel' : 'polaroid',
      x: Math.round(viewCenterX - cardWidth / 2 + (Math.random() * 40 - 20)),
      y: Math.round(viewCenterY - cardHeight / 2 + (Math.random() * 40 - 20)),
      width: cardWidth,
      height: cardHeight,
      rotation: '0deg',
      scale: 1.0,
      authorId: currentUserId || 'user-alex',
      mediaUri: resolvedMediaUri,
      thumbnailUri: initialThumb || (isVideo ? undefined : resolvedMediaUri),
      videoUri: resolvedVideoUri,
      isMirrored: Boolean(data.isMirrored),
      authorName: currentUserName,
      authorAvatar: currentUser.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
      caption: (data.caption || data.captionText)?.trim() || 'Campus moment',
      spot: data.spot?.trim() || undefined,
      tapeColor: data.tapeColor || data.selectedTapeColor || '#93C5FD',
      sparksCount: 0,
      hasSparked: false,
    };

    if (isVideo && resolvedVideoUri && !initialThumb) {
      VideoThumbnails.getThumbnailAsync(resolvedVideoUri, { time: 100, quality: 0.85 })
        .then((res) => {
          if (res?.uri) {
            videoThumbnailCache.set(resolvedVideoUri, res.uri);
            setBoardItems((prev) =>
              prev.map((c) => (c.id === newId ? { ...c, thumbnailUri: res.uri } : c))
            );
          }
        })
        .catch(() => { });
    }

    const wasEmpty = visibleBoardItems.length === 0;
    setBoardItems((prev) => [newCard, ...prev]);
    if (wasEmpty) spawnCampusStarterIfNeeded(visibleBoardItems);
    setFreshDropId(newCard.id);
    const needsCloudUpload = Boolean(
      data.uri &&
      (data.uri.startsWith('file://') ||
        data.uri.startsWith('content://') ||
        data.uri.startsWith('blob:'))
    );
    if (!needsCloudUpload) {
      saveRemoteQuadSnap(newCard).catch(() => { });
    }
    setIsSnapModalVisible(false);

    // Background upload to Supabase Storage bucket 'sparks-media'
    (async () => {
      try {
        let cloudMediaUrl = data.uri;
        let cloudThumbUrl = initialThumb;

        if (needsCloudUpload && data.uri) {
          const res = await uploadMediaToSupabase(data.uri, 'snaps');
          if (!res) {
            console.warn('Snap media upload failed; skipping remote save.');
            return;
          }
          cloudMediaUrl = res;
        }

        if (isVideo && initialThumb && (initialThumb.startsWith('file://') || initialThumb.startsWith('content://') || initialThumb.startsWith('blob:'))) {
          const thumbRes = await uploadMediaToSupabase(initialThumb, 'snaps');
          if (thumbRes) cloudThumbUrl = thumbRes;
          else cloudThumbUrl = undefined;
        }

        if (cloudMediaUrl !== data.uri || cloudThumbUrl !== initialThumb) {
          const cloudCard: CanvasItem = {
            ...newCard,
            mediaUri: cloudMediaUrl,
            thumbnailUri: isVideo ? cloudThumbUrl : cloudMediaUrl,
            videoUri: isVideo ? cloudMediaUrl : undefined,
          };
          setBoardItems((prev) =>
            prev.map((c) => (c.id === newCard.id ? cloudCard : c))
          );
          saveRemoteQuadSnap(cloudCard).catch(() => { });
        }
      } catch (err) {
        console.warn('Background snap upload to cloud error:', err);
      }
    })();

    // Smooth camera fly-to directly onto the newly dropped card + celebratory spotlight toast
    setTimeout(() => {
      handleFlyToCard(newCard);
      showWarningToast('✨ Fresh Drop Minted! Centered on your board — hold & drag to position', 'sparkles');
    }, 180);

    setTimeout(() => {
      calculateActiveCenterVideo();
    }, 100);

    // Also sync to legacy posts & filmRolls so other screens / inspection modals have it
    if (isVideo) {
      const newRoll: FilmRollItem = {
        id: newCard.id,
        authorName: newCard.authorName || currentUserName || 'Campus Student',
        authorAvatar: newCard.authorAvatar || '',
        thumbnailUri: initialThumb || resolvedMediaUri,
        videoUri: resolvedVideoUri || resolvedMediaUri,
        caption: newCard.caption,
        spot: newCard.spot,
        isViewed: false,
        sparksCount: 0,
        hasSparked: false,
      };
      setFilmRolls((prev) => [newRoll, ...prev]);
    }

    const newPost: QuadPost = {
      id: newCard.id,
      image: resolvedMediaUri,
      imageUrl: resolvedMediaUri,
      videoUri: resolvedVideoUri,
      mediaType: isVideo ? 'video' : 'photo',
      author: newCard.authorName || currentUserName || 'Campus Student',
      authorName: newCard.authorName || currentUserName || 'Campus Student',
      avatar: newCard.authorAvatar || '',
      authorAvatar: newCard.authorAvatar || '',
      batch: "CS '26",
      location: newCard.spot,
      locationTag: newCard.spot,
      timestamp: 'Just now',
      caption: newCard.caption || 'Campus moment',
      posX: newCard.x,
      posY: newCard.y,
      rotate: newCard.rotation,
      zIndex: Date.now(),
      sparked: false,
      sparkCount: 0,
      sparksCount: 0,
      tapeColor: newCard.tapeColor || '#93C5FD',
    };
    setPosts((prev) => [newPost, ...prev]);

    setTimeout(() => {
      isDroppingRef.current = false;
    }, 1200);
  };

  const handleAddSnap = handleCreatePost;

  return (
    <View
      style={styles.canvasViewport}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          viewportLayoutRef.current = { width, height };
          if (!hasInitializedLayoutRef.current) {
            hasInitializedLayoutRef.current = true;
            const cam = calculateCameraTranslation(
              CLUSTER_CENTER_X,
              CLUSTER_CENTER_Y,
              TARGET_SCALE,
              width,
              height
            );
            canvasTranslateX.value = cam.tx;
            canvasTranslateY.value = cam.ty;
            prevTranslationX.value = cam.tx;
            prevTranslationY.value = cam.ty;
            currentScale.value = TARGET_SCALE;
            savedScale.value = TARGET_SCALE;
            setTimeout(() => {
              calculateActiveCenterVideo();
            }, 120);
          }
        }
      }}
    >
      <StatusBar barStyle="dark-content" {...({ backgroundColor: '#FAF9F6' } as any)} />

      {/* Floating Top Spatial Header Bar (Hidden during modal inspection to eliminate canvas bleed) */}
      {!isInspectorOpen && (
        <View style={[styles.canvasHeaderOverlay, { top: safeTop + 8 }]}>
          <View style={styles.headerLeftBadge}>
            <Text style={styles.headerTitleText}>Scrapbook</Text>
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => {
                try {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                } catch { }
                setIsGuideVisible(true);
              }}
              style={styles.guideHeaderBtn}
              accessibilityLabel="Scrapbook guide"
            >
              <Ionicons name="play-circle-outline" size={14} color="#18181B" />
              <Text style={styles.guideHeaderText}>Guide</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.headerRightControls}>
            {/* Recenter Button */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleResetZoom}
              style={styles.headerIconBtn}
              accessibilityLabel="Recenter board"
            >
              <Ionicons name="scan-outline" size={17} color="#27272A" />
            </TouchableOpacity>

            {/* Clean + Button */}
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleToggleCreationMenu}
              style={[styles.headerPlusBtn, isCreationMenuOpen && styles.headerPlusBtnActive]}
              accessibilityLabel="Create options"
            >
              <Ionicons
                name={isCreationMenuOpen ? "close" : "add"}
                size={22}
                color="#FFFFFF"
              />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Creation Micro-Action Dropdown Menu */}
      {isCreationMenuOpen && (
        <View style={styles.creationMenuContainer} pointerEvents="box-none">
          {/* Backdrop dismiss */}
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setIsCreationMenuOpen(false)}
            style={styles.creationMenuBackdrop}
          />

          {/* Floating Dropdown Card (Icon-Only Stack - 10% Enlarged) */}
          <Animated.View
            entering={FadeInDown.duration(180).easing(Easing.out(Easing.cubic))}
            exiting={FadeOutUp.duration(140).easing(Easing.in(Easing.cubic))}
            style={[styles.creationMenuCard, { top: safeTop + 50 }]}
          >
            {/* 1. Snap Photo */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleSelectSnapPhoto}
              style={styles.creationMenuItem}
              accessibilityLabel="Snap Photo"
            >
              <Ionicons name="camera" size={19} color="#FFFFFF" />
            </TouchableOpacity>

            <View style={styles.creationMenuDivider} />

            {/* 2. Text Bubble */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleSelectTextBubble}
              style={styles.creationMenuItem}
              accessibilityLabel="Text Bubble"
            >
              <Text style={styles.creationMenuAaText}>Aa</Text>
            </TouchableOpacity>

            <View style={styles.creationMenuDivider} />

            {/* 3. Cutout Sticker */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleSelectCutoutSticker}
              style={styles.creationMenuItem}
              accessibilityLabel="Cutout Sticker"
            >
              <MaterialCommunityIcons name="sticker-circle-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </Animated.View>
        </View>
      )}

      {/* Visible Anti-Griefing Warning Toast Banner */}
      {warningToast && (
        <Animated.View
          entering={FadeInUp.duration(260).easing(Easing.out(Easing.cubic))}
          exiting={FadeOutUp.duration(200).easing(Easing.in(Easing.cubic))}
          style={[styles.warningToastWrapper, { top: safeTop + 64 }]}
          pointerEvents="box-none"
        >
          <View style={styles.warningToastCard}>
            <View style={styles.warningToastIconContainer}>
              <Ionicons
                name={(warningToast.icon as any) || "shield-checkmark"}
                size={18}
                color="#F59E0B"
              />
            </View>
            <View style={styles.warningToastTextCol}>
              <Text style={styles.warningToastTitle}>Anti-Griefing Safeguard</Text>
              <Text style={styles.warningToastBody}>{warningToast.message}</Text>
            </View>
          </View>
        </Animated.View>
      )}

      {/* 2D Pinch & Pan Interactive Spatial Canvas */}
      <GestureDetector gesture={canvasGesture}>
        <Animated.View style={[styles.canvasBoard, boardAnimatedStyle]}>
          {/* Vintage Graph-Paper Notebook Grid */}
          <View pointerEvents="none" style={styles.graphGridWrap}>
            {Array.from({ length: 28 }).map((_, i) => (
              <View
                key={`vg-${i}`}
                style={[styles.graphVLine, { left: (i + 1) * (CANVAS_WIDTH / 29) }]}
              />
            ))}
            {Array.from({ length: 36 }).map((_, i) => (
              <View
                key={`hg-${i}`}
                style={[styles.graphHLine, { top: (i + 1) * (CANVAS_HEIGHT / 37) }]}
              />
            ))}
          </View>

          {/* Dashed Stitched Scrapbook Perimeter Boundary */}
          <View pointerEvents="none" style={styles.scrapbookDashedFrame} />

          {/* 4 Masking / Washi Tape Corner Strips */}
          <View pointerEvents="none" style={[styles.cornerTape, styles.cornerTapeTL]} />
          <View pointerEvents="none" style={[styles.cornerTape, styles.cornerTapeTR]} />
          <View pointerEvents="none" style={[styles.cornerTape, styles.cornerTapeBL]} />
          <View pointerEvents="none" style={[styles.cornerTape, styles.cornerTapeBR]} />

          {/* Left-edge punched spiral notebook binder holes */}
          <View pointerEvents="none" style={styles.spiralHolesCol}>
            {Array.from({ length: 16 }).map((_, i) => (
              <View key={`hole-${i}`} style={styles.spiralHole} />
            ))}
          </View>

          {/* Lightweight margin doodles (pure RN Text/View — zero SVG inside zoomed Animated.View) */}
          <Text pointerEvents="none" style={styles.marginDoodleTL}>✦</Text>
          <Text pointerEvents="none" style={styles.marginDoodleTR}>✧</Text>
          <Text pointerEvents="none" style={styles.marginDoodleBL}>⚡</Text>
          <Text pointerEvents="none" style={styles.marginDoodleBR}>♡</Text>

          {/* Bold Zine Top Header Stamp */}
          <View pointerEvents="none" style={styles.boardTopStamp}>
            <Text style={styles.boardGraffitiHeader}>CAMPUS WALL</Text>
            <View style={styles.boardHeaderUnderline} />
          </View>
          <View pointerEvents="none" style={styles.boardBottomStamp}>
            <Text style={styles.boardStampText}>end of page  •  pin more memories above</Text>
          </View>

          {/* Graffiti / Zine Empty Starter pinned ON the canvas sheet (only shown at 0 posts) */}
          {visibleBoardItems.length === 0 && (
            <View pointerEvents="box-none" style={styles.emptyCanvasCluster}>
              {/* Highlighted marker stripe behind graffiti headline (pure View) */}
              <View pointerEvents="none" style={styles.markerHighlightBar} />

              {/* White Daisy stays visible for 0, 1, and 2 posts */}
              <Image
                source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/white_daisy.png` }}
                style={styles.emptyStickerDaisy}
                resizeMode="contain"
              />

              {/* Surrounding decor & sticky notes show only when the board has 0 posts */}
              {visibleBoardItems.length === 0 && (
                <>
                  <Image
                    source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/red_gingham_bow.png` }}
                    style={styles.emptyStickerBowAccent}
                    resizeMode="contain"
                  />
                  <Image
                    source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/silver_safety_pin.png` }}
                    style={styles.emptyStickerSafetyPin}
                    resizeMode="contain"
                  />
                  <Text pointerEvents="none" style={styles.graffitiArrowHint}>⤵</Text>

                  {/* Rubber Stamp Seal */}
                  <View pointerEvents="none" style={styles.zineRubberStamp}>
                    <View style={styles.zineRubberStampInner}>
                      <Text style={styles.zineStampTop}>BLE;P</Text>
                      <Text style={styles.zineStampSub}>EST. 2027</Text>
                    </View>
                  </View>

                  {/* Taped & clipped sticky-note collage cards around the opening viewport */}
                  <View pointerEvents="none" style={[styles.ghostPeekCard, styles.ghostPeekTL]}>
                    <Image
                      source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/pink_binder_clip.png` }}
                      style={styles.cardStickerClip}
                      resizeMode="contain"
                    />
                    <View style={[styles.ghostTag, { backgroundColor: '#DBEAFE' }]}>
                      <Text style={[styles.ghostTagText, { color: '#1D4ED8' }]}>Notes</Text>
                    </View>
                    <Text style={styles.ghostHandText}>midsem survived</Text>
                  </View>
                  <View pointerEvents="none" style={[styles.ghostPeekCard, styles.ghostPeekML]}>
                    <Image
                      source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/kraft_dot_tape.png` }}
                      style={[styles.cardStickerTape, { transform: [{ rotate: '-5deg' }] }]}
                      resizeMode="contain"
                    />
                    <View style={[styles.ghostTag, { backgroundColor: '#FFEDD5' }]}>
                      <Text style={[styles.ghostTagText, { color: '#C2410C' }]}>Canteen</Text>
                    </View>
                    <Text style={styles.ghostHandText}>best chai spot</Text>
                  </View>
                  <View pointerEvents="none" style={[styles.ghostPeekCard, styles.ghostPeekBL]}>
                    <Image
                      source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/brass_thumbtack.png` }}
                      style={styles.cardStickerPin}
                      resizeMode="contain"
                    />
                    <View style={[styles.ghostTag, { backgroundColor: '#DCFCE7' }]}>
                      <Text style={[styles.ghostTagText, { color: '#15803D' }]}>Campus</Text>
                    </View>
                    <Text style={styles.ghostHandText}>evening walk</Text>
                  </View>
                  <View pointerEvents="none" style={[styles.ghostPeekCard, styles.ghostPeekTR]}>
                    <Image
                      source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/pink_gingham_tape.png` }}
                      style={[styles.cardStickerTape, { transform: [{ rotate: '4deg' }] }]}
                      resizeMode="contain"
                    />
                    <View style={[styles.ghostTag, { backgroundColor: '#F3E8FF' }]}>
                      <Text style={[styles.ghostTagText, { color: '#7E22CE' }]}>Mood</Text>
                    </View>
                    <Text style={styles.ghostHandText}>late night studio</Text>
                  </View>
                  <View pointerEvents="none" style={[styles.ghostPeekCard, styles.ghostPeekBR]}>
                    <Image
                      source={{ uri: `${STICKER_BUCKET_PUBLIC_BASE}/sage_satin_bow.png` }}
                      style={styles.cardStickerBow}
                      resizeMode="contain"
                    />
                    <View style={[styles.ghostTag, { backgroundColor: '#FCE7F3' }]}>
                      <Text style={[styles.ghostTagText, { color: '#BE185D' }]}>Moment</Text>
                    </View>
                    <Text style={styles.ghostHandText}>with the crew</Text>
                  </View>
                </>
              )}

              {/* Center Graffiti Headline + CTA physically on the graph paper */}
              <View pointerEvents="box-none" style={styles.emptyPromptCenter}>
                <Text style={styles.emptyGraffitiTitle}>SIGN{'\n'}THE WALL</Text>
                <Text style={styles.emptyPromptSub}>
                  {visibleBoardItems.length === 0
                    ? 'drop the first photo, note, or doodle'
                    : 'drop your photo, note, or doodle to decorate this place'}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.86}
                  onPress={() => {
                    try {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    } catch {}
                    if (onOpenSnapModal) {
                      onOpenSnapModal();
                    } else {
                      setIsCreationMenuOpen(true);
                    }
                  }}
                  style={styles.emptyPromptBtn}
                >
                  <Ionicons name="add" size={32} color="#FFFFFF" />
                  <Text style={styles.emptyPromptBtnText}>Pin a moment</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Full-Canvas Backdrop Receiver to Exit Card Editing & Fanned Stack on Outside Tap */}
          {(editingCardId !== null || fannedStackId !== null) && (
            <TouchableOpacity
              activeOpacity={1}
              style={styles.editingCanvasBackdrop}
              onPress={() => {
                if (editingCardId) handleExitCardEditing();
                if (fannedStackId) handleExitFannedStack();
              }}
            />
          )}

          {/* 3. Tactile Draggable Canvas Items (Persistent Key & Static Coordinates) */}
          {visibleBoardItems.map((item) => (
            <DraggableCanvasCard
              key={item.id}
              item={item}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              currentUserAvatar={currentUser.avatar}
              isEditing={editingCardId === item.id}
              onStartEditing={handleStartEditing}
              onCommitEdit={handleCommitCardEdit}
              onUpdateDraft={handleUpdateDraft}
              onUpdatePosition={updateCardPosition}
              isFanned={fannedStackId === item.id}
              onToggleFan={(expand) => setFannedStackId(expand ? item.id : null)}
              canvasScale={currentScale}
              canvasTranslateX={canvasTranslateX}
              canvasTranslateY={canvasTranslateY}
              isDraggingAnyCard={isDraggingAnyCard}
              activeDragPointerX={activeDragPointerX}
              activeDragPointerY={activeDragPointerY}
              onPress={handleCardPress}
              onToggleSpark={toggleSingleSpark}
              isHeartBursting={activeHeartCardId === item.id}
              heartBurstKey={heartBurstKey}
              onHeartBurstFinish={handleHeartBurstFinish}
              isActiveVideo={!isInspectorOpen && activeVideoId === item.id}
              isInspectorOpen={isInspectorOpen}
              onUnstackItem={handleUnstackItem}
              onOpenStackInspector={handleOpenStackInspector}
              onTogglePin={handleTogglePin}
              onShowWarning={showWarningToast}
              isFreshDrop={activeFreshDropId === item.id}
              onDismissFreshDrop={handleDismissFreshDropAura}
              onEditTextBubble={handleEditTextBubble}
              onDeleteItem={handleDeleteCanvasItem}
            />
          ))}
        </Animated.View>
      </GestureDetector>

      {/* 2. Multi-Step Zoom Snapping Badge: (40% -> 65% -> 100%) */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={handleCycleZoom}
        style={[
          styles.zoomBadge,
          { bottom: onNavigateTab ? (insets.bottom > 0 ? insets.bottom + 76 : 84) : 24 },
        ]}
      >
        <Text style={styles.zoomBadgeText}>{Math.round(zoomPercent)}%</Text>
      </TouchableOpacity>

      {/* Card Stack Inspection Modal */}
      <ScrapbookInspectorModal
        clusterTitle={stackInspectionPosts ? stackClusterTitle : 'Campus Scrapbook'}
        activePost={activePost}
        initialIndex={activePostIndex}
        allPosts={stackInspectionPosts || inspectionPosts}
        onClose={() => {
          setInspectorOpen(false);
          setStackInspectionPosts(null);
        }}
        visible={isInspectorOpen}
        onToggleSpark={toggleSingleSpark}
        onToggleReaction={handleTogglePostReaction}
        onOpenProfile={(author) => {
          setInspectorOpen(false);
          setStackInspectionPosts(null);
          onOpenProfile?.(author);
        }}
      />

      {/* Snap Creation Modal */}
      <SnapUploadModal
        visible={isSnapModalVisible}
        onClose={() => setIsSnapModalVisible(false)}
        onPublish={(payload) => {
          handleCreatePost(payload);
        }}
        onPostToVault={onPostToVault}
        hasDroppedToday={hasDroppedToday}
        onNavigateTab={onNavigateTab}
        currentUser={currentUser}
      />

      {/* Scrapbook Quick Guide Modal (pure RN, cream paper style) */}
      <Modal
        visible={isGuideVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsGuideVisible(false)}
        statusBarTranslucent
      >
        <View style={styles.guideBackdrop}>
          <TouchableOpacity
            activeOpacity={1}
            style={{ flex: 1 }}
            onPress={() => setIsGuideVisible(false)}
          />
          <View style={[styles.guideSheet, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
            <View style={styles.guideHandle} />
            <View style={styles.guideHeaderRow}>
              <View>
                <Text style={styles.guideTitle}>How Scrapbook works</Text>
                <Text style={styles.guideSubtitle}>Quick gestures for your campus wall</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setIsGuideVisible(false)}
                style={styles.guideCloseBtn}
                accessibilityLabel="Close guide"
              >
                <Ionicons name="close" size={18} color="#18181B" />
              </TouchableOpacity>
            </View>

            {[
              { icon: 'move-outline' as const, bg: '#DBEAFE', fg: '#1D4ED8', title: 'Pan & Zoom', desc: 'Drag with one finger to move around. Pinch to zoom in or out.' },
              { icon: 'add-circle-outline' as const, bg: '#DCFCE7', fg: '#15803D', title: 'Pin Anything', desc: 'Tap + to add a photo, video, text note, or transparent sticker.' },
              { icon: 'resize-outline' as const, bg: '#FEF3C7', fg: '#B45309', title: 'Edit, Tilt & Delete', desc: 'Long-press your card, sticker, or SIGN THE WALL to resize, rotate, lock, or delete.' },
              { icon: 'layers-outline' as const, bg: '#F3E8FF', fg: '#7E22CE', title: 'Stack & Fan Out', desc: 'Drop a photo onto another to stack them. Long-press any stack to fan it out.' },
              { icon: 'heart-outline' as const, bg: '#FCE7F3', fg: '#BE185D', title: 'Live for Campus', desc: 'Every move, sticker, and note syncs live to your classmates.' },
            ].map((tip) => (
              <View key={tip.title} style={styles.guideTipRow}>
                <View style={[styles.guideTipIcon, { backgroundColor: tip.bg }]}>
                  <Ionicons name={tip.icon} size={19} color={tip.fg} />
                </View>
                <View style={styles.guideTipBody}>
                  <Text style={styles.guideTipTitle}>{tip.title}</Text>
                  <Text style={styles.guideTipDesc}>{tip.desc}</Text>
                </View>
              </View>
            ))}

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => setIsGuideVisible(false)}
              style={styles.guideGotItBtn}
            >
              <Text style={styles.guideGotItText}>Got it</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Remote Sticker Pack Drawer (0 MB bundled — loaded from Supabase Storage) */}
      <ScrapbookStickerDrawer
        visible={isStickerDrawerVisible}
        onClose={() => setIsStickerDrawerVisible(false)}
        onSelectSticker={handleSelectRemoteSticker}
      />

      {/* Instagram-Style Text Bubble Creation & Editing Studio */}
      <TextBubbleModal
        visible={isTextModalVisible}
        initialData={
          editingTextBubbleItem
            ? {
              id: editingTextBubbleItem.id,
              text: editingTextBubbleItem.bubbleText || '',
              style: editingTextBubbleItem.bubbleStyle && editingTextBubbleItem.bubbleStyle !== 'sign_wall' ? editingTextBubbleItem.bubbleStyle : 'speech',
              color: editingTextBubbleItem.bubbleColor || '#18181B',
              textColor: editingTextBubbleItem.bubbleTextColor || '#FFFFFF',
              fillMode: editingTextBubbleItem.bubbleFillMode || 'solid',
              alignment: editingTextBubbleItem.bubbleAlign || 'center',
              fontSize: editingTextBubbleItem.bubbleFontSize || 20,
            }
            : null
        }
        onClose={() => {
          setIsTextModalVisible(false);
          setEditingTextBubbleItem(null);
        }}
        onSave={handleSaveTextBubble}
        onDelete={handleDeleteCanvasItem}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  // Required Freeform Canvas Viewport & Board
  canvasViewport: {
    flex: 1,
    backgroundColor: '#E5DCCB', // Warm kraft/linen tabletop behind the physical scrapbook sheet
    overflow: 'hidden',
  },
  canvasBoard: {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    position: 'relative',
    backgroundColor: '#FCF8F0', // Warm vintage cream graph-paper sheet
    borderRadius: 48,
    borderWidth: 2,
    borderColor: '#D6C9B4',
    shadowColor: '#3E3323',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.14,
    shadowRadius: 36,
    elevation: 12,
  },
  graphGridWrap: {
    ...StyleSheet.absoluteFill,
    borderRadius: 48,
    overflow: 'hidden',
  },
  graphVLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(182, 166, 140, 0.24)',
  },
  graphHLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(182, 166, 140, 0.24)',
  },
  scrapbookDashedFrame: {
    position: 'absolute',
    top: 28,
    left: 28,
    right: 28,
    bottom: 28,
    borderRadius: 34,
    borderWidth: 4,
    borderStyle: 'dashed',
    borderColor: '#C5B49A',
  },
  cornerTape: {
    position: 'absolute',
    width: 150,
    height: 44,
    backgroundColor: 'rgba(222, 206, 178, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(190, 172, 142, 0.55)',
    borderRadius: 4,
    zIndex: 5,
  },
  cornerTapeTL: {
    top: 12,
    left: -26,
    transform: [{ rotate: '-38deg' }],
  },
  cornerTapeTR: {
    top: 12,
    right: -26,
    transform: [{ rotate: '38deg' }],
  },
  cornerTapeBL: {
    bottom: 12,
    left: -26,
    transform: [{ rotate: '38deg' }],
  },
  cornerTapeBR: {
    bottom: 12,
    right: -26,
    transform: [{ rotate: '-38deg' }],
  },
  boardTopStamp: {
    position: 'absolute',
    top: 56,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  boardGraffitiHeader: {
    fontFamily: 'PermanentMarker_400Regular',
    fontSize: 58,
    letterSpacing: 4,
    color: 'rgba(24, 24, 27, 0.22)',
    transform: [{ rotate: '-1deg' }],
  },
  boardHeaderUnderline: {
    width: 340,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(250, 204, 21, 0.45)',
    marginTop: -6,
    transform: [{ rotate: '-1deg' }],
  },
  spiralHolesCol: {
    position: 'absolute',
    left: 54,
    top: 160,
    bottom: 160,
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 2,
  },
  spiralHole: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E5DCCB',
    borderWidth: 3,
    borderColor: '#C5B49A',
  },
  marginDoodleTL: {
    position: 'absolute',
    left: 140,
    top: 175,
    fontSize: 82,
    color: 'rgba(130, 114, 92, 0.24)',
    transform: [{ rotate: '-12deg' }],
  },
  marginDoodleTR: {
    position: 'absolute',
    right: 175,
    top: 185,
    fontSize: 88,
    color: 'rgba(124, 58, 237, 0.2)',
    transform: [{ rotate: '14deg' }],
  },
  marginDoodleBL: {
    position: 'absolute',
    left: 150,
    bottom: 150,
    fontSize: 70,
    color: 'rgba(217, 119, 6, 0.22)',
    transform: [{ rotate: '-8deg' }],
  },
  marginDoodleBR: {
    position: 'absolute',
    right: 180,
    bottom: 140,
    fontSize: 84,
    color: 'rgba(225, 29, 72, 0.22)',
    transform: [{ rotate: '10deg' }],
  },
  markerHighlightBar: {
    position: 'absolute',
    top: 505,
    width: 580,
    height: 66,
    borderRadius: 22,
    backgroundColor: 'rgba(250, 204, 21, 0.58)',
    transform: [{ rotate: '-3.5deg' }],
  },
  graffitiStarTR: {
    position: 'absolute',
    top: 325,
    right: 115,
    fontSize: 82,
    color: '#7C3AED',
    opacity: 0.72,
    transform: [{ rotate: '14deg' }],
  },
  graffitiSparkleBL: {
    position: 'absolute',
    bottom: 245,
    right: 150,
    fontSize: 64,
    color: '#EA580C',
    opacity: 0.65,
    transform: [{ rotate: '-12deg' }],
  },
  graffitiArrowHint: {
    position: 'absolute',
    top: 658,
    left: 276,
    fontSize: 78,
    color: '#7C3AED',
    opacity: 0.8,
    transform: [{ rotate: '-10deg' }],
  },
  boardBottomStamp: {
    position: 'absolute',
    bottom: 58,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  boardStampText: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 4,
    textTransform: 'uppercase',
    color: 'rgba(130, 114, 92, 0.55)',
  },
  // Pinned directly on the canvas around CLUSTER_CENTER_X (715), CLUSTER_CENTER_Y (1450)
  emptyCanvasCluster: {
    position: 'absolute',
    left: CLUSTER_CENTER_X - 470,
    top: CLUSTER_CENTER_Y - 590,
    width: 940,
    height: 1180,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  emptyPromptCenter: {
    alignItems: 'center',
    paddingHorizontal: 40,
    marginTop: 30,
  },
  emptyGraffitiTitle: {
    fontFamily: 'PermanentMarker_400Regular',
    fontSize: 102,
    lineHeight: 114,
    color: '#18181B',
    textAlign: 'center',
    transform: [{ rotate: '-3deg' }],
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  emptyPromptSub: {
    fontFamily: 'Caveat_700Bold',
    fontSize: 42,
    color: '#57534E',
    marginTop: 14,
    marginBottom: 42,
    textAlign: 'center',
  },
  emptyPromptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#18181B',
    paddingHorizontal: 40,
    paddingVertical: 22,
    borderRadius: 999,
    borderWidth: 3,
    borderColor: '#FDE047',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 22,
    elevation: 8,
  },
  emptyPromptBtnText: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  zineRubberStamp: {
    position: 'absolute',
    top: 254,
    left: 132,
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 5,
    borderStyle: 'dashed',
    borderColor: 'rgba(225, 29, 72, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-14deg' }],
  },
  zineRubberStampInner: {
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 2,
    borderColor: 'rgba(225, 29, 72, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zineStampTop: {
    fontFamily: 'PermanentMarker_400Regular',
    fontSize: 28,
    color: 'rgba(225, 29, 72, 0.65)',
    letterSpacing: 2,
  },
  zineStampSub: {
    fontSize: 16,
    fontWeight: '900',
    color: 'rgba(225, 29, 72, 0.58)',
    letterSpacing: 2.5,
  },
  ghostPeekCard: {
    position: 'absolute',
    width: 244,
    backgroundColor: '#FFFDF8',
    borderRadius: 24,
    padding: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(197, 180, 154, 0.65)',
    shadowColor: '#3E3323',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 3,
  },
  ghostMiniTape: {
    position: 'absolute',
    top: -13,
    alignSelf: 'center',
    width: 78,
    height: 24,
    borderRadius: 3,
    backgroundColor: 'rgba(222, 206, 178, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
  },
  emptyStickerDaisy: {
    position: 'absolute',
    top: 356,
    right: 172,
    width: 128,
    height: 128,
    transform: [{ rotate: '12deg' }],
  },
  emptyStickerBowAccent: {
    position: 'absolute',
    top: 724,
    right: 134,
    width: 86,
    height: 86,
    transform: [{ rotate: '10deg' }],
  },
  emptyStickerSafetyPin: {
    position: 'absolute',
    top: 288,
    left: 342,
    width: 82,
    height: 48,
    transform: [{ rotate: '-18deg' }],
    opacity: 0.92,
  },
  cardStickerClip: {
    position: 'absolute',
    top: -54,
    alignSelf: 'center',
    width: 78,
    height: 86,
    transform: [{ rotate: '-8deg' }],
  },
  cardStickerTape: {
    position: 'absolute',
    top: -22,
    alignSelf: 'center',
    width: 132,
    height: 44,
    opacity: 0.95,
  },
  cardStickerPin: {
    position: 'absolute',
    top: -36,
    alignSelf: 'center',
    width: 58,
    height: 52,
    transform: [{ rotate: '6deg' }],
  },
  cardStickerBow: {
    position: 'absolute',
    top: -42,
    right: -16,
    width: 82,
    height: 90,
    transform: [{ rotate: '14deg' }],
  },
  ghostPeekTL: {
    top: 68,
    left: 102,
    transform: [{ rotate: '5deg' }],
  },
  ghostPeekML: {
    top: 744,
    left: 74,
    width: 218,
    transform: [{ rotate: '-6deg' }],
  },
  ghostPeekBL: {
    bottom: -24,
    left: 48,
    transform: [{ rotate: '5deg' }],
  },
  ghostPeekTR: {
    top: 96,
    right: 100,
    transform: [{ rotate: '-5deg' }],
  },
  ghostPeekBR: {
    bottom: -18,
    right: 44,
    transform: [{ rotate: '4deg' }],
  },
  ghostTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 10,
    marginBottom: 10,
  },
  ghostTagText: {
    fontSize: 18,
    fontWeight: '800',
  },
  ghostHandText: {
    fontFamily: 'Caveat_700Bold',
    fontSize: 32,
    color: '#3F3F46',
    lineHeight: 36,
  },
  canvasItemWrapper: {
    position: 'absolute',
    left: 0,
    top: 0,
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },

  // Subtle Dot Grid Texture
  gridOverlay: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 60,
  },
  gridColumn: {
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  gridDot: {
    width: 2.5,
    height: 2.5,
    borderRadius: 1.25,
    backgroundColor: '#D4D4D8',
    opacity: 0.45,
  },

  // Floating Author + Caption Pill (Anchored to lower left corner of card)
  floatingAuthorPill: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 24,
    gap: 9,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 7,
    elevation: 4,
    maxWidth: '90%',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    zIndex: 30,
  },
  pillAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E4E4E7',
    overflow: 'hidden',
  },
  pillAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#84CC16',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillAvatarInitials: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1A2E05',
  },
  pillTextCol: {
    flexShrink: 1,
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 13,
    color: '#18181B',
    flexShrink: 1,
  },
  pillAuthorName: {
    fontSize: 11,
    fontWeight: '600',
    color: '#71717A',
  },
  pillCaption: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#18181B',
  },

  // Floating Zoom Percentage Pill (Bottom-Center, Integrated above Floating Nav Bar)
  zoomBadge: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 3.5,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 4,
    zIndex: 100,
  },
  zoomBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#3F3F46',
  },
  cardTopLeftBadges: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    zIndex: 25,
  },
  cardPinnedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 12,
    gap: 4.5,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  cardPinnedBadgeText: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  cardLocationBadge: {
    maxWidth: 160,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 12,
  },
  cardLocationBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  videoBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 25,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },

  // Floating Top Header
  canvasHeaderOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 80,
  },
  headerLeftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  headerTitleText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.4,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  canvasModePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  canvasLiveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  canvasModeText: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#059669',
    letterSpacing: 0.5,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  headerRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  headerPlusBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 5,
    elevation: 3,
  },
  headerPlusBtnActive: {
    backgroundColor: '#27272A',
    transform: [{ scale: 0.96 }],
  },
  creationMenuContainer: {
    ...StyleSheet.absoluteFill,
    zIndex: 4950,
  },
  creationMenuBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 4960,
  },
  creationMenuCard: {
    position: 'absolute',
    right: 15,
    width: 40,
    zIndex: 5000,
    backgroundColor: '#18181B',
    borderRadius: 20,
    paddingVertical: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 12,
  },
  creationMenuItem: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creationMenuAaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  creationMenuDivider: {
    width: 20,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    marginVertical: 1,
  },

  // Classic Polaroid Framing Styles (#FAF8F5 Creamy Card Stock)
  polaroidCard: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FAF8F5', // Authentic creamy off-white card stock
    borderRadius: 8,
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 0,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    shadowColor: '#1E293B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
    position: 'relative',
  },
  polaroidMediaWindow: {
    flex: 1,
    width: '100%',
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#E4E4E7',
    position: 'relative',
  },
  polaroidChin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  chinAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E4E4E7',
  },
  chinTextContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  polaroidCaptionText: {
    fontSize: 10.5,
    color: '#1E293B',
    letterSpacing: -0.2,
  },
  chinAuthorName: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#1E293B',
    fontFamily: Platform.OS === 'ios' ? 'Marker Felt' : undefined,
  },
  chinCaption: {
    fontSize: 10,
    fontWeight: '500',
    color: '#475569',
    fontFamily: Platform.OS === 'ios' ? 'Marker Felt' : undefined,
  },
  galleryCard: {
    width: '100%',
    height: '100%',
    backgroundColor: '#18181B',
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 5,
  },

  // Multi-Photo Stack Deck Styles (Stacked Photos by Particular Account)
  stackOuterWrap: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'visible',
  },
  stackUnderlayCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    shadowColor: '#1E293B',
    shadowOffset: { width: -3, height: 5 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 3,
  },
  stackSecondCard: {
    transform: [
      { translateX: -18 },
      { translateY: -14 },
      { rotate: '-11deg' },
    ],
    zIndex: 1,
  },
  stackThirdCard: {
    transform: [
      { translateX: 14 },
      { translateY: -10 },
      { rotate: '8deg' },
    ],
    zIndex: 0,
  },
  stackFrontCard: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#18181B',
    position: 'relative',
    zIndex: 2,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.6)',
    shadowColor: '#1E293B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 5,
  },
  stackImage: {
    width: '100%',
    height: '100%',
  },
  stackPill: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: 26,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 5,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    maxWidth: '92%',
    zIndex: 10,
  },
  stackPillAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E4E4E7',
    overflow: 'hidden',
  },
  stackPillInitialsBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#84CC16', // Vibrant lime green as in reference screenshot
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackPillInitialsText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1A2E05',
    letterSpacing: -0.2,
  },
  stackPillTextCol: {
    flexShrink: 1,
    justifyContent: 'center',
  },
  stackPillAuthorName: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#71717A',
  },
  stackPillCaption: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#18181B',
  },
  stackCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
    paddingHorizontal: 8.5,
    paddingVertical: 4.5,
    borderRadius: 12,
    marginLeft: 2,
  },
  stackCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  photoContainer: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#F4F4F5',
    position: 'relative',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },

  // 10s Video Reel Card Styles
  reelMotionCard: {
    width: '100%',
    height: '100%',
    backgroundColor: '#09090B',
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 5,
  },
  reelFilmFrame: {
    width: '100%',
    height: '100%',
    borderRadius: 18,
    overflow: 'hidden',
  },
  sprocketRowHero: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  sprocketHoleHero: {
    width: 6,
    height: 3,
    borderRadius: 1,
    backgroundColor: '#FAF9F6',
  },
  reelVideoWrapper: {
    width: '100%',
    height: '100%',
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#09090B',
  },
  reelVideoFallback: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  reelTapPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  reelTapText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '600',
  },

  // Micro Spark Pill (Anchored to lower right corner of card)
  canvasSparkBtn: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 3,
    zIndex: 30,
  },
  canvasSparkBtnActive: {
    backgroundColor: '#8B5CF6',
    borderColor: '#7C3AED',
  },
  canvasSparkBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#27272A',
  },
  canvasSparkBtnTextActive: {
    color: '#FFFFFF',
  },

  // Stickers on Canvas
  guideHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F2ECE1',
    borderWidth: 1,
    borderColor: '#E5DCCB',
  },
  guideHeaderText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#18181B',
    letterSpacing: 0.2,
  },
  guideBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 24, 27, 0.34)',
    justifyContent: 'flex-end',
  },
  guideSheet: {
    backgroundColor: '#FCF8F0',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: '#E7E0D2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 18,
  },
  guideHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D6CEC0',
    marginBottom: 14,
  },
  guideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  guideTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.3,
  },
  guideSubtitle: {
    fontSize: 12.5,
    color: '#78716C',
    marginTop: 1,
  },
  guideCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F2ECE1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideTipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 9,
  },
  guideTipIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideTipBody: {
    flex: 1,
  },
  guideTipTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#18181B',
  },
  guideTipDesc: {
    fontSize: 12.5,
    color: '#57534E',
    marginTop: 1,
    lineHeight: 17,
  },
  guideGotItBtn: {
    marginTop: 14,
    backgroundColor: '#18181B',
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideGotItText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  starterSignCard: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  starterMarkerBar: {
    position: 'absolute',
    top: '39%',
    width: '92%',
    height: 62,
    borderRadius: 20,
    backgroundColor: 'rgba(250, 204, 21, 0.58)',
    transform: [{ rotate: '-3.5deg' }],
  },
  starterSignTitle: {
    fontFamily: 'PermanentMarker_400Regular',
    fontSize: 96,
    lineHeight: 108,
    color: '#18181B',
    textAlign: 'center',
    transform: [{ rotate: '-3deg' }],
  },
  starterSignSub: {
    fontFamily: 'Caveat_700Bold',
    fontSize: 38,
    color: '#57534E',
    textAlign: 'center',
    marginTop: 10,
  },
  stickerCard: {
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerImageCard: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerImageFill: {
    width: '100%',
    height: '100%',
  },
  stickerEmojiText: {
    fontSize: 44,
  },

  // Fanned Stack Card & Expanded Deck Styles
  expandedHeaderOverlay: {
    position: 'absolute',
    top: -56,
    left: -20,
    right: -20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 100,
  },
  expandedStackTitlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(24, 24, 27, 0.90)',
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.4)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  expandedStackTitleText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#A78BFA',
    letterSpacing: 0.5,
  },
  expandedDividerDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
  },
  expandedStackHintText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#E4E4E7',
  },
  expandedDoneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#7C3AED',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  expandedDoneButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  expandedCardsContainer: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'visible',
  },
  fannedCardContainer: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#18181B',
  },
  fannedCardImage: {
    width: '100%',
    height: '100%',
  },
  fannedVideoBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fannedQuickUnstackBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(24, 24, 27, 0.85)',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  fannedQuickUnstackText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  fannedCardBottomPill: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  fannedCardCaption: {
    fontSize: 12,
    fontWeight: '700',
    color: '#18181B',
  },
  fannedDragHint: {
    fontSize: 10,
    fontWeight: '600',
    color: '#7C3AED',
    marginTop: 2,
  },

  // Interactive Corner Bracket HUD
  hudOverlay: {
    ...StyleSheet.absoluteFill,
    overflow: 'visible',
    zIndex: 1000,
  },
  hudBoundingGuide: {
    ...StyleSheet.absoluteFill,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(139, 92, 246, 0.55)',
    borderStyle: 'dashed',
  },
  cornerBracket: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderColor: '#7C3AED',
  },
  bracketTopLeft: {
    top: -5,
    left: -5,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 6,
  },
  bracketTopRight: {
    top: -5,
    right: -5,
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: 6,
  },
  bracketBottomLeft: {
    bottom: -5,
    left: -5,
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: 6,
  },
  tactileGrabHandle: {
    position: 'absolute',
    bottom: -24,
    right: -24,
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1200,
  },
  grabHandleInner: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.55,
    shadowRadius: 8,
    elevation: 10,
  },
  grabCornerBracketIcon: {
    width: 14,
    height: 14,
    borderRightWidth: 3,
    borderBottomWidth: 3,
    borderColor: '#FFFFFF',
    borderBottomRightRadius: 3,
  },
  editingActionsRow: {
    position: 'absolute',
    top: -46,
    left: -80,
    right: -80,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    zIndex: 1100,
  },
  editingPinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(24, 24, 27, 0.94)',
    paddingVertical: 5.5,
    paddingHorizontal: 10,
    borderRadius: 20,
    gap: 4.5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 5,
  },
  editingPinPillActive: {
    backgroundColor: '#D97706',
    borderColor: '#F59E0B',
  },
  editingPinPillText: {
    color: '#E2E8F0',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  editingPinPillTextActive: {
    color: '#FFFFFF',
  },
  editingDeletePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    paddingVertical: 5.5,
    paddingHorizontal: 10,
    borderRadius: 20,
    gap: 4.5,
    borderWidth: 1,
    borderColor: '#EF4444',
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 5,
  },
  editingDeletePillText: {
    color: '#EF4444',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  editingDonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#7C3AED',
    paddingVertical: 5.5,
    paddingHorizontal: 12,
    borderRadius: 20,
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
  editingDonePillText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  editingLiveHudChip: {
    position: 'absolute',
    bottom: -36,
    left: 2,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(24, 24, 27, 0.94)',
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 18,
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 5,
    zIndex: 1100,
  },
  editingLiveHudText: {
    color: '#F4F4F5',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  editingSnapDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34D399',
  },
  editingCanvasBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    zIndex: 2500,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
  },

  // Anti-Griefing Warning Toast Banner Styles
  warningToastWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  warningToastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 158, 11, 0.55)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 10,
    maxWidth: 420,
    width: '100%',
  },
  warningToastIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  warningToastTextCol: {
    flex: 1,
  },
  warningToastTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  warningToastBody: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F8FAFC',
    lineHeight: 17,
  },

  // Fresh Drop Aura, Spotlight Badge, and Floating Radar Jump Pill
  freshDropAura: {
    position: 'absolute',
    top: -8,
    left: -8,
    right: -8,
    bottom: -8,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(251, 191, 36, 0.75)',
    backgroundColor: 'rgba(245, 158, 11, 0.05)',
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 24,
    elevation: 10,
    zIndex: 1,
  },
  freshDropBadge: {
    position: 'absolute',
    top: -15,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D97706',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 16,
    gap: 5,
    zIndex: 1500,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 12,
    borderWidth: 1.5,
    borderColor: '#FEF3C7',
  },
  freshDropBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },

  // Text Bubble Canvas Item Styles
  textBubbleCardBase: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    minWidth: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBubbleSpeechCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 4,
  },
  textBubbleDymoCard: {
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    paddingVertical: 8,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  textBubblePostitCard: {
    borderRadius: 2,
    paddingVertical: 18,
    paddingHorizontal: 16,
    minHeight: 120,
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 5,
  },
  textBubbleGlowCard: {
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 16,
    elevation: 8,
  },
  textBubbleModernCard: {
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  textBubbleTypewriterCard: {
    borderRadius: 3,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderLeftWidth: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  textBubbleCardContent: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  speechBubbleTail: {
    position: 'absolute',
    bottom: -10,
    left: 20,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  postitPin: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postitPinHead: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FEF2F2',
  },
  ruledLine: {
    position: 'absolute',
    left: 14,
    right: 14,
    height: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
  },

  // Floating Bottom Navigation Dock
  bottomBlock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 90,
  },
});

export default QuadFeedScreen;
