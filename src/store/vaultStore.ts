import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { CampusVaultDrop } from '../types/vault';
import { PebbleMoment, PebbleTaggedFriend, PebbleClipStyle } from '../types/pebble';
import { isCurrentUser, registerVaultStore } from '../data/mockStudentProfiles';
import { isVideoUrl } from '../utils/thumbnailHelper';
import { generateOptimizedThumbnail } from '../utils/compressMedia';
import {
    syncRemoteProfile,
    fetchRemoteProfile,
    saveRemotePebbleDrop,
    deleteRemotePebbleDrop,
    fetchRemotePebbleDrops,
    uploadMediaToSupabase,
    updateRemoteProfileDrops,
    signOutCampusAccount,
    deleteCampusAccount,
    setActiveCampusId,
    normalizeCampusId,
    clearCampusCaches,
    fetchUserBlocks,
    blockCampusUser,
    unblockCampusUser,
    fetchMyAccountStatus,
    fetchMyReportedPostIds,
    fetchMyStandingRisk,
    fetchMyUnderReviewPosts,
    fetchCampusFriendships,
    sendFriendRequest,
    acceptFriendRequest,
    removeFriendship,
    fetchCampusNotifications,
    markCampusNotificationsRead,
    type CampusFriendRecord,
    type CampusNotificationRecord,
    type UnderReviewPostEntry,
    type AccountStatus,
    type BlockedUserEntry,
} from '../services/backendService';
import type { InAppToastPayload } from '../components/safety/InAppActivityToast';

let toastTrackerUserId: string | null = null;
const knownToastNotifIds = new Set<string>();
const knownToastRequestIds = new Set<string>();
let hasSeededNotifs = false;
let hasSeededRequests = false;

const resetToastTrackers = (nextUserId?: string) => {
    toastTrackerUserId = nextUserId || null;
    knownToastNotifIds.clear();
    knownToastRequestIds.clear();
    hasSeededNotifs = false;
    hasSeededRequests = false;
};

export interface ExecuteVaultDropParams {
    mediaUri: string;
    videoUri?: string;
    thumbnailUri?: string;
    mediaType: 'photo' | 'video';
    audience?: 'campus' | 'friends';
    caption?: string;
    teaserHook?: string;
    location?: string;
    taggedFriends?: PebbleTaggedFriend[];
    clipStyle?: PebbleClipStyle;
    isReplacement?: boolean;
    unlockPrice?: number;
}

export interface UserProfileData {
    name: string;
    username: string;
    discriminator: string;
    bioTagline: string;
    department: string;
    avatarTag: string;
    avatarUri: string;
    anthem: any | null;
    socialLinks: any[];
    placedEmojis: any[];
    themeId: string;
    campusId?: string;
    qrPhotoUri?: string;
    qrStyle?: 'dark' | 'light' | 'accent';
}

export interface VaultStoreState {
    hasDroppedToday: boolean;
    streakCount: number;
    streakCelebration: string | null;
    vaultDrops: CampusVaultDrop[];
    userDrop: CampusVaultDrop | null;
    peepedDropId: string | null;
    pebbleMoments: PebbleMoment[];
    hasCompletedPebbleStack: boolean;
    seenMomentIds: string[];
    seenMomentIdsByUser: Record<string, string[]>;
    isProfileOpen: boolean;
    isCampusPassOpen: boolean;
    isAuthenticated: boolean;
    campusId: string;
    currentUserId: string;
    userProfile: UserProfileData;
    accountStatus: AccountStatus;
    standingRisk: { isAtRisk: boolean; reason: string | null };
    underReviewPosts: UnderReviewPostEntry[];
    blockedUsers: BlockedUserEntry[];
    hiddenPostIds: string[];
    friendships: CampusFriendRecord[];
    notifications: CampusNotificationRecord[];
    seenRequestIds: string[];
    pendingPushAction: { type: string; targetId?: string; actorId?: string; nonce: number } | null;
    inAppToast: InAppToastPayload | null;

    setIsCampusPassOpen: (open: boolean) => void;
    setPendingPushAction: (action: { type: string; targetId?: string; actorId?: string; nonce: number } | null) => void;
    setInAppToast: (toast: InAppToastPayload | null) => void;
    showInAppToastFromPush: (toast: InAppToastPayload, rawNotifId?: string) => void;
    refreshFriendships: () => Promise<void>;
    sendFriendRequestTo: (target: { id: string; handle?: string; name?: string; avatar?: string; department?: string }) => Promise<void>;
    acceptFriendRequestById: (friendshipId: string) => Promise<void>;
    removeFriendshipById: (friendshipId: string) => Promise<void>;
    refreshNotifications: () => Promise<void>;
    markAllNotificationsRead: () => Promise<void>;
    setAuthenticated: (auth: boolean, campusId?: string) => void;
    setAccountStatus: (status: AccountStatus) => void;
    blockUser: (target: { blockedId: string; blockedHandle?: string; blockedName?: string; blockedAvatar?: string }) => Promise<void>;
    unblockUser: (blockedId: string) => Promise<void>;
    hideReportedPost: (postId: string) => void;
    refreshSafetyState: () => Promise<void>;
    signOut: () => Promise<void>;
    deleteAccount: () => Promise<{ success: boolean; error?: string }>;
    setCurrentUser: (profile: UserProfileData, profileId?: string) => void;
    switchAccount: (profileId: string) => Promise<void>;
    setHasDroppedToday: (val: boolean) => void;
    setHasCompletedPebbleStack: (val: boolean) => void;
    markMomentSeen: (momentId: string) => void;
    resetSeenMoments: () => void;
    setIsProfileOpen: (open: boolean) => void;
    setUserProfile: (updates: Partial<UserProfileData>) => void;
    setUserAnthem: (song: any | null) => void;
    setStreakCount: (fnOrVal: number | ((prev: number) => number)) => void;
    setVaultDrops: (dropsOrFn: CampusVaultDrop[] | ((prev: CampusVaultDrop[]) => CampusVaultDrop[])) => void;
    setUserDrop: (drop: CampusVaultDrop | null) => void;
    setPebbleMoments: (fnOrMoments: PebbleMoment[] | ((prev: PebbleMoment[]) => PebbleMoment[])) => void;
    addPebbleMoment: (moment: PebbleMoment) => void;
    setPeepedDropId: (id: string | null) => void;
    useFreePeep: (dropId: string) => boolean;
    showStreakToast: (msg: string) => void;
    clearStreakToast: () => void;
    deletePebbleMoment: (momentId: string, mediaUri?: string) => void;
    initRemoteSync: () => Promise<void>;

    executeVaultDrop: (params: ExecuteVaultDropParams) => { isFirstDrop: boolean; drop: CampusVaultDrop };
}

const memoryFallback = new Map<string, string>();

const safeStorage = {
    getItem: async (name: string): Promise<string | null> => {
        if (Platform.OS === 'web') {
            try {
                if (typeof window !== 'undefined' && window.localStorage) {
                    return window.localStorage.getItem(name);
                }
            } catch { }
            return memoryFallback.get(name) ?? null;
        }
        try {
            if (FileSystem.documentDirectory) {
                const fileUri = `${FileSystem.documentDirectory}${name}.json`;
                const info = await FileSystem.getInfoAsync(fileUri);
                if (info.exists) {
                    return await FileSystem.readAsStringAsync(fileUri);
                }
            }
        } catch { }
        return memoryFallback.get(name) ?? null;
    },
    setItem: async (name: string, value: string): Promise<void> => {
        memoryFallback.set(name, value);
        if (Platform.OS === 'web') {
            try {
                if (typeof window !== 'undefined' && window.localStorage) {
                    window.localStorage.setItem(name, value);
                }
            } catch { }
            return;
        }
        try {
            if (FileSystem.documentDirectory) {
                const fileUri = `${FileSystem.documentDirectory}${name}.json`;
                await FileSystem.writeAsStringAsync(fileUri, value);
            }
        } catch { }
    },
    removeItem: async (name: string): Promise<void> => {
        memoryFallback.delete(name);
        if (Platform.OS === 'web') {
            try {
                if (typeof window !== 'undefined' && window.localStorage) {
                    window.localStorage.removeItem(name);
                }
            } catch { }
            return;
        }
        try {
            if (FileSystem.documentDirectory) {
                const fileUri = `${FileSystem.documentDirectory}${name}.json`;
                await FileSystem.deleteAsync(fileUri, { idempotent: true });
            }
        } catch { }
    },
};

const isMockAvatar = (uri?: string): boolean => {
    if (!uri || typeof uri !== 'string') return true;
    return (
        uri.includes('photo-1534528741775') ||
        uri.includes('photo-1535713875002') ||
        uri.includes('photo-1507003211169') ||
        uri.includes('photo-1517841905240') ||
        uri.includes('photo-1539571696357')
    );
};

export const useVaultStore = create<VaultStoreState>()(
    persist(
        (set, get) => ({
            hasDroppedToday: false,
            streakCount: 3,
            streakCelebration: null,
            vaultDrops: [],
            userDrop: null,
            peepedDropId: null,
            pebbleMoments: [],
            hasCompletedPebbleStack: false,
            seenMomentIds: [],
            seenMomentIdsByUser: {},
            isProfileOpen: false,
            isCampusPassOpen: false,
            isAuthenticated: false,
            campusId: 'parul.edu',
            currentUserId: 'user-alex',
            accountStatus: 'active',
            standingRisk: { isAtRisk: false, reason: null },
            underReviewPosts: [],
            blockedUsers: [],
            hiddenPostIds: [],
            friendships: [],
            notifications: [],
            seenRequestIds: [],
            pendingPushAction: null,
            inAppToast: null,
            userProfile: {
                name: 'Alex Rivera',
                username: 'alexrivera',
                discriminator: '4821',
                bioTagline: 'Designer & maker',
                department: "Design & CS '26",
                avatarTag: "that's me",
                avatarUri: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
                anthem: null,
                socialLinks: [],
                placedEmojis: [],
                themeId: 'parchment',
            },

            setIsCampusPassOpen: (open: boolean) => set({ isCampusPassOpen: open }),
            setPendingPushAction: (action) => set({ pendingPushAction: action }),
            setInAppToast: (toast) => set({ inAppToast: toast }),
            showInAppToastFromPush: (toast, rawNotifId) => {
                const dedupeId = rawNotifId || toast.id;
                if (dedupeId && knownToastNotifIds.has(dedupeId)) return;
                if (dedupeId) knownToastNotifIds.add(dedupeId);
                set({ inAppToast: toast });
            },
            setAuthenticated: (auth: boolean, campusId?: string) => {
                const prevCampus = normalizeCampusId(get().campusId);
                const nextCampus = normalizeCampusId(campusId || prevCampus);
                const campusChanged = prevCampus !== nextCampus;
                setActiveCampusId(nextCampus);
                if (campusChanged) {
                    clearCampusCaches();
                }
                set((state) => ({
                    isAuthenticated: auth,
                    campusId: nextCampus,
                        ...(campusChanged
                        ? {
                              vaultDrops: [],
                              pebbleMoments: [],
                              userDrop: null,
                              hasDroppedToday: false,
                              hasCompletedPebbleStack: false,
                              blockedUsers: [],
                              hiddenPostIds: [],
                              accountStatus: 'active' as AccountStatus,
                                      standingRisk: { isAtRisk: false, reason: null },
                    underReviewPosts: [],
                          }
                        : {}),
                }));
            },
            setAccountStatus: (accountStatus: AccountStatus) => set({ accountStatus }),
            blockUser: async (target) => {
                const blockerId = get().currentUserId;
                const optimistic: BlockedUserEntry = {
                    id: `blk_${blockerId}_${target.blockedId}`,
                    blockedId: target.blockedId,
                    blockedHandle: (target.blockedHandle || '').replace(/^@/, '').toLowerCase().trim(),
                    blockedName: target.blockedName || target.blockedHandle || 'Student',
                    blockedAvatar: target.blockedAvatar || '',
                    createdAt: new Date().toISOString(),
                };
                set((state) => ({
                    blockedUsers: [
                        optimistic,
                        ...state.blockedUsers.filter(
                            (b) => b.blockedId !== target.blockedId &&
                                   (!optimistic.blockedHandle || b.blockedHandle !== optimistic.blockedHandle)
                        ),
                    ],
                }));
                const saved = await blockCampusUser(blockerId, target);
                if (saved) {
                    set((state) => ({
                        blockedUsers: [
                            saved,
                            ...state.blockedUsers.filter((b) => b.blockedId !== saved.blockedId),
                        ],
                    }));
                }
            },
            unblockUser: async (blockedId: string) => {
                const blockerId = get().currentUserId;
                set((state) => ({
                    blockedUsers: state.blockedUsers.filter((b) => b.blockedId !== blockedId),
                }));
                await unblockCampusUser(blockerId, blockedId);
            },
            hideReportedPost: (postId: string) =>
                set((state) => ({
                    hiddenPostIds: state.hiddenPostIds.includes(postId)
                        ? state.hiddenPostIds
                        : [...state.hiddenPostIds, postId],
                })),
            refreshFriendships: async () => {
                const uid = get().currentUserId;
                const handle = get().userProfile?.username;
                if (!uid && !handle) return;
                if (toastTrackerUserId !== uid) resetToastTrackers(uid);
                const rows = await fetchCampusFriendships(uid, handle);
                if (get().currentUserId !== uid) return;

                const me = (uid || '').toLowerCase().trim();
                const myHandle = (handle || '').replace(/^@/, '').toLowerCase().trim();
                const incoming = rows.filter((f) => {
                    if (f.status !== 'pending') return false;
                    const addrId = (f.addresseeId || '').toLowerCase().trim();
                    const addrH = (f.addresseeHandle || '').replace(/^@/, '').toLowerCase().trim();
                    return (me && addrId === me) || (myHandle && addrH === myHandle);
                });

                if (!hasSeededRequests) {
                    incoming.forEach((r) => knownToastRequestIds.add(r.id));
                    hasSeededRequests = true;
                } else {
                    const newest = incoming.find((r) => !knownToastRequestIds.has(r.id));
                    incoming.forEach((r) => knownToastRequestIds.add(r.id));
                    if (newest) {
                        set({
                            inAppToast: {
                                id: `req-${newest.id}-${Date.now()}`,
                                type: 'friend_request',
                                actorName: newest.requesterName || 'Someone',
                                actorAvatar: newest.requesterAvatar,
                                actorId: newest.requesterId,
                                message: 'sent you a friend request',
                            },
                        });
                    }
                }
                set({ friendships: rows });
            },
            sendFriendRequestTo: async (target) => {
                const state = get();
                const uid = state.currentUserId;
                if (!uid || !target.id || uid === target.id) return;
                const rec = await sendFriendRequest({
                    requester: {
                        id: uid,
                        handle: state.userProfile.username,
                        name: state.userProfile.name,
                        avatar: state.userProfile.avatarUri,
                        department: state.userProfile.department,
                    },
                    addressee: target,
                });
                if (rec) {
                    set((s) => ({
                        friendships: [rec, ...s.friendships.filter((f) => f.id !== rec.id)],
                    }));
                }
            },
            acceptFriendRequestById: async (friendshipId) => {
                set((s) => ({
                    friendships: s.friendships.map((f) =>
                        f.id === friendshipId ? { ...f, status: 'accepted' as const } : f
                    ),
                }));
                await acceptFriendRequest(friendshipId);
            },
            removeFriendshipById: async (friendshipId) => {
                const target = get().friendships.find((f) => f.id === friendshipId);
                const tReq = (target?.requesterId || '').toLowerCase().trim();
                const tAddr = (target?.addresseeId || '').toLowerCase().trim();
                set((s) => ({
                    friendships: s.friendships.filter((f) => {
                        if (f.id === friendshipId) return false;
                        if (tReq && tAddr) {
                            const fReq = (f.requesterId || '').toLowerCase().trim();
                            const fAddr = (f.addresseeId || '').toLowerCase().trim();
                            const samePair =
                                (fReq === tReq && fAddr === tAddr) ||
                                (fReq === tAddr && fAddr === tReq);
                            if (samePair) return false;
                        }
                        return true;
                    }),
                }));
                const ok = await removeFriendship(friendshipId, {
                    requesterId: target?.requesterId,
                    addresseeId: target?.addresseeId,
                });
                if (!ok) {
                    get().refreshFriendships().catch(() => {});
                }
            },
            refreshNotifications: async () => {
                const uid = get().currentUserId;
                const handle = get().userProfile?.username;
                if (!uid && !handle) return;
                if (toastTrackerUserId !== uid) resetToastTrackers(uid);
                const rows = await fetchCampusNotifications(uid, handle);
                if (get().currentUserId !== uid) return;

                if (!hasSeededNotifs) {
                    rows.forEach((n) => knownToastNotifIds.add(n.id));
                    hasSeededNotifs = true;
                } else {
                    const newest = rows.find((n) => !n.isRead && !knownToastNotifIds.has(n.id));
                    rows.forEach((n) => knownToastNotifIds.add(n.id));
                    if (newest) {
                        set({
                            inAppToast: {
                                id: `notif-${newest.id}`,
                                type: newest.type,
                                actorName: newest.actorName || 'Someone',
                                actorAvatar: newest.actorAvatar,
                                actorId: newest.actorId,
                                targetId: newest.targetId,
                                previewUri: newest.targetPreviewUri,
                                message: newest.message,
                            },
                        });
                    }
                }
                set({ notifications: rows });
            },
            markAllNotificationsRead: async () => {
                const uid = get().currentUserId;
                if (!uid) return;
                const me = uid.toLowerCase().trim();
                const myHandle = (get().userProfile?.username || '').replace(/^@/, '').toLowerCase().trim();
                const currentIncomingIds = (get().friendships || [])
                    .filter((f) => {
                        if (f.status !== 'pending') return false;
                        const addrId = (f.addresseeId || '').toLowerCase().trim();
                        const addrH = (f.addresseeHandle || '').replace(/^@/, '').toLowerCase().trim();
                        return (me && addrId === me) || (myHandle && addrH === myHandle);
                    })
                    .map((f) => f.id);
                set((s) => ({
                    notifications: s.notifications.map((n) => (n.isRead ? n : { ...n, isRead: true })),
                    seenRequestIds: Array.from(new Set([...(s.seenRequestIds || []), ...currentIncomingIds])),
                }));
                await markCampusNotificationsRead(uid);
            },
            refreshSafetyState: async () => {
                const uid = get().currentUserId;
                if (!uid) return;
                const [blocks, status, reportedIds, risk, underReview] = await Promise.all([
                    fetchUserBlocks(uid),
                    fetchMyAccountStatus(uid),
                    fetchMyReportedPostIds(uid),
                    fetchMyStandingRisk(uid),
                    fetchMyUnderReviewPosts(uid),
                ]);
                set((state) => ({
                    blockedUsers: blocks,
                    accountStatus: status,
                    standingRisk: risk,
                    underReviewPosts: underReview,
                    hiddenPostIds: Array.from(new Set([...state.hiddenPostIds, ...reportedIds])),
                }));
            },
            signOut: async () => {
                await signOutCampusAccount();
                clearCampusCaches();
                set({
                    isAuthenticated: false,
                    isProfileOpen: false,
                    isCampusPassOpen: false,
                    vaultDrops: [],
                    pebbleMoments: [],
                    userDrop: null,
                    hasDroppedToday: false,
                    hasCompletedPebbleStack: false,
                    blockedUsers: [],
                    hiddenPostIds: [],
                    friendships: [],
                    notifications: [],
                    accountStatus: 'active',
                    standingRisk: { isAtRisk: false, reason: null },
                    underReviewPosts: [],
                });
            },
            deleteAccount: async () => {
                const uid = get().currentUserId;
                const res = await deleteCampusAccount(uid);
                if (!res.success) return res;
                clearCampusCaches();
                set({
                    isAuthenticated: false,
                    isProfileOpen: false,
                    isCampusPassOpen: false,
                    vaultDrops: [],
                    pebbleMoments: [],
                    userDrop: null,
                    hasDroppedToday: false,
                    hasCompletedPebbleStack: false,
                    blockedUsers: [],
                    hiddenPostIds: [],
                    friendships: [],
                    notifications: [],
                    accountStatus: 'active',
                    standingRisk: { isAtRisk: false, reason: null },
                    underReviewPosts: [],
                });
                return { success: true };
            },
            setCurrentUser: (profile: UserProfileData, profileId?: string) => {
                const userId = profileId || `user-${profile.username.replace(/^@/, '').toLowerCase().trim()}`;
                const cleanNewUsername = (profile.username || '').replace(/^@/, '').toLowerCase().trim();
                const isMomentMine = (m: any) => {
                    const mId = (m.authorId || '').toLowerCase().trim();
                    const mHandle = (m.authorHandle || '').replace(/^@/, '').toLowerCase().trim();
                    if (mId && mId === userId.toLowerCase()) return true;
                    if (cleanNewUsername && mHandle === cleanNewUsername) return true;
                    return false;
                };
                set((state) => {
                    const updatedByUser = {
                        ...(state.seenMomentIdsByUser || {}),
                        [state.currentUserId]: state.seenMomentIds,
                    };
                    const nextSeen = updatedByUser[userId] || [];
                    const allSeen =
                        state.pebbleMoments.length > 0 &&
                        state.pebbleMoments.every((m) => nextSeen.includes(m.id));
                    const switchedUser = state.currentUserId !== userId;
                    return {
                        currentUserId: userId,
                        userProfile: profile,
                        isAuthenticated: true,
                        hasDroppedToday: false,
                        userDrop: null,
                        isCampusPassOpen: false,
                        seenMomentIds: nextSeen,
                        seenMomentIdsByUser: updatedByUser,
                        hasCompletedPebbleStack: allSeen,
                        ...(switchedUser
                            ? {
                                  hiddenPostIds: [],
                                  blockedUsers: [],
                                  accountStatus: 'active' as AccountStatus,
                                      standingRisk: { isAtRisk: false, reason: null },
                    underReviewPosts: [],
                              }
                            : {}),
                        pebbleMoments: state.pebbleMoments.map((m) => ({
                            ...m,
                            isUserPinned: isMomentMine(m),
                        })),
                        vaultDrops: state.vaultDrops.filter((d) => {
                            const h = (d.authorHandle || '').replace(/^@/, '').toLowerCase().trim();
                            return h === cleanNewUsername || (cleanNewUsername === 'alexrivera' && (h === 'user-alex' || h === 'alex.rivera'));
                        }),
                    };
                });
                syncRemoteProfile(userId, profile).catch(() => {});
                get().initRemoteSync();
            },
            switchAccount: async (profileId: string) => {
                const remote = await fetchRemoteProfile(profileId);
                if (remote) {
                    const cleanNewUsername = (remote.username || '').replace(/^@/, '').toLowerCase().trim();
                    const isMomentMine = (m: any) => {
                        const mId = (m.authorId || '').toLowerCase().trim();
                        const mHandle = (m.authorHandle || '').replace(/^@/, '').toLowerCase().trim();
                        if (mId && mId === profileId.toLowerCase()) return true;
                        if (cleanNewUsername && mHandle === cleanNewUsername) return true;
                        return false;
                    };
                    set((state) => {
                        const updatedByUser = {
                            ...(state.seenMomentIdsByUser || {}),
                            [state.currentUserId]: state.seenMomentIds,
                        };
                        const nextSeen = updatedByUser[profileId] || [];
                        const allSeen =
                            state.pebbleMoments.length > 0 &&
                            state.pebbleMoments.every((m) => nextSeen.includes(m.id));
                        const switchedUser = state.currentUserId !== profileId;
                        return {
                            currentUserId: profileId,
                            userProfile: {
                                ...state.userProfile,
                                ...remote,
                            },
                            isAuthenticated: true,
                            hasDroppedToday: false,
                            userDrop: null,
                            isCampusPassOpen: false,
                            seenMomentIds: nextSeen,
                            seenMomentIdsByUser: updatedByUser,
                            hasCompletedPebbleStack: allSeen,
                            ...(switchedUser
                                ? {
                                      hiddenPostIds: [],
                                      blockedUsers: [],
                                      accountStatus: 'active' as AccountStatus,
                                      standingRisk: { isAtRisk: false, reason: null },
                    underReviewPosts: [],
                                  }
                                : {}),
                            pebbleMoments: state.pebbleMoments.map((m) => ({
                                ...m,
                                isUserPinned: isMomentMine(m),
                            })),
                            vaultDrops: state.vaultDrops.filter((d) => {
                                const h = (d.authorHandle || '').replace(/^@/, '').toLowerCase().trim();
                                return h === cleanNewUsername || (cleanNewUsername === 'alexrivera' && (h === 'user-alex' || h === 'alex.rivera'));
                            }),
                        };
                    });
                    get().initRemoteSync();
                }
            },

            setHasDroppedToday: (val: boolean) => set({ hasDroppedToday: val }),
            setHasCompletedPebbleStack: (val: boolean) => set({ hasCompletedPebbleStack: val }),
            markMomentSeen: (momentId: string) =>
                set((state) => {
                    if (!momentId) return state;
                    const alreadySeen = state.seenMomentIds.includes(momentId);
                    const nextSeen = alreadySeen ? state.seenMomentIds : [...state.seenMomentIds, momentId];
                    const allSeen =
                        state.pebbleMoments.length > 0 &&
                        state.pebbleMoments.every((m) => nextSeen.includes(m.id));
                    return {
                        seenMomentIds: nextSeen,
                        seenMomentIdsByUser: {
                            ...(state.seenMomentIdsByUser || {}),
                            [state.currentUserId]: nextSeen,
                        },
                        hasCompletedPebbleStack: allSeen,
                    };
                }),
            resetSeenMoments: () =>
                set((state) => ({
                    seenMomentIds: [],
                    seenMomentIdsByUser: {
                        ...(state.seenMomentIdsByUser || {}),
                        [state.currentUserId]: [],
                    },
                    hasCompletedPebbleStack: false,
                })),
            setIsProfileOpen: (open: boolean) => set({ isProfileOpen: open }),
            setUserProfile: (updates) =>
                set((state) => {
                    if (
                        state.accountStatus === 'restricted' ||
                        state.accountStatus === 'pending_review' ||
                        state.accountStatus === 'suspended'
                    ) {
                        return state;
                    }
                    const nextProfile = { ...state.userProfile, ...updates };
                    const currentId = state.currentUserId || 'user-alex';
                    syncRemoteProfile(currentId, nextProfile).catch(() => { });

                    // Instagram-style instant sync: only propagate to drops when name/handle/avatar actually changed
                    const newAvatar = nextProfile.avatarUri;
                    const newName = nextProfile.name;
                    const newHandle = nextProfile.username;
                    const newDept = nextProfile.department;

                    const identityChanged =
                        (updates.name !== undefined && updates.name !== state.userProfile.name) ||
                        (updates.username !== undefined && updates.username !== state.userProfile.username) ||
                        (updates.avatarUri !== undefined && updates.avatarUri !== state.userProfile.avatarUri);
                    const deptChanged =
                        updates.department !== undefined && updates.department !== state.userProfile.department;

                    if (!identityChanged && !deptChanged) {
                        return { userProfile: nextProfile };
                    }

                    if (identityChanged) {
                        updateRemoteProfileDrops(currentId, {
                            name: newName,
                            username: newHandle,
                            avatarUri: newAvatar,
                        }).catch(() => { });
                    }

                    const updatedMoments = state.pebbleMoments.map((m) => {
                        if (isCurrentUser(m) || (m.authorId && m.authorId === currentId)) {
                            return {
                                ...m,
                                authorId: currentId,
                                authorAvatar: newAvatar || m.authorAvatar,
                                authorName: newName || m.authorName,
                                authorHandle: newHandle || m.authorHandle,
                                authorClass: newDept || m.authorClass,
                            };
                        }
                        return m;
                    });

                    const updatedVaultDrops = state.vaultDrops.map((d) => {
                        if (isCurrentUser(d) || (d as any).authorId === currentId) {
                            return {
                                ...d,
                                authorAvatar: newAvatar || d.authorAvatar,
                                authorName: newName || d.authorName,
                                authorHandle: newHandle || d.authorHandle,
                            };
                        }
                        return d;
                    });

                    return {
                        userProfile: nextProfile,
                        pebbleMoments: updatedMoments,
                        vaultDrops: updatedVaultDrops,
                    };
                }),
            setUserAnthem: (song) =>
                set((state) => {
                    if (
                        state.accountStatus === 'restricted' ||
                        state.accountStatus === 'pending_review' ||
                        state.accountStatus === 'suspended'
                    ) {
                        return state;
                    }
                    const nextProfile = { ...state.userProfile, anthem: song };
                    const currentId = state.currentUserId || 'user-alex';
                    syncRemoteProfile(currentId, nextProfile).catch(() => { });
                    return { userProfile: nextProfile };
                }),
            initRemoteSync: async () => {
                try {
                    const activeCampus = normalizeCampusId(get().campusId);
                    setActiveCampusId(activeCampus);
                    const currentId = get().currentUserId || 'user-alex';
                    get().refreshSafetyState().catch(() => {});
                    get().refreshFriendships().catch(() => {});
                    get().refreshNotifications().catch(() => {});
                    const [remote, remoteDrops] = await Promise.all([
                        fetchRemoteProfile(currentId),
                        fetchRemotePebbleDrops(),
                    ]);
                    if (get().currentUserId !== currentId) return;
                    if (remote) {
                        set((state) => {
                            if (state.currentUserId !== currentId) return state;
                            const isRemoteMock = !remote.avatarUri || isMockAvatar(remote.avatarUri);
                            const isLocalCustom = Boolean(state.userProfile?.avatarUri && !isMockAvatar(state.userProfile.avatarUri));

                            const resolvedAvatar = (isLocalCustom && isRemoteMock)
                                ? state.userProfile.avatarUri
                                : (remote.avatarUri || state.userProfile.avatarUri);

                            const mergedProfile = {
                                ...state.userProfile,
                                ...remote,
                                avatarUri: resolvedAvatar,
                            };

                            if (isLocalCustom && isRemoteMock) {
                                syncRemoteProfile(currentId, { avatarUri: resolvedAvatar }).catch(() => {});
                            }

                            const updatedMoments = state.pebbleMoments.map((m) => {
                                if (isCurrentUser(m)) {
                                    return {
                                        ...m,
                                        authorAvatar: mergedProfile.avatarUri || m.authorAvatar,
                                        authorName: mergedProfile.name || m.authorName,
                                        authorHandle: mergedProfile.username || m.authorHandle,
                                    };
                                }
                                return m;
                            });
                            return {
                                userProfile: mergedProfile,
                                pebbleMoments: updatedMoments,
                            };
                        });
                    }
                    if (remoteDrops && remoteDrops.length > 0) {
                        set((state) => {
                            const now = Date.now();
                            const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
                            const syncedRemoteDrops = remoteDrops
                                .map((d) => {
                                    const isMine = isCurrentUser(d);
                                    if (isMine) {
                                        return {
                                            ...d,
                                            authorAvatar: d.authorAvatar || state.userProfile.avatarUri,
                                            authorName: d.authorName || state.userProfile.name,
                                            authorHandle: d.authorHandle || state.userProfile.username,
                                            authorClass: d.authorClass || state.userProfile.department,
                                            isUserPinned: true,
                                        };
                                    }
                                    return {
                                        ...d,
                                        isUserPinned: false,
                                    };
                                })
                                .filter((d) => {
                                    const created = d.createdAt ? Number(d.createdAt) : now;
                                    return (now - created) < TWENTY_FOUR_HOURS_MS;
                                });

                            const allSeen = syncedRemoteDrops.length > 0 && syncedRemoteDrops.every((m) => state.seenMomentIds.includes(m.id));
                            const today = new Date();
                            const hasActualDropToday = syncedRemoteDrops.some((d) => {
                                if (!isCurrentUser(d)) return false;
                                const dropDate = new Date(Number(d.createdAt) || d.createdAt);
                                return (
                                    dropDate.getFullYear() === today.getFullYear() &&
                                    dropDate.getMonth() === today.getMonth() &&
                                    dropDate.getDate() === today.getDate()
                                );
                            });
                            return {
                                pebbleMoments: syncedRemoteDrops,
                                hasCompletedPebbleStack: allSeen,
                                hasDroppedToday: hasActualDropToday,
                            };
                        });
                    }
                } catch (err) {
                    console.warn('initRemoteSync warning:', err);
                }
            },
            setPeepedDropId: (id: string | null) => set({ peepedDropId: id }),
            setPebbleMoments: (fnOrMoments) =>
                set((state) => ({
                    pebbleMoments:
                        typeof fnOrMoments === 'function' ? fnOrMoments(state.pebbleMoments) : fnOrMoments,
                })),
            addPebbleMoment: (moment) =>
                set((state) => ({
                    pebbleMoments: [moment, ...state.pebbleMoments.filter((m) => m.id !== moment.id)],
                    hasCompletedPebbleStack: false, // New drop arrived, un-complete stack
                    seenMomentIds: state.seenMomentIds.filter((id) => id !== moment.id),
                })),
            deletePebbleMoment: (momentId: string, mediaUri?: string) => {
                deleteRemotePebbleDrop(momentId, mediaUri).catch((err) => {
                    console.warn('deleteRemotePebbleDrop failed:', err);
                });
                set((state) => {
                    const nextPebbleMoments = state.pebbleMoments.filter(
                        (m) => m.id !== momentId && (!mediaUri || m.imageUri !== mediaUri)
                    );
                    const nextVaultDrops = state.vaultDrops.filter(
                        (d) => d.id !== momentId && (!mediaUri || d.mediaUri !== mediaUri)
                    );
                    const nextUserDrop = nextVaultDrops.find((d) => isCurrentUser(d)) || null;

                    const today = new Date();
                    const hasTodayDrop = nextPebbleMoments.some((m) => {
                        if (!isCurrentUser(m)) return false;
                        const d = new Date(Number(m.createdAt) || m.createdAt);
                        return (
                            d.getFullYear() === today.getFullYear() &&
                            d.getMonth() === today.getMonth() &&
                            d.getDate() === today.getDate()
                        );
                    });

                    return {
                        pebbleMoments: nextPebbleMoments,
                        vaultDrops: nextVaultDrops,
                        userDrop: nextUserDrop,
                        hasDroppedToday: hasTodayDrop,
                    };
                });
            },
            useFreePeep: (dropId: string) => {
                const { hasDroppedToday, peepedDropId } = get();
                if (hasDroppedToday || peepedDropId) {
                    return false;
                }
                set({ peepedDropId: dropId });
                return true;
            },

            setStreakCount: (val) =>
                set((state) => ({
                    streakCount: typeof val === 'function' ? val(state.streakCount) : val,
                })),

            setVaultDrops: (dropsOrFn) =>
                set((state) => ({
                    vaultDrops: typeof dropsOrFn === 'function' ? dropsOrFn(state.vaultDrops) : dropsOrFn,
                })),

            setUserDrop: (drop) => set({ userDrop: drop }),

            showStreakToast: (msg: string) => {
                set({ streakCelebration: msg });
                setTimeout(() => {
                    if (get().streakCelebration === msg) {
                        set({ streakCelebration: null });
                    }
                }, 3600);
            },

            clearStreakToast: () => set({ streakCelebration: null }),

            executeVaultDrop: ({
                mediaUri,
                videoUri,
                thumbnailUri,
                mediaType,
                audience = 'campus',
                caption,
                teaserHook,
                location,
                taggedFriends,
                clipStyle,
                isReplacement = false,
                unlockPrice = 0,
            }) => {
                const { hasDroppedToday, streakCount, vaultDrops, pebbleMoments } = get();
                // Guard: Only first drop of the day gets streaks and spark rewards
                const isFirstDrop = !hasDroppedToday && !isReplacement;

                const isVideo = mediaType === 'video' || Boolean(videoUri);
                const userProfile = get().userProfile;
                const currentId = get().currentUserId || 'user-alex';
                const existingPebbleIdx = pebbleMoments.findIndex(
                    (p) => isCurrentUser(p) || p.imageUri === mediaUri
                );
                const userPebble: PebbleMoment = {
                    id: `pebble-user-${Date.now()}`,
                    authorId: currentId,
                    authorHandle: userProfile.username,
                    authorName: userProfile.name,
                    authorAvatar: userProfile.avatarUri,
                    authorClass: userProfile.department,
                    imageUri: isVideo ? (thumbnailUri || mediaUri) : mediaUri,
                    audience,
                    videoUri: isVideo ? videoUri || mediaUri : undefined,
                    mediaType: isVideo ? 'video' : 'photo',
                    duration: isVideo ? 15 : undefined,
                    caption: caption || teaserHook || 'campus lately ✨',
                    location: location || '',
                    taggedFriends: taggedFriends && taggedFriends.length > 0 ? taggedFriends : undefined,
                    clipStyle: taggedFriends && taggedFriends.length > 0 ? (clipStyle || 'flower') : undefined,
                    createdAt: Date.now(),
                    timeAgo: 'now',
                    sparksCount: 1,
                    isUserPinned: true,
                };

                let nextPebbleMoments: PebbleMoment[];
                if (isReplacement) {
                    const existingIdx = pebbleMoments.findIndex(
                        (p) => p.imageUri === mediaUri || isCurrentUser(p)
                    );
                    if (existingIdx >= 0) {
                        nextPebbleMoments = [...pebbleMoments];
                        nextPebbleMoments[existingIdx] = userPebble;
                    } else {
                        nextPebbleMoments = [userPebble, ...pebbleMoments];
                    }
                } else {
                    // Additional moment: prepend and avoid exact mediaUri duplicates
                    nextPebbleMoments = [userPebble, ...pebbleMoments.filter((p) => p.imageUri !== mediaUri)];
                }

                const hasExistingUserDrop = vaultDrops.some((d) => isCurrentUser(d));
                let targetUserDrop: CampusVaultDrop;
                let nextDrops: CampusVaultDrop[];

                if (isReplacement && hasExistingUserDrop) {
                    // Explicit replacement drop
                    let updatedUserDrop: CampusVaultDrop | null = null;
                    nextDrops = vaultDrops.map((d) => {
                        if (isCurrentUser(d)) {
                            updatedUserDrop = {
                                ...d,
                                mediaUri,
                                thumbnailUri: thumbnailUri || mediaUri,
                                videoUri: isVideo ? videoUri || mediaUri : undefined,
                                mediaType,
                                aspectRatio: mediaType === 'video' ? '9:16' : '3:4',
                                teaserHook: caption || teaserHook || d.teaserHook,
                                location: location || d.location || '',
                                createdAt: Date.now(),
                            };
                            return updatedUserDrop;
                        }
                        return d;
                    });
                    targetUserDrop =
                        updatedUserDrop || {
                            id: `vault-user-${Date.now()}`,
                            authorId: currentId,
                            authorHandle: '@' + userProfile.username,
                            authorName: userProfile.name,
                            authorAvatar: userProfile.avatarUri,
                            authorClass: userProfile.department,
                            teaserHook: caption || teaserHook || 'Campus lately ✨',
                            location: location || '',
                            mediaUri,
                            thumbnailUri: thumbnailUri || mediaUri,
                            videoUri: isVideo ? videoUri || mediaUri : undefined,
                            mediaType,
                            aspectRatio: mediaType === 'video' ? '9:16' : '3:4',
                            unlockPrice,
                            unlockCount: 1,
                            isFreshDrop: true,
                            isUserDrop: true,
                            createdAt: Date.now(),
                            expiresAt: Date.now() + 24 * 60 * 60 * 1000,
                            isUnlocked: true,
                        };
                } else {
                    // New or additional drop of the day: keep all user drops intact
                    targetUserDrop = {
                        id: `vault-user-${Date.now()}`,
                        authorId: currentId,
                        authorHandle: '@' + userProfile.username,
                        authorName: userProfile.name,
                        authorAvatar: userProfile.avatarUri,
                        authorClass: userProfile.department,
                        teaserHook: caption || teaserHook || 'Campus lately ✨',
                        location: location || '',
                        mediaUri,
                        thumbnailUri: thumbnailUri || mediaUri,
                        videoUri: isVideo ? videoUri || mediaUri : undefined,
                        mediaType,
                        aspectRatio: mediaType === 'video' ? '9:16' : '3:4',
                        unlockPrice,
                        unlockCount: 1,
                        isFreshDrop: true,
                        isUserDrop: true,
                        createdAt: Date.now(),
                        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
                        isUnlocked: true,
                    };
                    nextDrops = [targetUserDrop, ...vaultDrops.map((d) => ({ ...d, isFreshDrop: false }))];
                }

                // Background upload to Supabase Storage bucket 'sparks-media'
                const rawUri = isVideo ? (videoUri || mediaUri) : mediaUri;
                const rawThumb = thumbnailUri && !isVideoUrl(thumbnailUri) ? thumbnailUri : undefined;
                const needsCloudUpload = Boolean(
                    rawUri &&
                    (rawUri.startsWith('file://') || rawUri.startsWith('content://') || rawUri.startsWith('blob:'))
                );

                if (!needsCloudUpload) {
                    saveRemotePebbleDrop(userPebble).catch(() => { });
                } else if (rawUri) {
                    uploadMediaToSupabase(rawUri, 'vault').then(async (cloudUrl) => {
                        if (cloudUrl) {
                            let cloudThumbUrl: string | undefined = undefined;
                            if (isVideo) {
                                try {
                                    const thumbToUpload = rawThumb || await generateOptimizedThumbnail(rawUri);
                                    if (thumbToUpload) {
                                        cloudThumbUrl = (await uploadMediaToSupabase(thumbToUpload, 'vault')) || undefined;
                                    }
                                } catch {}
                            }

                            const cloudPebble: PebbleMoment = {
                                ...userPebble,
                                imageUri: cloudUrl,
                                thumbnailUri: cloudThumbUrl || (isVideo ? undefined : cloudUrl),
                                videoUri: isVideo ? cloudUrl : undefined,
                            };
                            saveRemotePebbleDrop(cloudPebble).catch(() => { });

                            // Also update local store with permanent cloud link
                            set((state) => ({
                                pebbleMoments: state.pebbleMoments.map((m) =>
                                    m.id === userPebble.id
                                        ? { ...m, imageUri: cloudUrl, thumbnailUri: cloudThumbUrl || m.thumbnailUri, videoUri: isVideo ? cloudUrl : undefined }
                                        : m
                                ),
                                vaultDrops: state.vaultDrops.map((d) =>
                                    d.id === targetUserDrop.id
                                        ? { ...d, mediaUri: cloudUrl, thumbnailUri: cloudThumbUrl || (isVideo ? undefined : cloudUrl), videoUri: isVideo ? cloudUrl : undefined }
                                        : d
                                ),
                                userDrop: state.userDrop && state.userDrop.id === targetUserDrop.id
                                    ? { ...state.userDrop, mediaUri: cloudUrl, thumbnailUri: cloudThumbUrl || (isVideo ? undefined : cloudUrl), videoUri: isVideo ? cloudUrl : undefined }
                                    : state.userDrop,
                            }));
                        }
                    }).catch((err) => console.warn('Background pebble drop upload error:', err));
                }

                if (!isFirstDrop) {
                    const dropToast = '✨ Drop live on deck';
                    set({
                        vaultDrops: nextDrops,
                        userDrop: targetUserDrop,
                        pebbleMoments: nextPebbleMoments,
                        hasCompletedPebbleStack: false,
                        hasDroppedToday: true,
                        streakCelebration: dropToast,
                    });

                    setTimeout(() => {
                        if (get().streakCelebration === dropToast) {
                            set({ streakCelebration: null });
                        }
                    }, 2500);

                    return { isFirstDrop: false, drop: targetUserDrop };
                }

                // ----------------------------------------------------
                // FIRST DROP OF THE DAY: Award +1 streak
                // ----------------------------------------------------
                const nextStreak = streakCount + 1;
                const toastMsg = `🔥 Day ${nextStreak} streak`;

                set({
                    vaultDrops: nextDrops,
                    userDrop: targetUserDrop,
                    pebbleMoments: nextPebbleMoments,
                    hasCompletedPebbleStack: false,
                    hasDroppedToday: true,
                    streakCount: nextStreak,
                    streakCelebration: toastMsg,
                });

                setTimeout(() => {
                    if (get().streakCelebration === toastMsg) {
                        set({ streakCelebration: null });
                    }
                }, 2800);

                return { isFirstDrop: true, drop: targetUserDrop };
            },
        }),
        {
            name: 'sparks-vault-storage',
            storage: createJSONStorage(() => safeStorage),
            partialize: (state) => ({
                isAuthenticated: state.isAuthenticated,
                campusId: state.campusId,
                currentUserId: state.currentUserId,
                userProfile: state.userProfile,
                streakCount: state.streakCount,
                vaultDrops: state.vaultDrops,
                pebbleMoments: state.pebbleMoments,
                hasDroppedToday: state.hasDroppedToday,
                hasCompletedPebbleStack: state.hasCompletedPebbleStack,
                seenMomentIds: state.seenMomentIds,
                seenMomentIdsByUser: state.seenMomentIdsByUser,
                seenRequestIds: state.seenRequestIds,
                friendships: state.friendships,
                notifications: state.notifications,
                blockedUsers: state.blockedUsers,
                hiddenPostIds: state.hiddenPostIds,
                accountStatus: state.accountStatus,
            }),
            onRehydrateStorage: () => (state) => {
                if (state?.campusId) {
                    const normalized = normalizeCampusId(state.campusId);
                    setActiveCampusId(normalized);
                    if (normalized !== state.campusId) {
                        state.campusId = normalized;
                    }
                }
                if (state?.isAuthenticated) {
                    setTimeout(() => {
                        useVaultStore.getState().initRemoteSync().catch(() => {});
                    }, 0);
                }
            },
        }
    )
);

registerVaultStore(useVaultStore);
if (typeof globalThis !== 'undefined') {
    (globalThis as any).__vaultStore = useVaultStore;
}

