import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Animated, AppState, BackHandler, Easing, LogBox, View, Text, Platform, Linking } from 'react-native';
import { useFonts } from 'expo-font';
import { Syne_800ExtraBold } from '@expo-google-fonts/syne';
import { PermanentMarker_400Regular } from '@expo-google-fonts/permanent-marker';
import { Caveat_700Bold } from '@expo-google-fonts/caveat';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaInsetsContext, SafeAreaProvider } from 'react-native-safe-area-context';

import { CampusPebbleDeck } from './src/components/pebble/CampusPebbleDeck';
import { StampBookScreen } from './src/screens/StampBookScreen';
import { QuadFeedScreen, FilmRollItem, MOCK_FILM_ROLLS, CanvasItem, INITIAL_CANVAS_ITEMS } from './src/screens/QuadFeedScreen';
import { SnapUploadModal } from './src/components/quad/SnapUploadModal';
import { ProfileModal } from './src/components/profile/ProfileModal';
import { CampusPassModal } from './src/components/auth/CampusPassModal';
import { AuthScreen } from './src/components/auth/AuthScreen';
import { WelcomeDeskSetupScreen } from './src/components/auth/WelcomeDeskSetupScreen';
import { RestrictedAppealScreen } from './src/components/safety/RestrictedAppealScreen';
import { CampusMembersDrawer } from './src/components/safety/CampusMembersDrawer';
import { InAppActivityToast } from './src/components/safety/InAppActivityToast';
import { NotificationPermissionModal } from './src/components/safety/NotificationPermissionModal';
import { AppErrorBoundary } from './src/components/common/AppErrorBoundary';
import { MicroHintPill } from './src/components/common/MicroHintPill';
import { useOneTimeHint, hasSeenHint } from './src/utils/onboardingHints';
import { FloatingNavBar, NavTabKey } from './src/components/navigation/FloatingNavBar';
import { QuadPost } from './src/types/quad';
import { CampusVaultDrop } from './src/types/vault';
import { INITIAL_QUAD_POSTS } from './src/data/mockQuadData';
import { useVaultStore } from './src/store/vaultStore';
import { StudentProfileData, getStudentProfile, isCurrentUser } from './src/data/mockStudentProfiles';
import { safeHaptics } from './src/utils/haptics';
import { saveRemoteQuadSnap, notifyFriendsOfQuadDrop, fetchRemoteQuadSnaps, subscribeQuadScrapbook, subscribeToMyAccountStatus, subscribeToCampusSuspensionChanges, subscribeCampusFriendships, subscribeCampusNotifications, saveExpoPushToken, uploadMediaToSupabase, fetchRemoteProfile, PEER_PROFILE_CACHE } from './src/services/backendService';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as Updates from 'expo-updates';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import * as FileSystem from 'expo-file-system/legacy';

const NOTIF_PROMPT_FLAG_FILE = 'blep_notif_soft_prompt_dismissed_v1.txt';

SplashScreen.preventAutoHideAsync().catch(() => {});

if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: false,
        shouldPlaySound: false,
        shouldSetBadge: true,
        shouldShowBanner: false,
        shouldShowList: false,
      }),
    });
  } catch {}
}

// Suppress Expo Web floating devtools button and load bespoke editorial typography
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  // 1. Load high-character fonts: Syne (Display) & Plus Jakarta Sans (Body)
  const fontLinkId = 'bespoke-editorial-fonts';
  if (!document.getElementById(fontLinkId)) {
    const fontLink = document.createElement('link');
    fontLink.id = fontLinkId;
    fontLink.rel = 'stylesheet';
    fontLink.href =
      'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Permanent+Marker&family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,600&family=Syne:wght@700;800&display=swap';
    document.head.appendChild(fontLink);
  }

  // 2. Comprehensive CSS suppression for Expo dev menu & tools button
  const styleId = 'suppress-expo-dev-tools';
  if (!document.getElementById(styleId)) {
    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.innerHTML = `
      body, #root {
        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      #expo-dev-menu-root,
      #expo-dev-menu,
      [data-expo-dev-menu],
      [aria-label*="Tools" i],
      [aria-label*="Dev" i],
      button[title*="Tools" i],
      div[style*="z-index: 1000000"],
      div[style*="z-index: 999999"],
      div[style*="z-index: 2147483647"],
      body > div:not(#root):not([data-overlay-container]) {
        display: none !important;
        opacity: 0 !important;
        pointer-events: none !important;
        visibility: hidden !important;
      }
    `;
    document.head.appendChild(styleEl);
  }

  // 3. Active DOM purge to kill any dynamically appended Tools floating button
  if (typeof window !== 'undefined') {
    const purgeToolsBtn = () => {
      document.querySelectorAll('button, div, [role="button"]').forEach((el) => {
        const text = ((el as HTMLElement).innerText || el.textContent || '').trim().toLowerCase();
        const aria = (el.getAttribute('aria-label') || '').toLowerCase();
        const title = (el.getAttribute('title') || '').toLowerCase();
        if (
          text === 'tools' ||
          aria === 'tools' ||
          title === 'tools' ||
          el.id === 'expo-dev-menu-root' ||
          el.hasAttribute('data-expo-dev-menu')
        ) {
          (el as HTMLElement).style.setProperty('display', 'none', 'important');
          (el as HTMLElement).style.setProperty('opacity', '0', 'important');
          (el as HTMLElement).style.setProperty('pointer-events', 'none', 'important');
          el.remove?.();
        }
      });
    };
    purgeToolsBtn();
    setInterval(purgeToolsBtn, 600);
  }
}

// Ignore non-fatal warnings
LogBox.ignoreLogs([
  'Cannot connect to Expo CLI',
  'SafeAreaView has been deprecated',
  'Ended a touch event which was not counted in `trackedTouchCount`',
  'Cannot record touch end without a touch start',
]);

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Syne_800ExtraBold,
    PermanentMarker_400Regular,
    Caveat_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  const [activeTab, setActiveTab] = useState<NavTabKey>('deck');
  const [otaBannerState, setOtaBannerState] = useState<'idle' | 'downloading' | 'ready'>('idle');

  // Quad Snaps & Film Rolls Feed State
  const [boardItems, setBoardItems] = useState<CanvasItem[]>(INITIAL_CANVAS_ITEMS);
  const [quadPosts, setQuadPosts] = useState<QuadPost[]>(INITIAL_QUAD_POSTS);
  const [filmRolls, setFilmRolls] = useState<FilmRollItem[]>(MOCK_FILM_ROLLS);
  const [freshDropId, setFreshDropId] = useState<string | null>(null);

  // The Campus Vault 24h Drops & User Unlocked Vaults State (Synced via useVaultStore)
  const hasDroppedVaultToday = useVaultStore((state) => state.hasDroppedToday);
  const vaultDrops = useVaultStore((state) => state.vaultDrops);
  const streakCelebration = useVaultStore((state) => state.streakCelebration);
  const streakCount = useVaultStore((state) => state.streakCount);
  const executeVaultDrop = useVaultStore((state) => state.executeVaultDrop);
  const currentUserId = useVaultStore((state) => state.currentUserId);
  const userProfile = useVaultStore((state) => state.userProfile);
  const inAppToast = useVaultStore((state) => state.inAppToast);
  const setInAppToast = useVaultStore((state) => state.setInAppToast);

  const currentUser = React.useMemo(() => {
    const rawId = currentUserId || `user-${(userProfile.username || 'alexrivera').replace(/^@/, '').toLowerCase().trim()}`;
    return {
      id: rawId,
      name: userProfile.name,
      handle: '@' + userProfile.username,
      avatar: userProfile.avatarUri,
    };
  }, [currentUserId, userProfile.name, userProfile.username, userProfile.avatarUri]);

  // Keep owned board items and posts in sync whenever user updates their profile picture or name
  useEffect(() => {
    if (!userProfile.avatarUri && !userProfile.name) return;
    setBoardItems((prev) => {
      let changed = false;
      const updated = prev.map((item) => {
        if (
          isCurrentUser(item) ||
          (item.authorId && item.authorId === currentUserId) ||
          (!item.authorId && item.authorName?.trim().toLowerCase() === userProfile.name.trim().toLowerCase())
        ) {
          const nextAvatar = userProfile.avatarUri || item.authorAvatar;
          const nextName = userProfile.name || item.authorName;
          if (item.authorAvatar !== nextAvatar || item.authorName !== nextName) {
            changed = true;
            return {
              ...item,
              authorId: currentUserId,
              authorAvatar: nextAvatar,
              authorName: nextName,
            };
          }
        }
        return item;
      });
      return changed ? updated : prev;
    });

    setQuadPosts((prev) => {
      let changed = false;
      const updated = prev.map((p) => {
        if (
          isCurrentUser(p) ||
          ((p as any).authorId && (p as any).authorId === currentUserId) ||
          (!(p as any).authorId && (
            p.authorName?.trim().toLowerCase() === userProfile.name.trim().toLowerCase() ||
            p.author?.trim().toLowerCase() === userProfile.name.trim().toLowerCase()
          ))
        ) {
          const nextAvatar = userProfile.avatarUri || p.authorAvatar || p.avatar || '';
          const nextName = userProfile.name || p.authorName || p.author || 'Campus Student';
          if (p.authorAvatar !== nextAvatar || p.author !== nextName || p.authorName !== nextName) {
            changed = true;
            return {
              ...p,
              author: nextName,
              authorName: nextName,
              authorAvatar: nextAvatar,
              avatar: nextAvatar,
            };
          }
        }
        return p;
      });
      return changed ? updated : prev;
    });
  }, [userProfile.avatarUri, userProfile.name, userProfile.username, currentUserId]);

  const [unlockedVaults, setUnlockedVaults] = useState<string[]>([]);

  // Modals state
  const [isSnapModalOpen, setIsSnapModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [viewingProfileData, setViewingProfileData] = useState<StudentProfileData | null>(null);
  const [isMembersDrawerOpen, setIsMembersDrawerOpen] = useState(false);
  const isCampusPassOpen = useVaultStore((state) => state.isCampusPassOpen);
  const [mountedTabs, setMountedTabs] = useState<{ deck: boolean; feed: boolean; inbox: boolean }>({
    deck: true,
    feed: false,
    inbox: false,
  });

  useEffect(() => {
    if (activeTab === 'feed' || activeTab === 'inbox' || activeTab === 'deck') {
      setMountedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
    }
  }, [activeTab]);

  const tabOpacity = useRef(new Animated.Value(1)).current;
  const activeTabRef = useRef<NavTabKey>(activeTab);
  activeTabRef.current = activeTab;

  useEffect(() => {
    tabOpacity.setValue(0.88);
    Animated.timing(tabOpacity, {
      toValue: 1,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [activeTab, tabOpacity]);

  const dismissEdgeClassmatesHintRef = useRef<() => void>(() => {});
  const rightEdgeGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX(-10)
        .failOffsetY([-36, 36])
        .onEnd((e) => {
          if (e.translationX < -22 || e.velocityX < -200) {
            dismissEdgeClassmatesHintRef.current();
            setIsMembersDrawerOpen(true);
          }
        }),
    []
  );

  const leftEdgeGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX(10)
        .failOffsetY([-36, 36])
        .onEnd((e) => {
          if (e.translationX > 22 || e.velocityX > 200) {
            const cur = activeTabRef.current;
            if (cur === 'inbox') setActiveTab('feed');
            else if (cur === 'feed') setActiveTab('deck');
          }
        }),
    []
  );

  const dismissNavSwipeHintRef = useRef<() => void>(() => {});
  const handleNavSwipe = useCallback((direction: 'left' | 'right') => {
    dismissNavSwipeHintRef.current();
    const cur = activeTabRef.current;
    if (direction === 'left') {
      // Swipe left (←): Pebble -> Scrapbook -> Campus Diary -> Profile
      if (cur === 'deck') {
        safeHaptics.impactLight();
        setActiveTab('feed');
      } else if (cur === 'feed') {
        safeHaptics.impactLight();
        setActiveTab('inbox');
      } else if (cur === 'inbox') {
        safeHaptics.impactLight();
        setViewingProfileData(null);
        setIsProfileModalOpen(true);
      }
    } else {
      // Swipe right (→): Campus Diary -> Scrapbook -> Pebble
      if (cur === 'inbox') {
        safeHaptics.impactLight();
        setActiveTab('feed');
      } else if (cur === 'feed') {
        safeHaptics.impactLight();
        setActiveTab('deck');
      }
    }
  }, []);

  const thumbZoneGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-10, 10])
        .failOffsetY([-36, 36])
        .onEnd((e) => {
          if (e.translationX < -20 || e.velocityX < -200) {
            handleNavSwipe('left');
          } else if (e.translationX > 20 || e.velocityX > 200) {
            handleNavSwipe('right');
          }
        }),
    [handleNavSwipe]
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isMembersDrawerOpen) {
        setIsMembersDrawerOpen(false);
        return true;
      }
      if (isProfileModalOpen) {
        setIsProfileModalOpen(false);
        setViewingProfileData(null);
        return true;
      }
      if (isSnapModalOpen) {
        setIsSnapModalOpen(false);
        return true;
      }
      if (isCampusPassOpen) {
        setIsCampusPassOpen(false);
        return true;
      }
      if (activeTab !== 'deck') {
        setActiveTab('deck');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isMembersDrawerOpen, isProfileModalOpen, isSnapModalOpen, isCampusPassOpen, activeTab]);
  const setIsCampusPassOpen = useVaultStore((state) => state.setIsCampusPassOpen);
  const isAuthenticated = useVaultStore((state) => state.isAuthenticated);
  const accountStatus = useVaultStore((state) => state.accountStatus);
  const setAccountStatus = useVaultStore((state) => state.setAccountStatus);
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);
  const [enablingNotifs, setEnablingNotifs] = useState(false);
  const [showWelcomeSetup, setShowWelcomeSetup] = useState(false);

  const hintsEligible =
    isAuthenticated &&
    !showWelcomeSetup &&
    !isProfileModalOpen &&
    !isMembersDrawerOpen &&
    !isSnapModalOpen &&
    !showNotifPrompt &&
    accountStatus !== 'restricted' &&
    accountStatus !== 'pending_review' &&
    accountStatus !== 'suspended';

  const [navSwipeHintDone, setNavSwipeHintDone] = useState(false);

  useEffect(() => {
    hasSeenHint('nav_swipe_v6').then((seen) => {
      if (seen) setNavSwipeHintDone(true);
    });
  }, []);

  const [showNavSwipeHint, dismissNavSwipeHint] = useOneTimeHint(
    'nav_swipe_v6',
    hintsEligible,
    { delayMs: 700, autoDismissMs: 5500 }
  );
  dismissNavSwipeHintRef.current = () => {
    dismissNavSwipeHint();
    setNavSwipeHintDone(true);
  };

  // Mark done after auto-dismiss too so edge hint shows cleanly AFTER (never flashing together)
  const prevNavHintVisibleRef = useRef(false);
  useEffect(() => {
    if (prevNavHintVisibleRef.current && !showNavSwipeHint) {
      setNavSwipeHintDone(true);
    }
    prevNavHintVisibleRef.current = showNavSwipeHint;
  }, [showNavSwipeHint]);

  const [showEdgeClassmatesHint, dismissEdgeClassmatesHint] = useOneTimeHint(
    'edge_classmates_v7',
    Boolean(hintsEligible && activeTab === 'deck' && navSwipeHintDone && !showNavSwipeHint),
    { delayMs: 650, autoDismissMs: 5500 }
  );
  dismissEdgeClassmatesHintRef.current = dismissEdgeClassmatesHint;

  const markNotifPromptDismissed = useCallback(async () => {
    try {
      if (FileSystem.documentDirectory) {
        await FileSystem.writeAsStringAsync(
          `${FileSystem.documentDirectory}${NOTIF_PROMPT_FLAG_FILE}`,
          '1'
        );
      }
    } catch {}
  }, []);

  const handleEnableNotifications = useCallback(async () => {
    if (!currentUserId || Platform.OS === 'web') {
      setShowNotifPrompt(false);
      return;
    }
    setEnablingNotifs(true);
    try {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status === 'granted') {
        const tokenRes = await Notifications.getExpoPushTokenAsync({
          projectId: '67f98a8e-e7e4-4191-94c6-c09943ae56f3',
        });
        if (tokenRes?.data) {
          await saveExpoPushToken(currentUserId, tokenRes.data);
        }
      }
      await markNotifPromptDismissed();
    } catch {
      await markNotifPromptDismissed();
    } finally {
      setEnablingNotifs(false);
      setShowNotifPrompt(false);
    }
  }, [currentUserId, markNotifPromptDismissed]);

  const handleDismissNotifPrompt = useCallback(async () => {
    setShowNotifPrompt(false);
    await markNotifPromptDismissed();
  }, [markNotifPromptDismissed]);

  // Pre-warm Scrapbook & Campus Diary right after initial render so every tab switch is 0ms instant
  useEffect(() => {
    if (!isAuthenticated) return;
    const t = setTimeout(() => {
      setMountedTabs({ deck: true, feed: true, inbox: true });
    }, 250);
    return () => clearTimeout(t);
  }, [isAuthenticated]);

  const mergeRemoteBoardItems = (remoteItems: CanvasItem[]) => {
    const initialIds = new Set(INITIAL_CANVAS_ITEMS.map((c) => c.id));
    setBoardItems((prev) => {
      const remoteIds = new Set(remoteItems.map((r) => r.id));
      const remoteMediaUris = new Set(remoteItems.map((r) => r.mediaUri).filter(Boolean));
      for (const r of remoteItems) {
        if (r.stackItems) {
          for (const s of r.stackItems) {
            if (s.mediaUri) remoteMediaUris.add(s.mediaUri);
          }
        }
      }
      // Keep built-in mock/sample canvas items unless overridden by remote, while dropping deleted user posts
      const keptMocks = INITIAL_CANVAS_ITEMS.filter(
        (m) => !remoteIds.has(m.id) && !remoteMediaUris.has(m.mediaUri)
      );
      const localUnsaved = prev.filter(
        (p) =>
          !initialIds.has(p.id) &&
          !remoteIds.has(p.id) &&
          !remoteMediaUris.has(p.mediaUri) &&
          !p.id.startsWith('unstacked-') &&
          !p.id.startsWith('user-post-') &&
          !p.id.startsWith('card-') &&
          !p.id.startsWith('bubble-')
      );
      return [...remoteItems, ...keptMocks, ...localUnsaved];
    });
  };

  // Background OTA update check with clear downloading / ready-to-restart status
  useEffect(() => {
    if (__DEV__ || Platform.OS === 'web') return;
    let isChecking = false;
    let hasReadyUpdate = false;
    const checkOta = async () => {
      if (isChecking || hasReadyUpdate || !Updates.isEnabled) return;
      isChecking = true;
      try {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable) {
          setOtaBannerState('downloading');
          const fetched = await Updates.fetchUpdateAsync();
          if (fetched.isNew) {
            hasReadyUpdate = true;
            setOtaBannerState('ready');
          } else {
            setOtaBannerState('idle');
          }
        }
      } catch {
        setOtaBannerState('idle');
      } finally {
        isChecking = false;
      }
    };
    checkOta();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkOta();
    });
    return () => sub.remove();
  }, []);

  // Live account status sync: Supabase Realtime + AppState foreground refresh
  useEffect(() => {
    if (!isAuthenticated || !currentUserId) return;
    useVaultStore.getState().refreshSafetyState().catch(() => { });
    useVaultStore.getState().refreshFriendships().catch(() => { });
    useVaultStore.getState().refreshNotifications().catch(() => { });

    let notifPromptTimer: ReturnType<typeof setTimeout> | null = null;
    if (Platform.OS !== 'web') {
      (async () => {
        try {
          if (Platform.OS === 'android') {
            await Notifications.setNotificationChannelAsync('default', {
              name: 'Campus Activity',
              importance: Notifications.AndroidImportance.HIGH,
              vibrationPattern: [0, 200, 150, 200],
              lightColor: '#6366F1',
            });
          }
          const { status: existingStatus, canAskAgain } = await Notifications.getPermissionsAsync();
          if (existingStatus === 'granted') {
            const tokenRes = await Notifications.getExpoPushTokenAsync({
              projectId: '67f98a8e-e7e4-4191-94c6-c09943ae56f3',
            });
            if (tokenRes?.data) {
              await saveExpoPushToken(currentUserId, tokenRes.data);
            }
          } else if (canAskAgain !== false) {
            let dismissed = false;
            if (FileSystem.documentDirectory) {
              try {
                const info = await FileSystem.getInfoAsync(
                  `${FileSystem.documentDirectory}${NOTIF_PROMPT_FLAG_FILE}`
                );
                dismissed = Boolean(info.exists);
              } catch {}
            }
            if (!dismissed && !showWelcomeSetup) {
              notifPromptTimer = setTimeout(() => {
                setShowNotifPrompt(true);
              }, 3500);
            }
          }
        } catch {}
      })();
    }
    fetchRemoteQuadSnaps()
      .then((remoteItems) => {
        if (remoteItems) mergeRemoteBoardItems(remoteItems);
      })
      .catch(() => { });

    const unsubStatus = subscribeToMyAccountStatus(currentUserId, (nextStatus) => {
      setAccountStatus(nextStatus);
      if (nextStatus === 'restricted' || nextStatus === 'pending_review' || nextStatus === 'suspended') {
        setIsProfileModalOpen(false);
        setIsSnapModalOpen(false);
        setIsCampusPassOpen(false);
      }
    });

    const unsubCampusStatus = subscribeToCampusSuspensionChanges(() => {
      fetchRemoteQuadSnaps()
        .then((remoteItems) => {
          mergeRemoteBoardItems(remoteItems || []);
        })
        .catch(() => { });
      useVaultStore.getState().initRemoteSync().catch(() => { });
    });

    const unsubFriends = subscribeCampusFriendships(currentUserId, () => {
      useVaultStore.getState().refreshFriendships().catch(() => { });
    });

    const unsubNotifs = subscribeCampusNotifications(currentUserId, () => {
      useVaultStore.getState().refreshNotifications().catch(() => { });
    });

    // When a push arrives while the app is open, immediately pop InAppActivityToast & refresh bell/crew state
    const notifRecSub =
      Platform.OS !== 'web'
        ? Notifications.addNotificationReceivedListener((notification) => {
            const data: any = notification?.request?.content?.data || {};
            const body = notification?.request?.content?.body || '';
            const notifType = data?.type as any;
            if (notifType) {
              const rawId = data?.notifId ? String(data.notifId) : '';
              useVaultStore.getState().showInAppToastFromPush(
                {
                  id: rawId ? `notif-${rawId}` : `push-${Date.now()}`,
                  type: notifType,
                  actorName: data?.actorName || 'Someone',
                  actorAvatar: data?.actorAvatar || undefined,
                  actorId: data?.actorId || undefined,
                  targetId: data?.targetId || undefined,
                  previewUri: data?.previewUri || undefined,
                  message: data?.message || body || 'sent an update',
                },
                rawId || undefined
              );
            }
            useVaultStore.getState().refreshNotifications().catch(() => { });
            useVaultStore.getState().refreshFriendships().catch(() => { });
            if (notifType === 'friend_drop' || notifType === 'pebble_reaction' || notifType === 'pebble_comment') {
              useVaultStore.getState().initRemoteSync().catch(() => { });
            }
          })
        : null;

    // Quiet 45s foreground fallback sync in case Android puts the Realtime WebSocket to sleep
    const fgSyncInterval = setInterval(() => {
      if (AppState.currentState === 'active') {
        useVaultStore.getState().refreshNotifications().catch(() => { });
        useVaultStore.getState().initRemoteSync().catch(() => { });
      }
    }, 45000);

    const appStateSub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        useVaultStore.getState().refreshSafetyState().catch(() => { });
        useVaultStore.getState().refreshFriendships().catch(() => { });
        useVaultStore.getState().refreshNotifications().catch(() => { });
        useVaultStore.getState().initRemoteSync().catch(() => { });
        fetchRemoteQuadSnaps()
          .then((remoteItems) => {
            if (remoteItems) mergeRemoteBoardItems(remoteItems);
          })
          .catch(() => { });
      }
    });

    return () => {
      if (notifPromptTimer) clearTimeout(notifPromptTimer);
      unsubStatus();
      unsubCampusStatus();
      unsubFriends();
      unsubNotifs();
      notifRecSub?.remove();
      clearInterval(fgSyncInterval);
      appStateSub.remove();
    };
  }, [isAuthenticated, currentUserId, setAccountStatus, setIsCampusPassOpen, showWelcomeSetup]);

  // Initial Supabase remote hydration & live real-time subscription
  useEffect(() => {
    if (useVaultStore.persist.hasHydrated()) {
      useVaultStore.getState().initRemoteSync();
    }

    fetchRemoteQuadSnaps()
      .then((remoteItems) => {
        if (remoteItems && remoteItems.length > 0) {
          setBoardItems((prev) => {
            const remoteIds = new Set(remoteItems.map((r) => r.id));
            const remoteMediaUris = new Set(remoteItems.map((r) => r.mediaUri).filter(Boolean));
            for (const r of remoteItems) {
              if (r.stackItems) {
                for (const s of r.stackItems) {
                  if (s.mediaUri) remoteMediaUris.add(s.mediaUri);
                }
              }
            }
            const localOnly = prev.filter(
              (p) => !remoteIds.has(p.id) &&
                !remoteMediaUris.has(p.mediaUri) &&
                !p.id.startsWith('unstacked-')
            );
            return [...remoteItems, ...localOnly];
          });
        }
      })
      .catch((err) => console.warn('Fetch quad items error:', err));

    const unsubScrapbook = subscribeQuadScrapbook(
      (newItem) => {
        setBoardItems((prev) => {
          if (prev.some((c) => c.id === newItem.id)) {
            return prev.map((c) => (c.id === newItem.id ? { ...c, ...newItem } : c));
          }
          return [newItem, ...prev];
        });
      },
      (updatedItem) => {
        setBoardItems((prev) => {
          let changed = false;
          const next = prev.map((c) => {
            if (c.id === updatedItem.id) {
              const nextAvatar = updatedItem.authorAvatar || c.authorAvatar;
              const nextName = updatedItem.authorName || c.authorName;
              const nextReactions = updatedItem.reactions || c.reactions;
              const nextSparks = updatedItem.sparksCount ?? c.sparksCount;
              if (
                c.x === updatedItem.x &&
                c.y === updatedItem.y &&
                c.scale === updatedItem.scale &&
                c.rotation === updatedItem.rotation &&
                c.caption === updatedItem.caption &&
                c.isPinned === updatedItem.isPinned &&
                c.bubbleText === updatedItem.bubbleText &&
                c.bubbleStyle === updatedItem.bubbleStyle &&
                c.bubbleColor === updatedItem.bubbleColor &&
                c.bubbleTextColor === updatedItem.bubbleTextColor &&
                c.bubbleFillMode === updatedItem.bubbleFillMode &&
                c.bubbleAlign === updatedItem.bubbleAlign &&
                c.bubbleFontSize === updatedItem.bubbleFontSize &&
                c.authorAvatar === nextAvatar &&
                c.authorName === nextName &&
                c.sparksCount === nextSparks &&
                JSON.stringify(c.reactions) === JSON.stringify(nextReactions) &&
                JSON.stringify(c.stackItems || []) === JSON.stringify(updatedItem.stackItems || [])
              ) {
                return c;
              }
              changed = true;
              return {
                ...c,
                ...updatedItem,
                authorAvatar: nextAvatar,
                reactions: nextReactions,
                sparksCount: nextSparks,
              };
            }
            if (c.stackItems && c.stackItems.some((s) => s.id === updatedItem.id)) {
              let stackChanged = false;
              const updatedStack = c.stackItems.map((s) => {
                if (s.id !== updatedItem.id) return s;
                const nextReactions = updatedItem.reactions || (s as any).reactions;
                if (JSON.stringify((s as any).reactions) === JSON.stringify(nextReactions)) {
                  return s;
                }
                stackChanged = true;
                return {
                  ...s,
                  reactions: nextReactions,
                };
              });
              if (!stackChanged) return c;
              changed = true;
              return {
                ...c,
                stackItems: updatedStack,
              };
            }
            return c;
          });
          return changed ? next : prev;
        });

        setQuadPosts((prev) => {
          let changed = false;
          const next = prev.map((p) => {
            if (p.id !== updatedItem.id) return p;
            const nextReactions = updatedItem.reactions || p.reactions;
            const nextSparks = updatedItem.sparksCount ?? p.sparksCount;
            if (
              p.sparksCount === nextSparks &&
              p.sparkCount === nextSparks &&
              JSON.stringify(p.reactions) === JSON.stringify(nextReactions)
            ) {
              return p;
            }
            changed = true;
            return {
              ...p,
              reactions: nextReactions,
              sparksCount: nextSparks,
              sparkCount: nextSparks,
            };
          });
          return changed ? next : prev;
        });
      },
      (deletedId) => {
        setBoardItems((prev) => prev.filter((c) => c.id !== deletedId));
      }
    );

    return () => {
      unsubScrapbook();
    };
  }, []);

  const handleOpenProfile = useCallback(async (author?: any) => {
    if (author && !isCurrentUser(author)) {
      const targetIdentifier =
        author.authorId ||
        author.author_id ||
        author.authorHandle ||
        author.author_handle ||
        author.username ||
        author.author ||
        (author.authorName && author.authorName !== 'Campus Student' ? author.authorName : '') ||
        (typeof author === 'string' ? author : '');

      const cleanKey = targetIdentifier ? targetIdentifier.replace(/^@/, '').toLowerCase().trim() : '';

      const campusHint = typeof author === 'object' ? author.campusId : undefined;
      // Always fetch fresh profile from Supabase when explicitly opening a peer profile so recent edits (username, avatar, music, emojis) show immediately
      let remote: any = null;
      if (author.authorId) {
        try {
          remote = await fetchRemoteProfile(author.authorId, campusHint, true);
        } catch { }
      }
      if (!remote && author.authorHandle) {
        try {
          remote = await fetchRemoteProfile(author.authorHandle, campusHint, true);
        } catch { }
      }
      if (!remote && targetIdentifier) {
        try {
          remote = await fetchRemoteProfile(targetIdentifier, campusHint, true);
        } catch { }
      }

      // Fallback to in-memory cache only if remote fetch returned nothing (e.g., offline)
      if (!remote) {
        remote =
          (author.authorId ? PEER_PROFILE_CACHE.get(String(author.authorId).toLowerCase().trim()) : null) ||
          (author.authorHandle ? PEER_PROFILE_CACHE.get(String(author.authorHandle).replace(/^@/, '').toLowerCase().trim()) : null) ||
          (author.authorName ? PEER_PROFILE_CACHE.get(String(author.authorName).toLowerCase().trim()) : null) ||
          (cleanKey ? PEER_PROFILE_CACHE.get(cleanKey) : null) ||
          null;
      }

      if (!remote && (cleanKey === 'alex' || cleanKey === 'alexrivera' || cleanKey === 'alex.rivera')) {
        remote = PEER_PROFILE_CACHE.get('alexrivera') || PEER_PROFILE_CACHE.get('user-alex') || null;
      }
      if (!remote && (cleanKey === 'nana' || cleanKey === 'nana.kim' || cleanKey === 'user-nana')) {
        remote = PEER_PROFILE_CACHE.get('nana') || PEER_PROFILE_CACHE.get('user-nana') || null;
      }

      const localProfile = getStudentProfile(author);

      const resolvedAvatar =
        remote?.avatarUri ||
        author.authorAvatar ||
        author.avatar ||
        author.avatarUri ||
        localProfile.avatarUri ||
        '';

      const postMedia =
        author.imageUri ||
        author.imageUrl ||
        author.image ||
        author.mediaUri ||
        (author.media && author.media[0]);

      const student: StudentProfileData = {
        id: (remote as any)?.id || author.authorId || author.author_id || undefined,
        name: remote?.name || author.authorName || (typeof author.author === 'string' && !author.author.startsWith('@') ? author.author : '') || localProfile.name || 'Campus Student',
        username: remote?.username || author.authorHandle?.replace(/^@/, '') || (typeof author.author === 'string' ? author.author.replace(/^@/, '') : '') || localProfile.username || cleanKey || 'student',
        discriminator: remote?.discriminator || localProfile.discriminator || '2026',
        avatarUri: resolvedAvatar,
        department: remote?.department || author.authorDept || author.batch || author.authorClass || localProfile.department || "Campus '26",
        campusId: remote?.campusId || (typeof author === 'object' ? author.campusId : undefined),
        bioTagline: remote?.bioTagline || author.caption || localProfile.bioTagline || 'Capturing moments across campus',
        avatarTag: remote?.avatarTag || localProfile.avatarTag || "that's them",
        streakCount: localProfile.streakCount || 5,
        stampsCount: localProfile.stampsCount || 18,
        sparksCount: author.sparksCount || author.sparkCount || localProfile.sparksCount || 48,
        snapsCount: localProfile.snapsCount || 8,
        isOwner: false,
        themeId: remote?.themeId || localProfile.themeId,
        anthem: (remote?.anthem && remote.anthem.title) ? remote.anthem : localProfile.anthem,
        placedEmojis: (remote?.placedEmojis && remote.placedEmojis.length > 0) ? remote.placedEmojis : localProfile.placedEmojis,
        socialLinks: (remote?.socialLinks && remote.socialLinks.length > 0) ? remote.socialLinks : localProfile.socialLinks,
        moments: postMedia
          ? [
            {
              id: `moment-${author.id || Date.now()}`,
              imageUri: postMedia,
              caption: author.caption || '',
              location: author.location || author.locationTag || '',
              dateLabel: author.timeAgo || author.dateStamp || author.timestamp || 'Today',
              sparksCount: author.sparksCount || author.sparkCount || 12,
            },
            ...(localProfile.moments || []),
          ]
          : (localProfile.moments || []),
      };

      setViewingProfileData(student);
      setIsProfileModalOpen(true);
    } else {
      setViewingProfileData(null);
      setIsProfileModalOpen(true);
    }
  }, []);

  // Handle incoming deep-link QR URLs (sparks://u/<username> or sparks://profile/<username>)
  useEffect(() => {
    const handleDeepLink = (url?: string | null) => {
      if (!url) return;
      const lower = url.toLowerCase();
      let handle: string | null = null;
      if (lower.includes('sparks://u/')) {
        handle = url.split(/sparks:\/\/u\//i)[1]?.split(/[?#]/)[0]?.trim() || null;
      } else if (lower.includes('sparks://profile/')) {
        handle = url.split(/sparks:\/\/profile\//i)[1]?.split(/[?#]/)[0]?.trim() || null;
      }
      if (handle) {
        handleOpenProfile(handle.replace(/^@/, ''));
      }
    };

    Linking.getInitialURL().then(handleDeepLink).catch(() => { });
    const sub = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));
    return () => sub.remove();
  }, []);

  // Lock-screen push notification tap deep-linking (background & cold-start)
  const handledPushIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (Platform.OS === 'web' || !isAuthenticated) return;
    const handlePushResponse = (response: Notifications.NotificationResponse | null | undefined) => {
      const reqId = response?.notification?.request?.identifier;
      if (reqId) {
        if (handledPushIdsRef.current.has(reqId)) return;
        handledPushIdsRef.current.add(reqId);
      }
      const data = response?.notification?.request?.content?.data as any;
      if (!data?.type) return;
      const pushType = String(data.type);
      const targetId = data.targetId ? String(data.targetId) : undefined;
      const actorId = data.actorId ? String(data.actorId) : undefined;
      const activeUid = useVaultStore.getState().currentUserId;
      if (actorId && activeUid && actorId === activeUid) return;

      setIsProfileModalOpen(false);
      setIsSnapModalOpen(false);
      setIsMembersDrawerOpen(false);

      // Start fresh sync immediately so newly dropped posts are ready on tap
      useVaultStore.getState().initRemoteSync().catch(() => {});

      if (pushType === 'quad_reaction' || pushType === 'quad_drop' || pushType === 'quad_stack') {
        setMountedTabs((prev) => (prev.feed ? prev : { ...prev, feed: true }));
        setActiveTab('feed');
        if (targetId) {
          setQuadFocusTarget({ id: targetId, nonce: Date.now() });
        }
        return;
      }

      setActiveTab('deck');
      useVaultStore.getState().setPendingPushAction({
        type: pushType,
        targetId,
        actorId,
        nonce: Date.now(),
      });
    };

    Notifications.getLastNotificationResponseAsync()
      .then((res) => {
        if (res) handlePushResponse(res);
      })
      .catch(() => {});

    const notifSub = Notifications.addNotificationResponseReceivedListener(handlePushResponse);
    return () => {
      notifSub.remove();
    };
  }, [isAuthenticated]);

  const handleUnlockVaultDrop = (dropId: string) => {
    setUnlockedVaults((prev) => (prev.includes(dropId) ? prev : [...prev, dropId]));
    useVaultStore.getState().setVaultDrops((prev) =>
      prev.map((d) =>
        d.id === dropId
          ? { ...d, isUnlocked: true, unlockCount: (d.unlockCount || 0) + 1 }
          : d
      )
    );
  };

  const handlePostToVault = useCallback((vaultData: {
    mediaUri: string;
    videoUri?: string;
    mediaType: 'photo' | 'video';
    teaserHook?: string;
    caption?: string;
    location?: string;
    unlockPrice?: number;
    isReplacement?: boolean;
  }) => {
    executeVaultDrop({
      mediaUri: vaultData.mediaUri,
      videoUri: vaultData.videoUri,
      mediaType: vaultData.mediaType,
      caption: vaultData.caption,
      teaserHook: vaultData.teaserHook,
      location: vaultData.location,
      isReplacement: vaultData.isReplacement,
      unlockPrice: vaultData.unlockPrice,
    });

    // Close snap review modal
    setIsSnapModalOpen(false);

    // Navigate to Sparks tab showing unlocked vault grid feed
    setActiveTab('deck');
  }, [executeVaultDrop]);

  const [quadFocusTarget, setQuadFocusTarget] = useState<{ id: string; nonce: number } | null>(null);
  const handleClearQuadFocusTarget = useCallback(() => setQuadFocusTarget(null), []);

  const handleNavigateTab = useCallback((tab: NavTabKey, quadTargetId?: string) => {
    if (tab === 'feed' && quadTargetId) {
      setMountedTabs((prev) => (prev.feed ? prev : { ...prev, feed: true }));
      setQuadFocusTarget({ id: quadTargetId, nonce: Date.now() });
    }
    if (tab === 'snap') {
      setIsSnapModalOpen(true);
      return;
    }
    if (tab === 'profile') {
      setViewingProfileData(null);
      setIsProfileModalOpen(true);
      return;
    }
    setActiveTab(tab);
  }, []);

  const handleOpenSnapModal = useCallback(() => setIsSnapModalOpen(true), []);
  const handleClearFreshDrop = useCallback(() => setFreshDropId(null), []);
  const handleOpenOwnerProfile = useCallback(() => {
    setViewingProfileData(null);
    setIsProfileModalOpen(true);
  }, []);

  const handleCreateSnap = async (newSnapData: any) => {
    const mediaUri = newSnapData.mediaUri || newSnapData.uri || newSnapData.image || newSnapData.imageUrl;
    const isVideo =
      newSnapData.mediaType === 'video' ||
      newSnapData.type === 'video' ||
      newSnapData.type === 'reel' ||
      Boolean(newSnapData.videoUri) ||
      Boolean(mediaUri && (mediaUri.toLowerCase().endsWith('.mp4') || mediaUri.toLowerCase().endsWith('.mov')));
    const authorName = userProfile.name;
    const authorAvatar = userProfile.avatarUri;
    const caption = (newSnapData.caption || newSnapData.captionText)?.trim() || 'Campus moment';
    const spot = (newSnapData.spot || newSnapData.location)?.trim() || undefined;

    let initialThumb = newSnapData.thumbnailUri;
    if (isVideo && (!initialThumb || initialThumb.toLowerCase().endsWith('.mp4'))) {
      try {
        const res = await VideoThumbnails.getThumbnailAsync(mediaUri, { time: 100 });
        initialThumb = res.uri;
      } catch (e) {
        try {
          const res2 = await VideoThumbnails.getThumbnailAsync(mediaUri, { time: 0 });
          initialThumb = res2.uri;
        } catch { }
      }
    }

    // 1. Prepend directly to Spatial Board Items (Scrapbook Canvas)
    const cardWidth = 298;
    const cardHeight = isVideo ? 468 : 388;
    const newCardId = newSnapData.id || `user-post-${Date.now()}`;
    const newCard: CanvasItem = {
      id: newCardId,
      type: isVideo ? 'reel' : 'polaroid',
      x: 520, // Focus in column 2 top center
      y: 740,
      width: cardWidth,
      height: cardHeight,
      rotation: '0deg',
      scale: 1.0,
      authorId: currentUserId || `user-${(userProfile.username || 'alexrivera').replace(/^@/, '').toLowerCase().trim()}`,
      mediaUri: mediaUri,
      thumbnailUri: initialThumb || (isVideo ? undefined : mediaUri),
      videoUri: isVideo ? (newSnapData.videoUri || mediaUri) : undefined,
      isMirrored: Boolean(newSnapData.isMirrored),
      authorName: authorName,
      authorAvatar: authorAvatar,
      authorClass: userProfile.department || "Campus '26",
      caption: caption,
      spot: spot,
      tapeColor: newSnapData.tapeColor || '#93C5FD',
      sparksCount: 0,
      hasSparked: false,
    };
    setBoardItems((prev) => [newCard, ...prev]);
    setFreshDropId(newCardId);

    const needsCloudUpload = Boolean(
      mediaUri &&
        (mediaUri.startsWith('file://') ||
          mediaUri.startsWith('content://') ||
          mediaUri.startsWith('blob:'))
    );
    if (!needsCloudUpload) {
      saveRemoteQuadSnap(newCard).catch(() => { });
      notifyFriendsOfQuadDrop(newCard).catch(() => { });
    }

    // Background upload to Supabase Storage bucket 'sparks-media'
    (async () => {
      try {
        let cloudMediaUrl = mediaUri;
        let cloudThumbUrl = initialThumb;

        if (needsCloudUpload) {
          const res = await uploadMediaToSupabase(mediaUri, 'snaps');
          if (!res) {
            console.warn('Snap media upload failed; skipping remote save.');
            return;
          }
          cloudMediaUrl = res;
        }

        if (isVideo && initialThumb && (initialThumb.startsWith('file://') || initialThumb.startsWith('content://') || initialThumb.startsWith('blob:'))) {
          const thumbRes = await uploadMediaToSupabase(initialThumb, 'snaps');
          if (thumbRes) cloudThumbUrl = thumbRes;
          else cloudThumbUrl = undefined;
        }

        if (cloudMediaUrl !== mediaUri || cloudThumbUrl !== initialThumb) {
          const cloudCard = {
            ...newCard,
            mediaUri: cloudMediaUrl,
            thumbnailUri: isVideo ? cloudThumbUrl : cloudMediaUrl,
            videoUri: isVideo ? cloudMediaUrl : undefined,
          };
          setBoardItems((prev) =>
            prev.map((c) =>
              c.id === newCard.id ? cloudCard : c
            )
          );
          saveRemoteQuadSnap(cloudCard).catch(() => { });
          notifyFriendsOfQuadDrop(cloudCard).catch(() => { });
        }
      } catch (err) {
        console.warn('Background snap upload failed in App:', err);
      }
    })();

    // 2. Also keep film rolls synced for reels
    if (isVideo) {
      const newFilmRoll: FilmRollItem = {
        id: newCard.id,
        authorName: authorName,
        authorAvatar: authorAvatar,
        thumbnailUri: mediaUri,
        videoUri: newSnapData.videoUri || mediaUri,
        caption: caption,
        spot: spot,
        isViewed: false,
        sparksCount: 0,
        hasSparked: false,
      };
      setFilmRolls((prev) => [newFilmRoll, ...prev]);
    }

    // 3. Keep legacy quadPosts synced
    const newPost: QuadPost = {
      id: newCard.id,
      image: mediaUri,
      imageUrl: mediaUri,
      videoUri: isVideo ? (newSnapData.videoUri || mediaUri) : undefined,
      mediaType: isVideo ? 'video' : 'photo',
      author: authorName,
      authorName: authorName,
      avatar: authorAvatar,
      authorAvatar: authorAvatar,
      batch: "CS '26",
      location: spot,
      locationTag: spot,
      timestamp: 'Just now',
      caption: caption,
      posX: newCard.x,
      posY: newCard.y,
      rotate: '0deg',
      zIndex: Date.now(),
      sparked: false,
      sparkCount: 0,
      sparksCount: 0,
      tapeColor: newSnapData.tapeColor || '#93C5FD',
    };
    setQuadPosts((prev) => [newPost, ...prev]);

    // 4. Keep Lately / Spark Deck synced
    useVaultStore.getState().addPebbleMoment({
      id: `pebble-${newCardId}`,
      authorHandle: 'alex.rivera',
      authorName: authorName,
      authorAvatar: authorAvatar,
      authorClass: "Des '26",
      imageUri: mediaUri,
      videoUri: isVideo ? (newSnapData.videoUri || mediaUri) : undefined,
      mediaType: isVideo ? 'video' : 'photo',
      duration: isVideo ? 15 : undefined,
      caption: caption,
      location: spot,
      createdAt: Date.now(),
      timeAgo: 'now',
      sparksCount: 1,
      isUserPinned: true,
    });

    setActiveTab('feed');
  };

  return (
    <AppErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: '#F4F4F6' }}>
          {!isAuthenticated ? (
            <AuthScreen onNewSignupVerified={() => setShowWelcomeSetup(true)} />
          ) : accountStatus === 'restricted' || accountStatus === 'pending_review' || accountStatus === 'suspended' ? (
            <RestrictedAppealScreen />
          ) : showWelcomeSetup ? (
            <WelcomeDeskSetupScreen onComplete={() => setShowWelcomeSetup(false)} />
          ) : (
            <Animated.View style={{ flex: 1, opacity: tabOpacity }}>
              <View
                pointerEvents={activeTab === 'deck' ? 'auto' : 'none'}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  opacity: activeTab === 'deck' ? 1 : 0,
                  zIndex: activeTab === 'deck' ? 2 : 0,
                }}
              >
                <CampusPebbleDeck
                  onOpenProfile={handleOpenProfile}
                  onNavigateTab={handleNavigateTab}
                  onOpenMembers={() => setIsMembersDrawerOpen(true)}
                  isProfileOpen={isProfileModalOpen || activeTab !== 'deck'}
                />
              </View>

              {mountedTabs.feed && (
                <View
                  pointerEvents={activeTab === 'feed' ? 'auto' : 'none'}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    opacity: activeTab === 'feed' ? 1 : 0,
                    zIndex: activeTab === 'feed' ? 2 : 0,
                  }}
                >
                  <QuadFeedScreen
                    boardItems={boardItems}
                    onUpdateBoardItems={setBoardItems}
                    posts={quadPosts}
                    onUpdatePosts={setQuadPosts}
                    filmRolls={filmRolls}
                    onUpdateFilmRolls={setFilmRolls}
                    onNavigateTab={handleNavigateTab}
                    onOpenSnapModal={handleOpenSnapModal}
                    onOpenProfile={handleOpenProfile}
                    onPostToVault={handlePostToVault}
                    hasDroppedToday={hasDroppedVaultToday}
                    freshDropId={freshDropId}
                    onClearFreshDrop={handleClearFreshDrop}
                    focusTarget={quadFocusTarget}
                    onClearFocusTarget={handleClearQuadFocusTarget}
                    currentUser={currentUser}
                  />
                </View>
              )}

              {mountedTabs.inbox && (
                <View
                  pointerEvents={activeTab === 'inbox' ? 'auto' : 'none'}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    opacity: activeTab === 'inbox' ? 1 : 0,
                    zIndex: activeTab === 'inbox' ? 2 : 0,
                  }}
                >
                  <StampBookScreen
                    onNavigateTab={handleNavigateTab}
                    onSnapAction={handleOpenSnapModal}
                    onOpenProfile={handleOpenOwnerProfile}
                  />
                </View>
              )}
            </Animated.View>
          )}

          {/* Universal Floating "Dynamic Island" Nav Bar */}
          {isAuthenticated &&
            !showWelcomeSetup &&
            accountStatus !== 'restricted' &&
            accountStatus !== 'pending_review' &&
            accountStatus !== 'suspended' && (
              <>
                <MicroHintPill
                  visible={showNavSwipeHint}
                  text="Swipe here to switch tabs"
                  icon="swap-horizontal"
                  arrow="bottom"
                  onDismiss={() => {
                    dismissNavSwipeHint();
                    setNavSwipeHintDone(true);
                  }}
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 124,
                    alignItems: 'center',
                  }}
                />
                <MicroHintPill
                  visible={showEdgeClassmatesHint}
                  text="Swipe from edge for Classmates"
                  icon="people"
                  arrow="right"
                  onDismiss={dismissEdgeClassmatesHint}
                  style={{
                    position: 'absolute',
                    right: 24,
                    bottom: 205,
                    alignItems: 'flex-end',
                  }}
                />
                <FloatingNavBar
                  activeTab={
                    isProfileModalOpen && (!viewingProfileData || viewingProfileData.isOwner)
                      ? 'profile'
                      : activeTab
                  }
                  hasUnreadSparks={true}
                  onTabChange={handleNavigateTab}
                  onSwipeTab={handleNavSwipe}
                  onSnapAction={handleOpenSnapModal}
                  userAvatarUri={userProfile.avatarUri}
                />
              </>
            )}

          {/* Slot 3 Center Snap Upload Modal */}
          <SnapUploadModal
            visible={isSnapModalOpen}
            onClose={() => setIsSnapModalOpen(false)}
            onPublish={handleCreateSnap}
            onSubmitSnap={handleCreateSnap}
            onPostToVault={handlePostToVault}
            hasDroppedToday={hasDroppedVaultToday}
            onNavigateTab={handleNavigateTab}
            currentUser={currentUser}
          />

          {/* Minimal Toast Feedback Banner */}
          {streakCelebration && (
            <View
              style={{
                position: 'absolute',
                top: 52,
                alignSelf: 'center',
                backgroundColor: 'rgba(24, 24, 27, 0.92)',
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderRadius: 20,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                shadowColor: '#000',
                shadowOpacity: 0.18,
                shadowOffset: { width: 0, height: 3 },
                shadowRadius: 8,
                elevation: 6,
                zIndex: 9999,
                borderWidth: 1,
                borderColor: 'rgba(255, 255, 255, 0.12)',
              }}
              pointerEvents="none"
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 12.5, letterSpacing: -0.1 }}>
                {streakCelebration}
              </Text>
            </View>
          )}

          {/* Dynamic-Island Live In-App Activity Toast */}
          <InAppActivityToast
            toast={inAppToast}
            suppressed={isSnapModalOpen}
            onDismiss={() => setInAppToast(null)}
            onPress={(toastItem) => {
              setInAppToast(null);
              setIsProfileModalOpen(false);
              setIsMembersDrawerOpen(false);
              if (
                toastItem.type === 'quad_reaction' ||
                toastItem.type === 'quad_drop' ||
                toastItem.type === 'quad_stack'
              ) {
                setMountedTabs((prev) => (prev.feed ? prev : { ...prev, feed: true }));
                setActiveTab('feed');
                if (toastItem.targetId) {
                  setQuadFocusTarget({ id: toastItem.targetId, nonce: Date.now() });
                }
                return;
              }
              setActiveTab('deck');
              useVaultStore.getState().setPendingPushAction({
                type: toastItem.type,
                targetId: toastItem.targetId,
                actorId: toastItem.actorId,
                nonce: Date.now(),
              });
            }}
          />

          {/* OTA Update Status Pill (Downloading -> Ready to Restart) */}
          {otaBannerState !== 'idle' && (
            <SafeAreaInsetsContext.Consumer>
              {(insets) => {
                const topPos = Math.max((insets?.top || 0) + 8, 44);
                return (
                  <View
                    style={{
                      position: 'absolute',
                      top: topPos,
                      alignSelf: 'center',
                      zIndex: 9998,
                      elevation: 18,
                    }}
                    pointerEvents="box-none"
                  >
                    {otaBannerState === 'downloading' ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingHorizontal: 14,
                          paddingVertical: 7,
                          borderRadius: 20,
                          backgroundColor: 'rgba(24, 24, 27, 0.92)',
                          borderWidth: 1,
                          borderColor: 'rgba(255,255,255,0.14)',
                        }}
                      >
                        <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                          Downloading update...
                        </Text>
                      </View>
                    ) : (
                      <Text
                        onPress={() => {
                          Updates.reloadAsync().catch(() => {});
                        }}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 20,
                          overflow: 'hidden',
                          backgroundColor: '#6366F1',
                          color: '#FFFFFF',
                          fontSize: 12.5,
                          fontWeight: '800',
                          shadowColor: '#000',
                          shadowOpacity: 0.22,
                          shadowRadius: 8,
                          shadowOffset: { width: 0, height: 3 },
                          elevation: 8,
                        }}
                      >
                        Update ready · Tap to restart ✨
                      </Text>
                    )}
                  </View>
                );
              }}
            </SafeAreaInsetsContext.Consumer>
          )}

          {/* Slot 5 Profile Corner Modal */}
          {isProfileModalOpen && (
            <ProfileModal
              key={viewingProfileData ? `profile-${viewingProfileData.username}` : 'profile-owner'}
              visible={isProfileModalOpen}
              onClose={() => {
                setIsProfileModalOpen(false);
                setViewingProfileData(null);
              }}
              streakCount={streakCount}
              snapsCount={boardItems.length}
              isOwner={!viewingProfileData || Boolean(viewingProfileData.isOwner)}
              profileData={viewingProfileData}
              onOpenScannedProfile={(identifier, scannedCampusId) =>
                handleOpenProfile(scannedCampusId ? { authorHandle: identifier, campusId: scannedCampusId } : identifier)
              }
            />
          )}

          {/* Slot 6 Student Pass Modal (Sign In / Sign Up / Multi-User Switcher) */}
          <CampusPassModal
            visible={isCampusPassOpen}
            onClose={() => {
              setIsCampusPassOpen(false);
              setIsProfileModalOpen(false);
            }}
          />

          {/* Ergonomic Thumb-Zone Swipe Strip (strictly above FloatingNavBar) + Edge Triggers */}
          {isAuthenticated &&
            !showWelcomeSetup &&
            accountStatus !== 'restricted' &&
            accountStatus !== 'pending_review' &&
            accountStatus !== 'suspended' && (
              <SafeAreaInsetsContext.Consumer>
                {(insets) => {
                  const navBottom = (insets?.bottom || 0) > 0 ? (insets?.bottom || 0) + 8 : 16;
                  // Keep below the Pebble "Reply to..." bar so comment taps are never intercepted
                  const zoneHeight = navBottom + 56;
                  return (
                    <>
                      <GestureDetector gesture={thumbZoneGesture}>
                        <View
                          collapsable={false}
                          style={{
                            position: 'absolute',
                            bottom: 0,
                            left: 20,
                            right: 20,
                            height: zoneHeight,
                            backgroundColor: 'rgba(0, 0, 0, 0.001)',
                            zIndex: 900,
                            elevation: 8,
                          }}
                        />
                      </GestureDetector>
                      {activeTab !== 'deck' && (
                        <GestureDetector gesture={leftEdgeGesture}>
                          <View
                            collapsable={false}
                            style={{
                              position: 'absolute',
                              top: 80,
                              bottom: zoneHeight,
                              left: 0,
                              width: 32,
                              backgroundColor: 'rgba(0, 0, 0, 0.001)',
                              zIndex: 60,
                            }}
                          />
                        </GestureDetector>
                      )}
                      <GestureDetector gesture={rightEdgeGesture}>
                        <View
                          collapsable={false}
                          style={{
                            position: 'absolute',
                            top: 80,
                            bottom: zoneHeight,
                            right: 0,
                            width: 32,
                            backgroundColor: 'rgba(0, 0, 0, 0.001)',
                            zIndex: 60,
                          }}
                        />
                      </GestureDetector>
                    </>
                  );
                }}
              </SafeAreaInsetsContext.Consumer>
            )}

          <CampusMembersDrawer
            visible={isMembersDrawerOpen}
            onClose={() => setIsMembersDrawerOpen(false)}
            onSelectMember={(member) => {
              setIsMembersDrawerOpen(false);
              handleOpenProfile({
                authorId: member.id,
                authorHandle: member.username,
                authorName: member.name,
                authorAvatar: member.avatarUri,
                authorClass: member.department,
                campusId: member.campusId,
              });
            }}
          />
          <NotificationPermissionModal
            visible={
              isAuthenticated &&
              !showWelcomeSetup &&
              accountStatus !== 'restricted' &&
              accountStatus !== 'pending_review' &&
              accountStatus !== 'suspended' &&
              showNotifPrompt
            }
            loading={enablingNotifs}
            onEnable={handleEnableNotifications}
            onDismiss={handleDismissNotifPrompt}
          />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </AppErrorBoundary>
  );
}
