import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Animated as RNAnimated,
  Modal,
  ScrollView,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { PebbleMoment } from '../../types/pebble';
import { getStudentProfile, isCurrentUser } from '../../data/mockStudentProfiles';
import { CampusMomentUploadModal } from './CampusMomentUploadModal';
import { SafetyActionSheet, type SafetyTarget } from '../safety/SafetyActionSheet';
import { useVaultStore } from '../../store/vaultStore';
import {
  recordDropViewer,
  recordDropReaction,
  subscribePebbleStats,
  subscribePebbleDrops,
  fetchRemoteProfile,
  PEER_PROFILE_CACHE,
} from '../../services/backendService';
import { Video, ResizeMode } from '../quad/SafeVideo';
import { formatTimeAgo } from '../../utils/timeAgo';
import { useVideoThumbnail, isVideoUrl } from '../../utils/thumbnailHelper';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Dynamic responsive bounds: 4:5 squircle portrait (width:height = 4:5)
// Wider video capture area with more visual information while preserving clearance for bottom reaction dock
const MAX_ALLOWED_HEIGHT = Math.round(SCREEN_HEIGHT * 0.45);
const PEBBLE_WIDTH = Math.min(
  SCREEN_WIDTH - 68,
  316,
  Math.round(MAX_ALLOWED_HEIGHT * (4 / 5))
);
const PEBBLE_HEIGHT = Math.round(PEBBLE_WIDTH * (5 / 4));

const CUSTOM_REACTION_EMOJIS = ['🔥', '✨', '😂', '⚡', '🎉', '😭', '💯', '🫡', '👀', '🤌', '🫶', '💀', '💖', '🫠', '🥳', '🚀'];

interface CampusPebbleDeckProps {
  onOpenProfile?: (author?: PebbleMoment) => void;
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
    <View style={[styles.backPebbleCardBase, style]}>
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

export const CampusPebbleDeck: React.FC<CampusPebbleDeckProps> = ({
  onOpenProfile,
  isProfileOpen = false,
}) => {
  const rawMoments = useVaultStore((state) => state.pebbleMoments);
  const blockedUsers = useVaultStore((state) => state.blockedUsers);
  const hiddenPostIds = useVaultStore((state) => state.hiddenPostIds);
  const now = Date.now();
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
  const moments = useMemo(() => {
    const blockedIds = new Set(blockedUsers.map((b) => b.blockedId.toLowerCase()));
    const blockedHandles = new Set(
      blockedUsers.map((b) => b.blockedHandle.replace(/^@/, '').toLowerCase()).filter(Boolean)
    );
    const hiddenSet = new Set(hiddenPostIds);
    return (rawMoments || []).filter((m) => {
      const created = m.createdAt ? Number(m.createdAt) : now;
      if ((now - created) >= TWENTY_FOUR_HOURS_MS) return false;
      if (hiddenSet.has(m.id)) return false;
      const aId = (m.authorId || '').toLowerCase().trim();
      const aHandle = (m.authorHandle || '').replace(/^@/, '').toLowerCase().trim();
      if (aId && blockedIds.has(aId)) return false;
      if (aHandle && blockedHandles.has(aHandle)) return false;
      return true;
    });
  }, [rawMoments, blockedUsers, hiddenPostIds, now]);
  const setMoments = useVaultStore((state) => state.setPebbleMoments);
  const addPebbleMoment = useVaultStore((state) => state.addPebbleMoment);
  const vaultDrops = useVaultStore((state) => state.vaultDrops);
  const deletePebbleMoment = useVaultStore((state) => state.deletePebbleMoment);
  const hasCompletedPebbleStack = useVaultStore((state) => state.hasCompletedPebbleStack);
  const setHasCompletedPebbleStack = useVaultStore((state) => state.setHasCompletedPebbleStack);
  const seenMomentIds = useVaultStore((state) => state.seenMomentIds);
  const markMomentSeen = useVaultStore((state) => state.markMomentSeen);
  const resetSeenMoments = useVaultStore((state) => state.resetSeenMoments);
  const userProfile = useVaultStore((state) => state.userProfile);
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
  const [safetyTarget, setSafetyTarget] = useState<SafetyTarget | null>(null);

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
      setMoments((prev) =>
        prev.map((m) => {
          if (m.id === stats.drop_id) {
            return {
              ...m,
              viewsCount: stats.views_count,
              reactions: stats.reactions || {},
              viewers: stats.viewers || [],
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
  }, [setMoments, addPebbleMoment, deletePebbleMoment]);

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
      id: 'user-alex',
      name: userProfile.name,
      handle: '@' + String(userProfile.username).replace(/^@/, ''),
      avatar: userProfile.avatarUri,
    }).catch(() => {});
  };

  const handlePostNewSnap = (data: {
    uri: string;
    caption?: string;
    mediaType: 'photo' | 'video';
    videoUri?: string;
    location?: string;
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
      duration: isVideo ? 15 : undefined,
      caption: data.caption || 'campus lately ✨',
      location: data.location || undefined,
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
      caption: data.caption || 'Campus lately',
      teaserHook: data.caption || 'Campus lately',
      location: data.location || undefined,
      isReplacement: false,
    });

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch { }
  };

  return (
    <View style={styles.canvasContainer}>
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
            onPress={() => setIsGridModalOpen(true)}
            style={styles.headerIconBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="grid-outline" size={20} color="#1C1917" />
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

      {/* 2. Central Pebble Stack Area */}
      {!isAtEnd ? (
        <View style={styles.centerStage}>
          <View style={styles.stackStageWrapper}>
            {/* BACK CARD 2 (Subtle Under-Layer Peeking Top-Left - Exact Pin Inspo Match) */}
            {thirdMoment && (
              <DeckBackCard
                moment={thirdMoment}
                style={styles.backPebbleCardLeft}
              />
            )}

            {/* BACK CARD 1 (Main Stack Layer Peeking Top-Right - Exact Pin Inspo Match) */}
            {nextMoment && (
              <DeckBackCard
                moment={nextMoment}
                style={styles.backPebbleCardRight}
              />
            )}

            {/* FRONT HERO CARD (Instagram Smooth Tap Navigation) */}
            <RNAnimated.View
              key={`front-hero-${currentMoment?.id || currentIndex}`}
              style={[
                styles.frontPebbleCard,
                {
                  opacity: cardOpacity,
                  transform: [
                    { translateX: cardTranslateX },
                    { scale: cardScale },
                  ],
                },
              ]}
            >
              {currentMoment?.videoUri && !isStoryManagerOpen && !isGridModalOpen && !isProfileOpen ? (
                <Video
                  key={`video-${currentMoment.id}`}
                  source={{ uri: currentMoment.videoUri }}
                  fallbackUri={currentMoment.imageUri && !currentMoment.imageUri.endsWith('.mp4') ? currentMoment.imageUri : undefined}
                  style={styles.pebbleImage}
                  resizeMode={ResizeMode.COVER}
                  isLooping
                  isMuted={isMuted}
                  shouldPlay={!isAtEnd && !isGridModalOpen && !isSnapModalOpen && !isStoryManagerOpen && !isPaused && !isProfileOpen}
                />
              ) : (
                <Image
                  key={`image-${currentMoment?.id}`}
                  source={{ uri: currentMoment?.imageUri && !currentMoment.imageUri.endsWith('.mp4') ? currentMoment.imageUri : (currentMoment?.videoUri ? undefined : 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=500') }}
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
            </RNAnimated.View>
          </View>

          {/* 3. Author Pill & Outside Location + Caption */}
          {currentMoment && (() => {
            const profile = getStudentProfile(currentMoment);
            const deptDisplay = profile?.department || currentMoment.authorClass || "CS '26";
            const locationStr = currentMoment.location ? currentMoment.location.trim() : '';
            const hasLocation = Boolean(locationStr && locationStr.toLowerCase() !== 'unknown');
            const hasEmoji = hasLocation && /^\p{Extended_Pictographic}/u.test(locationStr);

            return (
              <View style={styles.metaRowWrapper}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, maxWidth: '100%' }}>
                {!isCurrentUser(currentMoment) && <View style={{ width: 34 }} />}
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
                      <Text numberOfLines={1} style={styles.authorPillText}>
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

                {!isCurrentUser(currentMoment) && (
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
                )}
                </View>

                {/* Outside Profile Pill: Location Tag (Above Caption, No Gap If Absent) */}
                {hasLocation ? (
                  <View style={styles.outsideLocationRow}>
                    {!hasEmoji && (
                      <Ionicons name="location-sharp" size={11} color="#71717A" style={styles.locationPinIcon} />
                    )}
                    <Text numberOfLines={1} style={styles.outsideLocationText}>
                      {locationStr}
                    </Text>
                  </View>
                ) : null}

                {/* Caption (Directly Below Location or Pill) */}
                {Boolean(currentMoment.caption && currentMoment.caption.trim()) && (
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
                <Text style={styles.caughtUpTitleText}>That's all in campus rn ✌️</Text>
                <View style={styles.caughtUpCountTag}>
                  <Text style={styles.caughtUpCountTagText}>{moments.length}</Text>
                </View>
              </View>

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
            </View>
          </View>

          {/* 2-Column Vertical Scroll Grid of Today's Moments - 90% Screen Real Estate */}
          <ScrollView
            style={styles.caughtUpScrollView}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.caughtUpScrollContent}
          >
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
      )}

      {/* 6. Instagram-Style Owner Activity Bar - Displayed on your own drop */}
      {!isAtEnd && isOwnDrop && (
        <View style={styles.ownerActivityDock}>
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

              {/* Minimal Metrics Row (Clean 3 Columns, No Harsh Borders) */}
              <View style={styles.storyMetricsCard}>
                <View style={styles.storyMetricTile}>
                  <Text style={styles.storyMetricVal}>{currentDrop?.viewsCount}</Text>
                  <Text style={styles.storyMetricLbl}>views</Text>
                </View>
                <View style={styles.storyMetricDivider} />
                <View style={styles.storyMetricTile}>
                  <Text style={styles.storyMetricVal}>{totalDropReactions}</Text>
                  <Text style={styles.storyMetricLbl}>reactions</Text>
                </View>
                <View style={styles.storyMetricDivider} />
                <View style={styles.storyMetricTile}>
                  <Text style={styles.storyMetricVal}>
                    {activeReactionList.length > 0 ? `${activeReactionList[0].emoji} ${activeReactionList[0].count}` : '—'}
                  </Text>
                  <Text style={styles.storyMetricLbl}>top reaction</Text>
                </View>
              </View>

              {/* Reactions Section */}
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

              {/* Recent Viewers List */}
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
                      key={viewer.id}
                      style={[
                        styles.storyViewerItem,
                        idx === (currentDrop?.viewers.length || 0) - 1 && { borderBottomWidth: 0 },
                      ]}
                    >
                      <Image source={{ uri: viewer.avatar }} style={styles.storyViewerAvatar} />
                      <View style={styles.storyViewerInfo}>
                        <Text style={styles.storyViewerName}>{viewer.name}</Text>
                        <Text style={styles.storyViewerHandle}>@{String(viewer.handle).replace(/^@/, '')} · {formatTimeAgo((viewer as any).viewedAt || viewer.timeAgo)}</Text>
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

      {/* Subtle Toast Feedback Bar */}
      {toastMessage && (
        <View style={styles.deckToastBar} pointerEvents="none">
          <Text style={styles.deckToastText}>{toastMessage}</Text>
        </View>
      )}
    </View>
  );
};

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

  // 2. Central Stage
  centerStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 0,
  },
  stackStageWrapper: {
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },

  backPebbleCardBase: {
    backgroundColor: '#1E1E24',
  },

  // Back Pebble 2: Peeking Top-Left (Subtle 3rd Layer Depth)
  backPebbleCardLeft: {
    position: 'absolute',
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    borderRadius: 48,
    overflow: 'hidden',
    backgroundColor: '#1E1E24',
    transform: [
      { rotate: '-7.5deg' },
      { scale: 0.94 },
      { translateY: -14 },
      { translateX: -20 },
    ],
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: -3, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 3,
  },

  // Back Pebble 1: Peeking Top-Right (Main Stack Depth - Exact Match to Pin Inspo)
  backPebbleCardRight: {
    position: 'absolute',
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    borderRadius: 48,
    overflow: 'hidden',
    backgroundColor: '#1E1E24',
    transform: [
      { rotate: '8.5deg' },
      { scale: 0.96 },
      { translateY: -16 },
      { translateX: 20 },
    ],
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 4,
  },
  backPebblePlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#27272A',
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

  // Front Hero Pebble (Light Mode - Apple/Instagram Squircle with Soft Drop Shadow)
  frontPebbleCard: {
    width: PEBBLE_WIDTH,
    height: PEBBLE_HEIGHT,
    borderRadius: 48,
    overflow: 'hidden',
    backgroundColor: '#FAF9F6',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    position: 'relative',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.14,
    shadowRadius: 28,
    elevation: 9,
  },
  pebbleImage: {
    width: '100%',
    height: '100%',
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
    marginTop: 10,
    paddingHorizontal: 20,
  },
  authorCapsulePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 22,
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
  },
  authorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  authorPillText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.2,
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
  reactionPentagonWrapper: {
    alignItems: 'center',
    width: 204,
    alignSelf: 'center',
    paddingBottom: 2,
    marginBottom: 4,
    position: 'relative',
  },
  pentagonHeartBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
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
    transform: [{ translateY: -14 }], // Heart offset along Y-axis!
    zIndex: 2,
  },
  pentagonHeartEmoji: {
    fontSize: 28,
  },
  pentagonMiddleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: -38, // Tuck behind heart apex
    zIndex: 1,
  },
  pentagonCircleBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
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
    fontSize: 22,
  },
  pentagonBottomRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 26, // Tucked inward
    marginTop: 6,
    zIndex: 1,
  },
  pentagonCircleBtnBottom: {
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
  pentagonEmojiBottom: {
    fontSize: 20,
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
    width: '100%',
    aspectRatio: 16 / 10,
    maxHeight: 230,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#000000',
    position: 'relative',
    marginBottom: 14,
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
});
