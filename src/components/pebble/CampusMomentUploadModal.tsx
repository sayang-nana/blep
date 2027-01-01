import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  Platform,
  Dimensions,
  useWindowDimensions,
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Video, ResizeMode } from '../quad/SafeVideo';
import Svg, { Path, Rect } from 'react-native-svg';
import { useVaultStore } from '../../store/vaultStore';
import { lookupProfileExactByHandle, fetchRemoteProfilesList } from '../../services/backendService';
import type { PebbleClipStyle, PebbleTaggedFriend } from '../../types/pebble';
import { BookmarkCharmClip, BOOKMARK_CLIP_PRESETS } from './BookmarkCharmClip';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

/**
 * Pure Vector Squircle Overlay:
 * 1. Fills the 4 outer corner wedges outside radius R with solid #09090B to mask camera bleed.
 * 2. Draws the rounded squircle outline (radius R) as a pure SVG vector stroke.
 * This completely replaces native View borders, eliminating Android's rectangular hairline / double-border bug.
 */
const ViewfinderSquircleOverlay: React.FC<{
  width: number;
  height: number;
  radius: number;
  isRecording: boolean;
}> = ({ width, height, radius, isRecording }) => {
  const r = radius;
  const strokeColor = isRecording ? '#EF4444' : 'rgba(255, 255, 255, 0.45)';
  const strokeW = isRecording ? 2.5 : 2;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {/* 1. Top-Left Inverted Corner Wedge */}
        <Path d={`M 0 0 L ${r} 0 A ${r} ${r} 0 0 0 0 ${r} Z`} fill="#09090B" />

        {/* 2. Top-Right Inverted Corner Wedge */}
        <Path d={`M ${width} 0 L ${width - r} 0 A ${r} ${r} 0 0 1 ${width} ${r} Z`} fill="#09090B" />

        {/* 3. Bottom-Left Inverted Corner Wedge */}
        <Path d={`M 0 ${height} L 0 ${height - r} A ${r} ${r} 0 0 1 ${r} ${height} Z`} fill="#09090B" />

        {/* 4. Bottom-Right Inverted Corner Wedge */}
        <Path d={`M ${width} ${height} L ${width} ${height - r} A ${r} ${r} 0 0 0 ${width - r} ${height} Z`} fill="#09090B" />

        {/* 5. Pure Squircle Guide Stroke (100% Vector, Zero Rectangular Hairline) */}
        <Rect
          x={strokeW / 2}
          y={strokeW / 2}
          width={width - strokeW}
          height={height - strokeW}
          rx={r}
          ry={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeW}
        />
      </Svg>
    </View>
  );
};

// Dynamic 8:9 Frame Dimensions (Matches Lately Pebble Deck Exactly)
const MAX_VF_HEIGHT = Math.min(SCREEN_HEIGHT - 250, 440);
const RAW_WIDTH = Math.min(
  SCREEN_WIDTH - 28,
  Math.round(MAX_VF_HEIGHT * (8 / 9)),
  352
);
const VIEWFINDER_WIDTH = Math.floor(RAW_WIDTH / 4) * 4;
const VIEWFINDER_HEIGHT = Math.round(VIEWFINDER_WIDTH * (9 / 8)); // Matches 8:9 Pebble Card
const CAMERA_SURFACE_HEIGHT = Math.round(VIEWFINDER_WIDTH * (4 / 3)); // Native 3:4 sensor height (no horizontal zoom crop)

const DEFAULT_CAMPUS_LOCATIONS = [
  '📚 Library',
  '☕ Canteen',
  '💻 CS Lab',
  '🏠 Hostel',
  '🎾 Sports Quad',
  '🎨 Studio',
  '🏛️ Student Union',
  '🌿 Campus Lawn',
];

/**
 * Automatically crops any photo to exact 4:5 portrait ratio (centered)
 * so what the user sees inside the 4:5 viewfinder is 100% what is captured.
 */
async function cropTo4By5(
  photoUri: string,
  width?: number,
  height?: number,
  flipHorizontal: boolean = false,
  viewfinderCenterYRatio?: number
): Promise<string> {
  try {
    const manipActions: ImageManipulator.Action[] = [];
    if (flipHorizontal) {
      manipActions.push({ flip: ImageManipulator.FlipType.Horizontal });
    }

    if (width && height) {
      const targetRatio = 8 / 9; // Matches 8:9 Pebble Card & Viewfinder
      const currentRatio = width / height;

      if (currentRatio > targetRatio + 0.01) {
        // Wider than 4:5 -> crop width symmetrically from center
        const targetWidth = Math.round(height * targetRatio);
        const originX = Math.round((width - targetWidth) / 2);
        manipActions.push({
          crop: {
            originX,
            originY: 0,
            width: targetWidth,
            height,
          },
        });
      } else if (currentRatio < targetRatio - 0.01) {
        // Taller than 4:5 -> crop height aligned with viewfinder framing
        const targetHeight = Math.round(width / targetRatio);
        const centerY =
          viewfinderCenterYRatio != null
            ? Math.round(height * viewfinderCenterYRatio)
            : Math.round(height / 2);
        let originY = Math.round(centerY - targetHeight / 2);
        originY = Math.max(0, Math.min(height - targetHeight, originY));
        manipActions.push({
          crop: {
            originX: 0,
            originY,
            width,
            height: targetHeight,
          },
        });
      }
    }

    if (manipActions.length > 0) {
      const result = await ImageManipulator.manipulateAsync(
        photoUri,
        manipActions,
        { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
      );
      if (result?.uri) return result.uri;
    }
  } catch (err) {
    console.warn('cropTo4By5 error:', err);
  }
  return photoUri;
}

export interface CapturedMomentPayload {
  uri: string;
  mediaType: 'photo' | 'video';
  videoUri?: string;
  isMirrored?: boolean;
  audience?: 'campus' | 'friends';
  caption?: string;
  location?: string;
  taggedFriends?: PebbleTaggedFriend[];
  clipStyle?: PebbleClipStyle;
}

interface CampusMomentUploadModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (moment: CapturedMomentPayload) => void;
}

export const CampusMomentUploadModal: React.FC<CampusMomentUploadModalProps> = ({
  visible,
  onClose,
  onSubmit,
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const [previewSlotSize, setPreviewSlotSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const maxPreviewW = Math.max(180, winW - 44);
  const previewH =
    previewSlotSize.h > 0
      ? Math.max(160, Math.min(previewSlotSize.h - 8, Math.round(maxPreviewW * (5 / 4))))
      : 280;
  const previewW = Math.round(previewH * (4 / 5));
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();

  const cameraRef = useRef<any>(null);

  // Capture State
  const [capturedMedia, setCapturedMedia] = useState<{
    uri: string;
    mediaType: 'photo' | 'video';
    isMirrored?: boolean;
  } | null>(null);

  const [facing, setFacing] = useState<'back' | 'front'>('front');
  const [cameraMode, setCameraMode] = useState<'picture' | 'video'>('picture');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);

  // Review State
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<'campus' | 'friends'>('campus');
  const [taggedFriends, setTaggedFriends] = useState<PebbleTaggedFriend[]>([]);
  const [clipStyle, setClipStyle] = useState<PebbleClipStyle>('flower');
  const [campusClassmates, setCampusClassmates] = useState<
    Array<{ id: string; name: string; username: string; avatarUri: string; department: string }>
  >([]);
  const [locationsList, setLocationsList] = useState<string[]>(DEFAULT_CAMPUS_LOCATIONS);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    fetchRemoteProfilesList()
      .then((list) => {
        if (active && Array.isArray(list)) setCampusClassmates(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible]);

  const friendships = useVaultStore((s) => s.friendships);
  const currentUserId = useVaultStore((s) => s.currentUserId);
  const userProfile = useVaultStore((s) => s.userProfile);

  const availableFriends = useMemo<PebbleTaggedFriend[]>(() => {
    const meId = (currentUserId || '').toLowerCase().trim();
    const meHandle = (userProfile?.username || '').replace(/^@+/, '').toLowerCase().trim();
    const seen = new Set<string>();
    const list: PebbleTaggedFriend[] = [];
    for (const f of friendships || []) {
      if (f.status !== 'accepted') continue;
      const reqId = (f.requesterId || '').toLowerCase().trim();
      const reqH = (f.requesterHandle || '').replace(/^@+/, '').toLowerCase().trim();
      const isMeReq = (meId && reqId === meId) || (meHandle && reqH === meHandle);
      const id = isMeReq ? f.addresseeId : f.requesterId;
      const handle = String(isMeReq ? f.addresseeHandle : f.requesterHandle || '').replace(/^@+/, '').trim();
      const name = String(isMeReq ? f.addresseeName : f.requesterName || handle || 'Friend').trim();
      const avatar = String(isMeReq ? f.addresseeAvatar : f.requesterAvatar || '');
      const key = (id || handle).toLowerCase();
      if (!key || seen.has(key) || id === currentUserId) continue;
      seen.add(key);
      list.push({ id: id || handle, name, handle, avatar });
    }
    return list;
  }, [friendships, currentUserId, userProfile?.username]);

  const toggleTaggedFriend = (friend: PebbleTaggedFriend) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setTaggedFriends((prev) => {
      const exists = prev.some((t) => t.id === friend.id || t.handle === friend.handle);
      if (exists) return prev.filter((t) => t.id !== friend.id && t.handle !== friend.handle);
      if (prev.length >= 3) return [...prev.slice(1), friend];
      return [...prev, friend];
    });
  };

  const displayTagCandidates = useMemo<PebbleTaggedFriend[]>(() => {
    const seen = new Set<string>();
    const out: PebbleTaggedFriend[] = [];
    // Show any custom-tagged non-friends first so they stay visibly selected
    for (const t of taggedFriends) {
      const key = (t.id || t.handle).toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
    for (const f of availableFriends) {
      const key = (f.id || f.handle).toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(f);
    }
    return out;
  }, [taggedFriends, availableFriends]);

  const mentionCandidates = useMemo(() => {
    const meId = (currentUserId || '').toLowerCase().trim();
    const meHandle = (userProfile?.username || '').replace(/^@+/, '').toLowerCase().trim();
    const map = new Map<
      string,
      { id: string; name: string; handle: string; avatar: string; department?: string; isFriend: boolean }
    >();
    // Accepted friends first (supports cross-campus friends!)
    for (const f of availableFriends) {
      const h = (f.handle || '').replace(/^@+/, '').toLowerCase().trim();
      if (!h || h === meHandle || (f.id && f.id.toLowerCase() === meId)) continue;
      map.set(h, {
        id: f.id,
        name: f.name,
        handle: f.handle,
        avatar: f.avatar,
        department: f.department,
        isFriend: true,
      });
    }
    // Same-campus classmates
    for (const c of campusClassmates) {
      const h = (c.username || '').replace(/^@+/, '').toLowerCase().trim();
      if (!h || h === meHandle || (c.id && c.id.toLowerCase() === meId) || map.has(h)) continue;
      map.set(h, {
        id: c.id,
        name: c.name,
        handle: c.username.replace(/^@+/, ''),
        avatar: c.avatarUri,
        department: c.department,
        isFriend: false,
      });
    }
    return Array.from(map.values());
  }, [availableFriends, campusClassmates, currentUserId, userProfile?.username]);

  const activeMentionToken = useMemo(() => {
    const match = caption.match(/(?:^|\s)@([a-zA-Z0-9._-]+)$/);
    return match && match[1].length >= 1 ? match[1] : null;
  }, [caption]);

  const mentionMatches = useMemo(() => {
    if (!activeMentionToken) return [];
    const q = activeMentionToken.toLowerCase();
    return mentionCandidates
      .filter((c) => c.handle.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const aHandlePrefix = a.handle.toLowerCase().startsWith(q) ? 0 : 1;
        const bHandlePrefix = b.handle.toLowerCase().startsWith(q) ? 0 : 1;
        if (aHandlePrefix !== bHandlePrefix) return aHandlePrefix - bHandlePrefix;
        const aNamePrefix = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bNamePrefix = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (aNamePrefix !== bNamePrefix) return aNamePrefix - bNamePrefix;
        if (a.isFriend !== b.isFriend) return Number(b.isFriend) - Number(a.isFriend);
        return a.handle.localeCompare(b.handle);
      })
      .slice(0, 5);
  }, [activeMentionToken, mentionCandidates]);

  const handleInsertMention = (handle: string) => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    const cleanH = handle.replace(/^@+/, '');
    setCaption((prev) => {
      const replaced = prev.replace(/(^|\s)@([a-zA-Z0-9._-]*)$/, `$1@${cleanH} `);
      return replaced.slice(0, 80);
    });
  };

  const handleLookupAndTag = async () => {
    const cleaned = tagInput.trim().replace(/^@+/, '');
    if (cleaned.length < 2) {
      setTagError('Enter an exact @username.');
      return;
    }
    setTagError(null);
    setIsTagSearching(true);
    try {
      const match = await lookupProfileExactByHandle(cleaned);
      if (!match) {
        setTagError(`No user found for "@${cleaned}".`);
        return;
      }
      if (
        (currentUserId && match.id === currentUserId) ||
        match.username.toLowerCase() === (userProfile?.username || '').replace(/^@+/, '').toLowerCase()
      ) {
        setTagError("That's you!");
        return;
      }
      const nextFriend: PebbleTaggedFriend = {
        id: match.id,
        name: match.name,
        handle: match.username,
        avatar: match.avatarUri,
        department: match.department,
      };
      setTaggedFriends((prev) => {
        const exists = prev.some((t) => t.id === nextFriend.id || t.handle === nextFriend.handle);
        if (exists) return prev;
        if (prev.length >= 3) return [...prev.slice(1), nextFriend];
        return [...prev, nextFriend];
      });
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
      setTagInput('');
      setTagError(null);
      setIsTagModalOpen(false);
    } finally {
      setIsTagSearching(false);
    }
  };
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [isCustomSpotModalOpen, setIsCustomSpotModalOpen] = useState(false);
  const [customSpotInput, setCustomSpotInput] = useState('');
  const [isTagModalOpen, setIsTagModalOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [isTagSearching, setIsTagSearching] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const reviewScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
      setTimeout(() => {
        reviewScrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
    });
    const subHide = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const recordingTimerRef = useRef<any>(null);

  // Calculate precise letterbox scrim heights to eliminate any camera bleed
  const availableVertical = Math.max(0, SCREEN_HEIGHT - VIEWFINDER_HEIGHT);
  const topScrimHeight = Math.max(
    insets.top + 54,
    Math.round(availableVertical * 0.35)
  );
  const sideMargin = Math.max(0, Math.round((SCREEN_WIDTH - VIEWFINDER_WIDTH) / 2));

  // Reset state when modal is opened or closed
  useEffect(() => {
    if (visible) {
      setCapturedMedia(null);
      setCaption('');
      setAudience('campus');
      setTaggedFriends([]);
      setClipStyle('flower');
      setSelectedLocation(null);
      setIsRecording(false);
      setRecordingSeconds(0);
      setIsSubmitting(false);
      setCameraMode('picture');
      setFacing('front');
      setIsCustomSpotModalOpen(false);
      setCustomSpotInput('');
    }
  }, [visible]);

  // Clean up recording timer
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
    };
  }, []);

  const handleClose = () => {
    if (isRecording) {
      stopRecording();
    }
    setCapturedMedia(null);
    setIsCustomSpotModalOpen(false);
    setCustomSpotInput('');
    onClose();
  };

  const handleSaveCustomSpot = () => {
    const trimmed = customSpotInput.trim();
    if (trimmed) {
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {}
      const formatted = trimmed.startsWith('📍') ? trimmed : `📍 ${trimmed}`;
      setSelectedLocation(formatted);
      if (!locationsList.includes(formatted)) {
        setLocationsList((prev) => [formatted, ...prev]);
      }
    }
    setCustomSpotInput('');
    setIsCustomSpotModalOpen(false);
  };

  const handleRetake = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setCapturedMedia(null);
    setCaption('');
    setCameraMode('picture');
  };

  // 1. Take Photo (4:5 Crop Centered)
  const takePhoto = async () => {
    if (!cameraRef.current || isCapturing || isRecording) return;
    try {
      setIsCapturing(true);
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch {}

      if (cameraMode !== 'picture') {
        setCameraMode('picture');
        await new Promise((resolve) => setTimeout(resolve, 150));
      }

      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.92,
        shutterSound: false,
        skipProcessing: false,
      });

      if (photo?.uri) {
        const finalUri = await cropTo4By5(
          photo.uri,
          photo.width,
          photo.height,
          facing === 'front',
          0.5
        );

        setCapturedMedia({
          uri: finalUri,
          mediaType: 'photo',
        });
      }
    } catch (e) {
      console.warn('Failed to take photo:', e);
    } finally {
      setIsCapturing(false);
    }
  };

  // 2. Start Video Recording (15s max)
  const startRecording = async () => {
    if (!cameraRef.current || isRecording) return;
    try {
      if (!micPermission?.granted) {
        const res = await requestMicPermission();
        if (!res?.granted) return;
      }

      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } catch {}

      if (cameraMode !== 'video') {
        setCameraMode('video');
        await new Promise((resolve) => setTimeout(resolve, 200));
      }

      setIsRecording(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 14) {
            stopRecording();
            return 15;
          }
          return prev + 1;
        });
      }, 1000);

      const videoPromise = cameraRef.current.recordAsync({
        maxDuration: 15,
      });

      const video = await videoPromise;
      if (video?.uri) {
        setCapturedMedia({
          uri: video.uri,
          mediaType: 'video',
          isMirrored: facing === 'front',
        });
      }
    } catch (e) {
      console.warn('Video recording error:', e);
    } finally {
      setIsRecording(false);
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
    }
  };

  // 3. Stop Video Recording
  const stopRecording = () => {
    if (cameraRef.current && isRecording) {
      try {
        cameraRef.current.stopRecording();
      } catch {}
    }
    setIsRecording(false);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
    }
  };

  // 4. Pick from Device Gallery / Camera Roll
  const pickFromGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        allowsEditing: false,
        quality: 0.9,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const isVid = asset.type === 'video';

        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        } catch {}

        let finalUri = asset.uri;
        if (!isVid && asset.width && asset.height) {
          finalUri = await cropTo4By5(asset.uri, asset.width, asset.height, false);
        }

        setCapturedMedia({
          uri: finalUri,
          mediaType: isVid ? 'video' : 'photo',
        });
      }
    } catch (e) {
      console.warn('Gallery pick error:', e);
    }
  };

  // 5. Submit to Lately (Instant, No Dares, No Vault Lockouts)
  const handlePost = async () => {
    if (!capturedMedia || isSubmitting) return;

    try {
      setIsSubmitting(true);
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}

      const isVideo = capturedMedia.mediaType === 'video';
      onSubmit({
        uri: capturedMedia.uri,
        videoUri: isVideo ? capturedMedia.uri : undefined,
        mediaType: capturedMedia.mediaType,
        isMirrored: capturedMedia.isMirrored,
        audience,
        caption: caption.trim() || undefined,
        location: selectedLocation ? selectedLocation.trim() : undefined,
        taggedFriends: taggedFriends.length > 0 ? taggedFriends : undefined,
        clipStyle: taggedFriends.length > 0 ? clipStyle : undefined,
      });

      onClose();
    } catch (e) {
      console.warn('Submit error:', e);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!visible) return null;

  // Handle Missing Camera Permission
  if (!cameraPermission?.granted) {
    return (
      <Modal visible={visible} animationType="slide" transparent={false}>
        <View style={[styles.permissionContainer, { paddingTop: insets.top + 20 }]}>
          <TouchableOpacity onPress={handleClose} style={styles.permissionCloseBtn}>
            <Ionicons name="close" size={24} color="#18181B" />
          </TouchableOpacity>
          <View style={styles.permissionContent}>
            <View style={styles.permissionIconCircle}>
              <Ionicons name="camera-outline" size={38} color="#EA580C" />
            </View>
            <Text style={styles.permissionTitle}>Camera Access Required</Text>
            <Text style={styles.permissionSub}>
              Share candid photos and 15s videos with your campus on Lately.
            </Text>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={requestCameraPermission}
              style={styles.permissionEnableBtn}
            >
              <Text style={styles.permissionEnableBtnText}>Enable Camera</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        {/* ================= STAGE 1: FRAMED 4:5 SQUIRCLE VIEWFINDER ================= */}
        {!capturedMedia ? (
          <View style={styles.cameraScreenLayout}>
            {/* 1. Native 3:4 CameraView centered behind aperture (matches wide sensor FOV 1:1 without zoom-in) */}
            <CameraView
              ref={cameraRef}
              style={{
                position: 'absolute',
                width: VIEWFINDER_WIDTH,
                height: CAMERA_SURFACE_HEIGHT,
                left: sideMargin,
                top: topScrimHeight - Math.round((CAMERA_SURFACE_HEIGHT - VIEWFINDER_HEIGHT) / 2),
              }}
              ratio="4:3"
              facing={facing}
              mode={cameraMode}
              animateShutter={false}
              autofocus="on"
              videoQuality="1080p"
              videoStabilizationMode="off"
            />

            {/* 2. Top Solid Letterbox Scrim (Seamlessly covers from screen top to 4:5 aperture top) */}
            <View style={[styles.cameraTopScrim, { height: topScrimHeight, paddingTop: insets.top + 8 }]}>
              <View style={styles.cameraTopHeaderRow}>
                {/* Left Spacer so title/recording pill remains centered */}
                <View style={styles.headerSpacer} />

                {/* Title / Recording Indicator */}
                {isRecording ? (
                  <View style={styles.recordingPill}>
                    <View style={styles.recordingRedDot} />
                    <Text style={styles.recordingTimerText}>
                      00:{recordingSeconds < 10 ? `0${recordingSeconds}` : recordingSeconds}
                    </Text>
                    <Text style={styles.recordingMaxTag}>/ 15s</Text>
                  </View>
                ) : (
                  <View style={styles.framingIndicatorPill}>
                    <Text style={styles.framingIndicatorText}>Share your moment ✨</Text>
                  </View>
                )}

                {/* Close Button in Top-Right Corner */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleClose}
                  style={styles.glassHeaderBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="close" size={20} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>

            {/* 3. Central Stage: Exactly VIEWFINDER_HEIGHT tall, with side wings & 4:5 squircle aperture */}
            <View style={styles.viewfinderCenterStage} pointerEvents="box-none">
              {/* Left Solid Dark Letterbox Wing (flex: 1 fills left margin completely) */}
              <View style={styles.letterboxWing} pointerEvents="none" />

              {/* Center 4:5 Squircle Aperture Window */}
              <View
                style={[
                  styles.viewfinderFrame,
                  isRecording && styles.viewfinderFrameRecording,
                ]}
                pointerEvents="box-none"
              >
                {/* Vector Squircle Overlay & Inverted Corner Masks (Eliminates Android rectangular hairline border) */}
                <ViewfinderSquircleOverlay
                  width={VIEWFINDER_WIDTH}
                  height={VIEWFINDER_HEIGHT}
                  radius={36}
                  isRecording={isRecording}
                />

                {/* 4 Corner Framing Brackets */}
                <View style={styles.framingCornerTL} pointerEvents="none" />
                <View style={styles.framingCornerTR} pointerEvents="none" />
                <View style={styles.framingCornerBL} pointerEvents="none" />
                <View style={styles.framingCornerBR} pointerEvents="none" />
              </View>

              {/* Right Solid Dark Letterbox Wing (flex: 1 fills right margin completely) */}
              <View style={styles.letterboxWing} pointerEvents="none" />
            </View>

            {/* 4. Bottom Solid Letterbox Scrim (Covers from 4:5 aperture bottom down to screen bottom) */}
            <View style={[styles.cameraBottomScrim, { paddingBottom: insets.bottom + 14 }]}>
              {/* Photo vs 15s Video Mode Tabs */}
              <View style={styles.modeTabsWrapper}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setCameraMode('picture')}
                  style={[styles.modeTabBtn, cameraMode === 'picture' && styles.modeTabBtnActive]}
                >
                  <Text style={[styles.modeTabBtnText, cameraMode === 'picture' && styles.modeTabBtnTextActive]}>
                    PHOTO
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setCameraMode('video')}
                  style={[styles.modeTabBtn, cameraMode === 'video' && styles.modeTabBtnActive]}
                >
                  <Text style={[styles.modeTabBtnText, cameraMode === 'video' && styles.modeTabBtnTextActive]}>
                    15s VIDEO
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Shutter & Actions Row */}
              <View style={styles.shutterActionsRow}>
                {/* Left: Gallery Picker */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={pickFromGallery}
                  style={styles.gallerySquareBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="images-outline" size={23} color="#FFFFFF" />
                </TouchableOpacity>

                {/* Center: Tactile Dual-Ring Shutter Button */}
                <TouchableOpacity
                  activeOpacity={0.9}
                  delayLongPress={220}
                  onPress={cameraMode === 'video' ? (isRecording ? stopRecording : startRecording) : takePhoto}
                  onLongPress={cameraMode === 'picture' ? startRecording : undefined}
                  onPressOut={cameraMode === 'picture' && isRecording ? stopRecording : undefined}
                  style={[
                    styles.shutterRingOuter,
                    isRecording && styles.shutterRingOuterRecording,
                  ]}
                >
                  <View
                    style={[
                      styles.shutterRingInner,
                      cameraMode === 'video' && styles.shutterRingInnerVideo,
                      isRecording && styles.shutterRingInnerRecording,
                    ]}
                  />
                </TouchableOpacity>

                {/* Right: Quick Flip Button (Easy thumb reach) */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setFacing(facing === 'back' ? 'front' : 'back')}
                  style={styles.flipSquareBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="sync-outline" size={22} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <Text style={styles.bottomInstructionText}>
                {cameraMode === 'video'
                  ? isRecording
                    ? 'Tap shutter to stop'
                    : 'Tap shutter to record 15s clip'
                  : 'Tap shutter for photo · Hold for video'}
              </Text>
            </View>
          </View>
        ) : (
          /* ================= STAGE 2: 4:5 SQUIRCLE PREVIEW & POSTING ================= */
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={[styles.reviewContainer, { paddingTop: insets.top + 8 }]}>
              {/* Review Header: Retake Icon, Centered "New Moment", Close X */}
              <View style={styles.reviewHeader}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={handleRetake}
                  style={styles.reviewCircleBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel="Retake photo"
                >
                  <Ionicons name="arrow-back" size={19} color="#18181B" />
                </TouchableOpacity>

                <Text style={styles.reviewTitleText}>New Moment</Text>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={handleClose}
                  style={styles.reviewCircleBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel="Close"
                >
                  <Ionicons name="close" size={20} color="#18181B" />
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.reviewBodyFlex,
                  {
                    paddingBottom:
                      keyboardHeight > 0 && Platform.OS === 'android'
                        ? keyboardHeight + Math.max(insets.bottom, 12) + 8
                        : 10,
                  },
                ]}
              >
                {/* Exact flex slot: auto-fills ALL remaining space with zero gap & zero scroll */}
                <View
                  style={[styles.previewFlexSlot, keyboardHeight > 0 && { minHeight: 0 }]}
                  onLayout={(e) => {
                    const { width, height } = e.nativeEvent.layout;
                    if (height > 0 && Math.abs(height - previewSlotSize.h) > 2) {
                      setPreviewSlotSize({ w: width, h: height });
                    }
                  }}
                >
                  <View style={[styles.pebblePreviewCard, { width: previewW, height: previewH }]}>
                  {capturedMedia.mediaType === 'video' ? (
                    <Video
                      source={{ uri: capturedMedia.uri }}
                      style={[
                        styles.previewMedia,
                        capturedMedia.isMirrored && { transform: [{ scaleX: -1 }] },
                      ]}
                      resizeMode={ResizeMode.COVER}
                      isLooping
                      isMuted={false}
                      shouldPlay={true}
                    />
                  ) : (
                    <Image
                      source={{ uri: capturedMedia.uri }}
                      style={styles.previewMedia}
                      resizeMode="cover"
                    />
                  )}

                  {/* 15s Tag Indicator on Video preview */}
                  {capturedMedia.mediaType === 'video' && (
                    <View style={styles.previewVideoTag}>
                      <Ionicons name="videocam" size={11} color="#FFFFFF" />
                      <Text style={styles.previewVideoTagText}>15s video</Text>
                    </View>
                  )}

                  {/* Live Pinterest Bookmark Charm Clip Preview */}
                  {taggedFriends.length > 0 && (
                    <View style={styles.previewWashiTag} pointerEvents="none">
                      <BookmarkCharmClip
                        taggedFriends={taggedFriends}
                        clipStyle={clipStyle}
                        idPrefix="upload_preview"
                        scale={0.8}
                      />
                    </View>
                  )}
                  </View>
                </View>

                {/* Washi-Tape "With" Friend Tagger (+ Tag anyone by @username!) */}
                <View style={styles.withSection}>
                  <View style={styles.withLabelRow}>
                    <Text style={[styles.sectionLabel, styles.withSectionLabel]}>With</Text>
                    <Text style={styles.withCountHint}>
                      {taggedFriends.length > 0 ? `${taggedFriends.length}/3 on Polaroid` : 'Optional · up to 3'}
                    </Text>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.withScrollRow}
                  >
                    {/* + Tag anyone (even non-friends / cross-campus) */}
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => {
                        setTagError(null);
                        setTagInput('');
                        setIsTagModalOpen(true);
                      }}
                      style={styles.customSpotPill}
                    >
                      <Ionicons name="add" size={14} color="#18181B" />
                      <Text style={styles.customSpotPillText}>Tag</Text>
                    </TouchableOpacity>

                    {displayTagCandidates.map((friend) => {
                      const selected = taggedFriends.some(
                        (t) => t.id === friend.id || t.handle === friend.handle
                      );
                      return (
                        <TouchableOpacity
                          key={friend.id || friend.handle}
                          activeOpacity={0.78}
                          onPress={() => toggleTaggedFriend(friend)}
                          style={[styles.withFriendChip, selected && styles.withFriendChipActive]}
                        >
                          <View style={styles.withChipAvatarWrap}>
                            {friend.avatar ? (
                              <Image source={{ uri: friend.avatar }} style={styles.withChipAvatar} />
                            ) : (
                              <View style={[styles.withChipAvatar, styles.withChipAvatarFallback]}>
                                <Text style={styles.withChipAvatarInitial}>
                                  {(friend.name || friend.handle || '?').charAt(0).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            {selected && (
                              <View style={styles.withChipCheck}>
                                <Ionicons name="checkmark" size={8} color="#FFFFFF" />
                              </View>
                            )}
                          </View>
                          <Text
                            numberOfLines={1}
                            ellipsizeMode="tail"
                            style={[
                              styles.withChipName,
                              selected && styles.withChipNameActive,
                            ]}
                          >
                            {friend.handle || friend.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {/* Cute Clip Charm Style Picker (shows only when someone is tagged!) */}
                  {taggedFriends.length > 0 && (
                    <View style={styles.clipStyleRow}>
                      {BOOKMARK_CLIP_PRESETS.map((preset) => {
                        const active = clipStyle === preset.id;
                        return (
                          <TouchableOpacity
                            key={preset.id}
                            activeOpacity={0.8}
                            onPress={() => {
                              try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
                              setClipStyle(preset.id);
                            }}
                            style={[
                              styles.clipStylePill,
                              active && {
                                backgroundColor: '#18181B',
                                borderColor: '#18181B',
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.clipStyleDot,
                                { backgroundColor: preset.swatch },
                              ]}
                            />
                            <Text
                              style={[
                                styles.clipStyleLabel,
                                active && { color: '#FFFFFF' },
                              ]}
                            >
                              {preset.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>

                {/* Campus Spot / Location Pills */}
                <View style={styles.locationSection}>
                  <Text style={styles.sectionLabel}>Campus Spot</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.locationScrollRow}
                  >
                    {/* + Custom Spot Pill */}
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => setIsCustomSpotModalOpen(true)}
                      style={styles.customSpotPill}
                    >
                      <Ionicons name="add" size={14} color="#18181B" />
                      <Text
                        numberOfLines={1}
                        maxFontSizeMultiplier={1.15}
                        style={styles.customSpotPillText}
                      >
                        Custom
                      </Text>
                    </TouchableOpacity>

                    {locationsList.map((loc) => {
                      const isSelected = selectedLocation === loc;
                      const match = loc.match(/^(\p{Extended_Pictographic}\uFE0F?)\s+(.+)$/u);
                      const locEmoji = match ? match[1] : null;
                      const locLabel = match ? match[2] : loc;
                      return (
                        <TouchableOpacity
                          key={loc}
                          activeOpacity={0.75}
                          onPress={() => setSelectedLocation(isSelected ? null : loc)}
                          style={[styles.locationPill, isSelected && styles.locationPillSelected]}
                        >
                          {locEmoji ? (
                            <Text
                              numberOfLines={1}
                              maxFontSizeMultiplier={1.15}
                              style={styles.locationPillEmoji}
                            >
                              {locEmoji}
                            </Text>
                          ) : null}
                          <Text
                            numberOfLines={1}
                            maxFontSizeMultiplier={1.15}
                            style={[
                              styles.locationPillText,
                              isSelected && styles.locationPillTextSelected,
                            ]}
                          >
                            {locLabel}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* What are you up to (Captions + live @mention hint drawer) */}
                <View style={styles.captionSection}>
                  <Text style={styles.sectionLabel}>What are you up to?</Text>
                  {activeMentionToken !== null && (
                    <View style={styles.mentionDrawer}>
                      {mentionMatches.length > 0 ? (
                        <ScrollView
                          nestedScrollEnabled
                          keyboardShouldPersistTaps="handled"
                          showsVerticalScrollIndicator={false}
                          style={{ maxHeight: 156 }}
                        >
                        {mentionMatches.map((m, idx) => (
                          <TouchableOpacity
                            key={`${m.id || m.handle}-${idx}`}
                            activeOpacity={0.78}
                            onPress={() => handleInsertMention(m.handle)}
                            style={[
                              styles.mentionRow,
                              idx > 0 && styles.mentionRowBorder,
                            ]}
                          >
                            {m.avatar ? (
                              <Image source={{ uri: m.avatar }} style={styles.mentionAvatar} />
                            ) : (
                              <View style={[styles.mentionAvatar, styles.withChipAvatarFallback]}>
                                <Text style={styles.withChipAvatarInitial}>
                                  {(m.name || m.handle || '?').charAt(0).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <Text numberOfLines={1} style={styles.mentionHandle}>
                                @{m.handle}
                              </Text>
                              <Text numberOfLines={1} style={styles.mentionName}>
                                {m.name}
                              </Text>
                            </View>
                            {m.isFriend && (
                              <View style={styles.mentionFriendBadge}>
                                <Text style={styles.mentionFriendBadgeText}>Friend</Text>
                              </View>
                            )}
                          </TouchableOpacity>
                        ))}
                        </ScrollView>
                      ) : (
                        <View style={styles.mentionEmptyRow}>
                          <Ionicons name="person-outline" size={14} color="#A1A1AA" />
                          <Text numberOfLines={1} style={styles.mentionEmptyText}>
                            No friend or classmate found for @{activeMentionToken}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                  <View style={styles.captionInputWrapper}>
                    <TextInput
                      value={caption}
                      onChangeText={setCaption}
                      onFocus={() => {
                        setTimeout(() => {
                          reviewScrollRef.current?.scrollToEnd({ animated: true });
                        }, 120);
                      }}
                      placeholder="Attending class, working on a project, chilling... ✨"
                      placeholderTextColor="#A1A1AA"
                      maxLength={80}
                      multiline={false}
                      returnKeyType="done"
                      onSubmitEditing={Keyboard.dismiss}
                      style={styles.captionInput}
                    />
                    <Text style={styles.charCount}>{caption.length}/80</Text>
                  </View>
                </View>

                {/* Audience Toggle: Campus vs Friends Only (hidden while keyboard is open so caption input stays fully visible) */}
                {keyboardHeight === 0 && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 0, marginBottom: 6 }}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setAudience('campus')}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      paddingVertical: 10,
                      borderRadius: 14,
                      backgroundColor: audience === 'campus' ? '#18181B' : '#F4F4F5',
                    }}
                  >
                    <Ionicons name="earth" size={14} color={audience === 'campus' ? '#FFFFFF' : '#52525B'} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: audience === 'campus' ? '#FFFFFF' : '#52525B' }}>
                      Campus
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setAudience('friends')}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      paddingVertical: 10,
                      borderRadius: 14,
                      backgroundColor: audience === 'friends' ? '#18181B' : '#F4F4F5',
                    }}
                  >
                    <Ionicons name="people" size={14} color={audience === 'friends' ? '#FFFFFF' : '#52525B'} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: audience === 'friends' ? '#FFFFFF' : '#52525B' }}>
                      Friends Only
                    </Text>
                  </TouchableOpacity>
                </View>
                )}
              </View>

              {/* Pinned Safe-Area Footer (hidden while keyboard is open so caption input sits right above keyboard) */}
              {keyboardHeight === 0 && (
              <View style={[styles.reviewFooter, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}>
                <TouchableOpacity
                  activeOpacity={0.88}
                  disabled={isSubmitting}
                  onPress={handlePost}
                  style={styles.dropButtonWrapper}
                >
                  <LinearGradient
                    colors={['#18181B', '#27272A']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.dropButtonGradient}
                  >
                    {isSubmitting ? (
                      <View style={styles.submittingRow}>
                        <ActivityIndicator size="small" color="#FFFFFF" />
                        <Text style={styles.dropButtonText}>Posting...</Text>
                      </View>
                    ) : (
                      <View style={styles.dropButtonContentRow}>
                        <Ionicons name="sparkles" size={16} color="#FFFFFF" />
                        <Text style={styles.dropButtonText}>Drop to Lately</Text>
                      </View>
                    )}
                  </LinearGradient>
                </TouchableOpacity>
              </View>
              )}
            </View>
          </KeyboardAvoidingView>
        )}

        {/* Tag Anyone by exact @username Modal (classmates & cross-campus) */}
        <Modal
          visible={isTagModalOpen}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setIsTagModalOpen(false)}
        >
          <TouchableWithoutFeedback onPress={() => setIsTagModalOpen(false)}>
            <View style={styles.customSpotBackdrop}>
              <TouchableWithoutFeedback>
                <View style={styles.customSpotCard}>
                  <Text style={styles.customSpotTitle}>Tag someone</Text>
                  <Text style={styles.customSpotSub}>
                    Enter an exact @username (any campus).
                  </Text>
                  <TextInput
                    value={tagInput}
                    onChangeText={(t) => {
                      setTagInput(t.replace(/^@+/, ''));
                      setTagError(null);
                    }}
                    placeholder="username"
                    placeholderTextColor="#A1A1AA"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={handleLookupAndTag}
                    style={[styles.customSpotInput, tagError ? { marginBottom: 8 } : null]}
                  />
                  {tagError && (
                    <Text style={{ fontSize: 12, color: '#DC2626', fontWeight: '600', marginBottom: 12 }}>
                      {tagError}
                    </Text>
                  )}
                  <View style={styles.customSpotBtnRow}>
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => setIsTagModalOpen(false)}
                      style={styles.customSpotCancelBtn}
                    >
                      <Text style={styles.customSpotCancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={isTagSearching}
                      onPress={handleLookupAndTag}
                      style={styles.customSpotSaveBtn}
                    >
                      {isTagSearching ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.customSpotSaveText}>Tag</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>

        {/* Custom Campus Spot Input Modal */}
        <Modal
          visible={isCustomSpotModalOpen}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setIsCustomSpotModalOpen(false)}
        >
          <TouchableWithoutFeedback onPress={() => setIsCustomSpotModalOpen(false)}>
            <View style={styles.customSpotBackdrop}>
              <TouchableWithoutFeedback>
                <View style={styles.customSpotCard}>
                  <Text style={styles.customSpotTitle}>📍 Custom Spot</Text>
                  <Text style={styles.customSpotSub}>
                    Enter any on-campus or off-campus hangout spot
                  </Text>
                  <TextInput
                    value={customSpotInput}
                    onChangeText={setCustomSpotInput}
                    placeholder="e.g. Starbucks, Dorm 402, Workshop..."
                    placeholderTextColor="#A1A1AA"
                    maxLength={30}
                    autoFocus
                    style={styles.customSpotInput}
                    returnKeyType="done"
                    onSubmitEditing={handleSaveCustomSpot}
                  />
                  <View style={styles.customSpotBtnRow}>
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => {
                        setCustomSpotInput('');
                        setIsCustomSpotModalOpen(false);
                      }}
                      style={styles.customSpotCancelBtn}
                    >
                      <Text style={styles.customSpotCancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={handleSaveCustomSpot}
                      style={styles.customSpotSaveBtn}
                    >
                      <Text style={styles.customSpotSaveText}>Set Spot</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: '#09090B',
  },

  // Permission Fallback Screen
  permissionContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
  },
  permissionCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  permissionIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFEDD5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  permissionTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#18181B',
    marginBottom: 10,
    textAlign: 'center',
  },
  permissionSub: {
    fontSize: 14.5,
    color: '#71717A',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
  },
  permissionEnableBtn: {
    backgroundColor: '#EA580C',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 24,
  },
  permissionEnableBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },

  // 1. STAGE 1: CAMERA SCREEN LAYOUT (Centered 4:5 Viewfinder with Letterboxed Controls)
  cameraScreenLayout: {
    flex: 1,
    backgroundColor: '#09090B',
  },

  // Top Solid Scrim (Letterbox above the 4:5 frame)
  cameraTopScrim: {
    width: '100%',
    backgroundColor: '#09090B',
    zIndex: 10,
    justifyContent: 'flex-start',
  },
  cameraTopHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  glassHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: 38,
    height: 38,
  },
  framingIndicatorPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  framingIndicatorText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  recordingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(220, 38, 38, 0.9)',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 6,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  recordingRedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  recordingTimerText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  recordingMaxTag: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 11,
    fontWeight: '600',
  },

  // Central 4:5 Viewfinder Frame Stage with Letterbox Wings
  viewfinderCenterStage: {
    width: '100%',
    height: VIEWFINDER_HEIGHT,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'stretch',
    zIndex: 10,
  },
  letterboxWing: {
    flex: 1,
    height: '100%',
    backgroundColor: '#09090B',
  },
  viewfinderFrame: {
    width: VIEWFINDER_WIDTH,
    height: VIEWFINDER_HEIGHT,
    borderRadius: 36,
    backgroundColor: 'transparent',
    position: 'relative',
    // Zero border here prevents Android's ReactViewBackgroundDrawable from drawing an outer rectangular hairline
  },
  viewfinderFrameRecording: {},

  // Corner Framing Marks (Subtle guides showing boundaries)
  framingCornerTL: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 14,
    height: 14,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    borderTopLeftRadius: 6,
  },
  framingCornerTR: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 14,
    height: 14,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    borderTopRightRadius: 6,
  },
  framingCornerBL: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    width: 14,
    height: 14,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    borderBottomLeftRadius: 6,
  },
  framingCornerBR: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    width: 14,
    height: 14,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    borderBottomRightRadius: 6,
  },
  ratioPillTag: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  ratioPillTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  // Camera Bottom Solid Scrim (Covers from 4:5 aperture down to screen bottom)
  cameraBottomScrim: {
    flex: 1,
    width: '100%',
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: '#09090B',
    zIndex: 10,
  },
  modeTabsWrapper: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 20,
    padding: 3,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  modeTabBtn: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
  },
  modeTabBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  modeTabBtnText: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  modeTabBtnTextActive: {
    color: '#09090B',
  },
  shutterActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 8,
    marginBottom: 10,
  },
  gallerySquareBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipSquareBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterRingOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  shutterRingOuterRecording: {
    borderColor: '#EF4444',
  },
  shutterRingInner: {
    width: '100%',
    height: '100%',
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
  },
  shutterRingInnerVideo: {
    backgroundColor: '#EF4444',
  },
  shutterRingInnerRecording: {
    borderRadius: 10,
    width: '52%',
    height: '52%',
    backgroundColor: '#EF4444',
  },
  bottomInstructionText: {
    color: 'rgba(255, 255, 255, 0.55)',
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'center',
  },

  // 2. STAGE 2: REVIEW CONTAINER
  reviewContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F4F4F5',
  },
  reviewCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewTitleText: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  reviewBodyFlex: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 10,
  },
  previewFlexSlot: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    minHeight: 160,
  },
  reviewFooter: {
    paddingHorizontal: 20,
    paddingTop: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F4F4F5',
  },

  // Exact auto-fitted 4:5 Squircle Preview Card
  pebblePreviewCard: {
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#000000',
    shadowColor: '#18181B',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 6,
    position: 'relative',
  },
  previewMedia: {
    width: '100%',
    height: '100%',
  },
  previewVideoTag: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    gap: 4,
  },
  previewVideoTagText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },

  // Section Headers
  sectionLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#71717A',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 8,
    alignSelf: 'flex-start',
    width: '100%',
  },

  // Location Pills
  locationSection: {
    width: '100%',
    marginBottom: 12,
  },
  locationScrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
    paddingRight: 16,
  },
  customSpotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: '#F4F4F5',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: '#A1A1AA',
  },
  customSpotPillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#18181B',
    flexShrink: 0,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 5,
    backgroundColor: '#F4F4F5',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  locationPillEmoji: {
    fontSize: 12.5,
    lineHeight: 16,
    flexShrink: 0,
  },
  locationPillSelected: {
    backgroundColor: '#18181B',
    borderColor: '#18181B',
  },
  locationPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#3F3F46',
    flexShrink: 0,
  },
  locationPillTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Caption Section
  captionSection: {
    width: '100%',
    marginBottom: 20,
  },
  captionInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F4F5',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  captionInput: {
    flex: 1,
    fontSize: 14,
    color: '#18181B',
    paddingVertical: 0,
  },
  charCount: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A1A1AA',
    marginLeft: 8,
  },

  // Primary Action Button (Sleek Obsidian Zinc)
  dropButtonWrapper: {
    width: '100%',
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 4,
  },
  dropButtonGradient: {
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropButtonContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dropButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  submittingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  // Custom Spot Modal Styles
  customSpotBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  customSpotCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 8,
  },
  customSpotTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#18181B',
    letterSpacing: -0.2,
    marginBottom: 4,
  },
  customSpotSub: {
    fontSize: 13,
    color: '#71717A',
    fontWeight: '500',
    marginBottom: 16,
  },
  customSpotInput: {
    backgroundColor: '#F4F4F5',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    color: '#18181B',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    marginBottom: 18,
  },
  customSpotBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  customSpotCancelBtn: {
    paddingVertical: 9,
    paddingHorizontal: 15,
    borderRadius: 14,
    backgroundColor: '#F4F4F5',
  },
  customSpotCancelText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#71717A',
  },
  customSpotSaveBtn: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#18181B',
  },
  customSpotSaveText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  previewWashiTag: {
    position: 'absolute',
    top: 4,
    right: 12,
    transform: [{ rotate: '6deg' }],
    zIndex: 30,
  },
  previewWashiAvatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  previewWashiAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  previewClipCountBadge: {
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
  previewClipCountText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  previewWashiAvatarFallback: {
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewWashiAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  previewWashiText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#18181B',
    letterSpacing: -0.1,
  },
  withSection: {
    width: '100%',
    marginBottom: 12,
  },
  clipStyleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  clipStylePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 30,
    borderRadius: 999,
    backgroundColor: '#F6F4EF',
    borderWidth: 1,
    borderColor: '#E5E0D5',
  },
  clipStyleDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 0.8,
    borderColor: 'rgba(24, 24, 27, 0.14)',
  },
  clipStyleLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#3F3F46',
  },
  withLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 8,
  },
  withSectionLabel: {
    width: 'auto',
    marginBottom: 0,
    alignSelf: 'center',
  },
  withCountHint: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A1A1AA',
    flexShrink: 0,
  },
  withScrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
    paddingRight: 8,
  },
  withFriendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingLeft: 5,
    paddingRight: 12,
    borderRadius: 999,
    backgroundColor: '#F4F4F5',
    borderWidth: 1.2,
    borderColor: '#E4E4E7',
    maxWidth: 160,
  },
  withFriendChipActive: {
    backgroundColor: '#18181B',
    borderColor: '#18181B',
  },
  withChipAvatarWrap: {
    position: 'relative',
  },
  withChipAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  withChipAvatarFallback: {
    backgroundColor: '#D4D4D8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  withChipAvatarInitial: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#18181B',
  },
  withChipCheck: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#16A34A',
    borderWidth: 1.5,
    borderColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  withChipName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#3F3F46',
    flexShrink: 1,
  },
  withChipNameActive: {
    color: '#FFFFFF',
  },
  mentionDrawer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: '#E4E4E7',
    marginBottom: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 6,
  },
  mentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  mentionRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F4F4F5',
  },
  mentionAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  mentionHandle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#18181B',
  },
  mentionName: {
    fontSize: 11,
    color: '#71717A',
  },
  mentionFriendBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#F4F1EA',
  },
  mentionFriendBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#57534E',
  },
  mentionEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  mentionEmptyText: {
    fontSize: 12,
    color: '#71717A',
    fontWeight: '500',
    flex: 1,
  },
});
