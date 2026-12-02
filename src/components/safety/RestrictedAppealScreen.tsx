import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { submitIdentityAppeal } from '../../services/backendService';
import { useVaultStore } from '../../store/vaultStore';

export const RestrictedAppealScreen: React.FC = () => {
  const currentUserId = useVaultStore((s) => s.currentUserId);
  const userProfile = useVaultStore((s) => s.userProfile);
  const accountStatus = useVaultStore((s) => s.accountStatus);
  const setAccountStatus = useVaultStore((s) => s.setAccountStatus);
  const refreshSafetyState = useVaultStore((s) => s.refreshSafetyState);
  const signOut = useVaultStore((s) => s.signOut);
  const showStreakToast = useVaultStore((s) => s.showStreakToast);

  const [idCardUri, setIdCardUri] = useState<string | null>(null);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showIdSourceSheet, setShowIdSourceSheet] = useState(false);

  const isPendingReview = accountStatus === 'pending_review';
  const isSuspended = accountStatus === 'suspended';

  const pickIdCardFromLibrary = async () => {
    setErrorMsg(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Allow photo access to upload your Parul University ID card.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      setIdCardUri(res.assets[0].uri);
    }
  };

  const captureIdCardWithCamera = async () => {
    setErrorMsg(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Allow camera access to photograph your Parul University ID card.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      cameraType: ImagePicker.CameraType.back,
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      setIdCardUri(res.assets[0].uri);
    }
  };

  const pickIdCard = () => {
    setShowIdSourceSheet(true);
  };

  const captureSelfie = async () => {
    setErrorMsg(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Allow camera access to take a quick live selfie.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      cameraType: ImagePicker.CameraType.front,
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      setSelfieUri(res.assets[0].uri);
    }
  };

  const handleSubmitAppeal = async () => {
    if (!idCardUri || !selfieUri) {
      setErrorMsg('Please attach both your Parul ID card and a quick selfie.');
      return;
    }
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await submitIdentityAppeal({
        userId: currentUserId,
        userHandle: userProfile.username,
        idCardLocalUri: idCardUri,
        selfieLocalUri: selfieUri,
        note,
      });
      if (!res.success) {
        setErrorMsg(res.error || 'Could not submit appeal.');
        return;
      }
      setAccountStatus('pending_review');
      showStreakToast('Verification appeal submitted!');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefreshStatus = async () => {
    setIsRefreshing(true);
    await refreshSafetyState();
    setIsRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={[styles.badge, isSuspended && styles.suspendedBadge]}>
          <Ionicons
            name={isSuspended ? 'ban-outline' : isPendingReview ? 'time-outline' : 'shield-half-outline'}
            size={26}
            color={isSuspended ? '#DC2626' : '#0047AB'}
          />
        </View>

        <Text style={styles.title}>
          {isSuspended
            ? 'Verification Denied'
            : isPendingReview
            ? 'Identity Under Review'
            : 'Verify Your Campus Identity'}
        </Text>
        {isSuspended ? (
          <View style={styles.suspendedBanner}>
            <View style={styles.alertHeaderRow}>
              <Ionicons name="close-circle" size={17} color="#DC2626" />
              <Text style={styles.suspendedTitle}>Account Suspended</Text>
            </View>
            <Text style={styles.suspendedBody}>
              Your identity appeal for <Text style={styles.suspendedBold}>@{userProfile.username}</Text> was denied due to confirmed impersonation or a violation of ble;p's community guidelines. This account is permanently suspended and cannot submit another appeal.
            </Text>
          </View>
        ) : !isPendingReview ? (
          <View style={styles.alertBanner}>
            <View style={styles.alertHeaderRow}>
              <Ionicons name="warning" size={16} color="#B45309" />
              <Text style={styles.alertTitle}>Reported for Impersonation</Text>
            </View>
            <Text style={styles.alertBody}>
              Your account (<Text style={styles.alertBold}>@{userProfile.username}</Text>) was temporarily paused after multiple impersonation reports. Please upload your student ID card and a live selfie to confirm your identity and restore access.
            </Text>
          </View>
        ) : (
          <Text style={styles.subtitle}>
            {`Thanks, ${userProfile.name}! We received your ID and selfie for @${userProfile.username}. Once approved, your posts return and you'll be protected from future false reports.`}
          </Text>
        )}

        {isSuspended ? (
          <View style={styles.suspendedCard}>
            <Text style={styles.suspendedNote}>
              If you believe this was a mistake, contact ble;p support from your official university email.
            </Text>
          </View>
        ) : !isPendingReview ? (
          <View style={styles.card}>
            <View style={styles.uploadRow}>
              <View style={styles.uploadCol}>
                <Text style={styles.stepLabel}>1. CAMPUS ID CARD</Text>
                <TouchableOpacity
                  onPress={pickIdCard}
                  style={styles.uploadBox}
                  activeOpacity={0.8}
                >
                  {idCardUri ? (
                    <Image source={{ uri: idCardUri }} style={styles.previewImg} />
                  ) : (
                    <View style={styles.uploadEmpty}>
                      <Ionicons name="card-outline" size={22} color="#0047AB" />
                      <Text style={styles.uploadText}>Upload ID</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.uploadCol}>
                <Text style={styles.stepLabel}>2. LIVE SELFIE</Text>
                <TouchableOpacity
                  onPress={captureSelfie}
                  style={styles.uploadBox}
                  activeOpacity={0.8}
                >
                  {selfieUri ? (
                    <Image source={{ uri: selfieUri }} style={styles.previewImg} />
                  ) : (
                    <View style={styles.uploadEmpty}>
                      <Ionicons name="camera-outline" size={22} color="#0047AB" />
                      <Text style={styles.uploadText}>Take Selfie</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Optional note (e.g. enrollment number)"
              placeholderTextColor="#A8A29E"
              maxLength={220}
              style={styles.noteInput}
            />

            {errorMsg && (
              <Text style={styles.errorText}>{errorMsg}</Text>
            )}

            <TouchableOpacity
              onPress={handleSubmitAppeal}
              disabled={isSubmitting}
              style={[styles.primaryBtn, isSubmitting && { opacity: 0.7 }]}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Submit Verification →</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            onPress={handleRefreshStatus}
            disabled={isRefreshing}
            style={styles.primaryBtn}
            activeOpacity={0.85}
          >
            {isRefreshing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Check Review Status</Text>
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity onPress={signOut} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={showIdSourceSheet}
        transparent
        animationType="fade"
        onRequestClose={() => setShowIdSourceSheet(false)}
      >
        <TouchableOpacity
          style={styles.sheetBackdrop}
          activeOpacity={1}
          onPress={() => setShowIdSourceSheet(false)}
        >
          <TouchableOpacity activeOpacity={1} style={styles.sheetCard}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Campus ID Card</Text>
            <Text style={styles.sheetSubtitle}>
              Take a clear photo of your student ID or pick one from your library.
            </Text>

            <TouchableOpacity
              style={styles.sheetOption}
              activeOpacity={0.8}
              onPress={() => {
                setShowIdSourceSheet(false);
                void captureIdCardWithCamera();
              }}
            >
              <View style={styles.sheetOptionIcon}>
                <Ionicons name="camera-outline" size={20} color="#0047AB" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetOptionTitle}>Take Photo (Camera)</Text>
                <Text style={styles.sheetOptionDesc}>Use your back camera to snap your ID</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A8A29E" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetOption}
              activeOpacity={0.8}
              onPress={() => {
                setShowIdSourceSheet(false);
                void pickIdCardFromLibrary();
              }}
            >
              <View style={styles.sheetOptionIcon}>
                <Ionicons name="images-outline" size={20} color="#0047AB" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetOptionTitle}>Choose from Library</Text>
                <Text style={styles.sheetOptionDesc}>Select an existing photo from your gallery</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A8A29E" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetCancelBtn}
              activeOpacity={0.8}
              onPress={() => setShowIdSourceSheet(false)}
            >
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FAF8F2',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 18,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#EEF4FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.4,
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 14,
    color: '#57534E',
    lineHeight: 20,
    marginBottom: 18,
  },
  alertBanner: {
    width: '100%',
    backgroundColor: '#FEF3C7',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    marginBottom: 18,
  },
  alertHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 5,
  },
  alertTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#92400E',
  },
  alertBody: {
    fontSize: 13.5,
    color: '#78350F',
    lineHeight: 19.5,
  },
  alertBold: {
    fontWeight: '800',
    color: '#78350F',
  },
  suspendedBadge: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FECACA',
  },
  suspendedBanner: {
    width: '100%',
    backgroundColor: '#FEF2F2',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
    marginBottom: 18,
  },
  suspendedTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#991B1B',
  },
  suspendedBody: {
    fontSize: 13.5,
    color: '#7F1D1D',
    lineHeight: 19.5,
  },
  suspendedBold: {
    fontWeight: '800',
    color: '#7F1D1D',
  },
  suspendedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
    marginBottom: 14,
  },
  suspendedNote: {
    fontSize: 13,
    color: '#57534E',
    lineHeight: 18.5,
    textAlign: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
    marginBottom: 14,
  },
  uploadRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  uploadCol: {
    flex: 1,
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#78716C',
    marginBottom: 8,
  },
  uploadBox: {
    height: 128,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    backgroundColor: '#F8FAFC',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  uploadEmpty: {
    alignItems: 'center',
    gap: 6,
  },
  uploadText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0047AB',
  },
  previewImg: {
    width: '100%',
    height: '100%',
  },
  noteInput: {
    height: 46,
    backgroundColor: '#FAF8F2',
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1.2,
    borderColor: '#E7E1D5',
    fontSize: 13.5,
    color: '#18181B',
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
    marginBottom: 12,
  },
  primaryBtn: {
    height: 50,
    borderRadius: 25,
    backgroundColor: '#0047AB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
  },
  logoutBtn: {
    marginTop: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
  logoutText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#EF4444',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 24, 27, 0.45)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5E7EB',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#18181B',
    marginBottom: 4,
  },
  sheetSubtitle: {
    fontSize: 13,
    color: '#78716C',
    marginBottom: 14,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FAF8F2',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    marginBottom: 10,
  },
  sheetOptionIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#18181B',
  },
  sheetOptionDesc: {
    fontSize: 12,
    color: '#78716C',
    marginTop: 1,
  },
  sheetCancelBtn: {
    marginTop: 2,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
  },
  sheetCancelText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#52525B',
  },
});
