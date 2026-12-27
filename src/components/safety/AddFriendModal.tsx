import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  ExactProfileMatch,
  lookupProfileExactByHandle,
} from '../../services/backendService';
import { useVaultStore } from '../../store/vaultStore';
import { safeHaptics } from '../../utils/haptics';

interface AddFriendModalProps {
  visible: boolean;
  onClose: () => void;
  onViewDesk: (profile: ExactProfileMatch) => void;
}

type LookupState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'found'; profile: ExactProfileMatch };

export const AddFriendModal: React.FC<AddFriendModalProps> = ({
  visible,
  onClose,
  onViewDesk,
}) => {
  const currentUserId = useVaultStore((s) => s.currentUserId);
  const userProfile = useVaultStore((s) => s.userProfile);
  const campusId = useVaultStore((s) => s.campusId);
  const blockedUsers = useVaultStore((s) => s.blockedUsers);
  const friendships = useVaultStore((s) => s.friendships);
  const sendFriendRequestTo = useVaultStore((s) => s.sendFriendRequestTo);

  const [input, setInput] = useState('');
  const [state, setState] = useState<LookupState>({ kind: 'idle' });
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!visible) {
      setInput('');
      setState({ kind: 'idle' });
      setSending(false);
    }
  }, [visible]);

  const myHandle = (userProfile.username || 'student').replace(/^@/, '');
  const myDisc = userProfile.discriminator || '2026';

  const getRelationshipStatus = (profile: ExactProfileMatch): 'accepted' | 'pending_out' | 'pending_in' | 'none' => {

    const myId = (currentUserId || '').toLowerCase();
    const myH = myHandle.toLowerCase();
    const targetId = (profile.id || '').toLowerCase();
    const targetH = (profile.username || '').replace(/^@/, '').toLowerCase();

    for (const f of friendships) {
      const reqId = (f.requesterId || '').toLowerCase();
      const reqH = (f.requesterHandle || '').replace(/^@/, '').toLowerCase();
      const addrId = (f.addresseeId || '').toLowerCase();
      const addrH = (f.addresseeHandle || '').replace(/^@/, '').toLowerCase();

      const iSent =
        (reqId === myId || (myH && reqH === myH)) &&
        (addrId === targetId || (targetH && addrH === targetH));
      const theySent =
        (reqId === targetId || (targetH && reqH === targetH)) &&
        (addrId === myId || (myH && addrH === myH));

      if (!iSent && !theySent) continue;
      if (f.status === 'accepted') return 'accepted';
      if (iSent) return 'pending_out';
      return 'pending_in';
    }
    return 'none';
  };

  const handleLookup = async () => {
    const cleaned = input.trim().replace(/^@+/, '');
    if (cleaned.length < 2) {
      setState({ kind: 'error', message: 'Enter a full @username to find a friend.' });
      return;
    }

    safeHaptics.impactLight();
    setState({ kind: 'loading' });

    const match = await lookupProfileExactByHandle(cleaned);
    if (!match) {
      setState({
        kind: 'error',
        message: `No student found for "@${cleaned}". Double-check the exact handle.`,
      });
      return;
    }

    const matchId = match.id.toLowerCase();
    const matchHandle = match.username.replace(/^@/, '').toLowerCase();

    if (
      (currentUserId && matchId === currentUserId.toLowerCase()) ||
      matchHandle === myHandle.toLowerCase()
    ) {
      setState({ kind: 'error', message: "That's you! Share your handle below instead." });
      return;
    }

    const isBlocked = blockedUsers.some(
      (b) =>
        b.blockedId.toLowerCase() === matchId ||
        b.blockedHandle.replace(/^@/, '').toLowerCase() === matchHandle
    );
    if (isBlocked) {
      setState({ kind: 'error', message: "You can't add a blocked user." });
      return;
    }

    safeHaptics.impactLight();
    setState({ kind: 'found', profile: match });
  };

  const handleSendRequest = async (profile: ExactProfileMatch) => {
    if (!currentUserId || sending) return;
    setSending(true);
    try {
      safeHaptics.impactMedium();
      await sendFriendRequestTo({
        id: profile.id,
        handle: profile.username,
        name: profile.name,
        avatar: profile.avatarUri,
        department: profile.department,
      });
    } finally {
      setSending(false);
    }
  };

  const handleShareMyHandle = async () => {
    try {
      safeHaptics.impactLight();
      await Share.share({
        message: `Add me on ble;p! My handle is @${myHandle}#${myDisc}`,
      });
    } catch {}
  };

  const activeCampus = (campusId || 'parul.edu').toLowerCase();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.handlePill} />

          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Add Friend</Text>
              <Text style={styles.subtitle}>Enter an exact @username to connect</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
              <Ionicons name="close" size={18} color="#18181B" />
            </TouchableOpacity>
          </View>

          <View style={styles.inputRow}>
            <View style={styles.inputWrap}>
              <Text style={styles.atPrefix}>@</Text>
              <TextInput
                value={input}
                onChangeText={(txt) => {
                  setInput(txt.replace(/^@+/, ''));
                  if (state.kind !== 'idle') {
                    setState({ kind: 'idle' });
                  }
                }}
                placeholder="username or username#5943"
                placeholderTextColor="#A8A29E"
                style={styles.input}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={handleLookup}
              />
              {input.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    setInput('');
                    setState({ kind: 'idle' });
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={16} color="#A8A29E" />
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handleLookup}
              disabled={state.kind === 'loading'}
              style={[
                styles.findBtn,
                input.trim().length < 2 && styles.findBtnMuted,
              ]}
            >
              {state.kind === 'loading' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.findBtnText}>Find</Text>
              )}
            </TouchableOpacity>
          </View>

          {state.kind === 'error' && (
            <View style={styles.feedbackCard}>
              <Ionicons name="information-circle-outline" size={18} color="#78716C" />
              <Text style={styles.feedbackText}>{state.message}</Text>
            </View>
          )}

          {state.kind === 'found' && (() => {
            const p = state.profile;
            const rel = getRelationshipStatus(p);
            const hasAvatar =
              Boolean(p.avatarUri) &&
              (p.avatarUri.startsWith('http://') || p.avatarUri.startsWith('https://'));
            const initials = (p.name || p.username || '?').trim().slice(0, 2).toUpperCase();
            const isOtherCampus = p.campusId.toLowerCase() !== activeCampus;

            return (
              <View style={styles.polaroidCard}>
                <View style={styles.polaroidTop}>
                  <View style={styles.avatarRing}>
                    {hasAvatar ? (
                      <Image source={{ uri: p.avatarUri }} style={styles.avatarImg} />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text style={styles.avatarInitials}>{initials}</Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.profileName}>
                      {p.name}
                    </Text>
                    <Text numberOfLines={1} style={styles.profileHandle}>
                      @{p.username}#{p.discriminator}
                    </Text>
                    <View style={styles.metaPills}>
                      <View style={styles.metaPill}>
                        <Text style={styles.metaPillText}>{p.department}</Text>
                      </View>
                      <View
                        style={[
                          styles.metaPill,
                          isOtherCampus ? styles.otherCampusPill : styles.sameCampusPill,
                        ]}
                      >
                        <Ionicons
                          name="school-outline"
                          size={10}
                          color={isOtherCampus ? '#7C2D12' : '#0047AB'}
                        />
                        <Text
                          style={[
                            styles.metaPillText,
                            { color: isOtherCampus ? '#7C2D12' : '#0047AB' },
                          ]}
                        >
                          {isOtherCampus ? p.campusId : 'Same campus'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.polaroidActions}>
                  {rel === 'accepted' ? (
                    <View style={styles.statusDoneBtn}>
                      <Ionicons name="checkmark-circle" size={16} color="#15803D" />
                      <Text style={styles.statusDoneText}>In your Crew</Text>
                    </View>
                  ) : rel === 'pending_out' ? (
                    <View style={styles.statusPendingBtn}>
                      <Ionicons name="time-outline" size={16} color="#57534E" />
                      <Text style={styles.statusPendingText}>Request sent</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      activeOpacity={0.88}
                      onPress={() => handleSendRequest(p)}
                      disabled={sending}
                      style={styles.primaryActionBtn}
                    >
                      {sending ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Ionicons name="person-add" size={14} color="#FFFFFF" />
                          <Text style={styles.primaryActionText}>
                            {rel === 'pending_in' ? 'Accept Friend' : 'Add Friend'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={() => {
                      safeHaptics.impactLight();
                      onViewDesk(p);
                    }}
                    style={styles.secondaryActionBtn}
                  >
                    <Text style={styles.secondaryActionText}>View Desk</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })()}

          {state.kind === 'idle' && (
            <View style={styles.hintCard}>
              <Ionicons name="lock-closed-outline" size={15} color="#78716C" />
              <Text style={styles.hintText}>
                Exact match only — no browsing strangers. Works across all ble;p campuses.
              </Text>
            </View>
          )}

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleShareMyHandle}
            style={styles.myHandleBar}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.myHandleLabel}>YOUR HANDLE</Text>
              <Text style={styles.myHandleValue}>
                @{myHandle}#{myDisc}
              </Text>
            </View>
            <View style={styles.shareChip}>
              <Ionicons name="share-outline" size={14} color="#18181B" />
              <Text style={styles.shareChipText}>Share</Text>
            </View>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 18, 0.42)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFDF9',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 18,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  handlePill: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5DFD3',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12.5,
    color: '#78716C',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#E2DACB',
    paddingHorizontal: 12,
  },
  atPrefix: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#78716C',
    marginRight: 2,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#18181B',
    paddingVertical: 0,
  },
  findBtn: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 68,
  },
  findBtnMuted: {
    opacity: 0.72,
  },
  findBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  hintCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F7F3EC',
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.06)',
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#57534E',
  },
  feedbackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#F4F1EA',
    borderWidth: 1,
    borderColor: '#E5DFD3',
  },
  feedbackText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#57534E',
    fontWeight: '500',
  },
  polaroidCard: {
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 14,
    elevation: 4,
  },
  polaroidTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarRing: {
    width: 54,
    height: 54,
    borderRadius: 18,
    padding: 2,
    backgroundColor: '#EAE4D7',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
    backgroundColor: '#F7F3EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 17,
    fontWeight: '800',
    color: '#18181B',
  },
  profileName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  profileHandle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#78716C',
    marginTop: 1,
  },
  metaPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: '#F4F4F5',
  },
  sameCampusPill: {
    backgroundColor: '#EEF4FF',
  },
  otherCampusPill: {
    backgroundColor: '#FFEDD5',
  },
  metaPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#52525B',
  },
  polaroidActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 999,
    backgroundColor: '#18181B',
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  statusDoneBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 999,
    backgroundColor: '#DCFCE7',
  },
  statusDoneText: {
    color: '#15803D',
    fontSize: 13,
    fontWeight: '700',
  },
  statusPendingBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 999,
    backgroundColor: '#F4F4F5',
  },
  statusPendingText: {
    color: '#57534E',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryActionBtn: {
    height: 40,
    paddingHorizontal: 15,
    borderRadius: 999,
    backgroundColor: '#FFFDF9',
    borderWidth: 1.2,
    borderColor: '#E2DACB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#18181B',
  },
  myHandleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EFE9DD',
  },
  myHandleLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: '#A8A29E',
  },
  myHandleValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#18181B',
    marginTop: 1,
  },
  shareChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F7F3EC',
    borderWidth: 1,
    borderColor: '#E5DFD3',
  },
  shareChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#18181B',
  },
});
