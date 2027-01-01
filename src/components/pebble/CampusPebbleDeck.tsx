import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  useWindowDimensions,
  Animated as RNAnimated,
  Modal,
  ScrollView,
  Platform,
  StatusBar,
  TextInput,
  KeyboardAvoidingView,
  Keyboard,
  Pressable,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { PebbleMoment, PebbleComment, PebbleTaggedFriend, PebbleClipStyle } from '../../types/pebble';
import { getStudentProfile, isCurrentUser } from '../../data/mockStudentProfiles';
import { CampusMomentUploadModal } from './CampusMomentUploadModal';
import { BookmarkCharmClip } from './BookmarkCharmClip';
import { NotificationsModal } from '../safety/NotificationsModal';
import type { NavTabKey } from '../navigation/FloatingNavBar';
import { SafetyActionSheet, type SafetyTarget } from '../safety/SafetyActionSheet';
import { useVaultStore } from '../../store/vaultStore';
import {
  recordDropViewer,
  recordDropReaction,
  subscribePebbleStats,
  subscribePebbleDrops,
  fetchRemoteProfile,
  fetchRemoteProfilesList,
  PEER_PROFILE_CACHE,
  fetchPebbleComments,
  addPebbleComment,
  togglePebbleCommentLike,
  subscribePebbleComments,
} from '../../services/backendService';
import { Video, ResizeMode } from '../quad/SafeVideo';
import { formatTimeAgo } from '../../utils/timeAgo';
import { useVideoThumbnail, isVideoUrl } from '../../utils/thumbnailHelper';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Easy 1-word style toggle: flip 'polaroid' <-> 'squircle' anytime to revert
const PEBBLE_CARD_STYLE: 'polaroid' | 'squircle' = 'polaroid';
const IS_POLAROID = PEBBLE_CARD_STYLE === 'polaroid';

// Dynamic responsive bounds: slightly wider squircle (width:height = 8:9) so Pebbles feel bold without vertical overlap
const MAX_ALLOWED_HEIGHT = Math.max(
  210,
  Math.min(Math.round(SCREEN_HEIGHT * 0.37), SCREEN_HEIGHT - 450)
);
const PEBBLE_WIDTH = Math.min(
  SCREEN_WIDTH - 62,
  308,
  Math.round(MAX_ALLOWED_HEIGHT * (8 / 9))
);
const PEBBLE_HEIGHT = Math.round(PEBBLE_WIDTH * (9 / 8));
const SQUIRCLE_RADIUS = Math.round(PEBBLE_WIDTH * 0.27);

const CUSTOM_REACTION_EMOJIS = ['🔥', '✨', '😂', '⚡', '🎉', '😭', '💯', '🫡', '👀', '🤌', '🫶', '💀', '💖', '🫠', '🥳', '🚀'];

interface CampusPebbleDeckProps {
  onOpenProfile?: (author?: PebbleMoment) => void;
  onOpenMembers?: () => void;
  onNavigateTab?: (tab: NavTabKey, quadTargetId?: string) => void;
  isProfileOpen?: boolean;
}

const DeckBackCard: React.FC<{
  moment: PebbleMoment;
  style: any;
}> = ({ moment, style }) => {
  const isVid =
    moment.mediaType === 'video' ||
    Boolean(moment.videoUri) ||
    isVideoUrl(moment.imageUri);

  const validPhotoUri =
    !isVid && moment.imageUri && !isVideoUrl(moment.imageUri)
      ? moment.imageUri
      : undefined;

  const validThumbUri =
    moment.thumbnailUri && !isVideoUrl(moment.thumbnailUri)
      ? moment.thumbnailUri
      : undefined;

  const { resolvedThumbnail } = useVideoThumbnail(
    isVid ? (moment.videoUri || moment.imageUri) : undefined,
    validThumbUri,
    moment.videoUri
  );

  const displayUri = validThumbUri || validPhotoUri || resolvedThumbnail;
  const [loadError, setLoadError] = useState(false);

  return (
    <View style={[styles.backPebbleCardBase, IS_POLAROID && styles.polaroidBackFrame, style]}>
      <View style={IS_POLAROID ? styles.polaroidPhotoBox : styles.squircleMediaBox}>
        {displayUri && !loadError ? (
          <Image
            source={{ uri: displayUri }}
            style={styles.pebbleImage}
            resizeMode="cover"
            onError={() => setLoadError(true)}
          />
        ) : (
          <View style={styles.backPebblePlaceholder}>
            {isVid ? (
              <View style={styles.backPebbleVideoIconBadge}>
                <Ionicons name="videocam" size={26} color="#FFFFFF" />
              </View>
            ) : (
              <View style={styles.backPebbleAvatarFallback}>
                {moment.authorAvatar ? (
                  <Image
                    source={{ uri: moment.authorAvatar }}
                    style={styles.backPebbleAvatarImg}
                    resizeMode="cover"
                  />
                ) : (
                  <Ionicons name="sparkles" size={24} color="#D4D4D8" />
                )}
              </View>
            )}
          </View>
        )}

        {/* Dimmer overlay for subtle depth */}
        <View style={styles.backCardDimmerLight} />
      </View>
    </View>
  );
};

const CampusGridCardThumb: React.FC<{ item: PebbleMoment }> = ({ item }) => {
  const isVid =
    item.mediaType === 'video' ||
    Boolean(item.videoUri) ||
    isVideoUrl(item.imageUri);

  const validPhotoUri =
    !isVid && item.imageUri && !isVideoUrl(item.imageUri)
      ? item.imageUri
      : undefined;

  const validThumbUri =
    item.thumbnailUri && !isVideoUrl(item.thumbnailUri)
      ? item.thumbnailUri
      : undefined;

  const { resolvedThumbnail } = useVideoThumbnail(
    isVid ? (item.videoUri || item.imageUri) : undefined,
    validThumbUri,
    item.videoUri
  );

  const displayUri = validThumbUri || validPhotoUri || resolvedThumbnail;
  const [loadError, setLoadError] = useState(false);

  if (displayUri && !loadError) {
    return (
      <Image
        source={{ uri: displayUri }}
        style={styles.gridCardImg}
        resizeMode="cover"
        onError={() => setLoadError(true)}
      />
    );
  }

  return (
    <View style={[styles.gridCardImg, { backgroundColor: '#27272A', alignItems: 'center', justifyContent: 'center' }]}>
      {isVid ? (
        <View style={styles.backPebbleVideoIconBadge}>
          <Ionicons name="videocam" size={22} color="#FFFFFF" />
        </View>
      ) : (
        <View style={styles.backPebbleAvatarFallback}>
          {item.authorAvatar ? (
            <Image
              source={{ uri: item.authorAvatar }}
              style={styles.backPebbleAvatarImg}
              resizeMode="cover"
            />
          ) : (
            <Ionicons name="sparkles" size={20} color="#D4D4D8" />
          )}
        </View>
      )}
    </View>
  );
};

export const CampusPebbleDeck: React.FC<CampusPebbleDeckProps> = React.memo(({
  onOpenProfile,
  onOpenMembers,
  onNavigateTab,
  isProfileOpen = false,
}) => {
  const rawMoments = useVaultStore((state) => state.pebbleMoments);
  const blockedUsers = useVaultStore((state) => state.blockedUsers);
  const hiddenPostIds = useVaultStore((state) => state.hiddenPostIds);
  const friendships = useVaultStore((state) => state.friendships);
  const notifications = useVaultStore((state) => state.notifications);
  const seenRequestIds = useVaultStore((state) => state.seenRequestIds);
  const pendingPushAction = useVaultStore((state) => state.pendingPushAction);
  const setPendingPushAction = useVaultStore((state) => state.setPendingPushAction);
  const currentUserId = useVaultStore((state) => state.currentUserId);
  const userProfile = useVaultStore((state) => state.userProfile);
  const seenMomentIds = useVaultStore((state) => state.seenMomentIds);
  const [pebbleFeedTab, setPebbleFeedTab] = useState<'campus' | 'friends'>('campus');
  const [isNotifsModalOpen, setIsNotifsModalOpen] = useState(false);
  const [notifsInitialView, setNotifsInitialView] = useState<'main' | 'requests'>('main');
  const lastHandledPushNonceRef = useRef<number>(0);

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

  const unreadNotifsCount = useMemo(
    () =>
      (notifications || []).filter((n) => !n.isRead).length +
      incomingRequests.filter((r) => !(seenRequestIds || []).includes(r.id)).length,
    [notifications, incomingRequests, seenRequestIds]
  );
  const now = Date.now();
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

  const friendKeys = useMemo(() => {
    const ids = new Set<string>();
    const handles = new Set<string>();
    const me = (currentUserId || '').toLowerCase().trim();
    for (const f of friendships || []) {
      if (f.status !== 'accepted') continue;
      const reqId = (f.requesterId || '').toLowerCase().trim();
      const addrId = (f.addresseeId || '').toLowerCase().trim();
      if (reqId === me) {
        if (addrId) ids.add(addrId);
        const h = (f.addresseeHandle || '').replace(/^@/, '').toLowerCase().trim();
        if (h) handles.add(h);
      } else if (addrId === me) {
        if (reqId) ids.add(reqId);
        const h = (f.requesterHandle || '').replace(/^@/, '').toLowerCase().trim();
        if (h) handles.add(h);
      }
    }
    return { ids, handles };
  }, [friendships, currentUserId]);

  const { campusMoments, friendsMoments } = useMemo(() => {
    const blockedIds = new Set(blockedUsers.map((b) => b.blockedId.toLowerCase()));
    const blockedHandles = new Set(
      blockedUsers.map((b) => b.blockedHandle.replace(/^@/, '').toLowerCase()).filter(Boolean)
    );
    const hiddenSet = new Set(hiddenPostIds);

    const activeCampusId = (useVaultStore.getState().campusId || 'parul.edu').trim().toLowerCase();
    const campus: PebbleMoment[] = [];
    const friends: PebbleMoment[] = [];

    for (const m of rawMoments || []) {
      const created = m.createdAt ? Number(m.createdAt) : now;
      if ((now - created) >= TWENTY_FOUR_HOURS_MS) continue;
      if (hiddenSet.has(m.id)) continue;
      const aId = (m.authorId || '').toLowerCase().trim();
      const aHandle = (m.authorHandle || '').replace(/^@/, '').toLowerCase().trim();
      if (aId && blockedIds.has(aId)) continue;
      if (aHandle && blockedHandles.has(aHandle)) continue;

      const isMine = isCurrentUser(m);
      const isFriend =
        isMine ||
        (aId && friendKeys.ids.has(aId)) ||
        (aHandle && friendKeys.handles.has(aHandle));
      const dropCampus = (m.campusId || '').trim().toLowerCase();
      const isSameCampus = !dropCampus || dropCampus === activeCampusId;

      if (isSameCampus && (m.audience !== 'friends' || isFriend)) {
        campus.push(m);
      }
      if (isFriend) {
        friends.push(m);
      }
    }

    return { campusMoments: campus, friendsMoments: friends };
  }, [rawMoments, blockedUsers, hiddenPostIds, friendKeys, now]);

  const moments = pebbleFeedTab === 'friends' ? friendsMoments : campusMoments;
  const unseenFriendsCount = useMemo(
    () => friendsMoments.filter((m) => !isCurrentUser(m) && !seenMomentIds.includes(m.id)).length,
    [friendsMoments, seenMomentIds]
  );
  const setMoments = useVaultStore((state) => state.setPebbleMoments);
  const addPebbleMoment = useVaultStore((state) => state.addPebbleMoment);
  const vaultDrops = useVaultStore((state) => state.vaultDrops);
  const deletePebbleMoment = useVaultStore((state) => state.deletePebbleMoment);
  const hasCompletedPebbleStack = useVaultStore((state) => state.hasCompletedPebbleStack);
  const setHasCompletedPebbleStack = useVaultStore((state) => state.setHasCompletedPebbleStack);
  const markMomentSeen = useVaultStore((state) => state.markMomentSeen);
  const resetSeenMoments = useVaultStore((state) => state.resetSeenMoments);
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [stageHeight, setStageHeight] = useState(0);
  const [metaHeight, setMetaHeight] = useState(0);
  const insets = useSafeAreaInsets();
  const androidStatusBar = Platform.OS === 'android' ? (StatusBar.currentHeight || 36) : 0;
  const safeTop = Math.max(
    insets.top,
    Platform.OS === 'android' ? androidStatusBar + 14 : 12,
    Platform.OS === 'android' ? 48 : 0
  );
  const [currentIndex, setCurrentIndex] = useState(() => {
    const firstUnseenIdx = moments.findIndex((m) => !seenMomentIds.includes(m.id));
    if (firstUnseenIdx === -1 && moments.length > 0) {
      return moments.length;
    }
    return firstUnseenIdx >= 0 ? firstUnseenIdx : 0;
  });
  const [isGridModalOpen, setIsGridModalOpen] = useState(false);
  const [isSnapModalOpen, setIsSnapModalOpen] = useState(false);
  const [taggedMomentForSheet, setTaggedMomentForSheet] = useState<PebbleMoment | null>(null);
  const [campusProfiles, setCampusProfiles] = useState<
    Array<{ id: string; name: string; username: string; avatarUri: string; department: string }>
  >([]);

  useEffect(() => {
    let active = true;
    fetchRemoteProfilesList()
      .then((list) => {
        if (active && Array.isArray(list)) setCampusProfiles(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUserId]);

  const knownProfilesByHandle = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; handle: string; avatar: string; department?: string }
    >();
    const meId = (currentUserId || '').toLowerCase().trim();
    const meHandle = (userProfile?.username || '').replace(/^@+/, '').toLowerCase().trim();
    if (meHandle) {
      map.set(meHandle, {
        id: currentUserId || 'user-me',
        name: userProfile?.name || meHandle,
        handle: meHandle,
        avatar: userProfile?.avatarUri || '',
        department: userProfile?.department,
      });
    }
    for (const c of campusProfiles) {
      const h = (c.username || '').replace(/^@+/, '').toLowerCase().trim();
      if (!h) continue;
      map.set(h, {
        id: c.id,
        name: c.name,
        handle: h,
        avatar: c.avatarUri || '',
        department: c.department,
      });
    }
    for (const f of friendships || []) {
      if (f.status !== 'accepted') continue;
      const reqId = (f.requesterId || '').toLowerCase().trim();
      const reqH = (f.requesterHandle || '').replace(/^@+/, '').toLowerCase().trim();
      const isMeReq = (meId && reqId === meId) || (meHandle && reqH === meHandle);
      const id = isMeReq ? f.addresseeId : f.requesterId;
      const h = String(isMeReq ? f.addresseeHandle : f.requesterHandle || '')
        .replace(/^@+/, '')
        .toLowerCase()
        .trim();
      if (!h) continue;
      map.set(h, {
        id: id || h,
        name: String(isMeReq ? f.addresseeName : f.requesterName || h),
        handle: h,
        avatar: String(isMeReq ? f.addresseeAvatar : f.requesterAvatar || ''),
      });
    }
    return map;
  }, [campusProfiles, friendships, currentUserId, userProfile]);
  const clipPullY = useRef(new RNAnimated.Value(0)).current;
  const clipWiggle = useRef(new RNAnimated.Value(0)).current;

  const handleClipBookmarkPress = (moment: PebbleMoment) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    clipPullY.setValue(0);
    clipWiggle.setValue(0);
    RNAnimated.sequence([
      RNAnimated.parallel([
        RNAnimated.timing(clipPullY, {
          toValue: -12,
          duration: 115,
          useNativeDriver: true,
        }),
        RNAnimated.timing(clipWiggle, {
          toValue: 1,
          duration: 115,
          useNativeDriver: true,
        }),
      ]),
      RNAnimated.parallel([
        RNAnimated.spring(clipPullY, {
          toValue: 0,
          friction: 4.5,
          tension: 190,
          useNativeDriver: true,
        }),
        RNAnimated.spring(clipWiggle, {
          toValue: 0,
          friction: 4.5,
          tension: 190,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
    setTimeout(() => setTaggedMomentForSheet(moment), 140);
  };
  const [isSharingPolaroid, setIsSharingPolaroid] = useState(false);
  const [shareTargetMoment, setShareTargetMoment] = useState<{
    id?: string;
    imageUri?: string;
    mediaUri?: string;
    videoUri?: string;
    thumbnailUri?: string;
    caption?: string;
  } | null>(null);
  const sharePolaroidRef = useRef<any>(null);

  const handleSharePolaroid = async (
    targetMoment?: {
      id?: string;
      imageUri?: string;
      mediaUri?: string;
      videoUri?: string;
      thumbnailUri?: string;
      caption?: string;
    } | null
  ) => {
    const m: any = targetMoment || currentMoment;
    if (!m || isSharingPolaroid) return;
    setShareTargetMoment(m);
    setIsSharingPolaroid(true);
    try {
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
      const rawVideoUrl =
        m.videoUri ||
        (m.imageUri && isVideoUrl(m.imageUri) ? m.imageUri : undefined) ||
        (m.mediaUri && isVideoUrl(m.mediaUri) ? m.mediaUri : undefined);

      // Video Pebble: share the actual playable .mp4 instead of a still frame snapshot
      if (rawVideoUrl) {
        useVaultStore.getState().showStreakToast('Preparing video...');
        let localVideoUri = rawVideoUrl;
        if (rawVideoUrl.startsWith('http')) {
          const dest = `${FileSystem.cacheDirectory}blep_share_${Date.now()}.mp4`;
          const dl = await FileSystem.downloadAsync(rawVideoUrl, dest);
          localVideoUri = dl.uri;
        }
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(localVideoUri, {
            mimeType: 'video/mp4',
            dialogTitle: 'Share Pebble Video',
            UTI: 'public.mpeg-4',
          });
        } else {
          const perm = await MediaLibrary.requestPermissionsAsync(true);
          if (!perm.granted) {
            useVaultStore.getState().showStreakToast('Allow Photos permission to save your video');
            return;
          }
          await MediaLibrary.saveToLibraryAsync(localVideoUri);
          useVaultStore.getState().showStreakToast('Saved video to Photos ✨');
        }
        return;
      }

      // Photo Pebble: give the off-screen Polaroid card time to lay out and paint
      await new Promise((r) => setTimeout(r, 180));
      if (!sharePolaroidRef.current) return;
      const uri = await captureRef(sharePolaroidRef, {
        format: 'png',
        quality: 0.95,
        result: 'tmpfile',
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: 'Share Polaroid',
          UTI: 'public.png',
        });
      } else {
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (!perm.granted) {
          useVaultStore.getState().showStreakToast('Allow Photos permission to save your Polaroid');
          return;
        }
        await MediaLibrary.saveToLibraryAsync(uri);
        useVaultStore.getState().showStreakToast('Saved clean Polaroid to Photos ✨');
      }
    } catch (err: any) {
      const msg = err?.message ? String(err.message).slice(0, 80) : 'Could not create share card';
      console.warn('handleSharePolaroid error:', err);
      useVaultStore.getState().showStreakToast(msg);
    } finally {
      setIsSharingPolaroid(false);
    }
  };

  const pendingJumpRef = useRef<{
    targetId: string;
    preferredTab: 'friends' | 'campus';
    openComments?: boolean;
    expiresAt: number;
  } | null>(null);

  const tryJumpToTarget = useCallback(
    (targetId: string, preferredTab: 'friends' | 'campus'): boolean => {
      const firstList = preferredTab === 'friends' ? friendsMoments : campusMoments;
      const secondTab = preferredTab === 'friends' ? 'campus' : 'friends';
      const secondList = secondTab === 'friends' ? friendsMoments : campusMoments;

      const idx1 = firstList.findIndex((m) => m.id === targetId);
      if (idx1 >= 0) {
        setPebbleFeedTab(preferredTab);
        setIsPaused(false);
        setCurrentIndex(idx1);
        return true;
      }
      const idx2 = secondList.findIndex((m) => m.id === targetId);
      if (idx2 >= 0) {
        setPebbleFeedTab(secondTab);
        setIsPaused(false);
        setCurrentIndex(idx2);
        return true;
      }
      return false;
    },
    [friendsMoments, campusMoments]
  );

  // Fulfill a pending notification jump the instant fresh drops arrive
  useEffect(() => {
    const pending = pendingJumpRef.current;
    if (!pending) return;
    if (Date.now() > pending.expiresAt) {
      pendingJumpRef.current = null;
      return;
    }
    if (tryJumpToTarget(pending.targetId, pending.preferredTab)) {
      const shouldOpenComments = Boolean(pending.openComments);
      pendingJumpRef.current = null;
      if (shouldOpenComments) {
        setTimeout(() => setIsCommentsSheetOpen(true), 220);
      }
    }
  }, [friendsMoments, campusMoments, tryJumpToTarget]);

  useEffect(() => {
    if (!pendingPushAction || pendingPushAction.nonce === lastHandledPushNonceRef.current) return;
    lastHandledPushNonceRef.current = pendingPushAction.nonce;
    const { type, targetId } = pendingPushAction;
    setPendingPushAction(null);

    if (type === 'friend_request') {
      setNotifsInitialView('requests');
      setIsNotifsModalOpen(true);
      return;
    }
    if (type === 'friend_accept') {
      setNotifsInitialView('main');
      setIsNotifsModalOpen(true);
      return;
    }
    if (type === 'friend_drop' || type === 'pebble_reaction' || type === 'pebble_comment') {
      const targetTab: 'friends' | 'campus' = type === 'friend_drop' ? 'friends' : 'campus';
      if (targetId) {
        if (tryJumpToTarget(targetId, targetTab)) {
          if (type === 'pebble_comment') {
            setTimeout(() => setIsCommentsSheetOpen(true), 220);
          }
          return;
        }
        // Post not in memory yet (background / shaky Wi-Fi): wait for fresh sync & jump instantly when it lands
        pendingJumpRef.current = {
          targetId,
          preferredTab: targetTab,
          openComments: type === 'pebble_comment',
          expiresAt: Date.now() + 12000,
        };
        setPebbleFeedTab(targetTab);
        useVaultStore.getState().showStreakToast('Opening drop...');
        useVaultStore.getState().initRemoteSync().catch(() => {});
        return;
      }
      const targetList = targetTab === 'friends' ? friendsMoments : campusMoments;
      setPebbleFeedTab(targetTab);
      setIsPaused(false);
      if (targetList.length > 0) {
        const firstUnseen = targetList.findIndex((m) => !seenMomentIds.includes(m.id));
        setCurrentIndex(firstUnseen >= 0 ? firstUnseen : 0);
      }
    }
  }, [pendingPushAction, friendsMoments, campusMoments, seenMomentIds, setPendingPushAction, tryJumpToTarget]);
  const [isCustomReactionOpen, setIsCustomReactionOpen] = useState(false);
  const [floatingReaction, setFloatingReaction] = useState<{ id: number; emoji: string } | null>(null);
  const [isMuted, setIsMuted] = useState(false); // Sound plays by default
  const [isPaused, setIsPaused] = useState(false); // Video plays by default

  // Deck Story / Active Drop Management State
  const [selectedDropIndex, setSelectedDropIndex] = useState(0);
  const [isStoryManagerOpen, setIsStoryManagerOpen] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isStoryMuted, setIsStoryMuted] = useState(false);
  const [storyTab, setStoryTab] = useState<'viewers' | 'comments'>('viewers');
  const [storyComments, setStoryComments] = useState<PebbleComment[]>([]);
  const [safetyTarget, setSafetyTarget] = useState<SafetyTarget | null>(null);

  // Story-style Cycling Comments & Reactions Sheet State
  const [dropComments, setDropComments] = useState<PebbleComment[]>([]);
  const [isCommentsSheetOpen, setIsCommentsSheetOpen] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [replyTargetHandle, setReplyTargetHandle] = useState<string | null>(null);
  const [expandedThreadIds, setExpandedThreadIds] = useState<Record<string, boolean>>({});
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  const threadedComments = useMemo(() => {
    const parents: Array<{ parent: PebbleComment; replies: PebbleComment[] }> = [];
    const parentByHandle = new Map<string, { parent: PebbleComment; replies: PebbleComment[] }>();
    // Process oldest -> newest so replies attach to the most recent parent comment by that handle
    const chronological = [...dropComments].sort((a, b) => a.createdAt - b.createdAt);
    for (const c of chronological) {
      const replyHandle = (c.replyToHandle || '').replace(/^@+/, '').trim().toLowerCase();
      const authorHandle = (c.authorHandle || '').replace(/^@+/, '').trim().toLowerCase();
      if (replyHandle && parentByHandle.has(replyHandle)) {
        const thread = parentByHandle.get(replyHandle)!;
        thread.replies.push(c);
        // Also allow chaining replies to someone who replied inside the same thread
        if (authorHandle && !parentByHandle.has(authorHandle)) {
          parentByHandle.set(authorHandle, thread);
        }
      } else {
        const thread = { parent: c, replies: [] as PebbleComment[] };
        parents.push(thread);
        if (authorHandle) {
          parentByHandle.set(authorHandle, thread);
        }
      }
    }
    // Keep newest parent comments at the top, replies oldest -> newest inside each thread
    return parents.reverse();
  }, [dropComments]);
  const [cycleIndex, setCycleIndex] = useState(0);
  const cycleAnim = useRef(new RNAnimated.Value(1)).current;
  const commentInputRef = useRef<any>(null);

  // Dynamically resolve real peer/own avatars so drops never display stale mock photos
  const getLiveMomentAvatar = useCallback(
    (moment?: PebbleMoment | null): string => {
      if (!moment) return userProfile.avatarUri || '';

      // 1. If it's the currently logged-in user, use userProfile.avatarUri
      if (isCurrentUser(moment)) {
        return userProfile.avatarUri || moment.authorAvatar || '';
      }

      // 2. Check PEER_PROFILE_CACHE by authorId
      const aId = moment.authorId ? String(moment.authorId).toLowerCase().trim() : '';
      if (aId && PEER_PROFILE_CACHE.has(aId)) {
        const cached = PEER_PROFILE_CACHE.get(aId);
        if (cached?.avatarUri) return cached.avatarUri;
      }

      // 3. Check PEER_PROFILE_CACHE by handle
      const cleanHandle = moment.authorHandle ? moment.authorHandle.replace(/^@/, '').toLowerCase().trim() : '';
      if (cleanHandle && PEER_PROFILE_CACHE.has(cleanHandle)) {
        const cached = PEER_PROFILE_CACHE.get(cleanHandle);
        if (cached?.avatarUri) return cached.avatarUri;
      }

      // 4. Check PEER_PROFILE_CACHE by authorName
      const cleanName = moment.authorName ? moment.authorName.toLowerCase().trim() : '';
      if (cleanName && PEER_PROFILE_CACHE.has(cleanName)) {
        const cached = PEER_PROFILE_CACHE.get(cleanName);
        if (cached?.avatarUri) return cached.avatarUri;
      }

      // 5. Check alias for user-alex / alexrivera
      if (cleanHandle === 'alexrivera' || cleanHandle === 'alex.rivera' || cleanName === 'alex rivera' || aId === 'user-alex') {
        const cached = PEER_PROFILE_CACHE.get('user-alex') || PEER_PROFILE_CACHE.get('alexrivera');
        if (cached?.avatarUri) return cached.avatarUri;
      }
      if (cleanHandle === 'nana' || cleanHandle === 'nana.kim' || cleanName === 'nana kim' || aId === 'user-nana') {
        const cached = PEER_PROFILE_CACHE.get('user-nana') || PEER_PROFILE_CACHE.get('nana');
        if (cached?.avatarUri) return cached.avatarUri;
      }

      // 6. Fallback to moment.authorAvatar, or default if empty
      return moment.authorAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100';
    },
    [userProfile.avatarUri]
  );

  const getLiveMomentHandle = useCallback(
    (moment?: PebbleMoment | null): string => {
      if (!moment) return userProfile.username || 'student';
      if (isCurrentUser(moment)) return userProfile.username || 'student';

      const aId = moment.authorId ? String(moment.authorId).toLowerCase().trim() : '';
      if (aId && PEER_PROFILE_CACHE.has(aId)) {
        const cached = PEER_PROFILE_CACHE.get(aId);
        if (cached?.username) return cached.username;
      }

      const cleanHandle = moment.authorHandle ? moment.authorHandle.replace(/^@/, '').toLowerCase().trim() : '';
      if (cleanHandle && PEER_PROFILE_CACHE.has(cleanHandle)) {
        const cached = PEER_PROFILE_CACHE.get(cleanHandle);
        if (cached?.username) return cached.username;
      }

      const cleanName = moment.authorName ? moment.authorName.toLowerCase().trim() : '';
      if (cleanName && PEER_PROFILE_CACHE.has(cleanName)) {
        const cached = PEER_PROFILE_CACHE.get(cleanName);
        if (cached?.username) return cached.username;
      }

      if (cleanHandle === 'alexrivera' || cleanHandle === 'alex.rivera' || cleanName === 'alex rivera' || aId === 'user-alex') {
        const cached = PEER_PROFILE_CACHE.get('user-alex') || PEER_PROFILE_CACHE.get('alexrivera');
        if (cached?.username) return cached.username;
      }
      if (cleanHandle === 'nana' || cleanHandle === 'nana.kim' || cleanName === 'nana kim' || aId === 'user-nana') {
        const cached = PEER_PROFILE_CACHE.get('user-nana') || PEER_PROFILE_CACHE.get('nana');
        if (cached?.username) return cached.username;
      }

      return moment.authorHandle || moment.authorName || 'student';
    },
    [userProfile.username]
  );

  const getLiveMomentAuthorName = useCallback(
    (moment?: PebbleMoment | null): string => {
      if (!moment) return userProfile.name || 'Campus Student';
      if (isCurrentUser(moment)) return userProfile.name || 'Campus Student';

      const aId = moment.authorId ? String(moment.authorId).toLowerCase().trim() : '';
      if (aId && PEER_PROFILE_CACHE.has(aId)) {
        const cached = PEER_PROFILE_CACHE.get(aId);
        if (cached?.name) return cached.name;
      }

      const cleanHandle = moment.authorHandle ? moment.authorHandle.replace(/^@/, '').toLowerCase().trim() : '';
      if (cleanHandle && PEER_PROFILE_CACHE.has(cleanHandle)) {
        const cached = PEER_PROFILE_CACHE.get(cleanHandle);
        if (cached?.name) return cached.name;
      }

      const cleanName = moment.authorName ? moment.authorName.toLowerCase().trim() : '';
      if (cleanName && PEER_PROFILE_CACHE.has(cleanName)) {
        const cached = PEER_PROFILE_CACHE.get(cleanName);
        if (cached?.name) return cached.name;
      }

      if (cleanHandle === 'alexrivera' || cleanHandle === 'alex.rivera' || cleanName === 'alex rivera' || aId === 'user-alex') {
        const cached = PEER_PROFILE_CACHE.get('user-alex') || PEER_PROFILE_CACHE.get('alexrivera');
        if (cached?.name) return cached.name;
      }
      if (cleanHandle === 'nana' || cleanHandle === 'nana.kim' || cleanName === 'nana kim' || aId === 'user-nana') {
        const cached = PEER_PROFILE_CACHE.get('user-nana') || PEER_PROFILE_CACHE.get('nana');
        if (cached?.name) return cached.name;
      }

      return moment.authorName || moment.authorHandle || 'Campus Student';
    },
    [userProfile.name]
  );

  // Background prefetch peer profiles for all moments so avatars resolve immediately
  useEffect(() => {
    (moments || []).forEach((m) => {
      const h = m.authorHandle || m.authorName;
      if (h) {
        fetchRemoteProfile(String(h)).catch(() => {});
      }
    });
  }, [moments]);

  // Active user drops posted on the deck (valid for 24 hours)
  const activeUserDrops = useMemo(() => {
    const now = Date.now();
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
    const curUid = useVaultStore.getState?.()?.currentUserId;

    const userPebbles = (moments || []).filter((p) => {
      const isOwner = isCurrentUser(p) || Boolean(curUid && p.authorId === curUid);
      if (!isOwner) return false;
      const createdAt = p.createdAt || now;
      return now - createdAt < TWENTY_FOUR_HOURS_MS;
    });

    const userVaults = (vaultDrops || []).filter((d) => {
      const isOwner = isCurrentUser(d) || Boolean(curUid && (d as any).authorId === curUid);
      if (!isOwner) return false;
      const createdAt = d.createdAt || now;
      return now - createdAt < TWENTY_FOUR_HOURS_MS;
    });

    const items: Array<{
      id: string;
      mediaUri: string;
      videoUri?: string;
      mediaType: 'photo' | 'video';
      caption: string;
      location: string;
      createdAt: number;
      timeAgo: string;
      expiresIn: string;
      viewsCount: number;
      sparksCount: number;
      reactions: Record<string, number>;
      viewers: Array<{
        id: string;
        name: string;
        handle: string;
        avatar: string;
        reaction?: string;
        timeAgo: string;
      }>;
    }> = [];

    const seenUris = new Set<string>();

    userPebbles.forEach((p) => {
      const uri = p.imageUri || p.videoUri;
      if (uri && !seenUris.has(uri)) {
        seenUris.add(uri);
        const ageMs = now - (p.createdAt || now);
        const remainingHours = Math.max(1, Math.round((TWENTY_FOUR_HOURS_MS - ageMs) / (60 * 60 * 1000)));
        const isVid =
          p.mediaType === 'video' ||
          Boolean(p.videoUri) ||
          Boolean((p.imageUri || '').toLowerCase().endsWith('.mp4'));
        const videoUri = isVid ? (p.videoUri || p.imageUri) : undefined;
        items.push({
          id: p.id,
          mediaUri: p.imageUri,
          videoUri: videoUri,
          mediaType: isVid ? 'video' : 'photo',
          caption: p.caption || 'Campus Lately',
          location: p.location || 'Library Quad',
          createdAt: p.createdAt || now,
          timeAgo: formatTimeAgo(p.createdAt || p.timeAgo),
          expiresIn: `${remainingHours}h`,
          viewsCount: p.viewsCount || (p.viewers ? p.viewers.length : 0),
          sparksCount: p.sparksCount || 0,
          reactions: (p.reactions as Record<string, number>) || {},
          viewers: p.viewers || [],
        });
      }
    });

    userVaults.forEach((d) => {
      const uri = d.mediaUri || d.thumbnailUri;
      if (uri && !seenUris.has(uri)) {
        seenUris.add(uri);
        const ageMs = now - (d.createdAt || now);
        const remainingHours = Math.max(1, Math.round((TWENTY_FOUR_HOURS_MS - ageMs) / (60 * 60 * 1000)));
        const isVid =
          d.mediaType === 'video' ||
          Boolean(d.videoUri) ||
          Boolean((d.mediaUri || '').toLowerCase().endsWith('.mp4'));
        const videoUri = isVid ? (d.videoUri || d.mediaUri) : undefined;
        items.push({
          id: d.id,
          mediaUri: d.mediaUri,
          videoUri: videoUri,
          mediaType: isVid ? 'video' : 'photo',
          caption: d.teaserHook || 'Campus moment ✨',
          location: d.location || '☕ Canteen',
          createdAt: d.createdAt || now,
          timeAgo: formatTimeAgo(d.createdAt),
          expiresIn: `${remainingHours}h`,
          viewsCount: d.unlockCount || 0,
          sparksCount: d.unlockCount || 0,
          reactions: {},
          viewers: [],
        });
      }
    });

    return items;
  }, [moments, vaultDrops, userProfile.username, userProfile.name]);

  const safeDropIndex = Math.min(selectedDropIndex, Math.max(0, activeUserDrops.length - 1));
  const currentDrop = activeUserDrops[safeDropIndex] || null;

  const rawReactions: Record<string, number> = (currentDrop?.reactions as any) || {};

  const activeReactionList = useMemo(() => {
    return Object.entries(rawReactions)
      .map(([emojiKey, count]) => {
        let displayEmoji = emojiKey;
        if (emojiKey === 'flame') displayEmoji = '🔥';
        else if (emojiKey === 'sparkle') displayEmoji = '✨';
        else if (emojiKey === 'laugh') displayEmoji = '😂';
        else if (emojiKey === 'bolt') displayEmoji = '⚡';
        else if (emojiKey === 'heart') displayEmoji = '❤️';
        return {
          emoji: displayEmoji,
          count: typeof count === 'number' ? count : 0,
        };
      })
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [rawReactions]);

  const totalDropReactions = useMemo(() => {
    return activeReactionList.reduce((acc, r) => acc + r.count, 0);
  }, [activeReactionList]);

  const topReaction = activeReactionList[0] || null;

  const handleDeleteActiveDrop = () => {
    if (!currentDrop) return;
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch { }

    const dropIdToDelete = currentDrop.id;
    const dropMediaUri = currentDrop.mediaUri;

    deletePebbleMoment(dropIdToDelete, dropMediaUri);
    setIsConfirmingDelete(false);

    if (activeUserDrops.length <= 1) {
      setIsStoryManagerOpen(false);
      setSelectedDropIndex(0);
    } else if (safeDropIndex >= activeUserDrops.length - 1) {
      setSelectedDropIndex(Math.max(0, activeUserDrops.length - 2));
    }

    setToastMessage('Drop deleted from campus deck 🗑️');
    setTimeout(() => setToastMessage(null), 2800);
  };

  const executeVaultDrop = useVaultStore((state) => state.executeVaultDrop);
  const curUserId = useVaultStore((state) => state.currentUserId);

  // When a new drop un-completes the stack while we are mounted or navigating back, show the fresh card
  useEffect(() => {
    const firstUnseenIdx = moments.findIndex((m) => !seenMomentIds.includes(m.id));
    if (firstUnseenIdx >= 0 && currentIndex >= moments.length && moments.length > 0) {
      setHasCompletedPebbleStack(false);
      setCurrentIndex(firstUnseenIdx);
    }
  }, [hasCompletedPebbleStack, moments.length, seenMomentIds, currentIndex, setHasCompletedPebbleStack]);

  // When switching accounts, jump directly to the first unseen drop for the newly active account
  useEffect(() => {
    const activeSeen = useVaultStore.getState?.()?.seenMomentIds || [];
    const firstUnseenIdx = moments.findIndex((m) => !activeSeen.includes(m.id));
    if (firstUnseenIdx >= 0) {
      setHasCompletedPebbleStack(false);
      setCurrentIndex(firstUnseenIdx);
    } else if (moments.length > 0) {
      setHasCompletedPebbleStack(true);
      setCurrentIndex(moments.length);
    } else {
      setHasCompletedPebbleStack(false);
      setCurrentIndex(0);
    }
  }, [curUserId]);

  // Silky Smooth Tap Transition Values
  const cardTranslateX = useRef(new RNAnimated.Value(0)).current;
  const cardOpacity = useRef(new RNAnimated.Value(1)).current;
  const cardScale = useRef(new RNAnimated.Value(1)).current;
  const floatAnimY = useRef(new RNAnimated.Value(0)).current;
  const floatAnimOpacity = useRef(new RNAnimated.Value(1)).current;

  const isAtEnd = currentIndex >= moments.length;
  const currentMoment = !isAtEnd ? moments[currentIndex] : null;
  const isOwnDrop = Boolean(
    currentMoment &&
    (isCurrentUser(currentMoment) ||
      Boolean(curUserId && currentMoment.authorId === curUserId))
  );
  const nextMoment = currentIndex + 1 < moments.length ? moments[currentIndex + 1] : null;
  const thirdMoment = currentIndex + 2 < moments.length ? moments[currentIndex + 2] : null;

  // Dynamic responsive sizing across all handheld phones (accounts for 3-button nav, notches, and caption height)
  const safeBottomPad = Math.max(94, insets.bottom + 72);
  const reservedMeta = metaHeight > 0 ? metaHeight + 14 : (IS_POLAROID ? 76 : 132);
  const estimatedMaxCardHeight = winHeight - (safeTop + 44 + 46 + 182 + safeBottomPad + reservedMeta);
  const measuredMaxCardHeight =
    stageHeight > 0 && !isOwnDrop
      ? stageHeight - 10 - reservedMeta
      : estimatedMaxCardHeight;
  const maxAllowedHeight = Math.max(
    150,
    Math.min(
      Math.round(winHeight * (IS_POLAROID ? 0.43 : 0.37)),
      estimatedMaxCardHeight,
      measuredMaxCardHeight
    )
  );
  const pebbleWidth = Math.min(
    winWidth - (IS_POLAROID ? 48 : 62),
    IS_POLAROID ? 336 : 308,
    Math.round(maxAllowedHeight * (8 / 9))
  );
  const pebbleHeight = Math.round(pebbleWidth * (9 / 8));
  const squircleRadius = Math.round(pebbleWidth * 0.27);
  const cardRadius = IS_POLAROID ? 14 : squircleRadius;

  // Record viewer on remote drop stats & mark current moment as seen
  useEffect(() => {
    if (currentMoment?.id) {
      markMomentSeen(currentMoment.id);
      if (!isOwnDrop) {
        recordDropViewer(currentMoment.id, {
          id: curUserId || 'user-alex',
          name: userProfile.name,
          handle: '@' + userProfile.username,
          avatar: userProfile.avatarUri,
        }).catch(() => {});
      }
    }
  }, [currentMoment?.id, isOwnDrop, curUserId, markMomentSeen]);

  // Live Realtime Subscriptions for views, reactions, viewers, and new drops
  useEffect(() => {
    const unsubStats = subscribePebbleStats((stats) => {
      if (!stats?.drop_id) return;
      const rawRx = stats.reactions && typeof stats.reactions === 'object' ? stats.reactions : {};
      const cleanRx = Object.fromEntries(
        Object.entries(rawRx).filter(([k]) => k !== '_with' && k !== '_clip')
      ) as Record<string, number | undefined>;
      const nextTags = Array.isArray((rawRx as any)._with)
        ? (rawRx as any)._with.filter((t: any) => t && (t.id || t.handle))
        : undefined;
      const rawClip = (rawRx as any)._clip;
      const nextClip =
        rawClip === 'flower' || rawClip === 'neko' || rawClip === 'heart' || rawClip === 'star'
          ? rawClip
          : undefined;
      setMoments((prev) =>
        prev.map((m) => {
          if (m.id === stats.drop_id) {
            return {
              ...m,
              viewsCount: stats.views_count,
              reactions: cleanRx,
              viewers: stats.viewers || [],
              taggedFriends: m.taggedFriends || (nextTags && nextTags.length > 0 ? nextTags : undefined),
              clipStyle: m.clipStyle || nextClip,
            };
          }
          return m;
        })
      );
    });

    const unsubDrops = subscribePebbleDrops(
      (newDrop) => addPebbleMoment(newDrop),
      (delId) => deletePebbleMoment(delId)
    );

    return () => {
      unsubStats();
      unsubDrops();
    };
  }, [setMoments, addPebbleMoment, deletePebbleMoment, curUserId]);

  // Instagram-style Tap Navigation (Silky directional slide + crossfade spring)
  const handleAdvanceNext = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }

    const nextIdx = currentIndex + 1;
    if (nextIdx > moments.length) return;

    // Fast-track catch-up: if all remaining drops ahead were already seen, jump directly to Caught Up
    const hasUnseenRemaining = moments.slice(nextIdx).some((m) => !seenMomentIds.includes(m.id));

    if (nextIdx >= moments.length || !hasUnseenRemaining) {
      setHasCompletedPebbleStack(true);
      setCurrentIndex(moments.length);
    } else {
      setCurrentIndex(nextIdx);
    }

    // Fluid directional glide + soft crossfade
    cardTranslateX.setValue(18);
    cardOpacity.setValue(0.7);
    cardScale.setValue(0.97);
    setIsPaused(false);

    RNAnimated.parallel([
      RNAnimated.spring(cardTranslateX, {
        toValue: 0,
        friction: 8,
        tension: 90,
        useNativeDriver: true,
      }),
      RNAnimated.spring(cardScale, {
        toValue: 1,
        friction: 8,
        tension: 100,
        useNativeDriver: true,
      }),
      RNAnimated.timing(cardOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleGoPrev = () => {
    if (currentIndex <= 0) {
      // Gentle rubber-band bump when already at the first moment
      RNAnimated.sequence([
        RNAnimated.timing(cardTranslateX, {
          toValue: -10,
          duration: 70,
          useNativeDriver: true,
        }),
        RNAnimated.spring(cardTranslateX, {
          toValue: 0,
          friction: 6,
          tension: 120,
          useNativeDriver: true,
        }),
      ]).start();

      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } catch { }
      return;
    }

    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }

    cardTranslateX.setValue(-18);
    cardOpacity.setValue(0.7);
    cardScale.setValue(0.97);
    setIsPaused(false);

    setHasCompletedPebbleStack(false);
    setCurrentIndex((prev) => prev - 1);

    RNAnimated.parallel([
      RNAnimated.spring(cardTranslateX, {
        toValue: 0,
        friction: 8,
        tension: 90,
        useNativeDriver: true,
      }),
      RNAnimated.spring(cardScale, {
        toValue: 1,
        friction: 8,
        tension: 100,
        useNativeDriver: true,
      }),
      RNAnimated.timing(cardOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleJumpToIndex = (index: number) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { }

    cardTranslateX.setValue(0);
    cardScale.setValue(1);
    cardOpacity.setValue(1);
    setIsPaused(false);
    const targetIdx = Math.max(0, Math.min(index, moments.length));
    setHasCompletedPebbleStack(targetIdx >= moments.length);
    setCurrentIndex(targetIdx);
    setIsGridModalOpen(false);
  };

  const handleReactionPress = (emoji: string) => {
    if (!currentMoment) return;

    // Guard: Authors cannot react to their own drop (Instagram standard)
    const isOwn = isOwnDrop;
    if (isOwn) {
      setSelectedDropIndex(0);
      setIsStoryManagerOpen(true);
      return;
    }

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch { }

    const reactionId = Date.now();
    setFloatingReaction({ id: reactionId, emoji });
    floatAnimY.setValue(0);
    floatAnimOpacity.setValue(1);

    RNAnimated.parallel([
      RNAnimated.timing(floatAnimY, {
        toValue: -170,
        duration: 850,
        useNativeDriver: true,
      }),
      RNAnimated.timing(floatAnimOpacity, {
        toValue: 0,
        duration: 850,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setFloatingReaction(null);
    });

    setMoments((prev) =>
      prev.map((m) => {
        if (m.id === currentMoment.id) {
          const currentReactions: Record<string, number> = { ...((m.reactions || {}) as Record<string, number>) };
          const viewers: any[] = [...(m.viewers || [])];
          const cleanHandle = String(userProfile.username).replace(/^@/, '').toLowerCase();
          const viewerIdx = viewers.findIndex(
            (v) => v.id === 'user-alex' || String(v.handle).replace(/^@/, '').toLowerCase() === cleanHandle
          );
          const existingViewer = viewerIdx >= 0 ? viewers[viewerIdx] : null;
          const prevReaction = existingViewer?.reaction;

          if (prevReaction === emoji) {
            // Toggle off: User tapped same reaction to un-react (Instagram / BeReal standard)
            if (existingViewer) {
              delete existingViewer.reaction;
            }
          } else {
            // Switching reaction or new reaction
            if (existingViewer) {
              existingViewer.reaction = emoji;
              existingViewer.viewedAt = Date.now();
            } else {
              viewers.unshift({
                id: 'user-alex',
                name: userProfile.name,
                handle: '@' + String(userProfile.username).replace(/^@/, ''),
                avatar: userProfile.avatarUri,
                reaction: emoji,
                viewedAt: Date.now(),
                timeAgo: 'just now',
              });
            }
          }

          // Directly aggregate clean counts from viewers list
          const updatedReactions: Record<string, number> = {};
          for (const v of viewers) {
            if (v.reaction) {
              updatedReactions[v.reaction] = (updatedReactions[v.reaction] || 0) + 1;
            }
          }

          return {
            ...m,
            reactions: updatedReactions,
            viewers,
          };
        }
        return m;
      })
    );

    recordDropReaction(currentMoment.id, emoji, {
      id: curUserId || 'user-alex',
      name: userProfile.name,
      handle: '@' + String(userProfile.username).replace(/^@/, ''),
      avatar: userProfile.avatarUri,
    }).catch(() => {});
  };

  // Load & subscribe to live comments for the active Pebble
  useEffect(() => {
    const dropId = !isAtEnd ? currentMoment?.id : undefined;
    setCycleIndex(0);
    setReplyTargetHandle(null);
    if (!dropId) {
      setDropComments([]);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const list = await fetchPebbleComments(dropId);
      if (!cancelled) setDropComments(list);
    };
    load();
    const unsub = subscribePebbleComments(dropId, () => {
      load();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [currentMoment?.id, isAtEnd]);

  // Load & subscribe to live comments for the selected drop inside Post Analytics / Drop Stack
  useEffect(() => {
    const dropId = isStoryManagerOpen ? currentDrop?.id : undefined;
    if (!dropId) {
      setStoryComments([]);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const list = await fetchPebbleComments(dropId);
      if (!cancelled) setStoryComments(list);
    };
    load();
    const unsub = subscribePebbleComments(dropId, () => {
      load();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [isStoryManagerOpen, currentDrop?.id]);

  // Combined cycling items: newest comments + peer emoji reactions
  const cyclingItems = useMemo(() => {
    const commentNodes = [...dropComments]
      .reverse()
      .map((c) => ({
        id: c.id,
        kind: 'comment' as const,
        avatar: c.authorAvatar,
        handle: c.authorHandle,
        text: c.body,
      }));

    const reactionNodes = (currentMoment?.viewers || [])
      .filter((v) => Boolean(v.reaction))
      .map((v, idx) => ({
        id: `rx-${v.id || v.handle || idx}-${v.reaction}`,
        kind: 'reaction' as const,
        avatar: v.avatar,
        handle: v.handle,
        text: v.reaction || '❤️',
      }));

    return [...commentNodes, ...reactionNodes];
  }, [dropComments, currentMoment?.viewers]);

  // Smoothly cycle through peers' comments and reactions every 3.2s
  useEffect(() => {
    if (isAtEnd || isCommentsSheetOpen || cyclingItems.length <= 1) {
      cycleAnim.setValue(1);
      return;
    }
    const timer = setInterval(() => {
      RNAnimated.timing(cycleAnim, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }).start(() => {
        setCycleIndex((prev) => (prev + 1) % cyclingItems.length);
        RNAnimated.timing(cycleAnim, {
          toValue: 1,
          duration: 210,
          useNativeDriver: true,
        }).start();
      });
    }, 3200);
    return () => clearInterval(timer);
  }, [isAtEnd, isCommentsSheetOpen, cyclingItems.length, cycleAnim]);

  const activeCycleItem =
    cyclingItems.length > 0 ? cyclingItems[cycleIndex % cyclingItems.length] : null;

  const handleSubmitComment = async () => {
    const trimmed = commentInput.trim();
    if (!trimmed || !currentMoment?.id || isSubmittingComment) return;
    setIsSubmittingComment(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    const curUid = useVaultStore.getState()?.currentUserId || 'user-alex';
    const created = await addPebbleComment({
      dropId: currentMoment.id,
      author: {
        id: curUid,
        name: userProfile.name || 'Student',
        handle: '@' + String(userProfile.username || 'student').replace(/^@/, ''),
        avatar: userProfile.avatarUri || '',
      },
      body: trimmed,
      replyToHandle: replyTargetHandle || undefined,
      dropAuthorId: currentMoment.authorId,
      dropPreviewUri: currentMoment.thumbnailUri || currentMoment.imageUri,
    });
    if (created) {
      setDropComments((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created]
      );
      setCommentInput('');
      setReplyTargetHandle(null);
    }
    setIsSubmittingComment(false);
  };

  const handleToggleCommentLike = async (commentId: string) => {
    const curUid = useVaultStore.getState()?.currentUserId || 'user-alex';
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setDropComments((prev) =>
      prev.map((c) => {
        if (c.id !== commentId) return c;
        const hasLiked = c.likedBy.includes(curUid);
        return {
          ...c,
          likedBy: hasLiked ? c.likedBy.filter((id) => id !== curUid) : [...c.likedBy, curUid],
        };
      })
    );
    const updated = await togglePebbleCommentLike(commentId, curUid);
    if (updated) {
      setDropComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, likedBy: updated } : c))
      );
    }
  };

  const handlePostNewSnap = (data: {
    uri: string;
    caption?: string;
    mediaType: 'photo' | 'video';
    videoUri?: string;
    isMirrored?: boolean;
    audience?: 'campus' | 'friends';
    location?: string;
    taggedFriends?: PebbleTaggedFriend[];
    clipStyle?: PebbleClipStyle;
  }) => {
    setIsSnapModalOpen(false);

    const isVideo = data.mediaType === 'video' || Boolean(data.videoUri);
    const resolvedCurUid = useVaultStore.getState?.()?.currentUserId || 'user-alex';
    const newMoment: PebbleMoment = {
      id: `pebble-${Date.now()}`,
      authorId: resolvedCurUid,
      authorHandle: userProfile.username,
      authorName: userProfile.name,
      authorAvatar: userProfile.avatarUri,
      authorClass: userProfile.department,
      imageUri: data.uri,
      videoUri: isVideo ? (data.videoUri || data.uri) : undefined,
      mediaType: isVideo ? 'video' : 'photo',
      audience: data.audience || 'campus',
      isMirrored: data.isMirrored,
      duration: isVideo ? 15 : undefined,
      caption: data.caption || 'campus lately ✨',
      location: data.location || undefined,
      taggedFriends: data.taggedFriends,
      clipStyle: data.clipStyle,
      createdAt: Date.now(),
      timeAgo: 'now',
      sparksCount: 1,
      isUserPinned: true,
    };

    addPebbleMoment(newMoment);
    setHasCompletedPebbleStack(false);
    cardTranslateX.setValue(0);
    cardScale.setValue(1);
    cardOpacity.setValue(1);
    setIsPaused(false);
    setCurrentIndex(0);

    executeVaultDrop({
      mediaUri: data.uri,
      videoUri: isVideo ? (data.videoUri || data.uri) : undefined,
      mediaType: isVideo ? 'video' : 'photo',
      audience: data.audience || 'campus',
      caption: data.caption || 'Campus lately',
      teaserHook: data.caption || 'Campus lately',
      location: data.location || undefined,
      taggedFriends: data.taggedFriends,
      clipStyle: data.clipStyle,
      isReplacement: false,
    });

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch { }
  };

  return (
    <View style={[styles.canvasContainer, { paddingBottom: Math.max(94, insets.bottom + 72) }]}>
      <StatusBar barStyle="dark-content" {...({ backgroundColor: '#FFFFFF', translucent: Platform.OS === 'android' } as any)} />

      {/* 1. Header Bar: Profile on Left, "Campus lately:" Centered, Grid/Camera on Right */}
      <View style={[styles.topHeaderBar, { paddingTop: safeTop }]}>
        {/* Top Left: User Profile Avatar OR Active Deck Post (Single Square or Fanned Stack) */}
        {activeUserDrops.length === 0 ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              } catch { }
              onOpenProfile?.();
            }}
            style={styles.headerAvatarBtn}
            accessibilityLabel="Open Profile Desk"
          >
            <Image
              source={{ uri: userProfile.avatarUri || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80' }}
              style={styles.headerUserAvatar}
            />
          </TouchableOpacity>
        ) : activeUserDrops.length === 1 ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              } catch { }
              setSelectedDropIndex(0);
              setIsStoryManagerOpen(true);
            }}
            style={styles.headerSingleSquareBtn}
            accessibilityLabel="Manage your active deck drop"
          >
            {activeUserDrops[0].mediaType === 'video' ? (
              <View style={[styles.headerSingleSquareImg, styles.squareVideoPlaceholder]}>
                <Ionicons name="videocam" size={15} color="#FFFFFF" />
              </View>
            ) : (
              <Image
                source={{ uri: activeUserDrops[0].mediaUri }}
                style={styles.headerSingleSquareImg}
              />
            )}
            {/* Live Indicator Badges */}
            <View style={styles.headerSquareActiveRing} pointerEvents="none" />
            <View style={styles.headerSquareLiveDot} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              } catch { }
              setSelectedDropIndex(0);
              setIsStoryManagerOpen(true);
            }}
            style={styles.headerFannedStackBtn}
            accessibilityLabel={`Manage your ${activeUserDrops.length} active deck drops`}
          >
            {/* 3rd Card in Fanned Stack (if >= 3 drops) */}
            {activeUserDrops.length >= 3 && (
              <View style={[styles.fannedCardBase, styles.fannedCardBack2]}>
                {activeUserDrops[2].mediaType === 'video' ? (
                  <View style={styles.fannedVideoPlaceholder}>
                    <Ionicons name="videocam" size={11} color="#FFFFFF" />
                  </View>
                ) : (
                  <Image
                    source={{ uri: activeUserDrops[2].mediaUri }}
                    style={styles.fannedCardImg}
                  />
                )}
                <View style={styles.fannedCardDimmer} />
              </View>
            )}

            {/* 2nd Card in Fanned Stack (Middle Card) */}
            <View style={[styles.fannedCardBase, styles.fannedCardBack1]}>
              {activeUserDrops[1].mediaType === 'video' ? (
                <View style={styles.fannedVideoPlaceholder}>
                  <Ionicons name="videocam" size={12} color="#FFFFFF" />
                </View>
              ) : (
                <Image
                  source={{ uri: activeUserDrops[1].mediaUri }}
                  style={styles.fannedCardImg}
                />
              )}
              <View style={styles.fannedCardDimmer} />
            </View>

            {/* 1st Card in Fanned Stack (Front Card - Latest Drop) */}
            <View style={[styles.fannedCardBase, styles.fannedCardFront]}>
              {activeUserDrops[0].mediaType === 'video' ? (
                <View style={styles.fannedVideoPlaceholderFront}>
                  <Ionicons name="videocam" size={14} color="#FFFFFF" />
                </View>
              ) : (
                <Image
                  source={{ uri: activeUserDrops[0].mediaUri }}
                  style={styles.fannedCardImg}
                />
              )}
            </View>

            {/* Count Badge on the Fanned Stack */}
            <View style={styles.fannedStackCountBadge}>
              <Text style={styles.fannedStackCountText}>{activeUserDrops.length}</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Center: "ble;p lately:" dead-centered with modern editorial typography */}
        <View style={styles.headerCenterTitleWrapper} pointerEvents="none">
          <Text style={styles.headerTitleText}>ble;p lately:</Text>
        </View>

        {/* Right: Functional Tools */}
        <View style={styles.headerRightIcons}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
              setNotifsInitialView('main');
              setIsNotifsModalOpen(true);
            }}
            style={styles.headerIconBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="notifications-outline" size={21} color="#1C1917" />
            {unreadNotifsCount > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  minWidth: 18,
                  height: 18,
                  borderRadius: 9,
                  paddingHorizontal: 4,
                  backgroundColor: '#EF4444',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1.5,
                  borderColor: '#FFFFFF',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 10.5, fontWeight: '800', includeFontPadding: false }}>
                  {unreadNotifsCount > 99 ? '99+' : unreadNotifsCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setIsSnapModalOpen(true)}
            style={styles.headerIconBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="camera-outline" size={22} color="#1C1917" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Campus | Friends Segmented Switcher */}
      <View
        style={{
          flexDirection: 'row',
          alignSelf: 'center',
          backgroundColor: '#F4F4F5',
          borderRadius: 20,
          padding: 3,
          marginTop: 2,
          marginBottom: 10,
        }}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            if (pebbleFeedTab === 'campus') return;
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
            setPebbleFeedTab('campus');
            cardTranslateX.setValue(0);
            cardScale.setValue(1);
            cardOpacity.setValue(1);
            setIsPaused(false);
            const firstUnseen = campusMoments.findIndex((m) => !seenMomentIds.includes(m.id));
            setCurrentIndex(firstUnseen >= 0 ? firstUnseen : campusMoments.length);
          }}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 6,
            borderRadius: 17,
            backgroundColor: pebbleFeedTab === 'campus' ? '#18181B' : 'transparent',
          }}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: '700',
              color: pebbleFeedTab === 'campus' ? '#FFFFFF' : '#71717A',
            }}
          >
            Campus
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            if (pebbleFeedTab === 'friends') return;
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
            setPebbleFeedTab('friends');
            cardTranslateX.setValue(0);
            cardScale.setValue(1);
            cardOpacity.setValue(1);
            setIsPaused(false);
            const firstUnseen = friendsMoments.findIndex((m) => !seenMomentIds.includes(m.id));
            setCurrentIndex(firstUnseen >= 0 ? firstUnseen : friendsMoments.length);
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 16,
            paddingVertical: 6,
            borderRadius: 17,
            backgroundColor: pebbleFeedTab === 'friends' ? '#18181B' : 'transparent',
          }}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: '700',
              color: pebbleFeedTab === 'friends' ? '#FFFFFF' : '#71717A',
            }}
          >
            Friends
          </Text>
          {unseenFriendsCount > 0 && (
            <View
              style={{
                minWidth: 16,
                height: 16,
                borderRadius: 8,
                paddingHorizontal: 4,
                backgroundColor: pebbleFeedTab === 'friends' ? '#8B5CF6' : '#6366F1',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>
                {unseenFriendsCount}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {pebbleFeedTab === 'friends' && incomingRequests.length > 0 && (
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => {
            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
            setNotifsInitialView('requests');
            setIsNotifsModalOpen(true);
          }}
          style={{
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 6,
            borderRadius: 16,
            backgroundColor: '#F5F3FF',
            borderWidth: 1,
            borderColor: '#DDD6FE',
            marginBottom: 6,
          }}
        >
          <Ionicons name="person-add" size={13} color="#6D28D9" />
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#6D28D9' }}>
            {incomingRequests.length === 1
              ? '1 new friend request · Review →'
              : `${incomingRequests.length} new friend requests · Review →`}
          </Text>
        </TouchableOpacity>
      )}

      {/* 2. Central Pebble Stack Area */}
      {!isAtEnd ? (
        <View
          style={styles.centerStage}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (Math.abs(h - stageHeight) > 2) {
              setStageHeight(h);
            }
          }}
        >
          <View style={[styles.stackStageWrapper, { width: pebbleWidth, height: pebbleHeight }]}>
            {/* BACK CARD 2 (Subtle Under-Layer Peeking Top-Left) */}
            {thirdMoment && (
              <DeckBackCard
                moment={thirdMoment}
                style={[styles.backPebbleCardLeft, { width: pebbleWidth, height: pebbleHeight, borderRadius: cardRadius }]}
              />
            )}

            {/* BACK CARD 1 (Main Stack Layer Peeking Top-Right) */}
            {nextMoment && (
              <DeckBackCard
                moment={nextMoment}
                style={[styles.backPebbleCardRight, { width: pebbleWidth, height: pebbleHeight, borderRadius: cardRadius }]}
              />
            )}

            {/* FRONT HERO CARD */}
            <RNAnimated.View
              key={`front-hero-${currentMoment?.id || currentIndex}`}
              style={[
                styles.frontPebbleCard,
                IS_POLAROID && styles.polaroidFrontFrame,
                {
                  width: pebbleWidth,
                  height: pebbleHeight,
                  borderRadius: cardRadius,
                  opacity: cardOpacity,
                  transform: [
                    { translateX: cardTranslateX },
                    { scale: cardScale },
                  ],
                },
              ]}
            >
              <View style={IS_POLAROID ? styles.polaroidPhotoBox : styles.squircleMediaBox}>
                {currentMoment?.videoUri && !isStoryManagerOpen && !isGridModalOpen && !isProfileOpen ? (
                <Video
                  key={`video-${currentMoment.id}`}
                  source={{ uri: currentMoment.videoUri }}
                  fallbackUri={currentMoment.imageUri && !currentMoment.imageUri.endsWith('.mp4') ? currentMoment.imageUri : undefined}
                  style={[
                    styles.pebbleImage,
                    currentMoment.isMirrored && { transform: [{ scaleX: -1 }] },
                  ]}
                  resizeMode={ResizeMode.COVER}
                  isLooping
                  isMuted={isMuted}
                  shouldPlay={!isAtEnd && !isGridModalOpen && !isSnapModalOpen && !isStoryManagerOpen && !isPaused && !isProfileOpen}
                />
              ) : (
                <Image
                  key={`image-${currentMoment?.id}`}
                  source={{
                    uri:
                      currentMoment?.imageUri && !currentMoment.imageUri.endsWith('.mp4')
                        ? currentMoment.imageUri
                        : currentMoment?.videoUri
                          ? undefined
                          : 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=500',
                  }}
                  style={styles.pebbleImage}
                  resizeMode="cover"
                />
              )}

              {/* Video Corner Controls: Left Play/Pause, Right Mute/Unmute */}
              {Boolean(currentMoment?.videoUri) && (
                <View style={styles.videoTopHeaderRow} pointerEvents="box-none">
                  {/* Left Top Corner: Play / Pause Video */}
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      try {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      } catch { }
                      setIsPaused(!isPaused);
                    }}
                    hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                    style={styles.videoControlCircleBtn}
                    accessibilityLabel={isPaused ? 'Play video' : 'Pause video'}
                  >
                    <Ionicons
                      name={isPaused ? 'play' : 'pause'}
                      size={12}
                      color="#FFFFFF"
                      style={isPaused ? { marginLeft: 1 } : undefined}
                    />
                  </TouchableOpacity>

                  {/* Right Top Corner: Mute / Unmute Audio (Sound on by default) */}
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      try {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      } catch { }
                      setIsMuted(!isMuted);
                    }}
                    hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
                    style={styles.videoControlCircleBtn}
                    accessibilityLabel={isMuted ? 'Unmute video audio' : 'Mute video audio'}
                  >
                    <Ionicons
                      name={isMuted ? 'volume-mute' : 'volume-high'}
                      size={12}
                      color="#FFFFFF"
                    />
                  </TouchableOpacity>
                </View>
              )}

              {/* Instagram-style Tap Zones: Left 38% Back, Right 62% Forward */}
              <TouchableOpacity
                activeOpacity={1}
                style={styles.tapZoneLeft}
                onPress={handleGoPrev}
                accessibilityLabel="Previous moment"
              />
              <TouchableOpacity
                activeOpacity={1}
                style={styles.tapZoneRight}
                onPress={handleAdvanceNext}
                accessibilityLabel="Next moment"
              />

              {/* Instagram-Story Style Bottom-Left Cycling Comment & Reaction Pill (Only when comments/reactions exist) */}
              {activeCycleItem && (
                <View style={styles.cyclingPillAnchor} pointerEvents="box-none">
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      try {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      } catch {}
                      setIsCommentsSheetOpen(true);
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Open Pebble comments and reactions"
                  >
                    <RNAnimated.View
                      style={[
                        styles.cyclingPillRow,
                        {
                          opacity: cycleAnim,
                          transform: [
                            {
                              translateY: cycleAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [6, 0],
                              }),
                            },
                          ],
                        },
                      ]}
                    >
                      {activeCycleItem.avatar ? (
                        <Image
                          source={{ uri: activeCycleItem.avatar }}
                          style={styles.cyclingPillAvatar}
                        />
                      ) : (
                        <View style={[styles.cyclingPillAvatar, styles.cyclingPillAvatarFallback]}>
                          <Text style={styles.cyclingPillAvatarInitial}>
                            {(activeCycleItem.handle || 'S').replace(/^@/, '').charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={styles.cyclingSpeechBubble}>
                        <Text
                          numberOfLines={1}
                          style={
                            activeCycleItem.kind === 'reaction'
                              ? styles.cyclingEmojiText
                              : styles.cyclingCommentText
                          }
                        >
                          {activeCycleItem.text}
                        </Text>
                        {cyclingItems.length > 1 && (
                          <Text style={styles.cyclingMoreCount}>+{cyclingItems.length - 1}</Text>
                        )}
                      </View>
                    </RNAnimated.View>
                  </TouchableOpacity>
                </View>
              )}
              </View>

              {IS_POLAROID && currentMoment && (() => {
                const isFriendsOnly = currentMoment.audience === 'friends';
                const locStr = currentMoment.location ? currentMoment.location.trim() : '';
                const showLoc = Boolean(locStr && locStr.toLowerCase() !== 'unknown');
                const locHasEmoji = showLoc && /^\p{Extended_Pictographic}/u.test(locStr);
                const capText = currentMoment.caption ? currentMoment.caption.trim() : '';
                return (
                  <View style={styles.polaroidChinCol} pointerEvents="box-none">
                    <View style={styles.polaroidChinLine} pointerEvents="box-none">
                      <View style={styles.polaroidCaptionRichRow}>
                        {capText
                          ? capText.split(/(@[a-zA-Z0-9._-]{2,32})/g).map((part, pIdx) => {
                              if (!part) return null;
                              if (part.startsWith('@')) {
                                const hKey = part.slice(1).toLowerCase();
                                const matched = knownProfilesByHandle.get(hKey);
                                if (matched) {
                                  return (
                                    <TouchableOpacity
                                      key={`cap-m-${pIdx}-${hKey}`}
                                      activeOpacity={0.75}
                                      onPress={() => {
                                        try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                                        onOpenProfile?.({
                                          authorId: matched.id,
                                          authorHandle: matched.handle,
                                          authorName: matched.name,
                                          authorAvatar: matched.avatar,
                                          authorClass: matched.department,
                                        } as any);
                                      }}
                                      style={styles.captionMentionPill}
                                      hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                                    >
                                      {matched.avatar ? (
                                        <Image
                                          source={{ uri: matched.avatar }}
                                          style={styles.captionMentionAvatar}
                                        />
                                      ) : (
                                        <View
                                          style={[
                                            styles.captionMentionAvatar,
                                            styles.polaroidWashiAvatarFallback,
                                          ]}
                                        >
                                          <Text style={styles.captionMentionInitial}>
                                            {(matched.name || matched.handle || '?')
                                              .charAt(0)
                                              .toUpperCase()}
                                          </Text>
                                        </View>
                                      )}
                                      <Text numberOfLines={1} style={styles.captionMentionText}>
                                        @{matched.handle}
                                      </Text>
                                    </TouchableOpacity>
                                  );
                                }
                              }
                              return (
                                <Text
                                  key={`cap-t-${pIdx}`}
                                  numberOfLines={1}
                                  style={styles.polaroidChinCaption}
                                >
                                  {part}
                                </Text>
                              );
                            })
                          : (
                            <Text numberOfLines={1} style={styles.polaroidChinCaption}>
                              lately
                            </Text>
                          )}
                      </View>
                      {isFriendsOnly && (
                        <View style={styles.polaroidChinRightMeta} pointerEvents="none">
                          <Ionicons name="lock-closed" size={9.5} color="#A1A1AA" />
                          <Text style={styles.polaroidChinMetaText}>Friends</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.polaroidChinLine}>
                      {showLoc ? (
                        <View style={styles.polaroidChinLocRow}>
                          {!locHasEmoji && (
                            <Ionicons name="location-sharp" size={10} color="#A1A1AA" />
                          )}
                          <Text numberOfLines={1} style={styles.polaroidChinMetaText}>
                            {locStr}
                          </Text>
                        </View>
                      ) : (
                        <View />
                      )}
                      <Text style={styles.polaroidChinStamp}>ble;p</Text>
                    </View>
                  </View>
                );
              })()}

            </RNAnimated.View>

            {/* Pinterest-Style Brass & Porcelain-Enamel Bookmark Charm Clip (sibling avoids Android top-edge clipping!) */}
            {currentMoment?.taggedFriends && currentMoment.taggedFriends.length > 0 && (
              <RNAnimated.View
                pointerEvents="box-none"
                style={[
                  styles.paperclipAnchor,
                  {
                    opacity: cardOpacity,
                    transform: [
                      { translateX: cardTranslateX },
                      { scale: cardScale },
                      { translateY: clipPullY },
                      {
                        rotate: clipWiggle.interpolate({
                          inputRange: [0, 1],
                          outputRange: ['6deg', '-6deg'],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <TouchableOpacity
                  activeOpacity={0.94}
                  onPress={() => handleClipBookmarkPress(currentMoment)}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Pull bookmark charm to view tagged friends"
                >
                  <BookmarkCharmClip
                    taggedFriends={currentMoment.taggedFriends}
                    clipStyle={currentMoment.clipStyle}
                    idPrefix={`deck_${currentMoment.id}`}
                  />
                </TouchableOpacity>
              </RNAnimated.View>
            )}
          </View>

          {/* 3. Author Pill & Outside Location + Caption */}
          {currentMoment && (() => {
            const profile = getStudentProfile(currentMoment);
            const deptDisplay = profile?.department || currentMoment.authorClass || "CS '26";
            const locationStr = currentMoment.location ? currentMoment.location.trim() : '';
            const hasLocation = Boolean(locationStr && locationStr.toLowerCase() !== 'unknown');
            const hasEmoji = hasLocation && /^\p{Extended_Pictographic}/u.test(locationStr);

            return (
              <View
                style={styles.metaRowWrapper}
                onLayout={(e) => {
                  const h = Math.round(e.nativeEvent.layout.height);
                  if (Math.abs(h - metaHeight) > 2) {
                    setMetaHeight(h);
                  }
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, maxWidth: '100%' }}>
                <View style={{ width: 34 }} />
                {/* Profile Pill: Large Crisp Username on Top, Department Below (Always dead-center) */}
                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={() => {
                    try {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    } catch { }
                    onOpenProfile?.(currentMoment);
                  }}
                  style={[styles.authorCapsulePill, { flexShrink: 1 }]}
                  hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
                  accessibilityLabel={`View ${currentMoment.authorName}'s profile`}
                >
                  <Image
                    source={{ uri: getLiveMomentAvatar(currentMoment) }}
                    style={styles.authorPillAvatar}
                  />
                  <View style={styles.authorInfoCol}>
                    <View style={styles.authorNameRow}>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.authorPillText}>
                        @{String(getLiveMomentHandle(currentMoment)).replace(/^@/, '')}
                      </Text>
                      <Text style={styles.authorTimeText}>· {formatTimeAgo(currentMoment.createdAt || currentMoment.timeAgo)}</Text>
                    </View>
                    {Boolean(deptDisplay) && (
                      <Text numberOfLines={1} style={styles.authorDeptSubtext}>
                        {deptDisplay}
                      </Text>
                    )}
                  </View>
                </TouchableOpacity>

                {!isCurrentUser(currentMoment) ? (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => {
                      const handle = String(getLiveMomentHandle(currentMoment)).replace(/^@/, '');
                      setSafetyTarget({
                        targetType: 'pebble',
                        targetId: currentMoment.id,
                        authorId: currentMoment.authorId || handle,
                        authorHandle: handle,
                        authorName: getLiveMomentAuthorName(currentMoment),
                        authorAvatar: getLiveMomentAvatar(currentMoment),
                      });
                    }}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: '#FFFFFF',
                      borderWidth: 1,
                      borderColor: 'rgba(0,0,0,0.08)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    accessibilityLabel="Report or block user"
                  >
                    <Ionicons name="ellipsis-horizontal" size={16} color="#52525B" />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleSharePolaroid(currentMoment)}
                    disabled={isSharingPolaroid}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: '#FFFFFF',
                      borderWidth: 1,
                      borderColor: 'rgba(0,0,0,0.08)',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: isSharingPolaroid ? 0.5 : 1,
                    }}
                    accessibilityLabel="Share Polaroid to Story"
                  >
                    <Ionicons name="share-outline" size={16} color="#18181B" />
                  </TouchableOpacity>
                )}
                </View>

                {/* Outside Profile Pill: Location Tag & Caption (only in Squircle mode; Polaroid puts them inside the print chin) */}
                {!IS_POLAROID && hasLocation ? (
                  <View style={styles.outsideLocationRow}>
                    {!hasEmoji && (
                      <Ionicons name="location-sharp" size={11} color="#71717A" style={styles.locationPinIcon} />
                    )}
                    <Text numberOfLines={1} style={styles.outsideLocationText}>
                      {locationStr}
                    </Text>
                  </View>
                ) : null}

                {/* Caption (Directly Below Location or Pill in Squircle mode) */}
                {!IS_POLAROID && Boolean(currentMoment.caption && currentMoment.caption.trim()) && (
                  <Text numberOfLines={2} style={styles.captionSubText}>
                    {currentMoment.caption.trim()}
                  </Text>
                )}
              </View>
            );
          })()}
        </View>
      ) : (
        /* ================= AESTHETIC CONTENT-FIRST 2-COLUMN GRID ================= */
        <View style={styles.fullCaughtUpContainer}>
          {/* Ultra-Compact Minimal Header (Zero Wasted Vertical Space) */}
          <View style={styles.caughtUpHeaderCompact}>
            <View style={styles.caughtUpTitleRow}>
              <View style={styles.caughtUpTitleLeft}>
                <Text style={styles.caughtUpTitleText}>
                  {moments.length === 0
                    ? pebbleFeedTab === 'campus'
                      ? 'No Pebbles yet'
                      : friendKeys.ids.size === 0
                        ? 'Build your Crew'
                        : 'Friends are quiet'
                    : pebbleFeedTab === 'friends'
                      ? 'All caught up with friends ✌️'
                      : "That's all in campus rn ✌️"}
                </Text>
                {moments.length > 0 && (
                  <View style={styles.caughtUpCountTag}>
                    <Text style={styles.caughtUpCountTagText}>{moments.length}</Text>
                  </View>
                )}
              </View>

              {moments.length > 0 && (
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => {
                    try {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    } catch { }
                    resetSeenMoments();
                    cardTranslateX.setValue(0);
                    cardScale.setValue(1);
                    cardOpacity.setValue(1);
                    setIsPaused(false);
                    setCurrentIndex(0);
                  }}
                  style={styles.caughtUpTopRewindBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="reload" size={11} color="#71717A" />
                  <Text style={styles.caughtUpTopRewindText}>Replay</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* 2-Column Vertical Scroll Grid of Today's Moments - 90% Screen Real Estate */}
          <ScrollView
            style={styles.caughtUpScrollView}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.caughtUpScrollContent,
              { paddingBottom: Math.max(106, insets.bottom + 84) },
            ]}
          >
            {moments.length === 0 ? (
              <View style={styles.emptyPolaroidStage}>
                <View style={styles.emptyPolaroidBack} />
                <View style={styles.emptyPolaroidCard}>
                  <View style={styles.emptyPolaroidWindow}>
                    <View style={styles.emptyPolaroidIconBadge}>
                      <Ionicons
                        name={
                          pebbleFeedTab === 'campus'
                            ? 'camera-outline'
                            : friendKeys.ids.size === 0
                              ? 'people-outline'
                              : 'sparkles-outline'
                        }
                        size={30}
                        color="#18181B"
                      />
                    </View>
                    <Text style={styles.emptyPolaroidHeadline}>
                      {pebbleFeedTab === 'campus'
                        ? 'Be the first on campus today'
                        : friendKeys.ids.size === 0
                          ? 'Add friends to see their day'
                          : 'Your Crew is quiet right now'}
                    </Text>
                    <Text style={styles.emptyPolaroidSubtext}>
                      {pebbleFeedTab === 'campus'
                        ? 'Drop a 24h Pebble and start the deck for everyone here.'
                        : friendKeys.ids.size === 0
                          ? 'Find classmates or share your QR code to fill this deck.'
                          : 'Drop a Pebble so your friends see what you’re up to.'}
                    </Text>

                    {pebbleFeedTab === 'campus' ? (
                      <TouchableOpacity
                        activeOpacity={0.88}
                        onPress={() => {
                          try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
                          setIsSnapModalOpen(true);
                        }}
                        style={styles.emptyPolaroidPrimaryBtn}
                      >
                        <Ionicons name="camera" size={16} color="#FFFFFF" />
                        <Text style={styles.emptyPolaroidPrimaryBtnText}>Drop the first Pebble</Text>
                      </TouchableOpacity>
                    ) : friendKeys.ids.size === 0 ? (
                      <View style={styles.emptyPolaroidActions}>
                        <TouchableOpacity
                          activeOpacity={0.88}
                          onPress={() => {
                            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
                            onOpenMembers?.();
                          }}
                          style={styles.emptyPolaroidPrimaryBtn}
                        >
                          <Ionicons name="person-add" size={15} color="#FFFFFF" />
                          <Text style={styles.emptyPolaroidPrimaryBtnText}>Find Friends</Text>
                        </TouchableOpacity>
                        <View style={styles.emptyPolaroidSecondaryRow}>
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => {
                              try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                              onOpenProfile?.();
                            }}
                            style={styles.emptyPolaroidSecondaryBtn}
                          >
                            <Ionicons name="qr-code-outline" size={14} color="#18181B" />
                            <Text style={styles.emptyPolaroidSecondaryBtnText}>QR Code</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => {
                              try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                              setPebbleFeedTab('campus');
                              const firstUnseen = campusMoments.findIndex((m) => !seenMomentIds.includes(m.id));
                              setCurrentIndex(firstUnseen >= 0 ? firstUnseen : campusMoments.length);
                            }}
                            style={styles.emptyPolaroidSecondaryBtn}
                          >
                            <Text style={styles.emptyPolaroidSecondaryBtnText}>Explore Campus →</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.emptyPolaroidActions}>
                        <TouchableOpacity
                          activeOpacity={0.88}
                          onPress={() => {
                            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
                            setIsSnapModalOpen(true);
                          }}
                          style={styles.emptyPolaroidPrimaryBtn}
                        >
                          <Ionicons name="camera" size={16} color="#FFFFFF" />
                          <Text style={styles.emptyPolaroidPrimaryBtnText}>Drop a Pebble</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => {
                            try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                            setPebbleFeedTab('campus');
                            const firstUnseen = campusMoments.findIndex((m) => !seenMomentIds.includes(m.id));
                            setCurrentIndex(firstUnseen >= 0 ? firstUnseen : campusMoments.length);
                          }}
                          style={styles.emptyPolaroidSecondaryBtn}
                        >
                          <Text style={styles.emptyPolaroidSecondaryBtnText}>Explore Campus →</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  <View style={styles.emptyPolaroidChin}>
                    <Text style={styles.emptyPolaroidChinCaption}>
                      {pebbleFeedTab === 'campus'
                        ? 'waiting for the first drop'
                        : friendKeys.ids.size === 0
                          ? 'your crew starts here'
                          : 'quiet hours on crew'}
                    </Text>
                    <Text style={styles.emptyPolaroidChinBrand}>ble;p</Text>
                  </View>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.caughtUpTwoColGrid}>
              {moments.map((m, idx) => (
                <TouchableOpacity
                  key={`two-col-${m.id}`}
                  activeOpacity={0.88}
                  onPress={() => handleJumpToIndex(idx)}
                  style={styles.caughtUpTwoColCard}
                >
                  {m.videoUri || isVideoUrl(m.imageUri) ? (
                    <Video
                      source={{ uri: m.videoUri || m.imageUri }}
                      fallbackUri={m.thumbnailUri && !isVideoUrl(m.thumbnailUri) ? m.thumbnailUri : (m.imageUri && !isVideoUrl(m.imageUri) ? m.imageUri : undefined)}
                      style={styles.caughtUpCardImage}
                      resizeMode={ResizeMode.COVER}
                      isLooping={false}
                      isMuted={true}
                      shouldPlay={false}
                    />
                  ) : (
                    <Image
                      source={{
                        uri: m.thumbnailUri || m.imageUri || 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=500',
                      }}
                      style={styles.caughtUpCardImage}
                      resizeMode="cover"
                    />
                  )}
                  {(m.videoUri || isVideoUrl(m.imageUri)) && (
                    <View style={styles.caughtUpCardVideoBadge}>
                      <Ionicons name="videocam" size={10} color="#FFFFFF" />
                      <Text style={styles.caughtUpCardVideoText}>15s</Text>
                    </View>
                  )}
                  <LinearGradient
                    colors={['transparent', 'rgba(0,0,0,0.18)', 'rgba(0,0,0,0.72)']}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />

                  {/* Clean Profile Pic & Username Pill */}
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      try {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      } catch { }
                      onOpenProfile?.(m);
                    }}
                    style={styles.gridAuthorPill}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Image
                      source={{ uri: getLiveMomentAvatar(m) }}
                      style={styles.gridAuthorAvatar}
                    />
                    <Text numberOfLines={1} style={styles.gridAuthorName}>
                      @{String(getLiveMomentHandle(m)).replace(/^@/, '')}
                    </Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}
            </View>

            {/* Scrollable End Footer Actions (Never covers the photos!) */}
            <View style={styles.caughtUpScrollFooter}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => setIsSnapModalOpen(true)}
                style={styles.caughtUpDropBtn}
              >
                <Ionicons name="camera" size={15} color="#FFFFFF" />
                <Text style={styles.caughtUpDropBtnText}>Drop something fresh</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  try {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  } catch { }
                  resetSeenMoments();
                  cardTranslateX.setValue(0);
                  cardScale.setValue(1);
                  cardOpacity.setValue(1);
                  setIsPaused(false);
                  setCurrentIndex(0);
                }}
                style={styles.caughtUpRewindBtn}
              >
                <Ionicons name="reload" size={12} color="#71717A" />
                <Text style={styles.caughtUpRewindBtnText}>Replay from start</Text>
              </TouchableOpacity>
            </View>
              </>
            )}
          </ScrollView>
        </View>
      )}

      {/* 4. Floating Reaction Particle */}
      {floatingReaction && (
        <RNAnimated.View
          style={[
            styles.floatingParticle,
            {
              opacity: floatAnimOpacity,
              transform: [{ translateY: floatAnimY }],
            },
          ]}
          pointerEvents="none"
        >
          <Text style={styles.floatingParticleText}>{floatingReaction.emoji}</Text>
        </RNAnimated.View>
      )}

      {/* 5. Signature Pentagon Reaction Dock (Matching Instagram Lately 1:1) - For Peer Drops */}
      {!isAtEnd && !isOwnDrop && (
        <View style={styles.peerActionDock}>
          <View style={styles.reactionPentagonWrapper}>
            {/* Top Apex: Heart ❤️ (Offset along Y-axis towards card) */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleReactionPress('❤️')}
              style={styles.pentagonHeartBtn}
            >
              <Text style={styles.pentagonHeartEmoji}>❤️</Text>
            </TouchableOpacity>

            {/* Middle Row: Left 😍 and Right ➕ (Reaction of User's Choice) */}
            <View style={styles.pentagonMiddleRow}>
              {/* Upper Left: 😍 */}
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => handleReactionPress('😍')}
                style={styles.pentagonCircleBtn}
              >
                <Text style={styles.pentagonEmoji}>😍</Text>
              </TouchableOpacity>

              {/* Upper Right: ➕ (Custom Reaction of User's Choice) */}
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setIsCustomReactionOpen(true)}
                style={[styles.pentagonCircleBtn, styles.pentagonPlusBtn]}
              >
                <Ionicons name="add" size={25} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {/* Bottom Row: Lower-Left 🥹 and Lower-Right 🔥 (Campus Spark - No Camera!) */}
            <View style={styles.pentagonBottomRow}>
              {/* Bottom Left: 🥹 */}
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => handleReactionPress('🥹')}
                style={styles.pentagonCircleBtnBottom}
              >
                <Text style={styles.pentagonEmojiBottom}>🥹</Text>
              </TouchableOpacity>

              {/* Bottom Right: 🔥 */}
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => handleReactionPress('🔥')}
                style={styles.pentagonCircleBtnBottom}
              >
                <Text style={styles.pentagonEmojiBottom}>🔥</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Clean IG-Lately Style Reply Pill Below Pentagon (Pressable + full-width parent so first tap always opens) */}
          <Pressable
            hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
            onPress={() => {
              try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
              setIsCommentsSheetOpen(true);
            }}
            style={({ pressed }) => [
              styles.replyBarBelowBtn,
              { width: Math.min(winWidth - 44, 332) },
              pressed && { opacity: 0.78 },
            ]}
          >
            <Text numberOfLines={1} pointerEvents="none" style={styles.replyBarBelowText}>
              Reply to @{String(getLiveMomentHandle(currentMoment)).replace(/^@/, '')}...
            </Text>
            {cyclingItems.length > 0 && (
              <View pointerEvents="none" style={styles.replyBarCountPill}>
                <Ionicons name="chatbubble" size={10} color="#52525B" />
                <Text style={styles.replyBarCountText}>{cyclingItems.length}</Text>
              </View>
            )}
          </Pressable>
        </View>
      )}

      {/* 6. Instagram-Style Owner Activity Bar - Displayed on your own drop */}
      {!isAtEnd && isOwnDrop && (
        <View style={[styles.ownerActivityDock, { width: pebbleWidth }]}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              } catch { }
              setSelectedDropIndex(0);
              setIsStoryManagerOpen(true);
            }}
            style={styles.ownerActivityBtn}
          >
            <View style={styles.ownerActivityLeft}>
              <View style={styles.ownerEyeBadge}>
                <Ionicons name="eye" size={15} color="#18181B" />
              </View>
              <Text style={styles.ownerActivityText}>
                {currentMoment?.viewsCount || 0} {(currentMoment?.viewsCount || 0) === 1 ? 'view' : 'views'} · Activity & Insights
              </Text>
            </View>
            <View style={styles.ownerActivityRight}>
              {Boolean(topReaction && topReaction.count > 0) && (
                <View style={styles.ownerTopReactionBadge}>
                  <Text style={styles.ownerTopReactionText}>{topReaction.emoji} {topReaction.count}</Text>
                </View>
              )}
              <Ionicons name="chevron-forward" size={15} color="#71717A" />
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* Custom Reaction Picker Modal (User's choice of reaction) */}
      <Modal
        visible={isCustomReactionOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsCustomReactionOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setIsCustomReactionOpen(false)}
          style={styles.customReactionBackdrop}
        >
          <View style={styles.customReactionPopup}>
            <Text style={styles.customReactionTitle}>React to moment</Text>
            <View style={styles.customReactionGrid}>
              {CUSTOM_REACTION_EMOJIS.map((emoji) => (
                <TouchableOpacity
                  key={`custom-${emoji}`}
                  activeOpacity={0.75}
                  onPress={() => {
                    setIsCustomReactionOpen(false);
                    handleReactionPress(emoji);
                  }}
                  style={styles.customEmojiBtn}
                >
                  <Text style={styles.customEmojiText}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ================= INSTAGRAM-STYLE COMMENTS & REACTIONS SHEET ================= */}
      <Modal
        visible={isCommentsSheetOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => {
          Keyboard.dismiss();
          setIsCommentsSheetOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.commentsBackdrop}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={{ flex: 1 }}
            onPress={() => {
              Keyboard.dismiss();
              setIsCommentsSheetOpen(false);
            }}
          />
          <View style={[styles.commentsSheet, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <View style={styles.commentsDragHandle} />
            <View style={styles.commentsHeader}>
              <Text style={styles.commentsHeaderTitle}>
                Comments & Reactions
                {cyclingItems.length > 0 ? ` (${cyclingItems.length})` : ''}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
                  setIsCommentsSheetOpen(false);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={20} color="#A1A1AA" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.commentsScroll}
              contentContainerStyle={styles.commentsScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {dropComments.length === 0 &&
              (currentMoment?.viewers || []).filter((v) => Boolean(v.reaction)).length === 0 ? (
                <View style={styles.commentsEmptyBox}>
                  <Ionicons name="chatbubbles-outline" size={28} color="#52525B" />
                  <Text style={styles.commentsEmptyTitle}>No notes yet</Text>
                  <Text style={styles.commentsEmptySub}>
                    Drop a quick comment or reaction below!
                  </Text>
                </View>
              ) : (
                <>
                  {threadedComments.map(({ parent: c, replies }) => {
                    const curUid = useVaultStore.getState()?.currentUserId || 'user-alex';
                    const isLiked = c.likedBy.includes(curUid);
                    const cleanHandle = String(c.authorHandle || '@student').replace(/^@/, '');
                    const isExpanded = Boolean(expandedThreadIds[c.id]);
                    return (
                      <View key={c.id}>
                        <View style={styles.commentRow}>
                          {c.authorAvatar ? (
                            <Image source={{ uri: c.authorAvatar }} style={styles.commentAvatar} />
                          ) : (
                            <View style={[styles.commentAvatar, styles.cyclingPillAvatarFallback]}>
                              <Text style={styles.cyclingPillAvatarInitial}>
                                {cleanHandle.charAt(0).toUpperCase()}
                              </Text>
                            </View>
                          )}
                          <View style={styles.commentBodyCol}>
                            <View style={styles.commentMetaRow}>
                              <Text style={styles.commentHandle}>@{cleanHandle}</Text>
                              <Text style={styles.commentTime}>{formatTimeAgo(c.createdAt)}</Text>
                            </View>
                            <Text style={styles.commentText}>
                              {c.replyToHandle ? (
                                <Text style={styles.commentReplyTag}>{c.replyToHandle} </Text>
                              ) : null}
                              {c.body}
                            </Text>
                            <TouchableOpacity
                              onPress={() => {
                                setReplyTargetHandle(`@${cleanHandle}`);
                                setExpandedThreadIds((prev) => ({ ...prev, [c.id]: true }));
                                setTimeout(() => commentInputRef.current?.focus(), 80);
                              }}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 12 }}
                            >
                              <Text style={styles.commentReplyBtnText}>Reply</Text>
                            </TouchableOpacity>
                          </View>
                          <TouchableOpacity
                            onPress={() => handleToggleCommentLike(c.id)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            style={styles.commentLikeCol}
                          >
                            <Ionicons
                              name={isLiked ? 'heart' : 'heart-outline'}
                              size={16}
                              color={isLiked ? '#F43F5E' : '#71717A'}
                            />
                            {c.likedBy.length > 0 && (
                              <Text style={[styles.commentLikeCount, isLiked && { color: '#F43F5E' }]}>
                                {c.likedBy.length}
                              </Text>
                            )}
                          </TouchableOpacity>
                        </View>

                        {replies.length > 0 && (
                          <View style={styles.replyThreadWrap}>
                            {!isExpanded ? (
                              <TouchableOpacity
                                activeOpacity={0.75}
                                onPress={() =>
                                  setExpandedThreadIds((prev) => ({ ...prev, [c.id]: true }))
                                }
                                style={styles.viewRepliesToggle}
                              >
                                <View style={styles.viewRepliesLine} />
                                <Text style={styles.viewRepliesText}>
                                  {replies.length === 1
                                    ? 'View 1 reply'
                                    : `View ${replies.length} replies`}
                                </Text>
                              </TouchableOpacity>
                            ) : (
                              <>
                                {replies.map((r) => {
                                  const rLiked = r.likedBy.includes(curUid);
                                  const rHandle = String(r.authorHandle || '@student').replace(/^@/, '');
                                  return (
                                    <View key={r.id} style={styles.nestedReplyRow}>
                                      {r.authorAvatar ? (
                                        <Image
                                          source={{ uri: r.authorAvatar }}
                                          style={styles.nestedReplyAvatar}
                                        />
                                      ) : (
                                        <View style={[styles.nestedReplyAvatar, styles.cyclingPillAvatarFallback]}>
                                          <Text style={[styles.cyclingPillAvatarInitial, { fontSize: 11 }]}>
                                            {rHandle.charAt(0).toUpperCase()}
                                          </Text>
                                        </View>
                                      )}
                                      <View style={styles.commentBodyCol}>
                                        <View style={styles.commentMetaRow}>
                                          <Text style={styles.commentHandle}>@{rHandle}</Text>
                                          <Text style={styles.commentTime}>{formatTimeAgo(r.createdAt)}</Text>
                                        </View>
                                        <Text style={styles.commentText}>
                                          {r.replyToHandle ? (
                                            <Text style={styles.commentReplyTag}>{r.replyToHandle} </Text>
                                          ) : null}
                                          {r.body}
                                        </Text>
                                        <TouchableOpacity
                                          onPress={() => {
                                            setReplyTargetHandle(`@${rHandle}`);
                                            setTimeout(() => commentInputRef.current?.focus(), 80);
                                          }}
                                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 12 }}
                                        >
                                          <Text style={styles.commentReplyBtnText}>Reply</Text>
                                        </TouchableOpacity>
                                      </View>
                                      <TouchableOpacity
                                        onPress={() => handleToggleCommentLike(r.id)}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                        style={styles.commentLikeCol}
                                      >
                                        <Ionicons
                                          name={rLiked ? 'heart' : 'heart-outline'}
                                          size={15}
                                          color={rLiked ? '#F43F5E' : '#71717A'}
                                        />
                                        {r.likedBy.length > 0 && (
                                          <Text style={[styles.commentLikeCount, rLiked && { color: '#F43F5E' }]}>
                                            {r.likedBy.length}
                                          </Text>
                                        )}
                                      </TouchableOpacity>
                                    </View>
                                  );
                                })}
                                <TouchableOpacity
                                  activeOpacity={0.75}
                                  onPress={() =>
                                    setExpandedThreadIds((prev) => ({ ...prev, [c.id]: false }))
                                  }
                                  style={styles.viewRepliesToggle}
                                >
                                  <View style={styles.viewRepliesLine} />
                                  <Text style={styles.viewRepliesText}>Hide replies</Text>
                                </TouchableOpacity>
                              </>
                            )}
                          </View>
                        )}
                      </View>
                    );
                  })}

                  {(currentMoment?.viewers || [])
                    .filter((v) => Boolean(v.reaction))
                    .map((v, idx) => {
                      const cleanHandle = String(v.handle || '@student').replace(/^@/, '');
                      return (
                        <View key={`sheet-rx-${v.id || cleanHandle}-${idx}`} style={styles.commentRow}>
                          {v.avatar ? (
                            <Image source={{ uri: v.avatar }} style={styles.commentAvatar} />
                          ) : (
                            <View style={[styles.commentAvatar, styles.cyclingPillAvatarFallback]}>
                              <Text style={styles.cyclingPillAvatarInitial}>
                                {cleanHandle.charAt(0).toUpperCase()}
                              </Text>
                            </View>
                          )}
                          <View style={styles.commentBodyCol}>
                            <View style={styles.commentMetaRow}>
                              <Text style={styles.commentHandle}>@{cleanHandle}</Text>
                              {Boolean((v as any).viewedAt || v.timeAgo) && (
                                <Text style={styles.commentTime}>
                                  {formatTimeAgo((v as any).viewedAt || v.timeAgo)}
                                </Text>
                              )}
                            </View>
                            <Text style={styles.commentReactionEmoji}>{v.reaction}</Text>
                            <TouchableOpacity
                              onPress={() => {
                                setReplyTargetHandle(`@${cleanHandle}`);
                                setTimeout(() => commentInputRef.current?.focus(), 80);
                              }}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 12 }}
                            >
                              <Text style={styles.commentReplyBtnText}>Reply</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                </>
              )}
            </ScrollView>

            {/* Quick Emoji Reaction Bar (Screenshot-matched) */}
            <View style={styles.commentsEmojiBar}>
              {['❤️', '🙌', '🔥', '👏', '🥹', '😍', '😮', '😂'].map((em) => (
                <TouchableOpacity
                  key={`quick-em-${em}`}
                  activeOpacity={0.75}
                  onPress={() => handleReactionPress(em)}
                  style={styles.commentsEmojiBtn}
                >
                  <Text style={styles.commentsEmojiText}>{em}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {replyTargetHandle && (
              <View style={styles.replyingBanner}>
                <Text style={styles.replyingBannerText}>
                  Replying to <Text style={{ fontWeight: '700', color: '#E4E4E7' }}>{replyTargetHandle}</Text>
                </Text>
                <TouchableOpacity onPress={() => setReplyTargetHandle(null)}>
                  <Ionicons name="close-circle" size={16} color="#A1A1AA" />
                </TouchableOpacity>
              </View>
            )}

            {/* Comment Composer Row */}
            <View style={styles.commentInputRow}>
              {userProfile.avatarUri ? (
                <Image source={{ uri: userProfile.avatarUri }} style={styles.commentInputAvatar} />
              ) : (
                <View style={[styles.commentInputAvatar, styles.cyclingPillAvatarFallback]}>
                  <Text style={styles.cyclingPillAvatarInitial}>
                    {(userProfile.name || 'U').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <TextInput
                ref={commentInputRef}
                value={commentInput}
                onChangeText={setCommentInput}
                placeholder="Add a comment or @mention friends..."
                placeholderTextColor="#71717A"
                style={styles.commentTextInput}
                maxLength={220}
                returnKeyType="send"
                onSubmitEditing={handleSubmitComment}
              />
              {commentInput.trim().length > 0 && (
                <TouchableOpacity
                  onPress={handleSubmitComment}
                  disabled={isSubmittingComment}
                  style={styles.commentSendBtn}
                >
                  <Ionicons name="arrow-up" size={16} color="#18181B" />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ================= INSTAGRAM-STYLE NOTIFICATIONS & REQUESTS MODAL ================= */}
      <NotificationsModal
        visible={isNotifsModalOpen}
        initialView={notifsInitialView}
        onClose={() => setIsNotifsModalOpen(false)}
        onOpenProfile={(author) => onOpenProfile?.(author as any)}
        onOpenScrapbook={(targetId) => onNavigateTab?.('feed', targetId)}
        onOpenPebble={(dropId, preferFriends, notifType) => {
          const targetTab: 'friends' | 'campus' = preferFriends ? 'friends' : 'campus';
          cardTranslateX.setValue(0);
          cardScale.setValue(1);
          cardOpacity.setValue(1);
          setIsPaused(false);
          if (dropId) {
            const jumped = tryJumpToTarget(dropId, targetTab);
            if (!jumped) {
              pendingJumpRef.current = {
                targetId: dropId,
                preferredTab: targetTab,
                openComments: notifType === 'pebble_comment',
                expiresAt: Date.now() + 12000,
              };
              setPebbleFeedTab(targetTab);
              useVaultStore.getState().showStreakToast('Opening drop...');
              useVaultStore.getState().initRemoteSync().catch(() => {});
            } else if (notifType === 'pebble_comment') {
              setTimeout(() => setIsCommentsSheetOpen(true), 220);
            }
            return;
          }
          const targetList = targetTab === 'friends' ? friendsMoments : campusMoments;
          setPebbleFeedTab(targetTab);
          const firstUnseen = targetList.findIndex((m) => !seenMomentIds.includes(m.id));
          setCurrentIndex(firstUnseen >= 0 ? firstUnseen : 0);
        }}
      />

      {/* ================= BIRD'S EYE VIEW GRID MODAL (Light Mode) ================= */}
      <Modal
        visible={isGridModalOpen}
        transparent={false}
        animationType="slide"
        onRequestClose={() => setIsGridModalOpen(false)}
      >
        <View style={styles.gridModalContainer}>
          <View style={styles.gridModalHeader}>
            <Text style={styles.gridModalTitle}>Today's Moments</Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setIsGridModalOpen(false)}
              style={styles.gridCloseBtn}
            >
              <Ionicons name="close" size={22} color="#1C1917" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.gridScrollContent}>
            <View style={styles.gridTwoColRow}>
              {moments.map((item, idx) => (
                <TouchableOpacity
                  key={`grid-${item.id}`}
                  activeOpacity={0.88}
                  onPress={() => handleJumpToIndex(idx)}
                  style={styles.gridCardItem}
                >
                  <CampusGridCardThumb item={item} />
                  {item.videoUri && (
                    <View style={styles.gridVideoBadge}>
                      <Ionicons name="videocam" size={9.5} color="#FFFFFF" />
                      <Text style={styles.gridVideoBadgeText}>15s</Text>
                    </View>
                  )}
                  <View style={styles.gridCardChin}>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={(e: any) => {
                        e.stopPropagation?.();
                        setIsGridModalOpen(false);
                        try {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        } catch { }
                        onOpenProfile?.(item);
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    >
                      <Text numberOfLines={1} style={styles.gridAuthorText}>
                        @{item.authorHandle}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.gridIndexTag}>#{idx + 1}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Dedicated Lately Moment Upload Modal (No Dares / No Vault Lockouts) */}
      <CampusMomentUploadModal
        visible={isSnapModalOpen}
        onClose={() => setIsSnapModalOpen(false)}
        onSubmit={handlePostNewSnap}
      />

      <SafetyActionSheet
        visible={Boolean(safetyTarget)}
        target={safetyTarget}
        onClose={() => setSafetyTarget(null)}
      />

      {/* Warm-Cream "In this moment" Washi-Tape Tagged Friends Popover */}
      <Modal
        visible={Boolean(taggedMomentForSheet)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setTaggedMomentForSheet(null)}
      >
        <View style={styles.withSheetBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setTaggedMomentForSheet(null)}
          />
          <View style={styles.withSheetCard}>
            <View style={styles.withSheetHeader}>
              <Text style={styles.withSheetTitle}>With</Text>
              <TouchableOpacity
                onPress={() => setTaggedMomentForSheet(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={19} color="#18181B" />
              </TouchableOpacity>
            </View>
            {(taggedMomentForSheet?.taggedFriends || []).map((friend) => (
              <TouchableOpacity
                key={friend.id || friend.handle}
                activeOpacity={0.8}
                onPress={() => {
                  const target = {
                    authorId: friend.id,
                    authorHandle: friend.handle,
                    authorName: friend.name,
                    authorAvatar: friend.avatar,
                    authorClass: friend.department,
                  } as any;
                  setTaggedMomentForSheet(null);
                  onOpenProfile?.(target);
                }}
                style={styles.withSheetRow}
              >
                {friend.avatar ? (
                  <Image source={{ uri: friend.avatar }} style={styles.withSheetAvatar} />
                ) : (
                  <View style={[styles.withSheetAvatar, styles.polaroidWashiAvatarFallback]}>
                    <Text style={[styles.polaroidWashiAvatarInitial, { fontSize: 13 }]}>
                      {(friend.name || friend.handle || '?').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.withSheetName}>
                    {friend.name}
                  </Text>
                  <Text numberOfLines={1} style={styles.withSheetHandle}>
                    @{String(friend.handle || '').replace(/^@+/, '')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#A1A1AA" />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </Modal>

      {/* ================= USER DECK DROPS & STORY MANAGEMENT MODAL ================= */}
      <Modal
        visible={isStoryManagerOpen && Boolean(currentDrop)}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsStoryManagerOpen(false)}
      >
        <View style={styles.storyManagerOverlay}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setIsStoryManagerOpen(false)}
            style={StyleSheet.absoluteFill}
          />

          <View style={styles.storyManagerCard}>
            {/* Header: Title, 24h timer badge, Actions */}
            <View style={styles.storyManagerHeader}>
              <View style={styles.storyManagerHeaderLeft}>
                <Image
                  source={{
                    uri:
                      currentDrop?.mediaUri && !currentDrop.mediaUri.endsWith('.mp4')
                        ? currentDrop.mediaUri
                        : (activeUserDrops[0]?.mediaUri && !activeUserDrops[0].mediaUri.endsWith('.mp4')
                          ? activeUserDrops[0].mediaUri
                          : userProfile.avatarUri || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100'),
                  }}
                  style={styles.storyManagerAvatar}
                />
                <View>
                  <Text style={styles.storyManagerTitle}>Drop Stack</Text>
                  <Text style={styles.storyManagerSubtitle}>
                    Disappears in {currentDrop?.expiresIn} · Live on deck
                  </Text>
                </View>
              </View>

              <View style={styles.storyManagerHeaderRight}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => {
                    if (currentDrop) handleSharePolaroid(currentDrop);
                  }}
                  style={[styles.storyManagerCloseBtn, { marginRight: 2 }]}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Share Polaroid to Story"
                >
                  <Ionicons name="share-outline" size={16} color="#18181B" />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => {
                    try {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    } catch { }
                    setIsConfirmingDelete(true);
                  }}
                  style={styles.storyManagerTrashBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Delete this drop"
                >
                  <Ionicons name="trash-outline" size={15} color="#DC2626" />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => setIsStoryManagerOpen(false)}
                  style={styles.storyManagerCloseBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Close drop stack"
                >
                  <Ionicons name="close" size={17} color="#71717A" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Multi-Drop Progress Bars (Instagram Stories Style) */}
            {activeUserDrops.length > 1 && (
              <View style={styles.storyProgressRow}>
                {activeUserDrops.map((d, idx) => (
                  <TouchableOpacity
                    key={`bar-${d.id}`}
                    activeOpacity={0.8}
                    onPress={() => setSelectedDropIndex(idx)}
                    style={[
                      styles.storyProgressBar,
                      idx === safeDropIndex && styles.storyProgressBarActive,
                    ]}
                  />
                ))}
              </View>
            )}

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.storyManagerScrollContent}
            >
              {/* Media Preview Stage: Clean 16:10 / 4:3 Aspect Ratio with Zero Letterboxing */}
              <View style={styles.storyMediaStage}>
                {isStoryManagerOpen &&
                (currentDrop?.mediaType === 'video' || Boolean(currentDrop?.videoUri) || Boolean(currentDrop?.mediaUri?.toLowerCase().endsWith('.mp4'))) &&
                (currentDrop?.videoUri || currentDrop?.mediaUri) &&
                !isProfileOpen ? (
                  <Video
                    key={`story-video-${currentDrop.id}-${safeDropIndex}`}
                    source={{ uri: (currentDrop.videoUri || currentDrop.mediaUri)! }}
                    fallbackUri={currentDrop.mediaUri && !currentDrop.mediaUri.endsWith('.mp4') ? currentDrop.mediaUri : undefined}
                    style={StyleSheet.absoluteFill}
                    resizeMode={ResizeMode.COVER}
                    shouldPlay={isStoryManagerOpen && !isProfileOpen}
                    isLooping={true}
                    isMuted={isStoryMuted}
                  />
                ) : (
                  <Image
                    source={{
                      uri:
                        currentDrop?.mediaUri && !currentDrop.mediaUri.toLowerCase().endsWith('.mp4')
                          ? currentDrop.mediaUri
                          : 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=500',
                    }}
                    style={styles.storyMediaPreview}
                    resizeMode="cover"
                  />
                )}

                <LinearGradient
                  colors={['rgba(0,0,0,0.3)', 'transparent', 'rgba(0,0,0,0.65)']}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />

                {/* Top Badges inside Preview */}
                <View style={styles.storyMediaTopOverlay} pointerEvents="box-none">
                  <View style={styles.storyMediaLocationBadge}>
                    <Ionicons name="location" size={10} color="#FFFFFF" />
                    <Text style={styles.storyMediaLocationText}>{currentDrop?.location}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {currentDrop?.mediaType === 'video' && (
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setIsStoryMuted((prev) => !prev)}
                        style={styles.storyMediaMuteBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name={isStoryMuted ? 'volume-mute' : 'volume-high'} size={12} color="#FFFFFF" />
                      </TouchableOpacity>
                    )}
                    <View style={styles.storyMediaTimeBadge}>
                      <Ionicons name="time-outline" size={10} color="#FFFFFF" />
                      <Text style={styles.storyMediaTimeText}>{formatTimeAgo(currentDrop?.createdAt || currentDrop?.timeAgo)}</Text>
                    </View>
                  </View>
                </View>

                {/* Bottom Caption inside Preview */}
                {Boolean(currentDrop?.caption) && (
                  <View style={styles.storyMediaBottomOverlay} pointerEvents="none">
                    <Text style={styles.storyMediaCaptionText} numberOfLines={2}>
                      {currentDrop?.caption}
                    </Text>
                  </View>
                )}

                {/* Carousel Chevrons if Multiple Drops */}
                {activeUserDrops.length > 1 && (
                  <>
                    {safeDropIndex > 0 && (
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setSelectedDropIndex((prev) => Math.max(0, prev - 1))}
                        style={[styles.storyMediaNavBtn, styles.storyMediaNavLeft]}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                      >
                        <Ionicons name="chevron-back" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    )}
                    {safeDropIndex < activeUserDrops.length - 1 && (
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setSelectedDropIndex((prev) => Math.min(activeUserDrops.length - 1, prev + 1))}
                        style={[styles.storyMediaNavBtn, styles.storyMediaNavRight]}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                      >
                        <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    )}
                  </>
                )}
              </View>

              {/* 3-Column IG-Style Insights Summary: Views · Reactions · Comments */}
              <View style={styles.storyMetricsCard}>
                <View style={styles.storyMetricTile}>
                  <Text style={styles.storyMetricVal}>{currentDrop?.viewsCount || 0}</Text>
                  <Text style={styles.storyMetricLbl}>views</Text>
                </View>
                <View style={styles.storyMetricDivider} />
                <View style={styles.storyMetricTile}>
                  <Text style={styles.storyMetricVal}>{totalDropReactions}</Text>
                  <Text style={styles.storyMetricLbl}>reactions</Text>
                </View>
                <View style={styles.storyMetricDivider} />
                <View style={styles.storyMetricTile}>
                  <Text style={styles.storyMetricVal}>{storyComments.length}</Text>
                  <Text style={styles.storyMetricLbl}>comments</Text>
                </View>
              </View>

              {/* Segmented Insights Switcher: Viewers & Reactions | Comments */}
              <View style={styles.storyTabsRow}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setStoryTab('viewers')}
                  style={[styles.storyTabBtn, storyTab === 'viewers' && styles.storyTabBtnActive]}
                >
                  <Ionicons name="eye-outline" size={14} color={storyTab === 'viewers' ? '#FFFFFF' : '#71717A'} />
                  <Text style={[styles.storyTabText, storyTab === 'viewers' && styles.storyTabTextActive]}>
                    Viewers ({currentDrop?.viewers.length || 0})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setStoryTab('comments')}
                  style={[styles.storyTabBtn, storyTab === 'comments' && styles.storyTabBtnActive]}
                >
                  <Ionicons name="chatbubble-outline" size={13} color={storyTab === 'comments' ? '#FFFFFF' : '#71717A'} />
                  <Text style={[styles.storyTabText, storyTab === 'comments' && styles.storyTabTextActive]}>
                    Comments ({storyComments.length})
                  </Text>
                </TouchableOpacity>
              </View>

              {storyTab === 'viewers' ? (
                <>
                  {/* Reactions Breakdown */}
                  <View style={styles.storyReactionsSection}>
                    <Text style={styles.storySectionTitle}>REACTIONS</Text>
                    {activeReactionList.length > 0 ? (
                      <View style={styles.storyReactionsRow}>
                        {activeReactionList.map((r) => (
                          <View key={r.emoji} style={styles.storyReactionPill}>
                            <Text style={styles.storyReactionEmoji}>{r.emoji}</Text>
                            <Text style={styles.storyReactionCount}>{r.count}</Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <View style={styles.storyEmptyReactionsBox}>
                        <Text style={styles.storyEmptyReactionsText}>
                          No reactions yet · Peers can react while viewing on the deck
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Recent Viewers List with Real Timestamps & Reaction Badges */}
                  <View style={styles.storyViewersSection}>
                    <View style={styles.storyViewersHeaderRow}>
                      <Text style={styles.storySectionTitle}>VIEWERS</Text>
                      <Text style={styles.storyViewersCountTag}>{currentDrop?.viewers.length || 0}</Text>
                    </View>
                    {(currentDrop?.viewers || []).length === 0 ? (
                      <View style={styles.storyEmptyReactionsBox}>
                        <Text style={styles.storyEmptyReactionsText}>
                          No viewers yet · Views will appear here as peers discover your drop
                        </Text>
                      </View>
                    ) : (
                      (currentDrop?.viewers || []).map((viewer, idx) => (
                        <View
                          key={`${viewer.id}-${idx}`}
                          style={[
                            styles.storyViewerItem,
                            idx === (currentDrop?.viewers.length || 0) - 1 && { borderBottomWidth: 0 },
                          ]}
                        >
                          <Image source={{ uri: viewer.avatar }} style={styles.storyViewerAvatar} />
                          <View style={styles.storyViewerInfo}>
                            <Text style={styles.storyViewerName}>{viewer.name}</Text>
                            <Text style={styles.storyViewerHandle}>
                              @{String(viewer.handle).replace(/^@/, '')} · {formatTimeAgo((viewer as any).viewedAt || viewer.timeAgo)}
                            </Text>
                          </View>
                          {viewer.reaction ? (
                            <View style={styles.storyViewerReactionBadge}>
                              <Text style={styles.storyViewerReactionText}>{viewer.reaction}</Text>
                            </View>
                          ) : (
                            <Ionicons name="eye-outline" size={14} color="#A1A1AA" />
                          )}
                        </View>
                      ))
                    )}
                  </View>
                </>
              ) : (
                <View style={styles.storyViewersSection}>
                  <View style={styles.storyViewersHeaderRow}>
                    <Text style={styles.storySectionTitle}>COMMENTS</Text>
                    <Text style={styles.storyViewersCountTag}>{storyComments.length}</Text>
                  </View>
                  {storyComments.length === 0 ? (
                    <View style={styles.storyEmptyReactionsBox}>
                      <Text style={styles.storyEmptyReactionsText}>
                        No comments yet · Peers can leave notes from the Reply bar
                      </Text>
                    </View>
                  ) : (
                    storyComments.map((c, idx) => (
                      <View
                        key={c.id}
                        style={[
                          styles.storyViewerItem,
                          idx === storyComments.length - 1 && { borderBottomWidth: 0 },
                        ]}
                      >
                        <Image
                          source={{ uri: c.authorAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100' }}
                          style={styles.storyViewerAvatar}
                        />
                        <View style={styles.storyViewerInfo}>
                          <Text style={styles.storyViewerName}>
                            @{String(c.authorHandle || 'student').replace(/^@/, '')}{' '}
                            <Text style={{ fontWeight: '500', color: '#71717A', fontSize: 11.5 }}>
                              · {formatTimeAgo(c.createdAt)}
                            </Text>
                          </Text>
                          <Text style={{ fontSize: 13.5, color: '#18181B', marginTop: 2 }}>
                            {c.replyToHandle ? (
                              <Text style={{ color: '#4F46E5', fontWeight: '600' }}>{c.replyToHandle} </Text>
                            ) : null}
                            {c.body}
                          </Text>
                        </View>
                        {c.likedBy.length > 0 && (
                          <View style={styles.storyCommentLikePill}>
                            <Ionicons name="heart" size={12} color="#F43F5E" />
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#F43F5E' }}>
                              {c.likedBy.length}
                            </Text>
                          </View>
                        )}
                      </View>
                    ))
                  )}
                </View>
              )}

              {/* Quick Jump to Profile Desk */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => {
                  setIsStoryManagerOpen(false);
                  onOpenProfile?.();
                }}
                style={styles.storyToProfileBtn}
              >
                <Text style={styles.storyToProfileText}>View profile desk →</Text>
              </TouchableOpacity>
            </ScrollView>

            {/* In-Place Delete Confirmation Sheet */}
            {isConfirmingDelete && (
              <View style={styles.storyConfirmOverlay}>
                <View style={styles.storyConfirmBox}>
                  <View style={styles.storyConfirmTrashIconCircle}>
                    <Ionicons name="trash" size={24} color="#DC2626" />
                  </View>
                  <Text style={styles.storyConfirmTitle}>Delete this drop?</Text>
                  <Text style={styles.storyConfirmDesc}>
                    It will immediately disappear from the campus stack and won't be seen by peers.
                  </Text>
                  <View style={styles.storyConfirmBtnRow}>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => setIsConfirmingDelete(false)}
                      style={styles.storyConfirmCancelBtn}
                    >
                      <Text style={styles.storyConfirmCancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={handleDeleteActiveDrop}
                      style={styles.storyConfirmDeleteBtn}
                    >
                      <Text style={styles.storyConfirmDeleteText}>Yes, Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Off-screen cropped Polaroid sticker export card (ONLY Polaroid: photo + caption + pfp/@username/dept + ble;p stamp — transparent corners so users pick their own IG Story bg!) */}
      {(shareTargetMoment || currentMoment) && (() => {
        const exportM: any = shareTargetMoment || currentMoment!;
        const exportUri =
          exportM.thumbnailUri && !isVideoUrl(exportM.thumbnailUri)
            ? exportM.thumbnailUri
            : exportM.imageUri && !isVideoUrl(exportM.imageUri)
            ? exportM.imageUri
            : exportM.mediaUri && !isVideoUrl(exportM.mediaUri)
            ? exportM.mediaUri
            : undefined;
        const exportCap = exportM.caption ? exportM.caption.trim() : '';
        const exportAvatar = exportM.authorAvatar || getLiveMomentAvatar(currentMoment || exportM);
        const exportHandle = String(exportM.authorHandle || getLiveMomentHandle(currentMoment || exportM)).replace(/^@/, '');
        const exportDept = exportM.authorClass || userProfile?.department || '';
        return (
          <View
            pointerEvents="none"
            collapsable={false}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              zIndex: -10,
              elevation: -1,
              opacity: 1,
            }}
          >
            <View
              ref={sharePolaroidRef}
              collapsable={false}
              style={{
                width: 320,
                height: 404,
                backgroundColor: '#FFFDF9',
                borderRadius: 0,
                paddingTop: 12,
                paddingHorizontal: 12,
                paddingBottom: 68,
              }}
            >
              <View
                style={{
                  flex: 1,
                  width: '100%',
                  borderRadius: 8,
                  overflow: 'hidden',
                  backgroundColor: '#F4F4F5',
                }}
              >
                {exportUri ? (
                  <Image
                    source={{ uri: exportUri }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                ) : null}
              </View>
              {exportM?.taggedFriends && exportM.taggedFriends.length > 0 && (
                <View
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 16,
                    transform: [{ rotate: '6deg' }],
                    zIndex: 10,
                  }}
                >
                  <BookmarkCharmClip
                    taggedFriends={exportM.taggedFriends}
                    clipStyle={exportM.clipStyle}
                    idPrefix="story_export"
                    scale={0.8}
                  />
                </View>
              )}
              <View
                style={{
                  position: 'absolute',
                  left: 14,
                  right: 14,
                  bottom: 11,
                  height: 46,
                  justifyContent: 'space-between',
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      flex: 1,
                    }}
                  >
                    {exportAvatar ? (
                      <Image
                        source={{ uri: exportAvatar }}
                        style={{
                          width: 19,
                          height: 19,
                          borderRadius: 9.5,
                          backgroundColor: '#E4E4E7',
                          borderWidth: 0.75,
                          borderColor: 'rgba(24, 24, 27, 0.1)',
                        }}
                      />
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11.5,
                        fontWeight: '600',
                        color: '#71717A',
                        letterSpacing: -0.1,
                        flexShrink: 1,
                      }}
                    >
                      @{exportHandle}
                      {exportDept ? ` · ${exportDept}` : ''}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '800',
                      color: '#A1A1AA',
                      letterSpacing: -0.3,
                    }}
                  >
                    ble;p
                  </Text>
                </View>

                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 15,
                    fontWeight: '600',
                    color: '#18181B',
                    letterSpacing: -0.2,
                  }}
                >
                  {exportCap || 'lately'}
                </Text>
              </View>
            </View>
          </View>
        );
      })()}

      {/* Subtle Toast Feedback Bar */}
      {toastMessage && (
        <View style={styles.deckToastBar} pointerEvents="none">
          <Text style={styles.deckToastText}>{toastMessage}</Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  canvasContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF', // Crisp, pure white light mode
    justifyContent: 'space-between',
    paddingBottom: Platform.OS === 'ios' ? 132 : 122, // Guaranteed breathing room: reaction dock sits comfortably above floating navbar & ambient scrim
  },

  // 1. Top Bar
  topHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    position: 'relative',
    zIndex: 10,
  },
  headerAvatarBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#E4E4E7',
    overflow: 'hidden',
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
    zIndex: 2,
  },
  headerUserAvatar: {
    width: '100%',
    height: '100%',
  },
  headerCenterTitleWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  headerTitleText: {
    fontSize: 18.5,
    fontWeight: '700',
    color: '#1C1917',
    letterSpacing: -0.3,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif-medium',
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerRightIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 2,
  },

  // 2. Central Stage (Pinned from top so card never jumps between own vs. peer drops)
  centerStage: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: 18,
    paddingBottom: 2,
  },
  stackStageWrapper: {
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },

  backPebbleCardBase: {
    backgroundColor: 'transparent',
  },

  // Back Pebble 2: Peeking Top-Left (Subtle 3rd Layer Depth)
  backPebbleCardLeft: {
    position: 'absolute',
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    borderRadius: SQUIRCLE_RADIUS,
    overflow: 'hidden',
    backgroundColor: 'transparent',
    transform: [
      { rotate: '-7.5deg' },
      { scale: 0.94 },
      { translateY: -8 },
      { translateX: -20 },
    ],
    shadowColor: '#000',
    shadowOffset: { width: -3, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 0,
  },

  // Back Pebble 1: Peeking Top-Right (Main Stack Depth - Exact Match to Pin Inspo)
  backPebbleCardRight: {
    position: 'absolute',
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    borderRadius: SQUIRCLE_RADIUS,
    overflow: 'hidden',
    backgroundColor: 'transparent',
    transform: [
      { rotate: '8.5deg' },
      { scale: 0.96 },
      { translateY: -10 },
      { translateX: 20 },
    ],
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 0,
  },
  backPebblePlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPebbleVideoIconBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPebbleAvatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#3F3F46',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  backPebbleAvatarImg: {
    width: '100%',
    height: '100%',
  },
  backCardDimmerLight: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
  },

  // Front Hero Pebble (True Squircle Cushion Silhouette)
  frontPebbleCard: {
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    borderRadius: SQUIRCLE_RADIUS,
    overflow: 'hidden',
    backgroundColor: 'transparent',
    position: 'relative',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 0,
  },
  pebbleImage: {
    width: '100%',
    height: '100%',
  },
  squircleMediaBox: {
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  polaroidBackFrame: {
    backgroundColor: '#FFFDF9',
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: 58,
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.07)',
  },
  polaroidFrontFrame: {
    backgroundColor: '#FFFDF9',
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: 58,
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.09)',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 6,
  },
  polaroidPhotoBox: {
    flex: 1,
    width: '100%',
    borderRadius: 6,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#F4F4F5',
  },
  polaroidChinCol: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 10,
    height: 38,
    justifyContent: 'space-between',
  },
  polaroidChinLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  polaroidChinCaption: {
    flexShrink: 1,
    fontSize: 14.5,
    lineHeight: 19,
    fontWeight: '600',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  polaroidCaptionRichRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    overflow: 'hidden',
    gap: 3,
  },
  captionMentionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F4F1EA',
    borderRadius: 999,
    paddingLeft: 2,
    paddingRight: 7,
    paddingVertical: 1.5,
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.08)',
  },
  captionMentionAvatar: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  captionMentionInitial: {
    color: '#FFFFFF',
    fontSize: 7.5,
    fontWeight: '800',
  },
  captionMentionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#18181B',
    letterSpacing: -0.1,
  },
  polaroidChinRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  polaroidChinLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    maxWidth: 96,
  },
  polaroidChinMetaText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A1A1AA',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  polaroidChinMetaDot: {
    fontSize: 11,
    fontWeight: '600',
    color: '#D4D4D8',
  },
  polaroidChinStamp: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: '#A1A1AA',
  },
  tapZoneLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '38%',
    zIndex: 10,
  },
  tapZoneRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: '62%',
    zIndex: 10,
  },

  // Author Pill & Caption (Light Mode - Interactive & Purposeful)
  metaRowWrapper: {
    width: '100%',
    alignItems: 'center',
    marginTop: 6,
    paddingHorizontal: 20,
  },
  authorCapsulePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  authorAvatarTouchArea: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  authorHandleTouchArea: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  authorPillAvatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  authorPillCoAvatar: {
    marginLeft: -9,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  polaroidWashiTag: {
    position: 'absolute',
    bottom: 14,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 252, 244, 0.94)',
    paddingLeft: 5,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.08)',
    transform: [{ rotate: '-3.5deg' }],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 6,
    zIndex: 40,
  },
  paperclipAnchor: {
    position: 'absolute',
    top: -18,
    right: 20,
    zIndex: 60,
    elevation: 18,
  },
  paperclipTouchable: {
    alignItems: 'center',
  },
  paperclipSvg: {
    marginTop: 14,
  },
  paperclipCharm: {
    position: 'absolute',
    top: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1.2,
    borderColor: 'rgba(24, 24, 27, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 8,
  },
  paperclipAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  photoCornerClip: {
    position: 'absolute',
    top: 18,
    right: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 3.5,
    paddingVertical: 3.5,
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 10,
    zIndex: 45,
  },
  photoCornerClipAvatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  photoCornerClipAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  photoCornerClipInitial: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  photoCornerClipCountBadge: {
    marginLeft: -8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#18181B',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoCornerClipCountText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  chinWithBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  chinWithAvatar: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.2,
    borderColor: '#FFFDF9',
  },
  chinWithAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '800',
  },
  chinWithText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#71717A',
    letterSpacing: -0.1,
  },
  polaroidWashiAvatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  polaroidWashiAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#FFFDF9',
  },
  polaroidWashiAvatarFallback: {
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  polaroidWashiAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  polaroidWashiText: {
    fontFamily: 'Caveat_700Bold',
    fontSize: 15.5,
    color: '#18181B',
    lineHeight: 17,
  },
  withSheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 15, 18, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  withSheetCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFDF9',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 16,
  },
  withSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  withSheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  withSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3EFE6',
  },
  withSheetAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  withSheetName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#18181B',
  },
  withSheetHandle: {
    fontSize: 12,
    color: '#78716C',
    fontWeight: '500',
  },
  authorPillAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    marginRight: 9,
    overflow: 'hidden',
  },
  authorInfoCol: {
    justifyContent: 'center',
    flexShrink: 1,
  },
  authorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  authorPillText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  authorTimeText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#A1A1AA',
  },
  authorDeptSubtext: {
    fontSize: 11,
    fontWeight: '600',
    color: '#71717A',
    marginTop: 1,
    letterSpacing: -0.1,
  },
  outsideLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(244, 244, 245, 0.95)',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    marginTop: 7,
  },
  locationPinIcon: {
    marginRight: 3,
  },
  outsideLocationText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525B',
    letterSpacing: -0.1,
  },
  captionSubText: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '600',
    color: '#27272A',
    textAlign: 'center',
    marginTop: 7,
    paddingHorizontal: 16,
  },

  // ================= AESTHETIC MINIMAL END SCREEN =================
  fullCaughtUpContainer: {
    flex: 1,
    width: '100%',
    paddingHorizontal: 16,
    paddingTop: 6,
    alignItems: 'center',
  },
  caughtUpHeaderCompact: {
    width: '100%',
    paddingVertical: 6,
    paddingHorizontal: 2,
    marginBottom: 8,
  },
  caughtUpTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  caughtUpTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  caughtUpTitleText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.3,
  },
  caughtUpCountTag: {
    backgroundColor: '#F4F4F5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  caughtUpCountTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#71717A',
  },
  caughtUpTopRewindBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F4F4F5',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  caughtUpTopRewindText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#52525B',
  },
  caughtUpScrollView: {
    flex: 1,
    width: '100%',
  },
  caughtUpScrollContent: {
    paddingBottom: Platform.OS === 'ios' ? 120 : 105,
  },
  emptyPolaroidStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 8,
  },
  emptyPolaroidBack: {
    position: 'absolute',
    top: 26,
    width: '88%',
    maxWidth: 320,
    bottom: 24,
    borderRadius: 18,
    backgroundColor: '#F5EFE6',
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.08)',
    transform: [{ rotate: '-4deg' }, { translateX: -6 }],
  },
  emptyPolaroidCard: {
    width: '90%',
    maxWidth: 332,
    backgroundColor: '#FFFDF9',
    borderRadius: 18,
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
    transform: [{ rotate: '1deg' }],
  },
  emptyPolaroidWindow: {
    backgroundColor: '#F7F3EC',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.06)',
  },
  emptyPolaroidIconBadge: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: '#FFFDF9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.08)',
    marginBottom: 14,
  },
  emptyPolaroidHeadline: {
    fontSize: 17,
    fontWeight: '800',
    color: '#18181B',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  emptyPolaroidSubtext: {
    fontSize: 13,
    lineHeight: 19,
    color: '#71717A',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
    maxWidth: 250,
  },
  emptyPolaroidActions: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  emptyPolaroidPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#18181B',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    minWidth: 190,
  },
  emptyPolaroidPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  emptyPolaroidSecondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  emptyPolaroidSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FFFDF9',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(24, 24, 27, 0.12)',
  },
  emptyPolaroidSecondaryBtnText: {
    color: '#18181B',
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyPolaroidChin: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    paddingHorizontal: 4,
  },
  emptyPolaroidChinCaption: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#52525B',
    fontStyle: 'italic',
  },
  emptyPolaroidChinBrand: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#A1A1AA',
    letterSpacing: -0.2,
  },
  caughtUpTwoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'flex-start',
  },
  caughtUpTwoColCard: {
    width: Math.floor((SCREEN_WIDTH - 42) / 2),
    height: Math.round(Math.floor((SCREEN_WIDTH - 42) / 2) * (5 / 4)),
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#F4F4F5',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  caughtUpCardImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  caughtUpCardVideoBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    zIndex: 2,
  },
  caughtUpCardVideoText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
  gridAuthorPill: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 14,
    maxWidth: '88%',
    zIndex: 3,
  },
  gridAuthorAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.7)',
  },
  gridAuthorName: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -0.1,
    flexShrink: 1,
  },
  caughtUpScrollFooter: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
    paddingTop: 18,
    paddingBottom: 10,
  },
  caughtUpDropBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#18181B',
    width: '100%',
    maxWidth: 300,
    height: 48,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 4,
  },
  caughtUpDropBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  caughtUpRewindBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  caughtUpRewindBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#71717A',
  },

  // Floating Reaction Particle
  floatingParticle: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 170,
    zIndex: 50,
  },
  floatingParticleText: {
    fontSize: 48,
  },

  // 5. Signature Pentagon Reaction Dock (Matching Instagram Lately 1:1)
  peerActionDock: {
    width: '100%',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 2,
    zIndex: 20,
  },
  reactionPentagonWrapper: {
    alignItems: 'center',
    width: 192,
    alignSelf: 'center',
    paddingTop: 4,
    paddingBottom: 0,
    position: 'relative',
  },
  pentagonHeartBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#2C2520',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
    zIndex: 2,
  },
  pentagonHeartEmoji: {
    fontSize: 24,
  },
  pentagonMiddleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: -24, // Tuck behind heart apex
    zIndex: 1,
  },
  pentagonCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#2C2520',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  pentagonPlusBtn: {
    backgroundColor: '#1C1917',
    borderColor: '#1C1917',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 4,
  },
  pentagonEmoji: {
    fontSize: 20,
  },
  pentagonBottomRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    marginTop: 4,
    zIndex: 1,
  },
  pentagonCircleBtnBottom: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#2C2520',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  pentagonEmojiBottom: {
    fontSize: 19,
  },
  replyBarBelowBtn: {
    marginTop: 8,
    width: Math.min(SCREEN_WIDTH - 44, 332),
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F4F4F5',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 20,
    elevation: 2,
  },
  replyBarBelowText: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#71717A',
    flex: 1,
  },
  replyBarCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E4E4E7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    marginLeft: 8,
  },
  replyBarCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#3F3F46',
  },

  // 6. Owner Drop Activity Bar (Instagram Stories Standard)
  ownerActivityDock: {
    width: PEBBLE_WIDTH,
    alignSelf: 'center',
    paddingVertical: 18,
    marginBottom: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ownerActivityBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  ownerActivityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ownerEyeBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ownerActivityText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  ownerActivityRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ownerTopReactionBadge: {
    backgroundColor: '#F4F4F5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  ownerTopReactionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#18181B',
  },

  // Custom Reaction Choice Modal
  customReactionBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  customReactionPopup: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 20,
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 8,
  },
  customReactionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1C1917',
    marginBottom: 16,
    letterSpacing: -0.2,
  },
  customReactionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  customEmojiBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  customEmojiText: {
    fontSize: 24,
  },

  // Grid Modal (Light Mode)
  gridModalContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingTop: Platform.OS === 'ios' ? 44 : 20,
  },
  gridModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F4F4F5',
  },
  gridModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1C1917',
    letterSpacing: -0.3,
  },
  gridCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gridScrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  gridTwoColRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridCardItem: {
    width: (SCREEN_WIDTH - 44) / 2,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#FAF9F6',
    borderWidth: 1,
    borderColor: '#E5E5EA',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  gridCardImg: {
    width: '100%',
    height: (SCREEN_WIDTH - 44) / 2,
  },
  gridCardChin: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
  },
  gridAuthorText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1C1917',
  },
  gridIndexTag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#EA580C',
  },

  // Video Corner Controls (Left Play/Pause, Right Mute/Unmute)
  videoTopHeaderRow: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 25,
  },
  videoControlCircleBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gridVideoBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
    zIndex: 10,
  },
  gridVideoBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },

  // ================= TOP-LEFT ACTIVE DROP ICONS (SINGLE SQUARE & FANNED STACK) =================
  headerSingleSquareBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    overflow: 'visible',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 3,
    elevation: 3,
    zIndex: 2,
  },
  headerSingleSquareImg: {
    width: 36,
    height: 36,
    borderRadius: 9,
    borderWidth: 1.6,
    borderColor: '#FFFFFF',
    backgroundColor: '#E4E4E7',
  },
  squareVideoPlaceholder: {
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fannedVideoPlaceholder: {
    flex: 1,
    backgroundColor: '#27272A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fannedVideoPlaceholderFront: {
    flex: 1,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSquareActiveRing: {
    position: 'absolute',
    top: -2.5,
    left: -2.5,
    right: -2.5,
    bottom: -2.5,
    borderRadius: 11.5,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
  },
  headerSquareLiveDot: {
    position: 'absolute',
    bottom: -2.5,
    right: -2.5,
    backgroundColor: '#22C55E',
    borderRadius: 5,
    width: 10,
    height: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },

  // Fanned Stack of Squares (Multiple active posts)
  headerFannedStackBtn: {
    width: 42,
    height: 38,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  fannedCardBase: {
    position: 'absolute',
    width: 31,
    height: 31,
    borderRadius: 7.5,
    overflow: 'hidden',
    backgroundColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.2,
    shadowRadius: 2.5,
    elevation: 3,
  },
  fannedCardBack2: {
    transform: [{ rotate: '-14deg' }, { translateX: -3.5 }, { translateY: -2.5 }],
    opacity: 0.85,
    borderWidth: 1.2,
    borderColor: '#FFFFFF',
  },
  fannedCardBack1: {
    transform: [{ rotate: '-7deg' }, { translateX: -1.5 }, { translateY: -1 }],
    opacity: 0.95,
    borderWidth: 1.4,
    borderColor: '#FFFFFF',
  },
  fannedCardFront: {
    transform: [{ rotate: '5deg' }, { translateX: 1.5 }, { translateY: 0.5 }],
    borderWidth: 1.6,
    borderColor: '#FFFFFF',
  },
  fannedCardImg: {
    width: '100%',
    height: '100%',
  },
  fannedCardDimmer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
  },
  fannedStackCountBadge: {
    position: 'absolute',
    bottom: -4,
    right: -3,
    backgroundColor: '#1C1917',
    borderRadius: 9,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
    borderWidth: 1.4,
    borderColor: '#FFFFFF',
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
  },
  fannedStackCountText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },

  // ================= STORY / DROP MANAGER MODAL =================
  storyManagerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  storyManagerCard: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
    borderWidth: 1,
    borderColor: '#F4F4F6',
  },
  storyManagerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F4F4F5',
  },
  storyManagerHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  storyManagerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  storyManagerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  storyManagerSubtitle: {
    fontSize: 11,
    color: '#71717A',
    fontWeight: '500',
    marginTop: 1,
  },
  storyManagerHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  storyManagerTrashBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyManagerCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Multi-Drop Segment Progress Bars
  storyProgressRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
    gap: 4,
  },
  storyProgressBar: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#E4E4E7',
  },
  storyProgressBarActive: {
    backgroundColor: '#18181B',
  },

  storyManagerScrollContent: {
    padding: 16,
    paddingBottom: 20,
  },

  // Media Stage: 16:10 aspect ratio for seamless letterbox-free display
  storyMediaStage: {
    width: '68%',
    maxWidth: 230,
    aspectRatio: 8 / 9,
    alignSelf: 'center',
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#000000',
    position: 'relative',
    marginBottom: 14,
  },
  storyTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  storyTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: '#F4F4F5',
  },
  storyTabBtnActive: {
    backgroundColor: '#18181B',
  },
  storyTabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#71717A',
  },
  storyTabTextActive: {
    color: '#FFFFFF',
  },
  storyCommentLikePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
  },
  storyMediaPreview: {
    width: '100%',
    height: '100%',
  },
  storyMediaTopOverlay: {
    position: 'absolute',
    top: 9,
    left: 9,
    right: 9,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  storyMediaLocationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    paddingHorizontal: 7.5,
    paddingVertical: 3.5,
    borderRadius: 10,
  },
  storyMediaLocationText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '600',
  },
  storyMediaTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    paddingHorizontal: 7.5,
    paddingVertical: 3.5,
    borderRadius: 10,
  },
  storyMediaTimeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '600',
  },
  storyMediaMuteBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyMediaBottomOverlay: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
  },
  storyMediaCaptionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  storyMediaNavBtn: {
    position: 'absolute',
    top: '42%',
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyMediaNavLeft: {
    left: 8,
  },
  storyMediaNavRight: {
    right: 8,
  },

  // Minimal Performance Metrics Row (3 Columns)
  storyMetricsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#F8F9FA',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  storyMetricTile: {
    alignItems: 'center',
    flex: 1,
  },
  storyMetricVal: {
    fontSize: 16,
    fontWeight: '700',
    color: '#18181B',
  },
  storyMetricLbl: {
    fontSize: 10.5,
    color: '#71717A',
    fontWeight: '500',
    marginTop: 1,
    letterSpacing: 0.1,
  },
  storyMetricDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#E4E4E7',
  },

  // Reactions Breakdown
  storyReactionsSection: {
    marginBottom: 14,
  },
  storySectionTitle: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#A1A1AA',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  storyReactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  storyReactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F4F4F5',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  storyReactionEmoji: {
    fontSize: 13,
  },
  storyReactionCount: {
    fontSize: 12,
    fontWeight: '600',
    color: '#18181B',
  },
  storyEmptyReactionsBox: {
    paddingVertical: 8,
  },
  storyEmptyReactionsText: {
    fontSize: 11.5,
    color: '#A1A1AA',
  },

  // Viewers List
  storyViewersSection: {
    marginBottom: 14,
  },
  storyViewersHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  storyViewersCountTag: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A1A1AA',
  },
  storyViewerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F4F4F5',
  },
  storyViewerAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginRight: 9,
  },
  storyViewerInfo: {
    flex: 1,
  },
  storyViewerName: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#18181B',
  },
  storyViewerHandle: {
    fontSize: 10.5,
    color: '#A1A1AA',
    marginTop: 0.5,
  },
  storyViewerReactionBadge: {
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  storyViewerReactionText: {
    fontSize: 11,
  },

  storyToProfileBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 4,
  },
  storyToProfileText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#A1A1AA',
  },

  // Confirmation Overlay
  storyConfirmOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 99,
  },
  storyConfirmBox: {
    width: '100%',
    maxWidth: 300,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  storyConfirmTrashIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  storyConfirmTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
    marginBottom: 6,
  },
  storyConfirmDesc: {
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: 16,
  },
  storyConfirmBtnRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  storyConfirmCancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
  },
  storyConfirmCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
  },
  storyConfirmDeleteBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
  },
  storyConfirmDeleteText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Toast Bar
  deckToastBar: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 140 : 130,
    alignSelf: 'center',
    backgroundColor: 'rgba(28, 25, 23, 0.92)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
    zIndex: 999,
  },
  deckToastText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },

  // Bottom-Left Cycling Comment & Reaction Pill
  cyclingPillAnchor: {
    position: 'absolute',
    bottom: 14,
    left: 16,
    right: 16,
    zIndex: 25,
    alignItems: 'flex-start',
  },
  cyclingPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: '92%',
  },
  cyclingPillAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  cyclingPillAvatarFallback: {
    backgroundColor: '#3F3F46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cyclingPillAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  cyclingSpeechBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(24, 24, 27, 0.80)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    borderBottomLeftRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    maxWidth: '84%',
  },
  cyclingCommentText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  cyclingEmojiText: {
    fontSize: 15,
  },
  cyclingMoreCount: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 11,
    fontWeight: '700',
  },
  cyclingEmptyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(24, 24, 27, 0.58)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  cyclingEmptyText: {
    color: 'rgba(255, 255, 255, 0.90)',
    fontSize: 12,
    fontWeight: '600',
  },

  // Dark-Glass Comments & Reactions Bottom Sheet
  commentsBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    justifyContent: 'flex-end',
  },
  commentsSheet: {
    backgroundColor: '#16161A',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '72%',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  commentsDragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3F3F46',
    alignSelf: 'center',
    marginBottom: 10,
  },
  commentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.09)',
  },
  commentsHeaderTitle: {
    color: '#FAFAFA',
    fontSize: 15,
    fontWeight: '700',
  },
  commentsScroll: {
    maxHeight: 320,
  },
  commentsScrollContent: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 14,
  },
  commentsEmptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    gap: 6,
  },
  commentsEmptyTitle: {
    color: '#E4E4E7',
    fontSize: 14,
    fontWeight: '700',
  },
  commentsEmptySub: {
    color: '#71717A',
    fontSize: 12.5,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  commentAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    marginTop: 2,
  },
  commentBodyCol: {
    flex: 1,
    gap: 3,
  },
  commentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  commentHandle: {
    color: '#E4E4E7',
    fontSize: 12.5,
    fontWeight: '700',
  },
  commentTime: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '500',
  },
  commentText: {
    color: '#FAFAFA',
    fontSize: 13.5,
    lineHeight: 18,
  },
  commentReplyTag: {
    color: '#818CF8',
    fontWeight: '600',
  },
  commentReactionEmoji: {
    fontSize: 19,
    marginVertical: 1,
  },
  commentReplyBtnText: {
    color: '#A1A1AA',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  replyThreadWrap: {
    marginLeft: 45,
    marginTop: 8,
    gap: 10,
  },
  nestedReplyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  nestedReplyAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    marginTop: 2,
  },
  viewRepliesToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  viewRepliesLine: {
    width: 24,
    height: 1,
    backgroundColor: 'rgba(161, 161, 170, 0.5)',
  },
  viewRepliesText: {
    color: '#A1A1AA',
    fontSize: 11.5,
    fontWeight: '600',
  },
  commentLikeCol: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    gap: 2,
    minWidth: 26,
  },
  commentLikeCount: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '600',
  },
  commentsEmojiBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.09)',
  },
  commentsEmojiBtn: {
    padding: 4,
  },
  commentsEmojiText: {
    fontSize: 21,
  },
  replyingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  replyingBannerText: {
    color: '#A1A1AA',
    fontSize: 12,
  },
  commentInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  commentInputAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  commentTextInput: {
    flex: 1,
    color: '#FAFAFA',
    fontSize: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  commentSendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
