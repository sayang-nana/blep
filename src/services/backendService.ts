import { Platform } from 'react-native';
import { uploadAsync, FileSystemUploadType } from 'expo-file-system/legacy';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../lib/supabase';
import { CanvasItem } from '../screens/QuadFeedScreen';
import { PebbleMoment } from '../types/pebble';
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

export async function fetchRemoteProfile(
  userIdOrHandle: string,
  explicitCampusId?: string
): Promise<Partial<UserProfileData> | null> {
  try {
    if (!userIdOrHandle) return null;
    const campusId = explicitCampusId ? normalizeCampusId(explicitCampusId) : getActiveCampusId();
    const clean = userIdOrHandle.replace(/^@/, '').trim();
    const cleanLower = clean.toLowerCase();

    // Check memory cache first for instant (0ms) match
    if (PEER_PROFILE_CACHE.has(cleanLower)) {
      return PEER_PROFILE_CACHE.get(cleanLower)!;
    }
    if (cleanLower === 'alex' || cleanLower === 'alexrivera' || cleanLower === 'alex.rivera') {
      if (PEER_PROFILE_CACHE.has('alexrivera')) return PEER_PROFILE_CACHE.get('alexrivera')!;
      if (PEER_PROFILE_CACHE.has('user-alex')) return PEER_PROFILE_CACHE.get('user-alex')!;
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

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('campus_id', campusId)
      .or(filterConditions.join(','))
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    if (data.account_status === 'suspended') return null;

    const profile: Partial<UserProfileData> = {
      name: data.name,
      username: data.username,
      discriminator: data.discriminator || '2026',
      bioTagline: data.bio_tagline || '',
      department: data.department,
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
export async function fetchRemoteProfilesList(): Promise<Array<{ id: string; name: string; username: string; avatarUri: string; department: string }>> {
  try {
    const campusId = getActiveCampusId();
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, username, avatar_uri, department')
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
    }));
  } catch {
    return [];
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
      const rawStack = Array.isArray(d.stack_items) ? d.stack_items : null;
      if (rawStack && rawStack.length > 1) {
        const cleanStack = rawStack.filter(
          (s: any) => !isAuthorSuspended(suspended, s.authorId, s.authorName)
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

    // Background prefetch peer profiles so authors have live avatars with 0ms delay
    const authorIds = Array.from(new Set(filteredRows.map((d: any) => d.author_id || d.author_name).filter(Boolean)));
    authorIds.forEach((h: any) => {
      fetchRemoteProfile(String(h)).catch(() => { });
    });

    return filteredRows.map((d: any) => ({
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
    }));
  } catch {
    return [];
  }
}

export async function saveRemoteQuadSnap(item: CanvasItem): Promise<void> {
  try {
    const campusId = getActiveCampusId();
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
        caption: item.caption,
        spot: item.spot,
        x: item.x,
        y: item.y,
        scale: item.scale,
        rotation: item.rotation,
        is_pinned: item.isPinned,
        sparks_count: item.sparksCount || 0,
        reactions: item.reactions || { fire: { count: 0, users: [] }, zap: { count: 0, users: [] }, coffee: { count: 0, users: [] } },
        stack_items: item.stackItems || [],
      },
      { onConflict: 'id' }
    );
  } catch (err) {
    console.warn('Save quad snap error:', err);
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
      .select('id, reactions, stack_items, sparks_count')
      .eq('id', postId)
      .eq('campus_id', campusId)
      .maybeSingle();

    let parentRowId: string | null = null;
    let isChildOfStack = false;
    let stackItemsArray: any[] = [];

    // If not found directly, check if postId exists inside stack_items of any row in this campus
    if (!data) {
      const { data: parentRows } = await supabase
        .from('quad_scrapbook_items')
        .select('id, reactions, stack_items, sparks_count')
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
              data = {
                id: postId,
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

    // 3. Broadcast real-time reaction update strictly to active campus channel
    supabase.channel(`quad_scrapbook_live_${campusId}`).send({
      type: 'broadcast',
      event: 'reaction_update',
      payload: {
        postId,
        reactions: updatedReactions,
        sparksCount: heartCount,
      },
    }).catch(() => { });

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

export function subscribeQuadScrapbook(
  onInsert: (item: CanvasItem) => void,
  onUpdate: (item: Partial<CanvasItem> & { id: string }) => void,
  onDelete: (id: string) => void
) {
  const campusId = getActiveCampusId();
  const channel = supabase
    .channel(`quad_scrapbook_live_${campusId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'quad_scrapbook_items', filter: `campus_id=eq.${campusId}` },
      (payload) => {
        if (payload.new && (payload.new as any).id) {
          const d: any = payload.new;
          onInsert({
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
          });
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'quad_scrapbook_items', filter: `campus_id=eq.${campusId}` },
      (payload) => {
        if (payload.new && (payload.new as any).id) {
          const d: any = payload.new;
          onUpdate({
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
          });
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
    const [{ data, error }, suspended] = await Promise.all([
      supabase
        .from('pebble_vault_drops')
        .select('*, pebble_stats_and_viewers(*)')
        .eq('campus_id', campusId)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
      fetchSuspendedProfileKeys(campusId),
    ]);

    if (error || !data || data.length === 0) return [];

    const activeDrops = (data as any[]).filter(
      (d) =>
        !d.is_under_review &&
        !isAuthorSuspended(suspended, d.author_id, d.author_handle) &&
        !isAuthorSuspended(suspended, d.author_id, d.author_name)
    );
    if (activeDrops.length === 0) return [];

    // Background prefetch peer profiles so author pills open instantly with 0ms delay & 0 flash
    const handles = Array.from(new Set(activeDrops.map((d: any) => d.author_handle || d.author_id).filter(Boolean)));
    handles.forEach((h: any) => {
      fetchRemoteProfile(String(h)).catch(() => { });
    });

    return activeDrops.map((d: any) => {
      const stats = d.pebble_stats_and_viewers || {};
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
        duration: d.duration || (isVid ? 15 : undefined),
        caption: d.caption,
        location: d.location || 'Campus',
        timeAgo: formatTimeAgo(createdAtMs),
        createdAt: createdAtMs,
        sparksCount: 0,
        viewsCount: stats.views_count || 0,
        reactions: stats.reactions || { flame: 0, sparkle: 0, laugh: 0, bolt: 0 },
        viewers: stats.viewers || [],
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
    if (cleanId) candidateIds.add(cleanId);
    if (cleanUser) {
      candidateIds.add(cleanUser);
      candidateIds.add(`user-${cleanUser}`);
    }
    if (cleanId === 'user-alex' || cleanUser === 'alexrivera' || cleanUser === 'ilovbigguys') {
      candidateIds.add('user-alex');
      candidateIds.add('alexrivera');
      candidateIds.add('ilovbigguys');
    }
    if (cleanId === 'user-nana' || cleanUser === 'nana' || cleanUser === 'nana.kim') {
      candidateIds.add('user-nana');
      candidateIds.add('nana');
    }

    const keys = Array.from(candidateIds).filter(Boolean);
    if (keys.length === 0) return [];

    const campusId = getActiveCampusId();
    const { data, error } = await supabase
      .from('profile_pinned_photos')
      .select('*')
      .eq('campus_id', campusId)
      .in('user_id', keys)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(4);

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
    const isVid =
      drop.mediaType === 'video' ||
      Boolean(drop.videoUri) ||
      Boolean(drop.imageUri && drop.imageUri.toLowerCase().endsWith('.mp4'));
    const resolvedAuthorId = drop.authorId || drop.authorHandle || 'user-alex';
    const campusId = getActiveCampusId();

    await supabase.from('pebble_vault_drops').upsert(
      {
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
      },
      { onConflict: 'id' }
    );

    // Initialize or update stats entry
    await supabase.from('pebble_stats_and_viewers').upsert(
      {
        drop_id: drop.id,
        views_count: drop.viewsCount || 0,
        reactions: drop.reactions || { flame: 0, sparkle: 0, laugh: 0, bolt: 0 },
        viewers: drop.viewers || [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'drop_id' }
    );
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
    // Safety check: ensure drop exists in pebble_vault_drops within active campus
    const { data: dropRow } = await supabase
      .from('pebble_vault_drops')
      .select('id')
      .eq('id', dropId)
      .eq('campus_id', campusId)
      .maybeSingle();

    if (!dropRow) {
      await supabase.from('pebble_vault_drops').upsert({
        id: dropId,
        campus_id: campusId,
        author_name: 'Campus Student',
        author_handle: '@student',
        caption: 'Campus moment',
      });
    }

    const { data: currentStats } = await supabase
      .from('pebble_stats_and_viewers')
      .select('*')
      .eq('drop_id', dropId)
      .maybeSingle();

    const existingViewers: any[] = currentStats?.viewers || [];
    const filtered = existingViewers.filter((v) => v.id !== viewer.id);
    const updatedViewers = [
      {
        ...viewer,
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
    // Safety check: ensure drop exists in pebble_vault_drops within active campus
    const { data: dropRow } = await supabase
      .from('pebble_vault_drops')
      .select('id')
      .eq('id', dropId)
      .eq('campus_id', campusId)
      .maybeSingle();

    if (!dropRow) {
      await supabase.from('pebble_vault_drops').upsert({
        id: dropId,
        campus_id: campusId,
        author_name: 'Campus Student',
        author_handle: '@student',
        caption: 'Campus moment',
      });
    }

    const { data: currentStats } = await supabase
      .from('pebble_stats_and_viewers')
      .select('*')
      .eq('drop_id', dropId)
      .maybeSingle();

    const existingViewers: any[] = currentStats?.viewers || [];
    const cleanHandle = String(user.handle).replace(/^@/, '').toLowerCase();
    const viewerIdx = existingViewers.findIndex(
      (v) =>
        v.id === user.id ||
        String(v.handle).replace(/^@/, '').toLowerCase() === cleanHandle
    );
    const existingViewer = viewerIdx >= 0 ? existingViewers[viewerIdx] : null;
    const prevReaction = existingViewer?.reaction;

    if (prevReaction === emoji) {
      // Toggle off: User tapped same emoji to un-react
      if (existingViewer) {
        delete existingViewer.reaction;
      }
    } else {
      // Switching reaction or new reaction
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

    // Always compute reactions aggregation directly from viewers for 100% data integrity
    const updatedReactions: Record<string, number> = {};
    for (const v of existingViewers) {
      if (v.reaction) {
        updatedReactions[v.reaction] = (updatedReactions[v.reaction] || 0) + 1;
      }
    }

    await supabase.from('pebble_stats_and_viewers').upsert({
      drop_id: dropId,
      views_count: Math.max(currentStats?.views_count || 1, existingViewers.length),
      reactions: updatedReactions,
      viewers: existingViewers,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Record drop reaction error:', err);
  }
}

// Subscribe to real-time stats updates (views, reactions, viewers)
export function subscribePebbleStats(
  onUpdate: (payload: { drop_id: string; views_count: number; reactions: any; viewers: any[] }) => void
) {
  const channel = supabase
    .channel('pebble_stats_live_channel')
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

// Subscribe to real-time drop publications
export function subscribePebbleDrops(
  onInsert: (newDrop: PebbleMoment) => void,
  onDelete: (dropId: string) => void
) {
  const campusId = getActiveCampusId();
  const channel = supabase
    .channel(`pebble_drops_live_${campusId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'pebble_vault_drops', filter: `campus_id=eq.${campusId}` },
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
      { event: 'DELETE', schema: 'public', table: 'pebble_vault_drops', filter: `campus_id=eq.${campusId}` },
      (payload) => {
        if (payload.old && (payload.old as any).id) {
          onDelete((payload.old as any).id);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'pebble_vault_drops', filter: `campus_id=eq.${campusId}` },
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

export async function signUpCampusAccount(params: {
  email: string;
  password: string;
  name: string;
  username: string;
  department: string;
  avatarUri: string;
}): Promise<CampusAuthResult> {
  const emailCheck = validateCampusEmail(params.email);
  if (!emailCheck.valid || !emailCheck.campusId) {
    return { success: false, error: emailCheck.error || 'Only @parul.edu emails can register.' };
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

  const available = await checkUsernameAvailable(cleanUsername, emailCheck.campusId);
  if (!available) {
    return { success: false, error: `@${cleanUsername} is already taken on this campus.` };
  }

  setActiveCampusId(emailCheck.campusId);

  let finalAvatar = params.avatarUri;
  if (finalAvatar && !finalAvatar.startsWith('http')) {
    const uploaded = await uploadMediaToSupabase(finalAvatar, 'avatars');
    if (uploaded) finalAvatar = uploaded;
  }

  const discriminator = String(Math.floor(1000 + Math.random() * 9000));

  const { data, error } = await supabase.auth.signUp({
    email: emailCheck.email,
    password: params.password,
    options: {
      data: {
        name: cleanName,
        username: cleanUsername,
        discriminator,
        department: params.department || "CS '27",
        avatarUri: finalAvatar,
        campus_id: emailCheck.campusId,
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
    bioTagline: `${emailCheck.campusName || 'Parul University'} student`,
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
    await syncRemoteProfile(userId, profile, emailCheck.campusId);
  }
  return {
    success: true,
    userId,
    campusId: normalizeCampusId(emailCheck.campusId),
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
  const emailCheck = validateCampusEmail(email);
  if (!emailCheck.valid || !emailCheck.campusId) {
    return { success: false, error: emailCheck.error || 'Only Parul University emails are allowed.' };
  }
  if (!password) {
    return { success: false, error: 'Please enter your password.' };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailCheck.email,
    password,
  });

  if (error || !data.user) {
    return { success: false, error: error?.message || 'Invalid email or password.' };
  }

  const hydrated = await hydrateProfileFromAuthUser(data.user, emailCheck);
  return { success: true, ...hydrated };
}

export async function verifyCampusSignupOtp(
  email: string,
  token: string
): Promise<CampusAuthResult> {
  const emailCheck = validateCampusEmail(email);
  if (!emailCheck.valid || !emailCheck.campusId) {
    return { success: false, error: emailCheck.error || 'Enter a valid campus email.' };
  }
  const cleanToken = (token || '').replace(/\s+/g, '').trim();
  if (!/^\d{6,8}$/.test(cleanToken)) {
    return { success: false, error: 'Enter the verification code from your email.' };
  }

  const { data, error } = await supabase.auth.verifyOtp({
    email: emailCheck.email,
    token: cleanToken,
    type: 'signup',
  });

  if (error || !data.user) {
    return { success: false, error: error?.message || 'Invalid or expired 6-digit code.' };
  }

  const hydrated = await hydrateProfileFromAuthUser(data.user, emailCheck);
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
  const emailCheck = validateCampusEmail(email);
  if (!emailCheck.valid || !emailCheck.campusId) {
    return { success: false, error: emailCheck.error || 'Enter a valid Parul University email.' };
  }
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(emailCheck.email);
    if (error) return { success: false, error: error.message };
    return { success: true, email: emailCheck.email };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not send reset code.' };
  }
}

export async function verifyCampusPasswordReset(
  email: string,
  token: string,
  newPassword: string
): Promise<CampusAuthResult> {
  const emailCheck = validateCampusEmail(email);
  if (!emailCheck.valid || !emailCheck.campusId) {
    return { success: false, error: emailCheck.error || 'Enter a valid Parul University email.' };
  }
  const cleanToken = (token || '').replace(/\s+/g, '').trim();
  if (!/^\d{6,8}$/.test(cleanToken)) {
    return { success: false, error: 'Enter the reset code from your email.' };
  }
  if (!newPassword || newPassword.length < 6) {
    return { success: false, error: 'New password must be at least 6 characters.' };
  }

  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: emailCheck.email,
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

    const hydrated = await hydrateProfileFromAuthUser(data.user, emailCheck);
    return { success: true, ...hydrated };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Password reset failed.' };
  }
}

export type AccountStatus = 'active' | 'restricted' | 'pending_review' | 'verified' | 'suspended';
export type ReportTargetType = 'pebble' | 'quad' | 'profile';
export type ReportReason = 'impersonation' | 'harassment' | 'inappropriate' | 'spam';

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
      supabase.from('pebble_vault_drops').delete().eq('campus_id', campusId).eq('author_id', cleanId),
      supabase.from('quad_scrapbook_items').delete().eq('campus_id', campusId).eq('author_id', cleanId),
      supabase.from('profile_pinned_photos').delete().eq('profile_id', cleanId),
      supabase.from('user_blocks').delete().eq('campus_id', campusId).or(`blocker_id.eq.${cleanId},blocked_id.eq.${cleanId}`),
    ]);

    const { error: profErr } = await supabase
      .from('profiles')
      .delete()
      .eq('campus_id', campusId)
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
    } catch {}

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
  if (!userId) return () => {};
  const channel = supabase
    .channel(`profile-status-${userId}`)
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
  const channel = supabase
    .channel(`campus-profiles-status-${campusId}`)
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
