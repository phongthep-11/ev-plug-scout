// Google Maps Link & Coordinate Parser for 3-Second New EV Charger Auto-Pinning
// Supports:
//  - https://www.google.com/maps/place/NAME/@13.8434,100.4034,17z/data=...!3d13.8434!4d100.4034
//  - https://maps.google.com/?q=13.8434,100.4034
//  - https://www.google.com/maps/search/?api=1&query=13.8434,100.4034
//  - Raw coordinates: "13.8434, 100.4034" or "13.8434 100.4034"
//  - Auto-detects Thai EV provider names from shared text/URL

const PROVIDER_KEYWORDS = [
  { provider: 'EV STATION PLUZ', re: /pluz|ptt|ปตท\.?\s*พลัส|ev\s*station/i },
  { provider: 'PEA VOLTA', re: /pea\s*volta|volta|การไฟฟ้าส่วนภูมิภาค/i },
  { provider: 'ELEXA (EGAT)', re: /elexa|elex|egat|การไฟฟ้าฝ่ายผลิต/i },
  { provider: 'ALTERVIM', re: /altervim|อัลเตอร์วิม|lotus|โลตัส|makro|แม็คโคร/i },
  { provider: 'EA ANYWHERE', re: /ea\s*anywhere|energy\s*absolute/i },
  { provider: 'REVERSHARGER', re: /reversharger|rever\s*sharger|byd/i },
  { provider: 'SHARGE', re: /sharge/i },
  { provider: 'SHELL RECHARGE', re: /shell\s*recharge|shell/i },
  { provider: 'EVOLT', re: /evolt/i },
  { provider: 'MEA EV', re: /mea\s*ev|การไฟฟ้านครหลวง/i },
  { provider: 'MG SUPER CHARGE', re: /mg\s*super|mg\s*ev/i },
  { provider: 'TESLA SUPERCHARGER', re: /tesla/i },
  { provider: 'ON-ION', re: /on-ion|onion/i },
  { provider: 'GWM HYPERCHARGE', re: /gwm|ora\s*charge/i }
];

function isValidThailandCoord(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 5.0 && lat <= 21.0 && lng >= 97.0 && lng <= 106.5;
}

export function detectProviderFromText(text) {
  const s = String(text || '');
  for (const item of PROVIDER_KEYWORDS) {
    if (item.re.test(s)) return item.provider;
  }
  return null;
}

export function detectPowerKwFromText(text) {
  const match = String(text || '').match(/(\d{2,3})\s*(?:kw|กิโลวัตต์)/i);
  if (!match) return null;
  const kw = Number(match[1]);
  return kw >= 7 && kw <= 480 ? kw : null;
}

export function parseGoogleMapsInput(rawInput) {
  const text = String(rawInput || '').trim();
  if (!text) return { ok: false, reason: 'empty' };

  let lat = null;
  let lng = null;
  let name = '';

  // 1. Exact pin marker coords in Google Maps data segment (!3dLAT!4dLNG)
  const pinMatch = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (pinMatch) {
    lat = parseFloat(pinMatch[1]);
    lng = parseFloat(pinMatch[2]);
  }

  // 2. Viewport / center coords (@LAT,LNG)
  if (lat == null) {
    const atMatch = text.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    if (atMatch) {
      lat = parseFloat(atMatch[1]);
      lng = parseFloat(atMatch[2]);
    }
  }

  // 3. Query params (?q=LAT,LNG or query=LAT,LNG or ll=LAT,LNG or center=LAT,LNG)
  if (lat == null) {
    const qMatch = text.match(/[?&](?:q|query|ll|center|destination)=(-?\d{1,2}\.\d+)(?:,|%2C|\s+)(-?\d{1,3}\.\d+)/i);
    if (qMatch) {
      lat = parseFloat(qMatch[1]);
      lng = parseFloat(qMatch[2]);
    }
  }

  // 4. Plain pasted coordinates anywhere in text (e.g. "13.8434, 100.4034")
  if (lat == null) {
    const rawCoordMatch = text.match(/\b(\d{1,2}\.\d{3,8})\s*[,\s]\s*(\d{2,3}\.\d{3,8})\b/);
    if (rawCoordMatch) {
      lat = parseFloat(rawCoordMatch[1]);
      lng = parseFloat(rawCoordMatch[2]);
    }
  }

  // Extract place name from /maps/place/<encoded-name>/
  const placeMatch = text.match(/\/maps\/place\/([^/@?]+)/i);
  if (placeMatch && placeMatch[1]) {
    try {
      name = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
    } catch {
      name = placeMatch[1].replace(/\+/g, ' ').trim();
    }
  }

  // Fallback name if user pasted shared message like "EV Station PluZ ปตท.บางบัวทอง https://..."
  if (!name) {
    const withoutUrl = text.replace(/https?:\/\/\S+/gi, '').replace(/\b\d{1,2}\.\d{3,8}\s*[,\s]\s*\d{2,3}\.\d{3,8}\b/g, '').trim();
    if (withoutUrl.length >= 3) {
      name = withoutUrl.slice(0, 72);
    }
  }

  const provider = detectProviderFromText(`${name} ${text}`);
  const powerKw = detectPowerKwFromText(`${name} ${text}`);

  if (lat != null && lng != null && isValidThailandCoord(lat, lng)) {
    return {
      ok: true,
      lat: Math.round(lat * 100000) / 100000,
      lng: Math.round(lng * 100000) / 100000,
      name,
      provider,
      powerKw
    };
  }

  // Detect short link (maps.app.goo.gl) where redirect cannot be expanded directly in client WebView
  if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(text)) {
    return {
      ok: false,
      isShortLink: true,
      name,
      provider,
      powerKw,
      reason:
        'ลิงก์แบบย่อ (maps.app.goo.gl) ถูกซ่อนพิกัดไว้ครับ แนะนำเปิดลิงก์นั้นใน Google Maps แล้วแตะค้างที่จุดปักหมุดเพื่อก๊อปตัวเลขพิกัด (เช่น 13.8434, 100.4034) หรือก๊อปลิงก์เต็มจากเบราว์เซอร์มาวางได้เลยครับ'
    };
  }

  return {
    ok: false,
    name,
    provider,
    powerKw,
    reason: 'ยังไม่พบตัวเลขพิกัดประเทศไทยในข้อความที่วาง ลองวางลิงก์ Google Maps เต็ม หรือพิกัดเช่น 13.8434, 100.4034 ครับ'
  };
}
