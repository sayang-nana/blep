import React from 'react';
import {
  View,
  Text,
  Modal,
  Image,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, MapPin } from 'lucide-react-native';

interface PhotoLightboxModalProps {
  visible: boolean;
  imageUrl: string | null;
  caption?: string;
  locationTag?: string;
  onClose: () => void;
}

export const PhotoLightboxModal: React.FC<PhotoLightboxModalProps> = ({
  visible,
  imageUrl,
  caption,
  locationTag,
  onClose,
}) => {
  const insets = useSafeAreaInsets();

  if (!imageUrl) return null;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      onRequestClose={onClose}
    >
      <StatusBar barStyle="light-content" {...({ backgroundColor: '#000000' } as any)} />
      <View style={styles.lightboxContainer}>
        {/* Top Header Bar with Clean '✕' at Top-Left */}
        <View style={[styles.topControls, { paddingTop: Math.max(insets.top + 10, 20) }]}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityLabel="Close fullscreen image"
          >
            <X size={20} color="#FFFFFF" strokeWidth={2.5} />
          </TouchableOpacity>

          {locationTag && (
            <View style={styles.locationTagPill}>
              <MapPin size={11} color="#FFFFFF" />
              <Text style={styles.locationTagText}>{locationTag}</Text>
            </View>
          )}
        </View>

        {/* Centered High-Resolution Contain Image */}
        <TouchableOpacity
          activeOpacity={1}
          onPress={onClose}
          style={styles.imageStage}
        >
          <Image
            source={{ uri: imageUrl }}
            style={styles.containImage}
            resizeMode="contain"
          />
        </TouchableOpacity>

        {/* Bottom Caption Pill */}
        {caption && (
          <View style={[styles.bottomCaptionTray, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}>
            <View style={styles.captionGlassBox}>
              <Text style={styles.captionText}>{caption}</Text>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  lightboxContainer: {
    flex: 1,
    backgroundColor: '#000000', // Dark full-bleed background
    justifyContent: 'space-between',
  },
  topControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    zIndex: 10,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  locationTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  locationTagText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  imageStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: 8,
  },
  containImage: {
    width: '100%',
    height: '100%',
  },
  bottomCaptionTray: {
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  captionGlassBox: {
    backgroundColor: 'rgba(24, 24, 27, 0.78)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    maxWidth: 440,
    width: '100%',
  },
  captionText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 19,
  },
});
