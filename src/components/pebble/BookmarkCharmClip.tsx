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
import type { PebbleClipStyle, PebbleTaggedFriend } from '../../types/pebble';

export interface BookmarkClipPreset {
  id: PebbleClipStyle;
  label: string;
  emoji: string;
  swatch: string;
  wire: [string, string, string, string, string];
  wireBack: [string, string];
  enamel: [string, string, string];
  rim: [string, string, string];
  overflowBg: string;
  avatarRing: string;
}

export const BOOKMARK_CLIP_PRESETS: BookmarkClipPreset[] = [
  {
    id: 'flower',
    label: 'Daisy',
    emoji: '🌼',
    swatch: '#F4DCA2',
    wire: ['#FFF6DA', '#E9C273', '#B88839', '#F5D994', '#A6762C'],
    wireBack: ['#9A6E2C', '#6E4C1B'],
    enamel: ['#FFFFFF', '#FFFBF1', '#E9DEC8'],
    rim: ['#F5DC9F', '#C99A46', '#F0CF82'],
    overflowBg: '#9F722B',
    avatarRing: '#FFFBF1',
  },
  {
    id: 'neko',
    label: 'Neko',
    emoji: '🐱',
    swatch: '#E6C2A3',
    wire: ['#FFF0E1', '#DEB089', '#A67048', '#ECC6A5', '#8C5B37'],
    wireBack: ['#8A5936', '#5F3A20'],
    enamel: ['#FFFFFF', '#FFF9F2', '#EADAC8'],
    rim: ['#F1D1B3', '#C08A60', '#E3B995'],
    overflowBg: '#8C5B37',
    avatarRing: '#FFF9F2',
  },
  {
    id: 'heart',
    label: 'Heart',
    emoji: '💗',
    swatch: '#F4BAC7',
    wire: ['#FFECEF', '#E6A7AA', '#B56E76', '#F5C6C9', '#99575F'],
    wireBack: ['#96575F', '#6B3940'],
    enamel: ['#FFF9FA', '#FDE4E9', '#EBB9C5'],
    rim: ['#FAD8DF', '#D68999', '#F1BAC6'],
    overflowBg: '#B56274',
    avatarRing: '#FFF5F7',
  },
  {
    id: 'star',
    label: 'Star',
    emoji: '⭐',
    swatch: '#B9D6F4',
    wire: ['#FFFFFF', '#D5E1EE', '#8CA1B8', '#E4ECF5', '#73879E'],
    wireBack: ['#768AA0', '#506174'],
    enamel: ['#FFFFFF', '#E6F2FE', '#B9D6F2'],
    rim: ['#E2EBF5', '#8EAAC7', '#C8DCF0'],
    overflowBg: '#5A7B9C',
    avatarRing: '#F4FAFF',
  },
];

export function getClipPreset(style?: PebbleClipStyle): BookmarkClipPreset {
  return BOOKMARK_CLIP_PRESETS.find((p) => p.id === style) || BOOKMARK_CLIP_PRESETS[0];
}

interface BookmarkCharmClipProps {
  taggedFriends: PebbleTaggedFriend[];
  clipStyle?: PebbleClipStyle;
  /** Unique suffix for SVG gradient IDs when multiple clips render on screen */
  idPrefix?: string;
  /** Scale multiplier (e.g. 0.8 for compact preview / export) */
  scale?: number;
}

/** 8-petal puffy scalloped porcelain flower bezel */
function buildScallopedFlowerPath(
  cx: number,
  cy: number,
  innerR: number,
  petalR: number,
  petals = 8
): string {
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
    d += i === 0 ? `M ${x1.toFixed(2)} ${y1.toFixed(2)}` : '';
    d += ` Q ${xc.toFixed(2)} ${yc.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }
  return `${d} Z`;
}

/** Chubby rounded 5-point clay star bezel */
function buildRoundedStarPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  // Smooth quadratic curves through midpoints so star feels plump & clay-crafted
  let d = '';
  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    if (i === 0) {
      const prev = pts[pts.length - 1];
      d += `M ${((prev.x + curr.x) / 2).toFixed(2)} ${((prev.y + curr.y) / 2).toFixed(2)}`;
    }
    d += ` Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  return `${d} Z`;
}

/**
 * Pinterest-style sculpted metallic wire paperclip topped with a glossy ceramic/enamel charm:
 *   - flower: Daisy porcelain flower + brushed champagne-gold wire
 *   - neko:   Cozy pointed-ear cat head + blush inner ears + whiskers + warm caramel-brass wire
 *   - heart:  Plump strawberry-milk enamel heart + rose-gold wire
 *   - star:   Puffy baby-blue enamel star + brushed silver-pearl wire
 */
export const BookmarkCharmClip: React.FC<BookmarkCharmClipProps> = ({
  taggedFriends,
  clipStyle = 'flower',
  idPrefix = 'live',
  scale = 1,
}) => {
  const preset = getClipPreset(clipStyle);
  const isMulti = taggedFriends.length > 1;
  const hasOverflow = taggedFriends.length > 2;

  const gradWire = `${idPrefix}_${preset.id}_wire`;
  const gradWireBack = `${idPrefix}_${preset.id}_back`;
  const gradRim = `${idPrefix}_${preset.id}_rim`;
  const gradFace = `${idPrefix}_${preset.id}_face`;

  const flowerPath = useMemo(() => buildScallopedFlowerPath(26, 26, 16.8, 21.6, 8), []);
  const starPath = useMemo(() => buildRoundedStarPath(26, 26, 24.5, 16.8), []);

  // Plump symmetrical clay heart silhouette in 52x52
  const heartPath =
    'M 26 45 C 12 36.2 4.5 27.6 4.5 18.8 C 4.5 11.4 10.2 6.5 16.8 6.5 C 21.1 6.5 24.3 8.8 26 12.2 C 27.7 8.8 30.9 6.5 35.2 6.5 C 41.8 6.5 47.5 11.4 47.5 18.8 C 47.5 27.6 40 36.2 26 45 Z';

  // Adorable neko cat head with softly rounded perky ears in 52x52
  const nekoPath =
    'M 10.5 21 L 9 9.8 C 8.8 7.5 11.4 6.2 13.4 7.7 L 20.2 12.6 C 22 11.9 24 11.5 26 11.5 C 28 11.5 30 11.9 31.8 12.6 L 38.6 7.7 C 40.6 6.2 43.2 7.5 43 9.8 L 41.5 21 C 43.7 23.6 44.8 27 44.8 30.2 C 44.8 39.2 36.5 45.2 26 45.2 C 15.5 45.2 7.2 39.2 7.2 30.2 C 7.2 27 8.3 23.6 10.5 21 Z';

  const clipW = isMulti ? 74 : 56;
  const clipH = 92;

  const avatarTopOffset =
    !isMulti && clipStyle === 'neko'
      ? 5
      : !isMulti && clipStyle === 'heart'
        ? -2
        : !isMulti && clipStyle === 'star'
          ? 1
          : 0;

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
      {/* 1. Sculpted Metallic Wire Paperclip */}
      <Svg
        width={clipW}
        height={clipH}
        viewBox={`0 0 ${clipW} ${clipH}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={gradWire} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={preset.wire[0]} />
            <Stop offset="28%" stopColor={preset.wire[1]} />
            <Stop offset="55%" stopColor={preset.wire[2]} />
            <Stop offset="80%" stopColor={preset.wire[3]} />
            <Stop offset="100%" stopColor={preset.wire[4]} />
          </LinearGradient>
          <LinearGradient id={gradWireBack} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={preset.wireBack[0]} />
            <Stop offset="100%" stopColor={preset.wireBack[1]} />
          </LinearGradient>
          <LinearGradient id={gradRim} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={preset.rim[0]} />
            <Stop offset="50%" stopColor={preset.rim[1]} />
            <Stop offset="100%" stopColor={preset.rim[2]} />
          </LinearGradient>
        </Defs>

        {(() => {
          const cx = clipW / 2;
          const wirePath = `M ${cx - 6.8} 36 L ${cx - 6.8} 74 C ${cx - 6.8} 83 ${cx + 6.8} 83 ${cx + 6.8} 74 L ${cx + 6.8} 40 C ${cx + 6.8} 34.5 ${cx - 1.2} 34.5 ${cx - 1.2} 40 L ${cx - 1.2} 69.5`;
          const innerLoop = `M ${cx - 1.2} 69.5 C ${cx - 1.2} 73.2 ${cx + 3.2} 73.2 ${cx + 3.2} 69.5 L ${cx + 3.2} 46`;

          return (
            <G>
              {/* Warm cast shadow */}
              <Path
                d={wirePath}
                fill="none"
                stroke="rgba(26, 18, 8, 0.27)"
                strokeWidth={5.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                transform="translate(1.8, 2.8)"
              />
              {/* Rear wire prong peek */}
              <Path
                d={`M ${cx - 6.8} 37 L ${cx - 6.8} 43`}
                fill="none"
                stroke={`url(#${gradWireBack})`}
                strokeWidth={4.2}
                strokeLinecap="round"
              />
              {/* Primary metallic wire */}
              <Path
                d={wirePath}
                fill="none"
                stroke={`url(#${gradWire})`}
                strokeWidth={3.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Inner hairpin loop */}
              <Path
                d={innerLoop}
                fill="none"
                stroke={`url(#${gradWire})`}
                strokeWidth={2.5}
                strokeLinecap="round"
                opacity={0.95}
              />
              {/* Crisp white specular highlight */}
              <Path
                d={`M ${cx - 7.3} 39 L ${cx - 7.3} 72 C ${cx - 7.3} 78 ${cx - 3} 80.5 ${cx} 80.5`}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={1.1}
                strokeLinecap="round"
                opacity={0.85}
              />
              {/* Tiny jump-ring clasp connecting charm to wire neck */}
              <Circle
                cx={cx}
                cy={36.5}
                r={4.2}
                fill={preset.avatarRing}
                stroke={`url(#${gradRim})`}
                strokeWidth={1.8}
              />
            </G>
          );
        })()}
      </Svg>

      {/* 2. Glossy Ceramic / Enamel Charm Head */}
      <View
        style={[
          styles.charmHeadWrap,
          isMulti ? styles.charmHeadMulti : styles.charmHeadSingle,
        ]}
      >
        {!isMulti ? (
          <Svg width={52} height={52} viewBox="0 0 52 52" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id={gradFace} cx="35%" cy="28%" rx="68%" ry="68%">
                <Stop offset="0%" stopColor={preset.enamel[0]} />
                <Stop offset="62%" stopColor={preset.enamel[1]} />
                <Stop offset="100%" stopColor={preset.enamel[2]} />
              </RadialGradient>
              <LinearGradient id={`${gradRim}_b`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={preset.rim[0]} />
                <Stop offset="50%" stopColor={preset.rim[1]} />
                <Stop offset="100%" stopColor={preset.rim[2]} />
              </LinearGradient>
            </Defs>

            {/* --- STYLE 1: DAISY PORCELAIN FLOWER --- */}
            {clipStyle === 'flower' && (
              <G>
                <Path d={flowerPath} fill="rgba(26, 18, 8, 0.22)" transform="translate(0.9, 2)" />
                <Path
                  d={flowerPath}
                  fill={`url(#${gradFace})`}
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.35}
                />
                <Circle
                  cx={26}
                  cy={26}
                  r={14}
                  fill="none"
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.2}
                />
                <Path
                  d="M 16.5 16.8 Q 20.8 12.6 26.2 13"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  opacity={0.92}
                />
                <Path
                  d="M 42.2 6.8 L 43.2 10 L 46.4 11 L 43.2 12 L 42.2 15.2 L 41.2 12 L 38 11 L 41.2 10 Z"
                  fill="#F7DF9C"
                  stroke="#BA8B3A"
                  strokeWidth={0.55}
                  strokeLinejoin="round"
                />
                <Circle cx={10.2} cy={36.5} r={2.2} fill="#FFFDF9" stroke="#D9B771" strokeWidth={0.7} />
              </G>
            )}

            {/* --- STYLE 2: COZY NEKO CAT --- */}
            {clipStyle === 'neko' && (
              <G>
                <Path d={nekoPath} fill="rgba(34, 20, 10, 0.22)" transform="translate(0.9, 2)" />
                <Path
                  d={nekoPath}
                  fill={`url(#${gradFace})`}
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                />
                {/* Soft blush-pink inner ear triangles */}
                <Path d="M 12.8 18 L 11.9 11.4 L 17.6 15.2 Z" fill="#F4C2C7" />
                <Path d="M 39.2 18 L 40.1 11.4 L 34.4 15.2 Z" fill="#F4C2C7" />
                {/* Cute tiny curved whiskers */}
                <Path
                  d="M 5.6 28.8 L 10.6 29.6 M 5.2 32.8 L 10.4 32.2"
                  stroke="#B88760"
                  strokeWidth={1.1}
                  strokeLinecap="round"
                />
                <Path
                  d="M 46.4 28.8 L 41.4 29.6 M 46.8 32.8 L 41.6 32.2"
                  stroke="#B88760"
                  strokeWidth={1.1}
                  strokeLinecap="round"
                />
                {/* Inner locket ring */}
                <Circle
                  cx={26}
                  cy={30.5}
                  r={13.5}
                  fill="none"
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.15}
                />
                {/* Tiny ceramic highlight */}
                <Path
                  d="M 17 18.2 Q 21.5 14.5 27.5 14.5"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  opacity={0.9}
                />
                {/* Cute tiny rosy cheek dots */}
                <Circle cx={11.8} cy={35.2} r={2} fill="#F7C7CD" opacity={0.85} />
                <Circle cx={40.2} cy={35.2} r={2} fill="#F7C7CD" opacity={0.85} />
              </G>
            )}

            {/* --- STYLE 3: GLOSSY STRAWBERRY-MILK HEART --- */}
            {clipStyle === 'heart' && (
              <G>
                <Path d={heartPath} fill="rgba(48, 18, 28, 0.22)" transform="translate(0.9, 2)" />
                <Path
                  d={heartPath}
                  fill={`url(#${gradFace})`}
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                />
                <Circle
                  cx={26}
                  cy={24}
                  r={13.8}
                  fill="none"
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.15}
                />
                {/* Glossy clay heart highlight arc */}
                <Path
                  d="M 11.2 17.5 C 11.2 12.6 14.8 10 18.6 10.4"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  opacity={0.9}
                />
                {/* Tiny sparkle accent */}
                <Path
                  d="M 43 7.5 L 43.9 10.3 L 46.7 11.2 L 43.9 12.1 L 43 14.9 L 42.1 12.1 L 39.3 11.2 L 42.1 10.3 Z"
                  fill="#FFF2F5"
                  stroke="#C97C8D"
                  strokeWidth={0.5}
                  strokeLinejoin="round"
                />
                <Circle cx={9.5} cy={32} r={1.8} fill="#FFFFFF" opacity={0.85} />
              </G>
            )}

            {/* --- STYLE 4: PUFFY BABY-BLUE CLAY STAR --- */}
            {clipStyle === 'star' && (
              <G>
                <Path d={starPath} fill="rgba(18, 30, 48, 0.22)" transform="translate(0.9, 2)" />
                <Path
                  d={starPath}
                  fill={`url(#${gradFace})`}
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                />
                <Circle
                  cx={26}
                  cy={27}
                  r={13.4}
                  fill="none"
                  stroke={`url(#${gradRim}_b)`}
                  strokeWidth={1.15}
                />
                {/* Glossy top highlight */}
                <Path
                  d="M 22.8 10.6 L 26 6.8 L 28.4 9.8"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.92}
                />
                {/* Tiny twinkle dot */}
                <Path
                  d="M 42.5 10.8 L 43.3 13.4 L 45.9 14.2 L 43.3 15 L 42.5 17.6 L 41.7 15 L 39.1 14.2 L 41.7 13.4 Z"
                  fill="#FFFFFF"
                  stroke="#7D9EC2"
                  strokeWidth={0.5}
                  strokeLinejoin="round"
                />
                <Circle cx={10.5} cy={14} r={2} fill="#FFFFFF" stroke="#A7C4E3" strokeWidth={0.6} />
              </G>
            )}
          </Svg>
        ) : (
          /* Multi-friend themed double porcelain locket plaque */
          <Svg width={70} height={46} viewBox="0 0 70 46" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id={gradFace} cx="30%" cy="25%" rx="75%" ry="75%">
                <Stop offset="0%" stopColor={preset.enamel[0]} />
                <Stop offset="62%" stopColor={preset.enamel[1]} />
                <Stop offset="100%" stopColor={preset.enamel[2]} />
              </RadialGradient>
              <LinearGradient id={`${gradRim}_m`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={preset.rim[0]} />
                <Stop offset="50%" stopColor={preset.rim[1]} />
                <Stop offset="100%" stopColor={preset.rim[2]} />
              </LinearGradient>
            </Defs>
            <Rect
              x={4}
              y={7}
              width={62}
              height={34}
              rx={17}
              fill="rgba(26, 18, 8, 0.22)"
              transform="translate(0.9, 1.8)"
            />
            {/* Neko cat ears peeking atop the multi-locket plaque */}
            {clipStyle === 'neko' && (
              <G>
                <Path d="M 13 11 L 14 3.5 L 22 9 Z" fill={`url(#${gradFace})`} stroke={`url(#${gradRim}_m)`} strokeWidth={1.2} strokeLinejoin="round" />
                <Path d="M 15.2 9.5 L 15.8 5.8 L 19.6 8.4 Z" fill="#F4C2C7" />
                <Path d="M 57 11 L 56 3.5 L 48 9 Z" fill={`url(#${gradFace})`} stroke={`url(#${gradRim}_m)`} strokeWidth={1.2} strokeLinejoin="round" />
                <Path d="M 54.8 9.5 L 54.2 5.8 L 50.4 8.4 Z" fill="#F4C2C7" />
              </G>
            )}
            <Rect
              x={4}
              y={7}
              width={62}
              height={34}
              rx={17}
              fill={`url(#${gradFace})`}
              stroke={`url(#${gradRim}_m)`}
              strokeWidth={1.4}
            />
            <Path
              d="M 18 11.2 L 42 11.2"
              stroke="#FFFFFF"
              strokeWidth={1.8}
              strokeLinecap="round"
              opacity={0.9}
            />
            {/* Theme mini accent icon on top-right corner */}
            {clipStyle === 'heart' ? (
              <Path
                d="M 60 12.2 C 56.5 9.8 55 7.4 55 5.4 C 55 3.6 56.5 2.4 58.1 2.4 C 59.1 2.4 59.8 3 60 3.7 C 60.2 3 60.9 2.4 61.9 2.4 C 63.5 2.4 65 3.6 65 5.4 C 65 7.4 63.5 9.8 60 12.2 Z"
                fill="#F4A5B7"
                stroke="#B56274"
                strokeWidth={0.6}
              />
            ) : (
              <Path
                d="M 60.5 3.2 L 61.5 6.4 L 64.7 7.4 L 61.5 8.4 L 60.5 11.6 L 59.5 8.4 L 56.3 7.4 L 59.5 6.4 Z"
                fill={clipStyle === 'star' ? '#FFFFFF' : '#F7DF9C'}
                stroke={preset.rim[1]}
                strokeWidth={0.55}
                strokeLinejoin="round"
              />
            )}
          </Svg>
        )}

        {/* Avatar(s) nestled snugly inside the porcelain/enamel charm */}
        <View
          style={[
            isMulti ? styles.avatarSlotMulti : styles.avatarSlotSingle,
            { transform: [{ translateY: avatarTopOffset }] },
          ]}
        >
          {taggedFriends.slice(0, 2).map((t, idx) =>
            t.avatar ? (
              <Image
                key={t.id || t.handle}
                source={{ uri: t.avatar }}
                style={[
                  isMulti ? styles.avatarMulti : styles.avatarSingle,
                  { borderColor: preset.avatarRing },
                  idx > 0 && { marginLeft: -10 },
                ]}
              />
            ) : (
              <View
                key={t.id || t.handle}
                style={[
                  isMulti ? styles.avatarMulti : styles.avatarSingle,
                  styles.avatarFallback,
                  { borderColor: preset.avatarRing },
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
            <View
              style={[
                styles.overflowPearl,
                { backgroundColor: preset.overflowBg, borderColor: preset.avatarRing },
              ]}
            >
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
    top: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charmHeadSingle: {
    width: 52,
    height: 52,
  },
  charmHeadMulti: {
    width: 70,
    height: 46,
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
    marginTop: 2,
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
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overflowPearlText: {
    color: '#FFFDF7',
    fontSize: 8.5,
    fontWeight: '800',
  },
});
