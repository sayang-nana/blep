import { Platform } from 'react-native';
import { uploadAsync, FileSystemUploadType } from 'expo-file-system/legacy';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../lib/supabase';
import { CanvasItem } from '../screens/QuadFeedScreen';
import { PebbleMoment, PebbleComment } from '../types/pebble';
import type { UserProfileData } from '../store/vaultStore';
import { isCurrentUser } from '../data/mockStudentProfiles';
import { formatTimeAgo } from '../utils/timeAgo';
import { isVideoUrl } from '../utils/thumbnailHelper';
import { optimizeImageForUpload } from '../utils/compressMedia';
import { validateCampusEmail, validateRealDisplayName } from '../utils/campusAuth';
import { getCachedMediaUri, deleteCachedMedia } from '../utils/mediaCache';

let activeCampusOverride: string | null = null;

export function normalizeCampusId(raw?: string | null): string {
  const c = (raw || '').trim().toLowerCase();
  if (!c || c === 'parul') return 'parul.edu';
  return c;
}

export function setActiveCampusId(campusId?: string | null): void {
  activeCampusOverride = campusId ? normalizeCampusId(campusId) : null;
}

export function getActiveCampusId(): string {
  if (activeCampusOverride) return activeCampusOverride;
  const storeState =
    typeof globalThis !== 'undefined'
      ? (globalThis as any).__vaultStore?.getState?.()
      : undefined;
  return normalizeCampusId(storeState?.campusId);
}

/**
 * Upload an image or video to Supabase Storage bucket 'sparks-media'
 * Returns the permanent public CDN URL.
 */
const isLocalDeviceUri = (uri?: string | null): boolean => {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim().toLowerCase();
  return (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('ph://') ||
    trimmed.startsWith('assets-library://')
  );
};

export async function uploadMediaToSupabase(
  localUri: string,
  folder: 'snaps' | 'vault' | 'avatars' | 'pinned-desk' = 'snaps'
): Promise<string | null> {
  if (!localUri) return null;
  // If already a remote CDN URL, no need to re-upload
  if (localUri.startsWith('http://') || localUri.startsWith('https://')) {
    return localUri;
  }

  try {
    const isVideo = isVideoUrl(localUri);
    // Auto-compress heavy photos (12MB -> ~180KB) to preserve quota
    const uploadSourceUri = isVideo ? localUri : await optimizeImageForUpload(localUri);

    const rawExt = uploadSourceUri.split('.').pop()?.split('?')[0]?.toLowerCase() || (isVideo ? 'mp4' : 'jpg');
    const ext = isVideo ? 'mp4' : (rawExt === 'png' ? 'png' : 'jpg');
    const campusId = getActiveCampusId();
    const filename = `${campusId}/${folder}/${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;
    const mimeType = isVideo ? 'video/mp4' : (ext === 'png' ? 'image/png' : 'image/jpeg');

    // 1. Native mobile stream upload (Direct binary disk streaming to avoid memory overhead)
    if (Platform.OS !== 'web') {
      try {
        const uploadUrl = `${SUPABASE_URL}/storage/v1/object/sparks-media/${filename}`;
        const uploadResult = await uploadAsync(uploadUrl, uploadSourceUri, {
          httpMethod: 'POST',
          uploadType: FileSystemUploadType.BINARY_CONTENT,
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': mimeType,
          },
        });

        if (uploadResult && (uploadResult.status === 200 || uploadResult.status === 201)) {
          const { data: publicData } = supabase.storage
            .from('sparks-media')
            .getPublicUrl(filename);
          return publicData.publicUrl;
        }
      } catch (nativeErr) {
        console.warn('Native uploadAsync fallback to fetch:', nativeErr);
      }
    }

    // 2. Web or standard fetch/blob path
    const response = await fetch(uploadSourceUri);
    const blob = await response.blob();

    const { data, error } = await supabase.storage
      .from('sparks-media')
      .upload(filename, blob, {
        contentType: mimeType,
        upsert: true,
      });

    if (error || !data) {
      console.warn('Media upload warning:', error?.message);
      return null;
    }

    const { data: publicData } = supabase.storage
      .from('sparks-media')
      .getPublicUrl(data.path);

    return publicData.publicUrl;
  } catch (err) {
    console.warn('Failed to upload media to Supabase:', err);
    return null;
  }
}

// ==========================================
// 1. STUDENT PROFILES & DESK
// ==========================================

// Global in-memory profile cache for instantaneous, zero-flash peer viewing
export const PEER_PROFILE_CACHE = new Map<string, Partial<UserProfileData>>();

export function clearCampusCaches(): void {
  PEER_PROFILE_CACHE.clear();
}

/**
 * Batch-fetch live profile rows by user ID so feeds, comments, crew, and notifications
 * always display each person's latest name, username, avatar, and department.
 */
async function fetchLiveProfilesById(
  rawIds: Array<string | null | undefined>
): Promise<Map<string, { id: string; name?: string; username?: string; avatar_uri?: string; department?: string }>> {
  const byId = new Map<string, any>();
  const cleanIds = Array.from(
    new Set(
      rawIds
        .map((id) => (id || '').trim())
        .filter((id) => Boolean(id && !id.startsWith('user-')))
    )
  );
  if (cleanIds.length === 0) return byId;
  try {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, name, username, avatar_uri, department')
      .in('id', cleanIds);
    if (Array.isArray(profs)) {
      for (const p of profs) {
        if (p?.id) byId.set(String(p.id), p);
      }
    }

    // Cross-campus fallback: hydrate any missing IDs via lookup_profile_by_qr RPC
    // so Crew lists, notifications & comments always show live name/username/avatar/dept.
    const missingIds = cleanIds.filter((id) => !byId.has(id));
    if (missingIds.length > 0) {
      await Promise.all(
        missingIds.map(async (id) => {
          try {
            const { data: rpcRows } = await supabase.rpc('lookup_profile_by_qr', {
              p_identifier: id,
              p_campus_id: null,
            });
            const p = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
            if (p?.id) {
              byId.set(String(p.id), p);
            }
          } catch { }
        })
      );
    }
  } catch { }
  return byId;
}

export async function fetchRemoteProfile(
  userIdOrHandle: string,
  explicitCampusId?: string,
  forceRefresh: boolean = false
): Promise<Partial<UserProfileData> | null> {
  try {
    if (!userIdOrHandle) return null;
    const campusId = explicitCampusId ? normalizeCampusId(explicitCampusId) : getActiveCampusId();
    const clean = userIdOrHandle.replace(/^@/, '').trim();
    const cleanLower = clean.toLowerCase();

    // Check memory cache first for instant (0ms) match unless a fresh fetch was requested
    if (!forceRefresh) {
      if (PEER_PROFILE_CACHE.has(cleanLower)) {
        return PEER_PROFILE_CACHE.get(cleanLower)!;
      }
      if (cleanLower === 'alex' || cleanLower === 'alexrivera' || cleanLower === 'alex.rivera') {
        if (PEER_PROFILE_CACHE.has('alexrivera')) return PEER_PROFILE_CACHE.get('alexrivera')!;
        if (PEER_PROFILE_CACHE.has('user-alex')) return PEER_PROFILE_CACHE.get('user-alex')!;
      }
    }

    // Query by id, user-prefix, username, or name strictly within active campus
    const filterConditions = [
      `id.eq.${clean}`,
      `id.eq.${cleanLower}`,
      `id.eq.user-${cleanLower}`,
      `username.eq.${clean}`,
      `username.eq.${cleanLower}`,
      `name.ilike.${clean}`,
    ];
    if (cleanLower === 'alex' || cleanLower === 'alexrivera' || cleanLower === 'alex.rivera') {
      filterConditions.push('id.eq.user-alex', 'username.eq.alexrivera');
    }

    let data: any = null;
    const { data: localData, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('campus_id', campusId)
      .or(filterConditions.join(','))
      .limit(1)
      .maybeSingle();

    if (!error && localData) {
      data = localData;
    } else {
      // Cross-campus QR / Crew lookup via SECURITY DEFINER RPC
      try {
        const { data: rpcRows } = await supabase.rpc('lookup_profile_by_qr', {
          p_identifier: clean,
          p_campus_id: explicitCampusId ? campusId : null,
        });
        if (Array.isArray(rpcRows) && rpcRows.length > 0) {
          data = rpcRows[0];
        } else if (rpcRows && !Array.isArray(rpcRows)) {
          data = rpcRows;
        }
      } catch { }
    }

    if (!data) return null;
    if (data.account_status === 'suspended') return null;

    const profile: Partial<UserProfileData> & { id?: string } = {
      id: data.id,
      name: data.name,
      username: data.username,
      discriminator: data.discriminator || '2026',
      bioTagline: data.bio_tagline || '',
      department: data.department,
      campusId: data.campus_id,
      avatarTag: data.avatar_tag || "that's me",
      avatarUri: data.avatar_uri,
      themeId: data.theme_id,
      placedEmojis: data.placed_emojis || [],
      anthem: data.anthem,
      socialLinks: data.social_links || [],
    };

    // Store in cache for subsequent instantaneous 0ms accesses
    if (data.username) PEER_PROFILE_CACHE.set(data.username.toLowerCase(), profile);
    if (data.id) PEER_PROFILE_CACHE.set(data.id.toLowerCase(), profile);
    if (data.name) PEER_PROFILE_CACHE.set(data.name.toLowerCase(), profile);
    PEER_PROFILE_CACHE.set(cleanLower, profile);

    return profile;
  } catch {
    return null;
  }
}

export async function syncRemoteProfile(
  userId: string,
  profile: Partial<UserProfileData>,
  explicitCampusId?: string
): Promise<void> {
  try {
    const campusId = explicitCampusId ? normalizeCampusId(explicitCampusId) : getActiveCampusId();
    const { data: existingStatusRow } = await supabase
      .from('profiles')
      .select('account_status')
      .eq('campus_id', campusId)
      .eq('id', userId)
      .maybeSingle();
    const currentStatus = existingStatusRow?.account_status;
    if (
      currentStatus === 'restricted' ||
      currentStatus === 'pending_review' ||
      currentStatus === 'suspended'
    ) {
      return;
    }
    const uLower = userId.toLowerCase();
    if (profile.username) {
      PEER_PROFILE_CACHE.set(profile.username.toLowerCase(), profile);
      PEER_PROFILE_CACHE.set(`@${profile.username.toLowerCase()}`, profile);
    }
    if (profile.name) {
      PEER_PROFILE_CACHE.set(profile.name.toLowerCase(), profile);
    }
    PEER_PROFILE_CACHE.set(uLower, profile);

    // Maintain alias keys so legacy posts by Alex Rivera immediately map to new name/handle
    if (uLower === 'user-alex' || uLower === 'alexrivera') {
      PEER_PROFILE_CACHE.set('user-alex', profile);
      PEER_PROFILE_CACHE.set('alexrivera', profile);
      PEER_PROFILE_CACHE.set('@alexrivera', profile);
      PEER_PROFILE_CACHE.set('alex.rivera', profile);
      PEER_PROFILE_CACHE.set('alex rivera', profile);
    } else if (uLower === 'user-nana' || uLower === 'nana') {
      PEER_PROFILE_CACHE.set('user-nana', profile);
      PEER_PROFILE_CACHE.set('nana', profile);
      PEER_PROFILE_CACHE.set('@nana', profile);
      PEER_PROFILE_CACHE.set('nana.kim', profile);
      PEER_PROFILE_CACHE.set('nana kim', profile);
    }

    const safeAvatarUri =
      profile.avatarUri &&
        !profile.avatarUri.startsWith('file://') &&
        !profile.avatarUri.startsWith('content://')
        ? profile.avatarUri
        : undefined;

    await supabase.from('profiles').upsert(
      {
        id: userId,
        campus_id: explicitCampusId ? normalizeCampusId(explicitCampusId) : getActiveCampusId(),
        name: profile.name,
        username: profile.username,
        discriminator: profile.discriminator,
        bio_tagline: profile.bioTagline || '',
        department: profile.department,
        avatar_tag: profile.avatarTag || "that's me",
        ...(safeAvatarUri !== undefined ? { avatar_uri: safeAvatarUri } : {}),
        theme_id: profile.themeId,
        placed_emojis: profile.placedEmojis || [],
        anthem: profile.anthem,
        social_links: profile.socialLinks || [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch (err) {
    console.warn('Sync profile error:', err);
  }
}

/**
 * Fetch list of all existing campus student profiles from Supabase
 */
export async function fetchRemoteProfilesList(): Promise<Array<{ id: string; name: string; username: string; avatarUri: string; department: string; themeId: string }>> {
  try {
    const campusId = getActiveCampusId();
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, username, avatar_uri, department, theme_id')
      .eq('campus_id', campusId)
      .neq('account_status', 'suspended')
      .order('created_at', { ascending: false });

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      name: d.name || 'Campus Student',
      username: d.username || 'student',
      avatarUri: d.avatar_uri || '',
      department: d.department || "Class '27",
      themeId: d.theme_id || 'parchment',
    }));
  } catch {
    return [];
  }
}

export interface ExactProfileMatch {
  id: string;
  name: string;
  username: string;
  discriminator: string;
  avatarUri: string;
  department: string;
  campusId: string;
  themeId: string;
}

/**
 * Exact @username (or @username#discriminator) lookup across campuses.
 * Intentionally strict (no partial browsing) to preserve campus exclusivity.
 */
export async function lookupProfileExactByHandle(rawInput: string): Promise<ExactProfileMatch | null> {
  try {
    const stripped = (rawInput || '').trim().replace(/^@+/, '');
    if (!stripped) return null;

    const hashIdx = stripped.indexOf('#');
    const handle = (hashIdx >= 0 ? stripped.slice(0, hashIdx) : stripped).trim().toLowerCase();
    const requestedDisc = hashIdx >= 0 ? stripped.slice(hashIdx + 1).trim() : '';
    if (!handle || handle.length < 2) return null;

    const activeCampus = getActiveCampusId();
    let data: any = null;

    // 1. Check active campus with exact username match first
    const { data: localData, error: localErr } = await supabase
      .from('profiles')
      .select('id, name, username, discriminator, avatar_uri, department, campus_id, theme_id, account_status')
      .eq('campus_id', activeCampus)
      .ilike('username', handle)
      .limit(5);

    if (!localErr && Array.isArray(localData) && localData.length > 0) {
      const exactLocal = localData.filter(
        (r: any) =>
          String(r.username || '').replace(/^@/, '').toLowerCase() === handle &&
          r.account_status !== 'suspended' &&
          (!requestedDisc || String(r.discriminator || '').trim() === requestedDisc)
      );
      if (exactLocal.length > 0) data = exactLocal[0];
    }

    // 2. Fallback to cross-campus SECURITY DEFINER RPC (exact identifier only)
    if (!data) {
      try {
        const { data: rpcRows } = await supabase.rpc('lookup_profile_by_qr', {
          p_identifier: handle,
          p_campus_id: null,
        });
        const rows = Array.isArray(rpcRows) ? rpcRows : rpcRows ? [rpcRows] : [];
        const match = rows.find(
          (r: any) =>
            r &&
            String(r.username || '').replace(/^@/, '').toLowerCase() === handle &&
            r.account_status !== 'suspended' &&
            (!requestedDisc || String(r.discriminator || '').trim() === requestedDisc)
        );
        if (match) data = match;
      } catch { }
    }

    if (!data || !data.id || data.account_status === 'suspended') return null;

    return {
      id: String(data.id),
      name: data.name || 'Campus Student',
      username: String(data.username || handle).replace(/^@/, ''),
      discriminator: String(data.discriminator || '2026'),
      avatarUri: data.avatar_uri || '',
      department: data.department || "Class '27",
      campusId: data.campus_id || activeCampus,
      themeId: data.theme_id || 'parchment',
    };
  } catch {
    return null;
  }
}

// ==========================================
// 2. QUAD 2D SCRAPBOOK (SPATIAL CANVAS)
// ==========================================

interface SuspendedKeys {
  ids: Set<string>;
  handles: Set<string>;
  names: Set<string>;
}

async function fetchSuspendedProfileKeys(campusId: string): Promise<SuspendedKeys> {
  const empty: SuspendedKeys = { ids: new Set(), handles: new Set(), names: new Set() };
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, name')
      .eq('campus_id', campusId)
      .eq('account_status', 'suspended');
    if (error || !data) return empty;
    for (const row of data as any[]) {
      if (row.id) empty.ids.add(String(row.id).toLowerCase().trim());
      if (row.username) empty.handles.add(String(row.username).replace(/^@/, '').toLowerCase().trim());
      if (row.name) empty.names.add(String(row.name).toLowerCase().trim());
    }
    return empty;
  } catch {
    return empty;
  }
}

function isAuthorSuspended(
  suspended: SuspendedKeys,
  authorId?: string | null,
  authorHandleOrName?: string | null
): boolean {
  const id = (authorId || '').toLowerCase().trim();
  const handle = (authorHandleOrName || '').replace(/^@/, '').toLowerCase().trim();
  if (id && (suspended.ids.has(id) || suspended.handles.has(id.replace(/^user-/, '')))) return true;
  if (handle && (suspended.handles.has(handle) || suspended.names.has(handle))) return true;
  return false;
}

function mapQuadRowToCanvasItem(d: any): CanvasItem {
  const bm = d?.reactions && typeof d.reactions === 'object' ? d.reactions.__bubbleMeta : null;
  const sm = d?.reactions && typeof d.reactions === 'object' ? d.reactions.__stickerMeta : null;
  const isBubble = d?.type === 'text_bubble';
  const isSticker = d?.type === 'sticker';
  return {
    id: d.id,
    authorId: d.author_id,
    authorName: d.author_name,
    authorAvatar: d.author_avatar,
    type: d.type,
    mediaUri: d.media_uri,
    videoUri: d.video_uri,
    thumbnailUri: d.thumbnail_uri,
    caption: d.caption,
    spot: d.spot,
    x: d.x,
    y: d.y,
    scale: d.scale,
    rotation: d.rotation,
    isPinned: d.is_pinned,
    sparksCount: d.sparks_count || 0,
    reactions: d.reactions,
    stackItems: d.stack_items,
    ...(isBubble
      ? {
        width: bm?.width ?? 210,
        height: bm?.height ?? 75,
        bubbleText: d.caption || bm?.text || '',
        bubbleStyle: bm?.style || 'speech',
        bubbleColor: bm?.color,
        bubbleTextColor: bm?.textColor,
        bubbleFillMode: bm?.fillMode,
        bubbleAlign: bm?.align,
        bubbleFontSize: bm?.fontSize,
      }
      : isSticker
        ? {
          width: sm?.width ?? 130,
          height: sm?.height ?? 130,
          stickerEmoji: sm?.emoji,
        }
        : {}),
  };
}

export async function fetchRemoteQuadSnaps(): Promise<CanvasItem[]> {
  try {
    const campusId = getActiveCampusId();
    const [{ data, error }, suspended] = await Promise.all([
      supabase
        .from('quad_scrapbook_items')
        .select('*')
        .eq('campus_id', campusId)
        .order('created_at', { ascending: false }),
      fetchSuspendedProfileKeys(campusId),
    ]);

    if (error || !data || data.length === 0) return [];

    const filteredRows: any[] = [];
    for (const d of data as any[]) {
      if (d.is_under_review) continue;
      if (d.type !== 'text_bubble' && (isLocalDeviceUri(d.media_uri) || isLocalDeviceUri(d.video_uri))) {
        continue;
      }
      const rawStack = Array.isArray(d.stack_items) ? d.stack_items : null;
      if (rawStack && rawStack.length > 1) {
        const cleanStack = rawStack.filter(
          (s: any) =>
            !isAuthorSuspended(suspended, s.authorId, s.authorName) &&
            !isLocalDeviceUri(s.mediaUri) &&
            !isLocalDeviceUri(s.videoUri)
        );
        if (cleanStack.length === 0) continue;
        if (cleanStack.length === 1) {
          const only = cleanStack[0];
          filteredRows.push({
            ...d,
            id: only.id || d.id,
            type: only.videoUri ? 'reel' : 'polaroid',
            media_uri: only.mediaUri,
            video_uri: only.videoUri,
            thumbnail_uri: only.thumbnailUri,
            caption: only.caption,
            author_id: only.authorId || d.author_id,
            author_name: only.authorName || d.author_name,
            author_avatar: only.authorAvatar || d.author_avatar,
            stack_items: undefined,
          });
        } else if (isAuthorSuspended(suspended, d.author_id, d.author_name)) {
          const lead = cleanStack[0];
          filteredRows.push({
            ...d,
            id: lead.id || d.id,
            media_uri: lead.mediaUri,
            video_uri: lead.videoUri,
            thumbnail_uri: lead.thumbnailUri,
            caption: lead.caption,
            author_id: lead.authorId || d.author_id,
            author_name: lead.authorName || d.author_name,
            author_avatar: lead.authorAvatar || d.author_avatar,
            stack_items: cleanStack,
          });
        } else {
          filteredRows.push({ ...d, stack_items: cleanStack });
        }
      } else if (!isAuthorSuspended(suspended, d.author_id, d.author_name)) {
        filteredRows.push(d);
      }
    }

    if (filteredRows.length === 0) return [];

    // Enrich Scrapbook items (and nested stacks) with live profiles so older posts reflect profile edits
    const liveById = await fetchLiveProfilesById(
      filteredRows.flatMap((d: any) => [
        d.author_id,
        ...(Array.isArray(d.stack_items) ? d.stack_items.map((s: any) => s.authorId) : []),
      ])
    );
    const enrichedRows =
      liveById.size === 0
        ? filteredRows
        : filteredRows.map((d: any) => {
          const p = d.author_id ? liveById.get(String(d.author_id)) : null;
          const nextStack = Array.isArray(d.stack_items)
            ? d.stack_items.map((s: any) => {
              const sp = s.authorId ? liveById.get(String(s.authorId)) : null;
              if (!sp) return s;
              return {
                ...s,
                authorName: sp.name || s.authorName,
                authorAvatar: sp.avatar_uri || s.authorAvatar,
              };
            })
            : d.stack_items;
          return {
            ...d,
            ...(p
              ? {
                author_name: p.name || d.author_name,
                author_avatar: p.avatar_uri || d.author_avatar,
              }
              : {}),
            ...(nextStack ? { stack_items: nextStack } : {}),
          };
        });

    // Background prefetch peer profiles so authors have live avatars with 0ms delay
    const authorIds = Array.from(new Set(enrichedRows.map((d: any) => d.author_id || d.author_name).filter(Boolean)));
    authorIds.forEach((h: any) => {
      fetchRemoteProfile(String(h)).catch(() => { });
    });

    return enrichedRows.map(mapQuadRowToCanvasItem);
  } catch {
    return [];
  }
}

export async function saveRemoteQuadSnap(item: CanvasItem): Promise<void> {
  try {
    if (
      item.type !== 'text_bubble' &&
      (isLocalDeviceUri(item.mediaUri) || isLocalDeviceUri(item.videoUri))
    ) {
      return;
    }
    const campusId = getActiveCampusId();
    const baseReactions = item.reactions || {
      fire: { count: 0, users: [] },
      zap: { count: 0, users: [] },
      coffee: { count: 0, users: [] },
    };
    const reactionsPayload =
      item.type === 'text_bubble'
        ? {
          ...baseReactions,
          __bubbleMeta: {
            text: item.bubbleText || item.caption || '',
            style: item.bubbleStyle || 'speech',
            color: item.bubbleColor,
            textColor: item.bubbleTextColor,
            fillMode: item.bubbleFillMode,
            align: item.bubbleAlign,
            fontSize: item.bubbleFontSize,
            width: item.width,
            height: item.height,
          },
        }
        : item.type === 'sticker'
          ? {
            ...baseReactions,
            __stickerMeta: {
              width: item.width ?? 130,
              height: item.height ?? 130,
              ...(item.stickerEmoji ? { emoji: item.stickerEmoji } : {}),
            },
          }
          : baseReactions;

    await supabase.from('quad_scrapbook_items').upsert(
      {
        id: item.id,
        campus_id: campusId,
        author_id: item.authorId,
        author_name: item.authorName,
        author_avatar: item.authorAvatar,
        type: item.type,
        media_uri: item.mediaUri,
        video_uri: item.videoUri,
        thumbnail_uri: item.thumbnailUri,
        caption: item.type === 'text_bubble' ? item.bubbleText || item.caption || '' : item.caption,
        spot: item.spot,
        x: item.x,
        y: item.y,
        scale: item.scale,
        rotation: item.rotation,
        is_pinned: item.isPinned,
        sparks_count: item.sparksCount || 0,
        reactions: reactionsPayload,
        stack_items: item.stackItems || [],
      },
      { onConflict: 'id' }
    );
  } catch (err) {
    console.warn('Save quad snap error:', err);
  }
}

export async function notifyFriendsOfQuadDrop(item: CanvasItem): Promise<void> {
  try {
    const actorId = (item.authorId || '').trim();
    if (!actorId || actorId.startsWith('user-')) return;
    const campusId = getActiveCampusId();
    const { data: rows } = await supabase
      .from('campus_friends')
      .select('requester_id, addressee_id, status')
      .eq('campus_id', campusId)
      .eq('status', 'accepted')
      .or(`requester_id.eq.${actorId},addressee_id.eq.${actorId}`);

    if (!Array.isArray(rows) || rows.length === 0) return;

    const friendIds = Array.from(
      new Set(
        rows
          .map((r: any) =>
            String(r.requester_id) === actorId ? String(r.addressee_id) : String(r.requester_id)
          )
          .filter((id) => id && id !== actorId && !id.startsWith('user-'))
      )
    );
    if (friendIds.length === 0) return;

    const message =
      item.type === 'text_bubble'
        ? 'left a note on Scrapbook ✍️'
        : item.type === 'reel' || Boolean(item.videoUri)
        ? 'dropped a video on Scrapbook 🎬'
        : 'pinned a new moment on Scrapbook 📌';

    const preview =
      item.type === 'text_bubble'
        ? undefined
        : item.thumbnailUri || item.mediaUri || undefined;

    await Promise.all(
      friendIds.map((friendId) =>
        createCampusNotification({
          deterministicId: `notif_quad_drop_${item.id}_${friendId}`,
          recipientId: friendId,
          actorId,
          actorName: item.authorName,
          actorHandle: (item as any).authorHandle,
          actorAvatar: item.authorAvatar,
          type: 'quad_drop',
          targetId: item.id,
          targetPreviewUri: preview,
          message,
        }).catch(() => {})
      )
    );
  } catch (err) {
    console.warn('notifyFriendsOfQuadDrop error:', err);
  }
}

export async function notifyQuadStackAction(params: {
  action: 'stack' | 'unstack';
  targetAuthorId?: string;
  actorId?: string;
  actorName?: string;
  actorHandle?: string;
  actorAvatar?: string;
  targetCardId: string;
  targetPreviewUri?: string;
}): Promise<void> {
  try {
    const recipientId = (params.targetAuthorId || '').trim();
    const actorId = (params.actorId || '').trim();
    if (!recipientId || !actorId || recipientId === actorId) return;
    if (recipientId.startsWith('user-') || actorId.startsWith('user-')) return;

    const message =
      params.action === 'stack'
        ? 'stacked a memory with your post 📚'
        : 'unstacked a post on Scrapbook';

    await createCampusNotification({
      recipientId,
      actorId,
      actorName: params.actorName,
      actorHandle: params.actorHandle,
      actorAvatar: params.actorAvatar,
      type: 'quad_stack',
      targetId: params.targetCardId,
      targetPreviewUri: params.targetPreviewUri,
      message,
    });
  } catch (err) {
    console.warn('notifyQuadStackAction error:', err);
  }
}

export async function updateRemoteQuadItem(
  id: string,
  updates: {
    x?: number;
    y?: number;
    scale?: number;
    rotation?: string;
    isPinned?: boolean;
    sparksCount?: number;
    stackItems?: any[];
    reactions?: any;
  }
): Promise<void> {
  try {
    const payload: any = {};
    if (updates.x !== undefined) payload.x = updates.x;
    if (updates.y !== undefined) payload.y = updates.y;
    if (updates.scale !== undefined) payload.scale = updates.scale;
    if (updates.rotation !== undefined) payload.rotation = updates.rotation;
    if (updates.isPinned !== undefined) payload.is_pinned = updates.isPinned;
    if (updates.sparksCount !== undefined) payload.sparks_count = updates.sparksCount;
    if (updates.stackItems !== undefined) payload.stack_items = updates.stackItems;
    if (updates.reactions !== undefined) payload.reactions = updates.reactions;

    const campusId = getActiveCampusId();
    await supabase
      .from('quad_scrapbook_items')
      .update(payload)
      .eq('id', id)
      .eq('campus_id', campusId);
  } catch (err) {
    console.warn('Update remote quad item error:', err);
  }
}

/**
 * Toggle a reaction on a Quad Scrapbook item in Supabase (with live broadcast)
 */
export async function toggleQuadPostReaction(
  postId: string,
  emoji: string,
  userHandle: string = 'alexrivera',
  forceAdd: boolean = false
): Promise<any> {
  try {
    const campusId = getActiveCampusId();
    // 1. Fetch current reactions (checking direct row or parent stack within active campus)
    let { data, error } = await supabase
      .from('quad_scrapbook_items')
      .select('id, author_id, author_name, media_uri, thumbnail_uri, reactions, stack_items, sparks_count')
      .eq('id', postId)
      .eq('campus_id', campusId)
      .maybeSingle();

    let parentRowId: string | null = null;
    let isChildOfStack = false;
    let stackItemsArray: any[] = [];
    let targetAuthorId: string | undefined = data?.author_id;
    let targetPreview: string | undefined = data?.thumbnail_uri || data?.media_uri;

    // If not found directly, check if postId exists inside stack_items of any row in this campus
    if (!data) {
      const { data: parentRows } = await supabase
        .from('quad_scrapbook_items')
        .select('id, author_id, media_uri, thumbnail_uri, reactions, stack_items, sparks_count')
        .eq('campus_id', campusId)
        .not('stack_items', 'is', null);

      if (parentRows && parentRows.length > 0) {
        for (const row of parentRows) {
          if (Array.isArray(row.stack_items)) {
            const foundChild = row.stack_items.find((s: any) => s.id === postId);
            if (foundChild) {
              parentRowId = row.id;
              isChildOfStack = true;
              stackItemsArray = [...row.stack_items];
              targetAuthorId = foundChild.authorId || row.author_id;
              targetPreview = foundChild.thumbnailUri || foundChild.mediaUri || row.thumbnail_uri || row.media_uri;
              data = {
                id: postId,
                author_id: targetAuthorId,
                author_name: foundChild.authorName,
                media_uri: foundChild.mediaUri,
                thumbnail_uri: foundChild.thumbnailUri,
                reactions: foundChild.reactions || {},
                stack_items: row.stack_items,
                sparks_count: row.sparks_count,
              };
              break;
            }
          }
        }
      }
    }

    if (error) {
      console.warn('Error fetching quad item reactions:', error);
    }

    const raw = data?.reactions || {};
    const cleanUser = String(userHandle).replace(/^@/, '').toLowerCase().trim();

    const currentEntry = raw[emoji] || { count: 0, users: [] };
    const currentUsers: string[] = Array.isArray(currentEntry.users) ? currentEntry.users : [];
    const hasUser = currentUsers.some(
      (u) => String(u).replace(/^@/, '').toLowerCase().trim() === cleanUser
    );

    let nextUsers: string[];
    let nextCount: number;

    if (hasUser && !forceAdd) {
      // Discord-style toggle: -1 (remove reaction)
      nextUsers = currentUsers.filter(
        (u) => String(u).replace(/^@/, '').toLowerCase().trim() !== cleanUser
      );
      nextCount = Math.max(0, (typeof currentEntry.count === 'number' ? currentEntry.count : 1) - 1);
    } else if (!hasUser) {
      // Toggle on: +1 (add reaction)
      nextUsers = [...currentUsers, cleanUser];
      nextCount = (typeof currentEntry.count === 'number' ? currentEntry.count : 0) + 1;
    } else {
      // User already reacted and forceAdd is true: keep reaction active
      nextUsers = currentUsers;
      nextCount = typeof currentEntry.count === 'number' && currentEntry.count > 0 ? currentEntry.count : 1;
    }

    const updatedReactions = {
      ...raw,
      [emoji]: {
        count: nextCount,
        users: nextUsers,
      },
    };

    const heartCount = emoji === '❤️'
      ? nextCount
      : (typeof updatedReactions['❤️']?.count === 'number' ? updatedReactions['❤️'].count : 0);

    // 2. Persist to database
    if (isChildOfStack && parentRowId) {
      const updatedStack = stackItemsArray.map((s: any) => {
        if (s.id === postId) {
          return {
            ...s,
            reactions: updatedReactions,
          };
        }
        return s;
      });

      await supabase
        .from('quad_scrapbook_items')
        .update({ stack_items: updatedStack })
        .eq('id', parentRowId)
        .eq('campus_id', campusId);
    } else {
      await supabase
        .from('quad_scrapbook_items')
        .update({
          reactions: updatedReactions,
          sparks_count: heartCount,
        })
        .eq('id', postId)
        .eq('campus_id', campusId);
    }

    // 3. Broadcast real-time reaction update strictly to active campus channel via explicit REST httpSend
    supabase.channel(`quad_scrapbook_live_${campusId}`).httpSend('reaction_update', {
      postId,
      reactions: updatedReactions,
      sparksCount: heartCount,
    }).catch(() => { });

    // 4. Notify post author when adding a reaction
    if (!hasUser && targetAuthorId && cleanUser) {
      (async () => {
        try {
          const cachedActor = PEER_PROFILE_CACHE.get(cleanUser);
          let actorId = (cachedActor as any)?.id || `user-${cleanUser}`;
          let actorName = cachedActor?.name || cleanUser;
          let actorAvatar = cachedActor?.avatarUri || '';
          if (!cachedActor) {
            const { data: prof } = await supabase
              .from('profiles')
              .select('id, name, avatar_uri')
              .eq('campus_id', campusId)
              .ilike('username', cleanUser)
              .maybeSingle();
            if (prof) {
              actorId = prof.id || actorId;
              actorName = prof.name || actorName;
              actorAvatar = prof.avatar_uri || actorAvatar;
            }
          }
          if (actorId !== targetAuthorId) {
            let resolvedRecipientId = targetAuthorId;
            if (resolvedRecipientId.startsWith('user-') && data?.author_name) {
              const { data: recProf } = await supabase
                .from('profiles')
                .select('id')
                .eq('campus_id', campusId)
                .ilike('name', String(data.author_name).trim())
                .maybeSingle();
              if (recProf?.id) resolvedRecipientId = recProf.id;
            }
            if (actorId !== resolvedRecipientId) {
              await createCampusNotification({
                recipientId: resolvedRecipientId,
                actorId,
                actorName,
                actorHandle: cleanUser,
                actorAvatar,
                type: 'quad_reaction',
                targetId: postId,
                targetPreviewUri: targetPreview,
                message: emoji === '❤️' ? 'sparked your Scrapbook ❤️' : `reacted ${emoji} to your Scrapbook`,
              });
            }
          }
        } catch { }
      })();
    }

    return updatedReactions;
  } catch (err) {
    console.warn('toggleQuadPostReaction error:', err);
    return null;
  }
}

export async function deleteRemoteQuadItem(id: string, mediaUri?: string): Promise<void> {
  try {
    const campusId = getActiveCampusId();
    await supabase.from('quad_scrapbook_items').delete().eq('id', id).eq('campus_id', campusId);
    if (mediaUri) {
      deleteCachedMedia(mediaUri).catch(() => { });
      if (mediaUri.includes('/sparks-media/')) {
        const match = mediaUri.match(/sparks-media\/(.+)$/);
        if (match && match[1]) {
          supabase.storage.from('sparks-media').remove([decodeURIComponent(match[1])]).catch(() => { });
        }
      }
    }
  } catch (err) {
    console.warn('Delete remote quad item error:', err);
  }
}

function createFreshChannel(baseName: string) {
  const prefix = `realtime:${baseName}`;
  for (const ch of supabase.getChannels()) {
    if (ch.topic === prefix || ch.topic.startsWith(`${prefix}__`)) {
      supabase.removeChannel(ch).catch(() => { });
    }
  }
  const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return supabase.channel(`${baseName}__${uniqueSuffix}`);
}

export function subscribeQuadScrapbook(
  onInsert: (item: CanvasItem) => void,
  onUpdate: (item: Partial<CanvasItem> & { id: string }) => void,
  onDelete: (id: string) => void
) {
  const campusId = getActiveCampusId();
  const channel = createFreshChannel(`quad_scrapbook_live_${campusId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'quad_scrapbook_items', filter: `campus_id=eq.${campusId}` },
      (payload) => {
        if (payload.new && (payload.new as any).id) {
          onInsert(mapQuadRowToCanvasItem(payload.new));
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'quad_scrapbook_items', filter: `campus_id=eq.${campusId}` },
      (payload) => {
        if (payload.new && (payload.new as any).id) {
          onUpdate(mapQuadRowToCanvasItem(payload.new));
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'quad_scrapbook_items', filter: `campus_id=eq.${campusId}` },
      (payload) => {
        if (payload.old && (payload.old as any).id) {
          onDelete((payload.old as any).id);
        }
      }
    )
    .on(
      'broadcast',
      { event: 'reaction_update' },
      ({ payload }) => {
        if (payload && payload.postId && payload.reactions) {
          onUpdate({
            id: payload.postId,
            reactions: payload.reactions,
            sparksCount: payload.sparksCount,
          });
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}









// ==========================================
// 3. PEBBLE DECK & CAMPUS VAULT (24H DROPS)
// ==========================================

export async function fetchRemotePebbleDrops(): Promise<PebbleMoment[]> {
  try {
    const campusId = getActiveCampusId();
    const viewerId =
      (typeof globalThis !== 'undefined'
        ? (globalThis as any).__vaultStore?.getState?.()?.currentUserId
        : undefined) || '';

    const rpcPromise = viewerId
      ? supabase.rpc('fetch_pebble_drops_for_viewer', {
        p_viewer_id: String(viewerId).trim(),
        p_viewer_campus: campusId,
      })
      : Promise.resolve({ data: null, error: { message: 'no_viewer' } } as any);

    const [rpcRes, suspended] = await Promise.all([
      rpcPromise,
      fetchSuspendedProfileKeys(campusId),
    ]);

    let data: any[] | null = !rpcRes.error && Array.isArray(rpcRes.data) ? rpcRes.data : null;
    if (!data) {
      const directRes = await supabase
        .from('pebble_vault_drops')
        .select('*, pebble_stats_and_viewers(*)')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false });
      if (directRes.error || !directRes.data) return [];
      data = directRes.data;
    }

    if (!data || data.length === 0) return [];

    const activeDrops = (data as any[]).filter(
      (d) =>
        !d.is_under_review &&
        !isAuthorSuspended(suspended, d.author_id, d.author_handle) &&
        !isAuthorSuspended(suspended, d.author_id, d.author_name)
    );
    if (activeDrops.length === 0) return [];

    const dropIds = activeDrops.map((d: any) => d.id).filter(Boolean);
    const [liveById, tagsRes] = await Promise.all([
      fetchLiveProfilesById(activeDrops.map((d: any) => d.author_id)),
      dropIds.length > 0
        ? supabase
            .from('pebble_vault_drops')
            .select('id, tagged_friends, clip_style')
            .in('id', dropIds)
        : Promise.resolve({ data: null, error: null } as any),
    ]);
    const tagsByDropId = new Map<string, { tagged_friends: any; clip_style: any }>();
    if (!tagsRes?.error && Array.isArray(tagsRes?.data)) {
      for (const row of tagsRes.data) {
        if (row?.id) {
          tagsByDropId.set(String(row.id), {
            tagged_friends: row.tagged_friends,
            clip_style: row.clip_style,
          });
        }
      }
    }
    const syncedDrops = activeDrops.map((d: any) => {
      const p = d.author_id ? liveById.get(String(d.author_id)) : null;
      const t = d.id ? tagsByDropId.get(String(d.id)) : null;
      return {
        ...d,
        ...(p
          ? {
              author_name: p.name || d.author_name,
              author_handle: p.username || d.author_handle,
              author_avatar: p.avatar_uri || d.author_avatar,
              author_class: p.department || d.author_class,
            }
          : {}),
        ...(t
          ? {
              tagged_friends:
                Array.isArray(t.tagged_friends) && t.tagged_friends.length > 0
                  ? t.tagged_friends
                  : d.tagged_friends,
              clip_style: t.clip_style || d.clip_style,
            }
          : {}),
      };
    });

    // Background prefetch peer profiles so author pills open instantly with 0ms delay & 0 flash
    syncedDrops.forEach((d: any) => {
      const h = d.author_handle || d.author_id;
      if (h) fetchRemoteProfile(String(h), d.campus_id).catch(() => { });
    });

    return syncedDrops.filter(
      (d: any) => !isLocalDeviceUri(d.media_uri) && !isLocalDeviceUri(d.video_uri)
    ).map((d: any) => {
      const stats = d.pebble_stats_and_viewers || {};
      const viewsCount = typeof d.views_count === 'number' ? d.views_count : (stats.views_count || 0);
      const rawStatsReactions = d.reactions || stats.reactions || { flame: 0, sparkle: 0, laugh: 0, bolt: 0 };
      const colTags = Array.isArray(d.tagged_friends) && d.tagged_friends.length > 0 ? d.tagged_friends : null;
      const taggedFriendsRaw = colTags || (Array.isArray(rawStatsReactions?._with) ? rawStatsReactions._with : null);
      const taggedFriends = taggedFriendsRaw
        ? taggedFriendsRaw.filter((t: any) => t && (t.id || t.handle))
        : undefined;
      const rawClipStyle = d.clip_style || rawStatsReactions?._clip;
      const clipStyle =
        rawClipStyle === 'flower' ||
        rawClipStyle === 'neko' ||
        rawClipStyle === 'heart' ||
        rawClipStyle === 'star'
          ? rawClipStyle
          : undefined;
      const reactions = (
        rawStatsReactions && typeof rawStatsReactions === 'object'
          ? Object.fromEntries(
              Object.entries(rawStatsReactions).filter(([k]) => k !== '_with' && k !== '_clip')
            )
          : { flame: 0, sparkle: 0, laugh: 0, bolt: 0 }
      ) as Record<string, number | undefined>;
      const viewers = d.viewers || stats.viewers || [];
      const isOwn = isCurrentUser(d);
      const createdAtMs = d.created_at ? new Date(d.created_at).getTime() : Date.now();
      const isVid =
        d.media_type === 'video' ||
        Boolean(d.video_uri) ||
        Boolean(d.media_uri && d.media_uri.toLowerCase().endsWith('.mp4'));
      const videoUri = isVid ? (d.video_uri || d.media_uri) : undefined;
      const validThumb = d.thumbnail_uri && !isVideoUrl(d.thumbnail_uri) ? d.thumbnail_uri : undefined;
      return {
        id: d.id,
        authorId: d.author_id,
        authorName: d.author_name || 'Student',
        authorHandle: d.author_handle || '@student',
        authorAvatar: d.author_avatar || '',
        authorClass: d.author_class,
        imageUri: d.media_uri || '',
        thumbnailUri: validThumb,
        videoUri: videoUri,
        mediaType: isVid ? 'video' : 'photo',
        audience: d.audience === 'friends' ? 'friends' : 'campus',
        campusId: d.campus_id,
        duration: d.duration || (isVid ? 15 : undefined),
        caption: d.caption,
        location: d.location || 'Campus',
        timeAgo: formatTimeAgo(createdAtMs),
        createdAt: createdAtMs,
        sparksCount: 0,
        viewsCount,
        reactions,
        viewers,
        taggedFriends: taggedFriends && taggedFriends.length > 0 ? taggedFriends : undefined,
        clipStyle,
        isUserPinned: isOwn,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Fetch all drops created by a specific user from Supabase (both active & expired)
 * for permanent display in their own Campus Diary / Stamp Book by exact calendar date.
 * Exclusively queries pebble_vault_drops (Daily Pebble drops only), keeping Quad Scrapbook pins isolated.
 */
export async function fetchUserArchiveDrops(targetHandleOrId?: string): Promise<PebbleMoment[]> {
  try {
    const isTargetCurrent =
      !targetHandleOrId ||
      targetHandleOrId === 'user-current' ||
      isCurrentUser(targetHandleOrId);

    const campusId = getActiveCampusId();
    // Fetch all drops from pebble_vault_drops (Daily Pebble streak & stamp drops) in active campus
    const { data: pebbleData, error: pErr } = await supabase
      .from('pebble_vault_drops')
      .select('*, pebble_stats_and_viewers(*)')
      .eq('campus_id', campusId)
      .order('created_at', { ascending: false });

    if (pErr) {
      console.warn('Error fetching pebble archive drops:', pErr);
    }

    const results: PebbleMoment[] = [];
    const seenIds = new Set<string>();

    const matchesFilter = (item: any): boolean => {
      if (isTargetCurrent) {
        return (
          isCurrentUser(item) ||
          isCurrentUser(item.author_id) ||
          isCurrentUser(item.author_handle)
        );
      }
      const cleanTarget = (targetHandleOrId || '').replace(/^@/, '').toLowerCase().trim();
      const cleanHandle = String(item.author_handle || '').replace(/^@/, '').toLowerCase().trim();
      const cleanId = String(item.author_id || '').toLowerCase().trim();
      const cleanName = String(item.author_name || '').toLowerCase().trim();
      return cleanHandle === cleanTarget || cleanId === cleanTarget || cleanName === cleanTarget;
    };

    if (pebbleData && pebbleData.length > 0) {
      pebbleData.filter(matchesFilter).forEach((d: any) => {
        if (seenIds.has(d.id)) return;
        seenIds.add(d.id);

        const stats = d.pebble_stats_and_viewers || {};
        const createdAtMs = d.created_at ? new Date(d.created_at).getTime() : Date.now();
        const isVid =
          d.media_type === 'video' ||
          Boolean(d.video_uri) ||
          isVideoUrl(d.media_uri) ||
          isVideoUrl(d.video_uri);
        const videoUri = isVid ? (d.video_uri || d.media_uri) : undefined;
        const validThumb = d.thumbnail_uri && !isVideoUrl(d.thumbnail_uri) ? d.thumbnail_uri : undefined;

        results.push({
          id: d.id,
          authorId: d.author_id,
          authorName: d.author_name || 'Student',
          authorHandle: d.author_handle || '@student',
          authorAvatar: d.author_avatar || '',
          authorClass: d.author_class,
          imageUri: d.media_uri || '',
          thumbnailUri: validThumb,
          videoUri: videoUri,
          mediaType: isVid ? 'video' : 'photo',
          duration: d.duration || (isVid ? 15 : undefined),
          caption: d.caption,
          location: d.location || 'Campus Quad',
          timeAgo: formatTimeAgo(createdAtMs),
          createdAt: createdAtMs,
          sparksCount: stats.views_count ? Math.round(stats.views_count * 1.5) : 0,
          viewsCount: stats.views_count || 0,
          reactions: stats.reactions || { flame: 0, sparkle: 0, laugh: 0, bolt: 0 },
          viewers: stats.viewers || [],
          isUserPinned: isTargetCurrent && isCurrentUser(d),
        });
      });
    }

    // Sort chronologically newest first
    results.sort((a, b) => b.createdAt - a.createdAt);
    return results;
  } catch (err) {
    console.warn('fetchUserArchiveDrops error:', err);
    return [];
  }
}

export interface UserRealStats {
  streakCount: number;
  hasDroppedToday: boolean;
  campusReach: number;
  reactionsCount: number;
  dropsCount: number;
  snapsCount: number;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function countReactionsMap(rawReactions: any): number {
  if (!rawReactions || typeof rawReactions !== 'object') return 0;
  let total = 0;
  for (const val of Object.values(rawReactions)) {
    if (typeof val === 'number') {
      total += Math.max(0, val);
    } else if (val && typeof val === 'object' && typeof (val as any).count === 'number') {
      total += Math.max(0, (val as any).count);
    }
  }
  return total;
}

/**
 * Computes real-time profile stats (Day Streak, Campus Reach, Reactions)
 * from Supabase pebble_vault_drops, pebble_stats_and_viewers, and quad_scrapbook_items.
 */
export async function fetchUserRealStats(
  identifiers: { id?: string; username?: string; name?: string },
  isOwner: boolean
): Promise<UserRealStats | null> {
  try {
    const cleanId = (identifiers.id || '').replace(/^@/, '').toLowerCase().trim();
    const cleanUser = (identifiers.username || '').replace(/^@/, '').toLowerCase().trim();
    const cleanName = (identifiers.name || '').toLowerCase().trim();

    const matchesAccount = (row: any): boolean => {
      if (isOwner) {
        return (
          isCurrentUser(row) ||
          isCurrentUser(row.author_id) ||
          isCurrentUser(row.author_handle)
        );
      }
      const rId = String(row.author_id || '').replace(/^@/, '').toLowerCase().trim();
      const rHandle = String(row.author_handle || '').replace(/^@/, '').toLowerCase().trim();
      const rName = String(row.author_name || '').toLowerCase().trim();

      // Strict Alex/Baby vs Nana isolation
      const isTargetAlex =
        cleanId === 'user-alex' ||
        cleanUser === 'alexrivera' ||
        cleanUser === 'alex.rivera' ||
        cleanUser === 'ilovbigguys';
      const isTargetNana =
        cleanId === 'user-nana' ||
        cleanUser === 'nana' ||
        cleanUser === 'nana.kim';

      if (isTargetAlex) {
        if (rId === 'user-nana' || rHandle === 'nana' || rHandle === 'nana.kim') return false;
        return (
          rId === 'user-alex' ||
          rHandle === 'alexrivera' ||
          rHandle === 'alex.rivera' ||
          rHandle === 'ilovbigguys' ||
          (cleanName !== '' && rName === cleanName)
        );
      }
      if (isTargetNana) {
        if (rId === 'user-alex' || rHandle === 'alexrivera' || rHandle === 'ilovbigguys') return false;
        return (
          rId === 'user-nana' ||
          rHandle === 'nana' ||
          rHandle === 'nana.kim' ||
          (cleanName !== '' && rName === cleanName)
        );
      }

      if (cleanId && rId && rId === cleanId) return true;
      if (cleanUser && (rHandle === cleanUser || rId === cleanUser || rId === `user-${cleanUser}`)) return true;
      if (cleanName && rName && rName === cleanName) return true;
      return false;
    };

    // Cross-campus safe aggregate stats via SECURITY DEFINER RPC (works for friends across campuses)
    if (!isOwner) {
      try {
        const { data: rpcStats, error: rpcErr } = await supabase.rpc('get_user_real_stats', {
          p_author_id: cleanId || null,
          p_username: cleanUser || null,
        });
        const row = Array.isArray(rpcStats) ? rpcStats[0] : rpcStats;
        if (!rpcErr && row && typeof row.drops_count === 'number') {
          return {
            streakCount: Number(row.streak_count || 0),
            hasDroppedToday: Boolean(row.has_dropped_today),
            campusReach: Number(row.campus_reach || 0),
            reactionsCount: Number(row.reactions_count || 0),
            dropsCount: Number(row.drops_count || 0),
            snapsCount: Number(row.snaps_count || 0),
          };
        }
      } catch {}
    }

    const campusId = getActiveCampusId();
    const [{ data: pebbleRows }, { data: quadRows }] = await Promise.all([
      supabase
        .from('pebble_vault_drops')
        .select('id, author_id, author_handle, author_name, created_at, pebble_stats_and_viewers(views_count, reactions, viewers)')
        .eq('campus_id', campusId)
        .order('created_at', { ascending: false }),
      supabase
        .from('quad_scrapbook_items')
        .select('id, author_id, author_name, sparks_count, reactions')
        .eq('campus_id', campusId),
    ]);

    const userPebbles = (pebbleRows || []).filter(matchesAccount);
    const userQuads = (quadRows || []).filter(matchesAccount);

    // 1. Day Streak & hasDroppedToday from actual Pebble drop dates
    const dropDateKeys = new Set<string>();
    let campusReach = 0;
    let reactionsCount = 0;

    userPebbles.forEach((d: any) => {
      if (d.created_at) {
        const dt = new Date(d.created_at);
        if (!isNaN(dt.getTime())) {
          dropDateKeys.add(toLocalDateKey(dt));
        }
      }
      const stats = d.pebble_stats_and_viewers || {};
      const viewerCount = Array.isArray(stats.viewers) ? stats.viewers.length : 0;
      const views = typeof stats.views_count === 'number' ? stats.views_count : 0;
      campusReach += Math.max(views, viewerCount);
      reactionsCount += countReactionsMap(stats.reactions);
    });

    // 2. Add reactions & sparks from Quad Scrapbook posts
    userQuads.forEach((q: any) => {
      const quadReactions = countReactionsMap(q.reactions);
      const quadSparks = typeof q.sparks_count === 'number' ? Math.max(0, q.sparks_count) : 0;
      reactionsCount += Math.max(quadReactions, quadSparks);
    });

    // Calculate consecutive day streak ending today or yesterday
    const today = new Date();
    const todayKey = toLocalDateKey(today);
    const hasDroppedToday = dropDateKeys.has(todayKey);

    let streakCount = 0;
    const cursor = new Date(today);
    if (!hasDroppedToday) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (dropDateKeys.has(toLocalDateKey(cursor))) {
      streakCount++;
      cursor.setDate(cursor.getDate() - 1);
    }

    return {
      streakCount,
      hasDroppedToday,
      campusReach,
      reactionsCount,
      dropsCount: userPebbles.length,
      snapsCount: userQuads.length,
    };
  } catch (err) {
    console.warn('fetchUserRealStats error:', err);
    return null;
  }
}

// ==========================================
// 2B. PROFILE PINNED DESK PHOTOS (4-SLOT INDEPENDENT SHOWCASE)
// ==========================================

export interface ProfilePinnedPhotoRow {
  id: string;
  userId: string;
  imageUri: string;
  aspectRatio: number;
  rotation: string;
  caption?: string;
  sortOrder: number;
}

export async function fetchProfilePinnedPhotos(
  identifiers: { id?: string; username?: string }
): Promise<ProfilePinnedPhotoRow[]> {
  try {
    const cleanId = (identifiers.id || '').trim().toLowerCase();
    const cleanUser = (identifiers.username || '').replace(/^@/, '').trim().toLowerCase();
    const candidateIds = new Set<string>();
    if (cleanId) {
      candidateIds.add(cleanId);
      if (cleanId === 'user-alex' || cleanId === 'alexrivera') {
        candidateIds.add('user-alex');
        candidateIds.add('alexrivera');
        candidateIds.add('ilovbigguys');
      } else if (cleanId === 'user-nana' || cleanId === 'nana') {
        candidateIds.add('user-nana');
        candidateIds.add('nana');
      }
    } else if (cleanUser) {
      candidateIds.add(cleanUser);
      candidateIds.add(`user-${cleanUser}`);
      if (cleanUser === 'alexrivera' || cleanUser === 'ilovbigguys') {
        candidateIds.add('user-alex');
        candidateIds.add('alexrivera');
        candidateIds.add('ilovbigguys');
      } else if (cleanUser === 'nana' || cleanUser === 'nana.kim') {
        candidateIds.add('user-nana');
        candidateIds.add('nana');
      }
    }

    const campusId = getActiveCampusId();
    if (!cleanId && cleanUser) {
      const { data: profMatch } = await supabase
        .from('profiles')
        .select('id')
        .eq('campus_id', campusId)
        .ilike('username', cleanUser)
        .maybeSingle();
      if (profMatch?.id) {
        candidateIds.add(String(profMatch.id).toLowerCase());
        candidateIds.add(String(profMatch.id));
      } else {
        try {
          const { data: rpcRows } = await supabase.rpc('lookup_profile_by_qr', {
            p_identifier: cleanUser,
            p_campus_id: null,
          });
          const match = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
          if (match?.id) {
            candidateIds.add(String(match.id).toLowerCase());
            candidateIds.add(String(match.id));
          }
        } catch { }
      }
    }

    const keys = Array.from(candidateIds).filter(Boolean);
    if (keys.length === 0) return [];

    let { data, error } = await supabase
      .from('profile_pinned_photos')
      .select('*')
      .in('user_id', keys)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(4);

    if (error || !data || data.length === 0) {
      try {
        const { data: rpcPhotos } = await supabase.rpc('lookup_peer_pinned_photos', {
          p_user_ids: keys,
        });
        if (Array.isArray(rpcPhotos) && rpcPhotos.length > 0) {
          data = rpcPhotos;
          error = null;
        }
      } catch { }
    }

    if (error || !data) return [];

    return data.map((d: any) => ({
      id: d.id,
      userId: d.user_id,
      imageUri: d.image_uri,
      aspectRatio: typeof d.aspect_ratio === 'number' ? d.aspect_ratio : 0.75,
      rotation: d.rotation || '-1.5deg',
      caption: d.caption || '',
      sortOrder: typeof d.sort_order === 'number' ? d.sort_order : 0,
    }));
  } catch (err) {
    console.warn('fetchProfilePinnedPhotos error:', err);
    return [];
  }
}

export async function saveProfilePinnedPhoto(
  userId: string,
  photo: { id: string; imageUri: string; aspectRatio: number; rotation: string; caption?: string; sortOrder?: number }
): Promise<string> {
  try {
    let finalUri = photo.imageUri;
    if (finalUri && !finalUri.startsWith('http')) {
      const uploaded = await uploadMediaToSupabase(finalUri, 'pinned-desk');
      if (uploaded) finalUri = uploaded;
    }

    const campusId = getActiveCampusId();
    await supabase.from('profile_pinned_photos').upsert({
      id: photo.id,
      campus_id: campusId,
      user_id: userId,
      image_uri: finalUri,
      aspect_ratio: photo.aspectRatio,
      rotation: photo.rotation,
      caption: photo.caption || '',
      sort_order: photo.sortOrder ?? 0,
    });
    return finalUri;
  } catch (err) {
    console.warn('saveProfilePinnedPhoto error:', err);
    return photo.imageUri;
  }
}

export async function updateProfilePinnedPhotoOrder(
  orderedPhotos: Array<{ id: string; sortOrder: number }>
): Promise<void> {
  try {
    const campusId = getActiveCampusId();
    await Promise.all(
      orderedPhotos.map((p) =>
        supabase
          .from('profile_pinned_photos')
          .update({ sort_order: p.sortOrder })
          .eq('id', p.id)
          .eq('campus_id', campusId)
      )
    );
  } catch (err) {
    console.warn('updateProfilePinnedPhotoOrder error:', err);
  }
}

export async function deleteProfilePinnedPhoto(id: string): Promise<void> {
  try {
    const campusId = getActiveCampusId();
    await supabase
      .from('profile_pinned_photos')
      .delete()
      .eq('id', id)
      .eq('campus_id', campusId);
  } catch (err) {
    console.warn('deleteProfilePinnedPhoto error:', err);
  }
}

export async function saveRemotePebbleDrop(drop: PebbleMoment): Promise<void> {
  try {
    if (isLocalDeviceUri(drop.imageUri) || isLocalDeviceUri(drop.videoUri)) {
      return;
    }
    const isVid =
      drop.mediaType === 'video' ||
      Boolean(drop.videoUri) ||
      Boolean(drop.imageUri && drop.imageUri.toLowerCase().endsWith('.mp4'));
    const resolvedAuthorId = drop.authorId || drop.authorHandle || 'user-alex';
    const campusId = getActiveCampusId();

    const baseDropPayload = {
      id: drop.id,
      campus_id: campusId,
      author_id: resolvedAuthorId,
      author_name: drop.authorName,
      author_handle: drop.authorHandle,
      author_avatar: drop.authorAvatar,
      author_class: drop.authorClass,
      media_uri: drop.imageUri,
      thumbnail_uri: drop.thumbnailUri || null,
      video_uri: drop.videoUri || (isVid ? drop.imageUri : null),
      media_type: isVid ? 'video' : 'photo',
      caption: drop.caption,
      location: drop.location,
      duration: drop.duration || 15,
    };

    const cleanTags = Array.isArray(drop.taggedFriends)
      ? drop.taggedFriends
        .filter((t) => t && (t.id || t.handle))
        .slice(0, 3)
        .map((t) => ({
          id: String(t.id || ''),
          name: String(t.name || t.handle || 'Friend'),
          handle: String(t.handle || '').replace(/^@+/, ''),
          avatar: String(t.avatar || ''),
          department: t.department ? String(t.department) : undefined,
        }))
      : [];

    const { error: dropErr } = await supabase.from('pebble_vault_drops').upsert(
      {
        ...baseDropPayload,
        audience: drop.audience || 'campus',
        ...(cleanTags.length > 0
          ? { tagged_friends: cleanTags, clip_style: drop.clipStyle || 'flower' }
          : {}),
      },
      { onConflict: 'id' }
    );
    if (dropErr) {
      const msg = String(dropErr.message || '').toLowerCase();
      if (msg.includes('tagged_friends') || msg.includes('clip_style')) {
        const { error: retryErr } = await supabase.from('pebble_vault_drops').upsert(
          { ...baseDropPayload, audience: drop.audience || 'campus' },
          { onConflict: 'id' }
        );
        if (retryErr && String(retryErr.message || '').toLowerCase().includes('audience')) {
          await supabase.from('pebble_vault_drops').upsert(baseDropPayload, { onConflict: 'id' });
        }
      } else if (msg.includes('audience')) {
        await supabase.from('pebble_vault_drops').upsert(baseDropPayload, { onConflict: 'id' });
      }
    }

    // Also store _with / _clip inside stats.reactions as zero-migration fallback
    const statsReactionsPayload: Record<string, any> = {
      ...(drop.reactions || { flame: 0, sparkle: 0, laugh: 0, bolt: 0 }),
    };
    if (cleanTags.length > 0) {
      statsReactionsPayload._with = cleanTags;
      statsReactionsPayload._clip = drop.clipStyle || 'flower';
    }

    await supabase.from('pebble_stats_and_viewers').upsert(
      {
        drop_id: drop.id,
        views_count: drop.viewsCount || 0,
        reactions: statsReactionsPayload,
        viewers: drop.viewers || [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'drop_id' }
    );

    // Notify tagged friends first ("tagged you in a Pebble ✨") + accepted friends (deduplicated)
    (async () => {
      try {
        const notifiedIds = new Set<string>();
        const previewUri = drop.thumbnailUri || (!isVid ? drop.imageUri : undefined);

        for (const tag of cleanTags) {
          const tagId = String(tag.id || '').trim();
          if (!tagId || tagId === resolvedAuthorId || notifiedIds.has(tagId)) continue;
          notifiedIds.add(tagId);
          await createCampusNotification({
            deterministicId: `notif_friend_drop_${drop.id}_${tagId}`,
            recipientId: tagId,
            actorId: resolvedAuthorId,
            actorName: drop.authorName,
            actorHandle: drop.authorHandle,
            actorAvatar: drop.authorAvatar,
            type: 'friend_drop',
            targetId: drop.id,
            targetPreviewUri: previewUri,
            message: 'tagged you in a Pebble ✨',
          });
        }

        const myHandleLower = (drop.authorHandle || '').replace(/^@/, '').toLowerCase().trim();

        // Notify any exact @username mentioned in the Pebble caption (does NOT add a bookmark clip)
        const captionMentions = (drop.caption || '').match(/@([a-zA-Z0-9._-]{2,32})/g) || [];
        const seenCaptionMentions = new Set<string>();
        for (const rawMention of captionMentions) {
          const mh = rawMention.replace(/^@+/, '').toLowerCase();
          if (!mh || mh === myHandleLower || seenCaptionMentions.has(mh)) continue;
          seenCaptionMentions.add(mh);
          let mentionedId = '';
          try {
            const { data: localProf } = await supabase
              .from('profiles')
              .select('id')
              .eq('campus_id', campusId)
              .ilike('username', mh)
              .maybeSingle();
            if (localProf?.id) mentionedId = String(localProf.id);
          } catch { }
          if (!mentionedId) {
            try {
              const { data: rpcRows } = await supabase.rpc('lookup_profile_by_qr', {
                p_identifier: mh,
                p_campus_id: null,
              });
              const match = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
              if (match?.id) mentionedId = String(match.id);
            } catch { }
          }
          if (!mentionedId || mentionedId === resolvedAuthorId || notifiedIds.has(mentionedId)) continue;
          notifiedIds.add(mentionedId);
          await createCampusNotification({
            deterministicId: `notif_friend_drop_${drop.id}_${mentionedId}`,
            recipientId: mentionedId,
            actorId: resolvedAuthorId,
            actorName: drop.authorName,
            actorHandle: drop.authorHandle,
            actorAvatar: drop.authorAvatar,
            type: 'friend_drop',
            targetId: drop.id,
            targetPreviewUri: previewUri,
            message: 'mentioned you in a Pebble ✨',
          });
        }

        const friends = await fetchCampusFriendships(resolvedAuthorId, drop.authorHandle);
        const meLower = resolvedAuthorId.toLowerCase().trim();
        for (const f of friends) {
          if (f.status !== 'accepted') continue;
          const reqId = (f.requesterId || '').toLowerCase().trim();
          const reqH = (f.requesterHandle || '').replace(/^@/, '').toLowerCase().trim();
          const isMeReq = (meLower && reqId === meLower) || (myHandleLower && reqH === myHandleLower);
          const friendId = isMeReq ? f.addresseeId : f.requesterId;
          if (!friendId || friendId === resolvedAuthorId || notifiedIds.has(friendId)) continue;
          notifiedIds.add(friendId);
          await createCampusNotification({
            deterministicId: `notif_friend_drop_${drop.id}_${friendId}`,
            recipientId: friendId,
            actorId: resolvedAuthorId,
            actorName: drop.authorName,
            actorHandle: drop.authorHandle,
            actorAvatar: drop.authorAvatar,
            type: 'friend_drop',
            targetId: drop.id,
            targetPreviewUri: previewUri,
            message: drop.audience === 'friends' ? 'dropped a Friends-only Pebble ✨' : 'dropped a new Pebble ✨',
          });
          if (notifiedIds.size >= 25) break;
        }
      } catch { }
    })();
  } catch (err) {
    console.warn('Save pebble drop error:', err);
  }
}

export async function updateRemoteProfileDrops(
  profileId: string,
  updates: { name?: string; username?: string; avatarUri?: string }
): Promise<void> {
  try {
    const payloadPebble: any = {};
    if (updates.name) payloadPebble.author_name = updates.name;
    if (updates.username) payloadPebble.author_handle = updates.username;
    if (updates.avatarUri) payloadPebble.author_avatar = updates.avatarUri;

    const conditions = [`author_id.eq.${profileId}`];
    if (profileId === 'user-alex') {
      conditions.push('author_id.eq.alexrivera', 'author_handle.eq.alexrivera', 'author_handle.eq.@alexrivera');
    } else if (profileId === 'user-nana') {
      conditions.push('author_id.eq.nana', 'author_handle.eq.nana', 'author_handle.eq.@nana');
    }

    const campusId = getActiveCampusId();
    if (Object.keys(payloadPebble).length > 0) {
      await supabase
        .from('pebble_vault_drops')
        .update(payloadPebble)
        .eq('campus_id', campusId)
        .or(conditions.join(','));
    }

    const payloadQuad: any = {};
    if (updates.name) payloadQuad.author_name = updates.name;
    if (updates.avatarUri) payloadQuad.author_avatar = updates.avatarUri;

    const quadConditions = [`author_id.eq.${profileId}`];
    if (profileId === 'user-alex') {
      quadConditions.push('author_id.eq.alexrivera', 'author_name.eq.Alex Rivera');
    } else if (profileId === 'user-nana') {
      quadConditions.push('author_id.eq.nana', 'author_name.eq.Nana Kim');
    }

    if (Object.keys(payloadQuad).length > 0) {
      await supabase
        .from('quad_scrapbook_items')
        .update(payloadQuad)
        .eq('campus_id', campusId)
        .or(quadConditions.join(','));
    }

    // Keep Pebble comments and Crew friendships in sync when name/username/avatar change
    const cleanHandle = updates.username
      ? updates.username.replace(/^@/, '').trim().toLowerCase()
      : undefined;
    if (profileId && !profileId.startsWith('user-')) {
      const payloadComment: any = {};
      if (updates.name) payloadComment.author_name = updates.name;
      if (cleanHandle) payloadComment.author_handle = `@${cleanHandle}`;
      if (updates.avatarUri) payloadComment.author_avatar = updates.avatarUri;
      if (Object.keys(payloadComment).length > 0) {
        await supabase
          .from('pebble_comments')
          .update(payloadComment)
          .eq('author_id', profileId);
      }

      const payloadReq: any = {};
      if (updates.name) payloadReq.requester_name = updates.name;
      if (cleanHandle) payloadReq.requester_handle = cleanHandle;
      if (updates.avatarUri) payloadReq.requester_avatar = updates.avatarUri;
      if (Object.keys(payloadReq).length > 0) {
        await supabase
          .from('campus_friends')
          .update(payloadReq)
          .eq('requester_id', profileId);
      }

      const payloadAddr: any = {};
      if (updates.name) payloadAddr.addressee_name = updates.name;
      if (cleanHandle) payloadAddr.addressee_handle = cleanHandle;
      if (updates.avatarUri) payloadAddr.addressee_avatar = updates.avatarUri;
      if (Object.keys(payloadAddr).length > 0) {
        await supabase
          .from('campus_friends')
          .update(payloadAddr)
          .eq('addressee_id', profileId);
      }

      const payloadNotif: any = {};
      if (updates.name) payloadNotif.actor_name = updates.name;
      if (cleanHandle) payloadNotif.actor_handle = cleanHandle;
      if (updates.avatarUri) payloadNotif.actor_avatar = updates.avatarUri;
      if (Object.keys(payloadNotif).length > 0) {
        try {
          await supabase
            .from('campus_notifications')
            .update(payloadNotif)
            .eq('actor_id', profileId);
        } catch { }
      }
    }
  } catch (err) {
    console.warn('Update remote profile drops error:', err);
  }
}

/**
 * Permanently delete a pebble drop from Supabase database and storage
 */
export async function deleteRemotePebbleDrop(id: string, mediaUri?: string): Promise<void> {
  try {
    if (mediaUri) {
      deleteCachedMedia(mediaUri).catch(() => { });
    }
    const campusId = getActiveCampusId();
    await supabase.from('pebble_stats_and_viewers').delete().eq('drop_id', id);
    const { error } = await supabase
      .from('pebble_vault_drops')
      .delete()
      .eq('id', id)
      .eq('campus_id', campusId);
    if (error) {
      console.warn('Error deleting remote pebble drop:', error);
    }
    // Clean up media file from sparks-media storage if hosted on Supabase CDN
    if (mediaUri && mediaUri.includes('/sparks-media/')) {
      const match = mediaUri.match(/sparks-media\/(.+)$/);
      if (match && match[1]) {
        await supabase.storage.from('sparks-media').remove([decodeURIComponent(match[1])]);
      }
    }
  } catch (err) {
    console.warn('deleteRemotePebbleDrop error:', err);
  }
}

// Record a new viewer on an author's post
export async function recordDropViewer(
  dropId: string,
  viewer: { id: string; name: string; handle: string; avatar: string; reaction?: string }
): Promise<void> {
  try {
    const campusId = getActiveCampusId();
    // Look up existing drop (supports same-campus and cross-campus friends via RLS)
    const { data: dropRow } = await supabase
      .from('pebble_vault_drops')
      .select('id, author_id, author_handle, thumbnail_uri, media_uri')
      .eq('id', dropId)
      .maybeSingle();

    if (!dropRow && dropId.startsWith('mock-')) {
      await supabase.from('pebble_vault_drops').insert({
        id: dropId,
        campus_id: campusId,
        author_name: 'Campus Student',
        author_handle: '@student',
        caption: 'Campus moment',
      });
    }

    // Cross-campus safe RPC (preserves any existing reaction on the viewer row)
    try {
      const { error: rpcErr } = await supabase.rpc('record_pebble_viewer', {
        p_drop_id: dropId,
        p_viewer: viewer,
      });
      if (!rpcErr) return;
    } catch { }

    const { data: currentStats } = await supabase
      .from('pebble_stats_and_viewers')
      .select('*')
      .eq('drop_id', dropId)
      .maybeSingle();

    const existingViewers: any[] = currentStats?.viewers || [];
    const cleanHandle = String(viewer.handle || '').replace(/^@/, '').toLowerCase();
    const existingMatch = existingViewers.find(
      (v) =>
        v.id === viewer.id ||
        (cleanHandle && String(v.handle || '').replace(/^@/, '').toLowerCase() === cleanHandle)
    );
    const filtered = existingViewers.filter(
      (v) =>
        v.id !== viewer.id &&
        !(cleanHandle && String(v.handle || '').replace(/^@/, '').toLowerCase() === cleanHandle)
    );
    const updatedViewers = [
      {
        ...viewer,
        ...(existingMatch?.reaction ? { reaction: existingMatch.reaction } : {}),
        viewedAt: Date.now(),
        timeAgo: 'just now',
      },
      ...filtered,
    ];

    await supabase.from('pebble_stats_and_viewers').upsert({
      drop_id: dropId,
      views_count: Math.max(currentStats?.views_count || 1, updatedViewers.length),
      reactions: currentStats?.reactions || {},
      viewers: updatedViewers,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Record viewer error:', err);
  }
}

// Record a reaction on an author's drop (Instagram-grade: 1 reaction per user, toggle off or switch)
export async function recordDropReaction(
  dropId: string,
  emoji: string,
  user: { id: string; name: string; handle: string; avatar: string }
): Promise<void> {
  try {
    const campusId = getActiveCampusId();
    // Look up existing drop (supports same-campus and cross-campus friends via RLS)
    const { data: dropRow } = await supabase
      .from('pebble_vault_drops')
      .select('id, author_id, author_handle, thumbnail_uri, media_uri')
      .eq('id', dropId)
      .maybeSingle();

    if (!dropRow && dropId.startsWith('mock-')) {
      await supabase.from('pebble_vault_drops').insert({
        id: dropId,
        campus_id: campusId,
        author_name: 'Campus Student',
        author_handle: '@student',
        caption: 'Campus moment',
      });
    }

    const cleanHandle = String(user.handle).replace(/^@/, '').toLowerCase();
    let prevReaction: string | undefined;
    let handledByRpc = false;

    try {
      const { data: rpcPrev, error: rpcErr } = await supabase.rpc('record_pebble_reaction', {
        p_drop_id: dropId,
        p_emoji: emoji,
        p_user: { ...user, handle: `@${cleanHandle}` },
      });
      if (!rpcErr) {
        handledByRpc = true;
        prevReaction = typeof rpcPrev === 'string' && rpcPrev.trim() ? rpcPrev.trim() : undefined;
      }
    } catch { }

    if (!handledByRpc) {
      const { data: currentStats } = await supabase
        .from('pebble_stats_and_viewers')
        .select('*')
        .eq('drop_id', dropId)
        .maybeSingle();

      const existingViewers: any[] = currentStats?.viewers || [];
      const viewerIdx = existingViewers.findIndex(
        (v) =>
          v.id === user.id ||
          String(v.handle).replace(/^@/, '').toLowerCase() === cleanHandle
      );
      const existingViewer = viewerIdx >= 0 ? existingViewers[viewerIdx] : null;
      prevReaction = existingViewer?.reaction;

      if (prevReaction === emoji) {
        if (existingViewer) {
          delete existingViewer.reaction;
        }
      } else {
        if (existingViewer) {
          existingViewer.reaction = emoji;
          existingViewer.viewedAt = Date.now();
        } else {
          existingViewers.unshift({
            ...user,
            handle: `@${cleanHandle}`,
            reaction: emoji,
            viewedAt: Date.now(),
            timeAgo: 'just now',
          });
        }
      }

      const updatedReactions: Record<string, any> = {};
      for (const v of existingViewers) {
        if (v.reaction) {
          updatedReactions[v.reaction] = (updatedReactions[v.reaction] || 0) + 1;
        }
      }
      // Preserve bookmark charm metadata (_with & _clip) so reactions never wipe tagged friends!
      if (currentStats?.reactions?._with) {
        updatedReactions._with = currentStats.reactions._with;
      }
      if (currentStats?.reactions?._clip) {
        updatedReactions._clip = currentStats.reactions._clip;
      }

      await supabase.from('pebble_stats_and_viewers').upsert({
        drop_id: dropId,
        views_count: Math.max(currentStats?.views_count || 1, existingViewers.length),
        reactions: updatedReactions,
        viewers: existingViewers,
        updated_at: new Date().toISOString(),
      });
    }

    if (prevReaction !== emoji && (dropRow?.author_id || dropRow?.author_handle)) {
      let resolvedRecipientId = dropRow.author_id || '';
      if ((!resolvedRecipientId || resolvedRecipientId.startsWith('user-')) && dropRow.author_handle) {
        const cleanAuthorH = String(dropRow.author_handle).replace(/^@/, '').trim().toLowerCase();
        if (cleanAuthorH) {
          const { data: recProf } = await supabase
            .from('profiles')
            .select('id')
            .eq('campus_id', campusId)
            .ilike('username', cleanAuthorH)
            .maybeSingle();
          if (recProf?.id) resolvedRecipientId = recProf.id;
        }
      }
      if (resolvedRecipientId && resolvedRecipientId !== user.id) {
        createCampusNotification({
          recipientId: resolvedRecipientId,
          actorId: user.id,
          actorName: user.name,
          actorHandle: cleanHandle,
          actorAvatar: user.avatar,
          type: 'pebble_reaction',
          targetId: dropId,
          targetPreviewUri: dropRow.thumbnail_uri || dropRow.media_uri || undefined,
          message: `reacted ${emoji} to your Pebble`,
        }).catch(() => { });
      }
    }
  } catch (err) {
    console.warn('Record drop reaction error:', err);
  }
}

// Subscribe to real-time stats updates (views, reactions, viewers)
export function subscribePebbleStats(
  onUpdate: (payload: { drop_id: string; views_count: number; reactions: any; viewers: any[] }) => void
) {
  const channel = createFreshChannel('pebble_stats_live_channel')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'pebble_stats_and_viewers' },
      (payload) => {
        if (payload.new && (payload.new as any).drop_id) {
          onUpdate(payload.new as any);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ========================================================
// PEBBLE COMMENTS & COMMENT LIKES (STORY-STYLE REPLIES)
// ========================================================
const mapPebbleCommentRow = (r: any): PebbleComment => ({
  id: r.id,
  dropId: r.drop_id,
  authorId: r.author_id,
  authorName: r.author_name || 'Student',
  authorHandle: r.author_handle || '@student',
  authorAvatar: r.author_avatar || '',
  body: r.body || '',
  replyToHandle: r.reply_to_handle || undefined,
  likedBy: Array.isArray(r.liked_by) ? r.liked_by : [],
  createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
});

export async function fetchPebbleComments(dropId: string): Promise<PebbleComment[]> {
  try {
    if (!dropId) return [];
    let comments: PebbleComment[] = [];
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('fetch_pebble_comments_for_drop', {
        p_drop_id: dropId,
      });
      if (!rpcErr && Array.isArray(rpcData)) {
        comments = rpcData.map(mapPebbleCommentRow);
      }
    } catch { }

    if (comments.length === 0) {
      const { data, error } = await supabase
        .from('pebble_comments')
        .select('*')
        .eq('drop_id', dropId)
        .order('created_at', { ascending: true });
      if (!error && data) {
        comments = data.map(mapPebbleCommentRow);
      }
    }

    // Enrich comments with live profiles so name/handle/avatar updates reflect on older comments too
    const byId = await fetchLiveProfilesById(comments.map((c) => c.authorId));
    if (byId.size > 0) {
      comments = comments.map((c) => {
        const p = c.authorId ? byId.get(String(c.authorId)) : null;
        if (!p) return c;
        return {
          ...c,
          authorName: p.name || c.authorName,
          authorHandle: p.username ? `@${String(p.username).replace(/^@/, '')}` : c.authorHandle,
          authorAvatar: p.avatar_uri || c.authorAvatar,
        };
      });
    }

    return comments;
  } catch {
    return [];
  }
}

export async function addPebbleComment(params: {
  dropId: string;
  author: { id: string; name: string; handle: string; avatar: string };
  body: string;
  replyToHandle?: string;
  dropAuthorId?: string;
  dropPreviewUri?: string;
}): Promise<PebbleComment | null> {
  try {
    const cleanBody = params.body.trim();
    if (!params.dropId || !cleanBody) return null;
    const campusId = getActiveCampusId();
    const cleanHandle = String(params.author.handle).replace(/^@/, '').toLowerCase();
    const id = `pcom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Look up parent drop (supports same-campus and cross-campus friends via RLS)
    const { data: dropRow } = await supabase
      .from('pebble_vault_drops')
      .select('id, author_id, author_handle, thumbnail_uri, media_uri')
      .eq('id', params.dropId)
      .maybeSingle();

    if (!dropRow && params.dropId.startsWith('mock-')) {
      await supabase.from('pebble_vault_drops').insert({
        id: params.dropId,
        campus_id: campusId,
        author_name: 'Campus Student',
        author_handle: '@student',
        caption: 'Campus moment',
      });
    }

    const row = {
      id,
      campus_id: campusId,
      drop_id: params.dropId,
      author_id: params.author.id,
      author_name: params.author.name,
      author_handle: `@${cleanHandle}`,
      author_avatar: params.author.avatar,
      body: cleanBody,
      reply_to_handle: params.replyToHandle ? `@${params.replyToHandle.replace(/^@/, '').toLowerCase()}` : null,
      liked_by: [],
    };

    let savedRow: any = null;
    let insertErr: any = null;
    try {
      const { data: rpcRows, error: rpcErr } = await supabase.rpc('add_pebble_comment', {
        p_id: row.id,
        p_campus_id: row.campus_id,
        p_drop_id: row.drop_id,
        p_author_id: row.author_id,
        p_author_name: row.author_name,
        p_author_handle: row.author_handle,
        p_author_avatar: row.author_avatar,
        p_body: row.body,
        p_reply_to_handle: row.reply_to_handle,
      });
      if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
        savedRow = rpcRows[0];
      } else if (!rpcErr && rpcRows && !Array.isArray(rpcRows)) {
        savedRow = rpcRows;
      } else if (rpcErr) {
        insertErr = rpcErr;
      }
    } catch (e) {
      insertErr = e;
    }

    if (!savedRow) {
      const { data, error } = await supabase
        .from('pebble_comments')
        .insert(row)
        .select()
        .maybeSingle();
      savedRow = data;
      insertErr = error;
    }

    const created: PebbleComment = savedRow
      ? mapPebbleCommentRow(savedRow)
      : {
        id,
        dropId: params.dropId,
        authorId: params.author.id,
        authorName: params.author.name,
        authorHandle: `@${cleanHandle}`,
        authorAvatar: params.author.avatar,
        body: cleanBody,
        replyToHandle: row.reply_to_handle || undefined,
        likedBy: [],
        createdAt: Date.now(),
      };

    const targetAuthorId = dropRow?.author_id || params.dropAuthorId || '';
    const targetAuthorHandle = dropRow?.author_handle || '';
    const previewUri = dropRow?.thumbnail_uri || dropRow?.media_uri || params.dropPreviewUri || undefined;
    const snippet = cleanBody.length > 48 ? `${cleanBody.slice(0, 45)}...` : cleanBody;
    const notifiedIds = new Set<string>();
    if (params.author.id) notifiedIds.add(params.author.id);

    const resolveUserIdByHandle = async (rawH: string): Promise<string> => {
      const h = String(rawH || '').replace(/^@+/, '').trim().toLowerCase();
      if (!h || h.length < 2) return '';
      try {
        const { data: recProf } = await supabase
          .from('profiles')
          .select('id')
          .eq('campus_id', campusId)
          .ilike('username', h)
          .maybeSingle();
        if (recProf?.id) return String(recProf.id);
      } catch { }
      try {
        const { data: rpcRows } = await supabase.rpc('lookup_profile_by_qr', {
          p_identifier: h,
          p_campus_id: null,
        });
        const match = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
        if (match?.id) return String(match.id);
      } catch { }
      return '';
    };

    if (!insertErr || savedRow) {
      // 1. Notify the post owner
      if (targetAuthorId || targetAuthorHandle) {
        let resolvedRecipientId = targetAuthorId;
        if ((!resolvedRecipientId || resolvedRecipientId.startsWith('user-')) && targetAuthorHandle) {
          const looked = await resolveUserIdByHandle(targetAuthorHandle);
          if (looked) resolvedRecipientId = looked;
        }
        if (resolvedRecipientId && !notifiedIds.has(resolvedRecipientId)) {
          notifiedIds.add(resolvedRecipientId);
          createCampusNotification({
            recipientId: resolvedRecipientId,
            actorId: params.author.id,
            actorName: params.author.name,
            actorHandle: cleanHandle,
            actorAvatar: params.author.avatar,
            type: 'pebble_comment',
            targetId: params.dropId,
            targetPreviewUri: previewUri,
            message: `commented "${snippet}" on your Pebble`,
          }).catch(() => { });
        }
      }

      // 2. Notify the person being replied to + any @mentioned users (deduplicated)
      const replyHandleClean = params.replyToHandle
        ? params.replyToHandle.replace(/^@+/, '').trim().toLowerCase()
        : '';
      if (replyHandleClean && replyHandleClean !== cleanHandle) {
        const replyRecipientId = await resolveUserIdByHandle(replyHandleClean);
        if (replyRecipientId && !notifiedIds.has(replyRecipientId)) {
          notifiedIds.add(replyRecipientId);
          createCampusNotification({
            recipientId: replyRecipientId,
            actorId: params.author.id,
            actorName: params.author.name,
            actorHandle: cleanHandle,
            actorAvatar: params.author.avatar,
            type: 'pebble_comment',
            targetId: params.dropId,
            targetPreviewUri: previewUri,
            message: `replied to your comment: "${snippet}"`,
          }).catch(() => { });
        }
      }

      const mentionMatches = cleanBody.match(/@([a-zA-Z0-9._-]{2,32})/g) || [];
      const seenMentions = new Set<string>();
      for (const rawMention of mentionMatches) {
        const mh = rawMention.replace(/^@+/, '').toLowerCase();
        if (!mh || mh === cleanHandle || mh === replyHandleClean || seenMentions.has(mh)) continue;
        seenMentions.add(mh);
        const mentionedId = await resolveUserIdByHandle(mh);
        if (mentionedId && !notifiedIds.has(mentionedId)) {
          notifiedIds.add(mentionedId);
          createCampusNotification({
            recipientId: mentionedId,
            actorId: params.author.id,
            actorName: params.author.name,
            actorHandle: cleanHandle,
            actorAvatar: params.author.avatar,
            type: 'pebble_comment',
            targetId: params.dropId,
            targetPreviewUri: previewUri,
            message: `mentioned you: "${snippet}"`,
          }).catch(() => { });
        }
      }
    }

    return created;
  } catch {
    return null;
  }
}

export async function togglePebbleCommentLike(
  commentId: string,
  userId: string
): Promise<string[] | null> {
  try {
    if (!commentId || !userId) return null;
    try {
      const { data: rpcLiked, error: rpcErr } = await supabase.rpc('toggle_pebble_comment_like', {
        p_comment_id: commentId,
        p_user_id: userId,
      });
      if (!rpcErr && Array.isArray(rpcLiked)) {
        return rpcLiked;
      }
    } catch { }
    const { data: existing } = await supabase
      .from('pebble_comments')
      .select('liked_by')
      .eq('id', commentId)
      .maybeSingle();
    if (!existing) return null;
    const current: string[] = Array.isArray(existing.liked_by) ? existing.liked_by : [];
    const next = current.includes(userId)
      ? current.filter((id) => id !== userId)
      : [...current, userId];
    await supabase
      .from('pebble_comments')
      .update({ liked_by: next })
      .eq('id', commentId);
    return next;
  } catch {
    return null;
  }
}

export function subscribePebbleComments(
  dropId: string,
  onChange: () => void
): () => void {
  if (!dropId) return () => { };
  const channel = createFreshChannel(`pebble_comments_${dropId}_${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'pebble_comments',
        filter: `drop_id=eq.${dropId}`,
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}









// Subscribe to real-time drop publications
export function subscribePebbleDrops(
  onInsert: (newDrop: PebbleMoment) => void,
  onDelete: (dropId: string) => void
) {
  const campusId = getActiveCampusId();
  const channel = createFreshChannel(`pebble_drops_live_${campusId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'pebble_vault_drops' },
      (payload) => {
        if (payload.new && (payload.new as any).id) {
          const d: any = payload.new;
          const isOwn = isCurrentUser(d);
          onInsert({
            id: d.id,
            authorId: d.author_id,
            authorName: d.author_name || 'Student',
            authorHandle: d.author_handle || '@student',
            authorAvatar: d.author_avatar || '',
            authorClass: d.author_class,
            imageUri: d.media_uri || '',
            videoUri: d.video_uri,
            audience: d.audience === 'friends' ? 'friends' : 'campus',
            campusId: d.campus_id,
            caption: d.caption,
            location: d.location || 'Campus',
            timeAgo: 'just now',
            createdAt: new Date(d.created_at).getTime(),
            sparksCount: 0,
            viewsCount: 0,
            reactions: {},
            viewers: [],
            isUserPinned: isOwn,
          });
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'pebble_vault_drops' },
      (payload) => {
        if (payload.old && (payload.old as any).id) {
          onDelete((payload.old as any).id);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'pebble_vault_drops' },
      (payload) => {
        const d: any = payload.new;
        if (!d?.id) return;
        if (d.is_under_review) {
          onDelete(d.id);
        } else if (!d.is_under_review) {
          const isOwn = isCurrentUser(d);
          const createdAtMs = d.created_at ? new Date(d.created_at).getTime() : Date.now();
          onInsert({
            id: d.id,
            authorId: d.author_id,
            authorName: d.author_name || 'Student',
            authorHandle: d.author_handle || '@student',
            authorAvatar: d.author_avatar || '',
            authorClass: d.author_class,
            imageUri: d.media_uri || '',
            videoUri: d.video_uri,
            caption: d.caption,
            location: d.location || 'Campus',
            timeAgo: formatTimeAgo(createdAtMs),
            createdAt: createdAtMs,
            sparksCount: 0,
            viewsCount: 0,
            reactions: {},
            viewers: [],
            isUserPinned: isOwn,
          });
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}









// ==========================================
// 4. CAMPUS-GATED AUTHENTICATION (PARUL.EDU)
// ==========================================

export interface CampusAuthResult {
  success: boolean;
  userId?: string;
  campusId?: string;
  profile?: UserProfileData;
  needsEmailVerification?: boolean;
  alreadyExists?: boolean;
  error?: string;
}

export async function checkUsernameAvailable(
  username: string,
  explicitCampusId?: string
): Promise<boolean> {
  try {
    const clean = (username || '').replace(/^@/, '').toLowerCase().trim();
    if (!clean) return false;
    const campusId = explicitCampusId ? normalizeCampusId(explicitCampusId) : getActiveCampusId();

    const { data: rpcAvailable, error: rpcError } = await supabase.rpc(
      'check_username_available',
      { p_username: clean, p_campus_id: campusId }
    );
    if (!rpcError && typeof rpcAvailable === 'boolean') {
      return rpcAvailable;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id')
      .eq('campus_id', campusId)
      .ilike('username', clean)
      .limit(1);
    if (error) return true;
    return !data || data.length === 0;
  } catch {
    return true;
  }
}

export async function joinCampusWaitlist(email: string, domain: string): Promise<boolean> {
  try {
    await supabase.from('campus_waitlist').upsert(
      {
        email: email.trim().toLowerCase(),
        domain: domain.trim().toLowerCase(),
      },
      { onConflict: 'email' }
    );
    return true;
  } catch {
    return false;
  }
}

export async function checkEmailBanned(email: string): Promise<boolean> {
  try {
    const clean = (email || '').trim().toLowerCase();
    if (!clean) return false;
    const { data, error } = await supabase.rpc('is_email_banned', { p_email: clean });
    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

export async function validateCampusInviteCode(code: string): Promise<{
  valid: boolean;
  code?: string;
  campusId?: string;
  campusName?: string;
  error?: string;
}> {
  try {
    const clean = (code || '').trim().toUpperCase();
    if (!clean) return { valid: false, error: 'Enter a Campus Invite Code.' };
    const { data, error } = await supabase.rpc('validate_campus_invite_code', { p_code: clean });
    if (error || !data) {
      return { valid: false, error: error?.message || 'Could not validate invite code.' };
    }
    if (!data.valid) {
      return { valid: false, error: data.error || 'Invalid Campus Invite Code.' };
    }
    return {
      valid: true,
      code: data.code || clean,
      campusId: data.campus_id,
      campusName: data.campus_name,
    };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Could not validate invite code.' };
  }
}

export async function redeemCampusInviteCode(code: string, userId?: string): Promise<boolean> {
  try {
    const clean = (code || '').trim().toUpperCase();
    if (!clean) return false;
    const { data, error } = await supabase.rpc('redeem_campus_invite_code', {
      p_code: clean,
      p_user_id: userId || null,
    });
    return !error && Boolean(data?.valid);
  } catch {
    return false;
  }
}

export async function signUpCampusAccount(params: {
  email: string;
  password: string;
  name: string;
  username: string;
  department: string;
  avatarUri: string;
  inviteCode?: string;
}): Promise<CampusAuthResult> {
  const cleanEmail = (params.email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Enter a valid email address.' };
  }

  // Permanent canonical email ban check (blocks Gmail dot/+alias bypasses)
  const isBanned = await checkEmailBanned(cleanEmail);
  if (isBanned) {
    return { success: false, error: 'This email is permanently banned from ble;p.' };
  }

  let resolvedCampusId: string | undefined;
  let resolvedCampusName: string | undefined;
  let verifiedByDomain = false;
  let redeemedCode: string | undefined;

  const emailCheck = validateCampusEmail(cleanEmail);
  if (emailCheck.valid && emailCheck.campusId) {
    resolvedCampusId = emailCheck.campusId;
    resolvedCampusName = emailCheck.campusName;
    verifiedByDomain = true;
  } else if (params.inviteCode && params.inviteCode.trim()) {
    const inv = await validateCampusInviteCode(params.inviteCode);
    if (!inv.valid || !inv.campusId) {
      return { success: false, error: inv.error || 'Invalid Campus Invite Code.' };
    }
    resolvedCampusId = inv.campusId;
    resolvedCampusName = inv.campusName;
    redeemedCode = inv.code;
  } else {
    return {
      success: false,
      error: emailCheck.error || 'Enter a college email or a valid Campus Invite Code.',
    };
  }

  const nameCheck = validateRealDisplayName(params.name);
  if (!nameCheck.valid) {
    return { success: false, error: nameCheck.error || 'Please enter your real name.' };
  }
  const cleanName = nameCheck.cleaned;
  const cleanUsername = (params.username || '').replace(/^@/, '').toLowerCase().trim();
  if (!cleanUsername || cleanUsername.length < 3) {
    return { success: false, error: 'Username must be at least 3 characters.' };
  }
  if (!params.password || params.password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters.' };
  }

  const available = await checkUsernameAvailable(cleanUsername, resolvedCampusId);
  if (!available) {
    return { success: false, error: `@${cleanUsername} is already taken on this campus.` };
  }

  setActiveCampusId(resolvedCampusId);

  let finalAvatar = params.avatarUri;
  if (finalAvatar && !finalAvatar.startsWith('http')) {
    const uploaded = await uploadMediaToSupabase(finalAvatar, 'avatars');
    if (uploaded) finalAvatar = uploaded;
  }

  const discriminator = String(Math.floor(1000 + Math.random() * 9000));

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password: params.password,
    options: {
      data: {
        name: cleanName,
        username: cleanUsername,
        discriminator,
        department: params.department || "CS '27",
        avatarUri: finalAvatar,
        campus_id: resolvedCampusId,
        campus_verified: verifiedByDomain,
        ...(redeemedCode ? { invite_code_used: redeemedCode } : {}),
      },
    },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  // Supabase returns an obfuscated user with identities = [] when the email is already registered
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      success: false,
      alreadyExists: true,
      error: 'An account with this campus email already exists.',
    };
  }

  const userId = data.user?.id || `user-${cleanUsername}`;
  const profile: UserProfileData = {
    name: cleanName,
    username: cleanUsername,
    discriminator,
    bioTagline: `${resolvedCampusName || 'Campus'} student`,
    department: params.department || "CS '27",
    avatarTag: "that's me",
    avatarUri: finalAvatar,
    anthem: null,
    socialLinks: [],
    placedEmojis: [],
    themeId: 'parchment',
  };

  const needsEmailVerification = Boolean(data.user && !data.session);
  if (!needsEmailVerification) {
    await syncRemoteProfile(userId, profile, resolvedCampusId);
    if (redeemedCode) {
      await redeemCampusInviteCode(redeemedCode, userId);
    }
  }
  return {
    success: true,
    userId,
    campusId: normalizeCampusId(resolvedCampusId),
    profile,
    needsEmailVerification,
  };
}

async function hydrateProfileFromAuthUser(
  authUser: any,
  emailCheck: { email: string; campusId?: string; campusName?: string }
): Promise<{ userId: string; campusId: string; profile: UserProfileData }> {
  const meta = (authUser.user_metadata || {}) as Record<string, any>;
  const resolvedCampusId = normalizeCampusId(meta.campus_id || emailCheck.campusId);
  setActiveCampusId(resolvedCampusId);

  let remote = await fetchRemoteProfile(authUser.id, resolvedCampusId);
  if (!remote) {
    // Check across any campus by authUser.id so changing campus_id never falls back to stale signup metadata
    const { data: ownRow } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();
    if (ownRow) {
      remote = {
        name: ownRow.name,
        username: ownRow.username,
        discriminator: ownRow.discriminator || '2026',
        bioTagline: ownRow.bio_tagline || '',
        department: ownRow.department,
        campusId: resolvedCampusId,
        avatarTag: ownRow.avatar_tag || "that's me",
        avatarUri: ownRow.avatar_uri,
        themeId: ownRow.theme_id,
        placedEmojis: ownRow.placed_emojis || [],
        anthem: ownRow.anthem,
        socialLinks: ownRow.social_links || [],
      };
    }
  }
  if (!remote && meta.username) {
    remote = await fetchRemoteProfile(String(meta.username), resolvedCampusId);
  }

  const profile: UserProfileData = {
    name: remote?.name || meta.name || 'Campus Student',
    username: remote?.username || meta.username || emailCheck.email.split('@')[0],
    discriminator: remote?.discriminator || meta.discriminator || '2026',
    bioTagline: remote?.bioTagline || `${emailCheck.campusName || 'Campus'} student`,
    department: remote?.department || meta.department || "CS '27",
    avatarTag: remote?.avatarTag || "that's me",
    avatarUri: remote?.avatarUri || meta.avatarUri || '',
    anthem: remote?.anthem ?? null,
    socialLinks: remote?.socialLinks || [],
    placedEmojis: remote?.placedEmojis || [],
    themeId: remote?.themeId || 'parchment',
  };

  if (!remote) {
    await syncRemoteProfile(authUser.id, profile, resolvedCampusId);
  }

  return { userId: authUser.id, campusId: resolvedCampusId, profile };
}

export async function signInCampusAccount(
  email: string,
  password: string
): Promise<CampusAuthResult> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Enter a valid email address.' };
  }
  if (!password) {
    return { success: false, error: 'Please enter your password.' };
  }

  const isBanned = await checkEmailBanned(cleanEmail);
  if (isBanned) {
    return { success: false, error: 'This email is permanently banned from ble;p.' };
  }

  const emailCheck = validateCampusEmail(cleanEmail);

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error || !data.user) {
    return { success: false, error: error?.message || 'Invalid email or password.' };
  }

  const hydrated = await hydrateProfileFromAuthUser(
    data.user,
    emailCheck.valid ? emailCheck : { email: cleanEmail, campusId: data.user.user_metadata?.campus_id }
  );
  return { success: true, ...hydrated };
}

export async function verifyCampusSignupOtp(
  email: string,
  token: string
): Promise<CampusAuthResult> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Enter a valid email address.' };
  }
  const emailCheck = validateCampusEmail(cleanEmail);
  const cleanToken = (token || '').replace(/\s+/g, '').trim();
  if (!/^\d{6,8}$/.test(cleanToken)) {
    return { success: false, error: 'Enter the verification code from your email.' };
  }

  const { data, error } = await supabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: 'signup',
  });

  if (error || !data.user) {
    return { success: false, error: error?.message || 'Invalid or expired 6-digit code.' };
  }

  const hydrated = await hydrateProfileFromAuthUser(
    data.user,
    emailCheck.valid ? emailCheck : { email: cleanEmail, campusId: data.user.user_metadata?.campus_id }
  );
  const pendingCode = data.user.user_metadata?.invite_code_used;
  if (pendingCode) {
    await redeemCampusInviteCode(String(pendingCode), data.user.id);
  }
  return { success: true, ...hydrated };
}

export async function resendCampusConfirmation(
  email: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) return { success: false, error: 'Enter your campus email first.' };
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not resend confirmation email.' };
  }
}

export async function requestCampusPasswordReset(
  email: string
): Promise<{ success: boolean; email?: string; error?: string }> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Enter a valid email address.' };
  }
  const isBanned = await checkEmailBanned(cleanEmail);
  if (isBanned) {
    return { success: false, error: 'This email is permanently banned from ble;p.' };
  }
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
    if (error) return { success: false, error: error.message };
    return { success: true, email: cleanEmail };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not send reset code.' };
  }
}

export async function verifyCampusPasswordReset(
  email: string,
  token: string,
  newPassword: string
): Promise<CampusAuthResult> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Enter a valid email address.' };
  }
  const emailCheck = validateCampusEmail(cleanEmail);
  const cleanToken = (token || '').replace(/\s+/g, '').trim();
  if (!/^\d{6,8}$/.test(cleanToken)) {
    return { success: false, error: 'Enter the reset code from your email.' };
  }
  if (!newPassword || newPassword.length < 6) {
    return { success: false, error: 'New password must be at least 6 characters.' };
  }

  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'recovery',
    });
    if (error || !data.user) {
      return { success: false, error: error?.message || 'Invalid or expired reset code.' };
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateErr) {
      return { success: false, error: updateErr.message || 'Could not update password.' };
    }

    const hydrated = await hydrateProfileFromAuthUser(
      data.user,
      emailCheck.valid ? emailCheck : { email: cleanEmail, campusId: data.user.user_metadata?.campus_id }
    );
    return { success: true, ...hydrated };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Password reset failed.' };
  }
}

export type AccountStatus = 'active' | 'restricted' | 'pending_review' | 'verified' | 'suspended';
export type ReportTargetType = 'pebble' | 'quad' | 'profile';
export type ReportReason = 'not_from_campus' | 'impersonation' | 'harassment' | 'inappropriate' | 'spam';

export interface BlockedUserEntry {
  id: string;
  blockedId: string;
  blockedHandle: string;
  blockedName: string;
  blockedAvatar: string;
  createdAt: string;
}

export async function signOutCampusAccount(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch { }
  setActiveCampusId(null);
  clearCampusCaches();
}

export async function deleteCampusAccount(
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanId = (userId || '').trim();
    if (!cleanId) return { success: false, error: 'Missing account ID.' };
    const campusId = getActiveCampusId();

    await Promise.allSettled([
      supabase.from('pebble_vault_drops').delete().eq('author_id', cleanId),
      supabase.from('quad_scrapbook_items').delete().eq('author_id', cleanId),
      supabase.from('profile_pinned_photos').delete().eq('user_id', cleanId),
      supabase.from('pebble_comments').delete().eq('author_id', cleanId),
      supabase.from('campus_friends').delete().or(`requester_id.eq.${cleanId},addressee_id.eq.${cleanId}`),
      supabase.from('campus_notifications').delete().or(`recipient_id.eq.${cleanId},actor_id.eq.${cleanId}`),
      supabase.from('user_blocks').delete().or(`blocker_id.eq.${cleanId},blocked_id.eq.${cleanId}`),
    ]);

    const { error: profErr } = await supabase
      .from('profiles')
      .delete()
      .eq('id', cleanId);

    if (profErr) {
      return { success: false, error: profErr.message };
    }

    // Only delete the underlying Supabase Auth user if it actually matches the profile being deleted
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (authData?.user?.id === cleanId) {
        await supabase.rpc('delete_own_auth_user');
      }
    } catch { }

    await signOutCampusAccount();
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not delete account.' };
  }
}

export async function fetchUserBlocks(blockerId: string): Promise<BlockedUserEntry[]> {
  try {
    const cleanBlocker = (blockerId || '').trim();
    if (!cleanBlocker) return [];
    const campusId = getActiveCampusId();
    const { data, error } = await supabase
      .from('user_blocks')
      .select('*')
      .eq('campus_id', campusId)
      .eq('blocker_id', cleanBlocker)
      .order('created_at', { ascending: false });
    if (error || !data) return [];
    return data.map((row: any) => ({
      id: row.id,
      blockedId: row.blocked_id,
      blockedHandle: row.blocked_handle || '',
      blockedName: row.blocked_name || 'Student',
      blockedAvatar: row.blocked_avatar || '',
      createdAt: row.created_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function blockCampusUser(
  blockerId: string,
  target: { blockedId: string; blockedHandle?: string; blockedName?: string; blockedAvatar?: string }
): Promise<BlockedUserEntry | null> {
  try {
    const cleanBlocker = (blockerId || '').trim();
    const cleanTargetId = (target.blockedId || '').trim();
    if (!cleanBlocker || !cleanTargetId) return null;
    const campusId = getActiveCampusId();
    const cleanHandle = (target.blockedHandle || '').replace(/^@/, '').toLowerCase().trim();
    const id = `blk_${cleanBlocker}_${cleanTargetId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const row = {
      id,
      campus_id: campusId,
      blocker_id: cleanBlocker,
      blocked_id: cleanTargetId,
      blocked_handle: cleanHandle,
      blocked_name: (target.blockedName || cleanHandle || 'Student').trim(),
      blocked_avatar: target.blockedAvatar || '',
    };
    const { error } = await supabase
      .from('user_blocks')
      .upsert(row, { onConflict: 'campus_id,blocker_id,blocked_id' });
    if (error) {
      console.warn('blockCampusUser error:', error.message);
    }
    return {
      id,
      blockedId: cleanTargetId,
      blockedHandle: cleanHandle,
      blockedName: row.blocked_name,
      blockedAvatar: row.blocked_avatar,
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function unblockCampusUser(blockerId: string, blockedId: string): Promise<boolean> {
  try {
    const campusId = getActiveCampusId();
    const { error } = await supabase
      .from('user_blocks')
      .delete()
      .eq('campus_id', campusId)
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedId);
    return !error;
  } catch {
    return false;
  }
}

export async function submitContentReport(params: {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorId?: string;
  targetAuthorHandle?: string;
  reason: ReportReason;
  details?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const campusId = getActiveCampusId();
    const cleanReporter = (params.reporterId || '').trim() || 'anon';
    const cleanHandle = (params.targetAuthorHandle || '').replace(/^@/, '').toLowerCase().trim();
    const id = `rep_${cleanReporter}_${params.targetType}_${params.targetId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const { error } = await supabase.from('content_reports').upsert(
      {
        id,
        campus_id: campusId,
        reporter_id: cleanReporter,
        target_type: params.targetType,
        target_id: params.targetId,
        target_author_id: params.targetAuthorId || cleanHandle || '',
        target_author_handle: cleanHandle,
        reason: params.reason,
        details: (params.details || '').trim().slice(0, 300),
      },
      { onConflict: 'campus_id,reporter_id,target_type,target_id' }
    );
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not submit report.' };
  }
}

export async function fetchMyReportedPostIds(reporterId: string): Promise<string[]> {
  try {
    const cleanReporter = (reporterId || '').trim();
    if (!cleanReporter) return [];
    const campusId = getActiveCampusId();
    const { data, error } = await supabase
      .from('content_reports')
      .select('target_id')
      .eq('campus_id', campusId)
      .eq('reporter_id', cleanReporter)
      .in('target_type', ['pebble', 'quad']);
    if (error || !data) return [];
    return Array.from(new Set(data.map((row: any) => String(row.target_id || '')).filter(Boolean)));
  } catch {
    return [];
  }
}

export function subscribeToMyAccountStatus(
  userId: string,
  onStatusChange: (status: AccountStatus) => void
): () => void {
  if (!userId) return () => { };
  const channel = createFreshChannel(`profile-status-${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      (payload: any) => {
        const raw = payload?.new?.account_status;
        if (
          raw === 'active' ||
          raw === 'restricted' ||
          raw === 'pending_review' ||
          raw === 'verified' ||
          raw === 'suspended'
        ) {
          onStatusChange(raw);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}









export function subscribeToCampusSuspensionChanges(
  onProfileStatusChange: () => void
): () => void {
  const campusId = getActiveCampusId();
  const channel = createFreshChannel(`campus-profiles-status-${campusId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `campus_id=eq.${campusId}`,
      },
      (payload: any) => {
        const nextStatus = payload?.new?.account_status;
        const prevStatus = payload?.old?.account_status;
        if (nextStatus === 'suspended' || prevStatus === 'suspended') {
          const idKey = String(payload?.new?.id || '').toLowerCase().trim();
          const userKey = String(payload?.new?.username || '').toLowerCase().trim();
          const nameKey = String(payload?.new?.name || '').toLowerCase().trim();
          if (idKey) PEER_PROFILE_CACHE.delete(idKey);
          if (userKey) {
            PEER_PROFILE_CACHE.delete(userKey);
            PEER_PROFILE_CACHE.delete(`@${userKey}`);
          }
          if (nameKey) PEER_PROFILE_CACHE.delete(nameKey);
          onProfileStatusChange();
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}









export interface UnderReviewPostEntry {
  id: string;
  targetType: 'pebble' | 'quad';
  caption: string;
  mediaUri: string;
  createdAt: string;
}

export async function fetchMyUnderReviewPosts(userId: string): Promise<UnderReviewPostEntry[]> {
  try {
    const cleanId = (userId || '').trim();
    if (!cleanId) return [];
    const campusId = getActiveCampusId();
    const [pebRes, quadRes] = await Promise.all([
      supabase
        .from('pebble_vault_drops')
        .select('id, caption, thumbnail_uri, media_uri, created_at')
        .eq('campus_id', campusId)
        .eq('author_id', cleanId)
        .eq('is_under_review', true),
      supabase
        .from('quad_scrapbook_items')
        .select('id, caption, thumbnail_uri, media_uri, created_at')
        .eq('campus_id', campusId)
        .eq('author_id', cleanId)
        .eq('is_under_review', true),
    ]);

    const list: UnderReviewPostEntry[] = [];
    for (const r of (pebRes.data || []) as any[]) {
      list.push({
        id: r.id,
        targetType: 'pebble',
        caption: r.caption || 'Pebble drop',
        mediaUri: r.thumbnail_uri || r.media_uri || '',
        createdAt: r.created_at || '',
      });
    }
    for (const r of (quadRes.data || []) as any[]) {
      list.push({
        id: r.id,
        targetType: 'quad',
        caption: r.caption || 'Scrapbook post',
        mediaUri: r.thumbnail_uri || r.media_uri || '',
        createdAt: r.created_at || '',
      });
    }
    return list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function fetchMyStandingRisk(
  userId: string
): Promise<{ isAtRisk: boolean; reason: string | null }> {
  try {
    const cleanId = (userId || '').trim();
    if (!cleanId) return { isAtRisk: false, reason: null };
    const campusId = getActiveCampusId();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

    const { data, error } = await supabase
      .from('content_reports')
      .select('reporter_id, status, created_at')
      .eq('campus_id', campusId)
      .eq('target_author_id', cleanId)
      .gte('created_at', thirtyDaysAgo);

    if (error || !data || data.length === 0) {
      return { isAtRisk: false, reason: null };
    }

    const actionedCount = data.filter((r: any) => r.status === 'actioned').length;
    if (actionedCount > 0) {
      return {
        isAtRisk: true,
        reason: `${actionedCount} recent violation${actionedCount > 1 ? 's' : ''} actioned by moderators in the last 30 days. Further violations may lead to suspension.`,
      };
    }

    const recentUniqueReporters = new Set(
      data
        .filter((r: any) => {
          if (r.status === 'dismissed') return false;
          const t = r.created_at ? new Date(r.created_at).getTime() : 0;
          return t >= sevenDaysAgoMs;
        })
        .map((r: any) => String(r.reporter_id || '').trim())
        .filter(Boolean)
    );

    if (recentUniqueReporters.size >= 3) {
      return {
        isAtRisk: true,
        reason: `${recentUniqueReporters.size} classmates flagged your account or posts this week. Keep things respectful to return to All Good.`,
      };
    }

    return { isAtRisk: false, reason: null };
  } catch {
    return { isAtRisk: false, reason: null };
  }
}

export async function fetchMyAccountStatus(userId: string): Promise<AccountStatus> {
  try {
    if (!userId) return 'active';
    const campusId = getActiveCampusId();
    const { data, error } = await supabase
      .from('profiles')
      .select('account_status')
      .eq('campus_id', campusId)
      .eq('id', userId)
      .maybeSingle();
    if (error || !data?.account_status) return 'active';
    const status = String(data.account_status) as AccountStatus;
    if (status === 'restricted' || status === 'pending_review' || status === 'verified' || status === 'suspended') {
      return status;
    }
    return 'active';
  } catch {
    return 'active';
  }
}

export async function submitIdentityAppeal(params: {
  userId: string;
  userHandle: string;
  idCardLocalUri: string;
  selfieLocalUri: string;
  note?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const campusId = getActiveCampusId();
    const idCardUrl = await uploadMediaToSupabase(params.idCardLocalUri, 'avatars');
    const selfieUrl = await uploadMediaToSupabase(params.selfieLocalUri, 'avatars');
    if (!idCardUrl || !selfieUrl) {
      return { success: false, error: 'Could not upload verification photos. Please try again.' };
    }
    const appealId = `appeal_${params.userId}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const { error } = await supabase.from('identity_appeals').insert({
      id: appealId,
      campus_id: campusId,
      user_id: params.userId,
      user_handle: params.userHandle.replace(/^@/, '').toLowerCase().trim(),
      id_card_uri: idCardUrl,
      selfie_uri: selfieUrl,
      note: (params.note || '').trim().slice(0, 300),
      status: 'pending',
    });
    if (error) {
      return { success: false, error: error.message };
    }
    await supabase
      .from('profiles')
      .update({ account_status: 'pending_review', updated_at: new Date().toISOString() })
      .eq('campus_id', campusId)
      .eq('id', params.userId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not submit identity appeal.' };
  }
}

// ========================================================
// MUTUAL FRIENDS SYSTEM
// ========================================================
export type FriendRelationStatus = 'none' | 'outgoing' | 'incoming' | 'friends';

export interface CampusFriendRecord {
  id: string;
  campusId: string;
  requesterId: string;
  requesterHandle: string;
  requesterName: string;
  requesterAvatar: string;
  requesterDepartment: string;
  addresseeId: string;
  addresseeHandle: string;
  addresseeName: string;
  addresseeAvatar: string;
  addresseeDepartment: string;
  status: 'pending' | 'accepted';
  createdAt: string;
}

const mapFriendRow = (r: any): CampusFriendRecord => ({
  id: r.id,
  campusId: r.campus_id || 'parul.edu',
  requesterId: r.requester_id,
  requesterHandle: r.requester_handle || '',
  requesterName: r.requester_name || 'Student',
  requesterAvatar: r.requester_avatar || '',
  requesterDepartment: r.requester_department || '',
  addresseeId: r.addressee_id,
  addresseeHandle: r.addressee_handle || '',
  addresseeName: r.addressee_name || 'Student',
  addresseeAvatar: r.addressee_avatar || '',
  addresseeDepartment: r.addressee_department || '',
  status: r.status === 'accepted' ? 'accepted' : 'pending',
  createdAt: r.created_at || new Date().toISOString(),
});

export async function fetchCampusFriendships(userId: string, handle?: string): Promise<CampusFriendRecord[]> {
  try {
    const cleanId = (userId || '').trim();
    const cleanHandle = (handle || '').replace(/^@/, '').trim().toLowerCase();
    if (!cleanId && !cleanHandle) return [];
    const campusId = getActiveCampusId();
    const filters: string[] = [];
    if (cleanId) {
      filters.push(`requester_id.eq.${cleanId}`, `addressee_id.eq.${cleanId}`);
    }
    if (cleanHandle) {
      filters.push(`requester_handle.ilike.${cleanHandle}`, `addressee_handle.ilike.${cleanHandle}`);
    }
    const { data, error } = await supabase
      .from('campus_friends')
      .select('*')
      .or(filters.join(','))
      .order('updated_at', { ascending: false });

    const directRows = !error && data ? data.map(mapFriendRow) : [];

    let rows: CampusFriendRecord[] = directRows;

    // Cross-campus peer Desk: merge accepted Crew rows for this peer via RPC so full Crew & mutuals show
    try {
      const { data: rpcRows } = await supabase.rpc('lookup_peer_accepted_friends', {
        p_target_id: cleanId || null,
        p_target_handle: cleanHandle || null,
      });
      if (Array.isArray(rpcRows) && rpcRows.length > 0) {
        const merged = new Map<string, CampusFriendRecord>();
        directRows.forEach((r) => merged.set(r.id, r));
        rpcRows.map(mapFriendRow).forEach((r) => {
          if (!merged.has(r.id)) merged.set(r.id, r);
        });
        rows = Array.from(merged.values());
      }
    } catch { }

    // Overlay live profile fields so Crew list & notifications always reflect latest username/name/avatar
    const byId = await fetchLiveProfilesById(rows.flatMap((r) => [r.requesterId, r.addresseeId]));
    if (byId.size > 0) {
      rows = rows.map((r) => {
        const reqP = byId.get(String(r.requesterId));
        const addrP = byId.get(String(r.addresseeId));
        return {
          ...r,
          ...(reqP
            ? {
              requesterName: reqP.name || r.requesterName,
              requesterHandle: reqP.username || r.requesterHandle,
              requesterAvatar: reqP.avatar_uri || r.requesterAvatar,
              requesterDepartment: reqP.department || r.requesterDepartment,
            }
            : {}),
          ...(addrP
            ? {
              addresseeName: addrP.name || r.addresseeName,
              addresseeHandle: addrP.username || r.addresseeHandle,
              addresseeAvatar: addrP.avatar_uri || r.addresseeAvatar,
              addresseeDepartment: addrP.department || r.addresseeDepartment,
            }
            : {}),
        };
      });
    }

    return rows;
  } catch {
    return [];
  }
}

export async function sendFriendRequest(params: {
  requester: { id: string; handle?: string; name?: string; avatar?: string; department?: string };
  addressee: { id: string; handle?: string; name?: string; avatar?: string; department?: string };
}): Promise<CampusFriendRecord | null> {
  try {
    const reqId = (params.requester.id || '').trim();
    const cleanReqHandle = (params.requester.handle || '').replace(/^@/, '').trim().toLowerCase();
    let addrId = (params.addressee.id || '').trim();
    const cleanAddrHandle = (params.addressee.handle || '').replace(/^@/, '').trim().toLowerCase();
    const campusId = getActiveCampusId();

    // Always resolve addressee's real profiles.id UUID if available (supports cross-campus via QR RPC)
    if (cleanAddrHandle && (!addrId || addrId.startsWith('user-'))) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('id')
        .eq('campus_id', campusId)
        .ilike('username', cleanAddrHandle)
        .maybeSingle();
      if (prof?.id) {
        addrId = String(prof.id).trim();
      } else {
        try {
          const { data: rpcRows } = await supabase.rpc('lookup_profile_by_qr', {
            p_identifier: cleanAddrHandle,
            p_campus_id: null,
          });
          const match = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
          if (match?.id) addrId = String(match.id).trim();
        } catch { }
      }
    }

    if (!reqId || !addrId || reqId === addrId) return null;

    // Check if an existing relationship exists in either direction (across any campus)
    const { data: campusRows } = await supabase
      .from('campus_friends')
      .select('*')
      .or(`requester_id.eq.${reqId},addressee_id.eq.${reqId}`);

    const matchesPerson = (rowId: string, rowHandle: string, pId: string, pHandle: string) => {
      const rId = (rowId || '').toLowerCase().trim();
      const rH = (rowHandle || '').replace(/^@/, '').toLowerCase().trim();
      return (pId && rId === pId.toLowerCase()) || (pHandle && rH === pHandle);
    };

    const matchingRows = (campusRows || []).filter(
      (r: any) =>
        (matchesPerson(r.requester_id, r.requester_handle, reqId, cleanReqHandle) &&
          matchesPerson(r.addressee_id, r.addressee_handle, addrId, cleanAddrHandle)) ||
        (matchesPerson(r.requester_id, r.requester_handle, addrId, cleanAddrHandle) &&
          matchesPerson(r.addressee_id, r.addressee_handle, reqId, cleanReqHandle))
    );

    const existing =
      matchingRows.find((r: any) => r.status === 'accepted') || matchingRows[0];
    if (existing) {
      if (existing.status === 'accepted') return mapFriendRow(existing);
      // If the other user already sent us a request, accept it immediately!
      if (matchesPerson(existing.requester_id, existing.requester_handle, addrId, cleanAddrHandle)) {
        const { data: updated } = await supabase
          .from('campus_friends')
          .update({ status: 'accepted', updated_at: new Date().toISOString() })
          .eq('id', existing.id)
          .select('*')
          .maybeSingle();
        return updated ? mapFriendRow(updated) : mapFriendRow({ ...existing, status: 'accepted' });
      }
      return mapFriendRow(existing);
    }

    const pairId = [reqId, addrId].sort().join('__').replace(/[^a-zA-Z0-9_-]/g, '_');
    const row = {
      id: `fr_${pairId}`,
      campus_id: campusId,
      requester_id: reqId,
      requester_handle: (params.requester.handle || '').replace(/^@/, '').trim(),
      requester_name: (params.requester.name || 'Student').trim(),
      requester_avatar: params.requester.avatar || '',
      requester_department: params.requester.department || '',
      addressee_id: addrId,
      addressee_handle: (params.addressee.handle || '').replace(/^@/, '').trim(),
      addressee_name: (params.addressee.name || 'Student').trim(),
      addressee_avatar: params.addressee.avatar || '',
      addressee_department: params.addressee.department || '',
      status: 'pending',
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('campus_friends')
      .upsert(row, { onConflict: 'id' })
      .select('*')
      .maybeSingle();

    if (error) {
      console.warn('sendFriendRequest error:', error.message);
      return mapFriendRow(row);
    }
    sendPushToUser(
      addrId,
      'New Friend Request',
      `${row.requester_name} sent you a friend request`,
      { type: 'friend_request', actorId: reqId }
    ).catch(() => { });
    return data ? mapFriendRow(data) : mapFriendRow(row);
  } catch {
    return null;
  }
}

export async function acceptFriendRequest(friendshipId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('campus_friends')
      .update({ status: 'accepted', updated_at: new Date().toISOString() })
      .eq('id', friendshipId)
      .select('*')
      .maybeSingle();
    if (!error && data?.requester_id && data?.addressee_id) {
      createCampusNotification({
        recipientId: data.requester_id,
        actorId: data.addressee_id,
        actorName: data.addressee_name || 'A classmate',
        actorHandle: data.addressee_handle || '',
        actorAvatar: data.addressee_avatar || '',
        type: 'friend_accept',
        targetId: data.addressee_id,
        message: 'accepted your friend request',
      }).catch(() => { });
    }
    return !error && Boolean(data);
  } catch {
    return false;
  }
}

export async function removeFriendship(
  friendshipId: string,
  pair?: { requesterId?: string; addresseeId?: string }
): Promise<boolean> {
  try {
    const cleanReq = (pair?.requesterId || '').trim();
    const cleanAddr = (pair?.addresseeId || '').trim();
    const { error } = await supabase
      .from('campus_friends')
      .delete()
      .eq('id', friendshipId);
    if (error) {
      console.warn('removeFriendship delete by id error:', error.message);
      return false;
    }

    // Also remove any duplicate/reverse friendship rows between the same two users
    if (cleanReq && cleanAddr && cleanReq !== cleanAddr) {
      const { error: pairErr } = await supabase
        .from('campus_friends')
        .delete()
        .or(
          `and(requester_id.eq.${cleanReq},addressee_id.eq.${cleanAddr}),and(requester_id.eq.${cleanAddr},addressee_id.eq.${cleanReq})`
        );
      if (pairErr) {
        console.warn('removeFriendship duplicate pair cleanup error:', pairErr.message);
      }
    }
    return true;
  } catch (err) {
    console.warn('removeFriendship error:', err);
    return false;
  }
}

export function subscribeCampusFriendships(
  userId: string,
  onChange: () => void
): () => void {
  const cleanId = (userId || '').trim();
  if (!cleanId) return () => { };
  const channel = createFreshChannel(`campus-friends-${cleanId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'campus_friends',
      },
      (payload: any) => {
        const rec = payload?.new || payload?.old;
        if (!rec || rec.requester_id === cleanId || rec.addressee_id === cleanId) {
          onChange();
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}








// ========================================================
// ZERO-SPAM CAMPUS NOTIFICATIONS
// ========================================================
export type CampusNotificationType = 'friend_accept' | 'pebble_reaction' | 'pebble_comment' | 'quad_reaction' | 'quad_drop' | 'quad_stack' | 'friend_drop';

export interface CampusNotificationRecord {
  id: string;
  campusId: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorHandle: string;
  actorAvatar: string;
  type: CampusNotificationType;
  targetId?: string;
  targetPreviewUri?: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

const mapNotificationRow = (r: any): CampusNotificationRecord => ({
  id: r.id,
  campusId: r.campus_id || 'parul.edu',
  recipientId: r.recipient_id,
  actorId: r.actor_id,
  actorName: r.actor_name || 'Student',
  actorHandle: r.actor_handle || '',
  actorAvatar: r.actor_avatar || '',
  type: (r.type || 'friend_accept') as CampusNotificationType,
  targetId: r.target_id || undefined,
  targetPreviewUri: r.target_preview_uri || undefined,
  message: r.message || '',
  isRead: Boolean(r.is_read),
  createdAt: r.created_at || new Date().toISOString(),
});

export async function fetchCampusNotifications(userId: string, handle?: string): Promise<CampusNotificationRecord[]> {
  try {
    const cleanId = (userId || '').trim();
    const cleanHandle = (handle || '').replace(/^@/, '').trim().toLowerCase();
    if (!cleanId && !cleanHandle) return [];
    const campusId = getActiveCampusId();
    const candidateIds = new Set<string>();
    if (cleanId) candidateIds.add(cleanId);
    if (cleanHandle) candidateIds.add(`user-${cleanHandle}`);
    const { data, error } = await supabase
      .from('campus_notifications')
      .select('*')
      .in('recipient_id', Array.from(candidateIds))
      .order('created_at', { ascending: false })
      .limit(40);
    if (error || !data) return [];
    let rows = data.map(mapNotificationRow);
    const byId = await fetchLiveProfilesById(rows.map((r) => r.actorId));
    if (byId.size > 0) {
      rows = rows.map((r) => {
        const p = r.actorId ? byId.get(String(r.actorId)) : null;
        if (!p) return r;
        const nextHandle = p.username ? String(p.username).replace(/^@/, '') : r.actorHandle;
        let nextMessage = r.message;
        if (r.actorHandle && nextHandle && r.actorHandle.toLowerCase() !== nextHandle.toLowerCase()) {
          const escapedOld = r.actorHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          nextMessage = nextMessage.replace(new RegExp(`@${escapedOld}\\b`, 'gi'), `@${nextHandle}`);
        }
        return {
          ...r,
          actorName: p.name || r.actorName,
          actorHandle: nextHandle,
          actorAvatar: p.avatar_uri || r.actorAvatar,
          message: nextMessage,
        };
      });
    }
    return rows;
  } catch {
    return [];
  }
}

export async function createCampusNotification(params: {
  deterministicId?: string;
  recipientId: string;
  actorId: string;
  actorName?: string;
  actorHandle?: string;
  actorAvatar?: string;
  type: CampusNotificationType;
  targetId?: string;
  targetPreviewUri?: string;
  message: string;
}): Promise<void> {
  try {
    if (!params.recipientId || !params.actorId || params.recipientId === params.actorId) return;
    const campusId = getActiveCampusId();
    const id = (
      params.deterministicId ||
      `notif_${params.type}_${params.actorId}_${params.targetId || 'x'}_${Date.now()}`
    ).replace(/[^a-zA-Z0-9_-]/g, '_');
    const row = {
      id,
      campus_id: campusId,
      recipient_id: params.recipientId,
      actor_id: params.actorId,
      actor_name: (params.actorName || 'Student').trim(),
      actor_handle: (params.actorHandle || '').replace(/^@/, '').trim(),
      actor_avatar: params.actorAvatar || '',
      type: params.type,
      target_id: params.targetId || null,
      target_preview_uri:
        params.targetPreviewUri && !isLocalDeviceUri(params.targetPreviewUri)
          ? params.targetPreviewUri
          : null,
      message: params.message,
      is_read: false,
    };
    if (params.deterministicId) {
      const { error } = await supabase
        .from('campus_notifications')
        .upsert(row, { onConflict: 'id', ignoreDuplicates: true });
      if (error) console.warn('createCampusNotification upsert error:', error.message);
    } else {
      const { error } = await supabase.from('campus_notifications').insert(row);
      if (error) console.warn('createCampusNotification insert error:', error.message);
    }
    sendPushToUser(
      params.recipientId,
      'ble;p',
      `${row.actor_name} ${params.message}`,
      {
        notifId: id,
        type: params.type,
        targetId: params.targetId || '',
        actorId: params.actorId,
        actorName: row.actor_name,
        actorAvatar: row.actor_avatar || '',
        previewUri: row.target_preview_uri || '',
        message: params.message,
      }
    ).catch(() => { });
  } catch { }
}

export async function markCampusNotificationsRead(userId: string): Promise<void> {
  try {
    const cleanId = (userId || '').trim();
    if (!cleanId) return;
    await supabase
      .from('campus_notifications')
      .update({ is_read: true })
      .eq('recipient_id', cleanId)
      .eq('is_read', false);
  } catch { }
}

export function subscribeCampusNotifications(
  userId: string,
  onChange: () => void
): () => void {
  const cleanId = (userId || '').trim();
  if (!cleanId) return () => { };
  const channel = createFreshChannel(`campus-notifs-${cleanId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'campus_notifications',
        filter: `recipient_id=eq.${cleanId}`,
      },
      (payload: any) => {
        const rec = payload?.new || payload?.old;
        if (!rec || rec.recipient_id === cleanId) {
          onChange();
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ========================================================
// EXPO LOCK-SCREEN PUSH NOTIFICATIONS
// ========================================================
export async function saveExpoPushToken(userId: string, token: string): Promise<void> {
  try {
    const cleanId = (userId || '').trim();
    if (!cleanId || !token) return;
    // Detach device push token from ALL previous accounts (across any campus) on this phone
    try {
      const { error: rpcErr } = await supabase.rpc('claim_expo_push_token', { p_token: token });
      if (!rpcErr) return;
    } catch { }
    const campusId = getActiveCampusId();
    await supabase
      .from('profiles')
      .update({ expo_push_token: null })
      .eq('campus_id', campusId)
      .eq('expo_push_token', token)
      .neq('id', cleanId);
    await supabase
      .from('profiles')
      .update({ expo_push_token: token, updated_at: new Date().toISOString() })
      .eq('campus_id', campusId)
      .eq('id', cleanId);
  } catch { }
}

export async function sendPushToUser(
  recipientId: string,
  title: string,
  body: string,
  data?: Record<string, any>
): Promise<void> {
  try {
    const cleanId = (recipientId || '').trim();
    if (!cleanId) return;
    const { data: prof } = await supabase
      .from('profiles')
      .select('expo_push_token')
      .eq('id', cleanId)
      .maybeSingle();

    const token = prof?.expo_push_token;
    if (!token || typeof token !== 'string' || !token.startsWith('ExponentPushToken')) return;

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: token,
        sound: 'default',
        title,
        body,
        data: data || {},
        channelId: 'default',
      }),
    });
  } catch { }
}
