import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useVaultStore } from '../../store/vaultStore';
import { syncRemoteProfile, uploadMediaToSupabase } from '../../services/backendService';
import { safeHaptics } from '../../utils/haptics';

const DISPLAY_FONT = Platform.select({
  web: "'Syne', sans-serif",
  default: 'Syne_800ExtraBold',
});

const PRESET_DEPARTMENTS = ['CSE', 'IT', 'Design', 'BBA', 'B.Arch', 'MBA'];
const PRESET_YEARS = ['2026', '2027', '2028', '2029', '2030'];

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

  const initialDeptParts = useMemo(() => {
    const raw = (userProfile.department || "CSE '27").trim();
    const match = raw.match(/^(.+?)\s+'?(\d{2,4})$/);
    if (match) {
      const yr = match[2].length === 2 ? `20${match[2]}` : match[2];
      return {
        dept: PRESET_DEPARTMENTS.includes(match[1]) ? match[1] : 'CSE',
        yr: PRESET_YEARS.includes(yr) ? yr : '2027',
      };
    }
    return { dept: 'CSE', yr: '2027' };
  }, [userProfile.department]);

  const [avatarUri, setAvatarUri] = useState<string>(userProfile.avatarUri || '');
  const [department, setDepartment] = useState<string>(initialDeptParts.dept);
  const [gradYear, setGradYear] = useState<string>(initialDeptParts.yr);
  const [themeId, setThemeId] = useState<string>(userProfile.themeId || 'parchment');
  const [bioTagline, setBioTagline] = useState<string>(userProfile.bioTagline || '');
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
  const deptLabel = `${department} '${gradYear.slice(-2)}`;
  const initials = displayName.trim().slice(0, 2).toUpperCase();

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
    setSaving(true);
    safeHaptics.impactMedium();
    try {
      let finalAvatar = avatarUri;
      if (finalAvatar && !finalAvatar.startsWith('http://') && !finalAvatar.startsWith('https://')) {
        const uploaded = await uploadMediaToSupabase(finalAvatar, 'avatars');
        if (uploaded) finalAvatar = uploaded;
      }

      const updates = {
        avatarUri: finalAvatar || '',
        department: deptLabel,
        themeId,
        bioTagline: bioTagline.trim(),
      };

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
          <TouchableOpacity
            onPress={() => {
              safeHaptics.impactLight();
              onComplete();
            }}
            style={styles.skipBtn}
            activeOpacity={0.75}
            disabled={saving}
          >
            <Text style={styles.skipBtnText}>Skip</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 18) + 18 },
          ]}
        >
          {/* Headline */}
          <Text style={styles.heroTitle}>make your desk yours</Text>
          <View style={styles.limeTag}>
            <Text style={styles.limeTagText}>one last fun step</Text>
          </View>

          {/* Live Interactive Profile Desk Preview */}
          <View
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
                  borderColor: activeTheme.borderColor,
                },
              ]}
            >
              <Text style={[styles.previewDeptText, { color: activeTheme.textPrimary }]}>
                {deptLabel}
              </Text>
            </View>

            {bioTagline.trim().length > 0 && (
              <Text
                numberOfLines={2}
                style={[styles.previewBio, { color: activeTheme.textSecondary }]}
              >
                &ldquo;{bioTagline.trim()}&rdquo;
              </Text>
            )}
          </View>

          {/* Compact Customization Card */}
          <View style={styles.controlsCard}>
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

            <Text style={[styles.sectionLabel, { marginTop: 14 }]}>DEPARTMENT &amp; CLASS</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 8 }}
            >
              <View style={styles.chipRow}>
                {PRESET_DEPARTMENTS.map((dept) => {
                  const active = department === dept;
                  return (
                    <TouchableOpacity
                      key={dept}
                      activeOpacity={0.8}
                      onPress={() => {
                        safeHaptics.impactLight();
                        setDepartment(dept);
                      }}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {dept}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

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

            <Text style={styles.sectionLabel}>ONE-LINE VIBE (OPTIONAL)</Text>
            <TextInput
              value={bioTagline}
              onChangeText={setBioTagline}
              placeholder="e.g. living on chai & late nights"
              placeholderTextColor="#A8A29E"
              maxLength={60}
              style={styles.bioInput}
              returnKeyType="done"
            />
          </View>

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
  skipBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 253, 249, 0.9)',
    borderWidth: 1,
    borderColor: '#DFD7C8',
  },
  skipBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#57534E',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    alignItems: 'center',
  },
  heroTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 28,
    lineHeight: 32,
    color: '#18181B',
    textAlign: 'center',
    letterSpacing: -0.6,
    marginTop: 4,
  },
  limeTag: {
    marginTop: 8,
    marginBottom: 16,
    backgroundColor: '#C6F135',
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: 8,
    transform: [{ rotate: '-1.8deg' }],
  },
  limeTagText: {
    fontFamily: 'Caveat_700Bold',
    fontSize: 20,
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
    marginBottom: 14,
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
    marginBottom: 12,
  },
  avatarFrame: {
    width: 92,
    height: 92,
    borderRadius: 28,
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
    fontSize: 30,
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
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  previewDeptText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  previewBio: {
    marginTop: 9,
    fontSize: 12.5,
    fontStyle: 'italic',
    textAlign: 'center',
    maxWidth: 260,
  },
  controlsCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFDF9',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
    marginBottom: 16,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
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
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: '#F4F1EA',
    borderWidth: 1,
    borderColor: '#E5DFD3',
  },
  chipActive: {
    backgroundColor: '#18181B',
    borderColor: '#18181B',
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#57534E',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  bioInput: {
    height: 42,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#E2DACB',
    paddingHorizontal: 13,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#18181B',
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
