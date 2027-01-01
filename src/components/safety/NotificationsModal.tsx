import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useVaultStore } from '../../store/vaultStore';
import { safeHaptics } from '../../utils/haptics';
import {
  fetchRemoteProfilesList,
  type CampusNotificationRecord,
} from '../../services/backendService';

interface NotificationsModalProps {
  visible: boolean;
  initialView?: 'main' | 'requests';
  onClose: () => void;
  onOpenProfile?: (author: {
    authorId?: string;
    authorHandle?: string;
    authorName?: string;
    authorAvatar?: string;
    authorClass?: string;
  }) => void;
  onOpenScrapbook?: (targetId?: string) => void;
  onOpenPebble?: (dropId?: string, preferFriends?: boolean, notifType?: string) => void;
}

function formatShortRelativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms) || ms < 60000) return 'now';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  visible,
  initialView = 'main',
  onClose,
  onOpenProfile,
  onOpenScrapbook,
  onOpenPebble,
}) => {
  const insets = useSafeAreaInsets();
  const androidStatusBar = Platform.OS === 'android' ? (StatusBar.currentHeight || 32) : 0;
  const safeTop = Math.max(insets.top, Platform.OS === 'android' ? androidStatusBar + 10 : 12);

  const currentUserId = useVaultStore((s) => s.currentUserId);
  const userProfile = useVaultStore((s) => s.userProfile);
  const friendships = useVaultStore((s) => s.friendships);
  const notifications = useVaultStore((s) => s.notifications);
  const blockedUsers = useVaultStore((s) => s.blockedUsers);
  const sendFriendRequestTo = useVaultStore((s) => s.sendFriendRequestTo);
  const acceptFriendRequestById = useVaultStore((s) => s.acceptFriendRequestById);
  const removeFriendshipById = useVaultStore((s) => s.removeFriendshipById);
  const markAllNotificationsRead = useVaultStore((s) => s.markAllNotificationsRead);

  const [viewMode, setViewMode] = useState<'main' | 'requests'>(initialView);
  const [suggestedProfiles, setSuggestedProfiles] = useState<
    Array<{ id: string; name: string; username: string; avatarUri: string; department: string }>
  >([]);

  useEffect(() => {
    if (visible) {
      setViewMode(initialView);
      useVaultStore
        .getState()
        .refreshNotifications()
        .then(() => markAllNotificationsRead())
        .catch(() => {});
      fetchRemoteProfilesList()
        .then((list) => {
          setSuggestedProfiles(list || []);
        })
        .catch(() => {});
    }
  }, [visible, initialView, markAllNotificationsRead]);

  const incomingRequests = useMemo(() => {
    const me = (currentUserId || '').toLowerCase().trim();
    const myHandle = (userProfile?.username || '').replace(/^@/, '').toLowerCase().trim();
    return (friendships || []).filter((f) => {
      if (f.status !== 'pending') return false;
      const addrId = (f.addresseeId || '').toLowerCase().trim();
      const addrH = (f.addresseeHandle || '').replace(/^@/, '').toLowerCase().trim();
      return (me && addrId === me) || (myHandle && addrH === myHandle);
    });
  }, [friendships, currentUserId, userProfile?.username]);

  const { todayNotifs, earlierNotifs } = useMemo(() => {
    const now = Date.now();
    const ONE_DAY = 24 * 60 * 60 * 1000;
    const today: CampusNotificationRecord[] = [];
    const earlier: CampusNotificationRecord[] = [];
    for (const n of notifications || []) {
      const age = now - new Date(n.createdAt).getTime();
      if (age < ONE_DAY) today.push(n);
      else earlier.push(n);
    }
    return { todayNotifs: today, earlierNotifs: earlier };
  }, [notifications]);

  const suggestedClassmates = useMemo(() => {
    const me = (currentUserId || '').toLowerCase().trim();
    const myHandle = (userProfile?.username || '').replace(/^@/, '').toLowerCase().trim();
    const blockedIds = new Set((blockedUsers || []).map((b) => b.blockedId.toLowerCase()));
    const connectedIds = new Set<string>();
    const connectedHandles = new Set<string>();
    for (const f of friendships || []) {
      if (f.requesterId) connectedIds.add(f.requesterId.toLowerCase().trim());
      if (f.addresseeId) connectedIds.add(f.addresseeId.toLowerCase().trim());
      if (f.requesterHandle) connectedHandles.add(f.requesterHandle.replace(/^@/, '').toLowerCase().trim());
      if (f.addresseeHandle) connectedHandles.add(f.addresseeHandle.replace(/^@/, '').toLowerCase().trim());
    }
    return (suggestedProfiles || [])
      .filter((p) => {
        const pId = (p.id || '').toLowerCase().trim();
        const pH = (p.username || '').replace(/^@/, '').toLowerCase().trim();
        if (!pId && !pH) return false;
        if ((me && pId === me) || (myHandle && pH === myHandle)) return false;
        if (pId && blockedIds.has(pId)) return false;
        if ((pId && connectedIds.has(pId)) || (pH && connectedHandles.has(pH))) return false;
        return true;
      })
      .slice(0, 5);
  }, [suggestedProfiles, currentUserId, userProfile?.username, blockedUsers, friendships]);

  const firstReq = incomingRequests[0];
  const secondReq = incomingRequests[1];
  const requestSummaryText = useMemo(() => {
    if (!firstReq) return 'Approve or ignore requests';
    const handle = firstReq.requesterHandle
      ? `@${firstReq.requesterHandle.replace(/^@/, '')}`
      : firstReq.requesterName || 'Student';
    if (incomingRequests.length === 1) return handle;
    const rest = incomingRequests.length - 1;
    return `${handle} + ${rest} other${rest > 1 ? 's' : ''}`;
  }, [firstReq, incomingRequests.length]);

  const renderAvatar = (uri?: string, name?: string, size = 44) => {
    const hasUri = Boolean(uri && (uri.startsWith('http://') || uri.startsWith('https://')));
    if (hasUri) {
      return (
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#F4F4F5' }}
        />
      );
    }
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: '#EDE9FE',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: Math.round(size * 0.34), fontWeight: '800', color: '#6D28D9' }}>
          {(name || '?').slice(0, 2).toUpperCase()}
        </Text>
      </View>
    );
  };

  const renderNotifRow = (n: CampusNotificationRecord) => (
    <TouchableOpacity
      key={n.id}
      activeOpacity={0.78}
      onPress={() => {
        safeHaptics.impactLight();
        onClose();
        if (
          (n.type === 'quad_reaction' || n.type === 'quad_drop' || n.type === 'quad_stack') &&
          onOpenScrapbook
        ) {
          onOpenScrapbook(n.targetId);
          return;
        }
        if ((n.type === 'friend_drop' || n.type === 'pebble_reaction' || n.type === 'pebble_comment') && onOpenPebble) {
          onOpenPebble(n.targetId, n.type === 'friend_drop', n.type);
          return;
        }
        onOpenProfile?.({
          authorId: n.actorId,
          authorHandle: n.actorHandle,
          authorName: n.actorName,
          authorAvatar: n.actorAvatar,
        });
      }}
      style={[
        styles.notifRow,
        !n.isRead && { backgroundColor: 'rgba(99, 102, 241, 0.05)' },
      ]}
    >
      {renderAvatar(n.actorAvatar, n.actorName, 44)}
      <View style={styles.notifBody}>
        <Text style={styles.notifText} numberOfLines={2}>
          <Text style={styles.notifActor}>{n.actorName || 'Someone'} </Text>
          {n.message}{' '}
          <Text style={styles.notifTime}>{formatShortRelativeTime(n.createdAt)}</Text>
        </Text>
      </View>
      {n.targetPreviewUri ? (
        <Image source={{ uri: n.targetPreviewUri }} style={styles.notifThumb} />
      ) : !n.isRead ? (
        <View style={styles.unreadDot} />
      ) : null}
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent={false} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: safeTop, paddingBottom: insets.bottom }]}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              safeHaptics.impactLight();
              if (viewMode === 'requests') setViewMode('main');
              else onClose();
            }}
            style={styles.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-back" size={22} color="#18181B" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {viewMode === 'requests' ? 'Friend requests' : 'Notifications'}
          </Text>
        </View>

        {viewMode === 'requests' ? (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {incomingRequests.length === 0 ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="people-outline" size={28} color="#71717A" />
                </View>
                <Text style={styles.emptyTitle}>No pending requests</Text>
                <Text style={styles.emptySub}>
                  When classmates send you a friend request, you can confirm or decline them here.
                </Text>
              </View>
            ) : (
              incomingRequests.map((req) => (
                <TouchableOpacity
                  key={req.id}
                  activeOpacity={0.82}
                  onPress={() => {
                    onClose();
                    onOpenProfile?.({
                      authorId: req.requesterId,
                      authorHandle: req.requesterHandle,
                      authorName: req.requesterName,
                      authorAvatar: req.requesterAvatar,
                      authorClass: req.requesterDepartment,
                    });
                  }}
                  style={styles.requestCardRow}
                >
                  {renderAvatar(req.requesterAvatar, req.requesterName, 48)}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.reqName}>
                      {req.requesterName || 'Student'}
                    </Text>
                    <Text numberOfLines={1} style={styles.reqMeta}>
                      {req.requesterHandle ? `@${req.requesterHandle.replace(/^@/, '')}` : 'Campus'}
                      {req.requesterDepartment ? ` · ${req.requesterDepartment}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      safeHaptics.impactMedium();
                      acceptFriendRequestById(req.id);
                    }}
                    style={styles.confirmBtn}
                  >
                    <Text style={styles.confirmBtnText}>Confirm</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      safeHaptics.impactLight();
                      removeFriendshipById(req.id);
                    }}
                    style={styles.deleteBtn}
                  >
                    <Text style={styles.deleteBtnText}>Delete</Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {/* Top Row: Friend Requests (Instagram Follow Requests style) */}
            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => {
                safeHaptics.impactLight();
                setViewMode('requests');
              }}
              style={styles.requestsTopRow}
            >
              <View style={styles.stackedAvatarBox}>
                {firstReq ? (
                  <>
                    {secondReq && (
                      <View style={styles.stackedAvatarBack}>
                        {renderAvatar(secondReq.requesterAvatar, secondReq.requesterName, 34)}
                      </View>
                    )}
                    <View style={secondReq ? styles.stackedAvatarFront : undefined}>
                      {renderAvatar(firstReq.requesterAvatar, firstReq.requesterName, secondReq ? 36 : 44)}
                    </View>
                  </>
                ) : (
                  <View style={styles.emptyReqAvatar}>
                    <Ionicons name="person-add-outline" size={20} color="#18181B" />
                  </View>
                )}
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.requestsRowTitle}>Friend requests</Text>
                <Text numberOfLines={1} style={styles.requestsRowSub}>
                  {requestSummaryText}
                </Text>
              </View>

              <View style={styles.requestsRight}>
                {incomingRequests.length > 0 && <View style={styles.unreadDot} />}
                <Ionicons name="chevron-forward" size={18} color="#A1A1AA" />
              </View>
            </TouchableOpacity>

            <View style={styles.divider} />

            {/* Activity Notifications */}
            {todayNotifs.length === 0 && earlierNotifs.length === 0 ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="notifications-outline" size={28} color="#71717A" />
                </View>
                <Text style={styles.emptyTitle}>You’re all caught up</Text>
                <Text style={styles.emptySub}>
                  Reactions on your Pebbles and accepted friend requests will show up here.
                </Text>
              </View>
            ) : (
              <>
                {todayNotifs.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionTitle}>Today</Text>
                    {todayNotifs.map(renderNotifRow)}
                  </View>
                )}
                {earlierNotifs.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionTitle}>Earlier</Text>
                    {earlierNotifs.map(renderNotifRow)}
                  </View>
                )}
              </>
            )}

            {/* Classmates You May Know (Instagram-style discovery) */}
            {suggestedClassmates.length > 0 && (
              <View style={[styles.sectionBlock, { marginTop: 10 }]}>
                <Text style={styles.sectionTitle}>Classmates you may know</Text>
                {suggestedClassmates.map((person) => (
                  <TouchableOpacity
                    key={person.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      safeHaptics.impactLight();
                      onClose();
                      onOpenProfile?.({
                        authorId: person.id,
                        authorHandle: person.username,
                        authorName: person.name,
                        authorAvatar: person.avatarUri,
                        authorClass: person.department,
                      });
                    }}
                    style={styles.notifRow}
                  >
                    {renderAvatar(person.avatarUri, person.name, 44)}
                    <View style={styles.notifBody}>
                      <Text numberOfLines={1} style={styles.notifActor}>
                        {person.name}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 12.5, color: '#71717A', marginTop: 1 }}>
                        @{person.username.replace(/^@/, '')}
                        {person.department ? ` · ${person.department}` : ''}
                      </Text>
                    </View>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        safeHaptics.impactLight();
                        sendFriendRequestTo({
                          id: person.id,
                          handle: person.username,
                          name: person.name,
                          avatar: person.avatarUri,
                          department: person.department,
                        });
                      }}
                      style={styles.confirmBtn}
                    >
                      <Text style={styles.confirmBtnText}>Add</Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 14,
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.3,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  requestsTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 14,
  },
  stackedAvatarBox: {
    width: 46,
    height: 46,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stackedAvatarBack: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0.9,
  },
  stackedAvatarFront: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  emptyReqAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestsRowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#18181B',
  },
  requestsRowSub: {
    fontSize: 13.5,
    color: '#71717A',
    marginTop: 2,
  },
  requestsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6366F1',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E4E4E7',
    marginHorizontal: 18,
    marginBottom: 8,
  },
  sectionBlock: {
    paddingTop: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#18181B',
    paddingHorizontal: 18,
    marginBottom: 8,
  },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    gap: 12,
  },
  notifBody: {
    flex: 1,
  },
  notifText: {
    fontSize: 13.5,
    lineHeight: 18,
    color: '#27272A',
  },
  notifActor: {
    fontWeight: '700',
    color: '#18181B',
  },
  notifTime: {
    color: '#71717A',
  },
  notifThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#F4F4F5',
  },
  requestCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 12,
  },
  reqName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#18181B',
  },
  reqMeta: {
    fontSize: 12.5,
    color: '#71717A',
    marginTop: 1,
  },
  confirmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#18181B',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  deleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F4F4F5',
  },
  deleteBtnText: {
    color: '#18181B',
    fontSize: 13,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingTop: 48,
    gap: 10,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#18181B',
  },
  emptySub: {
    fontSize: 13.5,
    color: '#71717A',
    textAlign: 'center',
    lineHeight: 19,
  },
});
