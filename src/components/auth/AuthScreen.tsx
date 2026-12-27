import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { validateCampusEmail, validateRealDisplayName } from '../../utils/campusAuth';
import {
  signUpCampusAccount,
  signInCampusAccount,
  validateCampusInviteCode,
  joinCampusWaitlist,
  resendCampusConfirmation,
  verifyCampusSignupOtp,
  requestCampusPasswordReset,
  verifyCampusPasswordReset,
} from '../../services/backendService';
import { useVaultStore } from '../../store/vaultStore';
import { LegalModal, type LegalDocType } from '../safety/LegalModal';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

const CHROME_BLEP_LOGO = require('../../../assets/auth/chrome_blep.png');
const STICKER_SHADES = require('../../../assets/auth/sticker_shades.png');
const STICKER_CAN = require('../../../assets/auth/sticker_can.png');
const STICKER_DIGICAM = require('../../../assets/auth/sticker_digicam.png');

const PHOTO_QUAD = require('../../../assets/auth/campus_quad.jpg');
const PHOTO_FEST = require('../../../assets/auth/campus_fest.jpg');
const PHOTO_CAFE = require('../../../assets/auth/campus_cafe.jpg');
const PHOTO_CAT_LEAVES = require('../../../assets/november_cat_leaves.jpg');

const DISPLAY_FONT = Platform.select({
  web: "'Syne', sans-serif",
  default: 'Syne_800ExtraBold',
});
const MARKER_FONT = Platform.select({
  web: "'Permanent Marker', cursive, sans-serif",
  default: 'PermanentMarker_400Regular',
});
const HAND_FONT = Platform.select({
  web: "'Caveat', cursive, sans-serif",
  default: 'Caveat_700Bold',
});

const PRESET_DEPARTMENTS = ['CSE', 'IT', 'Design', 'BBA', 'B.Arch', 'MBA'];
const PRESET_YEARS = ['2025', '2026', '2027', '2028'];

const DEV_ACCOUNTS = [
  {
    id: 'user_baby',
    name: 'Baby',
    username: 'baby',
    department: "CSE '27",
    bio: 'midnight chai + film rolls ✨',
    avatarUri:
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&h=300&fit=crop',
    campusId: 'parul.edu',
    discriminator: '0412',
  },
  {
    id: 'user_nana',
    name: 'Nana',
    username: 'nana',
    department: "Design '26",
    bio: 'collecting campus stamps & polaroids',
    avatarUri:
      'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=300&h=300&fit=crop',
    campusId: 'parul.edu',
    discriminator: '0891',
  },
];

type AuthMode = 'welcome' | 'signup' | 'signin';

interface SlideData {
  id: 'moments' | 'scrapbook' | 'desk';
  eyebrow: string;
  headline: string;
  highlightText: string;
}

const ONBOARDING_SLIDES: SlideData[] = [
  {
    id: 'moments',
    eyebrow: 'your daily campus ble;p',
    headline: 'Daily Moments',
    highlightText: 'parul campus only',
  },
  {
    id: 'scrapbook',
    eyebrow: 'capture the semester',
    headline: 'Campus Scrapbook',
    highlightText: 'memories that stick',
  },
  {
    id: 'desk',
    eyebrow: 'collect & connect',
    headline: 'Your Desk IRL',
    highlightText: 'stamps, pins & qr',
  },
];

const RANSOM_PALETTE = [
  { bg: '#1D4ED8', fg: '#FFFFFF', rot: '-4deg' },
  { bg: '#84CC16', fg: '#141413', rot: '3deg' },
  { bg: '#F97316', fg: '#FFFFFF', rot: '-3deg' },
  { bg: '#FACC15', fg: '#141413', rot: '4deg' },
  { bg: '#EC4899', fg: '#FFFFFF', rot: '-2deg' },
  { bg: '#18181B', fg: '#FAF8F2', rot: '3deg' },
];

const RansomWordStrip: React.FC<{ word: string; size?: 'sm' | 'md' }> = ({
  word,
  size = 'sm',
}) => {
  const dim = size === 'sm' ? 18 : 22;
  const fs = size === 'sm' ? 11 : 13;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2.5 }}>
      {word.split('').map((ch, idx) => {
        const pal = RANSOM_PALETTE[idx % RANSOM_PALETTE.length];
        return (
          <View
            key={`${ch}-${idx}`}
            style={{
              width: dim,
              height: dim + 2,
              backgroundColor: pal.bg,
              borderRadius: 3,
              alignItems: 'center',
              justifyContent: 'center',
              transform: [{ rotate: pal.rot }],
              shadowColor: '#000',
              shadowOpacity: 0.12,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 1 },
              elevation: 2,
            }}
          >
            <Text style={{ color: pal.fg, fontSize: fs, fontWeight: '900' }}>{ch}</Text>
          </View>
        );
      })}
    </View>
  );
};

const PuffyStarSticker: React.FC<{ size?: number; color?: string }> = ({
  size = 26,
  color = '#F59E0B',
}) => (
  <Svg width={size} height={size} viewBox="0 0 32 32">
    <Path
      d="M16 2.5 L19.9 10.6 L28.8 11.8 L22.3 18 L23.9 26.8 L16 22.5 L8.1 26.8 L9.7 18 L3.2 11.8 L12.1 10.6 Z"
      fill="#FFFFFF"
      stroke="#FFFFFF"
      strokeWidth={4}
      strokeLinejoin="round"
    />
    <Path
      d="M16 2.5 L19.9 10.6 L28.8 11.8 L22.3 18 L23.9 26.8 L16 22.5 L8.1 26.8 L9.7 18 L3.2 11.8 L12.1 10.6 Z"
      fill={color}
      stroke="#B91C1C"
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
  </Svg>
);

function buildStampOutlinePath(w: number, h: number, toothR = 3.2): string {
  const step = toothR * 2.55;
  const nx = Math.max(4, Math.floor((w - 12) / step));
  const ny = Math.max(3, Math.floor((h - 12) / step));
  const dx = (w - 8) / nx;
  const dy = (h - 8) / ny;
  let d = `M 4 4`;
  for (let i = 0; i < nx; i++) {
    const x1 = 4 + i * dx + dx * 0.25;
    const x2 = 4 + i * dx + dx * 0.75;
    const xEnd = 4 + (i + 1) * dx;
    d += ` L ${x1.toFixed(1)} 4 A ${toothR} ${toothR} 0 0 1 ${x2.toFixed(1)} 4 L ${xEnd.toFixed(1)} 4`;
  }
  for (let i = 0; i < ny; i++) {
    const y1 = 4 + i * dy + dy * 0.25;
    const y2 = 4 + i * dy + dy * 0.75;
    const yEnd = 4 + (i + 1) * dy;
    d += ` L ${(w - 4).toFixed(1)} ${y1.toFixed(1)} A ${toothR} ${toothR} 0 0 1 ${(w - 4).toFixed(1)} ${y2.toFixed(1)} L ${(w - 4).toFixed(1)} ${yEnd.toFixed(1)}`;
  }
  for (let i = nx - 1; i >= 0; i--) {
    const x1 = 4 + i * dx + dx * 0.75;
    const x2 = 4 + i * dx + dx * 0.25;
    const xEnd = 4 + i * dx;
    d += ` L ${x1.toFixed(1)} ${(h - 4).toFixed(1)} A ${toothR} ${toothR} 0 0 1 ${x2.toFixed(1)} ${(h - 4).toFixed(1)} L ${xEnd.toFixed(1)} ${(h - 4).toFixed(1)}`;
  }
  for (let i = ny - 1; i >= 0; i--) {
    const y1 = 4 + i * dy + dy * 0.75;
    const y2 = 4 + i * dy + dy * 0.25;
    const yEnd = 4 + i * dy;
    d += ` L 4 ${y1.toFixed(1)} A ${toothR} ${toothR} 0 0 1 4 ${y2.toFixed(1)} L 4 ${yEnd.toFixed(1)}`;
  }
  return `${d} Z`;
}

const BlepStampBadge: React.FC<{ count?: number; blue?: boolean }> = ({
  count = 1,
  blue = false,
}) => {
  const stroke = blue ? '#0047AB' : '#18181B';
  const dotBg = blue ? '#EF4444' : '#18181B';
  const stampPath = useMemo(() => buildStampOutlinePath(72, 44, 2.5), []);
  return (
    <View style={styles.stampBadgeWrap}>
      <Svg width={72} height={44} viewBox="0 0 72 44">
        <Path d={stampPath} fill="#FFFFFF" stroke={stroke} strokeWidth={2.2} />
        <SvgText
          x={36}
          y={27}
          textAnchor="middle"
          fill={stroke}
          fontSize={14.5}
          fontWeight="800"
          fontFamily={DISPLAY_FONT}
        >
          ble;p
        </SvgText>
      </Svg>
      {count > 0 && (
        <View style={[styles.stampNotifDot, { backgroundColor: dotBg }]}>
          <Text style={styles.stampNotifText}>{count}</Text>
        </View>
      )}
    </View>
  );
};

/**
 * Renders Caveat handwriting inside SVG so Android TextView font bounds never clip deep 'p'/'y'/'g' descenders.
 */
const EyebrowHandwriting: React.FC<{ text: string }> = ({ text }) => {
  const svgW = Math.min(SCREEN_W - 24, 376);
  return (
    <Svg width={svgW} height={36} viewBox={`0 0 ${svgW} 36`}>
      <SvgText
        x={svgW / 2}
        y={23}
        textAnchor="middle"
        fill="#57534E"
        fontSize={22}
        fontWeight="700"
        fontFamily={HAND_FONT}
      >
        {text}
      </SvgText>
    </Svg>
  );
};

const StickerHeadline: React.FC<{ text: string }> = ({ text }) => {
  const svgW = Math.min(SCREEN_W - 24, 376);
  const baseFs = text.length > 14 ? 23.5 : text.length > 11 ? 26.5 : 29;
  const fontSize = SCREEN_W < 370 ? baseFs - 2 : baseFs;
  return (
    <View style={{ alignItems: 'center', width: svgW }}>
      <Svg width={svgW} height={44} viewBox={`0 0 ${svgW} 44`}>
        <SvgText
          x={svgW / 2}
          y={32}
          textAnchor="middle"
          fill="#FFFFFF"
          stroke="#FFFFFF"
          strokeWidth={9}
          strokeLinejoin="round"
          fontSize={fontSize}
          fontWeight="800"
          fontFamily={DISPLAY_FONT}
        >
          {text}
        </SvgText>
        <SvgText
          x={svgW / 2}
          y={32}
          textAnchor="middle"
          fill="#141413"
          fontSize={fontSize}
          fontWeight="800"
          fontFamily={DISPLAY_FONT}
        >
          {text}
        </SvgText>
      </Svg>
    </View>
  );
};

const MixedScrapbookBoard: React.FC<{
  width: number;
  height: number;
  withGridHalf?: boolean;
  withSpiralSpine?: boolean;
  children: React.ReactNode;
}> = ({ width, height, withGridHalf = false, withSpiralSpine = false, children }) => {
  const kraftPath = useMemo(() => {
    const step = 18;
    const pts: string[] = ['M 0 10'];
    for (let x = step; x <= width; x += step) {
      const jy = x % (step * 2) === 0 ? 4 : 11;
      pts.push(`L ${Math.min(x, width)} ${jy}`);
    }
    pts.push(`L ${width} ${height - 10}`);
    for (let x = width - step; x >= 0; x -= step) {
      const jy = x % (step * 2) === 0 ? height - 4 : height - 11;
      pts.push(`L ${Math.max(x, 0)} ${jy}`);
    }
    pts.push('Z');
    return pts.join(' ');
  }, [width, height]);

  const gridHalfW = Math.round(width * 0.48);

  return (
    <View style={{ width, height, position: 'relative', overflow: 'visible' }}>
      <Svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={StyleSheet.absoluteFill}
      >
        <Path d={kraftPath} fill="#DEC8A6" stroke="#CEB389" strokeWidth={1.2} />
        {withGridHalf && (
          <>
            <Path
              d={`M 12 16 L ${gridHalfW} 14 L ${gridHalfW - 8} ${height * 0.34} L ${gridHalfW + 5} ${height * 0.62} L ${gridHalfW - 4} ${height - 14} L 12 ${height - 14} Z`}
              fill="#FFFFFF"
              stroke="#E7E0D2"
              strokeWidth={1}
            />
            {Array.from({ length: 11 }).map((_, idx) => {
              const y = 26 + idx * ((height - 46) / 10);
              return (
                <Line
                  key={`gh-${idx}`}
                  x1={16}
                  y1={y}
                  x2={gridHalfW - 10}
                  y2={y}
                  stroke="#EAE4D7"
                  strokeWidth={0.9}
                />
              );
            })}
            {Array.from({ length: 7 }).map((_, idx) => {
              const x = 22 + idx * ((gridHalfW - 34) / 6);
              return (
                <Line
                  key={`gv-${idx}`}
                  x1={x}
                  y1={20}
                  x2={x}
                  y2={height - 18}
                  stroke="#EAE4D7"
                  strokeWidth={0.9}
                />
              );
            })}
          </>
        )}
        {withSpiralSpine && (
          <>
            <Rect
              x={16}
              y={14}
              width={width - 28}
              height={height - 28}
              rx={10}
              fill="#FFFDF8"
              stroke="#E5DDD0"
              strokeWidth={1.2}
            />
            {Array.from({ length: 9 }).map((_, idx) => {
              const y = 30 + idx * ((height - 62) / 8);
              return (
                <React.Fragment key={`ring-${idx}`}>
                  <Circle cx={24} cy={y} r={3.5} fill="#D6D3D1" />
                  <Path
                    d={`M 4 ${y - 2} C 12 ${y - 6}, 20 ${y - 5}, 24 ${y}`}
                    fill="none"
                    stroke="#52525B"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />
                </React.Fragment>
              );
            })}
          </>
        )}
      </Svg>
      {children}
    </View>
  );
};

export const AuthScreen: React.FC = () => {
  const setCurrentUser = useVaultStore((s) => s.setCurrentUser);
  const setAuthenticated = useVaultStore((s) => s.setAuthenticated);
  const setIsCampusPassOpen = useVaultStore((s) => s.setIsCampusPassOpen);
  const showStreakToast = useVaultStore((s) => s.showStreakToast);

  const [mode, setMode] = useState<AuthMode>('welcome');
  const [activeSlide, setActiveSlide] = useState(0);
  const [showDevModal, setShowDevModal] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);

  const carouselRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const formScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const handleInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const emailInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const formCardYRef = useRef(0);
  const handleYRef = useRef(0);
  const emailYRef = useRef(0);
  const passwordYRef = useRef(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
    });
    const subHide = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const scrollToFormField = (offsetInCard: number) => {
    setTimeout(() => {
      const targetY = Math.max(0, formCardYRef.current + offsetInCard - 70);
      formScrollRef.current?.scrollTo({ y: targetY, animated: true });
    }, 140);
  };

  // Living ambient float / breathing animations for stickers & Polaroids
  const floatSlow = useRef(new Animated.Value(0)).current;
  const floatMed = useRef(new Animated.Value(0)).current;
  const heroPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopSlow = Animated.loop(
      Animated.sequence([
        Animated.timing(floatSlow, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatSlow, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopMed = Animated.loop(
      Animated.sequence([
        Animated.timing(floatMed, {
          toValue: 1,
          duration: 1850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatMed, {
          toValue: 0,
          duration: 1850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopHero = Animated.loop(
      Animated.sequence([
        Animated.timing(heroPulse, {
          toValue: 1,
          duration: 2100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(heroPulse, {
          toValue: 0,
          duration: 2100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loopSlow.start();
    loopMed.start();
    loopHero.start();
    return () => {
      loopSlow.stop();
      loopMed.stop();
      loopHero.stop();
    };
  }, [floatSlow, floatMed, heroPulse]);

  const yDownUp = floatSlow.interpolate({ inputRange: [0, 1], outputRange: [-4, 4] });
  const yUpDown = floatSlow.interpolate({ inputRange: [0, 1], outputRange: [4, -4] });
  const yMedBob = floatMed.interpolate({ inputRange: [0, 1], outputRange: [-3.5, 3.5] });
  const heroScale = heroPulse.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1.03] });
  const heroLift = heroPulse.interpolate({ inputRange: [0, 1], outputRange: [2, -3] });

  // Auth Form State
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [department, setDepartment] = useState('CSE');
  const [gradYear, setGradYear] = useState('2027');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | undefined>(undefined);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showGoToSignIn, setShowGoToSignIn] = useState(false);
  const [verificationEmailSent, setVerificationEmailSent] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [forgotStep, setForgotStep] = useState<'none' | 'request' | 'verify'>('none');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [waitlistDomain, setWaitlistDomain] = useState<string | null>(null);
  const [waitlistJoined, setWaitlistJoined] = useState(false);
  const [isJoiningWaitlist, setIsJoiningWaitlist] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [pendingInviteConfirm, setPendingInviteConfirm] = useState<{
    code: string;
    campusId: string;
    campusName: string;
  } | null>(null);
  const [inviteConfirmChecked, setInviteConfirmChecked] = useState(false);

  const handleCarouselScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
    if (idx >= 0 && idx < ONBOARDING_SLIDES.length) {
      setActiveSlide(idx);
    }
  };

  const jumpToSlide = (idx: number) => {
    setActiveSlide(idx);
    carouselRef.current?.scrollTo({ x: idx * SCREEN_W, animated: true });
  };

  const handlePickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Allow photo access to pick a profile photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      setAvatarUri(result.assets[0].uri);
    }
  };

  const handleSignIn = async () => {
    setErrorMsg(null);
    setVerificationEmailSent(null);
    setWaitlistDomain(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMsg('Enter both your email and password.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await signInCampusAccount(trimmedEmail, password);
      if (!res.success || !res.profile) {
        if (res.error?.toLowerCase().includes('not confirmed')) {
          setVerificationEmailSent(trimmedEmail);
          setErrorMsg(null);
        } else {
          setErrorMsg(res.error || 'Could not sign in.');
        }
        setIsLoading(false);
        return;
      }
      setCurrentUser(res.profile, res.userId);
      setAuthenticated(true, res.campusId || 'parul.edu');
      showStreakToast(`Welcome back to ble;p, ${res.profile.name}! ✨`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Sign in failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const performSignUp = async (validatedInviteCode?: string, campusLabel?: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const nameCheck = validateRealDisplayName(name);
    const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');

    setIsLoading(true);
    try {
      const res = await signUpCampusAccount({
        email: cleanEmail,
        password,
        name: nameCheck.cleaned,
        username: cleanUser,
        department: `${department} '${gradYear.slice(-2)}`,
        avatarUri: avatarUri || '',
        inviteCode: validatedInviteCode,
      });

      if (!res.success || !res.profile) {
        setShowGoToSignIn(Boolean(res.alreadyExists));
        setErrorMsg(res.error || 'Registration failed.');
        setIsLoading(false);
        return;
      }

      if (res.needsEmailVerification) {
        setVerificationEmailSent(cleanEmail);
        setMode('signin');
        setIsLoading(false);
        return;
      }

      setCurrentUser(res.profile, res.userId);
      setAuthenticated(true, res.campusId || 'parul.edu');
      showStreakToast(`Welcome to ble;p${campusLabel ? ` @ ${campusLabel}` : ''}, ${res.profile.name}! 🎉`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Registration failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignUp = async () => {
    setErrorMsg(null);
    setShowGoToSignIn(false);
    setWaitlistDomain(null);

    const nameCheck = validateRealDisplayName(name);
    if (!nameCheck.valid) {
      setErrorMsg(nameCheck.error || 'Enter your real name so classmates recognize you.');
      return;
    }
    const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (cleanUser.length < 2) {
      setErrorMsg('Pick a username (at least 2 characters).');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const check = validateCampusEmail(cleanEmail);
    if (check.valid) {
      await performSignUp(undefined, check.campusName);
      return;
    }

    const cleanCode = inviteCode.trim().toUpperCase();
    if (!cleanCode) {
      setErrorMsg(check.error || 'Enter your college email or a Campus Invite Code.');
      if (check.domain) setWaitlistDomain(check.domain);
      return;
    }

    setIsLoading(true);
    try {
      const inv = await validateCampusInviteCode(cleanCode);
      if (!inv.valid || !inv.campusId) {
        setErrorMsg(inv.error || 'Invalid Campus Invite Code.');
        return;
      }
      setInviteConfirmChecked(false);
      setPendingInviteConfirm({
        code: inv.code || cleanCode,
        campusId: inv.campusId,
        campusName: inv.campusName || inv.campusId,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not validate invite code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const targetEmail = verificationEmailSent || email.trim().toLowerCase();
    if (!targetEmail) return;
    setErrorMsg(null);
    setIsVerifyingOtp(true);
    try {
      const res = await verifyCampusSignupOtp(targetEmail, otpCode);
      if (!res.success || !res.profile) {
        setErrorMsg(res.error || 'Invalid or expired 6-digit code.');
        return;
      }
      setVerificationEmailSent(null);
      setOtpCode('');
      setCurrentUser(res.profile, res.userId);
      setAuthenticated(true, res.campusId || 'parul.edu');
      showStreakToast(`Welcome to ble;p @ Parul, ${res.profile.name}! 🎉`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Verification failed.');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleRequestPasswordReset = async () => {
    setErrorMsg(null);
    setShowGoToSignIn(false);
    setIsLoading(true);
    try {
      const res = await requestCampusPasswordReset(email);
      if (!res.success) {
        setErrorMsg(res.error || 'Could not send reset code.');
        return;
      }
      setResetCode('');
      setNewPassword('');
      setForgotStep('verify');
      showStreakToast(`6-digit reset code sent to ${res.email}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send reset code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmPasswordReset = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await verifyCampusPasswordReset(email, resetCode, newPassword);
      if (!res.success || !res.profile) {
        setErrorMsg(res.error || 'Could not reset password.');
        return;
      }
      setForgotStep('none');
      setResetCode('');
      setNewPassword('');
      setCurrentUser(res.profile, res.userId);
      setAuthenticated(true, res.campusId || 'parul.edu');
      showStreakToast(`Password updated! Welcome back, ${res.profile.name} ✨`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Password reset failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = verificationEmailSent || email.trim().toLowerCase();
    if (!targetEmail) return;
    setIsResending(true);
    const res = await resendCampusConfirmation(targetEmail);
    setIsResending(false);
    if (res.success) {
      showStreakToast(`Confirmation email resent to ${targetEmail}`);
    } else {
      setErrorMsg(res.error || 'Could not resend confirmation email.');
    }
  };

  const handleJoinWaitlist = async () => {
    if (!waitlistDomain || !email.trim()) return;
    setIsJoiningWaitlist(true);
    const ok = await joinCampusWaitlist(email.trim().toLowerCase(), waitlistDomain);
    setIsJoiningWaitlist(false);
    if (ok) {
      setWaitlistJoined(true);
    } else {
      setErrorMsg('Could not add you to the waitlist. Try again later.');
    }
  };

  const handleDevSwitch = (preset: (typeof DEV_ACCOUNTS)[0]) => {
    setCurrentUser(
      {
        name: preset.name,
        username: preset.username,
        department: preset.department,
        bioTagline: preset.bio,
        avatarTag: "that's me",
        avatarUri: preset.avatarUri,
        discriminator: preset.discriminator,
        anthem: null,
        socialLinks: [],
        placedEmojis: [],
        themeId: 'parchment',
      },
      preset.id
    );
    setAuthenticated(true, preset.campusId);
    setIsCampusPassOpen(false);
    setShowDevModal(false);
    showStreakToast(`Dev Pass: Signed in as ${preset.name}`);
  };

  const renderPaperCanvasDots = () => (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: 12 }).map((_, row) => (
        <View key={row} style={styles.dotRow}>
          {Array.from({ length: 9 }).map((__, col) => (
            <View key={col} style={styles.dotCell} />
          ))}
        </View>
      ))}
    </View>
  );

  const boardW = Math.min(SCREEN_W - 44, 332);
  const boardH = Math.max(256, Math.min(SCREEN_H * 0.36, 294));

  const renderSlideVisual = (slideId: SlideData['id']) => {
    if (slideId === 'moments') {
      return (
        <View style={[styles.visualStage, { width: boardW, height: boardH + 40 }]}>
          <View style={[styles.inkBlob, styles.inkBlobYellow]} />
          <View style={[styles.inkBlob, styles.inkBlobCoral]} />

          <MixedScrapbookBoard width={boardW} height={boardH} withGridHalf>
            {/* Top-left Polaroid overlapping top-left folder corner */}
            <Animated.View
              style={[
                styles.miniPolaroid,
                {
                  top: -10,
                  left: 10,
                  transform: [{ rotate: '-7deg' }, { translateY: yDownUp }],
                },
              ]}
            >
              <Image source={PHOTO_QUAD} style={styles.miniPolaroidImgSm} />
              <View
                style={[
                  styles.washiTape,
                  { top: -6, left: 20, transform: [{ rotate: '-4deg' }] },
                ]}
              />
            </Animated.View>

            {/* Square Gen-Z Post-it shifted up on Y axis */}
            <Animated.View
              style={[
                styles.stickyNoteSquare,
                {
                  transform: [{ rotate: '4deg' }, { translateY: yUpDown }],
                },
              ]}
            >
              <Text style={styles.stickyNoteTitle}>skipping 8am</Text>
              <Text style={styles.stickyNoteSub}>chai &gt; lectures</Text>
              <Text style={styles.stickyNoteTiny}>☕✨ no regrets</Text>
            </Animated.View>

            {/* Center 3D Chrome ble;p emblem breathing smoothly */}
            <Animated.View
              style={[
                styles.blipCenterWrap,
                { transform: [{ translateY: heroLift }, { scale: heroScale }] },
              ]}
            >
              <Image
                source={CHROME_BLEP_LOGO}
                style={styles.chromeBlepHero}
                resizeMode="contain"
              />
            </Animated.View>

            {/* Digicam +20% bigger and pushed -X outside the left edge */}
            <Animated.Image
              source={STICKER_DIGICAM}
              style={[
                styles.digicamOutSticker,
                { transform: [{ rotate: '-13deg' }, { translateY: yMedBob }] },
              ]}
              resizeMode="contain"
            />

            {/* Bottom-left magazine ransom word */}
            <View style={styles.bottomLeftCluster}>
              <RansomWordStrip word="PARUL" size="sm" />
            </View>

            {/* Coffee Polaroid scaled bigger & sitting half-in, half-out at bottom-right */}
            <Animated.View
              style={[
                styles.coffeePolaroidBleed,
                {
                  transform: [{ rotate: '6.5deg' }, { translateY: yDownUp }],
                },
              ]}
            >
              <Image source={PHOTO_CAFE} style={styles.coffeePolaroidImg} />
              <View
                style={[
                  styles.washiTape,
                  { top: -7, right: 24, transform: [{ rotate: '8deg' }] },
                ]}
              />
            </Animated.View>
          </MixedScrapbookBoard>
        </View>
      );
    }

    if (slideId === 'scrapbook') {
      return (
        <View style={[styles.visualStage, { width: boardW, height: boardH + 40 }]}>
          <View style={[styles.inkBlob, styles.inkBlobCobalt]} />
          <View style={[styles.inkBlob, styles.inkBlobLime]} />

          <MixedScrapbookBoard width={boardW} height={boardH} withGridHalf>
            <View style={styles.scrapbookTopStrip}>
              <View style={styles.miniHeaderPill}>
                <View style={styles.liveDot} />
                <Text style={styles.miniHeaderTitle}>ble;p lately:</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <RansomWordStrip word="QUAD" size="sm" />
                <Animated.Image
                  source={STICKER_SHADES}
                  style={[
                    styles.scrapbookShadesInline,
                    { transform: [{ rotate: '8deg' }, { translateY: yMedBob }] },
                  ]}
                  resizeMode="contain"
                />
              </View>
            </View>

            <View style={styles.scrapbookPhotosBand}>
              <Animated.View
                style={[
                  styles.scrapbookCardFrame,
                  {
                    transform: [{ rotate: '-5deg' }, { translateY: yDownUp }],
                    marginTop: -4,
                  },
                ]}
              >
                <Image source={PHOTO_FEST} style={styles.scrapbookCardImg} />
                <Text style={styles.scrapbookCardCaption}>evening fest lights ✨</Text>
                <View
                  style={[
                    styles.washiTape,
                    { top: -6, left: 32, transform: [{ rotate: '-3deg' }] },
                  ]}
                />
              </Animated.View>

              <Animated.View
                style={[
                  styles.scrapbookCardFrame,
                  {
                    transform: [{ rotate: '5deg' }, { translateY: yUpDown }],
                    marginLeft: -14,
                    marginTop: 18,
                    zIndex: 3,
                  },
                ]}
              >
                <Image source={PHOTO_CAT_LEAVES} style={styles.scrapbookCardImg} />
                <Text style={styles.scrapbookCardCaption}>campus lawn friend</Text>
                <View
                  style={[
                    styles.washiTape,
                    { top: -6, right: 26, transform: [{ rotate: '6deg' }] },
                  ]}
                />
              </Animated.View>
            </View>

            <View style={styles.scrapbookBottomRow}>
              <View style={styles.kraftStickyTag}>
                <Text style={styles.kraftStickyTagText}>everyday campus chaos</Text>
              </View>
            </View>

            <Animated.Image
              source={STICKER_CAN}
              style={[
                styles.scrapbookCanBleed,
                { transform: [{ rotate: '10deg' }, { translateY: yMedBob }] },
              ]}
              resizeMode="contain"
            />
          </MixedScrapbookBoard>
        </View>
      );
    }

    // slideId === 'desk' — Refined Spiral Memory Notebook (Bigger film strip, narrower QR card, bold quote)
    return (
      <View style={[styles.visualStage, { width: boardW, height: boardH + 40 }]}>
        <View style={[styles.inkBlob, styles.inkBlobYellow]} />
        <View style={[styles.inkBlob, styles.inkBlobCobalt]} />

        <MixedScrapbookBoard width={boardW} height={boardH} withSpiralSpine>
          {/* Floating decorative puffy stars */}
          <Animated.View
            style={{
              position: 'absolute',
              top: 12,
              right: 84,
              zIndex: 8,
              transform: [{ translateY: yMedBob }],
            }}
          >
            <PuffyStarSticker size={23} color="#FACC15" />
          </Animated.View>
          <Animated.View
            style={{
              position: 'absolute',
              bottom: 18,
              right: 16,
              zIndex: 8,
              transform: [{ translateY: yUpDown }],
            }}
          >
            <PuffyStarSticker size={22} color="#F97316" />
          </Animated.View>

          <View style={styles.deskNotebookBody}>
            <View style={styles.deskSplitRow}>
              {/* Bigger Tilted 35mm Film Strip */}
              <Animated.View
                style={[
                  styles.filmStripBig,
                  { transform: [{ rotate: '-6.5deg' }, { translateY: yDownUp }] },
                ]}
              >
                <View style={styles.filmSprocketRow}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <View key={`tl-${i}`} style={styles.filmHole} />
                  ))}
                </View>
                <Image source={PHOTO_QUAD} style={styles.filmFrameImgBig} />
                <Image source={PHOTO_FEST} style={styles.filmFrameImgBig} />
                <View style={styles.filmSprocketRow}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <View key={`bl-${i}`} style={styles.filmHole} />
                  ))}
                </View>
              </Animated.View>

              {/* Narrower Right Stack: Cobalt Stamp + Compact Narrow Taped QR Badge */}
              <View style={styles.deskRightCol}>
                <Animated.View
                  style={{
                    transform: [{ rotate: '4deg' }, { translateY: yUpDown }],
                    alignSelf: 'flex-end',
                  }}
                >
                  <BlepStampBadge count={3} blue />
                </Animated.View>

                <Animated.View
                  style={[
                    styles.deskCompactQrCard,
                    { transform: [{ rotate: '2.5deg' }, { translateY: yMedBob }] },
                  ]}
                >
                  <View
                    style={[
                      styles.washiTape,
                      { top: -6, left: 42, transform: [{ rotate: '-3deg' }] },
                    ]}
                  />
                  <View style={styles.miniQrMatrixCompact}>
                    {Array.from({ length: 25 }).map((_, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.miniQrCellCompact,
                          {
                            opacity:
                              idx % 2 === 0 || idx === 0 || idx === 4 || idx === 20
                                ? 0.92
                                : 0.25,
                          },
                        ]}
                      />
                    ))}
                  </View>
                  <Text style={styles.compactQrHandle}>@your_desk</Text>
                  <Text style={styles.compactQrSub}>scan irl</Text>
                </Animated.View>
              </View>
            </View>

            {/* High-contrast Prominent Highlight Tape Banner for "photos fade, memories stay ✨" */}
            <View style={styles.memoriesQuotePill}>
              <Text style={styles.memoriesQuoteText}>
                photos fade, memories stay ✨
              </Text>
            </View>
          </View>
        </MixedScrapbookBoard>
      </View>
    );
  };

  if (mode === 'welcome') {
    return (
      <SafeAreaView style={styles.paperRoot} edges={['top', 'bottom']}>
        {renderPaperCanvasDots()}

        {/* Clean Top Header */}
        <View style={styles.topHeaderBar}>
          <BlepStampBadge count={0} />

          <View style={styles.topHeaderRight}>
            <View style={styles.campusBadgeChip}>
              <View style={styles.campusDot} />
              <Text style={styles.campusBadgeChipText}>PARUL • .EDU</Text>
            </View>
            <TouchableOpacity
              onPress={() => setShowDevModal(true)}
              style={styles.devGearBtn}
              activeOpacity={0.7}
            >
              <Ionicons name="settings-outline" size={18} color="#78716C" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Swipeable 3-Slide Scrapbook Carousel */}
        <View style={styles.carouselWrap}>
          <ScrollView
            ref={carouselRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            bounces={false}
            onMomentumScrollEnd={handleCarouselScrollEnd}
          >
            {ONBOARDING_SLIDES.map((slide) => (
              <View key={slide.id} style={styles.slidePage}>
                {renderSlideVisual(slide.id)}

                {/* Slide Pager Dots */}
                <View style={styles.pagerRow}>
                  {ONBOARDING_SLIDES.map((s, idx) => {
                    const isActive = idx === activeSlide;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        onPress={() => jumpToSlide(idx)}
                        hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                        style={[
                          styles.pagerDot,
                          isActive ? styles.pagerDotActive : styles.pagerDotIdle,
                        ]}
                      />
                    );
                  })}
                </View>

                {/* SVG Eyebrow (never clips 'p') + White-Outlined Display + Lime Highlighter */}
                <View style={styles.headlineStack}>
                  <EyebrowHandwriting text={slide.eyebrow} />
                  <StickerHeadline text={slide.headline} />
                  <View style={styles.limeHighlightPill}>
                    <Text style={styles.limeHighlightText}>{slide.highlightText}</Text>
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>

        {/* Tall Stacked Balanced Pill Buttons (No footer slide counter) */}
        <View style={styles.bottomCtaDock}>
          <TouchableOpacity
            onPress={() => {
              setErrorMsg(null);
              setWaitlistDomain(null);
              setMode('signup');
            }}
            style={styles.primaryInkBtn}
            activeOpacity={0.9}
          >
            <Text style={styles.primaryInkBtnText}>Claim my Parul pass</Text>
            <Ionicons name="arrow-forward" size={18} color="#FAF8F2" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              setErrorMsg(null);
              setWaitlistDomain(null);
              setMode('signin');
            }}
            style={styles.secondaryPaperBtn}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryPaperBtnText}>
              I already have a pass · Sign in
            </Text>
          </TouchableOpacity>
        </View>

        {/* Dev Quick-Switcher Modal */}
        <Modal
          visible={showDevModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowDevModal(false)}
        >
          <View style={styles.devOverlay}>
            <View style={styles.devCard}>
              <Text style={styles.devTitle}>Dev Pass Quick Switch</Text>
              <Text style={styles.devSub}>Bypass email auth while testing on Expo</Text>
              {DEV_ACCOUNTS.map((acc) => (
                <TouchableOpacity
                  key={acc.id}
                  onPress={() => handleDevSwitch(acc)}
                  style={styles.devAccountRow}
                >
                  <Image source={{ uri: acc.avatarUri }} style={styles.devAvatar} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.devAccountName}>
                      {acc.name}{' '}
                      <Text style={{ color: '#78716C', fontWeight: '500' }}>
                        @{acc.username}
                      </Text>
                    </Text>
                    <Text style={styles.devAccountDept}>{acc.department}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#18181B" />
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                onPress={() => {
                  setShowDevModal(false);
                  setMode('signin');
                }}
                style={[
                  styles.devAccountRow,
                  { backgroundColor: '#EEF4FF', borderColor: '#C7D7FE' },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.devAccountName, { color: '#0047AB' }]}>
                    Open Sign In / Sign Up
                  </Text>
                </View>
                <Ionicons name="log-in-outline" size={18} color="#0047AB" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowDevModal(false)}
                style={styles.devCloseBtn}
              >
                <Text style={styles.devCloseText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // ==================== SIGN UP & SIGN IN FORMS ====================
  const isSignUp = mode === 'signup';

  return (
    <SafeAreaView style={styles.paperRoot} edges={['top', 'bottom']}>
      {renderPaperCanvasDots()}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.formTopBar}>
          <TouchableOpacity
            onPress={() => setMode('welcome')}
            style={styles.backCircle}
          >
            <Ionicons name="arrow-back" size={20} color="#18181B" />
          </TouchableOpacity>

          <BlepStampBadge count={0} blue={isSignUp} />

          <TouchableOpacity
            onPress={() => setShowDevModal(true)}
            style={styles.backCircle}
          >
            <Ionicons name="flash-outline" size={18} color="#78716C" />
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={formScrollRef}
          contentContainerStyle={[
            styles.formScrollContent,
            { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 48 : 40 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.modeToggleWrap}>
            <TouchableOpacity
              onPress={() => {
                setErrorMsg(null);
                setShowGoToSignIn(false);
                setForgotStep('none');
                setWaitlistDomain(null);
                setMode('signin');
              }}
              style={[styles.modeToggleTab, !isSignUp && styles.modeToggleTabActive]}
            >
              <Text
                style={[styles.modeToggleText, !isSignUp && styles.modeToggleTextActive]}
              >
                Sign In
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setErrorMsg(null);
                setShowGoToSignIn(false);
                setForgotStep('none');
                setWaitlistDomain(null);
                setMode('signup');
              }}
              style={[styles.modeToggleTab, isSignUp && styles.modeToggleTabActive]}
            >
              <Text
                style={[styles.modeToggleText, isSignUp && styles.modeToggleTextActive]}
              >
                Join ble;p
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.formHeroTitle}>
            {isSignUp ? 'claim your campus pass' : 'welcome back to ble;p'}
          </Text>
          <View style={styles.formLimeTag}>
            <Text style={styles.formLimeTagText}>
              {isSignUp ? 'parul university exclusive ' : 'sign in with parul email '}
            </Text>
          </View>

          {isSignUp && (
            <TouchableOpacity
              onPress={handlePickAvatar}
              style={styles.avatarUploadRow}
              activeOpacity={0.8}
            >
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarPreviewImg} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Ionicons name="camera-outline" size={24} color="#0047AB" />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.avatarUploadTitle}>
                  {avatarUri ? 'Looking good!' : 'Add a profile photo'}
                </Text>
                <Text style={styles.avatarUploadSub}>
                  Stamps onto your Campus Pass &amp; Scrapbook cards
                </Text>
              </View>
              <View style={styles.uploadBadgeBtn}>
                <Text style={styles.uploadBadgeText}>
                  {avatarUri ? 'Change' : 'Pick'}
                </Text>
              </View>
            </TouchableOpacity>
          )}

          <View
            style={styles.formCard}
            onLayout={(e) => {
              formCardYRef.current = e.nativeEvent.layout.y;
            }}
          >
            {isSignUp && (
              <>
                <Text style={styles.inputLabel}>YOUR REAL NAME</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Aarav Patel"
                  placeholderTextColor="#A8A29E"
                  style={[styles.textInput, { marginBottom: 5 }]}
                  autoCapitalize="words"
                  returnKeyType="next"
                  onSubmitEditing={() => handleInputRef.current?.focus()}
                />
                <View style={styles.realNameCallout}>
                  <Ionicons name="id-card-outline" size={15} color="#0047AB" style={{ marginTop: 1 }} />
                  <Text style={styles.realNameCalloutText}>
                    Use your <Text style={{ fontWeight: '800' }}>real name as on your campus ID</Text> to avoid confusion — no fake names.
                  </Text>
                </View>

                <View
                  onLayout={(e) => {
                    handleYRef.current = e.nativeEvent.layout.y;
                  }}
                >
                  <Text style={styles.inputLabel}>HANDLE</Text>
                  <View style={[styles.prefixInputRow, { marginBottom: 6 }]}>
                    <Text style={styles.inputPrefix}>@</Text>
                    <TextInput
                      ref={handleInputRef}
                      value={username}
                      onChangeText={(t) =>
                        setUsername(t.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                      }
                      placeholder="aarav"
                      placeholderTextColor="#A8A29E"
                      style={[styles.textInput, styles.flexInput]}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="next"
                      onFocus={() => scrollToFormField(handleYRef.current)}
                      onSubmitEditing={() => emailInputRef.current?.focus()}
                    />
                  </View>
                  <View style={styles.aliasCallout}>
                    <Ionicons name="sparkles-outline" size={14} color="#B45309" />
                    <Text style={styles.aliasCalloutText}>
                      You can pick any <Text style={{ fontWeight: '800' }}>@alias or nickname</Text> here.
                    </Text>
                  </View>
                </View>

                <Text style={styles.inputLabel}>DEPARTMENT &amp; CLASS</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 10 }}
                >
                  <View style={styles.chipRow}>
                    {PRESET_DEPARTMENTS.map((dept) => (
                      <TouchableOpacity
                        key={dept}
                        onPress={() => setDepartment(dept)}
                        style={[
                          styles.choiceChip,
                          department === dept && styles.choiceChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.choiceChipText,
                            department === dept && styles.choiceChipTextActive,
                          ]}
                        >
                          {dept}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
                <View style={[styles.chipRow, { marginBottom: 16 }]}>
                  {PRESET_YEARS.map((yr) => (
                    <TouchableOpacity
                      key={yr}
                      onPress={() => setGradYear(yr)}
                      style={[
                        styles.choiceChip,
                        gradYear === yr && styles.choiceChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          gradYear === yr && styles.choiceChipTextActive,
                        ]}
                      >
                        &apos;{yr.slice(-2)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {!isSignUp && forgotStep !== 'none' ? (
              <View>
                <Text style={styles.otpTitle}>
                  {forgotStep === 'request'
                    ? 'Reset your password'
                    : 'Enter reset code'}
                </Text>
                <Text style={styles.otpBody}>
                  {forgotStep === 'request'
                    ? 'Enter your account email and we will send a recovery code.'
                    : `Enter the code sent to ${email.trim().toLowerCase()} and choose a new password.`}
                </Text>

                <Text style={styles.inputLabel}>CAMPUS EMAIL</Text>
                <View style={styles.prefixInputRow}>
                  <Ionicons
                    name="mail-outline"
                    size={18}
                    color="#78716C"
                    style={{ marginLeft: 14 }}
                  />
                  <TextInput
                    value={email}
                    onChangeText={(t) => {
                      setEmail(t);
                      setErrorMsg(null);
                    }}
                    placeholder="you@paruluniversity.ac.in"
                    placeholderTextColor="#A8A29E"
                    style={[styles.textInput, styles.flexInput]}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoCorrect={false}
                    editable={forgotStep === 'request'}
                  />
                </View>

                {forgotStep === 'verify' && (
                  <>
                    <Text style={styles.inputLabel}>VERIFICATION CODE</Text>
                    <TextInput
                      value={resetCode}
                      onChangeText={(t) =>
                        setResetCode(t.replace(/[^0-9]/g, '').slice(0, 8))
                      }
                      placeholder="12345678"
                      placeholderTextColor="#94A3B8"
                      keyboardType="number-pad"
                      maxLength={8}
                      textContentType="oneTimeCode"
                      autoComplete="one-time-code"
                      style={styles.otpInput}
                    />

                    <Text style={styles.inputLabel}>NEW PASSWORD</Text>
                    <View style={styles.prefixInputRow}>
                      <Ionicons
                        name="lock-closed-outline"
                        size={18}
                        color="#78716C"
                        style={{ marginLeft: 14 }}
                      />
                      <TextInput
                        value={newPassword}
                        onChangeText={setNewPassword}
                        placeholder="At least 6 characters"
                        placeholderTextColor="#A8A29E"
                        style={[styles.textInput, styles.flexInput]}
                        secureTextEntry={!showNewPassword}
                        autoCapitalize="none"
                        returnKeyType="done"
                        onSubmitEditing={handleConfirmPasswordReset}
                      />
                      <TouchableOpacity
                        onPress={() => setShowNewPassword((v) => !v)}
                        style={{ paddingHorizontal: 14 }}
                      >
                        <Ionicons
                          name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={18}
                          color="#78716C"
                        />
                      </TouchableOpacity>
                    </View>
                  </>
                )}

                {errorMsg && (
                  <View style={styles.errorBoxWrap}>
                    <View style={styles.errorBoxRow}>
                      <Ionicons
                        name="alert-circle"
                        size={18}
                        color="#B91C1C"
                        style={{ marginTop: 1 }}
                      />
                      <Text style={styles.errorText}>{errorMsg}</Text>
                    </View>
                  </View>
                )}

                <TouchableOpacity
                  onPress={
                    forgotStep === 'request'
                      ? handleRequestPasswordReset
                      : handleConfirmPasswordReset
                  }
                  disabled={isLoading}
                  style={[styles.submitBtn, isLoading && { opacity: 0.7 }]}
                  activeOpacity={0.85}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {forgotStep === 'request'
                        ? 'Send reset code →'
                        : 'Reset Password & Sign In →'}
                    </Text>
                  )}
                </TouchableOpacity>

                <View style={styles.otpLinksRow}>
                  <TouchableOpacity
                    onPress={() => {
                      setErrorMsg(null);
                      setForgotStep('none');
                    }}
                  >
                    <Text style={styles.otpLinkMuted}>← Back to Sign In</Text>
                  </TouchableOpacity>
                  {forgotStep === 'verify' && (
                    <TouchableOpacity onPress={handleRequestPasswordReset} disabled={isLoading}>
                      <Text style={styles.otpLinkText}>Resend code</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {forgotStep === 'verify' && (
                  <Text style={{ fontSize: 11.5, color: '#78716C', textAlign: 'center', marginTop: 10 }}>
                    Didn’t see the email? Check Spam or Promotions.
                  </Text>
                )}
              </View>
            ) : (
            <>
            <View
              onLayout={(e) => {
                emailYRef.current = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.inputLabel}>CAMPUS EMAIL</Text>
              <View style={styles.prefixInputRow}>
                <Ionicons
                  name="mail-outline"
                  size={18}
                  color="#78716C"
                  style={{ marginLeft: 14 }}
                />
                <TextInput
                  ref={emailInputRef}
                  value={email}
                  onChangeText={(t) => {
                    setEmail(t);
                    setErrorMsg(null);
                    setWaitlistDomain(null);
                    setWaitlistJoined(false);
                  }}
                  placeholder="you@paruluniversity.ac.in"
                  placeholderTextColor="#A8A29E"
                  style={[styles.textInput, styles.flexInput]}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoCorrect={false}
                  returnKeyType="next"
                  onFocus={() => scrollToFormField(emailYRef.current)}
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                />
              </View>
            </View>

            {isSignUp && email.trim().includes('@') && !validateCampusEmail(email).valid && (
              <View>
                <Text style={styles.inputLabel}>CAMPUS INVITE CODE</Text>
                <View style={styles.prefixInputRow}>
                  <Ionicons
                    name="ticket-outline"
                    size={18}
                    color="#78716C"
                    style={{ marginLeft: 14 }}
                  />
                  <TextInput
                    value={inviteCode}
                    onChangeText={(t) => {
                      setInviteCode(t.toUpperCase());
                      setErrorMsg(null);
                    }}
                    placeholder="e.g. DAMODAR26"
                    placeholderTextColor="#A8A29E"
                    style={[styles.textInput, styles.flexInput]}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    returnKeyType="next"
                    onSubmitEditing={() => passwordInputRef.current?.focus()}
                  />
                </View>
                <Text style={{ fontSize: 11.5, color: '#78716C', marginTop: 4, marginLeft: 2 }}>
                  No college email? Enter the invite code for your college.
                </Text>
              </View>
            )}

            <View
              onLayout={(e) => {
                passwordYRef.current = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.inputLabel}>PASSWORD</Text>
              <View style={styles.prefixInputRow}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color="#78716C"
                  style={{ marginLeft: 14 }}
                />
                <TextInput
                  ref={passwordInputRef}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={isSignUp ? 'At least 6 characters' : 'Your password'}
                  placeholderTextColor="#A8A29E"
                  style={[styles.textInput, styles.flexInput]}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  returnKeyType="done"
                  onFocus={() => scrollToFormField(passwordYRef.current)}
                  onSubmitEditing={isSignUp ? handleSignUp : handleSignIn}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((v) => !v)}
                  style={{ paddingHorizontal: 14 }}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color="#78716C"
                  />
                </TouchableOpacity>
              </View>
              {!isSignUp && (
                <TouchableOpacity
                  onPress={() => {
                    setErrorMsg(null);
                    setVerificationEmailSent(null);
                    setForgotStep('request');
                  }}
                  style={styles.forgotLinkBtn}
                  activeOpacity={0.7}
                >
                  <Text style={styles.forgotLinkText}>Forgot password?</Text>
                </TouchableOpacity>
              )}
            </View>

            {verificationEmailSent && (
              <View style={styles.otpCard}>
                <Text style={styles.otpTitle}>
                  Enter verification code
                </Text>
                <Text style={styles.otpBody}>
                  We sent a code to{' '}
                  <Text style={{ fontWeight: '700' }}>{verificationEmailSent}</Text>.
                  Paste it below to unlock your pass.
                </Text>
                <TextInput
                  value={otpCode}
                  onChangeText={(t) => setOtpCode(t.replace(/[^0-9]/g, '').slice(0, 8))}
                  placeholder="12345678"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  maxLength={8}
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  style={styles.otpInput}
                  returnKeyType="done"
                  onSubmitEditing={handleVerifyOtp}
                />
                <TouchableOpacity
                  onPress={handleVerifyOtp}
                  disabled={isVerifyingOtp || otpCode.length < 6}
                  style={[
                    styles.otpVerifyBtn,
                    (isVerifyingOtp || otpCode.length < 6) && { opacity: 0.65 },
                  ]}
                >
                  {isVerifyingOtp ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.waitlistBtnText}>
                      Verify &amp; Enter ble;p →
                    </Text>
                  )}
                </TouchableOpacity>
                <View style={styles.otpLinksRow}>
                  <TouchableOpacity
                    onPress={handleResendConfirmation}
                    disabled={isResending}
                  >
                    <Text style={styles.otpLinkText}>
                      {isResending ? 'Sending...' : 'Resend code'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setVerificationEmailSent(null);
                      setOtpCode('');
                    }}
                  >
                    <Text style={styles.otpLinkMuted}>Change email</Text>
                  </TouchableOpacity>
                </View>
                <Text style={{ fontSize: 11.5, color: '#78716C', textAlign: 'center', marginTop: 10 }}>
                  Didn’t see the email? Check Spam or Promotions.
                </Text>
              </View>
            )}

            {errorMsg && (
              <View style={styles.errorBoxWrap}>
                <View style={styles.errorBoxRow}>
                  <Ionicons
                    name="alert-circle"
                    size={18}
                    color="#B91C1C"
                    style={{ marginTop: 1 }}
                  />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
                {showGoToSignIn && (
                  <TouchableOpacity
                    onPress={() => {
                      setErrorMsg(null);
                      setShowGoToSignIn(false);
                      setMode('signin');
                      setTimeout(() => passwordInputRef.current?.focus(), 180);
                    }}
                    style={styles.goToSignInBtn}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.goToSignInBtnText}>
                      Go to Sign In with this email →
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {waitlistDomain && (
              <View style={styles.waitlistCard}>
                <Text style={styles.waitlistTitle}>
                  Not at @{waitlistDomain} yet!
                </Text>
                <Text style={styles.waitlistBody}>
                  ble;p is currently exclusive to{' '}
                  <Text style={{ fontWeight: '700' }}>Parul University</Text> students.
                  Want us to launch your campus next?
                </Text>
                {waitlistJoined ? (
                  <View style={styles.waitlistDoneRow}>
                    <Ionicons name="checkmark-circle" size={18} color="#047857" />
                    <Text style={styles.waitlistDoneText}>
                      You&apos;re on the @{waitlistDomain} waitlist!
                    </Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={handleJoinWaitlist}
                    disabled={isJoiningWaitlist}
                    style={styles.waitlistBtn}
                  >
                    {isJoiningWaitlist ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.waitlistBtnText}>
                        Notify me when @{waitlistDomain} unlocks
                      </Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            )}

            <TouchableOpacity
              onPress={isSignUp ? handleSignUp : handleSignIn}
              disabled={isLoading}
              style={[styles.submitBtn, isLoading && { opacity: 0.7 }]}
              activeOpacity={0.85}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {isSignUp
                    ? (email.trim().includes('@') && !validateCampusEmail(email).valid
                        ? 'Verify Invite Code →'
                        : 'Enter Campus →')
                    : 'Sign In →'}
                </Text>
              )}
            </TouchableOpacity>

            <Text style={styles.legalNoticeText}>
              By continuing, you agree to our{' '}
              <Text style={styles.legalNoticeLink} onPress={() => setLegalDoc('terms')}>
                Terms of Service
              </Text>{' '}
              and{' '}
              <Text style={styles.legalNoticeLink} onPress={() => setLegalDoc('privacy')}>
                Privacy Policy
              </Text>
              .
            </Text>
            </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LegalModal
        visible={Boolean(legalDoc)}
        initialDoc={legalDoc || 'privacy'}
        onClose={() => setLegalDoc(null)}
      />

      {/* Permanent Campus Lock Confirmation Modal (Invite Code Signups) */}
      <Modal
        visible={Boolean(pendingInviteConfirm)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingInviteConfirm(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.55)',
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 22,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 380,
              backgroundColor: '#FFFDF9',
              borderRadius: 22,
              padding: 22,
              borderWidth: 1,
              borderColor: 'rgba(24,24,27,0.08)',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: '#FEF3C7',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="shield-checkmark" size={20} color="#B45309" />
              </View>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#18181B', flex: 1 }}>
                Joining {pendingInviteConfirm?.campusName}
              </Text>
            </View>

            <Text style={{ fontSize: 13.5, lineHeight: 19, color: '#3F3F46', marginBottom: 10 }}>
              Once you join a college on ble;p, your campus is <Text style={{ fontWeight: '800', color: '#18181B' }}>permanently locked</Text>. You cannot switch colleges later.
            </Text>

            <Text style={{ fontSize: 12.5, lineHeight: 18, color: '#71717A', marginBottom: 14 }}>
              If your account is reported as not belonging to this college, it will be restricted until you verify with a Student ID. Permanently banned emails cannot be reused.
            </Text>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setInviteConfirmChecked((v) => !v)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                backgroundColor: '#F4F4F5',
                borderRadius: 12,
                padding: 12,
                marginBottom: 16,
              }}
            >
              <Ionicons
                name={inviteConfirmChecked ? 'checkbox' : 'square-outline'}
                size={20}
                color={inviteConfirmChecked ? '#18181B' : '#71717A'}
              />
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: '#18181B', flex: 1 }}>
                I confirm I am a current student at {pendingInviteConfirm?.campusName}.
              </Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setPendingInviteConfirm(null)}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  borderRadius: 14,
                  backgroundColor: '#F4F4F5',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#3F3F46' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={!inviteConfirmChecked}
                onPress={() => {
                  const chosen = pendingInviteConfirm;
                  setPendingInviteConfirm(null);
                  if (chosen) {
                    performSignUp(chosen.code, chosen.campusName);
                  }
                }}
                style={{
                  flex: 1.4,
                  paddingVertical: 12,
                  borderRadius: 14,
                  backgroundColor: inviteConfirmChecked ? '#18181B' : '#D4D4D8',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#FFFFFF' }}>
                  Confirm & Join →
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showDevModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDevModal(false)}
      >
        <View style={styles.devOverlay}>
          <View style={styles.devCard}>
            <Text style={styles.devTitle}>Dev Pass Quick Switch</Text>
            <Text style={styles.devSub}>Instant login for local testing</Text>
            {DEV_ACCOUNTS.map((acc) => (
              <TouchableOpacity
                key={acc.id}
                onPress={() => handleDevSwitch(acc)}
                style={styles.devAccountRow}
              >
                <Image source={{ uri: acc.avatarUri }} style={styles.devAvatar} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.devAccountName}>{acc.name}</Text>
                  <Text style={styles.devAccountDept}>{acc.department}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#18181B" />
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              onPress={() => setShowDevModal(false)}
              style={styles.devCloseBtn}
            >
              <Text style={styles.devCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  paperRoot: {
    flex: 1,
    backgroundColor: '#FAF8F2',
  },
  dotRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginVertical: 30,
  },
  dotCell: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#E6E0D3',
  },

  // Top Header
  topHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 2,
    zIndex: 10,
  },
  stampBadgeWrap: {
    position: 'relative',
    paddingTop: 4,
    paddingRight: 6,
  },
  stampNotifDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FAF8F2',
  },
  stampNotifText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  topHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  campusBadgeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#E7E1D5',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  campusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#84CC16',
  },
  campusBadgeChipText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: '#27272A',
  },
  devGearBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#E7E1D5',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Carousel
  carouselWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  slidePage: {
    width: SCREEN_W,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: 12,
  },
  visualStage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'visible',
  },
  inkBlob: {
    position: 'absolute',
    borderRadius: 999,
    opacity: 0.85,
  },
  inkBlobYellow: {
    width: 120,
    height: 120,
    backgroundColor: '#FDE047',
    top: 4,
    left: 10,
  },
  inkBlobCoral: {
    width: 112,
    height: 112,
    backgroundColor: '#FB923C',
    bottom: 6,
    right: 8,
  },
  inkBlobCobalt: {
    width: 118,
    height: 118,
    backgroundColor: '#93C5FD',
    top: 4,
    right: 12,
  },
  inkBlobLime: {
    width: 118,
    height: 118,
    backgroundColor: '#D9F99D',
    bottom: 4,
    left: 12,
  },

  // Slide 1 Collage elements — dimensional bleed out of folder
  miniPolaroid: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    padding: 4.5,
    paddingBottom: 11,
    borderRadius: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
    zIndex: 4,
  },
  miniPolaroidImgSm: {
    width: 72,
    height: 72,
    borderRadius: 2,
  },
  coffeePolaroidBleed: {
    position: 'absolute',
    bottom: -18,
    right: 4,
    backgroundColor: '#FFFFFF',
    padding: 5.5,
    paddingBottom: 15,
    borderRadius: 5,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
    zIndex: 7,
  },
  coffeePolaroidImg: {
    width: 92,
    height: 92,
    borderRadius: 2,
  },
  washiTape: {
    position: 'absolute',
    width: 30,
    height: 9,
    backgroundColor: 'rgba(250, 224, 130, 0.9)',
    borderRadius: 1,
  },
  stickyNoteSquare: {
    position: 'absolute',
    top: -12,
    right: 12,
    width: 112,
    minHeight: 88,
    backgroundColor: '#F4EE9E',
    paddingHorizontal: 11,
    paddingVertical: 12,
    borderRadius: 3,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.13,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    zIndex: 5,
  },
  stickyNoteTitle: {
    fontFamily: HAND_FONT,
    fontSize: 17,
    color: '#18181B',
    lineHeight: 20,
  },
  stickyNoteSub: {
    fontFamily: HAND_FONT,
    fontSize: 15.5,
    color: '#27272A',
    lineHeight: 19,
  },
  stickyNoteTiny: {
    fontFamily: HAND_FONT,
    fontSize: 13,
    color: '#71717A',
    marginTop: 4,
  },
  blipCenterWrap: {
    position: 'absolute',
    top: '31%',
    left: 0,
    right: 0,
    zIndex: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chromeBlepHero: {
    width: 162,
    height: 98,
  },
  digicamOutSticker: {
    position: 'absolute',
    top: 138,
    left: -14,
    width: 72,
    height: 58,
    zIndex: 8,
  },
  bottomLeftCluster: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    zIndex: 4,
  },

  // Slide 2 Scrapbook Collage
  scrapbookTopStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  miniHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5DFD2',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  miniHeaderTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#18181B',
  },
  scrapbookShadesInline: {
    width: 68,
    height: 28,
  },
  scrapbookPhotosBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: -4,
  },
  scrapbookCardFrame: {
    width: 128,
    backgroundColor: '#FFFFFF',
    padding: 6,
    paddingBottom: 9,
    borderRadius: 6,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  scrapbookCardImg: {
    width: '100%',
    height: 92,
    borderRadius: 3,
  },
  scrapbookCardCaption: {
    fontFamily: HAND_FONT,
    fontSize: 14,
    color: '#27272A',
    marginTop: 4,
    textAlign: 'center',
  },
  scrapbookBottomRow: {
    position: 'absolute',
    bottom: 14,
    left: 16,
  },
  kraftStickyTag: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1.5,
    borderColor: '#18181B',
    transform: [{ rotate: '-1.5deg' }],
  },
  kraftStickyTagText: {
    fontFamily: MARKER_FONT,
    fontSize: 10.5,
    color: '#18181B',
  },
  scrapbookCanBleed: {
    position: 'absolute',
    bottom: -6,
    right: -6,
    width: 50,
    height: 66,
    zIndex: 8,
  },

  // Slide 3 Spiral Memory Notebook Collage
  deskNotebookBody: {
    flex: 1,
    paddingLeft: 34,
    paddingRight: 18,
    paddingTop: 18,
    paddingBottom: 16,
    justifyContent: 'space-between',
  },
  deskSplitRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  filmStripBig: {
    width: 122,
    backgroundColor: '#271E18',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  filmSprocketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  filmHole: {
    width: 7,
    height: 4.5,
    borderRadius: 1,
    backgroundColor: '#FFFDF8',
  },
  filmFrameImgBig: {
    width: '100%',
    height: 78,
    borderRadius: 2,
  },
  deskRightCol: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'space-evenly',
    height: '92%',
  },
  deskCompactQrCard: {
    width: 126,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingTop: 12,
    paddingBottom: 9,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#18181B',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  miniQrMatrixCompact: {
    width: 52,
    height: 52,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
    padding: 4,
    backgroundColor: '#F4F4F5',
    borderRadius: 6,
    marginBottom: 6,
  },
  miniQrCellCompact: {
    width: 7.2,
    height: 7.2,
    borderRadius: 1.5,
    backgroundColor: '#18181B',
  },
  compactQrHandle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#18181B',
  },
  compactQrSub: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#0047AB',
    marginTop: 1,
  },
  memoriesQuotePill: {
    alignSelf: 'center',
    backgroundColor: '#FEF08A',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.2,
    borderColor: '#EAB308',
    transform: [{ rotate: '-1deg' }],
    marginTop: 4,
  },
  memoriesQuoteText: {
    fontFamily: HAND_FONT,
    fontSize: 18,
    lineHeight: 22,
    color: '#18181B',
  },

  // Pager Dots
  pagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 2,
  },
  pagerDot: {
    height: 7,
    borderRadius: 4,
  },
  pagerDotActive: {
    width: 24,
    backgroundColor: '#18181B',
  },
  pagerDotIdle: {
    width: 7,
    backgroundColor: '#D6D0C4',
  },

  // Typography & Lime Highlighter Pill
  headlineStack: {
    alignItems: 'center',
    gap: 0,
    width: '100%',
  },
  limeHighlightPill: {
    marginTop: 2,
    backgroundColor: '#C8F65E',
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 11,
    transform: [{ rotate: '-1deg' }],
    borderWidth: 1.4,
    borderColor: '#A3E635',
  },
  limeHighlightText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    color: '#141413',
    letterSpacing: -0.2,
  },

  // Tall Stacked Balanced Pill Buttons (No footer counter)
  bottomCtaDock: {
    paddingHorizontal: 22,
    paddingBottom: 16,
    paddingTop: 6,
    gap: 10,
  },
  primaryInkBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#18181B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#18181B',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  primaryInkBtnText: {
    color: '#FAF8F2',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  secondaryPaperBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D6D0C4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryPaperBtnText: {
    color: '#18181B',
    fontSize: 15,
    fontWeight: '700',
  },

  // Form Screen
  formTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  backCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E7E1D5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formScrollContent: {
    paddingHorizontal: 22,
    paddingBottom: 40,
  },
  modeToggleWrap: {
    flexDirection: 'row',
    backgroundColor: '#EFECE3',
    borderRadius: 14,
    padding: 4,
    marginTop: 6,
    marginBottom: 16,
  },
  modeToggleTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
  },
  modeToggleTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  modeToggleText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#78716C',
  },
  modeToggleTextActive: {
    color: '#18181B',
  },
  formHeroTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 25,
    color: '#18181B',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  formLimeTag: {
    alignSelf: 'flex-start',
    backgroundColor: '#C8F65E',
    paddingHorizontal: 15,
    paddingVertical: 5,
    borderRadius: 8,
    marginBottom: 18,
    transform: [{ rotate: '-1deg' }],
  },
  formLimeTagText: {
    fontFamily: HAND_FONT,
    fontSize: 17,
    lineHeight: 22,
    paddingHorizontal: 2,
    color: '#141413',
  },
  avatarUploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
  },
  avatarPreviewImg: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  avatarPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
  },
  avatarUploadTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#18181B',
  },
  avatarUploadSub: {
    fontSize: 12,
    color: '#78716C',
    marginTop: 2,
  },
  uploadBadgeBtn: {
    backgroundColor: '#EEF4FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  uploadBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0047AB',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#EAE4D7',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: '#78716C',
    marginBottom: 7,
  },
  realNameHint: {
    fontSize: 11.5,
    color: '#78716C',
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  realNameCallout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: '#EEF4FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 2,
    marginBottom: 14,
  },
  realNameCalloutText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16.5,
    color: '#1E3A8A',
    fontWeight: '600',
  },
  aliasCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 14,
  },
  aliasCalloutText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16.5,
    color: '#92400E',
    fontWeight: '600',
  },
  textInput: {
    height: 48,
    backgroundColor: '#FAF8F2',
    borderRadius: 13,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#18181B',
    borderWidth: 1.2,
    borderColor: '#E7E1D5',
    marginBottom: 14,
  },
  prefixInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    backgroundColor: '#FAF8F2',
    borderRadius: 13,
    borderWidth: 1.2,
    borderColor: '#E7E1D5',
    marginBottom: 14,
  },
  inputPrefix: {
    paddingLeft: 14,
    fontSize: 16,
    fontWeight: '700',
    color: '#78716C',
  },
  flexInput: {
    flex: 1,
    height: 46,
    borderWidth: 0,
    backgroundColor: 'transparent',
    marginBottom: 0,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choiceChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FAF8F2',
    borderWidth: 1.2,
    borderColor: '#E5DFD2',
  },
  choiceChipActive: {
    backgroundColor: '#18181B',
    borderColor: '#18181B',
  },
  choiceChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#57534E',
  },
  choiceChipTextActive: {
    color: '#FFFFFF',
  },
  errorBoxWrap: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 10,
  },
  errorBoxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  goToSignInBtn: {
    backgroundColor: '#18181B',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  goToSignInBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  errorText: {
    flex: 1,
    fontSize: 13.5,
    color: '#B91C1C',
    fontWeight: '600',
    lineHeight: 19,
  },
  waitlistCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  otpCard: {
    backgroundColor: '#EEF4FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  otpTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E3A8A',
    marginBottom: 4,
  },
  otpBody: {
    fontSize: 13,
    color: '#1E40AF',
    lineHeight: 18,
    marginBottom: 12,
  },
  otpInput: {
    height: 52,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    textAlign: 'center',
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 6,
    color: '#18181B',
    marginBottom: 12,
  },
  otpVerifyBtn: {
    backgroundColor: '#0047AB',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  otpLinksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 2,
  },
  otpLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0047AB',
  },
  otpLinkMuted: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  forgotLinkBtn: {
    alignSelf: 'flex-end',
    marginTop: -4,
    marginBottom: 12,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  forgotLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0047AB',
  },
  waitlistTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 4,
  },
  waitlistBody: {
    fontSize: 13,
    color: '#78350F',
    lineHeight: 18,
    marginBottom: 12,
  },
  waitlistBtn: {
    backgroundColor: '#0047AB',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  waitlistBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
  waitlistDoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  waitlistDoneText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#047857',
  },
  submitBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#0047AB',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#0047AB',
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  legalNoticeText: {
    marginTop: 12,
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 17,
    color: '#78716C',
  },
  legalNoticeLink: {
    color: '#0047AB',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },

  // Dev Modal
  devOverlay: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  devCard: {
    backgroundColor: '#FAF8F2',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#E7E1D5',
  },
  devTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#18181B',
  },
  devSub: {
    fontSize: 13,
    color: '#78716C',
    marginTop: 2,
    marginBottom: 16,
  },
  devAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EAE4D7',
    marginBottom: 10,
  },
  devAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  devAccountName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#18181B',
  },
  devAccountDept: {
    fontSize: 12.5,
    color: '#78716C',
  },
  devCloseBtn: {
    marginTop: 6,
    paddingVertical: 12,
    alignItems: 'center',
  },
  devCloseText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#78716C',
  },
});
