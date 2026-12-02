import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Platform,
  TouchableWithoutFeedback,
  Share,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Share2, Download, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { StampDayRecord, StampMomentItem } from '../../types/stamp';
import { Video, ResizeMode } from '../quad/SafeVideo';
import { isVideoUrl } from '../../utils/thumbnailHelper';
import { isCurrentUser } from '../../data/mockStudentProfiles';
import { useVaultStore } from '../../store/vaultStore';
import { useCachedMediaUri } from '../../utils/mediaCache';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const CARD_WIDTH = Math.min(356, SCREEN_WIDTH - 28);

interface StampInspectModalProps {
  stamp: StampDayRecord | null;
  visible: boolean;
  onClose: () => void;
}

export const StampInspectModal: React.FC<StampInspectModalProps> = ({
  stamp,
  visible,
  onClose,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const userProfile = useVaultStore((state) => state.userProfile);

  const activeMediaUri = stamp?.moments?.[activeIdx]?.mediaUri || stamp?.mediaUri || stamp?.thumbnailUri;
  const cachedMediaUri = useCachedMediaUri(activeMediaUri);

  // Reset index when stamp opens or changes
  useEffect(() => {
    setActiveIdx(0);
  }, [stamp?.dateString]);

  if (!stamp) return null;

  const moments: StampMomentItem[] =
    stamp.moments && stamp.moments.length > 0
      ? stamp.moments
      : [
          {
            id: stamp.dateString,
            mediaUri: stamp.mediaUri || stamp.thumbnailUri || '',
            thumbnailUri: stamp.thumbnailUri || stamp.mediaUri || '',
            mediaType: stamp.mediaType || 'image',
            videoUri: stamp.videoUri,
            caption: stamp.caption,
            location: stamp.location || 'Campus Quad',
            authorName: stamp.authorName,
            authorHandle: stamp.authorHandle,
            authorAvatar: stamp.authorAvatar,
          },
        ];

  const totalMoments = moments.length;
  const currentMoment = moments[activeIdx] || moments[0];
  const isVideo =
    currentMoment.mediaType === 'video' ||
    Boolean(currentMoment.videoUri) ||
    isVideoUrl(currentMoment.mediaUri) ||
    isVideoUrl(currentMoment.thumbnailUri);
  const videoSourceUri = currentMoment.videoUri || (isVideo ? currentMoment.mediaUri : undefined);

  // Format date readable: "28 October 2026"
  const formattedDate = (() => {
    try {
      const parts = stamp.dateString.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      const date = new Date(y, m, d);
      const monthStr = date.toLocaleDateString('en-US', { month: 'long' });
      return `${d} ${monthStr} ${y}`;
    } catch {
      return stamp.dateString;
    }
  })();

  const isSelf = isCurrentUser(currentMoment) || isCurrentUser(stamp);
  const authorAvatar =
    (isSelf ? userProfile.avatarUri : undefined) ||
    currentMoment.authorAvatar ||
    stamp.authorAvatar ||
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150';
  const authorHandle =
    (isSelf ? userProfile.username : undefined) ||
    currentMoment.authorHandle ||
    stamp.authorHandle ||
    '@campus';

  const handleNext = () => {
    if (activeIdx < totalMoments - 1) {
      setActiveIdx((i) => i + 1);
    } else {
      setActiveIdx(0);
    }
  };

  const handlePrev = () => {
    if (activeIdx > 0) {
      setActiveIdx((i) => i - 1);
    } else {
      setActiveIdx(totalMoments - 1);
    }
  };

  const handleShare = async () => {
    try {
      const shareMessage = `Campus Memory · ${formattedDate}\n${
        currentMoment.caption ? `"${currentMoment.caption}"\n` : ''
      }${currentMoment.location ? `📍 ${currentMoment.location}\n` : ''}${
        currentMoment.mediaUri || currentMoment.thumbnailUri
      }`;
      await Share.share({ message: shareMessage.trim() });
    } catch {
      // User cancelled
    }
  };

  const handleDownload = async () => {
    try {
      const shareMessage = `Campus Memory · ${formattedDate}\n${
        currentMoment.caption ? `"${currentMoment.caption}"` : ''
      }`;
      await Share.share({
        message: shareMessage.trim(),
        url: currentMoment.mediaUri || currentMoment.thumbnailUri,
      });
    } catch {
      // User cancelled
    }
  };

  return (
    <Modal
      animationType="fade"
      transparent
      visible={visible}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
            {/* 1. The Perforated Stamp Canvas (Backdrop Layer) */}
            <View style={styles.postcardCard}>
              {/* Archival Stamp Canvas Inner Dotted/Dashed Perforated Rim */}
              <View style={styles.stampCanvasInner}>
                {/* 1. Clean Top Header: Left: Date / Counter Pill, Right: Single Close Button (×) */}
                <View style={styles.headerRow}>
                  <View style={styles.dateBlock}>
                    <Text style={styles.dateText}>{formattedDate}</Text>
                    {totalMoments > 1 && (
                      <View style={styles.momentCountPill}>
                        <Text style={styles.momentCountPillText}>
                          {activeIdx + 1}/{totalMoments}
                        </Text>
                      </View>
                    )}
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.65}
                    onPress={onClose}
                    style={styles.closeBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Close memory inspection"
                  >
                    <Ionicons name="close" size={17} color="#57534E" />
                  </TouchableOpacity>
                </View>

                {/* Segmented bar for multi-moment days */}
                {totalMoments > 1 && (
                  <View style={styles.segmentedProgressBar}>
                    {moments.map((_, i) => (
                      <View
                        key={`seg-${i}`}
                        style={[
                          styles.segmentTick,
                          i === activeIdx && styles.segmentTickActive,
                        ]}
                      />
                    ))}
                  </View>
                )}

                {/* Campus Spot Location Tag */}
                {currentMoment.location ? (
                  <View style={styles.marginaliaContainer}>
                    <Text style={styles.marginaliaText} numberOfLines={1}>
                      📍 {currentMoment.location}
                    </Text>
                  </View>
                ) : null}

                {/* 2. The Classic Polaroid Photo Card */}
                <View style={styles.polaroidCard}>
                  {/* Photo / Video Viewport: 3:4 aspect ratio */}
                  <View style={styles.photoViewport}>
                    {isVideo && (videoSourceUri || currentMoment.mediaUri) ? (
                      <Video
                        source={{ uri: videoSourceUri || currentMoment.mediaUri }}
                        style={styles.mediaImage}
                        resizeMode={ResizeMode.COVER}
                        shouldPlay
                        isLooping
                        isMuted={isMuted}
                        fallbackUri={
                          (currentMoment.thumbnailUri && !isVideoUrl(currentMoment.thumbnailUri) ? currentMoment.thumbnailUri : undefined) ||
                          (stamp.thumbnailUri && !isVideoUrl(stamp.thumbnailUri) ? stamp.thumbnailUri : undefined) ||
                          (!isVideoUrl(currentMoment.mediaUri) ? currentMoment.mediaUri : undefined)
                        }
                      />
                    ) : (
                      <Image
                        source={{ uri: cachedMediaUri || currentMoment.mediaUri || currentMoment.thumbnailUri }}
                        style={styles.mediaImage}
                        resizeMode="cover"
                      />
                    )}

                    {/* Multi-item left / right touch navigation overlays */}
                    {totalMoments > 1 && (
                      <>
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={handlePrev}
                          style={styles.navArrowLeft}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                          <ChevronLeft size={16} color="#FFFFFF" strokeWidth={2.6} />
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={handleNext}
                          style={styles.navArrowRight}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                          <ChevronRight size={16} color="#FFFFFF" strokeWidth={2.6} />
                        </TouchableOpacity>
                      </>
                    )}

                    {/* Audio Mute / Unmute Toggle for Video */}
                    {isVideo && (
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setIsMuted((m) => !m)}
                        style={styles.soundToggleBtn}
                      >
                        <Ionicons
                          name={isMuted ? 'volume-mute' : 'volume-high'}
                          size={13}
                          color="#FFFFFF"
                        />
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Author Info & Caption in the Polaroid Chin */}
                  <View style={styles.polaroidChin}>
                    {/* User Row: Avatar + Username */}
                    <View style={styles.authorRow}>
                      <Image source={{ uri: authorAvatar }} style={styles.authorAvatar} />
                      <Text style={styles.authorHandleText}>{authorHandle}</Text>
                    </View>

                    {/* Signed Caption */}
                    {currentMoment.caption ? (
                      <Text style={styles.captionText} numberOfLines={2}>
                        “{currentMoment.caption}”
                      </Text>
                    ) : null}
                  </View>
                </View>

                {/* 3. Bottom Utility Action Row: Aligned to Bottom Right with Download & Share */}
                <View style={styles.bottomUtilityRow}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={handleDownload}
                    style={styles.utilityActionBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Download memory"
                  >
                    <Download size={15} color="#57534E" strokeWidth={2.2} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={handleShare}
                    style={styles.utilityActionBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Share memory card"
                  >
                    <Share2 size={15} color="#57534E" strokeWidth={2.2} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 14, 12, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
  },
  postcardCard: {
    width: CARD_WIDTH,
    backgroundColor: '#FBFBF9',
    borderRadius: 18,
    padding: 8,
    borderWidth: 1.5,
    borderColor: '#E7E2D8',
    overflow: 'hidden',
    position: 'relative',
    ...Platform.select({
      ios: {
        shadowColor: '#171412',
        shadowOffset: { width: 0, height: 18 },
        shadowOpacity: 0.28,
        shadowRadius: 28,
      },
      android: {
        elevation: 16,
      },
    }),
  },
  stampCanvasInner: {
    borderWidth: 1.2,
    borderColor: 'rgba(168, 150, 132, 0.35)',
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  dateBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateText: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    color: '#1C1917',
    letterSpacing: -0.2,
  },
  momentCountPill: {
    backgroundColor: '#8B5CF6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  momentCountPillText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  segmentedProgressBar: {
    flexDirection: 'row',
    gap: 4,
    width: '100%',
    marginBottom: 8,
  },
  segmentTick: {
    flex: 1,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  segmentTickActive: {
    backgroundColor: '#8B5CF6',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  marginaliaContainer: {
    marginBottom: 8,
  },
  marginaliaText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#78716C',
    letterSpacing: -0.1,
  },
  polaroidCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 10,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  photoViewport: {
    width: '100%',
    aspectRatio: 3 / 4,
    maxHeight: Math.min(380, Math.round(SCREEN_HEIGHT * 0.46)),
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#18181B',
    position: 'relative',
  },
  mediaImage: {
    width: '100%',
    height: '100%',
  },
  navArrowLeft: {
    position: 'absolute',
    left: 8,
    top: '50%',
    transform: [{ translateY: -16 }],
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  navArrowRight: {
    position: 'absolute',
    right: 8,
    top: '50%',
    transform: [{ translateY: -16 }],
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  soundToggleBtn: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  polaroidChin: {
    paddingTop: 10,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 4,
  },
  authorAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E7E5E4',
  },
  authorHandleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#44403C',
  },
  captionText: {
    fontSize: 13,
    color: '#334155',
    fontStyle: 'italic',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    lineHeight: 18,
  },
  bottomUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  utilityActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
