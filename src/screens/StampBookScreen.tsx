import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  useWindowDimensions,
  StatusBar,
  Platform,
  Animated,
  PanResponder,
  ScrollView,
  LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { ChevronLeft, ChevronRight, Sparkles, Calendar, Film, Camera, Heart } from 'lucide-react-native';
import { useUserStampArchive } from '../hooks/useUserStampArchive';
import { PostageStamp } from '../components/stamp/PostageStamp';
import { StampInspectModal } from '../components/stamp/StampInspectModal';
import { StampDayRecord, StampMomentItem } from '../types/stamp';
import { NavTabKey } from '../components/navigation/FloatingNavBar';
import { isVideoUrl } from '../utils/thumbnailHelper';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_PADDING = 14;
const COL_GAP = 6;
const ROW_GAP = 7;
const INITIAL_CELL_WIDTH = Math.floor((SCREEN_WIDTH - GRID_PADDING * 2 - COL_GAP * 6) / 7);
const INITIAL_CELL_HEIGHT = 72;

const WEEKDAY_NAMES = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

type MemoryFilterKey = 'all' | 'photos' | 'videos';

interface StampBookScreenProps {
  onNavigateTab?: (tab: NavTabKey) => void;
  onSnapAction?: () => void;
  onOpenProfile?: () => void;
}

export const StampBookScreen: React.FC<StampBookScreenProps> = React.memo(({
  onNavigateTab,
  onSnapAction,
  onOpenProfile,
}) => {
  const { width: winWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const responsiveCellWidth = Math.floor((winWidth - GRID_PADDING * 2 - COL_GAP * 6) / 7);
  const responsiveCellHeight = Math.max(58, Math.min(76, Math.round(responsiveCellWidth * 1.48)));
  const {
    archiveData,
    selectedYear,
    selectedMonth,
    goToPrevMonth,
    goToNextMonth,
    goToToday,
    todayDayNumber,
    isCurrentMonth,
    isFutureMonth,
  } = useUserStampArchive();

  const [selectedStamp, setSelectedStamp] = useState<StampDayRecord | null>(null);
  const [activeFilter, setActiveFilter] = useState<MemoryFilterKey>('all');
  const [heroPhotoVariant, setHeroPhotoVariant] = useState<number>(0);

  const handleFilterSelect = useCallback((filter: MemoryFilterKey) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setActiveFilter(filter);
  }, []);

  // Compute month statistics for live count displays & responsive badges
  const monthStats = useMemo(() => {
    let totalMoments = 0;
    let photoCount = 0;
    let videoCount = 0;
    let activeDaysCount = 0;

    archiveData.days.forEach((day) => {
      if (!day.hasDrop || !day.moments || day.moments.length === 0) return;
      let dayHasMatch = false;

      day.moments.forEach((m) => {
        totalMoments++;
        const isVid =
          m.mediaType === 'video' ||
          Boolean(m.videoUri) ||
          isVideoUrl(m.mediaUri) ||
          isVideoUrl(m.thumbnailUri);
        if (isVid) {
          videoCount++;
        } else {
          photoCount++;
        }

        if (activeFilter === 'all') {
          dayHasMatch = true;
        } else if (activeFilter === 'photos' && !isVid) {
          dayHasMatch = true;
        } else if (activeFilter === 'videos' && isVid) {
          dayHasMatch = true;
        }
      });

      if (dayHasMatch) activeDaysCount++;
    });

    return { totalMoments, photoCount, videoCount, activeDaysCount };
  }, [archiveData, activeFilter]);

  // Animation values for smooth month transitions
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const isCurrentMonthRef = useRef(isCurrentMonth);
  isCurrentMonthRef.current = isCurrentMonth;

  const goToPrevMonthRef = useRef(goToPrevMonth);
  goToPrevMonthRef.current = goToPrevMonth;

  const goToNextMonthRef = useRef(goToNextMonth);
  goToNextMonthRef.current = goToNextMonth;

  const isTransitioningRef = useRef(false);

  const handleTransition = useCallback(
    (direction: 'next' | 'prev') => {
      if (isTransitioningRef.current) return;
      const isNext = direction === 'next';

      if (isNext && isCurrentMonthRef.current) {
        Animated.sequence([
          Animated.timing(slideAnim, {
            toValue: -16,
            duration: 80,
            useNativeDriver: true,
          }),
          Animated.spring(slideAnim, {
            toValue: 0,
            friction: 5,
            tension: 130,
            useNativeDriver: true,
          }),
        ]).start();
        return;
      }

      isTransitioningRef.current = true;
      const exitTarget = isNext ? -SCREEN_WIDTH * 0.32 : SCREEN_WIDTH * 0.32;
      const enterFrom = isNext ? SCREEN_WIDTH * 0.32 : -SCREEN_WIDTH * 0.32;

      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: exitTarget,
          duration: 130,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 0.1,
          duration: 130,
          useNativeDriver: true,
        }),
      ]).start(() => {
        if (isNext) {
          goToNextMonthRef.current();
        } else {
          goToPrevMonthRef.current();
        }

        slideAnim.setValue(enterFrom);

        Animated.parallel([
          Animated.spring(slideAnim, {
            toValue: 0,
            friction: 8,
            tension: 70,
            useNativeDriver: true,
          }),
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 170,
            useNativeDriver: true,
          }),
        ]).start(() => {
          isTransitioningRef.current = false;
        });
      });
    },
    [slideAnim, fadeAnim]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_, gestureState) => {
          if (isTransitioningRef.current) return false;
          return (
            Math.abs(gestureState.dx) > 16 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
          );
        },
        onMoveShouldSetPanResponderCapture: (_, gestureState) => {
          if (isTransitioningRef.current) return false;
          return (
            Math.abs(gestureState.dx) > 22 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.7
          );
        },
        onPanResponderMove: (_, gestureState) => {
          if (isTransitioningRef.current) return;
          const { dx } = gestureState;

          if (dx < 0 && isCurrentMonthRef.current) {
            slideAnim.setValue(dx * 0.18);
            fadeAnim.setValue(1);
          } else {
            slideAnim.setValue(dx * 0.65);
            const progress = Math.min(1, Math.abs(dx) / (SCREEN_WIDTH * 0.7));
            fadeAnim.setValue(Math.max(0.65, 1 - progress * 0.35));
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (isTransitioningRef.current) return;
          const { dx, vx } = gestureState;
          const SWIPE_THRESHOLD = 45;
          const VELOCITY_THRESHOLD = 0.25;

          if (dx < -SWIPE_THRESHOLD || vx < -VELOCITY_THRESHOLD) {
            if (isCurrentMonthRef.current) {
              Animated.spring(slideAnim, {
                toValue: 0,
                friction: 6,
                tension: 90,
                useNativeDriver: true,
              }).start();
            } else {
              handleTransition('next');
            }
            return;
          }

          if (dx > SWIPE_THRESHOLD || vx > VELOCITY_THRESHOLD) {
            handleTransition('prev');
            return;
          }

          Animated.parallel([
            Animated.spring(slideAnim, {
              toValue: 0,
              friction: 7,
              tension: 80,
              useNativeDriver: true,
            }),
            Animated.timing(fadeAnim, {
              toValue: 1,
              duration: 140,
              useNativeDriver: true,
            }),
          ]).start();
        },
        onPanResponderTerminate: () => {
          Animated.parallel([
            Animated.spring(slideAnim, {
              toValue: 0,
              friction: 7,
              tension: 80,
              useNativeDriver: true,
            }),
            Animated.timing(fadeAnim, {
              toValue: 1,
              duration: 140,
              useNativeDriver: true,
            }),
          ]).start();
        },
      }),
    [handleTransition, slideAnim, fadeAnim]
  );

  // Group days into 7-day week rows strictly limited to the required weeks for the month
  const weekRows = useMemo(() => {
    const firstDayOfWeek = archiveData.firstDayOfWeek;
    const daysInPrevMonth = new Date(selectedYear, selectedMonth, 0).getDate();

    const prevCells: Array<{
      key: string;
      dayNumber: number;
      isPad: boolean;
      record?: StampDayRecord;
    }> = [];
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      prevCells.push({
        key: `prev-${daysInPrevMonth - i}`,
        dayNumber: daysInPrevMonth - i,
        isPad: true,
      });
    }

    const currentCells: Array<{
      key: string;
      dayNumber: number;
      isPad: boolean;
      record?: StampDayRecord;
    }> = archiveData.days.map((day) => {
      if (!day.hasDrop || !day.moments || day.moments.length === 0) {
        return {
          key: day.dateString,
          dayNumber: day.dayNumber,
          isPad: false,
          record: { ...day, hasDrop: false, moments: [], dropCount: 0 },
        };
      }

      // Apply active filter to this day's moments
      let filteredMoments: StampMomentItem[] = [];
      if (activeFilter === 'photos') {
        filteredMoments = day.moments.filter(
          (m) =>
            (m.mediaType === 'image' || !m.mediaType) &&
            !m.videoUri &&
            !isVideoUrl(m.mediaUri) &&
            !isVideoUrl(m.thumbnailUri)
        );
      } else if (activeFilter === 'videos') {
        filteredMoments = day.moments.filter(
          (m) =>
            m.mediaType === 'video' ||
            Boolean(m.videoUri) ||
            isVideoUrl(m.mediaUri) ||
            isVideoUrl(m.thumbnailUri)
        );
      } else {
        filteredMoments = [...day.moments];
      }

      if (filteredMoments.length === 0) {
        return {
          key: day.dateString,
          dayNumber: day.dayNumber,
          isPad: false,
          record: { ...day, hasDrop: false, moments: [], dropCount: 0 },
        };
      }

      // Primary moment to display on the calendar card thumbnail
      const primary = filteredMoments[0];
      const filteredRecord: StampDayRecord = {
        ...day,
        hasDrop: true,
        thumbnailUri: primary.thumbnailUri || primary.mediaUri,
        mediaUri: primary.mediaUri,
        mediaType: primary.mediaType,
        videoUri: primary.videoUri,
        caption: primary.caption || day.caption,
        location: primary.location || day.location,
        moments: filteredMoments,
        dropCount: filteredMoments.length,
      };

      return {
        key: day.dateString,
        dayNumber: day.dayNumber,
        isPad: false,
        record: filteredRecord,
      };
    });

    const totalFilled = prevCells.length + currentCells.length;
    const numWeeks = Math.ceil(totalFilled / 7);

    const trailingCount = numWeeks * 7 - totalFilled;
    const nextCells: Array<{
      key: string;
      dayNumber: number;
      isPad: boolean;
      record?: StampDayRecord;
    }> = [];
    for (let i = 1; i <= trailingCount; i++) {
      nextCells.push({
        key: `next-${i}`,
        dayNumber: i,
        isPad: true,
      });
    }

    const allCells = [...prevCells, ...currentCells, ...nextCells];
    const rows: Array<typeof allCells> = [];
    for (let i = 0; i < numWeeks; i++) {
      rows.push(allCells.slice(i * 7, (i + 1) * 7));
    }
    return rows;
  }, [selectedYear, selectedMonth, archiveData, activeFilter]);

  const [cellDimensions, setCellDimensions] = useState({
    width: responsiveCellWidth,
    height: responsiveCellHeight,
  });

  const handleGridLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      const numRows = weekRows.length || 5;
      const totalGapY = (numRows - 1) * ROW_GAP;
      const totalGapX = 6 * COL_GAP;
      const calculatedW = Math.floor((width - totalGapX) / 7);
      const targetH = Math.min(Math.floor((height - totalGapY) / numRows), 74);
      if (calculatedW > 0 && targetH > 0) {
        setCellDimensions((prev) => {
          if (prev.width === calculatedW && prev.height === targetH) return prev;
          return { width: calculatedW, height: targetH };
        });
      }
    },
    [weekRows.length]
  );

  const activeFilterCount =
    activeFilter === 'photos'
      ? monthStats.photoCount
      : activeFilter === 'videos'
      ? monthStats.videoCount
      : monthStats.totalMoments;

  // Month-inspired Seasonal Doodle Theme Info & Themed Artwork (all 12 months for 2026 & 2027+)
  const monthDoodle = useMemo(() => {
    switch (selectedMonth) {
      case 0: // January
        return {
          accentColor: '#334155',
          doodleEmoji: '✨❄️☕',
          scriptNote: 'Fresh Start ✨',
          heroImages: [
            require('../../assets/december_cat_blanket.jpg'),
            require('../../assets/december_hot_cocoa.jpg'),
            require('../../assets/december_blep_cat.jpg'),
          ],
        };
      case 1: // February
        return {
          accentColor: '#E11D48',
          doodleEmoji: '💌🧣☕',
          scriptNote: 'Cozy Days 💌',
          heroImages: [
            require('../../assets/december_hot_cocoa.jpg'),
            require('../../assets/december_blep_cat.jpg'),
          ],
        };
      case 2: // March
        return {
          accentColor: '#059669',
          doodleEmoji: '🌿🌤️🎧',
          scriptNote: 'Early Spring 🌿',
          heroImages: [
            require('../../assets/november_latte.jpg'),
            { uri: 'https://images.unsplash.com/photo-1490750967868-88aa4486c946?w=600&auto=format&fit=crop&q=80' },
          ],
        };
      case 3: // April
        return {
          accentColor: '#DB2777',
          doodleEmoji: '🌸🍃🍓',
          scriptNote: 'Cherry Blossom 🌸',
          heroImages: [
            { uri: 'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=600&auto=format&fit=crop&q=80' },
            { uri: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=600&auto=format&fit=crop&q=80' },
          ],
        };
      case 4: // May
        return {
          accentColor: '#D97706',
          doodleEmoji: '☀️🌻📚',
          scriptNote: 'Golden Finals ☀️',
          heroImages: [
            { uri: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&auto=format&fit=crop&q=80' },
            require('../../assets/november_latte.jpg'),
          ],
        };
      case 5: // June
        return {
          accentColor: '#0284C7',
          doodleEmoji: '🌧️☕🎧',
          scriptNote: 'Rainy Window 🌧️',
          heroImages: [
            require('../../assets/december_hot_cocoa.jpg'),
            { uri: 'https://images.unsplash.com/photo-1515694346937-94d85e41e6f0?w=600&auto=format&fit=crop&q=80' },
          ],
        };
      case 6: // July
        return {
          accentColor: '#0D9488',
          doodleEmoji: '🌊☁️📷',
          scriptNote: 'Monsoon Skies ☁️',
          heroImages: [
            { uri: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=600&auto=format&fit=crop&q=80' },
            require('../../assets/december_cat_blanket.jpg'),
          ],
        };
      case 7: // August
        return {
          accentColor: '#4F46E5',
          doodleEmoji: '🎒🎧✨',
          scriptNote: 'New Semester 🎒',
          heroImages: [
            { uri: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=600&auto=format&fit=crop&q=80' },
            require('../../assets/november_latte.jpg'),
          ],
        };
      case 8: // September
        return {
          accentColor: '#1E40AF',
          doodleEmoji: '🎒🍂☕',
          scriptNote: 'Autumn Quad 🎒',
          heroImages: [
            require('../../assets/november_cat_leaves.jpg'),
            require('../../assets/november_latte.jpg'),
          ],
        };
      case 9: // October
        return {
          accentColor: '#EA580C',
          doodleEmoji: '🎃🍂👻',
          scriptNote: 'Spooky Season 🎃',
          heroImages: [
            { uri: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80' },
            require('../../assets/november_cat_leaves.jpg'),
          ],
        };
      case 10: // November
        return {
          accentColor: '#1E40AF',
          doodleEmoji: '🍁☕🧣',
          scriptNote: 'Late Autumn 🍁',
          heroImages: [
            require('../../assets/november_cat_leaves.jpg'),
            require('../../assets/november_latte.jpg'),
          ],
        };
      case 11: // December
      default:
        return {
          accentColor: '#0284C7',
          doodleEmoji: '❄️☕🌲',
          scriptNote: 'Winter Frost ❄️',
          heroImages: [
            require('../../assets/december_blep_cat.jpg'),
            require('../../assets/december_cat_blanket.jpg'),
            require('../../assets/december_hot_cocoa.jpg'),
          ],
        };
    }
  }, [selectedMonth]);

  const activeHeroImage = useMemo(() => {
    const list = monthDoodle.heroImages;
    return list[heroPhotoVariant % list.length];
  }, [monthDoodle, heroPhotoVariant]);

  const heroDateDisplay = isCurrentMonth ? todayDayNumber : 1;
  const heroDayOfWeek = useMemo(() => {
    const WEEKDAYS_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const d = new Date(selectedYear, selectedMonth, heroDateDisplay);
    return WEEKDAYS_SHORT[d.getDay()];
  }, [selectedYear, selectedMonth, heroDateDisplay]);

  const onNavigateTabRef = useRef(onNavigateTab);
  onNavigateTabRef.current = onNavigateTab;
  const diarySwipeResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_evt, g) =>
        g.dx > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.25,
      onMoveShouldSetPanResponder: (_evt, g) =>
        g.dx > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.25,
      onPanResponderRelease: (_evt, g) => {
        if (g.dx > 45 || g.vx > 0.35) {
          try {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          } catch {}
          onNavigateTabRef.current?.('feed');
        }
      },
    })
  ).current;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']} {...diarySwipeResponder.panHandlers}>
      <StatusBar barStyle="dark-content" {...({ backgroundColor: '#F8F8FA' } as any)} />

      {/* Top Header Bar */}
      <View style={styles.topAppBar}>
        <View style={styles.brandTitleRow}>
          <Text style={styles.brandTitleText}>Campus Diary</Text>
          <View style={styles.sparkleDot}>
            <Sparkles size={11} color="#6366F1" />
          </View>
        </View>

        {/* "Today" Jump Pill (Inspired by Image 1) */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={goToToday}
          style={styles.todayPillBtn}
        >
          <Text style={styles.todayPillText}>Today</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(106, insets.bottom + 84) },
        ]}
      >
        {/* ============================================================ */}
        {/* 1. HERO GOOGLE-DOODLE BANNER (Music Player Style Faded Image) */}
        {/* ============================================================ */}
        <View style={styles.doodleCardOuter}>
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              } catch {}
              setHeroPhotoVariant((v) => (v + 1) % Math.max(1, monthDoodle.heroImages.length));
            }}
            style={styles.doodleCardInner}
          >
            {/* Faded Artwork on Right Edge (Music Player Style Dissolve) */}
            <View style={styles.heroArtworkWrapper} pointerEvents="none">
              <Image
                source={
                  typeof activeHeroImage === 'number'
                    ? activeHeroImage
                    : { uri: (activeHeroImage as any).uri }
                }
                style={styles.heroArtworkImage}
                resizeMode="cover"
              />
              {/* Soft Linear Gradient Dissolve strictly on the Left Edge (Music Player Style) */}
              <LinearGradient
                colors={[
                  '#FFFFFF',
                  'rgba(255, 255, 255, 0.85)',
                  'rgba(255, 255, 255, 0.3)',
                  'transparent',
                ]}
                locations={[0, 0.35, 0.7, 1.0]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 0.32, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </View>

            {/* Top Info Header */}
            <View style={styles.doodleHeaderRow}>
              <View>
                <Text style={styles.doodleYearText}>{selectedYear}</Text>
                <Text style={styles.doodleMonthName}>
                  {archiveData.monthName.toUpperCase()}
                </Text>
                <Text style={styles.doodleDayOfYearText}>
                  {activeFilter === 'videos'
                    ? `${monthStats.videoCount} Clips · ${monthStats.activeDaysCount} Days`
                    : activeFilter === 'photos'
                    ? `${monthStats.photoCount} Photos · ${monthStats.activeDaysCount} Days`
                    : `${monthStats.totalMoments} Moments · ${heroDayOfWeek}`}
                </Text>
              </View>
            </View>

            {/* Giant Stylized Date & Doodle Emojis */}
            <View style={styles.heroDateAndArtRow}>
              {/* Massive Stylized Date Number (Like 28 in Image 1) */}
              <View style={styles.giantDateWrapper}>
                <Text style={[styles.giantDateNumber, { color: monthDoodle.accentColor }]}>
                  {heroDateDisplay}
                </Text>
                {/* Floating Doodle Stickers */}
                <Text style={styles.floatingDoodleEmojis}>{monthDoodle.doodleEmoji}</Text>
              </View>
            </View>
          </TouchableOpacity>
        </View>

        {/* ============================================================ */}
        {/* 2. FILTER PILLS ROW (All, Photos, 15s Clips - from Image 1) */}
        {/* ============================================================ */}
        <View style={styles.filterPillsScrollRow}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleFilterSelect('all')}
            style={[styles.filterPill, activeFilter === 'all' && styles.filterPillActive]}
          >
            <Text style={[styles.filterPillText, activeFilter === 'all' && styles.filterPillTextActive]}>
              All Memories {monthStats.totalMoments > 0 ? `(${monthStats.totalMoments})` : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleFilterSelect('photos')}
            style={[styles.filterPill, activeFilter === 'photos' && styles.filterPillActive]}
          >
            <Camera size={13} color={activeFilter === 'photos' ? '#FFFFFF' : '#4B5563'} />
            <Text style={[styles.filterPillText, activeFilter === 'photos' && styles.filterPillTextActive]}>
              Photos {monthStats.photoCount > 0 ? `(${monthStats.photoCount})` : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleFilterSelect('videos')}
            style={[styles.filterPill, activeFilter === 'videos' && styles.filterPillActive]}
          >
            <Film size={13} color={activeFilter === 'videos' ? '#FFFFFF' : '#4B5563'} />
            <Text style={[styles.filterPillText, activeFilter === 'videos' && styles.filterPillTextActive]}>
              15s Clips {monthStats.videoCount > 0 ? `(${monthStats.videoCount})` : ''}
            </Text>
          </TouchableOpacity>
        </View>

        {/* ============================================================ */}
        {/* 3. MONTH SWITCHER HEADER (Inspired by Image 1 & 2)          */}
        {/* ============================================================ */}
        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.pagedMonthSection,
            {
              transform: [{ translateX: slideAnim }],
              opacity: fadeAnim,
            },
          ]}
        >
          <View style={styles.monthHeaderRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTransition('prev')}
              style={styles.monthNavButton}
              accessibilityLabel="Previous month"
            >
              <ChevronLeft size={18} color="#2563EB" strokeWidth={2.4} />
            </TouchableOpacity>

            <View style={styles.monthCenterTitleBlock}>
              <Text style={styles.monthCenterTitleText}>
                {archiveData.monthName} {selectedYear}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleTransition('next')}
              style={[
                styles.monthNavButton,
                isCurrentMonth && styles.monthNavButtonDisabled,
              ]}
              accessibilityLabel="Next month"
            >
              <ChevronRight
                size={18}
                color={isCurrentMonth ? '#CBD5E1' : '#2563EB'}
                strokeWidth={2.4}
              />
            </TouchableOpacity>
          </View>

          {/* ============================================================ */}
          {/* 4. 7-COLUMN CALENDAR GRID (From Image 2 with ②/③ Badges)     */}
          {/* ============================================================ */}
          <View style={styles.calendarContainer}>
            {/* Weekdays Row: S M T W T F S */}
            <View style={styles.weekdaysHeaderRow}>
              {WEEKDAY_NAMES.map((weekday, idx) => (
                <View key={`wd-${idx}`} style={styles.weekdayCell}>
                  <Text style={styles.weekdayLabel}>{weekday}</Text>
                </View>
              ))}
            </View>

            {/* Dynamic Flex Week Rows */}
            <View style={styles.calendarGrid} onLayout={handleGridLayout}>
              {weekRows.map((week, rowIdx) => (
                <View key={`row-${rowIdx}`} style={styles.weekRow}>
                  {week.map((cell) => {
                    if (cell.isPad) {
                      return (
                        <View key={cell.key} style={styles.dayCellWrapper}>
                          <View style={styles.mutedDayBox}>
                            <Text style={styles.mutedDayText}>{cell.dayNumber}</Text>
                          </View>
                        </View>
                      );
                    }

                    const day = cell.record!;
                    const isToday = isCurrentMonth && day.dayNumber === todayDayNumber;
                    const isFuture =
                      isFutureMonth || (isCurrentMonth && day.dayNumber > todayDayNumber);

                    return (
                      <View key={cell.key} style={styles.dayCellWrapper}>
                        {isFuture ? (
                          <View style={styles.emptyDayBox}>
                            <Text style={styles.mutedDayText}>{day.dayNumber}</Text>
                          </View>
                        ) : day.hasDrop ? (
                          <PostageStamp
                            record={day}
                            size="grid"
                            customWidth={cellDimensions.width}
                            customHeight={cellDimensions.height}
                            isToday={isToday}
                            showDayNumber={true}
                            onPress={setSelectedStamp}
                          />
                        ) : isToday ? (
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={onSnapAction}
                            style={[styles.emptyDayBox, styles.todayEmptyDayBox]}
                            accessibilityLabel="Drop today's moment"
                          >
                            <Text style={[styles.emptyDayNumber, styles.todayDayNumber]}>
                              {day.dayNumber}
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={styles.emptyDayBox}>
                            <Text style={styles.emptyDayNumber}>{day.dayNumber}</Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </Animated.View>
      </ScrollView>

      {/* Multi-Media Day Revisit Inspector Modal */}
      <StampInspectModal
        stamp={selectedStamp}
        visible={!!selectedStamp}
        onClose={() => setSelectedStamp(null)}
      />
    </SafeAreaView>
  );
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8F8FA',
  },
  topAppBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: GRID_PADDING + 4,
    paddingTop: 4,
    paddingBottom: 8,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  brandTitleText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#1E3A8A', // Classic editorial deep blue matching CapLog in Image 1
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    fontStyle: 'italic',
    letterSpacing: -0.4,
  },
  sparkleDot: {
    marginLeft: 2,
    marginTop: -4,
  },
  todayPillBtn: {
    paddingHorizontal: 14,
    paddingVertical: 5.5,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    ...Platform.select({
      ios: {
        shadowColor: '#1E3A8A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  todayPillText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  scrollContent: {
    paddingBottom: 110, // Buffer clearing the floating capsule dock cleanly
  },

  // 1. Hero Google-Doodle Card (From Image 1)
  doodleCardOuter: {
    paddingHorizontal: GRID_PADDING,
    marginBottom: 12,
  },
  doodleCardInner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    position: 'relative',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#1E3A8A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  doodleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  doodleYearText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E3A8A',
    letterSpacing: 0.5,
  },
  doodleMonthName: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1E40AF',
    letterSpacing: -0.5,
    marginTop: -2,
  },
  doodleDayOfYearText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#6B7280',
    marginTop: 1,
    textTransform: 'uppercase',
  },

  heroDateAndArtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    zIndex: 2,
  },
  giantDateWrapper: {
    position: 'relative',
  },
  giantDateNumber: {
    fontSize: 78,
    fontWeight: '900',
    lineHeight: 82,
    letterSpacing: -2.5,
    fontFamily: Platform.select({ ios: 'Syne', default: undefined }),
  },
  floatingDoodleEmojis: {
    fontSize: 16,
    marginTop: -6,
    marginLeft: 4,
  },

  // Faded Artwork on Right Edge (Music Player Style Dissolve)
  heroArtworkWrapper: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: '64%',
    overflow: 'hidden',
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
  },
  heroArtworkImage: {
    width: '100%',
    height: '100%',
  },

  // 2. Filter Pills
  filterPillsScrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: GRID_PADDING,
    marginBottom: 10,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
  },
  filterPillActive: {
    backgroundColor: '#1E3A8A',
    borderColor: '#1E3A8A',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },

  // 3. Month Switcher
  pagedMonthSection: {
    width: '100%',
  },
  monthHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: GRID_PADDING + 2,
    marginBottom: 8,
  },
  monthCenterTitleBlock: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  monthCenterTitleText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1E3A8A',
  },
  monthCenterSubText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#60A5FA',
  },
  monthNavButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    ...Platform.select({
      ios: {
        shadowColor: '#1E3A8A',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 3,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  monthNavButtonDisabled: {
    opacity: 0.4,
  },

  // 4. 7-Column Grid
  calendarContainer: {
    paddingHorizontal: GRID_PADDING,
  },
  weekdaysHeaderRow: {
    flexDirection: 'row',
    columnGap: 6,
    marginBottom: 6,
    paddingBottom: 4,
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
  },
  calendarGrid: {
    rowGap: 7,
  },
  weekRow: {
    flexDirection: 'row',
    columnGap: 6,
    alignItems: 'center',
    height: 72,
  },
  dayCellWrapper: {
    flex: 1,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyDayBox: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayEmptyDayBox: {
    borderColor: '#3B82F6',
    borderStyle: 'dashed',
    borderWidth: 1.8,
    backgroundColor: 'rgba(59, 130, 246, 0.06)',
  },
  todayDayNumber: {
    color: '#2563EB',
    fontWeight: '900',
    fontSize: 13,
  },
  emptyDayNumber: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  mutedDayBox: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutedDayText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#CBD5E1',
  },
});
