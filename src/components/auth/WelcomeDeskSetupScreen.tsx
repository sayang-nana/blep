import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  KeyboardAvoidingView,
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
const REAL_STAGE_HEIGHT = 440;
const PREVIEW_STICKER_SIZE = 34;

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

// Exact 4 corner positions matched to ProfileModal's real 440px stage
const REAL_STAGE_CORNER_SLOTS = [
  { x: 20, y: 24, rotation: -10, size: 46 },
  { x: Math.max(20, REAL_STAGE_WIDTH - 66), y: 24, rotation: 8, size: 48 },
  { x: 22, y: REAL_STAGE_HEIGHT - 116, rotation: 5, size: 46 },
  { x: Math.max(22, REAL_STAGE_WIDTH - 68), y: REAL_STAGE_HEIGHT - 116, rotation: -4, size: 48 },
];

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
  const [pickedStickers, setPickedStickers] = useState<DeskStickerOption[]>([]);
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
      if (prev.length >= 4) return [...prev.slice(1), sticker];
      return [...prev, sticker];
    });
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

      const placedEmojis =
        pickedStickers.length > 0
          ? pickedStickers.map((s, idx) => {
              const slot = REAL_STAGE_CORNER_SLOTS[idx % REAL_STAGE_CORNER_SLOTS.length];
              return {
                id: `welcome-${s.emojiId}-${idx}`,
                emojiId: s.emojiId,
                title: s.title,
                char: s.char,
                code: s.code,
                x: slot.x,
                y: slot.y,
                rotation: slot.rotation,
                size: slot.size,
              };
            })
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
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          {/* Headline */}
          <Text style={styles.heroTitle}>make your desk yours</Text>
          <View style={styles.limeTag}>
            <Text style={styles.limeTagText}>one last fun step</Text>
          </View>

          {/* Compact Live Profile Desk Preview */}
          <View
            style={[
              styles.previewCard,
              {
                backgroundColor: activeTheme.bg,
                borderColor: activeTheme.borderColor,
              },
            ]}
          >
            {/* 4 Corner iOS Sticker Previews (matched to ProfileModal corners) */}
            {pickedStickers.map((sticker, idx) => {
              const slotStyle =
                idx === 0
                  ? styles.slotTopLeft
                  : idx === 1
                    ? styles.slotTopRight
                    : idx === 2
                      ? styles.slotBottomLeft
                      : styles.slotBottomRight;
              const rot = REAL_STAGE_CORNER_SLOTS[idx % 4].rotation;
              return (
                <View
                  key={sticker.emojiId}
                  pointerEvents="none"
                  style={[
                    styles.previewSticker,
                    slotStyle,
                    { transform: [{ rotate: `${rot}deg` }] },
                  ]}
                >
                  <IosEmoji char={sticker.char} code={sticker.code} size={PREVIEW_STICKER_SIZE} />
                </View>
              );
            })}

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
                <Ionicons name="camera" size={12} color="#FFFFFF" />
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
          </View>

          {/* Compact ProfileModal-Style Customize Dock */}
          <View style={styles.dockCard}>
            {/* Row 1: Single-line Ambience + Swatches */}
            <View style={styles.ambienceRow}>
              <View style={styles.ambienceLabelWrap}>
                <Text style={styles.ambienceIcon}>🎨</Text>
                <Text style={styles.dockLabel}>AMBIENCE</Text>
              </View>
              <View style={styles.swatchRow}>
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
                        styles.swatchOuter,
                        selected && { borderColor: activeTheme.accent },
                      ]}
                    >
                      <View
                        style={[
                          styles.swatchInner,
                          {
                            backgroundColor: t.id === 'midnight' ? '#0F1117' : t.bg,
                            borderColor: t.borderColor,
                          },
                        ]}
                      >
                        <View style={[styles.swatchDot, { backgroundColor: t.accent }]} />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.dockDivider} />

            {/* Row 2: Dept & Year */}
            <View style={styles.dockSectionHeader}>
              <Text style={styles.dockLabel}>DEPT &amp; CLASS</Text>
              <Text style={styles.requiredPill}>REQUIRED</Text>
            </View>
            <View style={styles.chipWrap}>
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
              <View style={{ marginTop: 8 }}>
                <TextInput
                  value={customDeptInput}
                  onChangeText={(txt) => {
                    setCustomDeptInput(txt);
                    setErrorMsg(null);
                  }}
                  placeholder="Type dept (e.g. btech, bcom, ba)"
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

            <View style={[styles.chipWrap, { marginTop: 8 }]}>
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
                    style={[styles.yearChip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      &apos;{yr.slice(-2)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.dockDivider} />

            {/* Row 3: Compact Real iOS Stickers Row */}
            <View style={styles.dockSectionHeader}>
              <Text style={styles.dockLabel}>STICKERS</Text>
              <Text style={styles.optionalMeta}>
                {pickedStickers.length > 0 ? `${pickedStickers.length}/4 · edit anytime on profile` : 'OPTIONAL · UP TO 4'}
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.stickerRow}>
                {DESK_STICKERS.map((sticker) => {
                  const active = pickedStickers.some((s) => s.emojiId === sticker.emojiId);
                  return (
                    <TouchableOpacity
                      key={sticker.emojiId}
                      activeOpacity={0.8}
                      onPress={() => handleToggleSticker(sticker)}
                      style={[styles.stickerTile, active && styles.stickerTileActive]}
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
              <Ionicons name="alert-circle" size={15} color="#B91C1C" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}
        </ScrollView>

        {/* Pinned Safe-Area Bottom Footer (never hides behind Android nav bar) */}
        <View
          style={[
            styles.bottomFooter,
            { paddingBottom: Math.max(insets.bottom, 16) + 10 },
          ]}
        >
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
        </View>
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
    paddingBottom: 4,
  },
  brandBadge: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: '#FFFDF9',
    borderWidth: 1.5,
    borderColor: '#18181B',
  },
  brandBadgeText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.4,
  },
  stepPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 253, 249, 0.9)',
    borderWidth: 1,
    borderColor: '#DFD7C8',
  },
  stepPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#57534E',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 14,
    alignItems: 'center',
  },
  heroTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 24,
    lineHeight: 28,
    color: '#18181B',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  limeTag: {
    marginTop: 6,
    marginBottom: 12,
    backgroundColor: '#C6F135',
    paddingHorizontal: 13,
    paddingVertical: 2,
    borderRadius: 8,
    transform: [{ rotate: '-1.6deg' }],
  },
  limeTagText: {
    fontFamily: 'Caveat_700Bold',
    fontSize: 18,
    color: '#18181B',
  },
  previewCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 15,
    alignItems: 'center',
    borderWidth: 1.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 5,
    marginBottom: 12,
    position: 'relative',
  },
  previewSticker: {
    position: 'absolute',
    width: PREVIEW_STICKER_SIZE,
    height: PREVIEW_STICKER_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  slotTopLeft: {
    top: 38,
    left: 16,
  },
  slotTopRight: {
    top: 38,
    right: 16,
  },
  slotBottomLeft: {
    bottom: 24,
    left: 20,
  },
  slotBottomRight: {
    bottom: 24,
    right: 20,
  },
  previewCornerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  previewCornerLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  previewCampusChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  previewCampusChipText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  avatarTapWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  avatarFrame: {
    width: 78,
    height: 78,
    borderRadius: 24,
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
    fontSize: 26,
    fontWeight: '800',
  },
  cameraPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -11,
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  cameraPillText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  previewName: {
    fontSize: 17.5,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  previewHandle: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 1,
  },
  previewDeptPill: {
    marginTop: 7,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  previewDeptText: {
    fontSize: 11,
    fontWeight: '700',
  },
  // Compact ProfileModal-style Customize Dock
  dockCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 14,
    elevation: 3,
  },
  ambienceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ambienceLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  ambienceIcon: {
    fontSize: 13,
  },
  dockLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: '#78716C',
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatchOuter: {
    width: 30,
    height: 30,
    borderRadius: 15,
    padding: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchInner: {
    flex: 1,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
  dockDivider: {
    height: 1,
    backgroundColor: '#F1ECE2',
    marginVertical: 11,
  },
  dockSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  requiredPill: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#B45309',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  optionalMeta: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: '#A8A29E',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10.5,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F5F2EC',
    borderWidth: 1,
    borderColor: '#E5DFD3',
  },
  yearChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F5F2EC',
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
    fontSize: 11.5,
    fontWeight: '700',
    color: '#57534E',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  customDeptInput: {
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FBF9F5',
    borderWidth: 1.2,
    borderColor: '#E2DACB',
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '600',
    color: '#18181B',
  },
  formattedHint: {
    fontSize: 11,
    color: '#78716C',
    marginTop: 4,
    marginLeft: 4,
  },
  stickerRow: {
    flexDirection: 'row',
    gap: 7,
  },
  stickerTile: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: '#F9F7F3',
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  stickerTileActive: {
    backgroundColor: '#FFFDF9',
    borderColor: '#18181B',
    borderWidth: 1.8,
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
    paddingVertical: 8,
    marginTop: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
  },
  bottomFooter: {
    paddingHorizontal: 20,
    paddingTop: 8,
    alignItems: 'center',
  },
  enterBtn: {
    width: '100%',
    maxWidth: 380,
    height: 50,
    borderRadius: 999,
    backgroundColor: '#18181B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  enterBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
