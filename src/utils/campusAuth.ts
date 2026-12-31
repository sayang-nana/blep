/**
 * Approved university email domains & campus channel isolation.
 * Add new domains here when expanding beyond Parul University.
 */
export const APPROVED_CAMPUS_DOMAINS: Record<
  string,
  { campusId: string; campusName: string; allowSubdomains?: boolean }
> = {
  'paruluniversity.ac.in': {
    campusId: 'parul.edu',
    campusName: 'Parul University',
    allowSubdomains: true,
  },
  'goa.paruluniversity.ac.in': {
    campusId: 'parul.edu',
    campusName: 'Parul University Goa',
  },
  'parul.edu': {
    campusId: 'parul.edu',
    campusName: 'Parul University',
  },
};

/**
 * Exact founder/admin emails allowed to bypass domain checks for testing & moderation.
 * Maps strictly by exact email (never opens the whole @gmail.com domain).
 */
export const APPROVED_ADMIN_EMAILS: Record<
  string,
  { campusId: string; campusName: string }
> = {
  'esnanbiswas@gmail.com': {
    campusId: 'parul.edu',
    campusName: 'Parul University',
  },
  'rhblaze.10@gmail.com': {
    campusId: 'parul.edu',
    campusName: 'Parul University',
  },
  'esnanbiswas2004@gmail.com': {
    campusId: 'damodar.edu',
    campusName: 'Damodar College',
  },
};

export interface CampusEmailValidationResult {
  valid: boolean;
  email: string;
  domain: string;
  campusId?: string;
  campusName?: string;
  error?: string;
}

export function validateCampusEmail(rawEmail: string): CampusEmailValidationResult {
  const email = (rawEmail || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return {
      valid: false,
      email,
      domain: '',
      error: 'Enter a valid university email address.',
    };
  }

  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1] || !parts[1].includes('.')) {
    return {
      valid: false,
      email,
      domain: parts[1] || '',
      error: 'Enter a valid university email address.',
    };
  }

  const domain = parts[1];
  let match: { campusId: string; campusName: string } | undefined = APPROVED_ADMIN_EMAILS[email];
  if (!match) {
    match = APPROVED_CAMPUS_DOMAINS[domain];
  }
  if (!match) {
    const parentEntry = Object.entries(APPROVED_CAMPUS_DOMAINS).find(
      ([rootDomain, cfg]) => cfg.allowSubdomains && domain.endsWith(`.${rootDomain}`)
    );
    if (parentEntry) {
      match = parentEntry[1];
    }
  }
  if (!match) {
    return {
      valid: false,
      email,
      domain,
      error: 'ble;p is currently exclusive to Parul University (@paruluniversity.ac.in) students.',
    };
  }

  return {
    valid: true,
    email,
    domain,
    campusId: match.campusId,
    campusName: match.campusName,
  };
}

const BLOCKED_DISPLAY_NAMES = new Set([
  'anon',
  'anonymous',
  'unknown',
  'admin',
  'moderator',
  'mod',
  'blep',
  'test',
  'user',
  'student',
  'nobody',
  'fake',
  'bot',
  'guest',
  'null',
  'undefined',
  'asdf',
  'qwerty',
]);

export function validateRealDisplayName(rawName: string): {
  valid: boolean;
  cleaned: string;
  error?: string;
} {
  const cleaned = (rawName || '').trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2 || cleaned.length > 40) {
    return {
      valid: false,
      cleaned,
      error: 'Use your real name (2–40 characters) so classmates recognize you.',
    };
  }
  if (!/^[a-zA-Z][a-zA-Z\s.'-]{1,39}$/.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      error: 'Use letters only for your real name (no numbers or symbols).',
    };
  }
  const lettersOnly = cleaned.replace(/[^a-zA-Z]/g, '').toLowerCase();
  if (
    lettersOnly.length < 2 ||
    /^([a-z])\1+$/.test(lettersOnly) ||
    BLOCKED_DISPLAY_NAMES.has(lettersOnly)
  ) {
    return {
      valid: false,
      cleaned,
      error: 'Please enter your real name — burner or placeholder names are not allowed.',
    };
  }
  return { valid: true, cleaned };
}
