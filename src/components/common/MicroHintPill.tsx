import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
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
  const translateY = useRef(new Animated.Value(8)).current;
  const ringScale = useRef(new Animated.Value(0.8)).current;
  const ringOpacity = useRef(new Animated.Value(0.9)).current;
  const pillScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let pulseLoop: Animated.CompositeAnimation | null = null;
    let breatheLoop: Animated.CompositeAnimation | null = null;

    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          damping: 16,
          stiffness: 240,
          useNativeDriver: true,
        }),
      ]).start();

      // Continuous soft radar ripple pulse inside the pill
      pulseLoop = Animated.loop(
        Animated.parallel([
          Animated.timing(ringScale, {
            toValue: 2.35,
            duration: 1200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(ringOpacity, {
            toValue: 0,
            duration: 1200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ])
      );
      pulseLoop.start();

      // Subtle living breathe scale so the eye catches it immediately
      breatheLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(pillScale, {
            toValue: 1.04,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pillScale, {
            toValue: 1,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      breatheLoop.start();
    } else {
      opacity.setValue(0);
      translateY.setValue(8);
      ringScale.setValue(0.8);
      ringOpacity.setValue(0.9);
      pillScale.setValue(1);
    }

    return () => {
      pulseLoop?.stop();
      breatheLoop?.stop();
    };
  }, [visible, opacity, translateY, ringScale, ringOpacity, pillScale]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { opacity, transform: [{ translateY }, { scale: pillScale }] },
        style,
      ]}
    >
      {arrow === 'top-right' && (
        <View style={[styles.arrowDiamond, styles.arrowTopRight]} />
      )}
      {arrow === 'top-left' && (
        <View style={[styles.arrowDiamond, styles.arrowTopLeft]} />
      )}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onDismiss}
        style={styles.pill}
      >
        {/* Live pulsing beacon dot */}
        <View style={styles.pulseWrap}>
          <Animated.View
            style={[
              styles.pulseRing,
              {
                opacity: ringOpacity,
                transform: [{ scale: ringScale }],
              },
            ]}
          />
          <View style={styles.pulseCore} />
        </View>

        {icon ? <Ionicons name={icon} size={13} color="#DDD6FE" /> : null}
        <Text numberOfLines={1} style={styles.text}>
          {text}
        </Text>
      </TouchableOpacity>
      {arrow === 'bottom' && (
        <View style={[styles.arrowDiamond, styles.arrowBottom]} />
      )}
      {arrow === 'right' && (
        <View style={[styles.arrowDiamond, styles.arrowRight]} />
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
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 7,
    backgroundColor: '#1E1B2E',
    paddingHorizontal: 13,
    paddingVertical: 8.5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#A78BFA',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 10,
  },
  pulseWrap: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#A78BFA',
  },
  pulseCore: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#C4B5FD',
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.15,
    flexShrink: 0,
  },
  arrowDiamond: {
    position: 'absolute',
    width: 9,
    height: 9,
    backgroundColor: '#1E1B2E',
    borderColor: '#A78BFA',
    borderWidth: 1.2,
    transform: [{ rotate: '45deg' }],
    zIndex: -1,
  },
  arrowTopRight: {
    top: -4.5,
    right: 22,
  },
  arrowTopLeft: {
    top: -4.5,
    left: 22,
  },
  arrowBottom: {
    bottom: -4.5,
  },
  arrowRight: {
    right: -4.5,
    top: '50%',
    marginTop: -4.5,
  },
});
