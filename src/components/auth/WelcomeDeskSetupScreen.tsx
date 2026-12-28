import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated as RNAnimated,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { CORNER_THEMES } from '../profile/ProfileModal';
import { IosEmoji } from '../profile/IosEmoji';
import { useVaultStore } from '../../store/vaultStore';
import { syncRemoteProfile, uploadMediaToSupabase } from '../../services/backendService';
import { safeHaptics } from '../../utils/haptics';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const REAL_STAGE_WIDTH = SCREEN_WIDTH - 40;
const REAL_STAGE_HEIGHT = 280;
const PREVIEW_STICKER_SIZE = 40;

const DISPLAY_FONT = Platform.select({
  web: "'Syne', sans-serif",
  default: 'Syne_800ExtraBold',
});

const PRESET_DEPARTMENTS = [
  'CSE',
  'IT',
  'ECE',
  'ME',
  'Design',
  'BBA',
  'MBA',
  'BCA',
  'B.Com',
];
const PRESET_YEARS = ['2024', '2025', '2026', '2027'];

const ABBREVIATION_MAP: Record<string, string> = {
  btech: 'B.Tech',
  'b.tech': 'B.Tech',
  mtech: 'M.Tech',
  'm.tech': 'M.Tech',
  bcom: 'B.Com',
  'b.com': 'B.Com',
  mcom: 'M.Com',
  'm.com': 'M.Com',
  bsc: 'B.Sc',
  'b.sc': 'B.Sc',
  msc: 'M.Sc',
  'm.sc': 'M.Sc',
  barch: 'B.Arch',
  'b.arch': 'B.Arch',
  bdes: 'B.Des',
  'b.des': 'B.Des',
  mdes: 'M.Des',
  'm.des': 'M.Des',
  bba: 'BBA',
  mba: 'MBA',
  bca: 'BCA',
  mca: 'MCA',
  cse: 'CSE',
  ece: 'ECE',
  eee: 'EEE',
  it: 'IT',
  me: 'ME',
  ce: 'CE',
  ai: 'AI/ML',
  aiml: 'AI/ML',
  'ai/ml': 'AI/ML',
  llb: 'LLB',
  mbbs: 'MBBS',
  bpharm: 'B.Pharm',
  'b.pharm': 'B.Pharm',
  ba: 'BA',
  ma: 'MA',
};

function formatDepartmentLabel(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const mapped = ABBREVIATION_MAP[cleaned.toLowerCase()];
  if (mapped) return mapped;
  if (/^[a-zA-Z]{2,4}$/.test(cleaned)) return cleaned.toUpperCase();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

interface DeskStickerOption {
  emojiId: string;
  title: string;
  char: string;
  code: string;
}

interface PlacedPreviewSticker extends DeskStickerOption {
  x: number;
  y: number;
  rotation: number;
}

const DESK_STICKERS: DeskStickerOption[] = [
  { emojiId: 'headphones', title: 'Headphones', char: '🎧', code: '1f3a7' },
  { emojiId: 'camera', title: 'Camera', char: '📷', code: '1f4f7' },
  { emojiId: 'coffee', title: 'Coffee', char: '☕', code: '2615' },
  { emojiId: 'laptop', title: 'MacBook', char: '💻', code: '1f4bb' },
  { emojiId: 'vinyl', title: 'Vinyl Disc', char: '💿', code: '1f4bf' },
  { emojiId: 'boba', title: 'Boba', char: '🧋', code: '1f9cb' },
  { emojiId: 'sparkles', title: 'Sparkles', char: '✨', code: '2728' },
  { emojiId: 'palette', title: 'Palette', char: '🎨', code: '1f3a8' },
  { emojiId: 'basketball', title: 'Basketball', char: '🏀', code: '1f3c0' },
  { emojiId: 'bolt', title: 'Zap', char: '⚡', code: '26a1' },
];

const DEFAULT_SLOTS = [
  { x: 18, y: 42, rotation: -12 },
  { x: -1, y: 42, rotation: 10 }, // x computed from card width
  { x: 24, y: 146, rotation: -8 },
  { x: -1, y: 146, rotation: 12 },
];

interface DraggablePreviewStickerProps {
  sticker: PlacedPreviewSticker;
  cardWidth: number;
  cardHeight: number;
  onMoveEnd: (emojiId: string, x: number, y: number) => void;
  setScrollEnabled: (enabled: boolean) => void;
}

const DraggablePreviewSticker: React.FC<DraggablePreviewStickerProps> = ({
  sticker,
  cardWidth,
  cardHeight,
  onMoveEnd,
  setScrollEnabled,
}) => {
  const pan = useRef(new RNAnimated.ValueXY({ x: sticker.x, y: sticker.y })).current;
  const scaleAnim = useRef(new RNAnimated.Value(1)).current;
  const posRef = useRef({ x: sticker.x, y: sticker.y });
  const boundsRef = useRef({ w: cardWidth, h: cardHeight });
  boundsRef.current = { w: cardWidth, h: cardHeight };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        setScrollEnabled(false);
        safeHaptics.impactLight();
        pan.setOffset({ x: posRef.current.x, y: posRef.current.y });
        pan.setValue({ x: 0, y: 0 });
        RNAnimated.spring(scaleAnim, {
          toValue: 1.15,
          friction: 6,
          tension: 140,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderMove: RNAnimated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false,
      }),
      onPanResponderRelease: (_evt, g) => {
        pan.flattenOffset();
        setScrollEnabled(true);
        RNAnimated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          tension: 120,
          useNativeDriver: true,
        }).start();
        const maxX = Math.max(4, boundsRef.current.w - PREVIEW_STICKER_SIZE - 4);
        const maxY = Math.max(4, boundsRef.current.h - PREVIEW_STICKER_SIZE - 4);
        const finalX = Math.round(Math.max(4, Math.min(maxX, posRef.current.x + g.dx)));
        const finalY = Math.round(Math.max(4, Math.min(maxY, posRef.current.y + g.dy)));
        posRef.current = { x: finalX, y: finalY };
        pan.setValue({ x: finalX, y: finalY });
        onMoveEnd(sticker.emojiId, finalX, finalY);
      },
      onPanResponderTerminate: () => {
        pan.flattenOffset();
        setScrollEnabled(true);
        RNAnimated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          tension: 120,
          useNativeDriver: true,
        }).start();
        pan.setValue({ x: posRef.current.x, y: posRef.current.y });
      },
    })
  ).current;

  return (
    <RNAnimated.View
      {...responder.panHandlers}
      style={[
        styles.draggableSticker,
        {
          transform: [
            { translateX: pan.x },
            { translateY: pan.y },
            { rotate: `${sticker.rotation}deg` },
            { scale: scaleAnim },
          ],
        },
      ]}
    >
      <IosEmoji char={sticker.char} code={sticker.code} size={PREVIEW_STICKER_SIZE} />
    </RNAnimated.View>
  );
};

interface WelcomeDeskSetupScreenProps {
  onComplete: () => void;
}

export const WelcomeDeskSetupScreen: React.FC<WelcomeDeskSetupScreenProps> = ({
  onComplete,
}) => {
  const insets = useSafeAreaInsets();
  const currentUserId = useVaultStore((s) => s.currentUserId);
  const campusId = useVaultStore((s) => s.campusId);
  const userProfile = useVaultStore((s) => s.userProfile);
  const setUserProfile = useVaultStore((s) => s.setUserProfile);
  const showStreakToast = useVaultStore((s) => s.showStreakToast);

  const [avatarUri, setAvatarUri] = useState<string>(userProfile.avatarUri || '');
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [isCustomDept, setIsCustomDept] = useState(false);
  const [customDeptInput, setCustomDeptInput] = useState('');
  const [gradYear, setGradYear] = useState<string>('');
  const [themeId, setThemeId] = useState<string>(userProfile.themeId || 'parchment');
  const [pickedStickers, setPickedStickers] = useState<PlacedPreviewSticker[]>([]);
  const [cardSize, setCardSize] = useState({ w: Math.min(SCREEN_WIDTH - 40, 380), h: 240 });
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const activeTheme = useMemo(
    () => CORNER_THEMES.find((t) => t.id === themeId) || CORNER_THEMES[0],
    [themeId]
  );
  const isDarkTheme = activeTheme.id === 'midnight';

  const displayName = userProfile.name || 'You';
  const firstName = displayName.trim().split(/\s+/)[0] || displayName;
  const handle = (userProfile.username || 'student').replace(/^@/, '');
  const disc = userProfile.discriminator || '2026';
  const initials = displayName.trim().slice(0, 2).toUpperCase();

  const resolvedDept = isCustomDept ? formatDepartmentLabel(customDeptInput) : selectedDept;
  const deptLabel = resolvedDept && gradYear ? `${resolvedDept} '${gradYear.slice(-2)}` : resolvedDept || '';

  const handleToggleSticker = (sticker: DeskStickerOption) => {
    safeHaptics.impactLight();
    setPickedStickers((prev) => {
      const exists = prev.some((s) => s.emojiId === sticker.emojiId);
      if (exists) return prev.filter((s) => s.emojiId !== sticker.emojiId);

      const nextList = prev.length >= 4 ? prev.slice(1) : prev;
      const slotIdx = nextList.length % DEFAULT_SLOTS.length;
      const slot = DEFAULT_SLOTS[slotIdx];
      const spawnX =
        slot.x < 0
          ? Math.max(12, cardSize.w - PREVIEW_STICKER_SIZE - 18)
          : slot.x;
      const spawnY = Math.min(Math.max(36, cardSize.h - PREVIEW_STICKER_SIZE - 18), slot.y);

      return [
        ...nextList,
        {
          ...sticker,
          x: spawnX,
          y: spawnY,
          rotation: slot.rotation,
        },
      ];
    });
  };

  const handleStickerMoveEnd = (emojiId: string, x: number, y: number) => {
    setPickedStickers((prev) =>
      prev.map((s) => (s.emojiId === emojiId ? { ...s, x, y } : s))
    );
  };

  const handlePickPhoto = async () => {
    try {
      safeHaptics.impactLight();
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.78,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setAvatarUri(result.assets[0].uri);
      }
    } catch {}
  };

  const handleEnterCampus = async () => {
    if (saving) return;
    if (!resolvedDept || resolvedDept.length < 2) {
      setErrorMsg('Please select or type your department first.');
      safeHaptics.impactLight();
      return;
    }
    if (!gradYear) {
      setErrorMsg('Please pick your graduation year.');
      safeHaptics.impactLight();
      return;
    }

    setErrorMsg(null);
    setSaving(true);
    safeHaptics.impactMedium();
    try {
      let finalAvatar = avatarUri;
      if (finalAvatar && !finalAvatar.startsWith('http://') && !finalAvatar.startsWith('https://')) {
        const uploaded = await uploadMediaToSupabase(finalAvatar, 'avatars');
        if (uploaded) finalAvatar = uploaded;
      }

      // Map preview sticker coordinates proportionally onto the real ProfileModal stage
      const scaleX = REAL_STAGE_WIDTH / Math.max(1, cardSize.w);
      const scaleY = REAL_STAGE_HEIGHT / Math.max(1, cardSize.h);
      const placedEmojis =
        pickedStickers.length > 0
          ? pickedStickers.map((s, idx) => ({
              id: `welcome-${s.emojiId}-${idx}`,
              emojiId: s.emojiId,
              title: s.title,
              char: s.char,
              code: s.code,
              x: Math.round(Math.max(4, Math.min(REAL_STAGE_WIDTH - 48, s.x * scaleX))),
              y: Math.round(Math.max(4, Math.min(REAL_STAGE_HEIGHT - 48, s.y * scaleY))),
              rotation: s.rotation,
              size: 46,
            }))
          : undefined;

      const updates: Record<string, any> = {
        avatarUri: finalAvatar || '',
        department: `${resolvedDept} '${gradYear.slice(-2)}`,
        themeId,
      };
      if (placedEmojis) {
        updates.placedEmojis = placedEmojis;
      }

      setUserProfile(updates);
      if (currentUserId) {
        await syncRemoteProfile(currentUserId, { ...userProfile, ...updates }, campusId || undefined);
      }
      showStreakToast(`Welcome to ble;p, ${firstName}!`);
    } catch {
      // Never trap a brand-new user on the welcome gate
    } finally {
      setSaving(false);
      onComplete();
    }
  };

  return (
    <View style={styles.root}>
      {/* Subtle dotted parchment paper backdrop matching AuthScreen */}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <Pattern id="blepDotGrid" width={22} height={22} patternUnits="userSpaceOnUse">
            <Circle cx={2} cy={2} r={1.15} fill="#DDD5C5" />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="#F8F5EE" />
        <Rect width="100%" height="100%" fill="url(#blepDotGrid)" />
      </Svg>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Bar */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) + 6 }]}>
          <View style={styles.brandBadge}>
            <Text style={styles.brandBadgeText}>ble;p</Text>
          </View>
          <View style={styles.stepPill}>
            <Text style={styles.stepPillText}>Final step</Text>
          </View>
        </View>

        <ScrollView
          scrollEnabled={scrollEnabled}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 22) + 20 },
          ]}
        >
          {/* Headline */}
          <Text style={styles.heroTitle}>make your desk yours</Text>
          <View style={styles.limeTag}>
            <Text style={styles.limeTagText}>one last fun step</Text>
          </View>

          {/* Live Interactive Profile Desk Preview */}
          <View
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width > 0 && height > 0) {
                setCardSize({ w: width, h: height });
              }
            }}
            style={[
              styles.previewCard,
              {
                backgroundColor: activeTheme.bg,
                borderColor: activeTheme.borderColor,
              },
            ]}
          >
            <View style={styles.previewCornerRow}>
              <Text style={[styles.previewCornerLabel, { color: activeTheme.textSecondary }]}>
                ✦ {firstName.toUpperCase()}&apos;S DESK ✦
              </Text>
              <View
                style={[
                  styles.previewCampusChip,
                  {
                    backgroundColor: isDarkTheme ? 'rgba(255,255,255,0.08)' : activeTheme.cardBg,
                    borderColor: activeTheme.borderColor,
                  },
                ]}
              >
                <Text style={[styles.previewCampusChipText, { color: activeTheme.textSecondary }]}>
                  {campusId || 'campus'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handlePickPhoto}
              style={styles.avatarTapWrap}
            >
              <View
                style={[
                  styles.avatarFrame,
                  {
                    backgroundColor: activeTheme.cardBg,
                    borderColor: activeTheme.borderColor,
                  },
                ]}
              >
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
                ) : (
                  <View style={styles.avatarInitialsWrap}>
                    <Text style={[styles.avatarInitials, { color: activeTheme.accent }]}>
                      {initials}
                    </Text>
                  </View>
                )}
              </View>
              <View style={[styles.cameraPill, { backgroundColor: activeTheme.accent }]}>
                <Ionicons name="camera" size={13} color="#FFFFFF" />
                <Text style={styles.cameraPillText}>
                  {avatarUri ? 'change' : 'add photo'}
                </Text>
              </View>
            </TouchableOpacity>

            <Text style={[styles.previewName, { color: activeTheme.textPrimary }]}>
              Hi, I&apos;m {displayName}
            </Text>
            <Text style={[styles.previewHandle, { color: activeTheme.textSecondary }]}>
              @{handle}
              <Text style={{ color: activeTheme.accent }}>#{disc}</Text>
            </Text>

            <View
              style={[
                styles.previewDeptPill,
                {
                  backgroundColor: isDarkTheme ? 'rgba(255,255,255,0.08)' : activeTheme.cardBg,
                  borderColor: deptLabel ? activeTheme.borderColor : activeTheme.accent,
                },
              ]}
            >
              <Text
                style={[
                  styles.previewDeptText,
                  { color: deptLabel ? activeTheme.textPrimary : activeTheme.accent },
                ]}
              >
                {deptLabel || 'Pick dept & year below'}
              </Text>
            </View>

            {/* Draggable iOS 3D Sticker Layer */}
            {pickedStickers.map((sticker) => (
              <DraggablePreviewSticker
                key={sticker.emojiId}
                sticker={sticker}
                cardWidth={cardSize.w}
                cardHeight={cardSize.h}
                onMoveEnd={handleStickerMoveEnd}
                setScrollEnabled={setScrollEnabled}
              />
            ))}
          </View>

          {pickedStickers.length > 0 && (
            <Text style={styles.dragHintText}>Drag stickers anywhere on your desk</Text>
          )}

          {/* Compact Customization Card */}
          <View style={styles.controlsCard}>
            {/* 1. Desk Theme */}
            <Text style={styles.sectionLabel}>DESK THEME</Text>
            <View style={styles.themeRow}>
              {CORNER_THEMES.map((t) => {
                const selected = t.id === themeId;
                return (
                  <TouchableOpacity
                    key={t.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      safeHaptics.impactLight();
                      setThemeId(t.id);
                    }}
                    style={[
                      styles.themeSwatchOuter,
                      selected && { borderColor: '#18181B' },
                    ]}
                  >
                    <View
                      style={[
                        styles.themeSwatchInner,
                        {
                          backgroundColor: t.id === 'midnight' ? '#0F1117' : t.bg,
                          borderColor: t.borderColor,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.themeSwatchDot,
                          { backgroundColor: t.accent },
                        ]}
                      />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 2. Mandatory Department & Year (Wrapped — every chip + "+ Other" visible) */}
            <View style={styles.labelRow}>
              <Text style={styles.sectionLabel}>DEPARTMENT &amp; CLASS</Text>
              <Text style={styles.requiredTag}>REQUIRED</Text>
            </View>
            <View style={[styles.chipRow, { marginBottom: 10 }]}>
              {PRESET_DEPARTMENTS.map((dept) => {
                const active = !isCustomDept && selectedDept === dept;
                return (
                  <TouchableOpacity
                    key={dept}
                    activeOpacity={0.8}
                    onPress={() => {
                      safeHaptics.impactLight();
                      setIsCustomDept(false);
                      setSelectedDept(dept);
                      setErrorMsg(null);
                    }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {dept}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  safeHaptics.impactLight();
                  setIsCustomDept(true);
                  setErrorMsg(null);
                }}
                style={[styles.chip, styles.otherChip, isCustomDept && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    styles.otherChipText,
                    isCustomDept && styles.chipTextActive,
                  ]}
                >
                  + Other
                </Text>
              </TouchableOpacity>
            </View>

            {isCustomDept && (
              <View style={{ marginBottom: 10 }}>
                <TextInput
                  value={customDeptInput}
                  onChangeText={(txt) => {
                    setCustomDeptInput(txt);
                    setErrorMsg(null);
                  }}
                  placeholder="Type your dept (e.g. btech, bcom, ba)"
                  placeholderTextColor="#A8A29E"
                  maxLength={18}
                  style={styles.customDeptInput}
                  autoCapitalize="words"
                />
                {customDeptInput.trim().length > 0 && (
                  <Text style={styles.formattedHint}>
                    Will show as:{' '}
                    <Text style={{ fontWeight: '800', color: '#18181B' }}>
                      {formatDepartmentLabel(customDeptInput)}
                    </Text>
                  </Text>
                )}
              </View>
            )}

            <View style={[styles.chipRow, { marginBottom: 14 }]}>
              {PRESET_YEARS.map((yr) => {
                const active = gradYear === yr;
                return (
                  <TouchableOpacity
                    key={yr}
                    activeOpacity={0.8}
                    onPress={() => {
                      safeHaptics.impactLight();
                      setGradYear(yr);
                      setErrorMsg(null);
                    }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      &apos;{yr.slice(-2)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 3. Real iOS Desk Stickers (Optional, up to 4, draggable) */}
            <View style={styles.labelRow}>
              <Text style={styles.sectionLabel}>DESK STICKERS</Text>
              <Text style={styles.optionalTag}>
                {pickedStickers.length > 0 ? `${pickedStickers.length}/4 PICKED` : 'OPTIONAL'}
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRowNoWrap}>
                {DESK_STICKERS.map((sticker) => {
                  const active = pickedStickers.some((s) => s.emojiId === sticker.emojiId);
                  return (
                    <TouchableOpacity
                      key={sticker.emojiId}
                      activeOpacity={0.8}
                      onPress={() => handleToggleSticker(sticker)}
                      style={[styles.stickerBtn, active && styles.stickerBtnActive]}
                    >
                      <IosEmoji char={sticker.char} code={sticker.code} size={26} />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          {errorMsg && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color="#B91C1C" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* Primary Enter Campus Button */}
          <TouchableOpacity
            activeOpacity={0.88}
            disabled={saving}
            onPress={handleEnterCampus}
            style={styles.enterBtn}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.enterBtnText}>Enter campus</Text>
                <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8F5EE',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  brandBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#FFFDF9',
    borderWidth: 1.5,
    borderColor: '#18181B',
  },
  brandBadgeText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.4,
  },
  stepPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 253, 249, 0.9)',
    borderWidth: 1,
    borderColor: '#DFD7C8',
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#57534E',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    alignItems: 'center',
  },
  heroTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 27,
    lineHeight: 31,
    color: '#18181B',
    textAlign: 'center',
    letterSpacing: -0.6,
    marginTop: 4,
  },
  limeTag: {
    marginTop: 8,
    marginBottom: 14,
    backgroundColor: '#C6F135',
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: 8,
    transform: [{ rotate: '-1.8deg' }],
  },
  limeTagText: {
    fontFamily: 'Caveat_700Bold',
    fontSize: 19,
    color: '#18181B',
  },
  previewCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
    alignItems: 'center',
    borderWidth: 1.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
    marginBottom: 8,
    position: 'relative',
    overflow: 'hidden',
  },
  draggableSticker: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: PREVIEW_STICKER_SIZE,
    height: PREVIEW_STICKER_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  dragHintText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#78716C',
    marginBottom: 10,
  },
  previewCornerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  previewCornerLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  previewCampusChip: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  previewCampusChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  avatarTapWrap: {
    alignItems: 'center',
    marginBottom: 11,
  },
  avatarFrame: {
    width: 88,
    height: 88,
    borderRadius: 26,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitialsWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 29,
    fontWeight: '800',
  },
  cameraPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -12,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  cameraPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  previewName: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  previewHandle: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  previewDeptPill: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  previewDeptText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  controlsCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFDF9',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
    marginTop: 6,
    marginBottom: 14,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: '#78716C',
    marginBottom: 8,
  },
  requiredTag: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#B45309',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    marginBottom: 8,
  },
  optionalTag: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#78716C',
    marginBottom: 8,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  themeSwatchOuter: {
    width: 44,
    height: 44,
    borderRadius: 16,
    padding: 2.5,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  themeSwatchInner: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeSwatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chipRowNoWrap: {
    flexDirection: 'row',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: '#F4F1EA',
    borderWidth: 1,
    borderColor: '#E5DFD3',
  },
  otherChip: {
    borderStyle: 'dashed',
    borderColor: '#A8A29E',
  },
  otherChipText: {
    color: '#18181B',
  },
  chipActive: {
    backgroundColor: '#18181B',
    borderColor: '#18181B',
    borderStyle: 'solid',
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#57534E',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  customDeptInput: {
    height: 42,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#E2DACB',
    paddingHorizontal: 13,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#18181B',
  },
  formattedHint: {
    fontSize: 11.5,
    color: '#78716C',
    marginTop: 5,
    marginLeft: 4,
  },
  stickerBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F4F1EA',
    borderWidth: 1.5,
    borderColor: '#E5DFD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerBtnActive: {
    backgroundColor: '#FFFDF9',
    borderColor: '#18181B',
    transform: [{ scale: 1.05 }],
  },
  errorBox: {
    width: '100%',
    maxWidth: 380,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#B91C1C',
  },
  enterBtn: {
    width: '100%',
    maxWidth: 380,
    height: 52,
    borderRadius: 999,
    backgroundColor: '#18181B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6,
  },
  enterBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
