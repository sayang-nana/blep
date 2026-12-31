import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { safeHaptics } from '../../utils/haptics';

export type FeedbackTabKey = 'updates' | 'bug' | 'devs';
type FeedbackCategory = 'bug' | 'idea' | 'other';

const DEV_EMAIL = 'esnanbiswas@gmail.com';
const DEV_HANDLE = 'eshanbiswas';
const APP_VERSION = 'v1.0.0';

interface ChangelogEntry {
  version: string;
  date: string;
  tag: 'NEW' | 'POLISH' | 'FIX';
  title: string;
  items: string[];
}

const CHANGELOG: ChangelogEntry[] = [
  {
    version: 'v1.0.4',
    date: 'Dec 31, 2026',
    tag: 'NEW',
    title: 'Visual QR Cards & 2027 Ready',
    items: [
      'Upgraded profile QR stamp cards to the clean Visual QR v5 style with @username on the footer.',
      'Share now sends the actual PNG stamp card with the edit button hidden automatically.',
      'Added seasonal themes and real weekdays for all 12 months in Campus Diary (Jan–Dec 2027+).',
      'Added a global crash recovery screen so hiccups never leave you stuck.',
    ],
  },
  {
    version: 'v1.0.3',
    date: 'Dec 30, 2026',
    tag: 'NEW',
    title: 'Live @Mentions & Bookmark Clips',
    items: [
      'Type @ in a Pebble caption to open the live classmate hint drawer and drop tappable @username pills.',
      'Added 4 cute bookmark charm clips (Daisy, Neko, Heart, Star) to tag anyone with a pull animation.',
      'Fixed keyboard spacing when writing captions on Android.',
    ],
  },
  {
    version: 'v1.0.2',
    date: 'Dec 29, 2026',
    tag: 'POLISH',
    title: 'Threaded Replies & Instant Alerts',
    items: [
      'Instagram-style nested comment replies with collapsible "View replies" toggles.',
      'Tapping push or in-app notifications now jumps straight to the exact post and comments.',
      'Added swipe-down-to-close on all profiles with a smooth fading backdrop.',
    ],
  },
  {
    version: 'v1.0.1',
    date: 'Dec 28, 2026',
    tag: 'POLISH',
    title: 'Welcome Desk & Quick Links',
    items: [
      'New aesthetic Welcome Desk setup screen right after signup with real sticker placement.',
      'Added Add Friend by exact @username inside the Classmates drawer.',
      'Profile quick links now open directly in your browser or social app.',
    ],
  },
];

export interface FeedbackUpdatesModalProps {
  visible: boolean;
  initialTab?: FeedbackTabKey;
  onClose: () => void;
  userId?: string;
  username?: string;
  campusId?: string;
  onOpenDevProfile?: (handle: string) => void;
  theme: {
    id: string;
    bg: string;
    cardBg: string;
    textPrimary: string;
    textSecondary: string;
    accent: string;
    borderColor: string;
  };
}

export const FeedbackUpdatesModal: React.FC<FeedbackUpdatesModalProps> = ({
  visible,
  initialTab = 'updates',
  onClose,
  userId,
  username,
  campusId,
  onOpenDevProfile,
  theme,
}) => {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<FeedbackTabKey>(initialTab);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedMode, setSubmittedMode] = useState<'saved' | 'email' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
      setSubmittedMode(null);
      setErrorMsg(null);
    }
  }, [visible, initialTab]);

  const handleOpenEmail = async (subject: string, body = '') => {
    const url = `mailto:${DEV_EMAIL}?subject=${encodeURIComponent(subject)}${
      body ? `&body=${encodeURIComponent(body)}` : ''
    }`;
    try {
      await Linking.openURL(url);
    } catch {
      setErrorMsg(`Email us at ${DEV_EMAIL}`);
    }
  };

  const handleSubmitFeedback = async () => {
    const trimmed = message.trim();
    if (trimmed.length < 4) {
      setErrorMsg('Please write a quick note before sending.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    safeHaptics.impactMedium();

    const meta = `From: @${username || 'student'} | Campus: ${campusId || 'unknown'} | ${Platform.OS} | ${APP_VERSION}`;

    try {
      const { error } = await supabase.from('app_feedback').insert({
        user_id: userId || null,
        username: username || null,
        campus_id: campusId || null,
        category,
        message: trimmed,
        app_version: APP_VERSION,
        platform: Platform.OS,
      });

      if (!error) {
        safeHaptics.success();
        setMessage('');
        setSubmittedMode('saved');
        return;
      }

      // If app_feedback table isn't created yet, smoothly fall back to pre-filled email
      await handleOpenEmail(
        `ble;p ${category.toUpperCase()} Report (${APP_VERSION})`,
        `${trimmed}\n\n---\n${meta}`
      );
      setMessage('');
      setSubmittedMode('email');
    } catch {
      await handleOpenEmail(
        `ble;p ${category.toUpperCase()} Report (${APP_VERSION})`,
        `${trimmed}\n\n---\n${meta}`
      );
      setMessage('');
      setSubmittedMode('email');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getTagColors = (tag: ChangelogEntry['tag']) => {
    if (tag === 'NEW') return { bg: 'rgba(139, 92, 246, 0.14)', text: '#7C3AED' };
    if (tag === 'FIX') return { bg: 'rgba(16, 185, 129, 0.14)', text: '#059669' };
    return { bg: 'rgba(245, 158, 11, 0.15)', text: '#D97706' };
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: theme.bg }}
      >
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) + 6, borderColor: theme.borderColor }]}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
            Updates &amp; Support
          </Text>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.cardBg, borderColor: theme.borderColor }]}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={18} color={theme.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Segmented Tab Bar */}
        <View style={styles.tabRow}>
          <View style={[styles.tabTrack, { backgroundColor: theme.cardBg, borderColor: theme.borderColor }]}>
            {(
              [
                { key: 'updates', label: "What's New", icon: 'sparkles-outline' },
                { key: 'bug', label: 'Report Bug', icon: 'bug-outline' },
                { key: 'devs', label: 'Devs', icon: 'chatbubbles-outline' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  activeOpacity={0.8}
                  onPress={() => {
                    safeHaptics.impactLight();
                    setActiveTab(tab.key);
                    setErrorMsg(null);
                  }}
                  style={[
                    styles.tabBtn,
                    active && { backgroundColor: theme.accent },
                  ]}
                >
                  <Ionicons
                    name={tab.icon}
                    size={14}
                    color={active ? '#FFFFFF' : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.tabText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 24) + 20 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {activeTab === 'updates' && (
            <View style={{ gap: 12 }}>
              {CHANGELOG.map((entry) => {
                const badge = getTagColors(entry.tag);
                return (
                  <View
                    key={entry.version}
                    style={[
                      styles.card,
                      { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                    ]}
                  >
                    <View style={styles.entryTopRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={[styles.tagPill, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.tagText, { color: badge.text }]}>
                            {entry.tag}
                          </Text>
                        </View>
                        <Text style={[styles.versionText, { color: theme.textPrimary }]}>
                          {entry.version}
                        </Text>
                      </View>
                      <Text style={[styles.dateText, { color: theme.textSecondary }]}>
                        {entry.date}
                      </Text>
                    </View>
                    <Text style={[styles.entryTitle, { color: theme.textPrimary }]}>
                      {entry.title}
                    </Text>
                    <View style={{ gap: 6, marginTop: 4 }}>
                      {entry.items.map((item, idx) => (
                        <View key={idx} style={styles.bulletRow}>
                          <Text style={[styles.bulletDot, { color: theme.accent }]}>•</Text>
                          <Text style={[styles.bulletText, { color: theme.textSecondary }]}>
                            {item}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {activeTab === 'bug' && (
            <View style={{ gap: 14 }}>
              {submittedMode ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.cardBg,
                      borderColor: theme.borderColor,
                      alignItems: 'center',
                      paddingVertical: 28,
                    },
                  ]}
                >
                  <View style={[styles.successCircle, { backgroundColor: 'rgba(16, 185, 129, 0.14)' }]}>
                    <Ionicons name="checkmark" size={26} color="#059669" />
                  </View>
                  <Text style={[styles.entryTitle, { color: theme.textPrimary, marginTop: 12 }]}>
                    {submittedMode === 'saved' ? 'Got it! Thanks ✨' : 'Email draft ready ✉️'}
                  </Text>
                  <Text style={[styles.helperText, { color: theme.textSecondary, textAlign: 'center', marginTop: 6 }]}>
                    {submittedMode === 'saved'
                      ? 'Your note went straight to the ble;p dev team.'
                      : 'Just hit send in your email app so we see every detail.'}
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setSubmittedMode(null)}
                    style={[styles.secondaryBtn, { borderColor: theme.borderColor, marginTop: 18 }]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>
                      Send another note
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor, gap: 14 },
                  ]}
                >
                  <View>
                    <Text style={[styles.entryTitle, { color: theme.textPrimary }]}>
                      Spot a bug or have an idea?
                    </Text>
                    <Text style={[styles.helperText, { color: theme.textSecondary, marginTop: 4 }]}>
                      Tell us what happened and we'll fix it in the next drop.
                    </Text>
                  </View>

                  <View style={styles.chipRow}>
                    {(
                      [
                        { key: 'bug', label: 'Bug', icon: 'bug-outline' },
                        { key: 'idea', label: 'Idea', icon: 'bulb-outline' },
                        { key: 'other', label: 'Other', icon: 'chatbox-ellipses-outline' },
                      ] as const
                    ).map((opt) => {
                      const active = category === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          activeOpacity={0.8}
                          onPress={() => {
                            safeHaptics.impactLight();
                            setCategory(opt.key);
                          }}
                          style={[
                            styles.categoryChip,
                            {
                              backgroundColor: active ? theme.accent : theme.bg,
                              borderColor: active ? theme.accent : theme.borderColor,
                            },
                          ]}
                        >
                          <Ionicons
                            name={opt.icon}
                            size={14}
                            color={active ? '#FFFFFF' : theme.textSecondary}
                          />
                          <Text
                            style={[
                              styles.categoryChipText,
                              { color: active ? '#FFFFFF' : theme.textPrimary },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <TextInput
                    value={message}
                    onChangeText={(txt) => {
                      setMessage(txt);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder={
                      category === 'bug'
                        ? 'What broke? Which screen were you on?'
                        : category === 'idea'
                        ? 'What would make ble;p even cooler?'
                        : 'Tell us anything...'
                    }
                    placeholderTextColor={theme.textSecondary}
                    multiline
                    maxLength={600}
                    textAlignVertical="top"
                    style={[
                      styles.textArea,
                      {
                        color: theme.textPrimary,
                        backgroundColor: theme.bg,
                        borderColor: theme.borderColor,
                      },
                    ]}
                  />

                  <View style={styles.counterRow}>
                    <Text style={[styles.errorText, { color: '#EF4444' }]}>
                      {errorMsg || ''}
                    </Text>
                    <Text style={[styles.dateText, { color: theme.textSecondary }]}>
                      {message.length}/600
                    </Text>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.88}
                    disabled={isSubmitting}
                    onPress={handleSubmitFeedback}
                    style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>Send to Devs</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {activeTab === 'devs' && (
            <View style={{ gap: 12 }}>
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.cardBg, borderColor: theme.borderColor, gap: 6 },
                ]}
              >
                <Text style={[styles.entryTitle, { color: theme.textPrimary }]}>
                  Built by students, for campus
                </Text>
                <Text style={[styles.helperText, { color: theme.textSecondary }]}>
                  ble;p is made right here — reach out anytime for bugs, campus rollouts, collabs, or just to say hi.
                </Text>
              </View>

              <View
                style={[
                  styles.listCard,
                  { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                ]}
              >
                {onOpenDevProfile && (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      safeHaptics.impactLight();
                      onClose();
                      onOpenDevProfile(DEV_HANDLE);
                    }}
                    style={[styles.devRow, { borderBottomWidth: 1, borderColor: theme.borderColor }]}
                  >
                    <View style={[styles.devIconCircle, { backgroundColor: 'rgba(139, 92, 246, 0.14)' }]}>
                      <Ionicons name="person-outline" size={18} color="#7C3AED" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.devRowTitle, { color: theme.textPrimary }]}>
                        @{DEV_HANDLE} on ble;p
                      </Text>
                      <Text style={[styles.devRowSub, { color: theme.textSecondary }]}>
                        Open creator Profile Desk
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    safeHaptics.impactLight();
                    handleOpenEmail(`Hello ble;p devs (${APP_VERSION})`);
                  }}
                  style={styles.devRow}
                >
                  <View style={[styles.devIconCircle, { backgroundColor: 'rgba(14, 165, 233, 0.14)' }]}>
                    <Ionicons name="mail-outline" size={18} color="#0284C7" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.devRowTitle, { color: theme.textPrimary }]}>
                      Email Support
                    </Text>
                    <Text style={[styles.devRowSub, { color: theme.textSecondary }]}>
                      {DEV_EMAIL}
                    </Text>
                  </View>
                  <Ionicons name="open-outline" size={16} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>

              <Text style={[styles.versionFooter, { color: theme.textSecondary }]}>
                ble;p {APP_VERSION} · Made with caffeine
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 8,
  },
  tabTrack: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    height: 34,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  listCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  entryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  versionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  dateText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  entryTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  helperText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  bulletDot: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '800',
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryChipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  textArea: {
    minHeight: 120,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    lineHeight: 20,
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -6,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  primaryBtn: {
    height: 46,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  successCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 15,
  },
  devIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devRowTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  devRowSub: {
    fontSize: 12,
    marginTop: 1,
  },
  versionFooter: {
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 6,
  },
});
