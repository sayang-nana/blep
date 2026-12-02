import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useVaultStore, UserProfileData } from '../../store/vaultStore';
import { fetchRemoteProfilesList, uploadMediaToSupabase } from '../../services/backendService';

interface CampusPassModalProps {
  visible: boolean;
  onClose: () => void;
}

const DEPARTMENT_PRESETS = [
  "Design & CS '26",
  "CS '27",
  "Pre-Med '28",
  "Architecture '26",
  "Business '27",
  "Psychology '26",
];

const DEFAULT_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
];

export const CampusPassModal: React.FC<CampusPassModalProps> = ({ visible, onClose }) => {
  const currentProfile = useVaultStore((state) => state.userProfile);
  const currentUserId = useVaultStore((state) => state.currentUserId);
  const setCurrentUser = useVaultStore((state) => state.setCurrentUser);
  const switchAccount = useVaultStore((state) => state.switchAccount);
  const showStreakToast = useVaultStore((state) => state.showStreakToast);

  const [mode, setMode] = useState<'create' | 'switch'>('switch');
  const [profilesList, setProfilesList] = useState<Array<{ id: string; name: string; username: string; avatarUri: string; department: string }>>([]);
  const [isLoadingProfiles, setIsLoadingProfiles] = useState(false);

  // Sign Up Form State
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [department, setDepartment] = useState(DEPARTMENT_PRESETS[1]);
  const [bio, setBio] = useState('');
  const [avatarUri, setAvatarUri] = useState<string>(DEFAULT_AVATARS[1]);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load existing accounts when modal opens
  useEffect(() => {
    if (visible) {
      setIsLoadingProfiles(true);
      fetchRemoteProfilesList()
        .then((list) => {
          if (list && list.length > 0) {
            setProfilesList(list);
          } else {
            // If only current exists, default to create mode or single list
            setProfilesList([
              {
                id: currentUserId || 'user-alex',
                name: currentProfile.name,
                username: currentProfile.username,
                avatarUri: currentProfile.avatarUri,
                department: currentProfile.department,
              },
            ]);
          }
        })
        .finally(() => setIsLoadingProfiles(false));
    }
  }, [visible, currentUserId, currentProfile]);

  const handlePickAvatar = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const local = result.assets[0].uri;
        setAvatarUri(local);
        setIsUploadingAvatar(true);
        // Upload immediately to Supabase
        const cdn = await uploadMediaToSupabase(local, 'avatars');
        if (cdn) {
          setAvatarUri(cdn);
        }
        setIsUploadingAvatar(false);
      }
    } catch (err) {
      console.warn('Avatar picker error:', err);
      setIsUploadingAvatar(false);
    }
  };

  const handleCreatePass = async () => {
    const trimmedName = name.trim();
    const cleanUsername = username.replace(/^@/, '').toLowerCase().trim();

    if (!trimmedName) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    if (!cleanUsername) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    try {
      setIsSubmitting(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      let finalAvatar = avatarUri;
      if (finalAvatar.startsWith('file://') || finalAvatar.startsWith('content://')) {
        const uploaded = await uploadMediaToSupabase(finalAvatar, 'avatars');
        if (uploaded) finalAvatar = uploaded;
      }

      const newUserId = `user-${cleanUsername}`;
      const newProfile: UserProfileData = {
        name: trimmedName,
        username: cleanUsername,
        discriminator: String(Math.floor(1000 + Math.random() * 9000)),
        bioTagline: bio.trim() || 'Campus explorer',
        department: department || "CS '27",
        avatarTag: "that's me",
        avatarUri: finalAvatar,
        anthem: null,
        socialLinks: [
          { id: 'soc-1', platform: 'instagram', value: cleanUsername },
        ],
        placedEmojis: [],
        themeId: 'parchment',
      };

      setCurrentUser(newProfile, newUserId);
      showStreakToast(`🎓 Welcome to Campus, ${trimmedName}!`);
      setIsSubmitting(false);
      onClose();
    } catch (err) {
      console.warn('Create pass error:', err);
      setIsSubmitting(false);
    }
  };

  const handleSwitchToAccount = async (profileId: string, profileName: string) => {
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await switchAccount(profileId);
      showStreakToast(`Switched to ${profileName} 🎓`);
      onClose();
    } catch (err) {
      console.warn('Switch account error:', err);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.cardContainer}>
          {/* Header Bar */}
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.titleText}>Campus Pass 🎓</Text>
              <Text style={styles.subtitleText}>
                {mode === 'switch' ? 'Select student identity' : 'Mint your campus identity'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color="#A1A1AA" />
            </TouchableOpacity>
          </View>

          {/* Mode Switch Tabs */}
          <View style={styles.tabTrack}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setMode('switch');
              }}
              style={[styles.tabBtn, mode === 'switch' && styles.tabBtnActive]}
            >
              <Text style={[styles.tabBtnText, mode === 'switch' && styles.tabBtnTextActive]}>
                Switch Student ({profilesList.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setMode('create');
              }}
              style={[styles.tabBtn, mode === 'create' && styles.tabBtnActive]}
            >
              <Text style={[styles.tabBtnText, mode === 'create' && styles.tabBtnTextActive]}>
                + New Student Pass
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scrollArea}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {mode === 'switch' ? (
              /* ================= SWITCH ACCOUNT LIST ================= */
              <View style={styles.listContainer}>
                {isLoadingProfiles ? (
                  <ActivityIndicator size="small" color="#A78BFA" style={{ marginVertical: 30 }} />
                ) : (
                  profilesList.map((p) => {
                    const isSelected =
                      p.id === currentUserId ||
                      p.username.toLowerCase() === currentProfile.username.toLowerCase();

                    return (
                      <TouchableOpacity
                        key={p.id}
                        activeOpacity={0.75}
                        onPress={() => handleSwitchToAccount(p.id, p.name)}
                        style={[
                          styles.profileItemCard,
                          isSelected && styles.profileItemCardActive,
                        ]}
                      >
                        <Image source={{ uri: p.avatarUri || DEFAULT_AVATARS[0] }} style={styles.itemAvatar} />
                        <View style={styles.itemInfo}>
                          <Text style={styles.itemName}>{p.name}</Text>
                          <Text style={styles.itemHandle}>
                            @{p.username} · <Text style={styles.itemDept}>{p.department}</Text>
                          </Text>
                        </View>
                        {isSelected ? (
                          <View style={styles.activeCheckBadge}>
                            <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                          </View>
                        ) : (
                          <Ionicons name="chevron-forward" size={18} color="#71717A" />
                        )}
                      </TouchableOpacity>
                    );
                  })
                )}

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setMode('create')}
                  style={styles.mintNewPassButton}
                >
                  <Ionicons name="add-circle-outline" size={18} color="#A78BFA" />
                  <Text style={styles.mintNewPassText}>Create Another Student Account</Text>
                </TouchableOpacity>
              </View>
            ) : (
              /* ================= CREATE NEW PASS FORM ================= */
              <View style={styles.formContainer}>
                {/* Avatar Picker Circle */}
                <View style={styles.avatarPickerRow}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handlePickAvatar}
                    style={styles.avatarCircle}
                  >
                    <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
                    <View style={styles.cameraIconBadge}>
                      {isUploadingAvatar ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Ionicons name="camera" size={14} color="#FFFFFF" />
                      )}
                    </View>
                  </TouchableOpacity>
                  <View style={styles.avatarHelperCol}>
                    <Text style={styles.avatarHelperTitle}>Student Portrait</Text>
                    <Text style={styles.avatarHelperSubtitle}>Tap to pick photo or choose a preset</Text>
                    <View style={styles.presetAvatarRow}>
                      {DEFAULT_AVATARS.map((uri, idx) => (
                        <TouchableOpacity
                          key={`preset-${idx}`}
                          onPress={() => setAvatarUri(uri)}
                          style={[
                            styles.presetThumbBtn,
                            avatarUri === uri && styles.presetThumbBtnActive,
                          ]}
                        >
                          <Image source={{ uri }} style={styles.presetThumbImg} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>

                {/* Full Name */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Full Name</Text>
                  <TextInput
                    style={styles.inputBox}
                    placeholder="e.g. Marcus Vance"
                    placeholderTextColor="#71717A"
                    value={name}
                    onChangeText={setName}
                    autoCapitalize="words"
                  />
                </View>

                {/* Handle / Username */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Campus Handle</Text>
                  <View style={styles.handleInputRow}>
                    <Text style={styles.atSymbol}>@</Text>
                    <TextInput
                      style={[styles.inputBox, { flex: 1, paddingLeft: 0 }]}
                      placeholder="marcus_v"
                      placeholderTextColor="#71717A"
                      value={username}
                      onChangeText={(t) => setUsername(t.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                </View>

                {/* Department / Class Presets */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Department / Class</Text>
                  <View style={styles.deptPresetGrid}>
                    {DEPARTMENT_PRESETS.map((dept) => (
                      <TouchableOpacity
                        key={dept}
                        onPress={() => setDepartment(dept)}
                        style={[
                          styles.deptChip,
                          department === dept && styles.deptChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.deptChipText,
                            department === dept && styles.deptChipTextActive,
                          ]}
                        >
                          {dept}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Optional Bio */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Campus Vibe / Bio (Optional)</Text>
                  <TextInput
                    style={[styles.inputBox, { height: 44 }]}
                    placeholder="e.g. sound design & late night coffee"
                    placeholderTextColor="#71717A"
                    value={bio}
                    onChangeText={setBio}
                  />
                </View>

                {/* Submit Mint Pass Button */}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleCreatePass}
                  disabled={isSubmitting || !name.trim() || !username.trim()}
                  style={[
                    styles.submitPassBtn,
                    (!name.trim() || !username.trim()) && styles.submitPassBtnDisabled,
                  ]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={16} color="#FFFFFF" />
                      <Text style={styles.submitPassBtnText}>Mint Student Pass & Enter</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  cardContainer: {
    backgroundColor: '#18181B',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    maxHeight: '90%',
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 14,
  },
  titleText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#F4F4F5',
    letterSpacing: -0.3,
  },
  subtitleText: {
    fontSize: 12.5,
    color: '#A1A1AA',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabTrack: {
    flexDirection: 'row',
    marginHorizontal: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 14,
    padding: 3,
    marginBottom: 16,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 12,
  },
  tabBtnActive: {
    backgroundColor: '#27272A',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#71717A',
  },
  tabBtnTextActive: {
    color: '#F4F4F5',
    fontWeight: '700',
  },
  scrollArea: {
    paddingHorizontal: 20,
  },
  listContainer: {
    paddingBottom: 16,
  },
  profileItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#27272A',
    borderRadius: 18,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  profileItemCardActive: {
    borderColor: '#8B5CF6',
    backgroundColor: 'rgba(139, 92, 246, 0.12)',
  },
  itemAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#3F3F46',
  },
  itemInfo: {
    flex: 1,
    marginLeft: 12,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F4F4F5',
  },
  itemHandle: {
    fontSize: 12.5,
    color: '#A1A1AA',
    marginTop: 2,
  },
  itemDept: {
    color: '#C4B5FD',
    fontWeight: '600',
  },
  activeCheckBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#8B5CF6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mintNewPassButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(167, 139, 250, 0.4)',
    backgroundColor: 'rgba(167, 139, 250, 0.05)',
    marginTop: 6,
  },
  mintNewPassText: {
    color: '#C4B5FD',
    fontSize: 13.5,
    fontWeight: '700',
  },
  formContainer: {
    paddingBottom: 24,
  },
  avatarPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    padding: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  avatarCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#3F3F46',
    position: 'relative',
  },
  avatarImage: {
    width: 70,
    height: 70,
    borderRadius: 35,
  },
  cameraIconBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#8B5CF6',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#18181B',
  },
  avatarHelperCol: {
    flex: 1,
  },
  avatarHelperTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F4F4F5',
  },
  avatarHelperSubtitle: {
    fontSize: 11,
    color: '#A1A1AA',
    marginTop: 1,
  },
  presetAvatarRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  presetThumbBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  presetThumbBtnActive: {
    borderColor: '#8B5CF6',
  },
  presetThumbImg: {
    width: 25,
    height: 25,
    borderRadius: 12.5,
  },
  inputGroup: {
    marginBottom: 14,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D4D4D8',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputBox: {
    backgroundColor: '#27272A',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#F4F4F5',
    fontSize: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  handleInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#27272A',
    borderRadius: 14,
    paddingLeft: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  atSymbol: {
    color: '#A1A1AA',
    fontSize: 15,
    fontWeight: '700',
    marginRight: 2,
  },
  deptPresetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  deptChip: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  deptChipActive: {
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    borderColor: '#8B5CF6',
  },
  deptChipText: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '600',
  },
  deptChipTextActive: {
    color: '#C4B5FD',
    fontWeight: '700',
  },
  submitPassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#8B5CF6',
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 8,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
  },
  submitPassBtnDisabled: {
    opacity: 0.4,
  },
  submitPassBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
