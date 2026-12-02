import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  Image,
  TouchableOpacity,
  StyleSheet,
  Platform,
  StatusBar,
  FlatList,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, MapPin, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { QuadPost } from '../../types/quad';
import { WashiTape } from './WashiTape';

interface InstantPrintInspectorProps {
  visible: boolean;
  posts: QuadPost[];
  currentIndex: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onToggleReaction: (postId: string, reactionKey: 'fire' | 'zap' | 'coffee') => void;
  onToggleSpark: (postId: string) => void;
}

const COMPLIMENT_PROMPTS = [
  { id: 'p1', emoji: '✨', text: 'Cleanest aesthetic on campus' },
  { id: 'p2', emoji: '🚀', text: 'Carrying the whole project' },
  { id: 'p3', emoji: '💫', text: 'Secret library crush' },
];

interface PolaroidCardItemProps {
  item: QuadPost;
  index: number;
  totalPosts: number;
  screenWidth: number;
  screenHeight: number;
  isSparked: boolean;
  isPickerOpen: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
  onSelectPrompt: (promptText: string) => void;
  onToggleReaction: (postId: string, reactionKey: 'fire' | 'zap' | 'coffee') => void;
  onZoom: (imageUrl: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onDismissBackdrop: () => void;
}

const PolaroidCardItem: React.FC<PolaroidCardItemProps> = ({
  item,
  index,
  totalPosts,
  screenWidth,
  screenHeight,
  isSparked,
  isPickerOpen,
  onOpenPicker,
  onClosePicker,
  onSelectPrompt,
  onToggleReaction,
  onZoom,
  onPrev,
  onNext,
  onDismissBackdrop,
}) => {
  const activeTapeColor = item.tapeColor || '#FEF08A';
  const authorNameStr = item.authorName || item.author || 'Someone';
  const firstName = authorNameStr.split(' ')[0] || 'them';
  const dateStamp = item.dateStamp || item.timestamp || 'TODAY · 2:15 AM';

  const canGoPrev = index > 0;
  const canGoNext = index < totalPosts - 1;

  // Local sticker bounce animations
  const fireScale = useSharedValue(1);
  const fireRotate = useSharedValue(-2);
  const zapScale = useSharedValue(1);
  const zapRotate = useSharedValue(3);
  const coffeeScale = useSharedValue(1);
  const coffeeRotate = useSharedValue(-1);
  const sparkScale = useSharedValue(1);

  const fireAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: fireScale.value }, { rotate: `${fireRotate.value}deg` }] as any,
  }));
  const zapAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: zapScale.value }, { rotate: `${zapRotate.value}deg` }] as any,
  }));
  const coffeeAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: coffeeScale.value }, { rotate: `${coffeeRotate.value}deg` }] as any,
  }));
  const sparkAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sparkScale.value }] as any,
  }));

  const handleReactionPress = (key: 'fire' | 'zap' | 'coffee') => {
    const scaleRef = key === 'fire' ? fireScale : key === 'zap' ? zapScale : coffeeScale;
    const rotateRef = key === 'fire' ? fireRotate : key === 'zap' ? zapRotate : coffeeRotate;
    const baseRot = key === 'fire' ? -2 : key === 'zap' ? 3 : -1;

    scaleRef.value = withSequence(
      withTiming(1.22, { duration: 90 }),
      withSpring(1, { damping: 10, stiffness: 280 })
    );
    rotateRef.value = withSequence(
      withTiming(baseRot + (Math.random() > 0.5 ? 6 : -6), { duration: 110 }),
      withSpring(baseRot, { damping: 12, stiffness: 220 })
    );

    onToggleReaction(item.id, key);
  };

  return (
    <View style={[styles.pageContainer, { width: screenWidth }]}>
      {/* Click outside card to dismiss inspector backdrop */}
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        activeOpacity={1}
        onPress={onDismissBackdrop}
        accessibilityLabel="Close inspector backdrop"
      />

      {/* Tactile Polaroid Card Frame */}
      <View style={styles.instantPrintShadowChassis}>
        <View style={styles.instantPrintFrame}>
          {/* Centered Washi Tape Strip matching selected post's tapeColor */}
          <WashiTape
            color={activeTapeColor}
            width={70}
            top={-12}
            rotation={-1.5}
            opacity={0.88}
          />

          {/* Photo Container: Centered Horizontally */}
          <View style={styles.photoContainer}>
            <TouchableOpacity
              activeOpacity={0.96}
              onPress={() => onZoom(item.imageUrl || item.image || '')}
              style={styles.photoImageArea}
            >
              <Image
                source={{ uri: item.imageUrl || item.image }}
                style={styles.photoImage}
                resizeMode="cover"
              />

              {/* Analog Ink Location Stamp (Top-Left) */}
              <View style={styles.photoLocationStamp}>
                <MapPin size={10} color="#FFFFFF" />
                <Text style={styles.photoLocationStampText}>{item.locationTag}</Text>
              </View>
            </TouchableOpacity>

            {/* Circular Left Arrow Button: Disabled/hidden on first card (index 0) */}
            {canGoPrev && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  onPrev();
                }}
                style={[styles.photoNavCircleBtn, styles.photoNavCircleLeft]}
                accessibilityLabel="Previous campus snap"
              >
                <ChevronLeft size={18} color="#1C1917" strokeWidth={2.6} />
              </TouchableOpacity>
            )}

            {/* Circular Right Arrow Button: Disabled/hidden on last card (index totalPosts - 1) */}
            {canGoNext && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  onNext();
                }}
                style={[styles.photoNavCircleBtn, styles.photoNavCircleRight]}
                accessibilityLabel="Next campus snap"
              >
                <ChevronRight size={18} color="#1C1917" strokeWidth={2.6} />
              </TouchableOpacity>
            )}
          </View>

          {/* Bottom White Chin */}
          <View style={styles.bottomWhiteChin}>
            {/* Poster Row: Avatar, Name & Location */}
            <View style={styles.posterRow}>
              <Image source={{ uri: item.authorAvatar }} style={styles.posterAvatar} />
              <View style={styles.posterMeta}>
                <Text style={styles.posterName} numberOfLines={1}>
                  {item.authorName} <Text style={styles.posterDept}>· {item.authorDept}</Text>
                </Text>
                <Text style={styles.locationSubText}>
                  {item.locationTag} · {item.timestamp}
                </Text>
              </View>
              {/* Faded Ink Timestamp on the right */}
              <Text style={styles.fadedInkTimestamp}>{dateStamp}</Text>
            </View>

            {/* Caption in its own clean block */}
            <View style={styles.captionBlock}>
              <Text style={styles.handwrittenCaption}>{item.caption}</Text>
            </View>

            {/* Reaction Stickers Row & Bottom Chin Swipe Controls */}
            <View style={styles.stickerRow}>
              {/* Sticker 1: 🔥 Fire (-2deg) */}
              <Animated.View style={fireAnimatedStyle}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleReactionPress('fire')}
                  style={[
                    styles.tactileSticker,
                    styles.stickerFire,
                    item.userReactions?.fire && styles.stickerActiveGlow,
                  ]}
                >
                  <Text style={styles.stickerEmoji}>🔥</Text>
                  <Text style={styles.stickerCount}>{item.reactions?.fire ?? 0}</Text>
                  <View style={styles.stickerFoldCorner} />
                </TouchableOpacity>
              </Animated.View>

              {/* Sticker 2: ⚡ Zap (3deg) */}
              <Animated.View style={zapAnimatedStyle}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleReactionPress('zap')}
                  style={[
                    styles.tactileSticker,
                    styles.stickerZap,
                    item.userReactions?.zap && styles.stickerActiveGlow,
                  ]}
                >
                  <Text style={styles.stickerEmoji}>⚡</Text>
                  <Text style={styles.stickerCount}>{item.reactions?.zap ?? 0}</Text>
                  <View style={styles.stickerFoldCorner} />
                </TouchableOpacity>
              </Animated.View>

              {/* Sticker 3: ☕ Coffee (-1deg) */}
              <Animated.View style={coffeeAnimatedStyle}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleReactionPress('coffee')}
                  style={[
                    styles.tactileSticker,
                    styles.stickerCoffee,
                    item.userReactions?.coffee && styles.stickerActiveGlow,
                  ]}
                >
                  <Text style={styles.stickerEmoji}>☕</Text>
                  <Text style={styles.stickerCount}>{item.reactions?.coffee ?? 0}</Text>
                  <View style={styles.stickerFoldCorner} />
                </TouchableOpacity>
              </Animated.View>

              {/* Docked mini chevrons next to Swipe hint */}
              <View style={styles.swipeHintContainer}>
                {canGoPrev && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={onPrev}
                    style={styles.chinArrowBtn}
                    accessibilityLabel="Previous snap"
                  >
                    <ChevronLeft size={11} color="#52525B" strokeWidth={2.6} />
                  </TouchableOpacity>
                )}
                <Text style={styles.swipeHintText}>Swipe</Text>
                {canGoNext && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={onNext}
                    style={styles.chinArrowBtn}
                    accessibilityLabel="Next snap"
                  >
                    <ChevronRight size={11} color="#52525B" strokeWidth={2.6} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Row 2: Full-width Lavender Button: "✦ Send Spark to [Name]" */}
            <Animated.View style={[styles.fullWidthActionWrap, sparkAnimatedStyle]}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  sparkScale.value = withSequence(
                    withTiming(1.08, { duration: 90 }),
                    withSpring(1, { damping: 12, stiffness: 240 })
                  );
                  onOpenPicker();
                }}
                style={[
                  styles.lavenderFullButton,
                  isSparked && styles.lavenderFullButtonActive,
                ]}
              >
                <Sparkles
                  size={14}
                  color={isSparked ? '#FFFFFF' : '#6D28D9'}
                  strokeWidth={2.4}
                />
                <Text
                  style={[
                    styles.lavenderFullButtonText,
                    isSparked && styles.lavenderFullButtonTextActive,
                  ]}
                >
                  {isSparked
                    ? `Sparked ${firstName} ✨`
                    : `✦ Send Spark to ${firstName}`}
                </Text>
              </TouchableOpacity>
            </Animated.View>
          </View>

          {/* Lightweight Mini-Picker Sheet: 3 Positive Compliment Prompts */}
          {isPickerOpen && (
            <View style={styles.miniPickerOverlay}>
              <View style={styles.miniPickerHeader}>
                <View style={styles.miniPickerTitleRow}>
                  <Sparkles size={14} color="#7C3AED" strokeWidth={2.4} />
                  <Text style={styles.miniPickerTitle}>Send Spark to {firstName}</Text>
                </View>
                <TouchableOpacity
                  onPress={onClosePicker}
                  style={styles.miniPickerClose}
                  accessibilityLabel="Close compliment picker"
                >
                  <X size={14} color="#71717A" strokeWidth={2.4} />
                </TouchableOpacity>
              </View>
              <Text style={styles.miniPickerSubtitle}>
                Pick an anonymous compliment:
              </Text>

              <View style={styles.promptList}>
                {COMPLIMENT_PROMPTS.map((prompt) => (
                  <TouchableOpacity
                    key={prompt.id}
                    activeOpacity={0.78}
                    onPress={() => onSelectPrompt(prompt.text)}
                    style={styles.promptBtn}
                  >
                    <Text style={styles.promptEmoji}>{prompt.emoji}</Text>
                    <Text style={styles.promptText}>{prompt.text}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

export const InstantPrintInspector: React.FC<InstantPrintInspectorProps> = ({
  visible,
  posts,
  currentIndex,
  onIndexChange,
  onClose,
  onToggleReaction,
  onToggleSpark,
}) => {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const flatListRef = useRef<FlatList<QuadPost>>(null);

  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [activePickerPostId, setActivePickerPostId] = useState<string | null>(null);
  const [sparkedPostIds, setSparkedPostIds] = useState<string[]>(() =>
    posts.filter((p) => p.sparked).map((p) => p.id)
  );
  const [sparkToast, setSparkToast] = useState<string | null>(null);

  // Sync initial or external index changes into FlatList
  useEffect(() => {
    if (visible && flatListRef.current && currentIndex >= 0 && currentIndex < posts.length) {
      setTimeout(() => {
        flatListRef.current?.scrollToIndex({ index: currentIndex, animated: false });
      }, 40);
    }
  }, [visible]);

  // Keep sparkedPostIds synchronized with posts data
  useEffect(() => {
    setSparkedPostIds(posts.filter((p) => p.sparked).map((p) => p.id));
  }, [posts]);

  // Reset open sheets when modal closes
  useEffect(() => {
    if (!visible) {
      setZoomedImageUrl(null);
      setActivePickerPostId(null);
      setSparkToast(null);
    }
  }, [visible]);

  // Programmatic circular arrow navigation
  const handleNextPost = (fromIndex: number) => {
    if (fromIndex < posts.length - 1) {
      const nextIdx = fromIndex + 1;
      flatListRef.current?.scrollToIndex({ index: nextIdx, animated: true });
      onIndexChange(nextIdx);
      setActivePickerPostId(null);
    }
  };

  const handlePrevPost = (fromIndex: number) => {
    if (fromIndex > 0) {
      const prevIdx = fromIndex - 1;
      flatListRef.current?.scrollToIndex({ index: prevIdx, animated: true });
      onIndexChange(prevIdx);
      setActivePickerPostId(null);
    }
  };

  const handleSelectPrompt = (postId: string, promptText: string) => {
    setActivePickerPostId(null);
    if (!sparkedPostIds.includes(postId)) {
      setSparkedPostIds((prev) => [...prev, postId]);
    }
    onToggleSpark(postId);
    setSparkToast('Spark sent anonymously! ✨');
    setTimeout(() => setSparkToast(null), 4000);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (zoomedImageUrl) {
          setZoomedImageUrl(null);
        } else if (activePickerPostId) {
          setActivePickerPostId(null);
        } else {
          onClose();
        }
      }}
    >
      <StatusBar
        barStyle="light-content"
        {...({ backgroundColor: zoomedImageUrl ? '#000000' : 'rgba(18, 17, 20, 0.95)' } as any)}
      />

      <View style={[styles.backdrop, zoomedImageUrl !== null && styles.backdropZoomed]}>
        {/* Minimalist Translucent Circular '✕' Button (Top-Right) */}
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => {
            if (zoomedImageUrl) {
              setZoomedImageUrl(null);
            } else if (activePickerPostId) {
              setActivePickerPostId(null);
            } else {
              onClose();
            }
          }}
          style={[styles.closeCircleBtn, { top: Math.max(insets.top + 14, 20) }]}
          accessibilityLabel="Close inspector"
        >
          <X size={18} color="#FFFFFF" strokeWidth={2.4} />
        </TouchableOpacity>

        {/* Fullscreen Zoom Stage */}
        {zoomedImageUrl ? (
          <TouchableOpacity
            style={styles.fullscreenZoomContainer}
            activeOpacity={1}
            onPress={() => setZoomedImageUrl(null)}
          >
            <Image
              source={{ uri: zoomedImageUrl }}
              style={styles.fullscreenImage}
              resizeMode="contain"
            />
            {/* Tap to dismiss hint */}
            <View style={styles.zoomHintBadge}>
              <Text style={styles.zoomHintText}>Tap anywhere to exit fullscreen</Text>
            </View>
          </TouchableOpacity>
        ) : (
          /* Native Paging FlatList (Guarantees 60fps Native Swiping Without Touch Collisions) */
          <FlatList
            ref={flatListRef}
            data={posts}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={Math.min(Math.max(0, currentIndex), posts.length - 1)}
            getItemLayout={(_, index) => ({
              length: screenWidth,
              offset: screenWidth * index,
              index,
            })}
            onMomentumScrollEnd={(e) => {
              const newIndex = Math.round(e.nativeEvent.contentOffset.x / screenWidth);
              if (newIndex >= 0 && newIndex < posts.length && newIndex !== currentIndex) {
                onIndexChange(newIndex);
                setActivePickerPostId(null);
              }
            }}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) => (
              <PolaroidCardItem
                item={item}
                index={index}
                totalPosts={posts.length}
                screenWidth={screenWidth}
                screenHeight={screenHeight}
                isSparked={sparkedPostIds.includes(item.id) || !!item.sparked}
                isPickerOpen={activePickerPostId === item.id}
                onOpenPicker={() => setActivePickerPostId(item.id)}
                onClosePicker={() => setActivePickerPostId(null)}
                onSelectPrompt={(promptText) => handleSelectPrompt(item.id, promptText)}
                onToggleReaction={onToggleReaction}
                onZoom={(imageUrl) => setZoomedImageUrl(imageUrl)}
                onPrev={() => handlePrevPost(index)}
                onNext={() => handleNextPost(index)}
                onDismissBackdrop={() => {
                  if (activePickerPostId) {
                    setActivePickerPostId(null);
                  } else {
                    onClose();
                  }
                }}
              />
            )}
            style={styles.flatList}
            contentContainerStyle={styles.flatListContent}
            onScrollToIndexFailed={(info) => {
              setTimeout(() => {
                flatListRef.current?.scrollToIndex({ index: info.index, animated: false });
              }, 50);
            }}
          />
        )}

        {/* Global Toast Notification */}
        {sparkToast && (
          <View style={styles.toastBannerContainer} pointerEvents="none">
            <View style={styles.toastBanner}>
              <Sparkles size={15} color="#34D399" />
              <Text style={styles.toastBannerText}>{sparkToast}</Text>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdropZoomed: {
    backgroundColor: '#000000',
  },
  // Minimalist Translucent Circular '✕' Button
  closeCircleBtn: {
    position: 'absolute',
    right: 20,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    zIndex: 99,
  },
  flatList: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  flatListContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Each Page Item inside Horizontal FlatList
  pageContainer: {
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    position: 'relative',
  },
  // Authentic Physical Instant Photo Print Chassis
  instantPrintShadowChassis: {
    width: '100%',
    maxWidth: 380,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.42,
    shadowRadius: 26,
    elevation: 24,
    transform: [{ rotate: '-1.5deg' }],
    overflow: 'visible',
  },
  instantPrintFrame: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    paddingBottom: 20,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E7E5E4',
    maxHeight: 600,
    position: 'relative',
    overflow: 'visible', // Set to visible so top -12px Washi Tape is never sliced off
  },
  // Photo Container at top of print: Centered Horizontally, clean margins
  photoContainer: {
    width: '100%',
    alignSelf: 'center',
    aspectRatio: 16 / 10.5,
    maxHeight: 210,
    borderRadius: 16, // Rounded photo corners
    overflow: 'hidden', // overflow: 'hidden' strictly on inner photo wrapper
    backgroundColor: '#18181B',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  photoImageArea: {
    width: '100%',
    height: '100%',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  photoLocationStamp: {
    position: 'absolute',
    top: 9,
    left: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  photoLocationStampText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  // Visible, Elegant Circular Arrow Buttons on Card Photo Border
  photoNavCircleBtn: {
    position: 'absolute',
    top: '50%',
    marginTop: -18,
    width: 36, // w-9
    height: 36, // h-9
    borderRadius: 18, // rounded-full
    backgroundColor: 'rgba(255, 255, 255, 0.90)', // bg-white/90
    borderWidth: 1,
    borderColor: '#E7E5E4', // border-stone-200
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 4,
    elevation: 4,
    zIndex: 25,
  },
  photoNavCircleLeft: {
    left: 8,
  },
  photoNavCircleRight: {
    right: 8,
  },
  // Bottom White Chin
  bottomWhiteChin: {
    paddingTop: 12,
    paddingHorizontal: 4,
  },
  posterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  posterAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E4E4E7',
    borderWidth: 1,
    borderColor: '#E7E5E4',
  },
  posterMeta: {
    flex: 1,
  },
  posterName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  posterDept: {
    fontSize: 12,
    fontWeight: '600',
    color: '#71717A',
  },
  locationSubText: {
    fontSize: 10.5,
    color: '#A1A1AA',
    fontWeight: '500',
    marginTop: 1,
  },
  fadedInkTimestamp: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#A8A29E',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  captionBlock: {
    width: '100%',
    marginTop: 8,
    marginBottom: 8,
  },
  handwrittenCaption: {
    fontFamily: Platform.OS === 'ios' ? 'Snell Roundhand, Marker Felt, Georgia' : 'serif',
    fontSize: 16,
    fontStyle: 'italic',
    fontWeight: '700',
    color: '#1C1917',
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  stickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 4,
  },
  tactileSticker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 4,
    position: 'relative',
    overflow: 'hidden',
  },
  stickerFire: {
    backgroundColor: '#FFEDD5',
    borderColor: '#FDBA74',
  },
  stickerZap: {
    backgroundColor: '#FEF9C3',
    borderColor: '#FDE047',
  },
  stickerCoffee: {
    backgroundColor: '#F5F5F4',
    borderColor: '#D6D3D1',
  },
  stickerActiveGlow: {
    borderColor: '#EA580C',
    transform: [{ scale: 1.05 }],
  },
  stickerEmoji: {
    fontSize: 13,
  },
  stickerCount: {
    fontSize: 12,
    fontWeight: '800',
    color: '#27272A',
  },
  stickerFoldCorner: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 6,
    height: 6,
    borderBottomLeftRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  swipeHintContainer: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  swipeHintText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#71717A',
    letterSpacing: 0.3,
    paddingHorizontal: 2,
  },
  chinArrowBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F4F4F5',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidthActionWrap: {
    width: '100%',
    marginTop: 12,
  },
  lavenderFullButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EDE9FE',
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
    borderRadius: 9999,
    paddingVertical: 12,
    shadowColor: '#6D28D9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 5,
    elevation: 3,
  },
  lavenderFullButtonActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#6D28D9',
  },
  lavenderFullButtonText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: -0.1,
  },
  lavenderFullButtonTextActive: {
    color: '#FFFFFF',
  },
  miniPickerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    overflow: 'hidden',
    padding: 16,
    paddingTop: 14,
    justifyContent: 'space-between',
    zIndex: 80,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 10,
  },
  miniPickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  miniPickerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniPickerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#18181B',
  },
  miniPickerClose: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPickerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#71717A',
    marginTop: 4,
    marginBottom: 10,
  },
  promptList: {
    gap: 8,
    marginBottom: 4,
  },
  promptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FBF9F5',
    borderWidth: 1.5,
    borderColor: '#E7E5E4',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 10,
  },
  promptEmoji: {
    fontSize: 18,
  },
  promptText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#18181B',
  },
  toastBannerContainer: {
    position: 'absolute',
    bottom: 34,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#18181B',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#3F3F46',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 12,
  },
  toastBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  fullscreenZoomContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 80,
  },
  fullscreenImage: {
    width: '100%',
    height: '100%',
  },
  zoomHintBadge: {
    position: 'absolute',
    bottom: 30,
    alignSelf: 'center',
    backgroundColor: 'rgba(24, 24, 27, 0.75)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  zoomHintText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});
