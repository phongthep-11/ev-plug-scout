// Live Timestamped Crowdsource Station Reports (Local + Optional Shared Firebase Realtime DB Sync)

const REPORTS_STORAGE_KEY = 'ev_plug_scout_live_crowd_reports';
const CLOUD_URL_STORAGE_KEY = 'ev_plug_scout_crowd_cloud_url';
const REPORT_TTL_MS = 2 * 60 * 60 * 1000; // Auto-expire reports after 2 hours so stale data never misleads

export function getCrowdCloudUrl() {
  try {
    return (localStorage.getItem(CLOUD_URL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setCrowdCloudUrl(url) {
  const clean = String(url || '')
    .trim()
    .replace(/\/+$/, '');
  try {
    if (clean) localStorage.setItem(CLOUD_URL_STORAGE_KEY, clean);
    else localStorage.removeItem(CLOUD_URL_STORAGE_KEY);
  } catch {}
  return clean;
}

export function getLocalCrowdReportsMap() {
  try {
    const raw = localStorage.getItem(REPORTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const fresh = {};
    for (const [stationId, entry] of Object.entries(parsed)) {
      if (entry && entry.reportedAt && now - entry.reportedAt <= REPORT_TTL_MS) {
        fresh[stationId] = entry;
      }
    }
    return fresh;
  } catch {
    return {};
  }
}

export function getFreshCrowdReport(stationId) {
  if (!stationId) return null;
  const map = getLocalCrowdReportsMap();
  const entry = map[stationId];
  if (!entry || !entry.reportedAt) return null;
  const ageMs = Date.now() - entry.reportedAt;
  if (ageMs > REPORT_TTL_MS) return null;
  return {
    ...entry,
    ageMinutes: Math.max(0, Math.floor(ageMs / 60000)),
    ageTextTh: formatReportAgeTh(ageMs)
  };
}

export function formatReportAgeTh(ageMs) {
  const mins = Math.max(0, Math.floor(ageMs / 60000));
  if (mins < 1) return 'เมื่อสักครู่';
  if (mins < 60) return `${mins} นาทีที่แล้ว`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return remM > 0 ? `${hrs} ชม. ${remM} น. ที่แล้ว` : `${hrs} ชม. ที่แล้ว`;
}

export function getCrowdStatusLabelTh(status) {
  if (status === 'available') return 'ยืนยันตู้ว่างจริง';
  if (status === 'full') return 'ยืนยันตู้เต็ม / มีคิว';
  if (status === 'broken') return 'แจ้งหัวจ่ายชำรุด';
  return 'อัปเดตหน้างาน';
}

export async function submitCrowdReport(stationId, status, stationName = '') {
  if (!stationId || !status) return null;
  const entry = {
    stationId,
    stationName,
    status, // 'available' | 'full' | 'broken'
    reportedAt: Date.now()
  };

  const currentMap = getLocalCrowdReportsMap();
  currentMap[stationId] = entry;
  try {
    localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(currentMap));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ev-crowd-reports-updated'));
    }
  } catch {}

  // Optional Cross-Device Firebase Realtime Database Sync (when user configures a free RTDB URL)
  const cloudUrl = getCrowdCloudUrl();
  if (cloudUrl && /^https:\/\//i.test(cloudUrl)) {
    try {
      await fetch(`${cloudUrl}/ev_reports/${encodeURIComponent(stationId)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry)
      });
    } catch {
      // keep local report even if offline
    }
  }

  return entry;
}

export async function syncCrowdReportsFromCloud() {
  const cloudUrl = getCrowdCloudUrl();
  if (!cloudUrl || !/^https:\/\//i.test(cloudUrl)) return getLocalCrowdReportsMap();

  try {
    const res = await fetch(`${cloudUrl}/ev_reports.json`);
    if (!res.ok) return getLocalCrowdReportsMap();
    const remote = await res.json();
    if (!remote || typeof remote !== 'object') return getLocalCrowdReportsMap();

    const local = getLocalCrowdReportsMap();
    const merged = { ...local };
    const now = Date.now();
    for (const [id, entry] of Object.entries(remote)) {
      if (entry && entry.reportedAt && now - entry.reportedAt <= REPORT_TTL_MS) {
        if (!merged[id] || entry.reportedAt > merged[id].reportedAt) {
          merged[id] = entry;
        }
      }
    }
    localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(merged));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ev-crowd-reports-updated'));
    }
    return merged;
  } catch {
    return getLocalCrowdReportsMap();
  }
}
