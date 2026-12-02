import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';

export type WashiTapeColor = 'amber' | 'sage' | 'rose' | 'sky' | 'kraft';
export type WashiTapeCorner = 'top-left' | 'top-right' | 'top-center' | 'bottom-left' | 'bottom-right';

interface WashiTapeProps {
  color?: string; // Hex string (e.g. '#E2D4B7', '#BAE6FD') or preset key
  rotation?: number;
  width?: number;
  height?: number;
  top?: number;
  opacity?: number;
  corner?: WashiTapeCorner;
  style?: StyleProp<ViewStyle>;
}

export const WASHI_COLOR_MAP: Record<WashiTapeColor, string> = {
  kraft: '#E2D4B7',
  amber: '#FEF08A',
  sage: '#A7F3D0',
  rose: '#FECDD3',
  sky: '#BAE6FD',
};

export const WashiTape: React.FC<WashiTapeProps> = ({
  color = '#E2D4B7',
  rotation,
  width = 70,
  height = 20,
  top = -10,
  opacity = 0.85,
  corner = 'top-left',
  style,
}) => {
  const resolvedColor =
    color in WASHI_COLOR_MAP ? WASHI_COLOR_MAP[color as WashiTapeColor] : color;

  const halfWidth = Math.round(width / 2);

  // Natural angle variations (-4° to +6°)
  let defaultRot = -4;
  let posStyle: ViewStyle = {};

  if (corner === 'top-left') {
    defaultRot = -5;
    posStyle = { top, left: 12, marginLeft: 0 };
  } else if (corner === 'top-right') {
    defaultRot = 5;
    posStyle = { top, right: 12, left: undefined, marginLeft: 0 };
  } else if (corner === 'bottom-right') {
    defaultRot = -4;
    posStyle = { bottom: -10, top: undefined, right: 12, left: undefined, marginLeft: 0 };
  } else if (corner === 'bottom-left') {
    defaultRot = 4;
    posStyle = { bottom: -10, top: undefined, left: 12, marginLeft: 0 };
  } else {
    // top-center
    defaultRot = -2;
    posStyle = { top, left: '50%', marginLeft: -halfWidth };
  }

  const effectiveRotation = rotation !== undefined ? rotation : defaultRot;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.tapeContainer,
        {
          width,
          height,
          backgroundColor: resolvedColor,
          opacity,
          transform: [{ rotate: `${effectiveRotation}deg` }],
        },
        posStyle,
        style,
      ]}
    >
      {/* Subtle translucent deckled serrated left edge */}
      <View style={[styles.deckledEdge, styles.deckledLeft]} />

      {/* Surface sheen strip for realistic physical tape texture */}
      <View style={styles.surfaceSheen} />

      {/* Subtle translucent deckled serrated right edge */}
      <View style={[styles.deckledEdge, styles.deckledRight]} />
    </View>
  );
};

const styles = StyleSheet.create({
  tapeContainer: {
    position: 'absolute',
    borderWidth: 0,
    zIndex: 50,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 3,
    overflow: 'hidden',
  },
  deckledEdge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  deckledLeft: {
    left: 0,
    borderRightWidth: 1,
    borderRightColor: 'rgba(0, 0, 0, 0.06)',
  },
  deckledRight: {
    right: 0,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(0, 0, 0, 0.06)',
  },
  surfaceSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
});
