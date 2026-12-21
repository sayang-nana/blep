import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  submitContentReport,
  type ReportReason,
  type ReportTargetType,
} from '../../services/backendService';
import { useVaultStore } from '../../store/vaultStore';

export interface SafetyTarget {
  targetType: ReportTargetType;
  targetId: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar?: string;
}

interface SafetyActionSheetProps {
  visible: boolean;
  target: SafetyTarget | null;
  onClose: () => void;
  onActionDone?: (action: 'reported' | 'blocked', message: string) => void;
}

const REPORT_REASONS: Array<{ key: ReportReason; label: string; sub: string; icon: any }> = [
  {
    key: 'not_from_campus',
    label: 'Not from this campus',
    sub: 'Suspected outsider who does not belong to this college',
    icon: 'school-outline',
  },
  {
    key: 'impersonation',
    label: 'Fake account / Impersonation',
    sub: 'Pretending to be another student or not a real identity',
    icon: 'person-remove-outline',
  },
  {
    key: 'harassment',
    label: 'Harassment or bullying',
    sub: 'Targeted insults, threats, or unwanted behavior',
    icon: 'alert-circle-outline',
  },
  {
    key: 'inappropriate',
    label: 'Inappropriate / NSFW content',
    sub: 'Explicit, violent, or unsafe campus content',
    icon: 'eye-off-outline',
  },
  {
    key: 'spam',
    label: 'Spam or scam',
    sub: 'Promotions, bots, or suspicious links',
    icon: 'ban-outline',
  },
];

export const SafetyActionSheet: React.FC<SafetyActionSheetProps> = ({
  visible,
  target,
  onClose,
  onActionDone,
}) => {
  const currentUserId = useVaultStore((s) => s.currentUserId);
  const blockUser = useVaultStore((s) => s.blockUser);
  const hideReportedPost = useVaultStore((s) => s.hideReportedPost);
  const showStreakToast = useVaultStore((s) => s.showStreakToast);

  const [step, setStep] = useState<'menu' | 'report' | 'confirm_block'>('menu');
  const [selectedReason, setSelectedReason] = useState<ReportReason>('impersonation');
  const [details, setDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setStep('menu');
      setSelectedReason('impersonation');
      setDetails('');
      setIsSubmitting(false);
    }
  }, [visible, target?.targetId]);

  if (!target) return null;

  const cleanHandle = (target.authorHandle || target.authorName || 'student')
    .replace(/^@/, '')
    .trim();

  const targetNoun =
    target.targetType === 'pebble'
      ? 'moment'
      : target.targetType === 'quad'
      ? 'post'
      : 'profile';

  const handleConfirmBlock = async () => {
    setIsSubmitting(true);
    try {
      try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
      await blockUser({
        blockedId: target.authorId || cleanHandle,
        blockedHandle: cleanHandle,
        blockedName: target.authorName || cleanHandle,
        blockedAvatar: target.authorAvatar || '',
      });
      const msg = `Blocked @${cleanHandle}. Their posts are hidden for you.`;
      showStreakToast(msg);
      onActionDone?.('blocked', msg);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitReport = async () => {
    setIsSubmitting(true);
    try {
      const res = await submitContentReport({
        reporterId: currentUserId || 'anon',
        targetType: target.targetType,
        targetId: target.targetId,
        targetAuthorId: target.authorId || cleanHandle,
        targetAuthorHandle: cleanHandle,
        reason: selectedReason,
        details,
      });
      if (!res.success) {
        showStreakToast(res.error || 'Could not submit report.');
        setIsSubmitting(false);
        return;
      }
      if (target.targetType !== 'profile') {
        hideReportedPost(target.targetId);
      }
      try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
      const msg =
        target.targetType === 'profile'
          ? `Reported @${cleanHandle}. Thanks for keeping ble;p safe.`
          : `Reported & hidden from your feed.`;
      showStreakToast(msg);
      onActionDone?.('reported', msg);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        activeOpacity={1}
        onPress={onClose}
        style={styles.backdrop}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={(e) => e.stopPropagation()}
          style={styles.sheet}
        >
          <View style={styles.handleBar} />

          {step === 'menu' && (
            <>
              <Text style={styles.sheetTitle}>@{cleanHandle}</Text>
              <Text style={styles.sheetSub}>
                Actions only affect your own feed unless flagged by multiple classmates.
              </Text>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setStep('report')}
                style={styles.actionRow}
              >
                <View style={[styles.iconBadge, { backgroundColor: '#FEF2F2' }]}>
                  <Ionicons name="flag-outline" size={18} color="#DC2626" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.actionLabel, { color: '#DC2626' }]}>
                    Report {targetNoun}
                  </Text>
                  <Text style={styles.actionSub}>
                    Flag impersonation, harassment, or unsafe content
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setStep('confirm_block')}
                style={styles.actionRow}
              >
                <View style={[styles.iconBadge, { backgroundColor: '#F4F4F5' }]}>
                  <Ionicons name="ban-outline" size={18} color="#18181B" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.actionLabel}>Block @{cleanHandle}</Text>
                  <Text style={styles.actionSub}>
                    Hides all their Pebbles, Scrapbook cards &amp; Desk from you
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={onClose}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </>
          )}

          {step === 'report' && (
            <>
              <View style={styles.subHeader}>
                <TouchableOpacity onPress={() => setStep('menu')} style={styles.backIcon}>
                  <Ionicons name="arrow-back" size={18} color="#18181B" />
                </TouchableOpacity>
                <Text style={styles.subHeaderTitle}>Why are you reporting?</Text>
                <View style={{ width: 32 }} />
              </View>

              {REPORT_REASONS.map((r) => {
                const active = selectedReason === r.key;
                return (
                  <TouchableOpacity
                    key={r.key}
                    activeOpacity={0.8}
                    onPress={() => setSelectedReason(r.key)}
                    style={[styles.reasonRow, active && styles.reasonRowActive]}
                  >
                    <Ionicons
                      name={r.icon}
                      size={18}
                      color={active ? '#0047AB' : '#57534E'}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.reasonTitle, active && { color: '#0047AB' }]}>
                        {r.label}
                      </Text>
                      <Text style={styles.reasonSub}>{r.sub}</Text>
                    </View>
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={19}
                      color={active ? '#0047AB' : '#A8A29E'}
                    />
                  </TouchableOpacity>
                );
              })}

              <TextInput
                value={details}
                onChangeText={setDetails}
                placeholder="Add details (optional)"
                placeholderTextColor="#A8A29E"
                maxLength={220}
                style={styles.noteInput}
              />

              <TouchableOpacity
                activeOpacity={0.85}
                disabled={isSubmitting}
                onPress={handleSubmitReport}
                style={[styles.primaryDangerBtn, isSubmitting && { opacity: 0.7 }]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Submit Report</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          {step === 'confirm_block' && (
            <>
              <View style={styles.subHeader}>
                <TouchableOpacity onPress={() => setStep('menu')} style={styles.backIcon}>
                  <Ionicons name="arrow-back" size={18} color="#18181B" />
                </TouchableOpacity>
                <Text style={styles.subHeaderTitle}>Block @{cleanHandle}?</Text>
                <View style={{ width: 32 }} />
              </View>

              <Text style={styles.confirmBody}>
                You won&apos;t see @{cleanHandle}&apos;s Pebble drops, Scrapbook cards, or
                Profile Desk anymore. You can unblock them anytime from your Profile
                settings (⚙️ → Blocked Accounts).
              </Text>

              <TouchableOpacity
                activeOpacity={0.85}
                disabled={isSubmitting}
                onPress={handleConfirmBlock}
                style={[styles.primaryInkBtn, isSubmitting && { opacity: 0.7 }]}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Block @{cleanHandle}</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setStep('menu')}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelText}>Back</Text>
              </TouchableOpacity>
            </>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.52)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FAF8F2',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    borderTopWidth: 1.5,
    borderColor: '#E7E1D5',
  },
  handleBar: {
    width: 40,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: '#D6D0C4',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#18181B',
  },
  sheetSub: {
    fontSize: 12.5,
    color: '#78716C',
    marginTop: 2,
    marginBottom: 14,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#18181B',
  },
  actionSub: {
    fontSize: 12,
    color: '#78716C',
    marginTop: 2,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  backIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E1D5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#18181B',
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
  },
  reasonRowActive: {
    backgroundColor: '#EEF4FF',
    borderColor: '#93C5FD',
  },
  reasonTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#18181B',
  },
  reasonSub: {
    fontSize: 11.5,
    color: '#78716C',
    marginTop: 1,
  },
  noteInput: {
    height: 44,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 13,
    borderWidth: 1.2,
    borderColor: '#E7E1D5',
    fontSize: 13.5,
    color: '#18181B',
    marginTop: 4,
    marginBottom: 14,
  },
  primaryDangerBtn: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryInkBtn: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  confirmBody: {
    fontSize: 13.5,
    color: '#44403C',
    lineHeight: 20,
    marginBottom: 18,
  },
  cancelBtn: {
    marginTop: 4,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#78716C',
  },
});
