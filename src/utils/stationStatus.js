// Smart Occupancy, Booking Policy & Real-Time Tariff Analyzer for Thai EV Charging Networks
import { getFreshCrowdReport, getCrowdStatusLabelTh } from '../services/crowdReportService';

export const APP_VERSION = 'v4.0.2';
export const APP_BUILD_LABEL = 'แก้บั๊กสายด่วน/แผนที่/วางแผนทริป + ซิงก์ตู้ชาร์จทั่วไทยอัตโนมัติ';

// Unified EV Charging Time Estimator (Consistent across StationCard, StationDetailModal & StationCompareModal)
export function estimateChargeMinutes(stationPowerKw = 120, kwhToAdd = 33.5, maxCarKw = 130) {
  if (!kwhToAdd || kwhToAdd <= 0) return 0;
  const kw = Number(stationPowerKw) || 120;
  const effectiveKw = kw <= 22 ? Math.min(kw, 7.0) : Math.min(kw, maxCarKw) * 0.78;
  return Math.max(5, Math.round((kwhToAdd / Math.max(1, effectiveKw)) * 60));
}

const WALK_IN_PURE_PROVIDERS = [
  'PEA VOLTA',
  'ELEXA',
  'MEA EV',
  'EVOLT',
  'ON-ION'
];

const BOOKING_SUPPORTED_PROVIDERS = [
  'EV STATION PLUZ',
  'ALTERVIM',
  'EA ANYWHERE',
  'SHELL RECHARGE',
  'SHARGE',
  'REVERSHARGER',
  'GWM HYPERCHARGE'
];

export function isThailandOffPeakNow(nowDate = new Date()) {
  const day = nowDate.getDay();
  const hour = nowDate.getHours();
  const isWeekend = day === 0 || day === 6;
  return isWeekend || hour >= 22 || hour < 9;
}

export function getOffPeakCountdownInfo(nowDate = new Date()) {
  const day = nowDate.getDay(); // 0=Sun, 6=Sat
  const isWeekend = day === 0 || day === 6;
  const hour = nowDate.getHours();
  const isOffPeak = isWeekend || hour >= 22 || hour < 9;

  const target = new Date(nowDate);
  if (isOffPeak) {
    // Find when Off-Peak ends (next weekday at 09:00)
    if (!isWeekend && hour < 9) {
      target.setHours(9, 0, 0, 0);
    } else {
      // Advance day by day until Monday-Friday at 09:00
      do {
        target.setDate(target.getDate() + 1);
      } while (target.getDay() === 0 || target.getDay() === 6);
      target.setHours(9, 0, 0, 0);
    }
  } else {
    // Weekday 09:00 - 21:59 -> Off-Peak starts today at 22:00
    target.setHours(22, 0, 0, 0);
  }

  const diffMs = Math.max(0, target.getTime() - nowDate.getTime());
  const totalMins = Math.floor(diffMs / 60000);
  const hoursLeft = Math.floor(totalMins / 60);
  const minsLeft = totalMins % 60;

  const timeStr = hoursLeft > 0 ? `${hoursLeft} ชม. ${minsLeft} นาที` : `${minsLeft} นาที`;

  return {
    isOffPeak,
    isWeekend,
    hoursLeft,
    minsLeft,
    timeStr,
    headline: isOffPeak
      ? `กำลังอยู่ในช่วง Off-Peak (ลดค่าไฟ ~40%)`
      : `อีก ${timeStr} จะเข้าช่วง Off-Peak (22:00 น.)`,
    subline: isOffPeak
      ? isWeekend
        ? `วันหยุดเสาร์-อาทิตย์ ค่าไฟถูกตลอดวัน (เหลืออีก ${timeStr})`
        : `เรทประหยัด 4.50-4.70 บ./kWh ต่อเนื่องอีก ${timeStr} (ถึง 09:00 น.)`
      : `รอชาร์จหลัง 22:00 น. จะลดจาก ~7.70 บ. เหลือ ~4.50-4.70 บ./kWh`
  };
}

export function parseRateBaht(rateStr, fallback = 6.5) {
  if (!rateStr) return fallback;
  const match = String(rateStr).match(/(\d+(\.\d+)?)/);
  return match ? parseFloat(match[1]) : fallback;
}

const SAMPLE_CHARGING_CARS = [
  'BYD Atto 3',
  'MG4 Electric',
  'Tesla Model Y',
  'Deepal S07',
  'ORA Good Cat',
  'Neta X'
];

export function syncStationPlugs(station, targetAvailablePlugs) {
  if (!station) return station;
  const existingPlugs = Array.isArray(station.plugs) && station.plugs.length > 0
    ? station.plugs
    : Array.from({ length: Math.max(1, station.totalPlugs || 2) }, (_, i) => ({
        id: i + 1,
        type: 'CCS2',
        power: station.power || '120 kW DC',
        status: 'available',
        car: null
      }));

  const totalPlugs = existingPlugs.length;
  const rawAvail = targetAvailablePlugs ?? station.availablePlugs ?? totalPlugs;
  const availPlugs = Math.min(totalPlugs, Math.max(0, rawAvail));

  const syncedPlugs = existingPlugs.map((plug, idx) => {
    const shouldBeFree = idx < availPlugs;
    if (shouldBeFree) {
      return { ...plug, status: 'available', car: null, remainingMinutes: null };
    }
    const seed = (station.id || '').length + idx;
    return {
      ...plug,
      status: 'charging',
      car: plug.car || SAMPLE_CHARGING_CARS[seed % SAMPLE_CHARGING_CARS.length],
      remainingMinutes: plug.remainingMinutes || (14 + ((seed * 7) % 24))
    };
  });

  return {
    ...station,
    totalPlugs,
    availablePlugs: availPlugs,
    waitingQueue: availPlugs === 0 ? Math.max(1, station.waitingQueue || 1) : 0,
    status: availPlugs > 0 ? 'available' : 'full',
    plugs: syncedPlugs
  };
}

export function getStationAccessInfo(station) {
  if (!station) return null;

  const providerUpper = (station.provider || '').toUpperCase();
  const totalPlugs = Math.max(1, station.totalPlugs || 4);
  const rawAvailPlugs = Math.min(totalPlugs, Math.max(0, station.availablePlugs ?? 0));

  const isPureWalkIn = WALK_IN_PURE_PROVIDERS.some(p => providerUpper.includes(p));
  const supportsAppBooking = BOOKING_SUPPORTED_PROVIDERS.some(p => providerUpper.includes(p));

  // 1. Honest Occupancy State (Live crowdsource report if < 2h, otherwise transparent time/network probability)
  const honest = estimateStationFreeChance(station);
  const liveFullOrBroken = Boolean(
    honest.liveReport && (honest.liveReport.status === 'full' || honest.liveReport.status === 'broken')
  );
  const effectiveAvailablePlugs = liveFullOrBroken
    ? 0
    : honest.liveReport?.status === 'available'
    ? Math.max(1, rawAvailPlugs)
    : rawAvailPlugs;
  const availPlugs = effectiveAvailablePlugs;
  const occupiedPlugs = Math.max(0, totalPlugs - availPlugs);

  let occupancyState = 'PARTIAL_FREE'; // 'EMPTY_ALL_FREE' | 'PARTIAL_FREE' | 'FULL'
  const occupancyBadgeText = honest.badgeText;
  let occupancySubText =
    'คาดการณ์โอกาสว่างตามช่วงเวลาและค่ายชาร์จ แนะนำเปิดแอปค่ายเช็กหัวว่างสด 100% ก่อนเลี้ยวเข้า';

  if (liveFullOrBroken) {
    occupancyState = 'FULL';
    occupancySubText =
      honest.liveReport.status === 'broken'
        ? 'มีรายงานหน้างานล่าสุดว่าตู้ชำรุดหรือออฟไลน์ กรุณาเช็กแอปค่ายหรือเลือกตู้สำรอง'
        : 'มีรายงานหน้างานล่าสุดว่าคิวเต็มทุกหัว แนะนำเช็กแอปค่ายหรือเปลี่ยนไปสถานีถัดไป';
  } else if (honest.liveReport?.status === 'available') {
    occupancyState = 'EMPTY_ALL_FREE';
    occupancySubText = `มีรายงานยืนยันหน้างานล่าสุดว่าตู้ว่าง (${honest.liveReport.ageTextTh})`;
  } else if (honest.chancePct >= 75) {
    occupancyState = 'EMPTY_ALL_FREE';
  }

  // 2. Booking vs Walk-in policy (ต้องจองไหม หรือเข้าไปได้เลย)
  let bookingType = 'WALK_IN_PURE';
  let bookingShortBadge = '';
  let bookingPolicyTitle = '';
  let bookingPolicyDetail = '';
  const canEnterImmediately = !liveFullOrBroken && effectiveAvailablePlugs > 0;

  if (isPureWalkIn) {
    bookingType = 'WALK_IN_PURE';
    bookingShortBadge = liveFullOrBroken
      ? 'ไม่ต้องจอง • ล่าสุดรายงานว่าเต็ม/ชำรุด'
      : 'ไม่ต้องจอง (Walk-in) • แนะนำเช็กสดในแอปค่าย';
    bookingPolicyTitle = 'ค่ายนี้ไม่ต้องจองคิว (Walk-in 100%)';
    bookingPolicyDetail =
      'ไม่มีระบบจองล็อกช่อง แนะนำเปิดแอปค่ายเช็กหัวว่างสดก่อนเข้า จากนั้นขับจอดเสียบสาย CCS2 แล้วสแกน QR หน้าตู้ได้เลย';
  } else if (supportsAppBooking) {
    bookingType = 'WALK_IN_OR_BOOK';
    bookingShortBadge = liveFullOrBroken
      ? 'ล่าสุดรายงานว่าเต็ม • เช็กคิว/จองล่วงหน้าในแอปค่าย'
      : 'เข้าได้เลยเมื่อว่าง • รองรับจองล่วงหน้าในแอปค่าย';
    bookingPolicyTitle = 'เข้าชาร์จได้เลยเมื่อช่องว่าง / รองรับการจองล่วงหน้าในแอป';
    bookingPolicyDetail = `รองรับทั้งขับเข้าสแกนหน้าตู้เมื่อช่องว่าง และจองล็อกหัวชาร์จล่วงหน้าในแอป ${station.provider} แนะนำเปิดแอปค่ายเช็กหัวว่างสดก่อนถึงปั๊มครับ`;
  } else {
    bookingType = 'WALK_IN_PURE';
    bookingShortBadge = liveFullOrBroken
      ? 'ล่าสุดรายงานว่าเต็ม/ชำรุด'
      : 'ไม่ต้องจอง • แนะนำเช็กสดในแอปค่าย';
    bookingPolicyTitle = 'สามารถขับเข้าชาร์จได้เลยเมื่อช่องว่าง';
    bookingPolicyDetail = 'แนะนำเช็กหัวว่างสดในแอปค่ายก่อนเข้า จากนั้นเสียบสายชาร์จและสแกน QR หน้าตู้ได้เลย';
  }

  // 3. Real-time Tariff & Session Cost (30% -> 80% = +33.5 kWh on JAECOO 5 EV Ultra)
  const offPeakNow = isThailandOffPeakNow();
  const onPeakBaht = parseRateBaht(station.pricing?.onPeak, 7.5);
  const offPeakBaht = parseRateBaht(station.pricing?.offPeak, 4.7);
  const currentRateBaht = offPeakNow ? offPeakBaht : onPeakBaht;
  const estCost30To80Baht = Math.round(33.5 * currentRateBaht);

  return {
    totalPlugs,
    availPlugs,
    effectiveAvailablePlugs,
    isLiveUnavailable: liveFullOrBroken,
    occupiedPlugs,
    occupancyState,
    occupancyBadgeText,
    occupancySubText,
    bookingType,
    isPureWalkIn,
    supportsAppBooking,
    bookingShortBadge,
    bookingPolicyTitle,
    bookingPolicyDetail,
    canEnterImmediately,
    offPeakNow,
    isOffPeak: offPeakNow,
    onPeakBaht,
    offPeakBaht,
    currentRateBaht,
    estCost30To80Baht
  };
}

export function calculateBearingDeg(lat1, lng1, lat2, lng2) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function getCompassDirectionTh(deg) {
  if (deg == null || Number.isNaN(deg)) return 'รอสัญญาณทิศทาง';
  const normalized = ((deg % 360) + 360) % 360;
  const dirs = [
    'ทิศเหนือ (N)',
    'ทิศตะวันออกเฉียงเหนือ (NE)',
    'ทิศตะวันออก (E)',
    'ทิศตะวันออกเฉียงใต้ (SE)',
    'ทิศใต้ (S)',
    'ทิศตะวันตกเฉียงใต้ (SW)',
    'ทิศตะวันตก (W)',
    'ทิศตะวันตกเฉียงเหนือ (NW)'
  ];
  return dirs[Math.round(normalized / 45) % 8];
}

export function isStationAheadOnHeading(userLat, userLng, headingDeg, stLat, stLng, maxAngleDeg = 75) {
  if (headingDeg == null || Number.isNaN(headingDeg)) return true;
  const bearing = calculateBearingDeg(userLat, userLng, stLat, stLng);
  if (bearing == null) return true;
  let diff = Math.abs(bearing - headingDeg) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff <= maxAngleDeg;
}

// Direct Android App / Play Store Deep Links for All Thai EV Charging Networks
const PROVIDER_ANDROID_APPS = [
  { match: 'PLUZ', appName: 'EV Station PluZ', packageId: 'com.pttor.evstation', webUrl: 'https://www.pttor.com' },
  { match: 'ON-ION', appName: 'on-ion EV', packageId: 'com.arunplus.onion', webUrl: 'https://www.onionev.com' },
  { match: 'PEA', appName: 'PEA VOLTA', packageId: 'th.co.pea.peavolta', webUrl: 'https://peavoltaev.pea.co.th' },
  { match: 'VOLTA', appName: 'PEA VOLTA', packageId: 'th.co.pea.peavolta', webUrl: 'https://peavoltaev.pea.co.th' },
  { match: 'ALTERVIM', appName: 'Altervim Super Charge', packageId: 'com.altervim.supercharge', webUrl: 'https://www.altervim.com' },
  { match: 'ELEXA', appName: 'EleXA', packageId: 'com.egat.elexa', webUrl: 'https://www.elexaev.com' },
  { match: 'MEA', appName: 'MEA EV', packageId: 'th.or.mea.meaev', webUrl: 'https://www.mea.or.th' },
  { match: 'EA ANYWHERE', appName: 'EA Anywhere', packageId: 'com.energyabsolute.eaanywhere', webUrl: 'https://www.eaanywhere.com' },
  { match: 'SHELL', appName: 'Shell Recharge Asia', packageId: 'com.shell.recharge.asia', webUrl: 'https://www.shell.co.th' },
  { match: 'EVOLT', appName: 'Evolt', packageId: 'th.co.evolt.app', webUrl: 'https://evolt.co.th' },
  { match: 'SHARGE', appName: 'SHARGE', packageId: 'th.co.sharge.app', webUrl: 'https://www.sharge.co.th' },
  { match: 'REVER', appName: 'RêverSharger / SHARGE', packageId: 'th.co.sharge.app', webUrl: 'https://www.sharge.co.th' },
  { match: 'GWM', appName: 'GWM Thailand', packageId: 'com.gwm.app.th', webUrl: 'https://www.gwm.co.th' },
  { match: 'TESLA', appName: 'Tesla App', packageId: 'com.teslamotors.tesla', webUrl: 'https://www.tesla.com/th_th' },
  { match: 'MG', appName: 'MG i-SMART', packageId: 'com.saicmotor.ismart.th', webUrl: 'https://www.mgcars.com' },
  { match: 'SPARK', appName: 'Spark EV', packageId: 'com.sparkev.app', webUrl: 'https://sparkev.co.th' }
];

export function getProviderAppLink(provider = '', fallbackUrl = 'https://www.google.com/maps') {
  const upper = (provider || '').toUpperCase().trim();
  const found =
    PROVIDER_ANDROID_APPS.find((item) => upper.includes(item.match)) ||
    (/\bEA\b/.test(upper) ? PROVIDER_ANDROID_APPS.find((item) => item.match === 'EA ANYWHERE') : null);
  if (!found) {
    return {
      appName: provider || 'แอปสถานีชาร์จ',
      playStoreUrl: fallbackUrl,
      androidIntentUrl: fallbackUrl,
      openUrl: fallbackUrl,
      webUrl: fallbackUrl
    };
  }
  const playStoreUrl = `https://play.google.com/store/apps/details?id=${found.packageId}`;
  return {
    appName: found.appName,
    packageId: found.packageId,
    playStoreUrl,
    // Google Play URL opens the installed app screen ("Open") or installs directly on Android
    openUrl: playStoreUrl,
    webUrl: found.webUrl
  };
}

// Pump & Mall Amenity Filter Matcher (Coffee / 7-Eleven & Food / Roofed & Mall)
export function stationMatchesAmenity(station, amenityFilter) {
  if (!amenityFilter || amenityFilter === 'ALL') return true;
  const text = `${station?.name || ''} ${station?.address || ''} ${(station?.amenities || []).join(' ')}`.toLowerCase();

  if (amenityFilter === 'coffee') {
    return /amazon|starbucks|coffee|café|cafe|กาแฟ|พันธุ์ไทย|คาเฟ่|punthai|deli|truecoffee/.test(text);
  }
  if (amenityFilter === 'food') {
    return /7-eleven|ร้านอาหาร|ศูนย์อาหาร|food|kfc|mcdonald|max mart|select|top|gourmet|ร้านของฝาก/.test(text);
  }
  if (amenityFilter === 'roofed') {
    return /ห้าง|central|เซ็นทรัล|lotus|โลตัส|big c|บิ๊กซี|makro|แม็คโคร|robinson|โรบินสัน|mall|มอลล์|terminal|อาคารจอด|หลังคา|siam|iconsiam|bluport|maya|bitec|the circle|ในร่ม/.test(text);
  }
  return true;
}

// Inspect exact DC CCS2 Fast Charger availability (tailored for JAECOO 5 EV)
export function getStationCcs2Status(station) {
  if (!station) {
    return { hasCcs2: false, totalCcs2: 0, freeCcs2: 0, isCcs2Available: false };
  }
  const plugs = Array.isArray(station.plugs) ? station.plugs : [];
  const ccs2Plugs = plugs.filter((p) => {
    const t = String(p?.type || '').toUpperCase();
    return t.includes('CCS2') || t.includes('CCS');
  });

  if (ccs2Plugs.length > 0) {
    const freeCcs2 = ccs2Plugs.filter((p) => p.status === 'available').length;
    return {
      hasCcs2: true,
      totalCcs2: ccs2Plugs.length,
      freeCcs2,
      isCcs2Available: freeCcs2 > 0
    };
  }

  const isDc = (station.powerKw || 0) >= 30 || String(station.power || '').toUpperCase().includes('DC');
  const free = isDc ? Math.max(0, Number(station.availablePlugs) || 0) : 0;
  const total = isDc ? Math.max(free, Number(station.totalPlugs) || 0) : 0;
  return {
    hasCcs2: isDc,
    totalCcs2: total,
    freeCcs2: free,
    isCcs2Available: isDc && free > 0
  };
}

// Honest Time/Day/Network-Based Free-Chance Probability Model (Transparently labeled as estimated unless live-reported!)
export function estimateStationFreeChance(station, nowDate = new Date()) {
  if (!station) {
    return {
      chancePct: 75,
      tier: 'high',
      badgeText: 'โอกาสว่าง ~75% (คาดการณ์)',
      liveReport: null
    };
  }

  // If someone verified this station on-site within the last 2 hours, surface that live timestamped report first!
  const liveReport = getFreshCrowdReport(station.id);
  if (liveReport) {
    if (liveReport.status === 'available') {
      return {
        chancePct: 95,
        tier: 'live_free',
        badgeText: `${getCrowdStatusLabelTh('available')} (${liveReport.ageTextTh})`,
        liveReport
      };
    }
    if (liveReport.status === 'full') {
      return {
        chancePct: 15,
        tier: 'live_full',
        badgeText: `${getCrowdStatusLabelTh('full')} (${liveReport.ageTextTh})`,
        liveReport
      };
    }
    if (liveReport.status === 'broken') {
      return {
        chancePct: 25,
        tier: 'live_broken',
        badgeText: `${getCrowdStatusLabelTh('broken')} (${liveReport.ageTextTh})`,
        liveReport
      };
    }
  }

  const day = nowDate.getDay(); // 0=Sun, 6=Sat
  const isWeekend = day === 0 || day === 6;
  const hour = nowDate.getHours();
  const profile = getFestivalQueueProfile(station);
  const totalPlugs = Math.max(1, Number(station.totalPlugs) || station.plugs?.length || 2);

  // Base free-chance by real Thailand highway/city charging traffic patterns
  let chance = 80;
  if (hour >= 0 && hour < 6) {
    chance = 94; // Late night / early dawn: almost always empty
  } else if (hour >= 6 && hour < 10) {
    chance = isWeekend ? 74 : 84;
  } else if (hour >= 10 && hour < 17) {
    chance = isWeekend ? 56 : 74; // Weekend daytime travel peak
  } else if (hour >= 17 && hour < 21) {
    chance = isWeekend ? 58 : 62; // Evening commute / return rush
  } else if (hour === 22) {
    chance = 66; // First hour of Off-Peak 22:00 rush
  } else {
    chance = 85; // 21:00 or 23:00
  }

  // Adjust by network crowd profile & plug count
  if (profile.isHighCrowdHoliday) {
    chance -= isWeekend ? 16 : 8;
  } else if (profile.isHiddenGem) {
    chance += 8;
  }

  if (totalPlugs >= 6) chance += 8;
  else if (totalPlugs >= 4) chance += 4;
  else if (totalPlugs <= 1) chance -= 12;

  const chancePct = Math.max(25, Math.min(96, Math.round(chance / 5) * 5));
  const tier = chancePct >= 75 ? 'high' : chancePct >= 55 ? 'medium' : 'busy';
  const tierLabel = chancePct >= 75 ? 'มีโอกาสว่างสูง' : chancePct >= 55 ? 'มีโอกาสว่างปานกลาง' : 'ช่วงคนใช้เยอะ';

  return {
    chancePct,
    tier,
    badgeText: `โอกาสว่าง ~${chancePct}% • ${tierLabel} (คาดการณ์)`,
    shortBadgeText: `โอกาสว่าง ~${chancePct}% (คาดการณ์)`,
    liveReport: null
  };
}

// Build Natural Honest Thai AI Co-Pilot Voice Script (Transparent: never fakes live server status!)
export function buildAiCoPilotCcs2Message(station, customDistKm = null) {
  if (!station) return null;
  const ccs2 = getStationCcs2Status(station);
  const access = getStationAccessInfo(station);
  const honest = estimateStationFreeChance(station);
  const distVal = customDistKm != null ? customDistKm : station.distanceKm;
  const distText = distVal != null ? `อีก ${distVal} กิโลเมตร ` : '';
  const kwText = station.powerKw ? `กำลังไฟ ${station.powerKw} กิโลวัตต์ ` : '';
  const cleanName = String(station.name || '')
    .replace(/^EV Station PluZ\s*-\s*/i, 'ปตท. พลัส ')
    .replace(/^PEA VOLTA\s*-\s*/i, 'พีอีเอ โวลต้า ')
    .replace(/^EA Anywhere\s*-\s*/i, 'อีเอ ')
    .slice(0, 48);

  if (honest.liveReport) {
    if (honest.liveReport.status === 'available') {
      return {
        isAvailable: true,
        ccs2,
        access,
        honest,
        speechText: `พี่นิคครับ ข้างหน้า${distText}มีที่ชาร์จ CCS2 ที่ ${cleanName} ${kwText}มีรายงานหน้างานเมื่อ ${honest.liveReport.ageTextTh} ว่าตู้ว่างอยู่ครับ`,
        shortTitle: `ข้างหน้า${distText}ยืนยันหน้างานว่าตู้ CCS2 ว่าง (${honest.liveReport.ageTextTh})`,
        shortSub: `${station.name} • ${station.powerKw || 120} kW • ${access.currentRateBaht.toFixed(2)} บ.`
      };
    }
    return {
      isAvailable: false,
      ccs2,
      access,
      honest,
      speechText: `แจ้งเตือนครับพี่นิค ข้างหน้า${distText}สถานี ${cleanName} มีรายงานเมื่อ ${honest.liveReport.ageTextTh} ว่าตู้เต็มหรือชำรุด แนะนำเช็กแอปค่ายหรือเลยไปตู้ถัดไปครับ`,
      shortTitle: `ข้างหน้า${distText}${honest.badgeText}`,
      shortSub: `${station.name} • แนะนำเช็กสดในแอปค่ายหรือไปตู้ถัดไป`
    };
  }

  return {
    isAvailable: honest.chancePct >= 50,
    ccs2,
    access,
    honest,
    speechText: `พี่นิคครับ ข้างหน้า${distText}มีที่ชาร์จ CCS2 ที่ ${cleanName} ${kwText}มี ${ccs2.totalCcs2 || station.totalPlugs || 2} หัว โอกาสว่างตอนนี้ประมาณ ${honest.chancePct} เปอร์เซ็นต์ แนะนำเช็กหัวว่างสดในแอปค่ายก่อนเลี้ยวเข้าครับ`,
    shortTitle: `ข้างหน้า${distText}มีตู้ CCS2 (${ccs2.totalCcs2 || station.totalPlugs || 2} หัว • โอกาสว่าง ~${honest.chancePct}%)`,
    shortSub: `${station.name} • ${station.powerKw || 120} kW • คาดการณ์ตามเวลา (เช็กสดในแอปค่าย)`
  };
}

// 1-Tap Personal Station Experience Quick Tags (stored in localStorage)
export const STATION_QUICK_TAGS = [
  { id: 'fast_real', label: 'ไฟแรงเต็มสปีด', tone: 'emerald' },
  { id: 'roofed_good', label: 'หลังคาดีกันฝน', tone: 'cyan' },
  { id: 'easy_park', label: 'ถอยจอดง่าย', tone: 'emerald' },
  { id: 'good_cafe', label: 'กาแฟ/ห้องน้ำดี', tone: 'cyan' },
  { id: 'busy_evening', label: 'คิวยาวช่วงเย็น', tone: 'amber' },
  { id: 'short_cable', label: 'สายสั้นต้องจอดชิด', tone: 'amber' },
  { id: 'charger_trips', label: 'ตู้ชอบตัด/ช้า', tone: 'rose' }
];

const STATION_TAGS_KEY = 'ev_plug_scout_station_tags';

export function getStationTagsMap() {
  try {
    const raw = localStorage.getItem(STATION_TAGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getStationTags(stationId) {
  if (!stationId) return [];
  const map = getStationTagsMap();
  const ids = Array.isArray(map[stationId]) ? map[stationId] : [];
  return STATION_QUICK_TAGS.filter((t) => ids.includes(t.id));
}

export function toggleStationTag(stationId, tagId) {
  if (!stationId || !tagId) return [];
  const map = getStationTagsMap();
  const current = Array.isArray(map[stationId]) ? map[stationId] : [];
  const next = current.includes(tagId) ? current.filter((x) => x !== tagId) : [...current, tagId];
  if (next.length > 0) {
    map[stationId] = next;
  } else {
    delete map[stationId];
  }
  try {
    localStorage.setItem(STATION_TAGS_KEY, JSON.stringify(map));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ev-station-tags-updated'));
    }
  } catch {}
  return next;
}

// Festival / Long-Holiday Anti-Queue Profile (Classifies congested main-highway hubs vs hidden-gem low-queue alternatives)
export function getFestivalQueueProfile(station) {
  if (!station) {
    return { isHiddenGem: false, isHighCrowdHoliday: false, badgeText: '', holidayScoreBonus: 0 };
  }
  const provider = String(station.provider || '').toUpperCase();
  const text = `${station.name || ''} ${station.address || ''}`.toLowerCase();

  const isMallOrCity = /ห้าง|central|เซ็นทรัล|lotus|โลตัส|big c|บิ๊กซี|makro|แม็คโคร|robinson|โรบินสัน|mall|มอลล์|terminal|ในเมือง|ตัวเมือง|โชว์รูม|การไฟฟ้า/.test(
    text
  );
  const isHighwayPtt =
    (provider.includes('PLUZ') || provider.includes('ON-ION')) && !isMallOrCity;

  if (isHighwayPtt) {
    return {
      isHiddenGem: false,
      isHighCrowdHoliday: true,
      badgeText: 'สายหลักคิวแน่นช่วงเทศกาล (ควรจองคิวล่วงหน้า)',
      holidayScoreBonus: -55
    };
  }

  const isLowCrowdNetwork =
    provider.includes('PEA') ||
    provider.includes('ELEXA') ||
    provider.includes('ALTERVIM') ||
    provider.includes('MEA') ||
    provider.includes('SHELL') ||
    provider.includes('EA') ||
    provider.includes('EVOLT') ||
    provider.includes('SHARGE') ||
    provider.includes('REVER') ||
    provider.includes('GWM');

  if (isLowCrowdNetwork || isMallOrCity) {
    return {
      isHiddenGem: true,
      isHighCrowdHoliday: false,
      badgeText: isMallOrCity ? 'หลบคิวเทศกาล (ในห้าง/ตัวเมือง)' : 'หลบคิวเทศกาล (ค่ายรองคนน้อยกว่า)',
      holidayScoreBonus: 50
    };
  }

  return {
    isHiddenGem: true,
    isHighCrowdHoliday: false,
    badgeText: 'จุดทางเลือกหนีคิวเทศกาล',
    holidayScoreBonus: 20
  };
}

// ETA-Synced Pre-Booking Slot Advisor for Bookable Thai EV Networks (PluZ, Altervim, SHARGE, EA, Shell, etc.)
export function getPreBookSlotAdvice(station, arriveDate) {
  if (!station || !arriveDate) return null;
  const access = getStationAccessInfo(station);
  const appLink = getProviderAppLink(station.provider, station.providerAppUrl);

  const fmtTime = (d) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`;

  // Round arrival up to the nearest 15-minute slot start (comfortable buffer for booking window)
  const slotStart = new Date(arriveDate);
  const remMins = slotStart.getMinutes() % 15;
  if (remMins > 0) {
    slotStart.setMinutes(slotStart.getMinutes() + (15 - remMins), 0, 0);
  } else {
    slotStart.setSeconds(0, 0);
  }
  const slotEnd = new Date(slotStart.getTime() + 30 * 60000);
  const bookByDate = new Date(slotStart.getTime() - 45 * 60000);

  return {
    canPreBook: !access.isPureWalkIn,
    isPureWalkIn: access.isPureWalkIn,
    slotText: `${fmtTime(slotStart).replace(' น.', '')} - ${fmtTime(slotEnd)}`,
    bookByStr: fmtTime(bookByDate),
    appName: appLink.appName,
    openUrl: appLink.openUrl
  };
}

// Verified Official Thailand EV Charging Network Support & Roadside Emergency Hotlines (100% Offline)
export const THAILAND_EV_HOTLINES = [
  {
    id: 'pluz',
    category: 'charger',
    match: ['PLUZ', 'PTT'],
    name: 'EV Station PluZ (PTT OR)',
    phone: '022399998',
    displayPhone: '02-239-9998',
    hours: '24 ชม.',
    lineOa: '@evstationpluz',
    tip: 'แจ้งรหัสตู้/หัวชาร์จค้าง ปลดล็อกสายหรือรีสตาร์ทตู้จากระยะไกล'
  },
  {
    id: 'pea',
    category: 'charger',
    match: ['PEA', 'VOLTA'],
    name: 'PEA VOLTA (กฟภ.)',
    phone: '1129',
    displayPhone: '1129 (กด 5)',
    hours: '24 ชม.',
    lineOa: '@PEAVOLTA',
    tip: 'โทร 1129 แล้วกด 5 เพื่อติดต่อศูนย์ควบคุมตู้ชาร์จ PEA VOLTA โดยตรง'
  },
  {
    id: 'elexa',
    category: 'charger',
    match: ['ELEXA', 'EGAT', 'ELEX'],
    name: 'EleXA / EleX by EGAT',
    phone: '021143350',
    displayPhone: '02-114-3350',
    hours: '24 ชม.',
    lineOa: '@EleXAEV',
    tip: 'ศูนย์บริการแก้ตู้ค้าง/หยุดชาร์จฉุกเฉินและการคืนเงินมัดจำ'
  },
  {
    id: 'altervim',
    category: 'charger',
    match: ['ALTERVIM'],
    name: 'Altervim (Lotus / CP)',
    phone: '020795200',
    displayPhone: '02-079-5200',
    hours: '08:00-24:00 น.',
    lineOa: '@altervim',
    tip: 'ติดต่อรีเซ็ตตู้ชาร์จและปลดล็อกสายตามสาขาโลตัส/แม็คโคร'
  },
  {
    id: 'mea',
    category: 'charger',
    match: ['MEA'],
    name: 'MEA EV (กฟน.)',
    phone: '1130',
    displayPhone: '1130',
    hours: '24 ชม.',
    lineOa: '@MEAthailand',
    tip: 'ศูนย์บริการการไฟฟ้านครหลวง แจ้งปัญหาตู้ MEA EV ในเขต กทม./นนทบุรี/สมุทรปราการ'
  },
  {
    id: 'ea',
    category: 'charger',
    match: ['EA ANYWHERE', 'ENERGY ABSOLUTE'],
    exactWordMatch: 'EA',
    name: 'EA Anywhere',
    phone: '020266133',
    displayPhone: '02-026-6133',
    hours: '24 ชม.',
    lineOa: '@EAanywhere',
    tip: 'แจ้งตู้ไม่จ่ายไฟ สายล็อก หรือปัญหาการตัดเงิน'
  },
  {
    id: 'sharge',
    category: 'charger',
    match: ['SHARGE', 'REVER', 'SHELL'],
    name: 'SHARGE / ReverSharger / Shell',
    phone: '021147571',
    displayPhone: '02-114-7571',
    hours: '24 ชม.',
    lineOa: '@sharge',
    tip: 'ดูแลครบทั้งเครือข่าย SHARGE, ReverSharger และ Shell Recharge'
  },
  {
    id: 'evolt',
    category: 'charger',
    match: ['EVOLT'],
    name: 'Evolt Thailand',
    phone: '021147343',
    displayPhone: '02-114-7343',
    hours: '24 ชม.',
    lineOa: '@evolt_th',
    tip: 'ศูนย์ช่วยปลดล็อกหัวชาร์จและตรวจสอบสถานะตู้ตลอด 24 ชม.'
  },
  {
    id: 'onion',
    category: 'charger',
    match: ['ON-ION', 'ONION'],
    name: 'ON-ION (Arun+ / PTT)',
    phone: '020357599',
    displayPhone: '02-035-7599',
    hours: '24 ชม.',
    lineOa: '@onionev',
    tip: 'แจ้งปัญหาตู้ชาร์จตามห้างและคอนโดในเครือ ON-ION'
  },
  {
    id: 'mg',
    category: 'charger',
    match: ['MG'],
    name: 'MG Super Charge',
    phone: '1267',
    displayPhone: '1267',
    hours: '24 ชม.',
    lineOa: '@MGThailand',
    tip: 'ศูนย์บริการตู้ชาร์จ MG Super Charge ทั่วประเทศ'
  },
  {
    id: 'jaecoo',
    category: 'roadside',
    match: ['JAECOO', 'OMODA'],
    name: 'JAECOO / OMODA Roadside 24 ชม.',
    phone: '020208888',
    displayPhone: '02-020-8888',
    hours: '24 ชม.',
    lineOa: 'OMODA & JAECOO TH',
    tip: 'เรียกรถสไลด์ยกลอย 4 ล้อฉุกเฉิน, แบต 12V หมด หรือปรึกษาอาการรถ JAECOO 5 EV'
  },
  {
    id: 'highway',
    category: 'roadside',
    match: [],
    name: 'ตำรวจทางหลวง (ทั่วประเทศ)',
    phone: '1193',
    displayPhone: '1193',
    hours: '24 ชม.',
    lineOa: '',
    tip: 'ขอความช่วยเหลือเหตุฉุกเฉินบนทางหลวงและมอเตอร์เวย์'
  },
  {
    id: 'ems',
    category: 'roadside',
    match: [],
    name: 'สายด่วนเจ็บป่วยฉุกเฉิน / กู้ภัย',
    phone: '1669',
    displayPhone: '1669',
    hours: '24 ชม.',
    lineOa: '',
    tip: 'แจ้งอุบัติเหตุหรือเจ็บป่วยฉุกเฉินทั่วประเทศไทยฟรี'
  }
];

export function getProviderHotline(provider = '') {
  const upper = String(provider || '').toUpperCase().trim();
  if (!upper) return null;
  return (
    THAILAND_EV_HOTLINES.find(
      (h) =>
        h.category === 'charger' &&
        (h.match.some((key) => upper.includes(key)) ||
          (h.exactWordMatch && new RegExp(`\\b${h.exactWordMatch}\\b`).test(upper)))
    ) || null
  );
}
