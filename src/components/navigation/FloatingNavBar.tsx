import React, { useState, useEffect } from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Platform, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Layers, BookOpen, User, Calendar } from 'lucide-react-native';

export type NavTabKey = 'deck' | 'feed' | 'snap' | 'inbox' | 'profile';

export interface FloatingNavBarProps {
  activeTab?: NavTabKey;
  hasUnreadSparks?: boolean;
  onTabChange?: (tab: NavTabKey) => void;
  onSnapAction?: () => void;
  userAvatarUri?: string;
  statusTag?: string | null;
  onStatusTagPress?: () => void;
  activeMode?: 'dare' | 'confession'; // Accepted for backward compatibility, ignored for styling
}

export const FloatingNavBar: React.FC<FloatingNavBarProps> = ({
  activeTab = 'deck',
  hasUnreadSparks = true,
  onTabChange,
  userAvatarUri,
}) => {
  const [current, setCurrent] = useState<NavTabKey>(activeTab);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    setCurrent(activeTab);
  }, [activeTab]);

  const handleTabPress = (tab: NavTabKey) => {
    setCurrent(tab);
    onTabChange?.(tab);
  };

  // Dynamic bottom positioning: safeArea.bottom || 16
  const bottomPosition = insets.bottom > 0 ? insets.bottom + 8 : 16;

  return (
    <View
      style={[styles.outerWrapper, { bottom: bottomPosition }]}
      pointerEvents="box-none"
    >
      {/* Ambient gradient fade so content scrolls smoothly under dock without harsh collision */}
      <LinearGradient
        colors={['transparent', 'rgba(255, 255, 255, 0.6)', 'rgba(255, 255, 255, 0.98)']}
        locations={[0, 0.38, 1]}
        pointerEvents="none"
        style={styles.ambientScrimFade}
      />

      {/* Floating White Pill Capsule */}
      <View style={styles.capsule}>
        {/* Slot 1: Sparks / Deck */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('deck')}
          style={[
            styles.slotItem,
            current === 'deck' ? styles.slotItemActive : styles.slotItemInactive,
          ]}
          accessibilityLabel="Sparks Deck"
        >
          <Layers
            size={20}
            color={current === 'deck' ? '#FFFFFF' : '#6B7280'}
            strokeWidth={2.2}
          />
        </TouchableOpacity>

        {/* Slot 2: Scrapbook (BookOpen) */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('feed')}
          style={[
            styles.slotItem,
            current === 'feed' ? styles.slotItemActive : styles.slotItemInactive,
          ]}
          accessibilityLabel="Scrapbook"
        >
          <BookOpen
            size={20}
            color={current === 'feed' ? '#FFFFFF' : '#6B7280'}
            strokeWidth={2.2}
          />
        </TouchableOpacity>

        {/* Slot 3: Memory Calendar */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('inbox')}
          style={[
            styles.slotItem,
            current === 'inbox' ? styles.slotItemActive : styles.slotItemInactive,
          ]}
          accessibilityLabel="Memory Calendar"
        >
          <View style={styles.inboxIconWrapper}>
            <Calendar
              size={20}
              color={current === 'inbox' ? '#FFFFFF' : '#6B7280'}
              strokeWidth={2.2}
            />
            {hasUnreadSparks && <View style={styles.unreadDot} />}
          </View>
        </TouchableOpacity>

        {/* Slot 4: Profile (User / Avatar) */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleTabPress('profile')}
          style={[
            styles.slotItem,
            current === 'profile' ? styles.slotItemActive : styles.slotItemInactive,
          ]}
          accessibilityLabel="Profile"
        >
          {userAvatarUri ? (
            <Image
              source={{ uri: userAvatarUri }}
              style={[
                styles.profileAvatar,
                current === 'profile' && styles.profileAvatarActive,
              ]}
            />
          ) : (
            <User
              size={20}
              color={current === 'profile' ? '#FFFFFF' : '#6B7280'}
              strokeWidth={2.2}
            />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 999,
  },
  ambientScrimFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -20,
    height: 110,
    zIndex: -1,
  },
  capsule: {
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

