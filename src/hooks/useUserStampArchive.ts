import { useState, useMemo, useEffect } from 'react';
import { StampDayRecord, MonthArchiveData } from '../types/stamp';
import { MOCK_USER_STAMP_ARCHIVE, UserDropHistoryItem } from '../data/mockStampArchiveData';
import { useVaultStore } from '../store/vaultStore';
import { isCurrentUser } from '../data/mockStudentProfiles';
import { fetchUserArchiveDrops, subscribePebbleDrops } from '../services/backendService';
import { PebbleMoment } from '../types/pebble';
import { isVideoUrl } from '../utils/thumbnailHelper';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface UseUserStampArchiveReturn {
  archiveData: MonthArchiveData;
  selectedYear: number;
  selectedMonth: number;
  goToPrevMonth: () => void;
  goToNextMonth: () => void;
  goToToday: () => void;
  viewMode: 'compact' | 'full';
  setViewMode: (mode: 'compact' | 'full') => void;
  todayDayNumber: number;
  isCurrentMonth: boolean;
  isFutureMonth: boolean;
}

function parseDropDate(rawDate: any): { year: number; month: number; day: number } | null {
  if (!rawDate) return null;
  if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
    const [y, m, day] = rawDate.trim().split('-').map(Number);
    return { year: y, month: m - 1, day };
  }
  const numOrStr = typeof rawDate === 'number' ? rawDate : (Number(rawDate) || rawDate);
  const d = new Date(numOrStr);
  if (isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    day: d.getDate(),
  };
}

export function useUserStampArchive(
  userId: string = 'user-current',
  initialMonth?: { year: number; month: number }
): UseUserStampArchiveReturn {
  const realDate = new Date();
  const currentRealYear = realDate.getFullYear();
  const currentRealMonth = realDate.getMonth();

  // Default to November 2026 matching active campus date
  const [selectedYear, setSelectedYear] = useState<number>(initialMonth?.year ?? currentRealYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(initialMonth?.month ?? currentRealMonth);
  const [viewMode, setViewMode] = useState<'compact' | 'full'>('full');
  const [remoteArchiveDrops, setRemoteArchiveDrops] = useState<PebbleMoment[]>([]);

  // Connect active live store drops
  const currentUserId = useVaultStore((state) => state.currentUserId);
  const userProfile = useVaultStore((state) => state.userProfile);
  const userDrop = useVaultStore((state) => state.userDrop);
  const vaultDrops = useVaultStore((state) => state.vaultDrops);
  const pebbleMoments = useVaultStore((state) => state.pebbleMoments);
  const hasDroppedToday = useVaultStore((state) => state.hasDroppedToday);
  const streakCount = useVaultStore((state) => state.streakCount);

  // Hydrate all user drops from Supabase (both active & expired drops are permanent diary memories)
  useEffect(() => {
    let isMounted = true;
    setRemoteArchiveDrops([]);
    const loadArchive = async () => {
      try {
        const target = userId && userId !== 'user-current' ? userId : currentUserId || 'user-alex';
        const drops = await fetchUserArchiveDrops(target);
        if (isMounted && drops) {
          setRemoteArchiveDrops(drops);
        }
      } catch (err) {
        console.warn('Failed to load user archive drops:', err);
      }
    };

    loadArchive();

    const unsubscribe = subscribePebbleDrops(
      (newDrop) => {
        if (isMounted && isCurrentUser(newDrop)) {
          setRemoteArchiveDrops((prev) => {
            const filtered = prev.filter((p) => p.id !== newDrop.id);
            return [newDrop, ...filtered];
          });
        }
      },
      (deletedId) => {
        if (isMounted) {
          setRemoteArchiveDrops((prev) => prev.filter((p) => p.id !== deletedId));
        }
      }
    );

    return () => {
      isMounted = false;
      unsubscribe?.();
    };
  }, [userId, currentUserId, userProfile.username]);

  // Month navigation
  const goToPrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedYear((y) => y - 1);
      setSelectedMonth(11);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedYear((y) => y + 1);
      setSelectedMonth(0);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    const today = new Date();
    setSelectedYear(today.getFullYear());
    setSelectedMonth(today.getMonth());
  };

  const archiveData: MonthArchiveData = useMemo(() => {
    // 1. Calculate days in the selected month & first day of week
    const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    const firstDayOfWeek = new Date(selectedYear, selectedMonth, 1).getDay(); // 0 = Sun, 1 = Mon

    // 2. Real Date Context
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const currentDay = now.getDate();

    const isCurrentMonth = selectedYear === currentYear && selectedMonth === currentMonth;
    const isFutureMonth =
      selectedYear > currentYear || (selectedYear === currentYear && selectedMonth > currentMonth);

    // 3. Query historical stamps for this month with Strict Future Guard
    const monthItems = isFutureMonth
      ? []
      : MOCK_USER_STAMP_ARCHIVE.filter((item) => {
          if (item.year !== selectedYear || item.month !== selectedMonth) return false;
          // Guard: if current month, cannot be in the future!
          if (isCurrentMonth && item.day > currentDay) return false;
          return true;
        });

    // Map by day number for fast lookup (supports multiple moments per day)
    const dropsByDay = new Map<number, UserDropHistoryItem[]>();
    monthItems.forEach((item) => {
      const existing = dropsByDay.get(item.day) || [];
      existing.push(item);
      dropsByDay.set(item.day, existing);
    });

    // 4. Chronological User Drop Placement
    // Organizes user drops across all sources strictly by their actual calendar upload date
    const userProfile = useVaultStore.getState().userProfile;
    const userPebbles = (pebbleMoments || []).filter(
      (p) => isCurrentUser(p)
    );

    const seenFingerprints = new Set<string>();

    const getFingerprints = (item: any): string[] => {
      const fps: string[] = [];
      if (item.id) {
        fps.push(`id:${item.id}`);
        const m = String(item.id).match(/\d{10,13}/);
        if (m) fps.push(`ts:${m[0]}`);
      }
      const rawDate = item.createdAt || item.created_at || item.dateString;
      if (rawDate) {
        const ms = new Date(Number(rawDate) || rawDate).getTime();
        if (!isNaN(ms)) {
          fps.push(`time:${Math.floor(ms / 30000)}`);
        }
      }
      const allUris = [
        item.mediaUri,
        item.thumbnailUri,
        item.imageUri,
        item.videoUri,
        item.media_uri,
        item.video_uri,
      ].filter(Boolean);
      allUris.forEach((u) => {
        if (typeof u === 'string') {
          fps.push(`uri:${u}`);
          const filename = u.split('?')[0].split('/').pop();
          if (filename && filename.length > 5) {
            fps.push(`file:${filename}`);
            const fileTs = filename.match(/\d{10,13}/);
            if (fileTs) fps.push(`ts:${fileTs[0]}`);
          }
        }
      });
      return fps;
    };

    const registerUserDrop = (item: any, isPebble: boolean, idx: number) => {
      const uri = item.mediaUri || item.thumbnailUri || item.imageUri || item.videoUri || item.media_uri;
      if (!uri && !item.id) return;

      const fps = getFingerprints(item);
      const isDuplicate = fps.some((fp) => seenFingerprints.has(fp));
      if (isDuplicate) return;

      // Determine the exact calendar date of this drop
      let itemYear = selectedYear;
      let itemMonth = selectedMonth;
      let itemDay = currentDay;

      if (typeof item.year === 'number' && typeof item.month === 'number' && typeof item.day === 'number') {
        itemYear = item.year;
        itemMonth = item.month;
        itemDay = item.day;
      } else {
        const parsed = parseDropDate(item.createdAt || item.created_at || item.dateString);
        if (parsed) {
          itemYear = parsed.year;
          itemMonth = parsed.month;
          itemDay = parsed.day;
        }
      }

      // Check if this item belongs to the currently viewed month
      if (itemYear !== selectedYear || itemMonth !== selectedMonth) return;
      // Guard: Cannot be in the future
      if (isCurrentMonth && itemDay > currentDay) return;

      const isVid =
        item.mediaType === 'video' ||
        Boolean(item.videoUri) ||
        isVideoUrl(item.mediaUri) ||
        isVideoUrl(item.imageUri) ||
        isVideoUrl(item.videoUri) ||
        isVideoUrl(item.media_uri) ||
        isVideoUrl(uri);

      // Only deduplicate if it's the exact same media asset or an optimistic store clone (within 60s)
      const existingDayDrops = dropsByDay.get(itemDay) || [];
      const isSameMediaDuplicate = existingDayDrops.some((d) => {
        if (d.id.startsWith('stamp-')) return false;
        // Exact same media URL
        if (uri && (d.mediaUri === uri || d.videoUri === uri || d.thumbnailUri === uri)) return true;
        // Check if both IDs contain the same timestamp (within 60s = optimistic store clone)
        const itemTs = String(item.id || '').match(/\d{10,13}/)?.[0];
        const existingTs = String(d.id || '').match(/\d{10,13}/)?.[0];
        if (itemTs && existingTs) {
          const diff = Math.abs(Number(itemTs) - Number(existingTs));
          if (diff < 60000) return true;
        }
        return false;
      });

      if (isSameMediaDuplicate) return;

      // Filter out dead local cache files from previous days that have no cloud backup
      const isPastDay = isFutureMonth ? false : (itemYear < currentYear || itemMonth < currentMonth || itemDay < currentDay);
      const uriStr = typeof uri === 'string' ? uri : '';
      const isLocalTempFile = uriStr.startsWith('file://') || uriStr.startsWith('content://');
      if (isPastDay && isLocalTempFile) {
        const hasRemoteUrl = Boolean(
          (item.videoUri && item.videoUri.startsWith('http')) ||
          (item.mediaUri && item.mediaUri.startsWith('http')) ||
          (item.imageUri && item.imageUri.startsWith('http')) ||
          (item.media_uri && item.media_uri.startsWith('http'))
        );
        if (!hasRemoteUrl) {
          return;
        }
      }

      fps.forEach((fp) => seenFingerprints.add(fp));

      const rawThumb = item.thumbnailUri || item.thumbnail_uri || (isVid ? undefined : (item.mediaUri || item.imageUri || item.media_uri));
      const validThumb = rawThumb && !isVideoUrl(rawThumb) ? rawThumb : undefined;
      const videoUri = item.videoUri || item.video_uri || (isVid ? (item.mediaUri || item.imageUri || item.media_uri || uri) : undefined);

      const formattedItem: UserDropHistoryItem = {
        id: item.id || `live-${isPebble ? 'pebble' : 'vault'}-${idx}`,
        year: itemYear,
        month: itemMonth,
        day: itemDay,
        mediaUri: uri,
        thumbnailUri: validThumb || (isVid ? '' : uri),
        mediaType: isVid ? 'video' : 'image',
        videoUri: videoUri,
        promptTitle: item.caption || item.teaserHook || 'Campus moment ✨',
        caption: item.caption || item.teaserHook || 'campus lately ✨',
        location: item.location || item.spot || 'Library Quad',
        sparksEarned: item.sparksCount || item.unlockCount || 24,
        tiltDeg: idx % 2 === 0 ? 1.2 : -1.2,
        authorName: item.authorName || (isCurrentUser(item) ? userProfile.name : 'Campus Student'),
        authorHandle: item.authorHandle || (isCurrentUser(item) ? userProfile.username : 'student'),
        authorAvatar: item.authorAvatar || (isCurrentUser(item) ? userProfile.avatarUri : undefined),
      };

      // Strip mock placeholder drops if an authentic user drop exists for this day
      const realDrops = existingDayDrops.filter((d) => !d.id.startsWith('stamp-'));
      dropsByDay.set(itemDay, [formattedItem, ...realDrops]);
    };

    // Priority registration:
    // 1. Remote Supabase permanent drops (authoritative cloud diary)
    remoteArchiveDrops.forEach((d, idx) => registerUserDrop(d, true, idx));
    // 2. Active pebble moments from store (local drops not yet synced)
    userPebbles.forEach((p, idx) => registerUserDrop(p, true, idx + 100));

    // Today slot evaluation:
    // Check if the user has actually submitted any drop for TODAY's calendar date
    const todayDrops = (isCurrentMonth ? dropsByDay.get(currentDay) : undefined) || [];
    const hasActualDropToday = todayDrops.some((d) => isCurrentUser(d));

    if (isCurrentMonth) {
      if (!hasActualDropToday) {
        // User has NOT submitted today: slot must be empty to invite completion
        dropsByDay.delete(currentDay);
      }
    }

    // 5. Construct 1..N days list with Future Guard
    const days: StampDayRecord[] = [];
    const stampedDays: StampDayRecord[] = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const isFutureDay = isFutureMonth || (isCurrentMonth && day > currentDay);

      // Future slots CANNOT have stamps under any circumstances
      if (isFutureDay) {
        days.push({
          dateString: dayStr,
          dayNumber: day,
          hasDrop: false,
        });
        continue;
      }

      const dropList = dropsByDay.get(day);
      if (dropList && dropList.length > 0) {
        const drop = dropList[0];
        const isUserDrop = isCurrentUser(drop);
        const effectiveAvatar = drop.authorAvatar || (isUserDrop ? userProfile.avatarUri : undefined);
        const effectiveName = drop.authorName || (isUserDrop ? userProfile.name : 'Campus Student');
        const effectiveHandle = drop.authorHandle || (isUserDrop ? userProfile.username : 'student');

        const moments = dropList.map((d) => {
          const isDUser = isCurrentUser(d);
          const validMomThumb = d.thumbnailUri && !isVideoUrl(d.thumbnailUri) ? d.thumbnailUri : undefined;
          return {
            id: d.id,
            mediaUri: d.mediaUri,
            thumbnailUri: validMomThumb,
            mediaType: d.mediaType,
            videoUri: d.videoUri,
            caption: d.caption,
            location: d.location || 'Campus Quad',
            createdAt: `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`,
            sparksEarned: d.sparksEarned,
            authorName: d.authorName || (isDUser ? userProfile.name : 'Campus Student'),
            authorHandle: d.authorHandle || (isDUser ? userProfile.username : 'student'),
            authorAvatar: d.authorAvatar || (isDUser ? userProfile.avatarUri : undefined),
          };
        });

        const validPrimaryThumb = drop.thumbnailUri && !isVideoUrl(drop.thumbnailUri) ? drop.thumbnailUri : undefined;

        const record: StampDayRecord = {
          dateString: dayStr,
          dayNumber: day,
          hasDrop: true,
          thumbnailUri: validPrimaryThumb,
          mediaUri: drop.mediaUri,
          mediaType: drop.mediaType,
          videoUri: drop.videoUri,
          promptTitle: drop.promptTitle,
          caption: drop.caption,
          location: drop.location,
          sparksEarned: drop.sparksEarned,
          tiltDeg: drop.tiltDeg,
          authorName: effectiveName,
          authorHandle: effectiveHandle,
          authorAvatar: effectiveAvatar,
          moments,
          dropCount: moments.length,
        };
        days.push(record);
        stampedDays.push(record);
      } else {
        days.push({
          dateString: dayStr,
          dayNumber: day,
          hasDrop: false,
        });
      }
    }

    // 6. Top Fan Source Data / Latest Stamps:
    // Collect all drops that exist up to today across all stamped days
    const validPastDrops: UserDropHistoryItem[] = [];
    dropsByDay.forEach((dayDrops) => {
      dayDrops.forEach((item) => {
        if (item.year < currentYear) validPastDrops.push(item);
        else if (item.year === currentYear && item.month < currentMonth) validPastDrops.push(item);
        else if (item.year === currentYear && item.month === currentMonth && item.day <= currentDay) validPastDrops.push(item);
      });
    });

    // Also include any past months from mock archive if viewing earlier months
    MOCK_USER_STAMP_ARCHIVE.forEach((item) => {
      if (item.year < currentYear || (item.year === currentYear && item.month < currentMonth)) {
        if (!validPastDrops.some((d) => d.id === item.id)) {
          validPastDrops.push(item);
        }
      }
    });

    const allCompletedDrops = [...validPastDrops];
    allCompletedDrops.sort((a, b) => {
      const dateA = new Date(a.year, a.month, a.day).getTime();
      const dateB = new Date(b.year, b.month, b.day).getTime();
      return dateB - dateA;
    });

    const latestStamps: StampDayRecord[] = allCompletedDrops.slice(0, 5).map((d) => {
      const isUDrop = isCurrentUser(d);
      return {
        dateString: `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`,
        dayNumber: d.day,
        hasDrop: true,
        thumbnailUri: d.thumbnailUri,
        mediaUri: d.mediaUri,
        mediaType: d.mediaType,
        videoUri: d.videoUri,
        promptTitle: d.promptTitle,
        caption: d.caption,
        sparksEarned: d.sparksEarned,
        tiltDeg: d.tiltDeg,
        authorName: isUDrop ? userProfile.name : d.authorName,
        authorHandle: isUDrop ? userProfile.username : d.authorHandle,
        authorAvatar: isUDrop ? userProfile.avatarUri : d.authorAvatar,
      };
    });

    const monthNum = selectedMonth + 1;
    const monthNumberStr = monthNum < 10 ? `0${monthNum}` : `${monthNum}`;

    return {
      year: selectedYear,
      month: selectedMonth,
      monthName: MONTH_NAMES[selectedMonth],
      monthNumberStr,
      daysInMonth,
      firstDayOfWeek,
      days,
      stampedDays,
      latestStamps,
      streakCount: Math.max(streakCount, 4),
      totalMinted: Math.max(12, allCompletedDrops.length),
    };
  }, [selectedYear, selectedMonth, remoteArchiveDrops, userDrop, vaultDrops, pebbleMoments, hasDroppedToday, streakCount]);

  const nowReal = new Date();
  const activeYear = nowReal.getFullYear();
  const activeMonth = nowReal.getMonth();
  const isCurrentMonth = selectedYear === activeYear && selectedMonth === activeMonth;
  const isFutureMonth =
    selectedYear > activeYear || (selectedYear === activeYear && selectedMonth > activeMonth);

  return {
    archiveData,
    selectedYear,
    selectedMonth,
    goToPrevMonth,
    goToNextMonth,
    goToToday,
    viewMode,
    setViewMode,
    todayDayNumber: nowReal.getDate(),
    isCurrentMonth,
    isFutureMonth,
  };
}
