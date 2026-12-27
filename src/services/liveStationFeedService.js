// Live Nationwide Thailand EV Station Feed Service (Offline-First + Weekly Cloud Auto-Sync)
// Pulls compact stations-thailand-live.json generated weekly from Geofabrik Thailand OSM
// on GitHub Pages, caches in localStorage for instant offline startup, and expands cleanly.

import { getProviderAppLink } from '../utils/stationStatus';

const LIVE_FEED_CACHE_KEY = 'ev_plug_scout_live_thailand_feed_v1';
const CUSTOM_STATIONS_KEY = 'ev_plug_scout_custom_stations';
const LIVE_FEED_CLOUD_URL = 'https://phongthep-11.github.io/ev-plug-scout/stations-thailand-live.json';

const REGION_PROVINCE_MAP = {
  bkk: ['กรุงเทพมหานคร', 'นนทบุรี', 'ปทุมธานี', 'สมุทรปราการ', 'สมุทรสาคร', 'สมุทรสงคราม'],
  west: ['นครปฐม', 'ราชบุรี', 'กาญจนบุรี', 'สุพรรณบุรี'],
  east: ['ชลบุรี', 'ระยอง', 'จันทบุรี', 'ตราด', 'ฉะเชิงเทรา', 'ปราจีนบุรี', 'สระแก้ว', 'นครนายก'],
  south: [
    'เพชรบุรี', 'ประจวบคีรีขันธ์', 'ชุมพร', 'ระนอง', 'สุราษฎร์ธานี', 'พังงา', 'ภูเก็ต',
    'กระบี่', 'นครศรีธรรมราช', 'ตรัง', 'พัทลุง', 'สงขลา', 'สตูล', 'ปัตตานี', 'ยะลา', 'นราธิวาส'
  ],
  northeast: [
    'นครราชสีมา', 'บุรีรัมย์', 'สุรินทร์', 'ศรีสะเกษ', 'อุบลราชธานี', 'ยโสธร', 'ชัยภูมิ',
    'อำนาจเจริญ', 'บึงกาฬ', 'หนองบัวลำภู', 'ขอนแก่น', 'อุดรธานี', 'เลย', 'หนองคาย',
    'มหาสารคาม', 'ร้อยเอ็ด', 'กาฬสินธุ์', 'สกลนคร', 'นครพนม', 'มุกดาหาร'
  ],
  north: [
    'พระนครศรีอยุธยา', 'อ่างทอง', 'ลพบุรี', 'สิงห์บุรี', 'ชัยนาท', 'สระบุรี',
    'เชียงใหม่', 'ลำพูน', 'ลำปาง', 'อุตรดิตถ์', 'แพร่', 'น่าน', 'พะเยา', 'เชียงราย',
    'แม่ฮ่องสอน', 'นครสวรรค์', 'อุทัยธานี', 'กำแพงเพชร', 'ตาก', 'สุโขทัย', 'พิษณุโลก', 'พิจิตร', 'เพชรบูรณ์'
  ]
};

export function inferStationRegion(province = '', lat = 13.75, lng = 100.5) {
  const cleanProv = String(province || '').trim();
  if (cleanProv) {
    for (const [regionId, list] of Object.entries(REGION_PROVINCE_MAP)) {
      if (list.some((p) => cleanProv.includes(p) || p.includes(cleanProv))) {
        return regionId;
      }
    }
  }
  if (lat < 13.45 && lng < 100.35) return 'south';
  if (lat < 13.95 && lng >= 100.8) return 'east';
  if (lat >= 14.3 && lng >= 101.0) return 'northeast';
  if (lat >= 14.2) return 'north';
  if (lng < 100.25) return 'west';
  return 'bkk';
}

function getProviderThemeByName(provider) {
  const p = String(provider || '').toUpperCase();
  if (p.includes('PLUZ')) {
    return { bg: 'bg-teal-950/70', text: 'text-emerald-300', border: 'border-emerald-600/40', accent: '#10b981' };
  }
  if (p.includes('PEA') || p.includes('VOLTA')) {
    return { bg: 'bg-purple-950/70', text: 'text-purple-300', border: 'border-purple-600/40', accent: '#a855f7' };
  }
  if (p.includes('MEA')) {
    return { bg: 'bg-amber-950/70', text: 'text-amber-300', border: 'border-amber-500/45', accent: '#f59e0b' };
  }
  if (p.includes('ELEXA') || p.includes('EGAT')) {
    return { bg: 'bg-cyan-950/70', text: 'text-cyan-300', border: 'border-cyan-600/40', accent: '#06b6d4' };
  }
  if (p.includes('ALTERVIM')) {
    return { bg: 'bg-lime-950/70', text: 'text-lime-300', border: 'border-lime-600/40', accent: '#84cc16' };
  }
  if (p.includes('EA ANYWHERE') || /\bEA\b/.test(p)) {
    return { bg: 'bg-blue-950/70', text: 'text-blue-300', border: 'border-blue-500/45', accent: '#3b82f6' };
  }
  if (p.includes('REVER') || p.includes('SHARGE') || p.includes('SHELL')) {
    return { bg: 'bg-rose-950/70', text: 'text-rose-300', border: 'border-rose-600/40', accent: '#f43f5e' };
  }
  if (p.includes('TESLA')) {
    return { bg: 'bg-red-950/70', text: 'text-red-300', border: 'border-red-500/45', accent: '#ef4444' };
  }
  return { bg: 'bg-sky-950/70', text: 'text-sky-300', border: 'border-sky-500/40', accent: '#38bdf8' };
}

function getDefaultPricingByProvider(provider, isCcs2) {
  const p = String(provider || '').toUpperCase();
  if (p.includes('PLUZ')) {
    return { onPeak: '7.50 บาท/kWh', offPeak: '4.50 บาท/kWh', note: 'อัปเดตอัตโนมัติจากแผนที่ประเทศไทย (เช็กเรทจริงในแอป PluZ)' };
  }
  if (p.includes('PEA') || p.includes('VOLTA')) {
    return { onPeak: '7.90 บาท/kWh', offPeak: '4.50 บาท/kWh', note: 'อัปเดตอัตโนมัติจากแผนที่ประเทศไทย (เช็กเรทจริงในแอป PEA VOLTA)' };
  }
  if (p.includes('ELEXA')) {
    return { onPeak: '7.50 บาท/kWh', offPeak: '4.70 บาท/kWh', note: 'อัปเดตอัตโนมัติจากแผนที่ประเทศไทย (เช็กเรทจริงในแอป EleXA)' };
  }
  if (p.includes('ALTERVIM')) {
    return { onPeak: '7.50 บาท/kWh', offPeak: '5.50 บาท/kWh', note: 'อัปเดตอัตโนมัติจากแผนที่ประเทศไทย (เช็กเรทจริงในแอป Altervim)' };
  }
  return {
    onPeak: isCcs2 ? '7.50 บาท/kWh' : '6.50 บาท/kWh',
    offPeak: isCcs2 ? '4.70 บาท/kWh' : '4.50 บาท/kWh',
    note: 'ซิงก์อัตโนมัติจากแผนที่ประเทศไทย (กรุณาเช็กเรทและสถานะสดในแอปค่าย)'
  };
}

export function expandCompactLiveStation(raw) {
  if (!raw || raw.la == null || raw.lo == null) return null;
  const provider = raw.p || 'EV CHARGER TH';
  const powerKw = Math.max(7, Number(raw.kw) || 22);
  const isCcs2 = raw.ccs === 1 || powerKw >= 40;
  const totalPlugs = Math.max(1, Number(raw.pl) || 2);
  const appLink = getProviderAppLink(provider);
  const plugType = isCcs2 ? 'CCS2' : 'Type 2 AC';
  const powerLabel = `${powerKw} kW ${isCcs2 ? 'DC' : 'AC'}`;
  const lat = Number(raw.la);
  const lng = Number(raw.lo);
  const province = raw.pr || 'ประเทศไทย';

  return {
    id: raw.i || `live-${raw.la}-${raw.lo}`,
    isAutoSynced: true,
    region: inferStationRegion(province, lat, lng),
    province,
    name: raw.n || `${provider} (${province})`,
    googleMapsQuery: `${raw.n || provider} ${raw.la},${raw.lo}`,
    provider,
    providerTheme: getProviderThemeByName(provider),
    power: powerLabel,
    powerKw,
    availablePlugs: totalPlugs,
    totalPlugs,
    waitingQueue: 0,
    status: 'available',
    distanceKm: null,
    travelTime: 'รอพิกัด GPS',
    address: raw.ad || `จ.${province}`,
    coordinates: { lat, lng },
    plugs: Array.from({ length: totalPlugs }, (_, idx) => ({
      id: idx + 1,
      type: plugType,
      power: powerLabel,
      status: 'available',
      car: null
    })),
    pricing: getDefaultPricingByProvider(provider, isCcs2),
    amenities: [isCcs2 ? 'ตู้ชาร์จ DC เปิดใหม่ (ซิงก์อัตโนมัติ)' : 'ตู้ชาร์จ AC (ซิงก์อัตโนมัติ)'],
    providerAppUrl: appLink.openUrl
  };
}

export function readCachedLiveFeedRaw() {
  try {
    const text = localStorage.getItem(LIVE_FEED_CACHE_KEY);
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (parsed && Array.isArray(parsed.stations)) return parsed;
  } catch {}
  return null;
}

export function loadCachedLiveStations() {
  const cached = readCachedLiveFeedRaw();
  if (!cached || !Array.isArray(cached.stations)) return [];
  return cached.stations.map(expandCompactLiveStation).filter(Boolean);
}

export function getLiveFeedMeta() {
  const cached = readCachedLiveFeedRaw();
  if (!cached) {
    return {
      totalCount: 0,
      dcCount: 0,
      updatedAt: null,
      updatedDateTh: 'ยังไม่ได้ซิงก์จาก Cloud',
      lastFetchedAt: null,
      source: 'Geofabrik Thailand OSM'
    };
  }
  return {
    totalCount: cached.totalCount ?? cached.stations?.length ?? 0,
    dcCount: cached.dcCount ?? 0,
    updatedAt: cached.updatedAt || null,
    updatedDateTh: cached.updatedDateTh || 'อัปเดตล่าสุดแล้ว',
    lastFetchedAt: cached.lastFetchedAt || null,
    source: cached.source || 'Geofabrik Thailand OSM'
  };
}

export function loadCustomStationsFromStorage() {
  try {
    const raw = localStorage.getItem(CUSTOM_STATIONS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((s) => s && s.coordinates?.lat != null && s.coordinates?.lng != null)
      .map((s) => {
        const appLink = getProviderAppLink(s.provider, s.providerAppUrl);
        return {
          ...s,
          isCustom: true,
          providerAppUrl:
            s.providerAppUrl && s.providerAppUrl !== 'https://www.google.com/maps'
              ? s.providerAppUrl
              : appLink.openUrl
        };
      });
  } catch {
    return [];
  }
}

export function mergeStationCatalogs(curatedList = [], liveList = [], customList = []) {
  const seen = new Set();
  const merged = [];

  // 1. User custom pinned stations first (always highest priority)
  for (const st of customList) {
    if (!st?.id || seen.has(st.id)) continue;
    seen.add(st.id);
    merged.push(st);
  }
  // 2. Curated verified Thailand highway & urban hubs
  for (const st of curatedList) {
    if (!st?.id || seen.has(st.id)) continue;
    seen.add(st.id);
    merged.push(st);
  }
  // 3. Weekly auto-synced nationwide Geofabrik Thailand OSM stations
  for (const st of liveList) {
    if (!st?.id || seen.has(st.id)) continue;
    seen.add(st.id);
    merged.push(st);
  }

  return merged;
}

export async function syncThailandLiveFeed({ force = false } = {}) {
  try {
    const cached = readCachedLiveFeedRaw();
    const lastFetchedMs = cached?.lastFetchedAt ? new Date(cached.lastFetchedAt).getTime() : 0;
    // Skip redundant network hit if already synced within 6 hours unless user pressed manual sync
    if (!force && cached && cached.stations?.length > 0 && Date.now() - lastFetchedMs < 6 * 3600 * 1000) {
      return {
        ok: true,
        fromCache: true,
        totalCount: cached.stations.length,
        dcCount: cached.dcCount || 0,
        updatedDateTh: cached.updatedDateTh || ''
      };
    }

    const cacheBuster = `?t=${Math.floor(Date.now() / 60000)}`;
    const urls = [];
    if (typeof window !== 'undefined' && window.location?.protocol?.startsWith('http')) {
      urls.push(`./stations-thailand-live.json${cacheBuster}`);
    }
    urls.push(`${LIVE_FEED_CLOUD_URL}${cacheBuster}`);

    let payload = null;
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const data = await res.json();
        if (data && Array.isArray(data.stations)) {
          // Prefer a populated feed if local bundle only has placeholder 0
          if (data.stations.length > 0 || !payload) {
            payload = data;
          }
          if (data.stations.length > 0) break;
        }
      } catch {
        // try next source
      }
    }

    if (!payload) {
      return { ok: false, error: 'ไม่สามารถเชื่อมต่อฐานข้อมูล Cloud ได้ (กำลังใช้ข้อมูลออฟไลน์ในเครื่อง)' };
    }

    const toStore = {
      ...payload,
      lastFetchedAt: new Date().toISOString()
    };

    try {
      localStorage.setItem(LIVE_FEED_CACHE_KEY, JSON.stringify(toStore));
    } catch (storageErr) {
      console.warn('Live feed localStorage quota warn:', storageErr);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ev-live-feed-updated'));
    }

    return {
      ok: true,
      fromCache: false,
      totalCount: payload.stations.length,
      dcCount: payload.dcCount || 0,
      updatedDateTh: payload.updatedDateTh || ''
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'ซิงก์ไม่สำเร็จ' };
  }
}
