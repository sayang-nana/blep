import React, { useMemo } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { PostageStamp } from './PostageStamp';
import { StampDayRecord } from '../../types/stamp';

interface FannedStampStackProps {
  stamps: StampDayRecord[];
  onSelectStamp: (stamp: StampDayRecord) => void;
}

export const FannedStampStack: React.FC<FannedStampStackProps> = ({
  stamps,
  onSelectStamp,
}) => {
  if (!stamps || stamps.length === 0) return null;

  // Use up to 5 stamps
  const fanItems = stamps.slice(0, 5);
  const total = fanItems.length;

  // Arrange stamps so the newest drop (fanItems[0]) is always front-and-center
  // Older drops fan out symmetrically behind it on the left and right sides
  const orderedStamps = useMemo(() => {
    if (total === 5) return [fanItems[3], fanItems[1], fanItems[0], fanItems[2], fanItems[4]];
    if (total === 4) return [fanItems[3], fanItems[1], fanItems[0], fanItems[2]];
    if (total === 3) return [fanItems[1], fanItems[0], fanItems[2]];
    if (total === 2) return [fanItems[1], fanItems[0]];
    return fanItems;
  }, [fanItems, total]);

  // Symmetrical curved arc (Compact hand for sweet-spot 74x98 hero stamps):
  // Center card sits at highest point (translateY: 0, 0° rotation, highest zIndex/elevation)
  // Outer cards flare outward symmetrically to left and right and dip lower on both sides
  const FAN_CONFIGS = [
    { rotate: '-16deg', translateX: -80, translateY: 12, zIndex: 4, elevation: 3 },
    { rotate: '-8deg',  translateX: -42, translateY: 4,  zIndex: 6, elevation: 4 },
    { rotate: '0deg',   translateX: 0,   translateY: 0,  zIndex: 10, elevation: 6 },
    { rotate: '8deg',   translateX: 42,  translateY: 4,  zIndex: 6, elevation: 4 },
    { rotate: '16deg',  translateX: 80,  translateY: 12, zIndex: 4, elevation: 3 },
  ];

  const centerIndex = total <= 2 ? total - 1 : Math.floor(total / 2);

  return (
    <View style={styles.container}>
      <View style={styles.fanStage}>
        {orderedStamps.map((stamp, idx) => {
          const isCenter = idx === centerIndex;
          // Center the fan configuration based on count
          const configIndex = Math.min(
            FAN_CONFIGS.length - 1,
            Math.max(0, idx + Math.floor((5 - total) / 2))
          );
          const config = FAN_CONFIGS[configIndex] || FAN_CONFIGS[2];

          return (
            <View
              key={stamp.dateString}
              style={[
                styles.stampWrapper,
                isCenter ? styles.centerStampWrapper : styles.flankStampWrapper,
                {
                  zIndex: config.zIndex,
                  elevation: isCenter ? 6 : config.elevation,
                  transform: [
                    { translateX: config.translateX },
                    { translateY: config.translateY },
                    { rotate: config.rotate },
                  ],
                },
              ]}
            >
              <PostageStamp
                record={stamp}
                size="hero"
                showBadge={false}
                showDayNumber={false}
                onPress={onSelectStamp}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 106,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  fanStage: {
    width: 245,
    height: 102,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  stampWrapper: {
    position: 'absolute',
  },
  flankStampWrapper: {
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  centerStampWrapper: {
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.16,
        shadowRadius: 12,
      },
      android: {
        elevation: 6,
      },
    }),
  },
});

