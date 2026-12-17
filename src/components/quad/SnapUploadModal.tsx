import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  TextInput,
  TouchableOpacity,
  Keyboard,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
  Platform,
  StyleSheet,
  Modal,
  ScrollView,
  PanResponder,
  Animated,
  Switch,
  Dimensions,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { NavTabKey } from '../navigation/FloatingNavBar';
import { useVaultStore } from '../../store/vaultStore';
import { checkPhotoLuminosity } from '../../utils/photoSanity';

interface SnapUploadModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit?: (data: any) => void;
  onSubmitSnap?: (data: any) => void;
  onPublish?: (data: any) => void;
  onPostToVault?: (vaultData: any) => void;
  onMediaCaptured?: (media: { uri: string; mediaType: 'photo' | 'video' }) => void;
  dareMode?: boolean;
  dareMissionTitle?: string;
  currentUser?: { name: string; avatar: string };
  hasDroppedToday?: boolean;
  onNavigateTab?: (tab: NavTabKey) => void;
}

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const TAPE_COLORS = ['#BAE6FD', '#FBCFE8', '#FEF08A', '#A7F3D0'];
const DEFAULT_CAMPUS_SPOTS = [
  '📚 Library',
  '☕ Canteen',
  '💻 CS Lab',
  '🏠 Hostel',
  '🎾 Sports Quad',
  '🎨 Studio',
  '🏛️ Student Union',
  '🌿 Campus Lawn',
];
const PRESET_SPOTS = DEFAULT_CAMPUS_SPOTS;

interface LoopingVideoPreviewProps {
  uri: string;
  isMuted: boolean;
  isMirrored?: boolean;
  onToggleMute: () => void;
  onInspect: () => void;
}

const LoopingVideoPreview: React.FC<LoopingVideoPreviewProps> = ({
  uri,
  isMuted,
  isMirrored = false,
  onToggleMute,
  onInspect,
}) => {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = isMuted;
    p.play();
  });

  useEffect(() => {
    if (player) {
      try {
        player.muted = isMuted;
      } catch {}
    }
  }, [player, isMuted]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <TouchableOpacity
        activeOpacity={0.95}
        onPress={onInspect}
        style={StyleSheet.absoluteFill}
      >
        <VideoView
          contentFit="cover"
          nativeControls={false}
          player={player}
          surfaceType="textureView"
          style={[StyleSheet.absoluteFill, isMirrored && { transform: [{ scaleX: -1 }] }]}
        />
      </TouchableOpacity>

      {/* Floating Controls for Video (Corner Pinning) */}
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onInspect}
        style={[styles.inspectPill, styles.inspectPillAbsolute]}
      >
        <Text style={styles.inspectPillIcon}>⛶</Text>
        <Text style={styles.inspectPillText}>Tap to inspect</Text>
      </TouchableOpacity>

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onToggleMute}
        style={[styles.soundToggleBtn, styles.soundToggleBtnAbsolute]}
      >
        <Ionicons
          color="#FFFFFF"
          name={isMuted ? 'volume-mute' : 'volume-high'}
          size={16}
        />
      </TouchableOpacity>
    </View>
  );
};
LoopingVideoPreview.displayName = 'LoopingVideoPreview';

const InspectVideoView: React.FC<{ uri: string; isMuted: boolean; isMirrored?: boolean }> = ({
  uri,
  isMuted,
  isMirrored = false,
}) => {
  const inspectPlayer = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = isMuted;
    p.play();
  });

  useEffect(() => {
    if (inspectPlayer) {
      try {
        inspectPlayer.muted = isMuted;
      } catch {}
    }
  }, [inspectPlayer, isMuted]);

  return (
    <VideoView
      contentFit="contain"
      nativeControls={false}
      player={inspectPlayer}
      surfaceType="textureView"
      style={[styles.fullscreenInspectMedia, isMirrored && { transform: [{ scaleX: -1 }] }]}
    />
  );
};
InspectVideoView.displayName = 'InspectVideoView';

interface RecordingTimerBadgeProps {
  isRecording: boolean;
  onTimeout?: () => void;
}

const RecordingTimerBadge: React.FC<RecordingTimerBadgeProps> = React.memo(
  ({ isRecording, onTimeout }) => {
    const [seconds, setSeconds] = useState(0);
    const onTimeoutRef = useRef(onTimeout);
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
      onTimeoutRef.current = onTimeout;
    }, [onTimeout]);

    useEffect(() => {
      if (!isRecording) {
        setSeconds(0);
        return;
      }
      setSeconds(0);
      let count = 0;
      const interval = setInterval(() => {
        count += 1;
        if (count >= 10) {
          clearInterval(interval);
          setSeconds(10);
          onTimeoutRef.current?.();
        } else {
          setSeconds(count);
        }
      }, 1000);

      const pulseLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 0.35,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ])
      );
      pulseLoop.start();

      return () => {
        clearInterval(interval);
        pulseLoop.stop();
      };
    }, [isRecording]);

    if (!isRecording) return null;

    return (
      <View pointerEvents="none" style={styles.recordingBadge}>
        <Animated.View style={[styles.pulsingRedDot, { opacity: pulseAnim }]} />
        <Text style={styles.recordingText}>
          REC 0:{seconds < 10 ? `0${seconds}` : seconds} / 0:10
        </Text>
      </View>
    );
  }
);
RecordingTimerBadge.displayName = 'RecordingTimerBadge';

export const SnapUploadModal: React.FC<SnapUploadModalProps> = ({
  visible,
  onClose,
  onSubmit,
  onSubmitSnap,
  onPublish,
  onPostToVault,
  onMediaCaptured,
  dareMode = false,
  dareMissionTitle,
  currentUser = {
    name: 'Alex Rivera',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100',
  },
  hasDroppedToday: propHasDroppedToday = false,
  onNavigateTab,
}) => {
  const storeHasDroppedToday = useVaultStore((state) => state.hasDroppedToday);
  const executeVaultDrop = useVaultStore((state) => state.executeVaultDrop);
  const hasDroppedToday = Boolean(propHasDroppedToday || storeHasDroppedToday);

  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const cameraRef = useRef<any>(null);
  const previewScrollRef = useRef<any>(null);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderRelease: (_, gestureState) => {
        // If swiped down more than 40px with downward velocity
        if (gestureState.dy > 40 || gestureState.vy > 0.5) {
          handleClose();
        }
      },
    })
  ).current;

  // States
  const [facing, setFacing] = useState<'back' | 'front'>('front');
  const [cameraMode, setCameraMode] = useState<'picture' | 'video'>('picture');
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedMedia, setCapturedMedia] = useState<{
    uri: string;
    mediaType: 'photo' | 'video';
    facing?: 'back' | 'front';
    thumbnailUri?: string;
  } | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTransitioningMode, setIsTransitioningMode] = useState(false);
  const shutterPulseAnim = useRef(new Animated.Value(1)).current;
  const [isMuted, setIsMuted] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedTape, setSelectedTape] = useState(TAPE_COLORS[0]);
  const [selectedSpot, setSelectedSpot] = useState<string | null>(null);
  const [customSpotsList, setCustomSpotsList] = useState<string[]>([]);
  const [isCustomSpotModalOpen, setIsCustomSpotModalOpen] = useState(false);
  const [customSpotInput, setCustomSpotInput] = useState('');
  const [isInspectOpen, setIsInspectOpen] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState<'scrapbook' | 'vault' | null>(null);
  const [showReplaceConfirmModal, setShowReplaceConfirmModal] = useState(false);

  // Lightweight Toast Banner State
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastAnim = useRef(new Animated.Value(0)).current;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    toastAnim.setValue(0);
    Animated.sequence([
      Animated.timing(toastAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.delay(2600),
      Animated.timing(toastAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => setToastMessage(null));
  };

  // Post to Campus Vault (24h Gated Story) state
  const [isVaultPost, setIsVaultPost] = useState(false);
  const [teaserHook, setTeaserHook] = useState('');

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setIsKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setIsKeyboardVisible(false);
        // Reset scroll position so washi dots and top bar return to view
        previewScrollRef.current?.scrollTo({ y: 0, animated: true });
      }
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Heartbeat pulse animation for shutter ring & recording dot
  useEffect(() => {
    let anim: Animated.CompositeAnimation | null = null;
    if (isRecording) {
      anim = Animated.loop(
        Animated.sequence([
          Animated.timing(shutterPulseAnim, {
            toValue: 1.14,
            duration: 400,
            useNativeDriver: true,
          }),
          Animated.timing(shutterPulseAnim, {
            toValue: 1,
            duration: 400,
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
    } else {
      shutterPulseAnim.setValue(1);
    }
    return () => {
      anim?.stop();
    };
  }, [isRecording]);

  const resetCapture = () => {
    setCapturedMedia(null);
    setCaption('');
    setIsRecording(false);
    setIsCapturing(false);
    setIsMuted(false);
    setCameraMode('picture');
    setSelectedSpot(null);
    setIsVaultPost(false);
    setTeaserHook('');
    setIsInspectOpen(false);
    setIsCustomSpotModalOpen(false);
    setCustomSpotInput('');
    setIsSubmitting(null);
  };

  const handleClose = () => {
    setIsInspectOpen(false);
    setIsCustomSpotModalOpen(false);
    resetCapture();
    onClose();
  };

  // Media Capture Actions
  const takePhoto = async () => {
    if (!cameraRef.current || isCapturing) return;
    try {
      setIsCapturing(true);
      if (cameraMode !== 'picture') {
        setCameraMode('picture');
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      let photo;
      try {
        photo = await cameraRef.current.takePictureAsync({
          quality: 0.95,
          shutterSound: false,
          skipProcessing: false, // Enable ISP auto-exposure & color calibration
        });
      } catch (err) {
        photo = await cameraRef.current.takePictureAsync({
          quality: 0.85,
          shutterSound: false,
          skipProcessing: false,
        });
      }
      if (photo?.uri) {
        let finalUri = photo.uri;
        if (facing === 'front') {
          try {
            const manipulated = await ImageManipulator.manipulateAsync(
              photo.uri,
              [{ flip: ImageManipulator.FlipType.Horizontal }],
              { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG }
            );
            if (manipulated?.uri) {
              finalUri = manipulated.uri;
            }
          } catch (err) {
            console.warn('ImageManipulator flip failed, using raw photo:', err);
          }
        }

        // Anti-Black-Screen Sanity Check (prevent covered lens / pitch-black cheating)
        if (dareMode) {
          const sanity = await checkPhotoLuminosity(finalUri);
          if (sanity.isTooDark) {
            Alert.alert(
              'Too Dark! 📸',
              "Point your camera at your surroundings or desk — pitch-black / covered lens photos aren't allowed for the daily dare!"
            );
            setIsCapturing(false);
            return;
          }
        }

        if (onMediaCaptured) {
          onMediaCaptured({
            uri: finalUri,
            mediaType: 'photo',
          });
          handleClose();
          return;
        }
        setCapturedMedia({
          uri: finalUri,
          mediaType: 'photo',
          facing,
        });
      }
    } catch (e) {
      console.warn('Take photo failed', e);
      if (Platform.OS === 'web') {
        const samplePhoto =
          'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=800&auto=format&fit=crop&q=80';
        if (onMediaCaptured) {
          onMediaCaptured({ uri: samplePhoto, mediaType: 'photo' });
          handleClose();
          return;
        }
        setCapturedMedia({ uri: samplePhoto, mediaType: 'photo', facing });
      }
    } finally {
      setIsCapturing(false);
    }
  };

  // 2. Start Video Recording
  const startRecording = async () => {
    if (!cameraRef.current || isRecording) return;
    try {
      if (!micPermission?.granted) {
        const res = await requestMicPermission();
        if (!res?.granted) {
          console.warn('Microphone permission required for video recording');
          return;
        }
      }
      // Seamless Transition: warm freeze frame prevents black screen flash
      setIsTransitioningMode(true);
      setCameraMode('video');
      setTimeout(() => setIsTransitioningMode(false), 240);
      await new Promise((resolve) => setTimeout(resolve, 150));

      setIsRecording(true);

      const videoPromise = cameraRef.current.recordAsync({
        maxDuration: 15,
      });
      const video = await videoPromise;
      if (video?.uri) {
        let thumbUri: string | undefined;
        try {
          const res = await VideoThumbnails.getThumbnailAsync(video.uri, { time: 100 });
          thumbUri = res.uri;
        } catch (e) {
          console.warn('Thumbnail generation error from camera video:', e);
        }
        if (onMediaCaptured) {
          onMediaCaptured({
            uri: video.uri,
            mediaType: 'video',
            thumbnailUri: thumbUri,
          } as any);
          handleClose();
          return;
        }
        setCapturedMedia({
          uri: video.uri,
          mediaType: 'video', // Explicitly tag as video
          facing,
          thumbnailUri: thumbUri,
        });
      }
    } catch (error) {
      console.warn('Video recording error:', error);
      setCameraMode('picture');
    } finally {
      setIsRecording(false);
      // Do not force back to picture mode immediately to avoid second black screen flash
    }
  };

  // 3. Stop Video Recording
  const stopRecording = () => {
    if (cameraRef.current && isRecording) {
      try {
        cameraRef.current.stopRecording();
      } catch (e) {
        // Safe catch
      }
    }
    setIsRecording(false);
  };

  // 4. Clean Isolated Shutter Handler
  const handlePress = () => {
    if (!isRecording) {
      takePhoto();
    }
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsEditing: false,
      quality: 0.85,
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      const asset = result.assets[0];
      const isVid = asset.type === 'video';

      if (dareMode && !isVid) {
        const sanity = await checkPhotoLuminosity(asset.uri);
        if (sanity.isTooDark) {
          Alert.alert(
            'Too Dark! 📸',
            "Select a photo with clear lighting — pitch-black / covered lens photos aren't allowed for the daily dare!"
          );
          return;
        }
      }

      let thumbUri: string | undefined;
      if (isVid) {
        try {
          const res = await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 100 });
          thumbUri = res.uri;
        } catch (e) {
          console.warn('Thumbnail generation error from picked video:', e);
        }
      }

      const captured = {
        uri: asset.uri,
        mediaType: isVid ? ('video' as const) : ('photo' as const),
        thumbnailUri: thumbUri,
      };
      if (onMediaCaptured) {
        onMediaCaptured(captured as any);
        handleClose();
        return;
      }
      setCapturedMedia({
        ...captured,
        facing: 'back',
      });
    }
  };

  const handleVaultButtonPress = () => {
    if (!capturedMedia || isSubmitting) return;

    if (hasDroppedToday) {
      Keyboard.dismiss();
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch {}

      setShowReplaceConfirmModal(true);
    } else {
      handlePublishDestination(true, false);
    }
  };

  const handlePublishDestination = async (
    isVaultChoice: boolean,
    isReplacementChoice: boolean = false
  ) => {
    if (!capturedMedia || isSubmitting) return;

    // 1. Button press haptics
    try {
      if (isVaultChoice) {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } else {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch {}

    // 2. Set submitting state (disable button, show spinner)
    setIsSubmitting(isVaultChoice ? 'vault' : 'scrapbook');
    await new Promise((resolve) => setTimeout(resolve, 350));

    const mediaType =
      ((capturedMedia as any)?.type || capturedMedia?.mediaType || 'photo') === 'video'
        ? 'video'
        : 'photo';
    const captionText = caption?.trim() || '';
    const spotName = selectedSpot ? selectedSpot.trim() : undefined;
    const nowIso = new Date().toISOString();

    let thumbUri = capturedMedia.thumbnailUri;
    if (mediaType === 'video' && !thumbUri) {
      try {
        const res = await VideoThumbnails.getThumbnailAsync(capturedMedia.uri, { time: 100, quality: 0.85 });
        thumbUri = res.uri;
      } catch (e) {
        try {
          const res2 = await VideoThumbnails.getThumbnailAsync(capturedMedia.uri, { time: 0, quality: 0.85 });
          thumbUri = res2.uri;
        } catch (e2) {
          console.warn('Thumbnail generation fallback error:', e2);
        }
      }
    }

    const payload = {
      id: `${isVaultChoice ? 'vault' : 'scrapbook'}-${Date.now()}`,
      uri: capturedMedia.uri,
      mediaUri: capturedMedia.uri,
      image: capturedMedia.uri,
      imageUrl: capturedMedia.uri,
      videoUri: mediaType === 'video' ? capturedMedia.uri : undefined,
      thumbnailUri: thumbUri || (mediaType === 'photo' ? capturedMedia.uri : undefined),
      mediaType,
      type: mediaType === 'video' ? 'reel' : 'polaroid',
      facing: capturedMedia.facing,
      isMirrored: mediaType === 'video' && capturedMedia.facing === 'front',
      author: currentUser,
      authorName: currentUser.name,
      avatar: currentUser.avatar,
      authorAvatar: currentUser.avatar,
      batch: 'Batch of 2026',
      spot: spotName,
      location: spotName,
      locationTag: spotName,
      caption: captionText,
      captionText,
      createdAt: nowIso,
      timestamp: 'Just now',
      expiresAt: isVaultChoice ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : undefined,
      destination: isVaultChoice ? 'vault' : 'scrapbook',
      isVaultPost: isVaultChoice,
      teaserHook: captionText || (isVaultChoice ? 'Exclusive Vault Drop' : 'Campus Scrapbook Memory'),
      unlockPrice: isVaultChoice ? 15 : undefined,
      isReplacement: isReplacementChoice,
    };

    if (isVaultChoice) {
      executeVaultDrop({
        mediaUri: capturedMedia.uri,
        videoUri: mediaType === 'video' ? capturedMedia.uri : undefined,
        thumbnailUri: thumbUri,
        mediaType,
        caption: captionText,
        teaserHook: captionText || 'Exclusive Vault Drop',
        location: spotName,
        isReplacement: isReplacementChoice,
      });

      if (onPostToVault) {
        onPostToVault(payload);
      }
      onNavigateTab?.('deck');
    } else {
      const publishFn = onPublish || onSubmit || onSubmitSnap;
      if (publishFn) {
        publishFn(payload);
      }
      onNavigateTab?.('feed');
    }

    if (onMediaCaptured) {
      onMediaCaptured({
        uri: capturedMedia.uri,
        mediaType,
      });
    }

    setIsSubmitting(null);
    handleClose();
  };

  if (!visible) return null;

  return (
    <Modal animationType="slide" onRequestClose={handleClose} transparent={true} visible={visible}>
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.root,
            {
              marginTop: Platform.OS === 'android' ? 14 : insets.top + 6,
              paddingTop: capturedMedia ? 8 : 6,
              paddingBottom: capturedMedia ? (insets.bottom || 16) : (insets.bottom || 12),
              paddingHorizontal: capturedMedia ? 16 : 0,
              backgroundColor: capturedMedia ? '#FFFFFF' : '#FAF9F6',
              justifyContent: capturedMedia ? 'space-between' : undefined,
            },
          ]}
        >
        {/* ================= STAGE 1: CAMERA CAPTURE ================= */}
        {!capturedMedia ? (
          <View style={styles.cameraContainer}>
            {/* Subtle Drag Handle at the very top edge */}
            <View pointerEvents="box-none" style={styles.sheetHandleRow} {...panResponder.panHandlers}>
              <View style={styles.pullHandlePill} />
            </View>

            {/* Dominant Full-Sheet Viewfinder */}
            <View style={styles.viewfinderWrapper}>
              {!permission?.granted ? (
                <View style={styles.permissionBox}>
                  <Text style={styles.permissionText}>Camera permission needed</Text>
                  <TouchableOpacity onPress={requestPermission} style={styles.permissionButton}>
                    <Text style={styles.permissionBtnText}>Allow Access</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <CameraView
                    animateShutter={false}
                    autofocus="on"
                    facing={facing}
                    mirror={false}
                    mode={cameraMode}
                    mute={false}
                    ref={cameraRef}
                    style={StyleSheet.absoluteFill}
                    videoQuality="1080p"
                    videoStabilizationMode="off"
                  />

                  {/* Seamless Mode Switch Scrim: Eliminates black screen flash on long-press record */}
                  {isTransitioningMode && (
                    <View
                      pointerEvents="none"
                      style={[
                        StyleSheet.absoluteFill,
                        {
                          backgroundColor: '#1C1917',
                          opacity: 0.82,
                        },
                      ]}
                    />
                  )}

                  {/* Top Floating Layer: State-Swapped between Recording Timer and Mission Prompt */}
                  <View
                    pointerEvents="box-none"
                    style={[
                      styles.topFloatingLayer,
                      isRecording && { alignItems: 'center' },
                    ]}
                  >
                    {isRecording ? (
                      <>
                        {/* Balancing left spacer (36px width matches 36px close button) */}
                        <View style={{ width: 36, height: 36 }} />

                        {/* Clean centered record timer pill */}
                        <RecordingTimerBadge
                          isRecording={isRecording}
                          onTimeout={stopRecording}
                        />

                        {/* Minimal translucent close button */}
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={handleClose}
                          style={styles.floatingCloseBtn}
                          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                          <Ionicons name="close" size={20} color="#FFFFFF" />
                        </TouchableOpacity>
                      </>
                    ) : (
                      <>
                        {dareMissionTitle ? (
                          <View style={styles.missionPromptOverlay} pointerEvents="none">
                            <Text style={styles.missionPromptTag}>⚡ TODAY'S MISSION</Text>
                            <Text style={styles.missionPromptText} numberOfLines={2}>
                              {dareMissionTitle}
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.floatingLiveBadge}>
                            <View style={styles.liveDot} />
                            <Text style={styles.floatingLiveText}>
                              {dareMode ? 'DARE CAM' : 'LIVE'}
                            </Text>
                          </View>
                        )}

                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={handleClose}
                          style={styles.floatingCloseBtn}
                          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        >
                          <Ionicons name="close" size={20} color="#FFFFFF" />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>

                  {/* Bottom Floating Layer: Text Hint + Frosted Action Controls */}
                  <View style={styles.bottomFloatingLayer} pointerEvents="box-none">
                    <Text style={styles.floatingInstructionText}>
                      Tap for photo · Hold for 10s video
                    </Text>

                    <View style={styles.floatingActionRow}>
                      {/* Left: Gallery Picker */}
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={pickImage}
                        style={styles.frostedControlBtn}
                      >
                        <Ionicons color="#FFFFFF" name="images-outline" size={22} />
                      </TouchableOpacity>

                      {/* Center: Dual-Ring Shutter Button */}
                      <TouchableOpacity
                        activeOpacity={0.88}
                        delayLongPress={200}
                        onLongPress={startRecording}
                        onPress={handlePress}
                        onPressOut={stopRecording}
                        style={[
                          styles.shutterOuter,
                          isRecording && styles.shutterOuterRecording,
                        ]}
                      >
                        <View
                          style={[
                            styles.shutterInner,
                            isRecording && styles.shutterInnerRecording,
                          ]}
                        />
                      </TouchableOpacity>

                      {/* Right: Camera Flip Toggle */}
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setFacing(facing === 'front' ? 'back' : 'front')}
                        style={styles.frostedControlBtn}
                      >
                        <Ionicons color="#FFFFFF" name="sync-outline" size={22} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </>
              )}
            </View>
          </View>
        ) : (
          /* ================= STAGE 2: CLEAN MODERN REVIEW ================= */
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <TouchableWithoutFeedback accessible={false} onPress={Keyboard.dismiss}>
              <View style={styles.previewContainer}>
              {/* Top Drag Handle for Sheet Gestures */}
              <View pointerEvents="box-none" style={styles.sheetHandleRow} {...panResponder.panHandlers}>
                <View style={styles.pullHandlePill} />
              </View>

              {/* Header: Symmetrical Icon Header (Retake + Centered Title + Close) */}
              <View style={styles.previewHeader}>
                {/* Left: Retake Icon Button */}
                <TouchableOpacity
                  onPress={resetCapture}
                  style={styles.reviewCircleBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Retake photo"
                >
                  <Ionicons name="arrow-back" size={17} color="#18181B" />
                </TouchableOpacity>

                {/* Center: Title (Cleanly below handle bar) */}
                <Text style={styles.reviewCenterTitle}>Scrapbook Snap</Text>

                {/* Right: Close '✕' */}
                <TouchableOpacity
                  onPress={handleClose}
                  style={styles.reviewCircleBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Close"
                >
                  <Ionicons name="close" size={17} color="#18181B" />
                </TouchableOpacity>
              </View>

              {/* Media Preview Card (Explicit fixed container rendering between Retake and User Profile) */}
              <View style={styles.modernMediaContainer}>
                {capturedMedia?.mediaType === 'video' ? (
                  !isInspectOpen ? (
                    <LoopingVideoPreview
                      key={capturedMedia.uri}
                      isMirrored={capturedMedia.facing === 'front'}
                      isMuted={isMuted}
                      onInspect={() => setIsInspectOpen(true)}
                      onToggleMute={() => setIsMuted(!isMuted)}
                      uri={capturedMedia.uri}
                    />
                  ) : (
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} />
                  )
                ) : (
                  <TouchableOpacity
                    activeOpacity={0.95}
                    onPress={() => setIsInspectOpen(true)}
                    style={StyleSheet.absoluteFill}
                  >
                    {capturedMedia?.uri ? (
                      <Image
                        resizeMode="cover"
                        source={{ uri: capturedMedia.uri }}
                        style={StyleSheet.absoluteFill}
                      />
                    ) : null}
                    {/* Top Floating Controls for Photo (Corner Pinning) */}
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => setIsInspectOpen(true)}
                      style={[styles.inspectPill, styles.inspectPillAbsolute]}
                    >
                      <Text style={styles.inspectPillIcon}>⛶</Text>
                      <Text style={styles.inspectPillText}>Tap to inspect</Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                )}
              </View>

              {/* Bottom Controls Cluster (Keep Compact & Pinned to Bottom) */}
              <View style={styles.bottomControlsCluster}>
                {/* 1. Micro Profile Info Row (Avatar + Name only) */}
                <View style={styles.modernAuthorRow}>
                  <Image source={{ uri: currentUser.avatar }} style={styles.modernAuthorAvatar} />
                  <Text style={styles.modernAuthorName}>{currentUser.name}</Text>
                </View>

                {/* 2. Dedicated Horizontal Scrolling Row of Location Chips */}
                <View style={styles.locationChipsContainer}>
                  <ScrollView
                    contentContainerStyle={styles.locationChipsScroll}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                  >
                    {/* Leading action: + Custom at the start of the row */}
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => setIsCustomSpotModalOpen(true)}
                      style={styles.locationChipCustom}
                    >
                      <Ionicons name="add" size={13} color="#18181B" style={{ marginRight: 2 }} />
                      <Text style={styles.locationChipCustomText}>Custom</Text>
                    </TouchableOpacity>

                    {[...DEFAULT_CAMPUS_SPOTS, ...customSpotsList].map((spot) => {
                      const isActive = selectedSpot === spot;
                      return (
                        <TouchableOpacity
                          activeOpacity={0.75}
                          key={spot}
                          onPress={() => setSelectedSpot(isActive ? null : spot)}
                          style={[
                            styles.locationChip,
                            isActive && styles.locationChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.locationChipText,
                              isActive && styles.locationChipTextActive,
                            ]}
                          >
                            {spot}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* 3. Sleek Unified Caption Input Bar */}
                <View style={styles.modernCaptionWrapper}>
                  <TextInput
                    maxLength={60}
                    onChangeText={setCaption}
                    onSubmitEditing={Keyboard.dismiss}
                    placeholder="Attending class, chilling... ✨"
                    placeholderTextColor="#A1A1AA"
                    returnKeyType="done"
                    style={styles.modernCaptionInput}
                    value={caption}
                  />
                  <Text style={styles.modernCharCounter}>{caption.length}/60</Text>
                </View>

                {/* 4. Single Aesthetic Obsidian Action Button (Vault Removed) */}
                <View style={styles.singleActionContainer}>
                  <TouchableOpacity
                    activeOpacity={0.88}
                    disabled={isSubmitting !== null}
                    onPress={() => handlePublishDestination(false)}
                    style={styles.singleActionBtn}
                  >
                    <LinearGradient
                      colors={['#18181B', '#27272A']}
                      end={{ x: 1, y: 1 }}
                      start={{ x: 0, y: 0 }}
                      style={styles.singleActionGradientFill}
                    >
                      {isSubmitting === 'scrapbook' ? (
                        <View style={styles.buttonLoadingRow}>
                          <ActivityIndicator size="small" color="#FFFFFF" />
                          <Text style={styles.singleActionText}>Adding to Scrapbook...</Text>
                        </View>
                      ) : (
                        <View style={styles.singleActionRow}>
                          <Ionicons name="bookmark" size={15} color="#FFFFFF" />
                          <Text style={styles.singleActionText}>Save to Scrapbook</Text>
                        </View>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Floating Limit / Status Toast */}
              {toastMessage && (
                <Animated.View
                  style={[
                    styles.floatingToast,
                    {
                      opacity: toastAnim,
                      transform: [
                        {
                          translateY: toastAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [-16, 0],
                          }),
                        },
                      ],
                    },
                  ]}
                  pointerEvents="none"
                >
                  <Ionicons name="information-circle" size={18} color="#FF8533" />
                  <Text style={styles.floatingToastText}>{toastMessage}</Text>
                </Animated.View>
              )}
            </View>
          </TouchableWithoutFeedback>
          </KeyboardAvoidingView>
        )}

        {/* Fullscreen Media Inspection Modal */}
        <Modal
          visible={isInspectOpen}
          transparent={false}
          animationType="fade"
          onRequestClose={() => setIsInspectOpen(false)}
        >
          <View style={styles.fullscreenInspectContainer}>
            {/* Top Bar with Close Button & Sound Toggle */}
            <View style={[styles.fullscreenInspectHeader, { paddingTop: Platform.OS === 'android' ? 24 : insets.top + 8 }]}>
              <View style={styles.inspectHeaderBadge}>
                <Text style={styles.inspectHeaderBadgeText}>
                  {capturedMedia?.mediaType === 'video' ? '▶ Uncropped Video' : '📷 Uncropped Photo'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {capturedMedia?.mediaType === 'video' && (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setIsMuted(!isMuted)}
                    style={styles.fullscreenInspectCloseBtn}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <Ionicons
                      name={isMuted ? 'volume-mute' : 'volume-high'}
                      size={18}
                      color="#FFFFFF"
                    />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setIsInspectOpen(false)}
                  style={styles.fullscreenInspectCloseBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="close" size={22} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Uncropped Media Stage */}
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => setIsInspectOpen(false)}
              style={styles.fullscreenInspectMediaWrapper}
            >
              {capturedMedia?.mediaType === 'video' && Boolean(capturedMedia?.uri) ? (
                <InspectVideoView
                  uri={capturedMedia.uri}
                  isMuted={isMuted}
                  isMirrored={capturedMedia.facing === 'front'}
                />
              ) : (
                <Image
                  source={{ uri: capturedMedia?.uri }}
                  style={styles.fullscreenInspectMedia}
                  resizeMode="contain"
                />
              )}
            </TouchableOpacity>

            {/* Bottom Hint */}
            <View style={[styles.fullscreenInspectFooter, { paddingBottom: insets.bottom + 12 }]}>
              <Text style={styles.fullscreenInspectHint}>Tap anywhere to exit</Text>
            </View>
          </View>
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
                  <Text style={styles.customSpotTitle}>📍 Custom Campus Spot</Text>
                  <TextInput
                    value={customSpotInput}
                    onChangeText={setCustomSpotInput}
                    placeholder="e.g. Student Center, Gym, Quad Lawn"
                    placeholderTextColor="#A1A1AA"
                    maxLength={30}
                    autoFocus
                    style={styles.customSpotInput}
                  />
                  <View style={styles.customSpotBtnRow}>
                    <TouchableOpacity
                      onPress={() => {
                        setCustomSpotInput('');
                        setIsCustomSpotModalOpen(false);
                      }}
                      style={styles.customSpotCancelBtn}
                    >
                      <Text style={styles.customSpotCancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        const trimmed = customSpotInput.trim();
                        if (trimmed) {
                          const formatted = trimmed.startsWith('📍') ? trimmed : `📍 ${trimmed}`;
                          setSelectedSpot(formatted);
                          if (!customSpotsList.includes(formatted)) {
                            setCustomSpotsList((prev) => [...prev, formatted]);
                          }
                        }
                        setCustomSpotInput('');
                        setIsCustomSpotModalOpen(false);
                      }}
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

        {/* Custom Sleek Bottom Action Sheet: Replace Today's Vault Drop */}
        {showReplaceConfirmModal && (
          <Modal
            transparent
            animationType="slide"
            visible={showReplaceConfirmModal}
            onRequestClose={() => setShowReplaceConfirmModal(false)}
          >
            <View style={styles.actionSheetBackdrop}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={() => setShowReplaceConfirmModal(false)}
              />
              <View
                style={[
                  styles.actionSheetContainer,
                  { paddingBottom: Math.max(insets.bottom + 16, 28) },
                ]}
              >
                {/* Subtle Grab Bar */}
                <View style={styles.actionSheetGrabBar} />

                {/* Soft warm pill icon */}
                <View style={styles.actionSheetIconWrap}>
                  <Text style={styles.actionSheetIconText}>⚡</Text>
                </View>

                {/* Header Title & Subtitle */}
                <Text style={styles.actionSheetTitle}>Already Dropped to Deck Today</Text>
                <Text style={styles.actionSheetSubtitle}>
                  You've already contributed to today's Campus Deck. Want to replace it, or save this moment to your Scrapbook?
                </Text>

                {/* Stacked Vertical Action Buttons */}
                <View style={styles.actionSheetButtonsWrap}>
                  {/* 1. Primary Button: Save to Scrapbook */}
                  <TouchableOpacity
                    activeOpacity={0.88}
                    style={styles.actionSheetPrimaryBtn}
                    onPress={() => {
                      setShowReplaceConfirmModal(false);
                      handlePublishDestination(false);
                    }}
                  >
                    <Text style={styles.actionSheetPrimaryBtnText}>📖 Save to Scrapbook</Text>
                  </TouchableOpacity>

                  {/* 2. Secondary Button: Replace Today's Drop */}
                  <TouchableOpacity
                    activeOpacity={0.88}
                    style={styles.actionSheetSecondaryBtn}
                    onPress={() => {
                      setShowReplaceConfirmModal(false);
                      handlePublishDestination(true, true);
                    }}
                  >
                    <Text style={styles.actionSheetSecondaryBtnText}>⚡ Replace Today's Drop</Text>
                  </TouchableOpacity>

                  {/* 3. Cancel Button: Keep Original & Cancel */}
                  <TouchableOpacity
                    activeOpacity={0.7}
                    style={styles.actionSheetCancelBtn}
                    onPress={() => setShowReplaceConfirmModal(false)}
                  >
                    <Text style={styles.actionSheetCancelBtnText}>Keep Original & Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>
        )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  root: {
    flex: 1,
    backgroundColor: '#FAF9F6',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: 'hidden',
  },
  // Camera Screen
  cameraContainer: {
    flex: 1,
    width: '100%',
    position: 'relative',
  },
  sheetHandleRow: {
    height: 18,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  viewfinderWrapper: {
    flex: 1,
    width: '94%',
    alignSelf: 'center',
    borderRadius: 28, // Sleek rounded corners matching 9:16 viewport
    overflow: 'hidden',
    backgroundColor: '#000000',
    position: 'relative',
    marginBottom: 8,
    shadowColor: '#18181B',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 6,
  },
  topFloatingLayer: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    zIndex: 40,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  floatingCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  floatingLiveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  missionPromptOverlay: {
    flex: 1,
    marginRight: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  missionPromptTag: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FF6B00',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  missionPromptText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    lineHeight: 16,
  },
  bottomFloatingLayer: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    zIndex: 40,
    alignItems: 'center',
  },
  floatingInstructionText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
    textAlign: 'center',
    marginBottom: 14,
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  floatingActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    width: '85%',
  },
  frostedControlBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.40)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  shutterOuterRecording: {
    borderColor: '#EF4444',
    transform: [{ scale: 1.1 }],
  },
  shutterInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EF4444',
  },
  shutterInnerRecording: {
    backgroundColor: '#EF4444',
    width: 28,
    height: 28,
    borderRadius: 6,
  },
  recordingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.85)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pulsingRedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    marginRight: 8,
  },
  recordingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  permissionText: {
    color: '#FFFFFF',
    fontSize: 14,
    marginBottom: 12,
  },
  permissionButton: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  permissionBtnText: {
    color: '#000000',
    fontWeight: '600',
    fontSize: 12,
  },

  // Preview Screen
  previewContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: 0,
  },
  previewHeader: {
    height: 38,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 0,
    marginTop: 2,
    marginBottom: 4,
    position: 'relative',
  },
  pullHandlePill: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D4D4D8',
  },
  reviewCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  reviewCenterTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#18181B',
    letterSpacing: -0.2,
  },
  retakeBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  retakeBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#27272A',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontSize: 13,
    color: '#71717A',
    fontWeight: '600',
  },
  previewScrollContent: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 0,
    paddingBottom: 0,
  },
  // Modern Review Stage
  modernReviewScrollContent: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 0,
  },
  modernMediaContainer: {
    width: '100%',
    height: 480,
    maxHeight: '58%',
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#000000',
    marginVertical: 12,
    alignSelf: 'center',
    position: 'relative',
    shadowColor: '#18181B',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 4,
  },
  modernMediaContainerVideo: {
    height: Math.min(Math.round(SCREEN_HEIGHT * 0.54), 540),
    aspectRatio: 9 / 16,
    maxWidth: '94%',
  },
  modernMediaContainerPhoto: {
    height: Math.min(Math.round(SCREEN_HEIGHT * 0.54), 540),
    aspectRatio: 9 / 16,
    maxWidth: '94%',
  },
  modernMediaImage: {
    width: '100%',
    height: '100%',
  },
  mediaElementWrapper: {
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  mediaElement: {
    width: '100%',
    height: '100%',
  },
  pauseOverlay: {
    ...(StyleSheet.absoluteFill as any),
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoOverlayControls: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 30,
  },
  videoControlsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  videoBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  photoBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  videoBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  inspectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  inspectPillAbsolute: {
    position: 'absolute',
    top: 12,
    left: 12,
    zIndex: 25,
  },
  inspectPillIcon: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  inspectPillText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 11,
    fontWeight: '600',
  },
  soundToggleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundToggleBtnAbsolute: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 25,
  },
  bottomControlsCluster: {
    width: '100%',
    paddingBottom: 4,
  },
  modernAuthorRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 0,
    paddingHorizontal: 2,
  },
  modernAuthorAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E4E4E7',
  },
  modernAuthorName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#18181B',
  },
  // Dedicated Location Chips
  locationChipsContainer: {
    width: '100%',
    marginTop: 8,
    marginBottom: 0,
  },
  locationChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 1,
  },
  locationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F4F5',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  locationChipActive: {
    backgroundColor: '#18181B',
    borderColor: '#18181B',
  },
  locationChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#3F3F46',
  },
  locationChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  locationChipCustom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#A1A1AA',
    paddingHorizontal: 11,
    paddingVertical: 5.5,
    borderRadius: 16,
  },
  locationChipCustomPlus: {
    fontSize: 13,
    fontWeight: '700',
    color: '#71717A',
  },
  locationChipCustomText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#71717A',
  },
  modernCaptionWrapper: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 44,
    marginTop: 8,
    marginBottom: 0,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  modernCaptionInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#18181B',
    padding: 0,
  },
  modernCharCounter: {
    fontSize: 11,
    color: '#A1A1AA',
    marginLeft: 8,
    fontWeight: '500',
  },
  singleActionContainer: {
    width: '100%',
    marginTop: 10,
  },
  singleActionBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#18181B',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  singleActionGradientFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  singleActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  singleActionText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  // Custom Sleek Bottom Action Sheet Styles
  actionSheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  actionSheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 24,
  },
  actionSheetGrabBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E4E4E7',
    marginBottom: 16,
  },
  actionSheetIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  actionSheetIconText: {
    fontSize: 22,
  },
  actionSheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#18181B', // zinc-900
    textAlign: 'center',
    marginTop: 8,
  },
  actionSheetSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#71717A', // zinc-500
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
  },
  actionSheetButtonsWrap: {
    width: '100%',
    marginTop: 20,
    gap: 10,
  },
  actionSheetPrimaryBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    backgroundColor: '#18181B', // zinc-900
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionSheetPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  actionSheetSecondaryBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FFF7ED', // orange-50
    borderWidth: 1,
    borderColor: '#FED7AA', // orange-200
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionSheetSecondaryBtnText: {
    color: '#EA580C', // orange-600
    fontSize: 15,
    fontWeight: '600',
  },
  actionSheetCancelBtn: {
    width: '100%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  actionSheetCancelBtnText: {
    color: '#A1A1AA', // zinc-400
    fontSize: 14,
    fontWeight: '500',
  },
  buttonLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  floatingToast: {
    position: 'absolute',
    top: 48,
    alignSelf: 'center',
    backgroundColor: '#18181B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
    zIndex: 9999,
    maxWidth: '92%',
  },
  floatingToastText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  // Fullscreen Inspect Modal
  fullscreenInspectContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'space-between',
  },
  fullscreenInspectHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    zIndex: 20,
  },
  inspectHeaderBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  inspectHeaderBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  fullscreenInspectCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenInspectMediaWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  fullscreenInspectMedia: {
    width: '100%',
    height: '100%',
  },
  fullscreenInspectFooter: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 8,
  },
  fullscreenInspectHint: {
    color: '#71717A',
    fontSize: 12,
    fontWeight: '500',
  },
  // Custom Spot Modal
  customSpotBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  customSpotCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  customSpotTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#18181B',
    marginBottom: 14,
  },
  customSpotInput: {
    width: '100%',
    height: 46,
    backgroundColor: '#F4F4F5',
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 14,
    color: '#18181B',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    marginBottom: 16,
  },
  customSpotBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  customSpotCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  customSpotCancelText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#71717A',
  },
  customSpotSaveBtn: {
    backgroundColor: '#18181B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  customSpotSaveText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
