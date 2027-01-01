import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';

export interface MicroHintPillProps {
  visible: boolean;
  text: string;
  icon?: keyof typeof Ionicons.glyphMap;
  arrow?: 'top-right' | 'top-left' | 'bottom' | 'right' | 'none';
  onDismiss: () => void;
  style?: ViewStyle;
}

export const MicroHintPill: React.FC<MicroHintPillProps> = ({
  visible,
  text,
  icon,
  arrow = 'none',
  onDismiss,
  style,
}) => {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(10)).current;
  const auraScale = useRef(new Animated.Value(1)).current;
  const auraOpacity = useRef(new Animated.Value(0.65)).current;
  const floatY = useRef(new Animated.Value(0)).current;
  const swipeThumbX = useRef(new Animated.Value(-20)).current;

  useEffect(() => {
    let auraLoop: Animated.CompositeAnimation | null = null;
    let floatLoop: Animated.CompositeAnimation | null = null;
    let swipeLoop: Animated.CompositeAnimation | null = null;

    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          damping: 14,
          stiffness: 220,
          useNativeDriver: true,
        }),
      ]).start();

      // Smooth outer pulse aura expanding BEHIND the entire pill
      auraLoop = Animated.loop(
        Animated.parallel([
          Animated.timing(auraScale, {
            toValue: 1.18,
            duration: 1400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(auraOpacity, {
            toValue: 0,
            duration: 1400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ])
      );
      auraLoop.start();

      // Gentle playful bobbing float
      floatLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(floatY, {
            toValue: -3,
            duration: 1000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(floatY, {
            toValue: 0,
            duration: 1000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      floatLoop.start();

      // Animated gliding thumb for horizontal swipe guide
      if (arrow === 'bottom') {
        swipeLoop = Animated.loop(
          Animated.sequence([
            Animated.timing(swipeThumbX, {
              toValue: 20,
              duration: 950,
              easing: Easing.inOut(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.delay(180),
            Animated.timing(swipeThumbX, {
              toValue: -20,
              duration: 950,
              easing: Easing.inOut(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.delay(180),
          ])
        );
        swipeLoop.start();
      }
    } else {
      opacity.setValue(0);
      translateY.setValue(10);
      auraScale.setValue(1);
      auraOpacity.setValue(0.65);
      floatY.setValue(0);
      swipeThumbX.setValue(-20);
    }

    return () => {
      auraLoop?.stop();
      floatLoop?.stop();
      swipeLoop?.stop();
    };
  }, [visible, arrow, opacity, translateY, auraScale, auraOpacity, floatY, swipeThumbX]);

  if (!visible) return null;

  const tilt = arrow === 'top-right' ? '-1deg' : arrow === 'top-left' ? '1deg' : '0deg';

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          opacity,
          transform: [
            { translateY: Animated.add(translateY, floatY) },
            { rotate: tilt },
          ],
        },
        style,
      ]}
    >
      {/* Curved hand-drawn SVG arrow pointing dead-center at target */}
      {arrow === 'top-right' && (
        <Svg width={24} height={18} viewBox="0 0 24 18" style={styles.arrowTopRight}>
          <Path
            d="M4 16 C7 8, 13 6, 19 2 M13 1.5 L19.8 1.8 L17.5 8"
            stroke="#A78BFA"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      )}
      {arrow === 'top-left' && (
        <Svg width={24} height={18} viewBox="0 0 24 18" style={styles.arrowTopLeft}>
          <Path
            d="M20 16 C17 8, 11 6, 5 2 M11 1.5 L4.2 1.8 L6.5 8"
            stroke="#A78BFA"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      )}

      <View style={styles.pillContainer}>
        {/* Expanding ambient pulse halo BEHIND the pill */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.auraRing,
            {
              opacity: auraOpacity,
              transform: [{ scale: auraScale }],
            },
          ]}
        />

        <TouchableOpacity
          activeOpacity={0.86}
          onPress={onDismiss}
          style={styles.pill}
        >
          {icon ? (
            <View style={styles.iconBadge}>
              <Ionicons name={icon} size={12.5} color="#FFFFFF" />
            </View>
          ) : null}
          <Text numberOfLines={1} style={styles.text}>
            {text}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Animated gliding swipe thumb track right above the bottom nav bar */}
      {arrow === 'bottom' && (
        <View style={styles.swipeTrack}>
          <Animated.View
            style={[
              styles.swipeThumb,
              { transform: [{ translateX: swipeThumbX }] },
            ]}
          />
        </View>
      )}
      {arrow === 'right' && (
        <Svg width={14} height={16} viewBox="0 0 14 16" style={styles.arrowRight}>
          <Path
            d="M1 8 L12 8 M7.5 3.5 L12 8 L7.5 12.5"
            stroke="#8B5CF6"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    flexShrink: 0,
    zIndex: 90,
  },
  pillContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  auraRing: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    left: -2,
    right: -2,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#8B5CF6',
    backgroundColor: 'rgba(139, 92, 246, 0.20)',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 7,
    backgroundColor: '#18181B',
    paddingLeft: 7,
    paddingRight: 13,
    paddingVertical: 6.5,
    borderRadius: 999,
    borderWidth: 1.4,
    borderColor: 'rgba(167, 139, 250, 0.85)',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.36,
    shadowRadius: 12,
    elevation: 9,
  },
  iconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.1,
    flexShrink: 0,
  },
  arrowTopRight: {
    marginRight: 4,
    marginBottom: -2,
    alignSelf: 'flex-end',
  },
  arrowTopLeft: {
    marginLeft: 4,
    marginBottom: -2,
    alignSelf: 'flex-start',
  },
  arrowBottom: {
    marginTop: 2,
  },
  swipeTrack: {
    marginTop: 7,
    width: 68,
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeThumb: {
    width: 18,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#7C3AED',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 4,
  },
  arrowRight: {
    position: 'absolute',
    right: -14,
    top: '50%',
    marginTop: -8,
  },
});
