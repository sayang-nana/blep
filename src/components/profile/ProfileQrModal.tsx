import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Image,
  StyleSheet,
  Dimensions,
  Share,
  Platform,
  ActivityIndicator,
} from 'react-native';
import Svg, { Rect, Circle, Path } from 'react-native-svg';
import QRCode from 'qrcode';
import ViewShot, { captureRef } from 'react-native-view-shot';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { CameraView, useCameraPermissions, scanFromURLAsync } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { safeHaptics } from '../../utils/haptics';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const QR_SIZE = Math.min(SCREEN_WIDTH - 104, 244);
const STAMP_PAD = 18;
const STAMP_FOOTER_H = 52;
const STAMP_W = QR_SIZE + STAMP_PAD * 2;
const STAMP_H = QR_SIZE + STAMP_PAD * 2 + STAMP_FOOTER_H;

function buildPunchedStampPath(w: number, h: number, r = 4.5): string {
  const step = r * 2 + 5; // 14px pitch between punch centers
  const nx = Math.max(4, Math.floor((w - 16) / step));
  const ny = Math.max(4, Math.floor((h - 16) / step));
  const startX = (w - (nx * step - 5)) / 2;
  const startY = (h - (ny * step - 5)) / 2;

  let d = `M 0 0`;
  // Top edge (left -> right)
  for (let i = 0; i < nx; i++) {
    const x1 = startX + i * step;
    const x2 = x1 + r * 2;
    d += ` L ${x1} 0 A ${r} ${r} 0 0 0 ${x2} 0`;
  }
  d += ` L ${w} 0`;

  // Right edge (top -> bottom)
  for (let i = 0; i < ny; i++) {
    const y1 = startY + i * step;
    const y2 = y1 + r * 2;
    d += ` L ${w} ${y1} A ${r} ${r} 0 0 0 ${w} ${y2}`;
  }
  d += ` L ${w} ${h}`;

  // Bottom edge (right -> left)
  for (let i = nx - 1; i >= 0; i--) {
    const x2 = startX + i * step + r * 2;
    const x1 = startX + i * step;
    d += ` L ${x2} ${h} A ${r} ${r} 0 0 0 ${x1} ${h}`;
  }
  d += ` L 0 ${h}`;

  // Left edge (bottom -> top)
  for (let i = ny - 1; i >= 0; i--) {
    const y2 = startY + i * step + r * 2;
    const y1 = startY + i * step;
    d += ` L 0 ${y2} A ${r} ${r} 0 0 0 0 ${y1}`;
  }
  d += ' Z';
  return d;
}

export type QrHalftoneStyle = 'dark' | 'light' | 'accent';

export interface ProfileQrModalProps {
  visible: boolean;
  onClose: () => void;
  name: string;
  username: string;
  discriminator: string;
  department?: string;
  campusId?: string;
  avatarUri?: string;
  qrPhotoUri?: string;
  qrStyle?: QrHalftoneStyle;
  isOwner: boolean;
  theme: {
    id: string;
    bg: string;
    cardBg: string;
    textPrimary: string;
    textSecondary: string;
    accent: string;
    borderColor: string;
  };
  onUpdateQrCustomization?: (updates: { qrPhotoUri?: string; qrStyle?: QrHalftoneStyle }) => void;
  onScanProfile?: (identifier: string, campusId?: string) => void;
}

interface QrMatrixData {
  size: number;
  data: Uint8Array | number[];
}

function buildQrMatrix(payload: string): QrMatrixData | null {
  try {
    // Version 5 (37×37) shrinks the finder eyes, timing strip, and alignment pattern
    // by ~31% — exposing way more of the photo and matching the Visual QR Codes aesthetic.
    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M', version: 5 });
    return {
      size: qr.modules.size,
      data: qr.modules.data,
    };
  } catch {
    try {
      const qr = QRCode.create(payload, { errorCorrectionLevel: 'L' });
      return {
        size: qr.modules.size,
        data: qr.modules.data,
      };
    } catch {
      return null;
    }
  }
}

function isFinderModule(r: number, c: number, size: number): boolean {
  const inTopLeft = r < 8 && c < 8;
  const inTopRight = r < 8 && c >= size - 8;
  const inBottomLeft = r >= size - 8 && c < 8;
  return inTopLeft || inTopRight || inBottomLeft;
}

function getAlignmentCenters(size: number): Array<{ r: number; c: number }> {
  const version = Math.round((size - 17) / 4);
  if (version < 2) return [];
  const table: Record<number, number[]> = {
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
  };
  const coords = table[version] || [6, size - 7];
  const centers: Array<{ r: number; c: number }> = [];
  for (const r of coords) {
    for (const c of coords) {
      // Skip alignment centers that overlap the 3 finder patterns
      if (isFinderModule(r, c, size)) continue;
      centers.push({ r, c });
    }
  }
  return centers;
}

function isTimingModule(r: number, c: number, size: number): boolean {
  if (isFinderModule(r, c, size)) return false;
  return r === 6 || c === 6;
}

function isAlignmentModule(r: number, c: number, centers: Array<{ r: number; c: number }>): boolean {
  for (const ctr of centers) {
    if (Math.abs(r - ctr.r) <= 2 && Math.abs(c - ctr.c) <= 2) return true;
  }
  return false;
}

function parseScannedProfilePayload(raw: string): { identifier: string; campusId?: string } | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  for (const prefix of ['blep://profile/', 'blep://u/', 'blip://profile/', 'blip://u/', 'sparks://profile/', 'sparks://u/']) {
    if (lower.startsWith(prefix)) {
      const rest = trimmed.slice(prefix.length);
      const [pathPart, queryPart] = rest.split('?');
      const identifier = (pathPart || '').replace(/^@/, '').trim();
      if (!identifier) return null;
      let campusId: string | undefined;
      if (queryPart) {
        for (const pair of queryPart.split('&')) {
          const [k, v] = pair.split('=');
          if ((k === 'c' || k === 'campus') && v) {
            campusId = decodeURIComponent(v).trim().toLowerCase();
          }
        }
      }
      return { identifier, campusId };
    }
  }
  // Also support plain @username if scanned from a simple text QR
  if (/^@?[a-zA-Z0-9._-]{2,32}$/.test(trimmed)) {
    return { identifier: trimmed.replace(/^@/, '').trim() };
  }
  return null;
}

export const ProfileQrModal: React.FC<ProfileQrModalProps> = ({
  visible,
  onClose,
  name,
  username,
  discriminator,
  department,
  campusId,
  avatarUri,
  qrPhotoUri,
  qrStyle: initialQrStyle = 'dark',
  isOwner,
  theme,
  onUpdateQrCustomization,
  onScanProfile,
}) => {
  const [activeTab, setActiveTab] = useState<'card' | 'scan'>('card');
  const [stylePreset, setStylePreset] = useState<QrHalftoneStyle>(initialQrStyle);
  const [customPhoto, setCustomPhoto] = useState<string | undefined>(qrPhotoUri);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hasScanned, setHasScanned] = useState(false);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cardRef = useRef<React.ComponentRef<typeof ViewShot>>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      setActiveTab('card');
      setStylePreset(initialQrStyle || 'dark');
      setCustomPhoto(qrPhotoUri);
      setHasScanned(false);
      setToastMsg(null);
    }
  }, [visible, initialQrStyle, qrPhotoUri]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2400);
  };

  const cleanUsername = (username || 'student').replace(/^@/, '').trim();
  // Compact payload keeps the QR matrix sparser (fewer, cleaner dots); lookup_profile_by_qr handles cross-campus automatically
  const qrPayload = `blep://u/${cleanUsername}`;
  const activePhotoUri = customPhoto || avatarUri;
  const isDarkTheme = theme.id === 'midnight';

  const matrix = useMemo(() => buildQrMatrix(qrPayload), [qrPayload]);
  const stampBorderPath = useMemo(() => buildPunchedStampPath(STAMP_W, STAMP_H, 4.5), []);

  const palette = useMemo(() => {
    if (stylePreset === 'light') {
      return {
        fg: '#FFFFFF',
        bg: '#0B0B0F',
      };
    }
    if (stylePreset === 'accent') {
      return {
        fg: theme.accent || '#D97706',
        bg: '#FFFFFF',
      };
    }
    // 'dark' default: exact Visual QR Codes crisp black & white over full-contrast photo
    return {
      fg: '#000000',
      bg: '#FFFFFF',
    };
  }, [stylePreset, theme.accent]);

  const handlePickQrPhoto = async () => {
    if (!isOwner) return;
    try {
      safeHaptics.impactLight();
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library permission needed');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        const uri = res.assets[0].uri;
        setCustomPhoto(uri);
        onUpdateQrCustomization?.({ qrPhotoUri: uri, qrStyle: stylePreset });
        safeHaptics.success();
        showToast('QR photo updated ✨');
      }
    } catch {
      showToast('Could not open photo library');
    }
  };

  const handleResetPhoto = () => {
    if (!isOwner) return;
    safeHaptics.impactLight();
    setCustomPhoto(undefined);
    onUpdateQrCustomization?.({ qrPhotoUri: undefined, qrStyle: stylePreset });
    showToast('Reset to profile photo');
  };

  const handleSelectStyle = (next: QrHalftoneStyle) => {
    safeHaptics.impactLight();
    setStylePreset(next);
    if (isOwner) {
      onUpdateQrCustomization?.({ qrPhotoUri: customPhoto, qrStyle: next });
    }
  };

  const handleSaveCard = async () => {
    if (isSaving) return;
    try {
      setIsSaving(true);
      safeHaptics.impactMedium();

      let permissionGranted = false;
      try {
        const perm = await MediaLibrary.requestPermissionsAsync(true, ['photo'] as any);
        permissionGranted = perm.granted || perm.status === 'granted';
      } catch (pErr) {
        console.warn('MediaLibrary permissions fallback:', pErr);
        permissionGranted = true;
      }

      if (!permissionGranted) {
        showToast('Photos permission needed to save');
        return;
      }

      const uri = (await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' })) ||
                  (await cardRef.current?.capture?.());
      if (!uri) {
        showToast('Could not capture QR card');
        return;
      }

      if ((MediaLibrary as any).Asset?.create) {
        await (MediaLibrary as any).Asset.create(uri);
      } else if (MediaLibrary.saveToLibraryAsync) {
        await MediaLibrary.saveToLibraryAsync(uri);
      } else if ((MediaLibrary as any).createAssetAsync) {
        await (MediaLibrary as any).createAssetAsync(uri);
      }

      safeHaptics.success();
      showToast('Saved QR card to Photos! 📸');
    } catch (err: any) {
      console.warn('Save QR card error:', err);
      showToast('Could not save QR card');
    } finally {
      setIsSaving(false);
    }
  };

  const handleShareProfile = async () => {
    try {
      safeHaptics.impactLight();
      let capturedUri: string | undefined;
      try {
        capturedUri =
          (await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' })) ||
          (await cardRef.current?.capture?.());
      } catch {}

      if (capturedUri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(capturedUri, {
          mimeType: 'image/png',
          dialogTitle: `Share @${cleanUsername} on ble;p`,
          UTI: 'public.png',
        });
        return;
      }

      // Clean fallback if image sharing isn't available (no raw blep:// URI)
      await Share.share({
        message: `Find me on ble;p — @${cleanUsername}`,
      });
    } catch {
      showToast('Could not share QR card');
    }
  };

  const handleSwitchToScan = async () => {
    safeHaptics.impactLight();
    setHasScanned(false);
    if (!cameraPermission?.granted) {
      await requestCameraPermission();
    }
    setActiveTab('scan');
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (hasScanned) return;
    const parsed = parseScannedProfilePayload(data);
    if (!parsed) return;
    setHasScanned(true);
    safeHaptics.success();
    onClose();
    onScanProfile?.(parsed.identifier, parsed.campusId);
  };

  const handleUploadQrImage = async () => {
    try {
      safeHaptics.impactLight();
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library permission needed');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 1,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;

      const results = await scanFromURLAsync(res.assets[0].uri, ['qr']);
      const matched = results
        .map((r) => parseScannedProfilePayload(r.data))
        .find((p): p is { identifier: string; campusId?: string } => Boolean(p));

      if (!matched) {
        safeHaptics.warning?.();
        showToast('No ble;p QR code found in that image');
        return;
      }

      setHasScanned(true);
      safeHaptics.success();
      onClose();
      onScanProfile?.(matched.identifier, matched.campusId);
    } catch {
      showToast('Could not read QR from image');
    }
  };

  const renderHalftoneQr = () => {
    if (!matrix) return null;
    const { size, data } = matrix;
    const quietZone = 1;
    const totalModules = size + quietZone * 2;
    const cell = QR_SIZE / totalModules;
    const photoLeft = quietZone * cell;
    const photoTop = quietZone * cell;
    const photoSize = size * cell;

    const finderPositions = [
      { r: 0, c: 0, quietR: 0, quietC: 0 },
      { r: 0, c: size - 7, quietR: 0, quietC: size - 8 },
      { r: size - 7, c: 0, quietR: size - 8, quietC: 0 },
    ];
    const alignmentCenters = getAlignmentCenters(size);

    // Visual QR Codes signature style:
    // - Full-contrast untouched photo clipped strictly inside the matrix bounds
    // - Full-size sharp-cornered Finder Eyes, Timing Patterns (row/col 6), & Alignment Pattern(s)
    // - Tiny razor-sharp centered 0.32×cell square pixels for data modules
    const dotSize = cell * 0.32;
    const dotOffset = (cell - dotSize) / 2;

    const timingRects: React.ReactNode[] = [];
    const dataRects: React.ReactNode[] = [];

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isFinderModule(r, c, size)) continue;
        if (isAlignmentModule(r, c, alignmentCenters)) continue;

        const isDark = data[r * size + c] === 1;
        const x = (c + quietZone) * cell;
        const y = (r + quietZone) * cell;

        if (isTimingModule(r, c, size)) {
          timingRects.push(
            <Rect
              key={`t-${r}-${c}`}
              x={x}
              y={y}
              width={cell + 0.3}
              height={cell + 0.3}
              fill={isDark ? palette.fg : palette.bg}
            />
          );
          continue;
        }

        dataRects.push(
          <Rect
            key={`m-${r}-${c}`}
            x={x + dotOffset}
            y={y + dotOffset}
            width={dotSize}
            height={dotSize}
            fill={isDark ? palette.fg : palette.bg}
          />
        );
      }
    }

    return (
      <View style={[styles.qrFrame, { backgroundColor: palette.bg }]}>
        {/* Layer 1: Full-contrast untouched photo strictly inside QR matrix bounds */}
        <View
          style={{
            position: 'absolute',
            left: photoLeft,
            top: photoTop,
            width: photoSize,
            height: photoSize,
            overflow: 'hidden',
            backgroundColor: '#27272A',
          }}
        >
          {activePhotoUri ? (
            <Image
              source={{ uri: activePhotoUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : null}
        </View>

        {/* Layer 2: Visual QR Codes SVG Matrix (sharp pixels + full-size structural patterns) */}
        <Svg width={QR_SIZE} height={QR_SIZE}>
          {dataRects}
          {timingRects}

          {/* Full-size sharp Alignment Pattern(s) */}
          {alignmentCenters.map((ctr, idx) => {
            const x = (ctr.c - 2 + quietZone) * cell;
            const y = (ctr.r - 2 + quietZone) * cell;
            return (
              <React.Fragment key={`align-${idx}`}>
                <Rect x={x} y={y} width={5 * cell} height={5 * cell} fill={palette.fg} />
                <Rect x={x + cell} y={y + cell} width={3 * cell} height={3 * cell} fill={palette.bg} />
                <Rect x={x + 2 * cell} y={y + 2 * cell} width={cell} height={cell} fill={palette.fg} />
              </React.Fragment>
            );
          })}

          {/* Full-size sharp Finder Eyes with clean 8×8 quiet cutout */}
          {finderPositions.map((pos, idx) => {
            const qx = (pos.quietC + quietZone) * cell;
            const qy = (pos.quietR + quietZone) * cell;
            const x = (pos.c + quietZone) * cell;
            const y = (pos.r + quietZone) * cell;
            return (
              <React.Fragment key={`eye-${idx}`}>
                <Rect x={qx} y={qy} width={8 * cell} height={8 * cell} fill={palette.bg} />
                <Rect x={x} y={y} width={7 * cell} height={7 * cell} fill={palette.fg} />
                <Rect x={x + cell} y={y + cell} width={5 * cell} height={5 * cell} fill={palette.bg} />
                <Rect x={x + 2 * cell} y={y + 2 * cell} width={3 * cell} height={3 * cell} fill={palette.fg} />
              </React.Fragment>
            );
          })}
        </Svg>
      </View>
    );
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        {toastMsg && (
          <View style={styles.toastPill}>
            <Text style={styles.toastText}>{toastMsg}</Text>
          </View>
        )}

        <View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: theme.bg,
              borderColor: theme.borderColor,
            },
          ]}
        >
          {/* Top Header */}
          <View style={styles.headerRow}>
            <View style={[styles.segmentedPill, { backgroundColor: isDarkTheme ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)' }]}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  safeHaptics.impactLight();
                  setActiveTab('card');
                }}
                style={[
                  styles.segmentBtn,
                  activeTab === 'card' && { backgroundColor: theme.cardBg },
                ]}
              >
                <Ionicons
                  name="qr-code-outline"
                  size={14}
                  color={activeTab === 'card' ? theme.textPrimary : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: activeTab === 'card' ? theme.textPrimary : theme.textSecondary },
                  ]}
                >
                  My Card
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleSwitchToScan}
                style={[
                  styles.segmentBtn,
                  activeTab === 'scan' && { backgroundColor: theme.cardBg },
                ]}
              >
                <Ionicons
                  name="scan-outline"
                  size={14}
                  color={activeTab === 'scan' ? theme.textPrimary : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: activeTab === 'scan' ? theme.textPrimary : theme.textSecondary },
                  ]}
                >
                  Scan
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.cardBg, borderColor: theme.borderColor }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={18} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          {activeTab === 'card' ? (
            <View style={styles.cardTabBody}>
              {/* Capturable Punched Postage Stamp Share Card */}
              <ViewShot
                ref={cardRef}
                options={{ format: 'png', quality: 1 }}
                style={{ backgroundColor: theme.bg, padding: 10, borderRadius: 20 }}
              >
                <View collapsable={false} style={styles.stampOuterShadow}>
                  <Svg
                    width={STAMP_W}
                    height={STAMP_H}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  >
                    <Path
                      d={stampBorderPath}
                      fill="#FFFDF8"
                      stroke="rgba(0,0,0,0.12)"
                      strokeWidth={1}
                    />
                    <Rect
                      x={10}
                      y={10}
                      width={STAMP_W - 20}
                      height={STAMP_H - 20}
                      rx={8}
                      fill="none"
                      stroke="rgba(0,0,0,0.07)"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  </Svg>

                  <View style={styles.shareCard}>
                    <View style={styles.qrWrapper}>
                      {renderHalftoneQr()}

                      {/* Owner Edit Photo Icon Button */}
                      {isOwner && (
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={handlePickQrPhoto}
                          style={[styles.editQrPhotoBtn, { backgroundColor: theme.accent }]}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="Change QR background photo"
                        >
                          <Ionicons name="camera" size={14} color="#FFFFFF" />
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={styles.cardFooter}>
                      <View style={styles.cardIdentityRow}>
                        {avatarUri ? (
                          <Image source={{ uri: avatarUri }} style={styles.cardMiniAvatar} />
                        ) : null}
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={styles.cardNameText}>
                            {name}
                          </Text>
                          <Text numberOfLines={1} style={styles.cardHandleText}>
                            {department ? `@${cleanUsername} · ${department}` : `@${cleanUsername}`}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                </View>
              </ViewShot>

              {/* Halftone Style Presets + Reset */}
              <View style={styles.controlsRow}>
                {(
                  [
                    { key: 'dark', label: 'Classic' },
                    { key: 'light', label: 'Invert' },
                    { key: 'accent', label: 'Accent' },
                  ] as const
                ).map((opt) => {
                  const active = stylePreset === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      activeOpacity={0.8}
                      onPress={() => handleSelectStyle(opt.key)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active ? theme.accent : theme.cardBg,
                          borderColor: active ? theme.accent : theme.borderColor,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          { color: active ? '#FFFFFF' : theme.textSecondary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                {isOwner && customPhoto && (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handleResetPhoto}
                    style={[
                      styles.presetChip,
                      { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                    ]}
                  >
                    <Ionicons name="refresh" size={12} color={theme.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Save & Share Actions */}
              <View style={styles.actionRow}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleSaveCard}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  {isSaving ? (
                    <ActivityIndicator size="small" color={theme.textPrimary} />
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={16} color={theme.textPrimary} />
                      <Text style={[styles.actionBtnText, { color: theme.textPrimary }]}>
                        Save Card
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleShareProfile}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: theme.accent, borderColor: theme.accent },
                  ]}
                >
                  <Ionicons name="share-outline" size={16} color="#FFFFFF" />
                  <Text style={[styles.actionBtnText, { color: '#FFFFFF' }]}>Share</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            /* Scan Tab */
            <View style={styles.scanTabBody}>
              {cameraPermission?.granted ? (
                <View style={styles.scannerBox}>
                  <CameraView
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={hasScanned ? undefined : handleBarcodeScanned}
                  />
                  <View style={styles.scanReticle} pointerEvents="none" />
                </View>
              ) : (
                <View
                  style={[
                    styles.scannerPermissionBox,
                    { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
                  ]}
                >
                  <Ionicons name="camera-outline" size={34} color={theme.textSecondary} />
                  <Text style={[styles.permTitle, { color: theme.textPrimary }]}>
                    Camera Access Needed
                  </Text>
                  <Text style={[styles.permSub, { color: theme.textSecondary }]}>
                    Allow camera access to scan a friend's ble;p QR card.
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={requestCameraPermission}
                    style={[styles.permBtn, { backgroundColor: theme.accent }]}
                  >
                    <Text style={styles.permBtnText}>Enable Camera</Text>
                  </TouchableOpacity>
                </View>
              )}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleUploadQrImage}
                style={[
                  styles.actionBtn,
                  {
                    width: '100%',
                    backgroundColor: theme.cardBg,
                    borderColor: theme.borderColor,
                    marginTop: 12,
                  },
                ]}
              >
                <Ionicons name="image-outline" size={16} color={theme.textPrimary} />
                <Text style={[styles.actionBtnText, { color: theme.textPrimary }]}>
                  Upload QR from Photos
                </Text>
              </TouchableOpacity>
              <Text style={[styles.scanHintText, { color: theme.textSecondary }]}>
                Point at or upload any ble;p QR to open their Profile Desk
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 14, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  toastPill: {
    position: 'absolute',
    top: 64,
    zIndex: 100,
    backgroundColor: '#18181B',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 370,
    borderRadius: 28,
    borderWidth: 1,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  segmentedPill: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 11,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTabBody: {
    alignItems: 'center',
  },
  stampOuterShadow: {
    width: STAMP_W,
    height: STAMP_H,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  shareCard: {
    width: STAMP_W,
    height: STAMP_H,
    padding: STAMP_PAD,
    justifyContent: 'space-between',
  },
  qrWrapper: {
    position: 'relative',
  },
  qrFrame: {
    width: QR_SIZE,
    height: QR_SIZE,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  editQrPhotoBtn: {
    position: 'absolute',
    bottom: -8,
    right: -8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
  },
  cardFooter: {
    marginTop: 14,
    width: QR_SIZE,
  },
  cardIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cardMiniAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E4E4E7',
  },
  cardNameText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#18181B',
  },
  cardHandleText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#71717A',
    marginTop: 1,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  presetChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 14,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  scanTabBody: {
    alignItems: 'center',
  },
  scannerBox: {
    width: QR_SIZE + 28,
    height: QR_SIZE + 28,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#09090B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanReticle: {
    width: QR_SIZE - 40,
    height: QR_SIZE - 40,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.75)',
  },
  scannerPermissionBox: {
    width: QR_SIZE + 28,
    height: QR_SIZE + 28,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 8,
  },
  permTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  permSub: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 17,
  },
  permBtn: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  permBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  scanHintText: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 14,
    textAlign: 'center',
  },
});
