import React, { useState, useEffect } from 'react';
import { AppState, LogBox, View, Text, Platform, Linking } from 'react-native';
import { useFonts } from 'expo-font';
import { Syne_800ExtraBold } from '@expo-google-fonts/syne';
import { PermanentMarker_400Regular } from '@expo-google-fonts/permanent-marker';
import { Caveat_700Bold } from '@expo-google-fonts/caveat';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CampusPebbleDeck } from './src/components/pebble/CampusPebbleDeck';
import { StampBookScreen } from './src/screens/StampBookScreen';
import { QuadFeedScreen, FilmRollItem, MOCK_FILM_ROLLS, CanvasItem, INITIAL_CANVAS_ITEMS } from './src/screens/QuadFeedScreen';
import { SnapUploadModal } from './src/components/quad/SnapUploadModal';
import { ProfileModal } from './src/components/profile/ProfileModal';
import { CampusPassModal } from './src/components/auth/CampusPassModal';
import { AuthScreen } from './src/components/auth/AuthScreen';
import { RestrictedAppealScreen } from './src/components/safety/RestrictedAppealScreen';
import { FloatingNavBar, NavTabKey } from './src/components/navigation/FloatingNavBar';
import { QuadPost } from './src/types/quad';
import { CampusVaultDrop } from './src/types/vault';
import { INITIAL_QUAD_POSTS } from './src/data/mockQuadData';
import { useVaultStore } from './src/store/vaultStore';
import { StudentProfileData, getStudentProfile, isCurrentUser } from './src/data/mockStudentProfiles';
import { saveRemoteQuadSnap, fetchRemoteQuadSnaps, subscribeQuadScrapbook, subscribeToMyAccountStatus, subscribeToCampusSuspensionChanges, uploadMediaToSupabase, fetchRemoteProfile, PEER_PROFILE_CACHE } from './src/services/backendService';
import * as VideoThumbnails from 'expo-video-thumbnails';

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
  useFonts({
    Syne_800ExtraBold,
    PermanentMarker_400Regular,
    Caveat_700Bold,
  });

  const [activeTab, setActiveTab] = useState<NavTabKey>('deck');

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
  const isCampusPassOpen = useVaultStore((state) => state.isCampusPassOpen);
  const setIsCampusPassOpen = useVaultStore((state) => state.setIsCampusPassOpen);
  const isAuthenticated = useVaultStore((state) => state.isAuthenticated);
  const accountStatus = useVaultStore((state) => state.accountStatus);
  const setAccountStatus = useVaultStore((state) => state.setAccountStatus);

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

  // Live account status sync: Supabase Realtime + AppState foreground refresh
  useEffect(() => {
    if (!isAuthenticated || !currentUserId) return;
    useVaultStore.getState().refreshSafetyState().catch(() => {});
    fetchRemoteQuadSnaps()
      .then((remoteItems) => {
        if (remoteItems) mergeRemoteBoardItems(remoteItems);
      })
      .catch(() => {});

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
        .catch(() => {});
      useVaultStore.getState().initRemoteSync().catch(() => {});
    });

    const appStateSub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        useVaultStore.getState().refreshSafetyState().catch(() => {});
      }
    });

    return () => {
      unsubStatus();
      unsubCampusStatus();
      appStateSub.remove();
    };
  }, [isAuthenticated, currentUserId, setAccountStatus, setIsCampusPassOpen]);

  // Initial Supabase remote hydration & live real-time subscription
  useEffect(() => {
    useVaultStore.getState().initRemoteSync();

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
        setBoardItems((prev) =>
          prev.map((c) => {
            if (c.id === updatedItem.id) {
              return {
                ...c,
                ...updatedItem,
                authorAvatar: updatedItem.authorAvatar || c.authorAvatar,
                reactions: updatedItem.reactions || c.reactions,
                sparksCount: updatedItem.sparksCount ?? c.sparksCount,
              };
            }
            if (c.stackItems && c.stackItems.some((s) => s.id === updatedItem.id)) {
              const updatedStack = c.stackItems.map((s) => {
                if (s.id !== updatedItem.id) return s;
                return {
                  ...s,
                  reactions: updatedItem.reactions || (s as any).reactions,
                };
              });
              return {
                ...c,
                stackItems: updatedStack,
              };
            }
            return c;
          })
        );

        setQuadPosts((prev) =>
          prev.map((p) => {
            if (p.id !== updatedItem.id) return p;
            return {
              ...p,
              reactions: updatedItem.reactions || p.reactions,
              sparksCount: updatedItem.sparksCount ?? p.sparksCount,
              sparkCount: updatedItem.sparksCount ?? p.sparkCount,
            };
          })
        );
      },
      (deletedId) => {
        setBoardItems((prev) => prev.filter((c) => c.id !== deletedId));
      }
    );

    return () => {
      unsubScrapbook();
    };
  }, []);

  const handleOpenProfile = async (author?: any) => {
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

      // Check fast in-memory cache first across authorId, authorHandle, authorName, and key
      let remote =
        (author.authorId ? PEER_PROFILE_CACHE.get(String(author.authorId).toLowerCase().trim()) : null) ||
        (author.authorHandle ? PEER_PROFILE_CACHE.get(String(author.authorHandle).replace(/^@/, '').toLowerCase().trim()) : null) ||
        (author.authorName ? PEER_PROFILE_CACHE.get(String(author.authorName).toLowerCase().trim()) : null) ||
        (cleanKey ? PEER_PROFILE_CACHE.get(cleanKey) : null);

      if (!remote && (cleanKey === 'alex' || cleanKey === 'alexrivera' || cleanKey === 'alex.rivera')) {
        remote = PEER_PROFILE_CACHE.get('alexrivera') || PEER_PROFILE_CACHE.get('user-alex') || null;
      }
      if (!remote && (cleanKey === 'nana' || cleanKey === 'nana.kim' || cleanKey === 'user-nana')) {
        remote = PEER_PROFILE_CACHE.get('nana') || PEER_PROFILE_CACHE.get('user-nana') || null;
      }

      // If not yet in cache, fetch it now before opening so we NEVER flash stale mock data
      if (!remote && author.authorId) {
        try {
          remote = await fetchRemoteProfile(author.authorId);
        } catch {}
      }
      if (!remote && author.authorHandle) {
        try {
          remote = await fetchRemoteProfile(author.authorHandle);
        } catch {}
      }
      if (!remote && targetIdentifier) {
        try {
          remote = await fetchRemoteProfile(targetIdentifier);
        } catch {}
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
        name: remote?.name || author.authorName || (typeof author.author === 'string' && !author.author.startsWith('@') ? author.author : '') || localProfile.name || 'Campus Student',
        username: remote?.username || author.authorHandle?.replace(/^@/, '') || (typeof author.author === 'string' ? author.author.replace(/^@/, '') : '') || localProfile.username || cleanKey || 'student',
        discriminator: remote?.discriminator || localProfile.discriminator || '2026',
        avatarUri: resolvedAvatar,
        department: remote?.department || author.authorDept || author.batch || author.authorClass || localProfile.department || "Campus '26",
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
  };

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

    Linking.getInitialURL().then(handleDeepLink).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));
    return () => sub.remove();
  }, []);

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

  const handlePostToVault = (vaultData: {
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
  };

  const handleNavigateTab = (tab: NavTabKey) => {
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
  };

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
        } catch {}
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
    saveRemoteQuadSnap(newCard).catch(() => {});

    // Background upload to Supabase Storage bucket 'sparks-media'
    (async () => {
      try {
        let cloudMediaUrl = mediaUri;
        let cloudThumbUrl = initialThumb;

        if (mediaUri && (mediaUri.startsWith('file://') || mediaUri.startsWith('content://') || mediaUri.startsWith('blob:'))) {
          const res = await uploadMediaToSupabase(mediaUri, 'snaps');
          if (res) cloudMediaUrl = res;
        }

        if (isVideo && initialThumb && (initialThumb.startsWith('file://') || initialThumb.startsWith('content://') || initialThumb.startsWith('blob:'))) {
          const thumbRes = await uploadMediaToSupabase(initialThumb, 'snaps');
          if (thumbRes) cloudThumbUrl = thumbRes;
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
          saveRemoteQuadSnap(cloudCard).catch(() => {});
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
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: '#F4F4F6' }}>
          {!isAuthenticated ? (
            <AuthScreen />
          ) : accountStatus === 'restricted' || accountStatus === 'pending_review' || accountStatus === 'suspended' ? (
            <RestrictedAppealScreen />
          ) : activeTab === 'inbox' ? (
            <StampBookScreen
              onNavigateTab={handleNavigateTab}
              onSnapAction={() => setIsSnapModalOpen(true)}
              onOpenProfile={() => handleOpenProfile()}
            />
          ) : activeTab === 'feed' ? (
            <QuadFeedScreen
              boardItems={boardItems}
              onUpdateBoardItems={setBoardItems}
              posts={quadPosts}
              onUpdatePosts={setQuadPosts}
              filmRolls={filmRolls}
              onUpdateFilmRolls={setFilmRolls}
              onNavigateTab={handleNavigateTab}
              onOpenSnapModal={() => setIsSnapModalOpen(true)}
              onOpenProfile={handleOpenProfile}
              onPostToVault={handlePostToVault}
              hasDroppedToday={hasDroppedVaultToday}
              freshDropId={freshDropId}
              onClearFreshDrop={() => setFreshDropId(null)}
              currentUser={currentUser}
            />
          ) : (
            <CampusPebbleDeck
              onOpenProfile={handleOpenProfile}
              isProfileOpen={isProfileModalOpen}
            />
          )}

          {/* Universal Floating "Dynamic Island" Nav Bar */}
          {isAuthenticated && (
            <FloatingNavBar
              activeTab={activeTab}
              hasUnreadSparks={true}
              onTabChange={handleNavigateTab}
              onSnapAction={() => setIsSnapModalOpen(true)}
              userAvatarUri={userProfile.avatarUri}
            />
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
              onOpenScannedProfile={(identifier) => handleOpenProfile(identifier)}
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
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
