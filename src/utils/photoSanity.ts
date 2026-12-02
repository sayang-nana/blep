import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';

export interface LuminosityResult {
  isTooDark: boolean;
  luminosityPercent: number;
}

/**
 * Checks if a captured photo is pitch-black or lens-covered (< 5% luminosity).
 * Used to prevent lazy "black screen / ceiling fan" submissions in the Campus Vault dare.
 */
export async function checkPhotoLuminosity(uri: string): Promise<LuminosityResult> {
  try {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      return new Promise((resolve) => {
        const img = new (window as any).Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 16;
            canvas.height = 16;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve({ isTooDark: false, luminosityPercent: 50 });
            ctx.drawImage(img, 0, 0, 16, 16);
            const data = ctx.getImageData(0, 0, 16, 16).data;
            let totalLum = 0;
            const totalPixels = data.length / 4;
            for (let i = 0; i < data.length; i += 4) {
              const r = data[i];
              const g = data[i + 1];
              const b = data[i + 2];
              // Standard perceptual luminance formula
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              totalLum += lum;
            }
            const avgLum = totalLum / totalPixels;
            const percent = (avgLum / 255) * 100;
            // Less than 5% luminosity is pitch-black / finger covering lens
            resolve({ isTooDark: percent < 5.0, luminosityPercent: percent });
          } catch {
            resolve({ isTooDark: false, luminosityPercent: 50 });
          }
        };
        img.onerror = () => resolve({ isTooDark: false, luminosityPercent: 50 });
        img.src = uri;
      });
    }

    // Native fallback: resize to 8x8 with JPEG compression and check base64
    const manipulated = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 8, height: 8 } }],
      { base64: true, format: ImageManipulator.SaveFormat.JPEG }
    );
    if (manipulated?.base64) {
      // Almost completely solid black 8x8 JPEGs compress under 400 bytes
      if (manipulated.base64.length < 390) {
        return { isTooDark: true, luminosityPercent: 2.0 };
      }
    }
    return { isTooDark: false, luminosityPercent: 50 };
  } catch (e) {
    console.warn('Luminosity check error:', e);
    return { isTooDark: false, luminosityPercent: 50 };
  }
}

