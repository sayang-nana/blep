import React, { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { PebbleTaggedFriend } from '../../types/pebble';

interface BookmarkCharmClipProps {
  taggedFriends: PebbleTaggedFriend[];
  /** Unique suffix for SVG gradient IDs when multiple clips render on screen */
  idPrefix?: string;
  /** Scale multiplier (e.g. 0.85 for compact preview / export) */
  scale?: number;
}

/**
 * Generates an 8-petal puffy scalloped flower/cloud bezel path (Midori / clay stationery vibe)
 */
function buildScallopedFlowerPath(cx: number, cy: number, innerR: number, petalR: number, petals = 8): string {
  let d = '';
  const step = (Math.PI * 2) / petals;
  for (let i = 0; i < petals; i++) {
    const a1 = i * step - Math.PI / 2;
    const aMid = a1 + step / 2;
    const a2 = (i + 1) * step - Math.PI / 2;

    const x1 = cx + Math.cos(a1) * innerR;
    const y1 = cy + Math.sin(a1) * innerR;
    const xc = cx + Math.cos(aMid) * petalR;
    const yc = cy + Math.sin(aMid) * petalR;
    const x2 = cx + Math.cos(a2) * innerR;
    const y2 = cy + Math.sin(a2) * innerR;

    if (i === 0) {
      d += `M ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    }
    d += ` Q ${xc.toFixed(2)} ${yc.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }
  return `${d} Z`;
}

/**
 * Pinterest-style brushed champagne-gold paperclip bookmark topped with a
 * glossy scalloped porcelain-enamel charm bezel holding the tagged friend's avatar.
 */
export const BookmarkCharmClip: React.FC<BookmarkCharmClipProps> = ({
  taggedFriends,
  idPrefix = 'live',
  scale = 1,
}) => {
  const isMulti = taggedFriends.length > 1;
  const hasOverflow = taggedFriends.length > 2;

  const gradWire = `${idPrefix}_goldWire`;
  const gradWireBack = `${idPrefix}_goldBack`;
  const gradEnamel = `${idPrefix}_enamel`;
  const gradRim = `${idPrefix}_goldRim`;
  const gradSpark = `${idPrefix}_spark`;

  const flowerPath = useMemo(() => buildScallopedFlowerPath(24, 24, 16.8, 21.2, 8), []);

  // Dimensions tuned so the charm sits cleanly above the white Polaroid top border
  // while the slender gold loop grips smoothly down onto the photo corner.
  const clipW = isMulti ? 72 : 52;
  const clipH = 88;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.root,
        {
          width: clipW,
          height: clipH,
          transform: [{ scale }],
        },
      ]}
    >
      {/* 1. Full SVG wire paperclip (angled gracefully like a hand-clipped brass bookmark) */}
      <Svg
        width={clipW}
        height={clipH}
        viewBox={`0 0 ${clipW} ${clipH}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={gradWire} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFF6DA" />
            <Stop offset="28%" stopColor="#E9C273" />
            <Stop offset="55%" stopColor="#B88839" />
            <Stop offset="80%" stopColor="#F5D994" />
            <Stop offset="100%" stopColor="#A6762C" />
          </LinearGradient>
          <LinearGradient id={gradWireBack} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#9A6E2C" />
            <Stop offset="100%" stopColor="#6E4C1B" />
          </LinearGradient>
          <RadialGradient id={gradEnamel} cx="35%" cy="28%" rx="68%" ry="68%">
            <Stop offset="0%" stopColor="#FFFFFF" />
            <Stop offset="58%" stopColor="#FFFBF0" />
            <Stop offset="100%" stopColor="#ECE1CB" />
          </RadialGradient>
          <LinearGradient id={gradRim} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#F7E1AC" />
            <Stop offset="45%" stopColor="#CFA04E" />
            <Stop offset="100%" stopColor="#9F722B" />
          </LinearGradient>
          <LinearGradient id={gradSpark} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFF7D6" />
            <Stop offset="100%" stopColor="#D9A84E" />
          </LinearGradient>
        </Defs>

        {(() => {
          const cx = clipW / 2;
          // Elongated Japanese Midori-style brass wire clip path centered on cx
          const wirePath = `M ${cx - 6.8} 34 L ${cx - 6.8} 71 C ${cx - 6.8} 80 ${cx + 6.8} 80 ${cx + 6.8} 71 L ${cx + 6.8} 38 C ${cx + 6.8} 32.5 ${cx - 1.2} 32.5 ${cx - 1.2} 38 L ${cx - 1.2} 66.5`;
          const innerLoopDot = `M ${cx - 1.2} 66.5 C ${cx - 1.2} 70.2 ${cx + 3.2} 70.2 ${cx + 3.2} 66.5 L ${cx + 3.2} 44`;

          return (
            <G>
              {/* Warm cast shadow onto the Polaroid cardstock + photo */}
              <Path
                d={wirePath}
                fill="none"
                stroke="rgba(26, 18, 8, 0.28)"
                strokeWidth={5.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                transform="translate(1.8, 2.8)"
              />
              {/* Subtle darker rear prong peek at the top edge fold */}
              <Path
                d={`M ${cx - 6.8} 35 L ${cx - 6.8} 41`}
                fill="none"
                stroke={`url(#${gradWireBack})`}
                strokeWidth={4.2}
                strokeLinecap="round"
              />
              {/* Main brushed champagne-gold wire */}
              <Path
                d={wirePath}
                fill="none"
                stroke={`url(#${gradWire})`}
                strokeWidth={3.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Inner delicate curved hairpin accent */}
              <Path
                d={innerLoopDot}
                fill="none"
                stroke={`url(#${gradWire})`}
                strokeWidth={2.5}
                strokeLinecap="round"
                opacity={0.95}
              />
              {/* Razor-thin specular white rim highlight for real metallic luster */}
              <Path
                d={`M ${cx - 7.3} 37 L ${cx - 7.3} 69 C ${cx - 7.3} 75 ${cx - 3} 77.5 ${cx} 77.5`}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={1.1}
                strokeLinecap="round"
                opacity={0.85}
              />
              <Path
                d={`M ${cx + 6.2} 40 L ${cx + 6.2} 69`}
                fill="none"
                stroke="#FFF7DC"
                strokeWidth={0.95}
                strokeLinecap="round"
                opacity={0.7}
              />

              {/* Tiny shiny jump-ring connecting enamel charm to wire neck */}
              <Circle
                cx={cx}
                cy={34.5}
                r={4.2}
                fill="#FFFDF7"
                stroke={`url(#${gradRim})`}
                strokeWidth={1.8}
              />
            </G>
          );
        })()}
      </Svg>

      {/* 2. Glossy Scalloped Porcelain-Enamel Charm Head */}
      <View
        style={[
          styles.charmHeadWrap,
          isMulti ? styles.charmHeadMulti : styles.charmHeadSingle,
        ]}
      >
        {/* SVG Enamel Flower (single) or Puffy Scalloped Plaque (multi) */}
        {!isMulti ? (
          <Svg width={48} height={48} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id={`${idPrefix}_enamelFace`} cx="35%" cy="28%" rx="68%" ry="68%">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="62%" stopColor="#FFFBF1" />
                <Stop offset="100%" stopColor="#E9DEC8" />
              </RadialGradient>
              <LinearGradient id={`${idPrefix}_bezelGold`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#F5DC9F" />
                <Stop offset="50%" stopColor="#C99A46" />
                <Stop offset="100%" stopColor="#F0CF82" />
              </LinearGradient>
            </Defs>
            {/* Soft drop silhouette under ceramic flower */}
            <Path
              d={flowerPath}
              fill="rgba(26, 18, 8, 0.22)"
              transform="translate(0.9, 2)"
            />
            {/* Porcelain scalloped flower body */}
            <Path
              d={flowerPath}
              fill={`url(#${idPrefix}_enamelFace)`}
              stroke={`url(#${idPrefix}_bezelGold)`}
              strokeWidth={1.35}
            />
            {/* Inner gold locket rim around avatar */}
            <Circle
              cx={24}
              cy={24}
              r={14}
              fill="none"
              stroke={`url(#${idPrefix}_bezelGold)`}
              strokeWidth={1.25}
              opacity={0.9}
            />
            {/* Glossy ceramic top-left sheen highlight */}
            <Path
              d="M 14.5 14.8 Q 18.8 10.6 24.2 11"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={1.7}
              strokeLinecap="round"
              opacity={0.92}
            />
            {/* Tiny 4-point champagne-gold twinkle sparkle on outer petal */}
            <Path
              d="M 40.2 5.2 L 41.2 8.4 L 44.4 9.4 L 41.2 10.4 L 40.2 13.6 L 39.2 10.4 L 36 9.4 L 39.2 8.4 Z"
              fill="#F7DF9C"
              stroke="#BA8B3A"
              strokeWidth={0.55}
              strokeLinejoin="round"
            />
            {/* Tiny pearl stud opposite side */}
            <Circle cx={8.2} cy={34.5} r={2.2} fill="#FFFDF9" stroke="#D9B771" strokeWidth={0.7} />
          </Svg>
        ) : (
          <Svg width={68} height={44} viewBox="0 0 68 44" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id={`${idPrefix}_plaqueFace`} cx="30%" cy="25%" rx="75%" ry="75%">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="62%" stopColor="#FFFBF1" />
                <Stop offset="100%" stopColor="#E9DEC8" />
              </RadialGradient>
              <LinearGradient id={`${idPrefix}_plaqueGold`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#F5DC9F" />
                <Stop offset="50%" stopColor="#C99A46" />
                <Stop offset="100%" stopColor="#F0CF82" />
              </LinearGradient>
            </Defs>
            {/* Soft cast shadow */}
            <Rect
              x={4}
              y={5}
              width={60}
              height={34}
              rx={17}
              fill="rgba(26, 18, 8, 0.22)"
              transform="translate(0.9, 1.8)"
            />
            {/* Scalloped glossy cream-porcelain double locket */}
            <Rect
              x={4}
              y={5}
              width={60}
              height={34}
              rx={17}
              fill={`url(#${idPrefix}_plaqueFace)`}
              stroke={`url(#${idPrefix}_plaqueGold)`}
              strokeWidth={1.4}
            />
            {/* Glossy top-left sheen */}
            <Path
              d="M 18 9.2 L 42 9.2"
              stroke="#FFFFFF"
              strokeWidth={1.8}
              strokeLinecap="round"
              opacity={0.9}
            />
            {/* Dainty gold twinkle star */}
            <Path
              d="M 60 3.2 L 60.9 6.2 L 63.9 7.1 L 60.9 8 L 60 11 L 59.1 8 L 56.1 7.1 L 59.1 6.2 Z"
              fill="#F7DF9C"
              stroke="#BA8B3A"
              strokeWidth={0.5}
              strokeLinejoin="round"
            />
          </Svg>
        )}

        {/* Friend Avatar(s) nestled snugly inside the porcelain enamel locket */}
        <View style={isMulti ? styles.avatarSlotMulti : styles.avatarSlotSingle}>
          {taggedFriends.slice(0, 2).map((t, idx) =>
            t.avatar ? (
              <Image
                key={t.id || t.handle}
                source={{ uri: t.avatar }}
                style={[
                  isMulti ? styles.avatarMulti : styles.avatarSingle,
                  idx > 0 && { marginLeft: -10 },
                ]}
              />
            ) : (
              <View
                key={t.id || t.handle}
                style={[
                  isMulti ? styles.avatarMulti : styles.avatarSingle,
                  styles.avatarFallback,
                  idx > 0 && { marginLeft: -10 },
                ]}
              >
                <Text style={styles.avatarInitial}>
                  {(t.name || t.handle || '?').charAt(0).toUpperCase()}
                </Text>
              </View>
            )
          )}
          {hasOverflow && (
            <View style={styles.overflowPearl}>
              <Text style={styles.overflowPearlText}>+{taggedFriends.length - 2}</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    position: 'relative',
    alignItems: 'center',
  },
  charmHeadWrap: {
    position: 'absolute',
    top: -5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charmHeadSingle: {
    width: 48,
    height: 48,
  },
  charmHeadMulti: {
    width: 68,
    height: 44,
  },
  avatarSlotSingle: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSlotMulti: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSingle: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  avatarMulti: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#FFFBF1',
  },
  avatarFallback: {
    backgroundColor: '#27272A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#FFFDF7',
    fontSize: 11,
    fontWeight: '800',
  },
  overflowPearl: {
    marginLeft: -9,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#9F722B',
    borderWidth: 1.8,
    borderColor: '#FFFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overflowPearlText: {
    color: '#FFFDF7',
    fontSize: 8.5,
    fontWeight: '800',
  },
});
