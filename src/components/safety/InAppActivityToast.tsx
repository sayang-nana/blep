import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  PanResponder,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { safeHaptics } from '../../utils/haptics';

export interface InAppToastPayload {
  id: string;
  type: 'friend_request' | 'friend_accept' | 'friend_drop' | 'pebble_reaction' | 'pebble_comment' | 'quad_reaction' | 'quad_drop' | 'quad_stack';
  actorName: string;
  actorAvatar?: string;
  message: string;
  targetId?: string;
  actorId?: string;
  previewUri?: string;
}

interface InAppActivityToastProps {
  toast: InAppToastPayload | null;
  suppressed?: boolean;
  onPress: (toast: InAppToastPayload) => void;
  onDismiss: () => void;
}

export const InAppActivityToast: React.FC<InAppActivityToastProps> = ({
  toast,
  suppressed = false,
  onPress,
  onDismiss,
}) => {
  const insets = useSafeAreaInsets();
  const androidStatusBar = Platform.OS === 'android' ? (StatusBar.currentHeight || 28) : 0;
  const topOffset = Math.max(insets.top + 6, Platform.OS === 'android' ? androidStatusBar + 8 : 14);

  const translateY = useRef(new Animated.Value(-110)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const dismissAnimated = () => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -110,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onDismissRef.current();
    });
  };

  useEffect(() => {
    if (!toast || suppressed) {
      translateY.setValue(-110);
      opacity.setValue(0);
      return;
    }

    safeHaptics.impactLight();
    translateY.setValue(-90);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        damping: 20,
        stiffness: 260,
        mass: 0.75,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => {
      dismissAnimated();
    }, 3800);

    return () => clearTimeout(timer);
  }, [toast?.id, suppressed]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) => g.dy < -6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_evt, g) => {
        if (g.dy < 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_evt, g) => {
        if (g.dy < -18 || g.vy < -0.3) {
          dismissAnimated();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            damping: 20,
            stiffness: 260,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  if (!toast || suppressed) return null;

  const badgeIcon: keyof typeof Ionicons.glyphMap =
    toast.type === 'friend_request' || toast.type === 'friend_accept'
      ? 'person-add'
      : toast.type === 'friend_drop'
      ? 'sparkles'
      : 'heart';

  const badgeColor =
    toast.type === 'friend_request' || toast.type === 'friend_accept'
      ? '#6366F1'
      : toast.type === 'friend_drop'
      ? '#10B981'
      : '#F59E0B';

  const hasAvatar = Boolean(
    toast.actorAvatar &&
      (toast.actorAvatar.startsWith('http://') || toast.actorAvatar.startsWith('https://'))
  );

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.wrapper,
        {
          top: topOffset,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => {
          safeHaptics.impactLight();
          onPress(toast);
        }}
        style={styles.pill}
      >
        {/* Left: Avatar + Mini Type Dot */}
        <View style={styles.avatarWrap}>
          {hasAvatar ? (
            <Image source={{ uri: toast.actorAvatar }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitials}>
                {(toast.actorName || 'S').slice(0, 2).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={[styles.typeBadge, { backgroundColor: badgeColor }]}>
            <Ionicons name={badgeIcon} size={9} color="#FFFFFF" />
          </View>
        </View>

        {/* Middle: Actor + Action */}
        <View style={styles.textCol}>
          <Text numberOfLines={1} style={styles.titleText}>
            {toast.actorName}
          </Text>
          <Text numberOfLines={1} style={styles.subText}>
            {toast.message}
          </Text>
        </View>

        {/* Right: Post Thumbnail or View Pill */}
        {toast.previewUri ? (
          <Image source={{ uri: toast.previewUri }} style={styles.previewThumb} />
        ) : (
          <View style={styles.viewChip}>
            <Text style={styles.viewChipText}>View</Text>
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 9999,
    elevation: 20,
  },
  pill: {
    width: '100%',
    maxWidth: 390,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 24,
    backgroundColor: 'rgba(24, 24, 27, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  avatarWrap: {
    position: 'relative',
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#27272A',
  },
  avatarFallback: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#3F3F46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  typeBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: -0.1,
  },
  subText: {
    color: '#D4D4D8',
    fontSize: 12,
    marginTop: 1,
  },
  previewThumb: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: '#27272A',
  },
  viewChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  viewChipText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
});
