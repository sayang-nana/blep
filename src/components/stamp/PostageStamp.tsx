import React, { useMemo } from 'react';
import { View, Image, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { StampDayRecord } from '../../types/stamp';
import { isVideoUrl, useVideoThumbnail } from '../../utils/thumbnailHelper';
import { SafeVideo, ResizeMode } from '../quad/SafeVideo';

interface PostageStampProps {
  record: StampDayRecord;
  size?: 'grid' | 'hero' | 'preview';
  showBadge?: boolean;
  showDayNumber?: boolean;
  isToday?: boolean;
  onPress?: (record: StampDayRecord) => void;
  customWidth?: number;
  customHeight?: number;
}

export const PostageStamp: React.FC<PostageStampProps> = ({
  record,
  size = 'grid',
  showBadge = true,
  showDayNumber = true,
  isToday = false,
  onPress,
  customWidth,
  customHeight,
}) => {
  const isHero = size === 'hero';
  const isPreview = size === 'preview';
  const isGrid = size === 'grid';

  // Dimensions based on variant (Hero sweet spot 74x98, Balanced Grid fallback 45x75)
  const width = customWidth ?? (isHero ? 74 : isPreview ? 140 : 45);
  const height = customHeight ?? (isHero ? 98 : isPreview ? 164 : 75);
  const tooth = isHero ? 2.5 : isPreview ? 4 : 2;
  const innerMargin = isHero ? 4.5 : isPreview ? 8 : 3.5;

  const count = record.dropCount || (record.moments ? record.moments.length : 1);
  const hasMultiple = count > 1;
  const isVideo =
    record.mediaType === 'video' ||
    Boolean(record.videoUri) ||
    isVideoUrl(record.mediaUri) ||
    isVideoUrl(record.thumbnailUri) ||
    Boolean(record.moments?.some((m) => m.mediaType === 'video' || Boolean(m.videoUri) || isVideoUrl(m.mediaUri)));

  const resolvedVideoUri =
    record.videoUri ||
    (isVideoUrl(record.mediaUri) ? record.mediaUri : undefined) ||
    record.moments?.find((m) => m.videoUri || isVideoUrl(m.mediaUri))?.videoUri ||
    record.moments?.find((m) => isVideoUrl(m.mediaUri))?.mediaUri;

  const { resolvedThumbnail } = useVideoThumbnail(
    record.mediaUri,
    record.thumbnailUri,
    resolvedVideoUri
  );

  const validFallbackUri =
    resolvedThumbnail ||
    (record.thumbnailUri && !isVideoUrl(record.thumbnailUri) ? record.thumbnailUri : undefined) ||
    (record.mediaUri && !isVideoUrl(record.mediaUri) ? record.mediaUri : undefined);

  // Generate sawtooth / jagged micro-stamp perforation path for Hero / Preview stamps
  const stampPath = useMemo(() => {
    let d = 'M 0 0';
    // Top edge
    for (let x = 0; x < width; x += tooth * 2) {
      d += ` L ${x + tooth} ${tooth} L ${Math.min(width, x + tooth * 2)} 0`;
    }
    // Right edge
    for (let y = 0; y < height; y += tooth * 2) {
      d += ` L ${width - tooth} ${y + tooth} L ${width} ${Math.min(height, y + tooth * 2)}`;
    }
    // Bottom edge
    for (let x = width; x > 0; x -= tooth * 2) {
      d += ` L ${x - tooth} ${height - tooth} L ${Math.max(0, x - tooth * 2)} ${height}`;
    }
    // Left edge
    for (let y = height; y > 0; y -= tooth * 2) {
      d += ` L ${tooth} ${y - tooth} L 0 ${Math.max(0, y - tooth * 2)}`;
    }
    d += ' Z';
    return d;
  }, [width, height, tooth]);

  // Modern Calendar Card for Grid View (Inspired by Image 2 - Clean photo card with count badge & bold date)
  if (isGrid) {
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => onPress?.(record)}
        style={[
          styles.gridCardOuter,
          {
            width,
            height,
            borderColor: isToday ? '#8B5CF6' : 'rgba(255, 255, 255, 0.95)',
            borderWidth: isToday ? 2 : 1.5,
          },
        ]}
      >
        {/* Full Bleed Image Thumbnail or Paused Video First Frame */}
        {resolvedThumbnail ? (
          <Image
            source={{ uri: resolvedThumbnail }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : isVideo && resolvedVideoUri ? (
          <SafeVideo
            source={{ uri: resolvedVideoUri }}
            style={styles.image}
            resizeMode={ResizeMode.COVER}
            shouldPlay={false}
            fallbackUri={validFallbackUri}
          />
        ) : (
          <Image
            source={{ uri: record.thumbnailUri || record.mediaUri }}
            style={styles.image}
            resizeMode="cover"
          />
        )}

        {/* Subtle Gradient / Vignette Overlay for High Contrast Date Legibility */}
        <View style={styles.imageOverlay} pointerEvents="none" />

        {/* Top-Right Multi-Media Count Badge (e.g. ②, ③, ⑩ from Image 2) */}
        {hasMultiple && (
          <View style={styles.multiCountBadge}>
            <Text style={styles.multiCountText}>{count}</Text>
          </View>
        )}

        {/* Top-Left Video Indicator if 15s clip is inside */}
        {isVideo && (
          <View style={styles.videoDotBadge}>
            <Ionicons name="play" size={8} color="#FFFFFF" />
          </View>
        )}

        {/* Prominent High-Contrast Date Number (Warm Amber / Clean White inspired by Image 2) */}
        {showDayNumber && (
          <View style={styles.centerDateBadge} pointerEvents="none">
            <Text style={[styles.gridDateText, isToday && styles.gridDateTextToday]}>
              {record.dayNumber}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  }

  const tilt = record.tiltDeg ?? 0;

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={() => onPress?.(record)}
      style={[
        styles.outerContainer,
        {
          width,
          height,
          transform: [{ rotate: `${tilt}deg` }],
        },
      ]}
    >
      {/* 1. Perforated Paper SVG Stamp Backing */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          <Path
            d={stampPath}
            fill="#FFFFFF"
            stroke="rgba(0, 0, 0, 0.09)"
            strokeWidth={1}
          />
        </Svg>
      </View>

      {/* 2. Embedded Photo / Video Thumbnail with Paper Margins */}
      <View
        style={[
          styles.imageWrapper,
          {
            top: innerMargin,
            left: innerMargin,
            right: innerMargin,
            bottom: innerMargin,
          },
        ]}
      >
        {resolvedThumbnail ? (
          <Image
            source={{ uri: resolvedThumbnail }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : isVideo && resolvedVideoUri ? (
          <SafeVideo
            source={{ uri: resolvedVideoUri }}
            style={styles.image}
            resizeMode={ResizeMode.COVER}
            shouldPlay={false}
            fallbackUri={validFallbackUri}
          />
        ) : (
          <Image
            source={{ uri: record.thumbnailUri || record.mediaUri }}
            style={styles.image}
            resizeMode="cover"
          />
        )}

        {/* Video Play Indicator */}
        {isVideo && (
          <View style={[styles.videoBadge, isHero && styles.videoBadgeHero]}>
            <Ionicons name="play" size={isHero ? 11 : 7} color="#FFFFFF" />
          </View>
        )}

        {/* Multi-count badge for hero */}
        {hasMultiple && (
          <View style={styles.multiCountBadgeHero}>
            <Text style={styles.multiCountTextHero}>{count}</Text>
          </View>
        )}

        {/* Discreet Day Number in Top Corner */}
        {showDayNumber && (
          <View style={[styles.dayNumberPill, isHero && styles.dayNumberPillHero]}>
            <Text style={[styles.dayNumberText, isHero && styles.dayNumberTextHero]}>
              {record.dayNumber}
            </Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  // Modern Image 2 Style Calendar Day Card
  gridCardOuter: {
    borderRadius: 13,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1E1E24',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.16,
        shadowRadius: 5,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  imageOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
  },
  multiCountBadge: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.25,
        shadowRadius: 2,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  multiCountText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#09090B',
    textAlign: 'center',
  },
  multiCountBadgeHero: {
    position: 'absolute',
    top: 3,
    right: 3,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  multiCountTextHero: {
    fontSize: 10,
    fontWeight: '900',
    color: '#09090B',
  },
  videoDotBadge: {
    position: 'absolute',
    top: 3.5,
    left: 3.5,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  centerDateBadge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridDateText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3,
  },
  gridDateTextToday: {
    color: '#FDE047',
    fontSize: 15,
  },

  outerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  imageWrapper: {
    position: 'absolute',
    borderRadius: 1.5,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoBadgeHero: {
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  sparkBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 4,
  },
  sparkBadgeGrid: {
    backgroundColor: '#FEF08A',
    borderWidth: 0.8,
    borderColor: '#FDE047',
    paddingHorizontal: 3,
    paddingVertical: 0.5,
    borderRadius: 3.5,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.12,
        shadowRadius: 1.5,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  sparkBadgeHero: {
    bottom: 3,
    right: 3,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
    backgroundColor: '#FEF08A',
    borderWidth: 1,
    borderColor: '#FDE047',
  },
  sparkBadgeText: {
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sparkBadgeTextGrid: {
    fontSize: 7.5,
    color: '#854D0E',
  },
  sparkBadgeTextHero: {
    fontSize: 9.5,
    color: '#18181B',
  },
  dayNumberPill: {
    position: 'absolute',
    top: 2,
    left: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    paddingHorizontal: 2.5,
    borderRadius: 3,
  },
  dayNumberPillHero: {
    top: 3,
    left: 3,
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  dayNumberText: {
    fontSize: 7.5,
    fontWeight: '800',
    color: '#18181B',
  },
  dayNumberTextHero: {
    fontSize: 9.5,
  },
});

