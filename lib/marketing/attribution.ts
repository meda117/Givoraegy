// ============================================================
// GIVORA — FIRST-TOUCH & LAST-TOUCH ATTRIBUTION MANAGER
// Captures and preserves UTMs, fbclid, gclid, ttclid, _fbp, _fbc, _ttp
// without overwriting original first-touch attribution.
// ============================================================

export interface AttributionSnapshot {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  fbclid?: string;
  gclid?: string;
  ttclid?: string;
  fbp?: string;
  fbc?: string;
  ttp?: string;
  landingPage?: string;
  referrer?: string;
  firstTouchAt?: string;
  lastTouchAt?: string;
}

const FIRST_TOUCH_KEY = 'givora_attr_first_v1';
const LAST_TOUCH_KEY = 'givora_attr_last_v1';

function readCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  try {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

function setFirstPartyCookie(name: string, value: string, days = 90): void {
  if (typeof document === 'undefined' || !value) return;
  try {
    const expires = new Date(Date.now() + days * 86400000).toUTCString();
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax${secure}`;
  } catch {}
}

function sanitizeParam(val: string | null, maxLen = 180): string {
  if (!val) return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Captures UTMs and advertising click IDs from the current URL & cookies.
 * Preserves first-touch attribution permanently (90 days / localStorage) while
 * updating last-touch whenever a new campaign click arrives.
 */
export function captureAttribution(): AttributionSnapshot {
  if (typeof window === 'undefined') return {};

  try {
    const params = new URLSearchParams(window.location.search || '');
    const utm_source = sanitizeParam(params.get('utm_source'));
    const utm_medium = sanitizeParam(params.get('utm_medium'));
    const utm_campaign = sanitizeParam(params.get('utm_campaign'));
    const utm_content = sanitizeParam(params.get('utm_content'));
    const utm_term = sanitizeParam(params.get('utm_term'));
    const fbclid = sanitizeParam(params.get('fbclid'), 220);
    const gclid = sanitizeParam(params.get('gclid'), 220);
    const ttclid = sanitizeParam(params.get('ttclid'), 220);

    // Preserve _fbc cookie per Meta spec: fb.1.<creation_time_ms>.<fbclid>
    let fbc = readCookie('_fbc');
    if (fbclid && !fbc) {
      fbc = `fb.1.${Date.now()}.${fbclid}`;
      setFirstPartyCookie('_fbc', fbc, 90);
    }
    const fbp = readCookie('_fbp');
    const ttp = readCookie('_ttp');

    const nowIso = new Date().toISOString();
    const landingPage = `${window.location.pathname}${window.location.search}`.slice(0, 300);
    const referrer = (document.referrer || '').slice(0, 300);

    const hasNewSignal = Boolean(
      utm_source || utm_medium || utm_campaign || utm_content || utm_term || fbclid || gclid || ttclid
    );

    let firstTouch: AttributionSnapshot = {};
    try {
      const raw = localStorage.getItem(FIRST_TOUCH_KEY);
      if (raw) firstTouch = JSON.parse(raw) || {};
    } catch {}

    // Initialize first-touch once; only enrich missing click IDs if first-touch was direct
    const firstTouchWasDirect =
      !firstTouch.utm_source && !firstTouch.fbclid && !firstTouch.gclid && !firstTouch.ttclid;

    if (!firstTouch.firstTouchAt || (firstTouchWasDirect && hasNewSignal)) {
      firstTouch = {
        ...firstTouch,
        ...(utm_source ? { utm_source } : {}),
        ...(utm_medium ? { utm_medium } : {}),
        ...(utm_campaign ? { utm_campaign } : {}),
        ...(utm_content ? { utm_content } : {}),
        ...(utm_term ? { utm_term } : {}),
        ...(fbclid ? { fbclid } : {}),
        ...(gclid ? { gclid } : {}),
        ...(ttclid ? { ttclid } : {}),
        ...(fbp ? { fbp } : {}),
        ...(fbc ? { fbc } : {}),
        ...(ttp ? { ttp } : {}),
        landingPage: firstTouch.landingPage || landingPage,
        referrer: firstTouch.referrer || referrer,
        firstTouchAt: firstTouch.firstTouchAt || nowIso,
      };
      try {
        localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(firstTouch));
      } catch {}
    }

    let lastTouch: AttributionSnapshot = {};
    try {
      const raw = localStorage.getItem(LAST_TOUCH_KEY);
      if (raw) lastTouch = JSON.parse(raw) || {};
    } catch {}

    if (hasNewSignal || fbp || fbc || ttp) {
      lastTouch = {
        ...lastTouch,
        ...(utm_source ? { utm_source } : {}),
        ...(utm_medium ? { utm_medium } : {}),
        ...(utm_campaign ? { utm_campaign } : {}),
        ...(utm_content ? { utm_content } : {}),
        ...(utm_term ? { utm_term } : {}),
        ...(fbclid ? { fbclid } : {}),
        ...(gclid ? { gclid } : {}),
        ...(ttclid ? { ttclid } : {}),
        ...(fbp ? { fbp } : {}),
        ...(fbc ? { fbc } : {}),
        ...(ttp ? { ttp } : {}),
        ...(hasNewSignal ? { landingPage, referrer, lastTouchAt: nowIso } : {}),
      };
      try {
        localStorage.setItem(LAST_TOUCH_KEY, JSON.stringify(lastTouch));
      } catch {}
    }

    return getAttributionSnapshot();
  } catch {
    return {};
  }
}

/**
 * Returns the merged attribution object (original first-touch UTMs preserved,
 * enriched with the latest active _fbp / _fbc / _ttp / click IDs).
 */
export function getAttributionSnapshot(): AttributionSnapshot {
  if (typeof window === 'undefined') return {};
  try {
    const first: AttributionSnapshot = JSON.parse(localStorage.getItem(FIRST_TOUCH_KEY) || '{}') || {};
    const last: AttributionSnapshot = JSON.parse(localStorage.getItem(LAST_TOUCH_KEY) || '{}') || {};

    const fbp = readCookie('_fbp') || last.fbp || first.fbp || '';
    const fbc = readCookie('_fbc') || last.fbc || first.fbc || '';
    const ttp = readCookie('_ttp') || last.ttp || first.ttp || '';

    const merged: AttributionSnapshot = {
      utm_source: first.utm_source || last.utm_source || undefined,
      utm_medium: first.utm_medium || last.utm_medium || undefined,
      utm_campaign: first.utm_campaign || last.utm_campaign || undefined,
      utm_content: first.utm_content || last.utm_content || undefined,
      utm_term: first.utm_term || last.utm_term || undefined,
      fbclid: last.fbclid || first.fbclid || undefined,
      gclid: last.gclid || first.gclid || undefined,
      ttclid: last.ttclid || first.ttclid || undefined,
      fbp: fbp || undefined,
      fbc: fbc || undefined,
      ttp: ttp || undefined,
      landingPage: first.landingPage || last.landingPage || undefined,
      referrer: first.referrer || last.referrer || undefined,
      firstTouchAt: first.firstTouchAt || undefined,
      lastTouchAt: last.lastTouchAt || undefined,
    };

    // Strip undefined keys cleanly
    const clean: AttributionSnapshot = {};
    for (const [k, v] of Object.entries(merged)) {
      if (v) (clean as any)[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}
