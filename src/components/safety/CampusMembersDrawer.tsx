import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  FlatList,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { fetchRemoteProfilesList, fetchCampusFriendships } from '../../services/backendService';
import type { CampusFriendRecord } from '../../services/backendService';
import { useVaultStore } from '../../store/vaultStore';
import { safeHaptics } from '../../utils/haptics';
import { CORNER_THEMES } from '../profile/ProfileModal';
import { AddFriendModal } from './AddFriendModal';
import { MicroHintPill } from '../common/MicroHintPill';
import { useOneTimeHint } from '../../utils/onboardingHints';

const { width: SCREEN_W } = Dimensions.get('window');
const DRAWER_W = Math.min(Math.round(SCREEN_W * 0.82), 340);

export interface CampusMemberItem {
  id: string;
  name: string;
  username: string;
  avatarUri: string;
  department: string;
  themeId?: string;
  campusId?: string;
}

interface CampusMembersDrawerProps {
  visible: boolean;
  onClose: () => void;
  onSelectMember: (member: CampusMemberItem) => void;
}

export const CampusMembersDrawer: React.FC<CampusMembersDrawerProps> = ({
  visible,
  onClose,
  onSelectMember,
}) => {
  const insets = useSafeAreaInsets();
  const campusId = useVaultStore((s) => s.campusId);
  const currentUserId = useVaultStore((s) => s.currentUserId);
  const userProfile = useVaultStore((s) => s.userProfile);
  const blockedUsers = useVaultStore((s) => s.blockedUsers);
  const friendships = useVaultStore((s) => s.friendships);

  const [rendered, setRendered] = useState(visible);
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<CampusMemberItem[]>([]);
  const [liveCrewRecords, setLiveCrewRecords] = useState<CampusFriendRecord[]>([]);
  const [query, setQuery] = useState('');
  const [drawerTab, setDrawerTab] = useState<'campus' | 'crew'>('campus');
  const [segTrackW, setSegTrackW] = useState(0);
  const segSlide = useRef(new Animated.Value(0)).current;
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [showAddHint, dismissAddHint] = useOneTimeHint(
    'drawer_add_friend_v6',
    visible,
    { delayMs: 400, autoDismissMs: 5500 }
  );

  const translateX = useRef(new Animated.Value(DRAWER_W)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const isClosingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const animateClose = (fromDrag = false) => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    Animated.parallel([
      Animated.timing(translateX, {
        toValue: DRAWER_W,
        duration: fromDrag ? 150 : 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: fromDrag ? 140 : 170,
        useNativeDriver: true,
      }),
    ]).start(() => {
      isClosingRef.current = false;
      setRendered(false);
      setQuery('');
      if (fromDrag) {
        onCloseRef.current();
      }
    });
  };

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      setRendered(true);
      if (members.length === 0) setLoading(true);
      Promise.all([
        fetchRemoteProfilesList().catch(() => []),
        currentUserId
          ? fetchCampusFriendships(currentUserId, userProfile?.username).catch(() => [])
          : Promise.resolve([]),
      ])
        .then(([list, friendRows]) => {
          setMembers(list || []);
          if (Array.isArray(friendRows)) {
            setLiveCrewRecords(friendRows);
          }
        })
        .finally(() => setLoading(false));

      Animated.parallel([
        Animated.spring(translateX, {
          toValue: 0,
          damping: 26,
          stiffness: 300,
          mass: 0.7,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (rendered && !isClosingRef.current) {
      animateClose(false);
    }
    // Only react to `visible` transitions so setRendered(true) never restarts the spring
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const closeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_evt, g) =>
        g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.15,
      onMoveShouldSetPanResponder: (_evt, g) =>
        g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.15,
      onPanResponderMove: (_evt, g) => {
        if (g.dx > 0) {
          const clamped = Math.min(g.dx, DRAWER_W);
          translateX.setValue(clamped);
          backdropOpacity.setValue(Math.max(0, 1 - clamped / DRAWER_W));
        }
      },
      onPanResponderRelease: (_evt, g) => {
        if (g.dx > 60 || g.vx > 0.35) {
          safeHaptics.impactLight();
          animateClose(true);
        } else {
          Animated.parallel([
            Animated.spring(translateX, {
              toValue: 0,
              damping: 26,
              stiffness: 300,
              useNativeDriver: true,
            }),
            Animated.timing(backdropOpacity, {
              toValue: 1,
              duration: 120,
              useNativeDriver: true,
            }),
          ]).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateX, {
          toValue: 0,
          damping: 26,
          stiffness: 300,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  const handleSwitchTab = (next: 'campus' | 'crew') => {
    if (next === drawerTab) return;
    safeHaptics.impactLight();
    setDrawerTab(next);
    Animated.spring(segSlide, {
      toValue: next === 'crew' ? 1 : 0,
      damping: 22,
      stiffness: 280,
      useNativeDriver: true,
    }).start();
  };

  const membersById = useMemo(() => {
    const map = new Map<string, CampusMemberItem>();
    members.forEach((m) => {
      if (m.id) map.set(m.id.toLowerCase(), m);
    });
    return map;
  }, [members]);

  // Full Crew list: ALL accepted friends (same-campus + cross-campus), hydrated with live details
  const crewMembers = useMemo<CampusMemberItem[]>(() => {
    const myId = (currentUserId || '').toLowerCase();
    const myHandle = (userProfile?.username || '').replace(/^@/, '').toLowerCase();
    const source = liveCrewRecords.length > 0 ? liveCrewRecords : (friendships || []);
    const seen = new Map<string, CampusMemberItem>();

    source.forEach((f: any) => {
      if (f.status !== 'accepted') return;
      const reqId = String(f.requesterId || '').trim();
      const addrId = String(f.addresseeId || '').trim();
      const reqHandle = String(f.requesterHandle || '').replace(/^@/, '').trim();
      const addrHandle = String(f.addresseeHandle || '').replace(/^@/, '').trim();

      const iAmRequester =
        (myId && reqId.toLowerCase() === myId) ||
        (myHandle && reqHandle.toLowerCase() === myHandle);

      const peerId = iAmRequester ? addrId : reqId;
      const peerHandle = (iAmRequester ? addrHandle : reqHandle).replace(/^@/, '').trim();
      const peerName = iAmRequester ? f.addresseeName : f.requesterName;
      const peerAvatar = iAmRequester ? f.addresseeAvatar : f.requesterAvatar;
      const peerDept = iAmRequester ? f.addresseeDepartment : f.requesterDepartment;

      const key = (peerId || peerHandle).toLowerCase();
      if (!key || seen.has(key)) return;

      const localMatch = peerId ? membersById.get(peerId.toLowerCase()) : undefined;
      seen.set(key, {
        id: peerId || peerHandle,
        name: localMatch?.name || peerName || peerHandle || 'Student',
        username: localMatch?.username || peerHandle || 'student',
        avatarUri: localMatch?.avatarUri || peerAvatar || '',
        department: localMatch?.department || peerDept || '',
        themeId: localMatch?.themeId,
        campusId: localMatch?.campusId || (f.campusId && f.campusId !== campusId ? f.campusId : undefined),
      });
    });

    return Array.from(seen.values()).sort((a, b) =>
      (a.name || '').localeCompare(b.name || '')
    );
  }, [liveCrewRecords, friendships, membersById, currentUserId, userProfile?.username, campusId]);

  const filteredMembers = useMemo(() => {
    const blockedIds = new Set(blockedUsers.map((b) => b.blockedId.toLowerCase()));
    const blockedHandles = new Set(
      blockedUsers.map((b) => b.blockedHandle.replace(/^@/, '').toLowerCase()).filter(Boolean)
    );
    const q = query.trim().toLowerCase();
    const activePool = drawerTab === 'crew' ? crewMembers : members;

    return activePool
      .filter((m) => {
        const id = (m.id || '').toLowerCase();
        const handle = (m.username || '').replace(/^@/, '').toLowerCase();
        if (blockedIds.has(id) || (handle && blockedHandles.has(handle))) return false;
        if (!q) return true;
        return (
          (m.name || '').toLowerCase().includes(q) ||
          handle.includes(q) ||
          (m.department || '').toLowerCase().includes(q) ||
          (m.campusId || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (drawerTab === 'campus') {
          if (a.id === currentUserId) return -1;
          if (b.id === currentUserId) return 1;
        }
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [members, crewMembers, drawerTab, blockedUsers, query, currentUserId]);

  if (!rendered) return null;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
      </Animated.View>

      <Animated.View
        {...closeResponder.panHandlers}
        style={[
          styles.drawer,
          {
            width: DRAWER_W,
            paddingTop: insets.top + 14,
            paddingBottom: insets.bottom + 14,
            transform: [{ translateX }],
          },
        ]}
      >
        <View style={styles.dragHandleBar} />

        {/* Clean header matching your favorite layout (no redundant campus badge or duplicate count) */}
        <View style={styles.titleHeaderRow}>
          <Text style={styles.drawerTitle}>
            {drawerTab === 'crew' ? 'Your Crew' : 'Classmates'}
          </Text>
          <View style={styles.compactActions}>
            <TouchableOpacity
              onPress={() => {
                dismissAddHint();
                safeHaptics.impactLight();
                setShowAddFriend(true);
              }}
              style={styles.addFriendBtn}
              activeOpacity={0.82}
              accessibilityLabel="Add friend by username"
            >
              <Ionicons name="person-add-outline" size={14} color="#FFFFFF" />
              <Text style={styles.addFriendBtnText}>Add</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              activeOpacity={0.8}
              accessibilityLabel="Close drawer"
            >
              <Ionicons name="close" size={18} color="#18181B" />
            </TouchableOpacity>
          </View>
        </View>

        <MicroHintPill
          visible={showAddHint}
          text="Add friends from any campus"
          icon="person-add"
          arrow="top-right"
          onDismiss={dismissAddHint}
          style={{
            position: 'absolute',
            top: insets.top + 60,
            right: 54,
            alignItems: 'flex-end',
          }}
        />

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color="#78716C" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={
              drawerTab === 'crew'
                ? 'Search your crew...'
                : 'Search name, @handle, class...'
            }
            placeholderTextColor="#A8A29E"
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color="#A8A29E" />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.segRow}>
          <View
            style={styles.headerSegTrack}
            onLayout={(e) => setSegTrackW(e.nativeEvent.layout.width)}
          >
            {segTrackW > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.headerSegThumb,
                  {
                    width: (segTrackW - 8) / 2,
                    transform: [
                      {
                        translateX: segSlide.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, (segTrackW - 8) / 2],
                        }),
                      },
                    ],
                  },
                ]}
              />
            )}
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleSwitchTab('campus')}
              style={styles.headerSegBtn}
            >
              <Ionicons
                name="school-outline"
                size={13.5}
                color={drawerTab === 'campus' ? '#FFFFFF' : '#57534E'}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.headerSegText,
                  drawerTab === 'campus' && styles.headerSegTextActive,
                ]}
              >
                Campus · {members.length}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleSwitchTab('crew')}
              style={styles.headerSegBtn}
            >
              <Ionicons
                name="people-outline"
                size={13.5}
                color={drawerTab === 'crew' ? '#FFFFFF' : '#57534E'}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.headerSegText,
                  drawerTab === 'crew' && styles.headerSegTextActive,
                ]}
              >
                Crew · {crewMembers.length}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {loading && members.length === 0 ? (
          <View style={styles.centerEmpty}>
            <ActivityIndicator color="#0047AB" />
          </View>
        ) : (
          <FlatList
            data={filteredMembers}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 28, paddingTop: 2 }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="people-outline" size={28} color="#A8A29E" />
                <Text style={styles.emptyText}>
                  {query
                    ? `No matches for "${query}"`
                    : drawerTab === 'crew'
                    ? 'Tap + Add to build your Crew across campuses'
                    : 'No classmates found'}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isMe = item.id === currentUserId;
              const memberTheme =
                CORNER_THEMES.find((t) => t.id === item.themeId) || CORNER_THEMES[0];
              const isDarkCard = memberTheme.id === 'midnight';
              const hasAvatar =
                Boolean(item.avatarUri) &&
                (item.avatarUri.startsWith('http://') || item.avatarUri.startsWith('https://'));
              const initials = (item.name || item.username || '?')
                .trim()
                .slice(0, 2)
                .toUpperCase();
              return (
                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={() => {
                    safeHaptics.impactLight();
                    onSelectMember(item);
                  }}
                  style={[
                    styles.memberRow,
                    {
                      backgroundColor: memberTheme.bg,
                      borderColor: memberTheme.borderColor,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.avatarRing,
                      {
                        backgroundColor: isDarkCard
                          ? 'rgba(167, 139, 250, 0.28)'
                          : memberTheme.borderColor,
                      },
                    ]}
                  >
                    {hasAvatar ? (
                      <Image source={{ uri: item.avatarUri }} style={styles.avatar} />
                    ) : (
                      <View
                        style={[
                          styles.avatarFallback,
                          {
                            backgroundColor: isDarkCard
                              ? 'rgba(167, 139, 250, 0.22)'
                              : memberTheme.cardBg,
                          },
                        ]}
                      >
                        <Text style={[styles.avatarInitials, { color: memberTheme.accent }]}>
                          {initials}
                        </Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.memberInfo}>
                    <View style={styles.nameLine}>
                      <Text
                        numberOfLines={1}
                        style={[styles.memberName, { color: memberTheme.textPrimary }]}
                      >
                        {item.name}
                      </Text>
                      {isMe && (
                        <View
                          style={[
                            styles.youBadge,
                            { backgroundColor: memberTheme.accent },
                          ]}
                        >
                          <Text style={styles.youBadgeText}>YOU</Text>
                        </View>
                      )}
                      {!isMe &&
                        drawerTab === 'crew' &&
                        item.campusId &&
                        campusId &&
                        item.campusId.toLowerCase() !== campusId.toLowerCase() && (
                          <View style={styles.crossCampusBadge}>
                            <Text style={styles.crossCampusBadgeText}>
                              {item.campusId.split('.')[0].toUpperCase()}
                            </Text>
                          </View>
                        )}
                    </View>
                    <View style={styles.metaLine}>
                      <Text
                        numberOfLines={1}
                        style={[styles.memberHandle, { color: memberTheme.textSecondary }]}
                      >
                        @{item.username}
                      </Text>
                      {Boolean(item.department) && (
                        <View
                          style={[
                            styles.deptPill,
                            {
                              backgroundColor: memberTheme.cardBg,
                              borderColor: memberTheme.borderColor,
                            },
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[styles.deptText, { color: memberTheme.textPrimary }]}
                          >
                            {item.department}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={memberTheme.textSecondary} />
                </TouchableOpacity>
              );
            }}
          />
        )}
      </Animated.View>
      <AddFriendModal
        visible={showAddFriend}
        onClose={() => setShowAddFriend(false)}
        onViewDesk={(profile) => {
          setShowAddFriend(false);
          onSelectMember({
            id: profile.id,
            name: profile.name,
            username: profile.username,
            avatarUri: profile.avatarUri,
            department: profile.department,
            themeId: profile.themeId,
            campusId: profile.campusId,
          });
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 90,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(24, 24, 27, 0.42)',
  },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: '#FAF8F2',
    borderLeftWidth: 1.5,
    borderColor: '#EAE4D7',
    borderTopLeftRadius: 26,
    borderBottomLeftRadius: 26,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: -8, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 18,
  },
  dragHandleBar: {
    position: 'absolute',
    left: 6,
    top: '50%',
    marginTop: -20,
    width: 4,
    height: 40,
    borderRadius: 2,
    backgroundColor: '#D6D3D1',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingLeft: 4,
  },
  campusBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#EEF4FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 6,
  },
  campusLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: '#0047AB',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.3,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#EAE4D7',
  },
  countText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#57534E',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addFriendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 17,
    backgroundColor: '#18181B',
  },
  addFriendBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    paddingHorizontal: 13,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#18181B',
    paddingVertical: 0,
  },
  centerEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    marginTop: 40,
    gap: 8,
  },
  emptyText: {
    textAlign: 'center',
    fontSize: 13.5,
    color: '#78716C',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 11,
    borderWidth: 1.2,
    borderColor: '#EAE4D7',
    marginBottom: 9,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  memberRowSelf: {
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FBFF',
  },
  avatarRing: {
    width: 46,
    height: 46,
    borderRadius: 23,
    padding: 2,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRingSelf: {
    backgroundColor: '#BFDBFE',
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E5E7EB',
  },
  avatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0047AB',
  },
  memberInfo: {
    flex: 1,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  memberName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#18181B',
    flexShrink: 1,
  },
  youBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#0047AB',
  },
  youBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  memberHandle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78716C',
    flexShrink: 1,
  },
  deptPill: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: '#FAF8F2',
    borderWidth: 1,
    borderColor: '#EAE4D7',
  },
  deptText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#57534E',
  },
  titleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 12,
    marginTop: 2,
    gap: 10,
  },
  drawerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.4,
  },
  drawerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78716C',
    marginTop: 1,
  },
  segRow: {
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  headerSegTrack: {
    width: '100%',
    height: 42,
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3EFE6',
    borderRadius: 999,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E7E2D5',
  },
  headerSegThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 999,
    backgroundColor: '#18181B',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 4,
    elevation: 3,
  },
  headerSegBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    zIndex: 2,
  },
  headerSegText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#57534E',
  },
  headerSegTextActive: {
    color: '#FFFFFF',
  },
  compactActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
  crossCampusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: 'rgba(124, 58, 237, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.28)',
  },
  crossCampusBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#7C3AED',
    letterSpacing: 0.4,
  },
});
