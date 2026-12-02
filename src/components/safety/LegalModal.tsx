import React, { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

export type LegalDocType = 'privacy' | 'terms';

interface LegalModalProps {
  visible: boolean;
  initialDoc?: LegalDocType;
  onClose: () => void;
}

const PRIVACY_SECTIONS = [
  {
    title: '1. What we actually collect (no creepy tracking)',
    body: 'Just the basics to make your campus Desk work: your verified university email, real name, @handle, department/class, profile pic, and the Pebble drops, Scrapbook posts, captions, reactions, and comments you choose to share.',
  },
  {
    title: '2. Campus-only circle',
    body: 'Your profile and posts stay strictly inside your verified campus channel (like @paruluniversity.ac.in). Pebble drops disappear from the live deck after 24 hours and stay saved in your own Campus Diary archive unless you delete them.',
  },
  {
    title: '3. Safety, blocks & ID checks',
    body: 'If you block someone or report a post, we save that so your feed stays peaceful. If an account gets paused for impersonation and sends a student ID + live selfie to appeal, moderators only use those photos to confirm it’s really you — never for anything else.',
  },
  {
    title: '4. Your data, your call (Delete anytime)',
    body: 'Want a fresh start or want out? Go to Profile → Gear icon → Delete Account. It wipes your Desk, Pebble drops, Scrapbook posts, pinned photos, and login permanently.',
  },
  {
    title: '5. Slide into our inbox',
    body: 'Questions or data requests? Email esnanbiswas@gmail.com from your campus email and we’ve got you.',
  },
];

const TERMS_SECTIONS = [
  {
    title: '1. Keep it real (verified students only)',
    body: 'ble;p is strictly for real students with an active campus email. Use your real name (pick whatever @alias you want for your handle). Pretending to be a classmate, professor, or someone else is an instant no-go.',
  },
  {
    title: '2. Pass the vibe check (zero tolerance)',
    body: 'No NSFW/nudity, bullying, harassment, hate speech, threats, doxxing, or spamming the Scrapbook board. Break this rule and your post gets pulled — repeat or severe violations lead to suspension.',
  },
  {
    title: '3. Protect your peace (Report & Block)',
    body: 'See something off? Tap ••• to report or block. Reporting hides it from your screen right away and flags it for review. If multiple people flag an account for impersonation, it pauses until verified with a campus ID + selfie.',
  },
  {
    title: '4. You own what you post',
    body: 'Your photos, videos, and notes belong to you. Posting on Pebble or Scrapbook just lets your verified campus classmates see and react to them until you delete them.',
  },
  {
    title: '5. Leaving or getting the boot',
    body: 'You can delete your account anytime in Desk Settings. On our side, we can suspend accounts that break these rules or make campus unsafe.',
  },
];

export const LegalModal: React.FC<LegalModalProps> = ({
  visible,
  initialDoc = 'privacy',
  onClose,
}) => {
  const [activeDoc, setActiveDoc] = useState<LegalDocType>(initialDoc);

  useEffect(() => {
    if (visible) {
      setActiveDoc(initialDoc);
    }
  }, [visible, initialDoc]);

  const sections = activeDoc === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            {activeDoc === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
            <Ionicons name="close" size={20} color="#18181B" />
          </TouchableOpacity>
        </View>

        <View style={styles.tabRow}>
          <TouchableOpacity
            onPress={() => setActiveDoc('privacy')}
            style={[styles.tabPill, activeDoc === 'privacy' && styles.tabPillActive]}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeDoc === 'privacy' && styles.tabTextActive]}>
              Privacy Policy
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setActiveDoc('terms')}
            style={[styles.tabPill, activeDoc === 'terms' && styles.tabPillActive]}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeDoc === 'terms' && styles.tabTextActive]}>
              Terms of Service
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.updatedAt}>Effective: December 2026 • ble;p Campus</Text>
          {sections.map((sec) => (
            <View key={sec.title} style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{sec.title}</Text>
              <Text style={styles.sectionBody}>{sec.body}</Text>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FAF8F2',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: '#EAE4D7',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#18181B',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EAE4D7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 6,
  },
  tabPill: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: '#0047AB',
    borderColor: '#0047AB',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#57534E',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  scrollContent: {
    padding: 20,
    gap: 12,
    paddingBottom: 32,
  },
  updatedAt: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78716C',
    marginBottom: 2,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#18181B',
    marginBottom: 6,
  },
  sectionBody: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#57534E',
  },
});
