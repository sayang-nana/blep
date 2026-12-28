import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Animated, View, TouchableOpacity, StyleSheet, Platform, Image } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Layers, BookOpen, User, Calendar } from 'lucide-react-native';
import { safeHaptics } from '../../utils/haptics';

const TAB_ORDER: NavTabKey[] = ['deck', 'feed', 'inbox', 'profile'];
const SLOT_SIZE = 44;
const SLOT_GAP = 6;
const SLOT_STEP = SLOT_SIZE + SLOT_GAP;

export type NavTabKey = 'deck' | 'feed' | 'snap' | 'inbox' | 'profile';

export interface FloatingNavBarProps {
  activeTab?: NavTabKey;
  hasUnreadSparks?: boolean;
  onTabChange?: (tab: NavTabKey) => void;
  onSwipeTab?: (direction: 'left' | 'right') => void;
  onSnapAction?: () => void;
  userAvatarUri?: string;
  statusTag?: string | null;
  onStatusTagPress?: () => void;
  activeMode?: 'dare' | 'confession'; // Accepted for backward compatibility, ignored for styling
}

export const FloatingNavBar: React.FC<FloatingNavBarProps> = React.memo(({
  activeTab = 'deck',
  hasUnreadSparks = true,
  onTabChange,
  onSwipeTab,
  userAvatarUri,
}) => {
  const onSwipeTabRef = useRef(onSwipeTab);
  onSwipeTabRef.current = onSwipeTab;

  const pillPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-12, 12])
        .failOffsetY([-28, 28])
        .onEnd((e) => {
          if (e.translationX < -20 || e.velocityX < -200) {
            onSwipeTabRef.current?.('left');
          } else if (e.translationX > 20 || e.velocityX > 200) {
            onSwipeTabRef.current?.('right');
          }
        }),
    []
  );
  const [current, setCurrent] = useState<NavTabKey>(activeTab);
  const insets = useSafeAreaInsets();

  const initialIdx = Math.max(0, TAB_ORDER.indexOf(activeTab));
  const pillX = useRef(new Animated.Value(initialIdx * SLOT_STEP)).current;

  useEffect(() => {
    setCurrent(activeTab);
    const idx = Math.max(0, TAB_ORDER.indexOf(activeTab));
    Animated.spring(pillX, {
      toValue: idx * SLOT_STEP,
      damping: 20,
      stiffness: 290,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [activeTab, pillX]);

  const handleTabPress = (tab: NavTabKey) => {
    safeHaptics.impactLight();
    setCurrent(tab);
    onTabChange?.(tab);
  };

  const highlightedTab = current;

  // Dynamic bottom positioning: safeArea.bottom || 16
  const bottomPosition = insets.bottom > 0 ? insets.bottom + 8 : 16;

  return (
    <View
      style={[styles.outerWrapper, { bottom: bottomPosition }]}
      pointerEvents="box-none"
    >
      {/* Floating White Pill Capsule (tap or swipe left/right across the pill) */}
      <GestureDetector gesture={pillPanGesture}>
        <View collapsable={false} style={styles.capsule}>
        {/* Animated Sliding Active Pill Indicator */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingIndicator,
            { transform: [{ translateX: pillX }] },
          ]}
        />

        {/* Slot 1: Sparks / Deck */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('deck')}
          style={[styles.slotItem, styles.slotItemInactive]}
          accessibilityLabel="Sparks Deck"
        >
          <Layers
            size={20}
            color={highlightedTab === 'deck' ? '#FFFFFF' : '#6B7280'}
            strokeWidth={2.2}
          />
        </TouchableOpacity>

        {/* Slot 2: Scrapbook (BookOpen) */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('feed')}
          style={[styles.slotItem, styles.slotItemInactive]}
          accessibilityLabel="Scrapbook"
        >
          <BookOpen
            size={20}
            color={highlightedTab === 'feed' ? '#FFFFFF' : '#6B7280'}
            strokeWidth={2.2}
          />
        </TouchableOpacity>

        {/* Slot 3: Memory Calendar */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('inbox')}
          style={[styles.slotItem, styles.slotItemInactive]}
          accessibilityLabel="Memory Calendar"
        >
          <View style={styles.inboxIconWrapper}>
            <Calendar
              size={20}
              color={highlightedTab === 'inbox' ? '#FFFFFF' : '#6B7280'}
              strokeWidth={2.2}
            />
            {hasUnreadSparks && <View style={styles.unreadDot} />}
          </View>
        </TouchableOpacity>

        {/* Slot 4: Profile (User / Avatar) */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('profile')}
          style={[styles.slotItem, styles.slotItemInactive]}
          accessibilityLabel="Profile"
        >
          {userAvatarUri ? (
            <Image
              source={{ uri: userAvatarUri }}
              style={[
                styles.profileAvatar,
                highlightedTab === 'profile' && styles.profileAvatarActive,
              ]}
            />
          ) : (
            <User
              size={20}
              color={highlightedTab === 'profile' ? '#FFFFFF' : '#6B7280'}
              strokeWidth={2.2}
            />
          )}
        </TouchableOpacity>
        </View>
      </GestureDetector>
    </View>
  );
});

const styles = StyleSheet.create({
  outerWrapper: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1300,
    ...Platform.select({
      android: {
        elevation: 14,
      },
    }),
  },
  capsule: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF', // Permanently pure bright white
    borderRadius: 36,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.12,
        shadowRadius: 18,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  slidingIndicator: {
    position: 'absolute',
    left: 8,
    top: 6,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#111111',
  },
  slotItem: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotItemInactive: {
    backgroundColor: 'transparent',
  },
  slotItemActive: {
    backgroundColor: '#121212', // Solid deep black circular bubble
  },
  profileAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  profileAvatarActive: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  inboxIconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: -4,
    right: 0,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#6366F1', // Vibrant violet/blue indicator dot
  },
});

