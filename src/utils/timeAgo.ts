/**
 * Formats a timestamp, date, or date string into a dynamic relative time (e.g., 'just now', '15m ago', '2h ago').
 */
export function formatTimeAgo(timestamp: number | string | Date | undefined | null): string {
  if (!timestamp) return 'just now';

  // If already a short human relative string like '2h' or 'now', normalize it
  if (typeof timestamp === 'string') {
    const trimmed = timestamp.trim();
    if (trimmed === 'now' || trimmed === 'just now' || trimmed === 'Recently') {
      // Let's see if we have a real date or should fallback
      if (trimmed === 'Recently') return 'recently';
      return 'just now';
    }
    if (/^\d+[smhdw]$/i.test(trimmed)) {
      return `${trimmed} ago`;
    }
  }

  let timeMs: number;
  if (typeof timestamp === 'number') {
    timeMs = timestamp;
  } else if (timestamp instanceof Date) {
    timeMs = timestamp.getTime();
  } else {
    timeMs = new Date(timestamp).getTime();
  }

  if (isNaN(timeMs) || timeMs <= 0) {
    return typeof timestamp === 'string' ? timestamp : 'just now';
  }

  const diffMs = Date.now() - timeMs;
  if (diffMs < 0) return 'just now';

  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 45) return 'just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  const diffWeeks = Math.floor(diffDays / 7);
  return `${diffWeeks}w ago`;
}
