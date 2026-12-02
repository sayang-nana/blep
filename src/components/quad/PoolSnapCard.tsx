import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { QuadPost } from '../../types/quad';
import { WashiTape } from './WashiTape';
import { Video, ResizeMode } from './SafeVideo';

export type CardAspect = '4:5' | '1:1' | '3:4';

interface PoolSnapCardProps {
  post: QuadPost;
  aspect?: CardAspect;
  rotation?: number;
  width?: number;
  showTape?: boolean;
  isTopLayer?: boolean;
  style?: StyleProp<ViewStyle>;
  onTapCard: () => void;
}

export const PoolSnapCard: React.FC<PoolSnapCardProps> = ({
  post,
  aspect = '1:1',
  rotation = 0,
  width = 145,
  showTape = true,
  isTopLayer = false,
  style,
  onTapCard,
}) => {
  const aspectRatioVal =
    aspect === '4:5' ? 4 / 5 : aspect === '3:4' ? 3 / 4 : 1 / 1;

  const tapeColor = post.tapeColor || '#BAE6FD';
  const authorDisplayName = post.author || post.authorName || 'Campus Student';
  const authorAvatarUri =
    post.avatar ||
    post.authorAvatar ||
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100';
  const rawImageUri =
    post.image ||
    post.imageUrl ||
    'https://images.unsplash.com/photo-1525921429624-479b6a26d84d?auto=format&fit=crop&w=600&q=80';

  return (
    <Animated.View
      style={[
        styles.outerWrapper,
        {
          width,
          transform: [{ rotate: `${rotation}deg` }],
          zIndex: isTopLayer ? 9999 : 1,
        },
        style,
      ]}
    >
      {/* Centered Dynamic Pastel Washi Tape Strip on Top Edge */}
      {showTape && (
        <WashiTape
          color={tapeColor}
          width={48}
          height={16}
          rotation={-1.8}
          top={-9}
          opacity={0.9}
        />
      )}

      <TouchableOpacity
        activeOpacity={0.92}
        onPress={onTapCard}
        style={[styles.cardFrame, isTopLayer && styles.cardFrameTopLayer]}
        accessibilityLabel={`View print by ${authorDisplayName}: ${post.caption}`}
      >
        {/* Photo Container: Natural Polaroid proportions with cover aspect ratio */}
        <View style={[styles.photoContainer, { aspectRatio: aspectRatioVal }]}>
          {post.mediaType === 'video' && post.videoUri ? (
            <Video
              source={{ uri: post.videoUri }}
              style={styles.photoImage}
              resizeMode={ResizeMode.COVER}
              isLooping
              isMuted
              shouldPlay
              fallbackUri={rawImageUri}
            />
          ) : (
            <Image
              source={{ uri: rawImageUri }}
              style={styles.photoImage}
              resizeMode="cover"
            />
          )}
          {post.mediaType === 'video' && (
            <View style={styles.videoBadge}>
              <Text style={styles.videoBadgeText}>▶ 0:10</Text>
            </View>
          )}
        </View>

        {/* Authentic Polaroid / Postcard Chin */}
        <View style={styles.polaroidChin}>
          <View style={styles.authorRow}>
            <Image
              source={{ uri: authorAvatarUri }}
              style={styles.avatarImage}
            />
            <Text numberOfLines={1} style={styles.chinAuthor}>
              {authorDisplayName}
            </Text>
          </View>
          {post.caption ? (
            <Text numberOfLines={2} style={styles.chinCaption}>
              {post.caption}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    position: 'relative',
  },
  // Authentic instant-print postcard frame
  cardFrame: {
    backgroundColor: '#FFFFFF',
    padding: 7,
    paddingBottom: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(228, 228, 231, 0.7)',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  cardFrameTopLayer: {
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 10,
    borderColor: 'rgba(212, 212, 216, 0.9)',
  },
  photoContainer: {
    width: '100%',
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: '#E7E5E4',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  polaroidChin: {
    minHeight: 48,
    paddingTop: 8,
    paddingHorizontal: 2,
    justifyContent: 'flex-start',
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  avatarImage: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E4E4E7',
  },
  chinAuthor: {
    fontSize: 12,
    fontWeight: '700',
    color: '#18181B',
    flex: 1,
  },
  chinCaption: {
    fontSize: 11.5,
    color: '#4B5563',
    lineHeight: 15,
  },
  videoBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
