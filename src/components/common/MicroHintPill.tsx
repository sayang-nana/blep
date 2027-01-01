import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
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
  const translateY = useRef(new Animated.Value(6)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          damping: 18,
          stiffness: 260,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      opacity.setValue(0);
      translateY.setValue(6);
    }
  }, [visible, opacity, translateY]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { opacity, transform: [{ translateY }] },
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
        {icon ? <Ionicons name={icon} size={13} color="#C4B5FD" /> : null}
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
    gap: 6,
    backgroundColor: '#18181B',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 8,
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.1,
    flexShrink: 0,
  },
  arrowDiamond: {
    position: 'absolute',
    width: 8,
    height: 8,
    backgroundColor: '#18181B',
    transform: [{ rotate: '45deg' }],
    zIndex: -1,
  },
  arrowTopRight: {
    top: -4,
    right: 22,
  },
  arrowTopLeft: {
    top: -4,
    left: 22,
  },
  arrowBottom: {
    bottom: -4,
  },
  arrowRight: {
    right: -4,
    top: '50%',
    marginTop: -4,
  },
});
