#!/usr/bin/env node
/**
 * EV Plug Scout - Thailand Nationwide EV Charging Station Sync Script
 * Parses GeoJSON exported from Geofabrik Thailand OSM (thailand-latest.osm.pbf)
 * via osmium-tool, deduplicates against curated stations, normalizes Thai EV
 * providers, power (kW), CCS2 sockets, and 77 provinces, then writes a compact
 * offline-friendly JSON feed to public/stations-thailand-live.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NATIONWIDE_STATIONS as ALL_STATIONS_FLAT } from '../src/data/thailandStations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'public', 'stations-thailand-live.json');

// 77 Thailand Provincial Centers (used when OSM tags lack addr:province)
const THAILAND_PROVINCES = [
  ['กรุงเทพมหานคร', 13.7563, 100.5018],
  ['นนทบุรี', 13.8621, 100.5144],
  ['ปทุมธานี', 14.0208, 100.525],
  ['สมุทรปราการ', 13.5991, 100.5998],
  ['สมุทรสาคร', 13.5475, 100.2744],
  ['สมุทรสงคราม', 13.4098, 100.0023],
  ['นครปฐม', 13.8199, 100.0622],
  ['พระนครศรีอยุธยา', 14.3532, 100.5689],
  ['อ่างทอง', 14.5896, 100.455],
  ['ลพบุรี', 14.7995, 100.6534],
  ['สิงห์บุรี', 14.8936, 100.3967],
  ['ชัยนาท', 15.1852, 100.1251],
  ['สระบุรี', 14.5289, 100.9101],
  ['ชลบุรี', 13.3611, 100.9847],
  ['ระยอง', 12.6814, 101.2816],
  ['จันทบุรี', 12.6113, 102.1039],
  ['ตราด', 12.2428, 102.5175],
  ['ฉะเชิงเทรา', 13.6904, 101.0779],
  ['ปราจีนบุรี', 14.0509, 101.3727],
  ['นครนายก', 14.2069, 101.213],
  ['สระแก้ว', 13.824, 102.0646],
  ['นครราชสีมา', 14.9799, 102.0978],
  ['บุรีรัมย์', 14.993, 103.1029],
  ['สุรินทร์', 14.8829, 103.4937],
  ['ศรีสะเกษ', 15.1186, 104.322],
  ['อุบลราชธานี', 15.2287, 104.8564],
  ['ยโสธร', 15.7926, 104.1453],
  ['ชัยภูมิ', 15.8068, 102.0315],
  ['อำนาจเจริญ', 15.8657, 104.6258],
  ['บึงกาฬ', 18.3609, 103.6464],
  ['หนองบัวลำภู', 17.2218, 102.426],
  ['ขอนแก่น', 16.4419, 102.836],
  ['อุดรธานี', 17.4138, 102.7872],
  ['เลย', 17.486, 101.7223],
  ['หนองคาย', 17.8783, 102.7413],
  ['มหาสารคาม', 16.1851, 103.3026],
  ['ร้อยเอ็ด', 16.0538, 103.652],
  ['กาฬสินธุ์', 16.4314, 103.5059],
  ['สกลนคร', 17.1546, 104.1348],
  ['นครพนม', 17.392, 104.7696],
  ['มุกดาหาร', 16.5425, 104.7209],
  ['เชียงใหม่', 18.7883, 98.9853],
  ['ลำพูน', 18.5745, 99.0087],
  ['ลำปาง', 18.2888, 99.4909],
  ['อุตรดิตถ์', 17.6201, 100.0993],
  ['แพร่', 18.1446, 100.1403],
  ['น่าน', 18.7756, 100.773],
  ['พะเยา', 19.1665, 99.9019],
  ['เชียงราย', 19.9105, 99.8406],
  ['แม่ฮ่องสอน', 19.302, 97.9654],
  ['นครสวรรค์', 15.693, 100.1226],
  ['อุทัยธานี', 15.3835, 100.0246],
  ['กำแพงเพชร', 16.4828, 99.5227],
  ['ตาก', 16.884, 99.1258],
  ['สุโขทัย', 17.0056, 99.8264],
  ['พิษณุโลก', 16.8211, 100.2659],
  ['พิจิตร', 16.4429, 100.3488],
  ['เพชรบูรณ์', 16.419, 101.1591],
  ['ราชบุรี', 13.5283, 99.8134],
  ['กาญจนบุรี', 14.0228, 99.5328],
  ['สุพรรณบุรี', 14.4745, 100.1177],
  ['เพชรบุรี', 13.1119, 99.9398],
  ['ประจวบคีรีขันธ์', 11.8124, 99.7973],
  ['นครศรีธรรมราช', 8.4304, 99.9631],
  ['กระบี่', 8.0863, 98.9063],
  ['พังงา', 8.4501, 98.5255],
  ['ภูเก็ต', 7.8804, 98.3923],
  ['สุราษฎร์ธานี', 9.1382, 99.3217],
  ['ระนอง', 9.9529, 98.6085],
  ['ชุมพร', 10.493, 99.18],
  ['สงขลา', 7.1756, 100.6143],
  ['สตูล', 6.6238, 100.0674],
  ['ตรัง', 7.5563, 99.6114],
  ['พัทลุง', 7.6167, 100.074],
  ['ปัตตานี', 6.8695, 101.2505],
  ['ยะลา', 6.5411, 101.2804],
  ['นราธิวาส', 6.4255, 101.8253]
];

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function resolveThailandProvince(lat, lng, rawProvince) {
  const cleaned = String(rawProvince || '').replace(/^จังหวัด\s*|^จ\.\s*/i, '').trim();
  if (cleaned) {
    const matched = THAILAND_PROVINCES.find(
      ([th]) => cleaned.includes(th) || th.includes(cleaned)
    );
    if (matched) return matched[0];
  }
  let best = 'ประเทศไทย';
  let minD = Infinity;
  for (const [name, pLat, pLng] of THAILAND_PROVINCES) {
    const d = haversineKm(lat, lng, pLat, pLng);
    if (d < minD) {
      minD = d;
      best = name;
    }
  }
  return best;
}

function extractCentroid(geometry) {
  if (!geometry || !geometry.coordinates) return null;
  const type = geometry.type;
  if (type === 'Point') {
    const [lng, lat] = geometry.coordinates;
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  const pts = [];
  const collect = (coords) => {
    if (!Array.isArray(coords) || coords.length === 0) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      pts.push(coords);
    } else {
      for (const c of coords) collect(c);
    }
  };
  collect(geometry.coordinates);
  if (pts.length === 0) return null;
  let sumLng = 0;
  let sumLat = 0;
  for (const [lng, lat] of pts) {
    sumLng += lng;
    sumLat += lat;
  }
  return { lat: sumLat / pts.length, lng: sumLng / pts.length };
}

function normalizeProvider(tags) {
  const combined = `${tags.operator || ''} ${tags.network || ''} ${tags.brand || ''} ${tags['name:th'] || ''} ${tags.name || ''}`.toUpperCase();
  if (/PLUZ|PTT|ปตท\.?\s*พลัส|OR\s*EV|\bEV\s*STATION\b/.test(combined)) return 'EV STATION PLUZ';
  if (/PEA\s*VOLTA|VOLTA|\bPEA\b|การไฟฟ้าส่วนภูมิภาค/.test(combined)) return 'PEA VOLTA';
  if (/ELEXA|ELEX|EGAT|การไฟฟ้าฝ่ายผลิต/.test(combined)) return 'ELEXA (EGAT)';
  if (/ALTERVIM|อัลเตอร์วิม/.test(combined)) return 'ALTERVIM';
  if (/MEA\s*EV|\bMEA\b|การไฟฟ้านครหลวง/.test(combined)) return 'MEA EV';
  if (/EA\s*ANYWHERE|ENERGY\s*ABSOLUTE|\bEA\b/.test(combined)) return 'EA ANYWHERE';
  if (/REVERSHARGER|REVER\s*SHARGER|BYD/.test(combined)) return 'REVERSHARGER';
  if (/SHELL\s*RECHARGE|SHELL/.test(combined)) return 'SHELL RECHARGE';
  if (/SHARGE/.test(combined)) return 'SHARGE';
  if (/TESLA/.test(combined)) return 'TESLA SUPERCHARGER';
  if (/MG\s*SUPER\s*CHARGE|MG\s*EV/.test(combined)) return 'MG SUPER CHARGE';
  if (/EVOLT/.test(combined)) return 'EVOLT';
  if (/GWM|ORA\s*CHARGE/.test(combined)) return 'GWM HYPERCHARGE';
  if (/ON-ION|ONION/.test(combined)) return 'ON-ION';
  if (/SPARK/.test(combined)) return 'SPARK EV';
  if (/HAUP/.test(combined)) return 'HAUP EV';

  const fallback = String(tags.operator || tags.network || tags.brand || 'EV CHARGER TH')
    .trim()
    .toUpperCase()
    .slice(0, 22);
  return fallback || 'EV CHARGER TH';
}

function parsePowerAndType(tags, provider, name) {
  const rawOutputs = [
    tags['socket:type2_combo:output'],
    tags['socket:ccs2:output'],
    tags['socket:chademo:output'],
    tags['socket:tesla_supercharger:output'],
    tags['socket:type2:output'],
    tags.output,
    tags.maxpower,
    name
  ]
    .filter(Boolean)
    .join(' ');

  const kwMatches = [...String(rawOutputs).matchAll(/(\d+(?:\.\d+)?)\s*(?:kw|กิโลวัตต์)/gi)];
  let powerKw = 0;
  for (const m of kwMatches) {
    const val = Math.round(parseFloat(m[1]));
    if (val >= 3 && val <= 600 && val > powerKw) powerKw = val;
  }

  const hasExplicitCcs2 = Boolean(
    tags['socket:type2_combo'] ||
      tags['socket:ccs2'] ||
      tags['socket:tesla_supercharger'] ||
      /CCS2|DC\s*FAST|SUPER\s*CHARGE|HYPERCHARGE/i.test(`${name} ${tags.description || ''}`)
  );

  const isMajorDcNetwork = [
    'EV STATION PLUZ',
    'PEA VOLTA',
    'ELEXA (EGAT)',
    'ALTERVIM',
    'REVERSHARGER',
    'TESLA SUPERCHARGER',
    'MG SUPER CHARGE',
    'SHELL RECHARGE',
    'GWM HYPERCHARGE',
    'SPARK EV'
  ].includes(provider);

  const isAcOnlyTagged =
    !hasExplicitCcs2 &&
    Boolean(tags['socket:type2'] || tags['socket:type2_cable']) &&
    powerKw > 0 &&
    powerKw <= 22;

  if (powerKw === 0) {
    if (provider === 'TESLA SUPERCHARGER') powerKw = 250;
    else if (provider === 'EV STATION PLUZ' || provider === 'ELEXA (EGAT)' || provider === 'ALTERVIM') powerKw = 120;
    else if (provider === 'PEA VOLTA' || provider === 'REVERSHARGER' || provider === 'MG SUPER CHARGE') powerKw = 120;
    else if (hasExplicitCcs2 || isMajorDcNetwork) powerKw = 120;
    else powerKw = 22;
  }

  const isCcs2 = !isAcOnlyTagged && (hasExplicitCcs2 || powerKw >= 40 || isMajorDcNetwork);

  const ccsCount = Number(tags['socket:type2_combo'] || tags['socket:ccs2'] || 0);
  const capCount = Number(tags.capacity || 0);
  const rawPlugs = ccsCount > 0 ? ccsCount : capCount > 0 ? capCount : isCcs2 ? 2 : 2;
  const plugs = Math.min(12, Math.max(1, Math.round(rawPlugs)));

  return { powerKw, isCcs2, plugs };
}

function scoreFeatureRichness(item, tags) {
  let score = 0;
  if (item.ccs) score += 20;
  if (item.kw >= 120) score += 15;
  else if (item.kw >= 50) score += 10;
  if (item.p !== 'EV CHARGER TH') score += 12;
  if (tags['name:th']) score += 8;
  if (tags.name) score += 5;
  if (tags['socket:type2_combo:output'] || tags.output) score += 6;
  if (tags.capacity) score += 4;
  return score;
}

function buildLiveStations(geojson) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  const candidates = [];

  for (let idx = 0; idx < features.length; idx++) {
    const feat = features[idx];
    const tags = feat?.properties || {};
    if (tags.amenity && tags.amenity !== 'charging_station') continue;

    // Exclude bicycle / scooter only stations when explicitly tagged
    if (tags.motorcar === 'no' && !tags['socket:type2_combo']) continue;
    if (tags.bicycle === 'yes' && tags.motorcar !== 'yes' && !tags['socket:type2_combo'] && !tags['socket:type2']) {
      continue;
    }

    const pos = extractCentroid(feat.geometry);
    if (!pos) continue;
    // Thailand geographic bounds check
    if (pos.lat < 5.5 || pos.lat > 20.6 || pos.lng < 97.2 || pos.lng > 105.8) continue;

    // Skip if already covered by our 119 curated stations (within 150m)
    const nearCurated = ALL_STATIONS_FLAT.some((cur) => {
      const cLat = cur.coordinates?.lat;
      const cLng = cur.coordinates?.lng;
      if (cLat == null || cLng == null) return false;
      return haversineKm(pos.lat, pos.lng, cLat, cLng) < 0.15;
    });
    if (nearCurated) continue;

    const provider = normalizeProvider(tags);
    const province = resolveThailandProvince(pos.lat, pos.lng, tags['addr:province'] || tags['addr:city']);
    const rawName = String(tags['name:th'] || tags.name || '').trim();
    const displayName = rawName
      ? rawName.slice(0, 72)
      : `${provider} (${province})`;

    const { powerKw, isCcs2, plugs } = parsePowerAndType(tags, provider, displayName);
    const addrParts = [tags['addr:street'], tags['addr:subdistrict'], tags['addr:district'], province]
      .filter(Boolean)
      .map((s) => String(s).trim());
    const address = (tags['addr:full'] || addrParts.join(' ') || `จ.${province}`).slice(0, 95);

    const osmId = String(feat.id || tags['@id'] || `f${idx}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const compact = {
      i: `osm-${osmId}`,
      n: displayName,
      p: provider,
      pr: province,
      la: Math.round(pos.lat * 100000) / 100000,
      lo: Math.round(pos.lng * 100000) / 100000,
      kw: powerKw,
      pl: plugs,
      ccs: isCcs2 ? 1 : 0,
      ad: address
    };

    candidates.push({ compact, score: scoreFeatureRichness(compact, tags) });
  }

  // Sort richest metadata first so spatial deduplication keeps the best OSM tag entry
  candidates.sort((a, b) => b.score - a.score);

  const deduped = [];
  for (const cand of candidates) {
    const isDup = deduped.some(
      (kept) => haversineKm(cand.compact.la, cand.compact.lo, kept.la, kept.lo) < 0.09
    );
    if (!isDup) deduped.push(cand.compact);
  }

  // Sort DC fast chargers first, then by power desc, then province
  deduped.sort((a, b) => b.ccs - a.ccs || b.kw - a.kw || a.pr.localeCompare(b.pr, 'th'));
  return deduped;
}

function main() {
  const inputArg = process.argv[2];
  if (inputArg === '--self-test') {
    const mockGeo = {
      type: 'FeatureCollection',
      features: [
        {
          id: 'node/1001',
          geometry: { type: 'Point', coordinates: [100.4123, 13.9123] },
          properties: {
            amenity: 'charging_station',
            name: 'EV Station PluZ - บางบัวทอง เปิดใหม่',
            operator: 'PTT OR',
            'socket:type2_combo': '4',
            'socket:type2_combo:output': '160 kW'
          }
        },
        {
          id: 'node/1002',
          geometry: { type: 'Point', coordinates: [100.4125, 13.9124] },
          properties: {
            amenity: 'charging_station',
            name: 'PluZ duplicate node'
          }
        },
        {
          id: 'way/2001',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [98.98, 18.79],
                [98.981, 18.79],
                [98.981, 18.791],
                [98.98, 18.791]
              ]
            ]
          },
          properties: {
            amenity: 'charging_station',
            operator: 'PEA VOLTA',
            'name:th': 'PEA VOLTA เชียงใหม่ ใหม่ล่าสุด',
            capacity: '3',
            'socket:type2_combo:output': '120 kW'
          }
        }
      ]
    };
    const result = buildLiveStations(mockGeo);
    console.log('SELF_TEST_OK count=', result.length, JSON.stringify(result));
    return;
  }

  if (!inputArg || !fs.existsSync(inputArg)) {
    console.error('Usage: node scripts/sync-thailand-osm.mjs <ev-raw.geojson>');
    process.exit(1);
  }

  const rawText = fs.readFileSync(inputArg, 'utf8');
  const geojson = JSON.parse(rawText);
  const stations = buildLiveStations(geojson);
  const dcCount = stations.filter((s) => s.ccs === 1).length;

  const now = new Date();
  const updatedDateTh = now.toLocaleDateString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  const payload = {
    version: 1,
    updatedAt: now.toISOString(),
    updatedDateTh,
    source: 'Geofabrik Thailand OpenStreetMap (Auto-Sync)',
    curatedCount: ALL_STATIONS_FLAT.length,
    totalCount: stations.length,
    dcCount,
    stations
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload), 'utf8');
  console.log(
    `SYNC_THAILAND_OSM_DONE: total=${stations.length} (DC=${dcCount}, AC=${stations.length - dcCount}) -> ${OUTPUT_PATH}`
  );
}

main();
