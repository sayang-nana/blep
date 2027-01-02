import React, { useEffect, useState, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Image,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  TouchableWithoutFeedback,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SUPABASE_URL } from '../../lib/supabase';
import { Haptics } from '../../utils/haptics';

export const STICKER_BUCKET_PUBLIC_BASE = `${SUPABASE_URL}/storage/v1/object/public/scrapbook-stickers`;
export const STICKER_CATALOG_URL = `${STICKER_BUCKET_PUBLIC_BASE}/catalog.json`;

export interface RemoteStickerItem {
  id: string;
  label: string;
  url: string;
  width?: number;
  height?: number;
  isLocal?: boolean;
}

export interface RemoteStickerPack {
  id: string;
  name: string;
  icon?: string;
  stickers: RemoteStickerItem[];
}

interface StickerCatalogResponse {
  version?: number;
  packs: RemoteStickerPack[];
}

let cachedPacks: RemoteStickerPack[] | null = null;

const getPackIconName = (icon?: string): keyof typeof Ionicons.glyphMap => {
  switch (icon) {
    case 'pin':
      return 'pin-outline';
    case 'ribbon':
      return 'ribbon-outline';
    case 'flower':
      return 'flower-outline';
    case 'sparkles':
      return 'sparkles-outline';
    default:
      return 'pricetag-outline';
  }
};

interface ScrapbookStickerDrawerProps {
  visible: boolean;
  onClose: () => void;
  onSelectSticker: (sticker: RemoteStickerItem) => void;
}

export const ScrapbookStickerDrawer: React.FC<ScrapbookStickerDrawerProps> = ({
  visible,
  onClose,
  onSelectSticker,
}) => {
  const insets = useSafeAreaInsets();
  const [packs, setPacks] = useState<RemoteStickerPack[]>(cachedPacks || []);
  const [activePackId, setActivePackId] = useState<string>(cachedPacks?.[0]?.id || 'pins');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async (force = false) => {
    if (!force && cachedPacks && cachedPacks.length > 0) {
      setPacks(cachedPacks);
      setActivePackId((prev) =>
        cachedPacks!.some((p) => p.id === prev) ? prev : cachedPacks![0].id
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${STICKER_CATALOG_URL}?t=${Math.floor(Date.now() / 60000)}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as StickerCatalogResponse;
      const nextPacks = Array.isArray(data?.packs)
        ? data.packs.filter((p) => Array.isArray(p.stickers) && p.stickers.length > 0)
        : [];
      if (nextPacks.length === 0) {
        throw new Error('No sticker packs found yet.');
      }
      cachedPacks = nextPacks;
      setPacks(nextPacks);
      setActivePackId((prev) =>
        nextPacks.some((p) => p.id === prev) ? prev : nextPacks[0].id
      );
    } catch {
      setError('Stickers are still loading or not uploaded yet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      loadCatalog(false);
    }
  }, [visible, loadCatalog]);

  const handlePickFromGallery = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.9,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      const asset = res.assets[0];
      onSelectSticker({
        id: `custom-${Date.now()}`,
        label: 'Sticker',
        url: asset.uri,
        width: asset.width || 300,
        height: asset.height || 300,
        isLocal: true,
      });
      onClose();
    } catch {}
  };

  const activePack = packs.find((p) => p.id === activePackId) || packs[0];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={styles.dismissArea} />
        </TouchableWithoutFeedback>

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.handle} />

          {/* Header */}
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>Stickers</Text>
              <Text style={styles.subtitle}>Tap any cutout to pin on the wall</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handlePickFromGallery}
                style={styles.galleryBtn}
              >
                <Ionicons name="image-outline" size={14} color="#18181B" />
                <Text style={styles.galleryBtnText}>Gallery</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityLabel="Close stickers"
              >
                <Ionicons name="close" size={18} color="#18181B" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Pack tabs */}
          {packs.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.packRow}
            >
              {packs.map((pack) => {
                const isActive = pack.id === activePack?.id;
                return (
                  <TouchableOpacity
                    key={pack.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      try {
                        Haptics.selectionAsync();
                      } catch {}
                      setActivePackId(pack.id);
                    }}
                    style={[styles.packPill, isActive && styles.packPillActive]}
                  >
                    <Ionicons
                      name={getPackIconName(pack.icon)}
                      size={14}
                      color={isActive ? '#FFFFFF' : '#57534E'}
                    />
                    <Text style={[styles.packPillText, isActive && styles.packPillTextActive]}>
                      {pack.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Content */}
          {loading && packs.length === 0 ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="small" color="#18181B" />
              <Text style={styles.stateText}>Loading sticker packs…</Text>
            </View>
          ) : error && packs.length === 0 ? (
            <View style={styles.stateBox}>
              <Ionicons name="cloud-offline-outline" size={26} color="#78716C" />
              <Text style={styles.stateText}>{error}</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => loadCatalog(true)}
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.grid}
            >
              {(activePack?.stickers || []).map((sticker) => (
                <TouchableOpacity
                  key={sticker.id}
                  activeOpacity={0.78}
                  onPress={() => {
                    try {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    } catch {}
                    onSelectSticker(sticker);
                    onClose();
                  }}
                  style={styles.stickerTile}
                >
                  <Image
                    source={{ uri: sticker.url }}
                    style={styles.stickerPreview}
                    resizeMode="contain"
                  />
                  <Text style={styles.stickerLabel} numberOfLines={1}>
                    {sticker.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 24, 27, 0.34)',
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: '#FCF8F0',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 18,
    maxHeight: '62%',
    borderTopWidth: 1,
    borderColor: '#E7E0D2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 18,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D6CEC0',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    color: '#78716C',
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  galleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F2ECE1',
    borderWidth: 1,
    borderColor: '#E2D8C7',
  },
  galleryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#18181B',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F2ECE1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  packRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 12,
  },
  packPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F2ECE1',
    borderWidth: 1,
    borderColor: '#E5DCCB',
  },
  packPillActive: {
    backgroundColor: '#18181B',
    borderColor: '#18181B',
  },
  packPillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#57534E',
  },
  packPillTextActive: {
    color: '#FFFFFF',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 12,
    paddingTop: 2,
  },
  stickerTile: {
    width: '31.2%',
    aspectRatio: 0.94,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#ECE4D7',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  stickerPreview: {
    width: '86%',
    height: '74%',
  },
  stickerLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#57534E',
    marginTop: 4,
  },
  stateBox: {
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  stateText: {
    fontSize: 13,
    color: '#78716C',
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#18181B',
  },
  retryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
