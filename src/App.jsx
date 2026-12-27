import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {
  RotateCw,
  MapPin,
  Filter,
  Zap,
  Volume2,
  Navigation,
  Car,
  Search,
  X,
  BatteryCharging,
  Radar,
  List,
  Building2,
  Home,
  Crosshair,
  CheckCircle2,
  CalendarCheck,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Mic,
  Timer,
  Square,
  AlertTriangle
} from 'lucide-react';
import { INITIAL_STATIONS, ROUTES, ALL_STATIONS, ALL_STATIONS_FLAT, MY_CAR_DATA } from './data/stations';
import { speechService } from './services/speechService';
import { soundEffects } from './services/soundEffects';
import { wakeLockService } from './services/wakeLockService';
import { Header } from './components/Header';
import { StationCard } from './components/StationCard';
import { StationDetailModal } from './components/StationDetailModal';
import { VoiceModal } from './components/VoiceModal';
import { DriveSimulatorBar } from './components/DriveSimulatorBar';
import { BottomNav } from './components/BottomNav';
import {
  getStationAccessInfo,
  syncStationPlugs,
  stationMatchesAmenity,
  getStationCcs2Status,
  buildAiCoPilotCcs2Message,
  isStationAheadOnHeading,
  getStationTagsMap,
  getFestivalQueueProfile,
  estimateStationFreeChance,
  getProviderAppLink
} from './utils/stationStatus';
import { syncCrowdReportsFromCloud } from './services/crowdReportService';
import {
  loadCachedLiveStations,
  loadCustomStationsFromStorage,
  mergeStationCatalogs,
  syncThailandLiveFeed,
  getLiveFeedMeta
} from './services/liveStationFeedService';
import {
  searchLocalThailandPlaces,
  searchOnlineThailandPlaces,
  reverseGeocodeThailand
} from './services/placeSearchService';

// Code-Split Secondary Tabs & Modals for Faster Mobile Startup
const SavedStationsTab = lazy(() =>
  import('./components/SavedStationsTab').then((m) => ({ default: m.SavedStationsTab }))
);
const RoutePlannerTab = lazy(() =>
  import('./components/RoutePlannerTab').then((m) => ({ default: m.RoutePlannerTab }))
);
const MyCarTab = lazy(() =>
  import('./components/MyCarTab').then((m) => ({ default: m.MyCarTab }))
);
const ChargingCalculatorTab = lazy(() =>
  import('./components/ChargingCalculatorTab').then((m) => ({ default: m.ChargingCalculatorTab }))
);
const InteractiveRadarMap = lazy(() =>
  import('./components/InteractiveRadarMap').then((m) => ({ default: m.InteractiveRadarMap }))
);
const DrivingHudModal = lazy(() =>
  import('./components/DrivingHudModal').then((m) => ({ default: m.DrivingHudModal }))
);
const StationCompareModal = lazy(() =>
  import('./components/StationCompareModal').then((m) => ({ default: m.StationCompareModal }))
);
const SosRescueModal = lazy(() =>
  import('./components/SosRescueModal').then((m) => ({ default: m.SosRescueModal }))
);

function TabLoadingFallback() {
  return (
    <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
      <span className="w-7 h-7 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin" />
      <span>กำลังโหลดหน้าจอ...</span>
    </div>
  );
}

// Haversine distance calculator
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

// Real road driving distance with highway curvature multiplier (~1.22x)
function calculateRoadDistance(lat1, lon1, lat2, lon2) {
  const straight = calculateDistance(lat1, lon1, lat2, lon2);
  return Math.max(0.4, Math.round(straight * 1.22 * 10) / 10);
}

// Friendly Area / District Resolver for Thailand Coordinates
function getAreaNameFromCoords(lat, lng) {
  if (!lat || !lng) return "ไม่ระบุตำแหน่ง";
  if (lat >= 13.94 && lat <= 14.05 && lng >= 100.25 && lng <= 100.38) return "ย่านไทรน้อย (จ.นนทบุรี)";
  if (lat >= 13.88 && lat <= 13.96 && lng >= 100.35 && lng <= 100.45) return "ย่านบางบัวทอง (จ.นนทบุรี)";
  if (lat >= 13.84 && lat <= 13.91 && lng >= 100.38 && lng <= 100.45) return "ย่านบางใหญ่ / เซ็นทรัล เวสต์เกต (นนทบุรี)";
  if (lat >= 13.78 && lat <= 13.86 && lng >= 100.42 && lng <= 100.52) return "ย่านพระราม 5 / นครอินทร์ (นนทบุรี)";
  if (lat >= 13.58 && lat <= 13.68 && lng >= 100.38 && lng <= 100.48) return "ย่านพระราม 2 / บางขุนเทียน";
  if (lat >= 13.60 && lat <= 13.70 && lng >= 100.60 && lng <= 100.75) return "ย่านบางนา / เมกาบางนา";
  if (lat >= 13.94 && lat <= 14.04 && lng >= 100.58 && lng <= 100.68) return "ย่านรังสิต / ฟิวเจอร์พาร์ค";
  if (lat >= 13.70 && lat <= 13.78 && lng >= 100.48 && lng <= 100.58) return "กทม. ชั้นใน (สยาม / พระราม 3 / สีลม)";
  if (lat >= 12.50 && lat <= 12.65 && lng >= 99.90 && lng <= 100.02) return "อ.หัวหิน (จ.ประจวบคีรีขันธ์)";
  if (lat >= 12.85 && lat <= 13.00 && lng >= 99.88 && lng <= 100.05) return "อ.ชะอำ / ท่ายาง (จ.เพชรบุรี)";
  if (lat >= 12.85 && lat <= 13.00 && lng >= 100.80 && lng <= 100.95) return "พัทยา / จอมเทียน (จ.ชลบุรี)";
  if (lat >= 13.28 && lat <= 13.42 && lng >= 100.90 && lng <= 101.05) return "เมืองชลบุรี / บางแสน";
  if (lat >= 14.90 && lat <= 15.05 && lng >= 102.00 && lng <= 102.15) return "เมืองนครราชสีมา (โคราช)";
  if (lat >= 18.70 && lat <= 18.85 && lng >= 98.90 && lng <= 99.05) return "เมืองเชียงใหม่";
  return `พิกัด ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export function App() {
  const [stations, setStations] = useState(() =>
    mergeStationCatalogs(INITIAL_STATIONS, loadCachedLiveStations(), loadCustomStationsFromStorage())
  );
  const [liveFeedMeta, setLiveFeedMeta] = useState(() => getLiveFeedMeta());
  const [visibleStationLimit, setVisibleStationLimit] = useState(30);
  const [selectedStation, setSelectedStation] = useState(null);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isDrivingHudOpen, setIsDrivingHudOpen] = useState(false);
  const [isSosOpen, setIsSosOpen] = useState(false);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [compareStationAId, setCompareStationAId] = useState(null);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [isBatteryPickerOpen, setIsBatteryPickerOpen] = useState(false);
  const [stationTagsMap, setStationTagsMap] = useState(() => getStationTagsMap());
  const [crowdVersion, setCrowdVersion] = useState(0);
  const userLocationRef = useRef(null);
  const selectedRouteIdRef = useRef('all');

  const getStationPoolForRoute = (routeId) => {
    const customList = loadCustomStationsFromStorage();
    const liveList = loadCachedLiveStations();
    if (!routeId || routeId === 'all') {
      return mergeStationCatalogs(ALL_STATIONS_FLAT, liveList, customList);
    }
    const regionalLive = liveList.filter((s) => s.region === routeId);
    return mergeStationCatalogs(ALL_STATIONS[routeId] || ALL_STATIONS_FLAT, regionalLive, customList);
  };

  useEffect(() => {
    const syncTags = () => setStationTagsMap(getStationTagsMap());
    const syncCrowd = () => setCrowdVersion((v) => v + 1);
    const reloadStationCatalog = () => {
      setLiveFeedMeta(getLiveFeedMeta());
      const pool = getStationPoolForRoute(selectedRouteIdRef.current);
      const coords = userLocationRef.current;
      if (coords?.lat && coords?.lng) {
        const updated = pool.map((s) => {
          const dist = calculateRoadDistance(coords.lat, coords.lng, s.coordinates.lat, s.coordinates.lng);
          const minutes = Math.max(1, Math.round((dist / 50) * 60));
          const travelTime =
            minutes > 60
              ? `ประมาณ ${Math.floor(minutes / 60)} ชม. ${minutes % 60} นาที`
              : `ประมาณ ${minutes} นาที`;
          return { ...s, distanceKm: dist, travelTime, isNextOnRoute: false };
        });
        updated.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
        if (updated.length > 0) updated[0].isNextOnRoute = true;
        setStations(updated);
      } else {
        setStations(pool);
      }
    };

    window.addEventListener('ev-station-tags-updated', syncTags);
    window.addEventListener('ev-crowd-reports-updated', syncCrowd);
    window.addEventListener('ev-live-feed-updated', reloadStationCatalog);
    window.addEventListener('ev-custom-stations-updated', reloadStationCatalog);
    syncCrowdReportsFromCloud();
    syncThailandLiveFeed();
    return () => {
      window.removeEventListener('ev-station-tags-updated', syncTags);
      window.removeEventListener('ev-crowd-reports-updated', syncCrowd);
      window.removeEventListener('ev-live-feed-updated', reloadStationCatalog);
      window.removeEventListener('ev-custom-stations-updated', reloadStationCatalog);
    };
  }, []);

  // Live GPS AI Co-Pilot: Proactively announces upcoming free CCS2 fast chargers while driving
  const [autoScoutEnabled, setAutoScoutEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('ev_plug_scout_auto_scout');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [autoScoutRadiusKm, setAutoScoutRadiusKm] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('ev_plug_scout_auto_scout_radius') || '2');
      return [2, 5, 10].includes(saved) ? saved : 2;
    } catch {
      return 2;
    }
  });
  const autoScoutAlertedRef = useRef(new Set());
  const lastAutoAlertAtRef = useRef(0);
  const lastAutoAlertPosRef = useRef(null);
  const toastTimeoutRef = useRef(null);

  const showCoPilotAlertToast = ({ station, title, message, isAvailable = true }) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setDriveAlertToast({ title, message, station, isAvailable });
    toastTimeoutRef.current = setTimeout(() => {
      setDriveAlertToast(null);
    }, 10000);
  };

  const handleChangeAutoScoutRadius = (km) => {
    speechService.unlockAudio();
    setAutoScoutRadiusKm(km);
    autoScoutAlertedRef.current.clear();
    try {
      localStorage.setItem('ev_plug_scout_auto_scout_radius', String(km));
    } catch {}
    soundEffects.playListening();
    if (voiceEnabled) {
      speechService.speak(`ตั้งระยะ AI เตือนตู้ CCS2 ล่วงหน้า ${km} กิโลเมตรแล้วครับพี่นิค`);
    }
  };

  const handleToggleAutoScout = () => {
    speechService.unlockAudio();
    const next = !autoScoutEnabled;
    setAutoScoutEnabled(next);
    try {
      localStorage.setItem('ev_plug_scout_auto_scout', String(next));
    } catch {}
    if (next) {
      autoScoutAlertedRef.current.clear();
      lastAutoAlertAtRef.current = 0;
      if (userLocation?.lat && userLocation?.lng) {
        lastAutoAlertPosRef.current = { lat: userLocation.lat, lng: userLocation.lng };
      }
      soundEffects.playListening();
      if (voiceEnabled) {
        speechService.speak(
          `เปิดระบบ AI คอยเตือนแล้วครับพี่นิค ข้างหน้ามีที่ชาร์จ CCS2 ว่างในระยะ ${autoScoutRadiusKm} กิโลเมตรขณะขับรถ ผมจะบอกทันทีครับ`
        );
      }
      wakeLockService.requestWakeLock().then((ok) => {
        if (ok) setIsWakeLocked(true);
      });
    } else {
      speechService.stop();
      setDriveAlertToast(null);
    }
  };

  // Manual 1-Tap AI Co-Pilot Check ("ข้างหน้ามีที่ชาร์จ CCS2 นะ และว่างอยู่")
  const handleAnnounceAheadCcs2Now = (preferredStation = null) => {
    speechService.unlockAudio();
    let target = preferredStation;
    if (!target) {
      const ccs2FreeList = stations.filter((s) => getStationCcs2Status(s).isCcs2Available);
      const headingDeg =
        userLocation?.headingDeg != null && !Number.isNaN(userLocation.headingDeg)
          ? userLocation.headingDeg
          : null;
      const aheadList =
        headingDeg != null && userLocation?.lat && userLocation?.lng
          ? ccs2FreeList.filter((s) =>
              isStationAheadOnHeading(
                userLocation.lat,
                userLocation.lng,
                headingDeg,
                s.coordinates?.lat,
                s.coordinates?.lng,
                85
              )
            )
          : [];
      target = aheadList[0] || ccs2FreeList[0] || stations[0];
    }
    if (!target) return;

    const info = buildAiCoPilotCcs2Message(target);
    if (!info) return;
    soundEffects.playAlert();
    speechService.speak(info.speechText);
    showCoPilotAlertToast({
      station: target,
      title: info.shortTitle,
      message: info.shortSub,
      isAvailable: info.isAvailable
    });
  };

  // Daylight High-Contrast / Dark / Auto (06:00-18:00) Theme State
  const [themeMode, setThemeMode] = useState(() => {
    try {
      return localStorage.getItem('ev_plug_scout_theme_mode') || 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('ev_plug_scout_theme_mode', themeMode);
    } catch {}

    const applyTheme = () => {
      const hour = new Date().getHours();
      const shouldBeDaylight = themeMode === 'daylight' || (themeMode === 'auto' && hour >= 6 && hour < 18);
      document.documentElement.classList.toggle('theme-daylight', shouldBeDaylight);
    };

    applyTheme();
    if (themeMode !== 'auto') return;
    const interval = setInterval(applyTheme, 60000);
    return () => clearInterval(interval);
  }, [themeMode]);

  const handleCycleThemeMode = () => {
    setThemeMode((prev) => (prev === 'dark' ? 'daylight' : prev === 'daylight' ? 'auto' : 'dark'));
  };
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isRealGpsActive, setIsRealGpsActive] = useState(false);
  const [isWakeLocked, setIsWakeLocked] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [activeTab, setActiveTab] = useState('route'); // route, plan, calc, car, saved
  const [providerFilter, setProviderFilter] = useState('ALL');
  const [onlyAvailableFilter, setOnlyAvailableFilter] = useState(false);
  const [emptyOnlyFilter, setEmptyOnlyFilter] = useState(false);
  const [walkInOnlyFilter, setWalkInOnlyFilter] = useState(false);
  const [fastOnlyFilter, setFastOnlyFilter] = useState(false);
  const [festivalBypassFilter, setFestivalBypassFilter] = useState(false);
  const [amenityFilter, setAmenityFilter] = useState('ALL'); // 'ALL' | 'coffee' | 'food' | 'roofed'
  const [searchQuery, setSearchQuery] = useState('');
  const [driveAlertToast, setDriveAlertToast] = useState(null);
  const geoWatchIdRef = useRef(null);

  const [selectedRouteId, setSelectedRouteId] = useState('all');
  const [isLocating, setIsLocating] = useState(false);
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'map'
  const [sortBy, setSortBy] = useState('distance'); // 'distance' | 'available' | 'power' | 'price'
  const [isCustomLocSearchOpen, setIsCustomLocSearchOpen] = useState(false);
  const [customLocQuery, setCustomLocQuery] = useState('');
  const [customLocOnlineResults, setCustomLocOnlineResults] = useState([]);
  const customLocTimerRef = useRef(null);

  // Persistent Car & Battery state
  const [carData, setCarData] = useState(() => {
    try {
      const saved = localStorage.getItem('ev_plug_scout_my_car');
      return saved ? JSON.parse(saved) : MY_CAR_DATA;
    } catch {
      return MY_CAR_DATA;
    }
  });

  const [batteryPct, setBatteryPct] = useState(() => {
    try {
      const saved = localStorage.getItem('ev_plug_scout_battery_pct');
      return saved ? Number(saved) : (MY_CAR_DATA.batteryCurrentPct || 100);
    } catch {
      return MY_CAR_DATA.batteryCurrentPct || 100;
    }
  });

  const estimatedRange = Math.round((batteryPct / 100) * (carData.batterySizeKwh * 6.3));

  const handleSaveCarSettings = (updatedCar, updatedBattery) => {
    setCarData(updatedCar);
    setBatteryPct(updatedBattery);
    try {
      localStorage.setItem('ev_plug_scout_my_car', JSON.stringify(updatedCar));
      localStorage.setItem('ev_plug_scout_battery_pct', String(updatedBattery));
    } catch (e) {
      console.warn('LocalStorage error:', e);
    }
    soundEffects.playListening();
    if (voiceEnabled) {
      speechService.speak(`บันทึกข้อมูลรถ ${updatedCar.model} แบตเตอรี่ ${updatedBattery} เปอร์เซ็นต์แล้วครับ`);
    }
  };

  // Global Floating Charging Timer (Idle Fee Protection persisted across all tabs & reloads)
  const [chargingTimerEndsAt, setChargingTimerEndsAt] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('ev_plug_scout_charge_timer_end') || '0');
      return saved > Date.now() ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [chargingTimerTargetPct, setChargingTimerTargetPct] = useState(() => {
    try {
      return Number(localStorage.getItem('ev_plug_scout_charge_timer_target') || '80');
    } catch {
      return 80;
    }
  });
  const [chargingTimerRemainSec, setChargingTimerRemainSec] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('ev_plug_scout_charge_timer_end') || '0');
      return saved > Date.now() ? Math.max(0, Math.ceil((saved - Date.now()) / 1000)) : 0;
    } catch {
      return 0;
    }
  });
  const [chargingTimerBanner, setChargingTimerBanner] = useState('');
  const chargingWarned5Ref = useRef(false);

  const chargingTimerRunning = chargingTimerEndsAt > 0 && chargingTimerRemainSec > 0;

  const handleStartChargingTimer = (minutes, targetPct = 80) => {
    const mins = Math.max(1, Number(minutes) || 25);
    const endsAt = Date.now() + mins * 60000;
    chargingWarned5Ref.current = false;
    setChargingTimerEndsAt(endsAt);
    setChargingTimerTargetPct(targetPct);
    setChargingTimerRemainSec(mins * 60);
    setChargingTimerBanner(
      `กำลังจับเวลาชาร์จ ${mins} นาที (ถึง ${targetPct}%) ระบบจะส่งเสียงเตือนเมื่อเหลือ 5 นาที และเมื่อชาร์จเต็ม`
    );
    try {
      localStorage.setItem('ev_plug_scout_charge_timer_end', String(endsAt));
      localStorage.setItem('ev_plug_scout_charge_timer_target', String(targetPct));
    } catch {}
    soundEffects.playListening();
    if (voiceEnabled) {
      speechService.speak(`เริ่มจับเวลาชาร์จ ${mins} นาที ระบบจะส่งเสียงเตือนพี่นิคเมื่อใกล้ครบเวลาครับ`);
    }
  };

  const handleStopChargingTimer = () => {
    setChargingTimerEndsAt(0);
    setChargingTimerRemainSec(0);
    chargingWarned5Ref.current = false;
    setChargingTimerBanner('หยุดการจับเวลาชาร์จแล้ว');
    try {
      localStorage.removeItem('ev_plug_scout_charge_timer_end');
    } catch {}
  };

  useEffect(() => {
    if (!chargingTimerEndsAt) return;
    const id = setInterval(() => {
      const rem = Math.max(0, Math.ceil((chargingTimerEndsAt - Date.now()) / 1000));
      setChargingTimerRemainSec(rem);
      if (rem <= 300 && rem > 0 && !chargingWarned5Ref.current) {
        chargingWarned5Ref.current = true;
        soundEffects.playAlert();
        if (voiceEnabled) {
          speechService.speak(
            `อีก 5 นาทีจะชาร์จครบ ${chargingTimerTargetPct} เปอร์เซ็นต์แล้วครับพี่นิค เตรียมตัวเดินไปที่รถได้เลยครับ`
          );
        }
        setChargingTimerBanner(
          `เหลือเวลาอีกไม่ถึง 5 นาที เตรียมตัวเดินไปถอดสายชาร์จ (เป้าหมาย ${chargingTimerTargetPct}%)`
        );
      }
      if (rem <= 0) {
        setChargingTimerEndsAt(0);
        try {
          localStorage.removeItem('ev_plug_scout_charge_timer_end');
        } catch {}
        soundEffects.playAlert();
        if (voiceEnabled) {
          speechService.speak(
            `แจ้งเตือนครับพี่นิค รถ ${carData?.model || 'JAECOO 5'} ชาร์จแบตเตอรี่ครบ ${chargingTimerTargetPct} เปอร์เซ็นต์แล้ว กรุณาถอดสายชาร์จเพื่อป้องกันค่าปรับจอดแช่ครับ`
          );
        }
        setChargingTimerBanner(
          `ชาร์จครบ ${chargingTimerTargetPct}% แล้ว กรุณาถอดสายชาร์จเพื่อป้องกันค่าปรับจอดแช่ (Idle Fee)`
        );
        setBatteryPct(chargingTimerTargetPct);
        try {
          localStorage.setItem('ev_plug_scout_battery_pct', String(chargingTimerTargetPct));
        } catch {}
      }
    }, 1000);
    return () => clearInterval(id);
  }, [chargingTimerEndsAt, chargingTimerTargetPct, voiceEnabled, carData?.model]);

  // Recalculate distances for any station list based on coordinates
  const calculateStationDistances = (targetList, coords) => {
    if (!coords || !coords.lat || !coords.lng) {
      return targetList.map(s => ({
        ...s,
        distanceKm: null,
        travelTime: "รอสัญญาณ GPS",
        isNextOnRoute: false
      }));
    }

    const updated = targetList.map(s => {
      const dist = calculateRoadDistance(coords.lat, coords.lng, s.coordinates.lat, s.coordinates.lng);
      const minutes = Math.max(1, Math.round(dist / 50 * 60));
      const travelTime = minutes > 60 
        ? `ประมาณ ${Math.floor(minutes / 60)} ชม. ${minutes % 60} นาที`
        : `ประมาณ ${minutes} นาที`;
      return { ...s, distanceKm: dist, travelTime, isNextOnRoute: false };
    });

    updated.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    if (updated.length > 0) updated[0].isNextOnRoute = true;
    return updated;
  };

  // Set calibrated location manually
  const handleSetCustomLocation = (lat, lng, name) => {
    // Stop live GPS watch so background pings do not overwrite manual location
    if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }

    const coords = { lat, lng, areaName: name, isManual: true };
    userLocationRef.current = coords;
    setUserLocation(coords);
    setIsRealGpsActive(true);
    
    const targetList = getStationPoolForRoute(selectedRouteId);

    setStations(calculateStationDistances(targetList, coords));
    soundEffects.playListening();
    if (voiceEnabled) {
      speechService.speak(`ตั้งพิกัดรถไปที่ ${name} เรียบร้อยแล้วครับ เรียงตู้ชาร์จใกล้ที่สุดให้ทันที`);
    }
  };

  // Start continuous GPS tracking
  const startGpsTracking = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      alert('อุปกรณ์หรือเบราว์เซอร์ไม่รองรับระบบพิกัดตำแหน่ง GPS');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, speed, heading } = pos.coords;
        const coords = {
          lat: latitude,
          lng: longitude,
          speedKmh: speed != null && speed >= 0 ? Math.round(speed * 3.6) : 0,
          headingDeg: heading != null && !Number.isNaN(heading) ? Math.round(heading) : null
        };
        userLocationRef.current = coords;
        setUserLocation(coords);
        setIsRealGpsActive(true);
        setIsLocating(false);

        reverseGeocodeThailand(latitude, longitude).then(addr => {
          if (addr) {
            setUserLocation(prev => {
              const next = prev && !prev.isManual ? { ...prev, areaName: addr } : prev;
              userLocationRef.current = next;
              return next;
            });
          }
        });

        const targetList = getStationPoolForRoute(selectedRouteIdRef.current);

        setStations(calculateStationDistances(targetList, coords));
      },
      (err) => {
        console.warn('GPS single position warn:', err.message);
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 }
    );

    if (geoWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
    }

    geoWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, speed, heading } = pos.coords;
        const coords = {
          lat: latitude,
          lng: longitude,
          speedKmh: speed != null && speed >= 0 ? Math.round(speed * 3.6) : 0,
          headingDeg: heading != null && !Number.isNaN(heading) ? Math.round(heading) : null
        };
        setUserLocation(prev => {
          if (prev?.isManual) return prev;
          const next = {
            ...coords,
            areaName: prev?.areaName,
            headingDeg: coords.headingDeg != null ? coords.headingDeg : prev?.headingDeg ?? null
          };
          userLocationRef.current = next;
          return next;
        });
        setIsRealGpsActive(true);
        setIsLocating(false);

        setStations(prev => {
          const updated = prev.map(s => {
            const dist = calculateRoadDistance(latitude, longitude, s.coordinates.lat, s.coordinates.lng);
            const minutes = Math.max(1, Math.round(dist / 50 * 60));
            const travelTime = minutes > 60
              ? `ประมาณ ${Math.floor(minutes / 60)} ชม. ${minutes % 60} นาที`
              : `ประมาณ ${minutes} นาที`;
            return { ...s, distanceKm: dist, travelTime, isNextOnRoute: false };
          });
          updated.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
          if (updated.length > 0) updated[0].isNextOnRoute = true;
          return updated;
        });
      },
      (err) => {
        console.warn('GPS continuous watch error:', err.message);
      },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 5000 }
    );
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      startGpsTracking();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleSelectRoute = (routeId) => {
    selectedRouteIdRef.current = routeId || 'all';
    setSelectedRouteId(routeId);
    setVisibleStationLimit(30);
    const targetList = getStationPoolForRoute(routeId);

    setStations(calculateStationDistances(targetList, userLocation));

    const routeObj = ROUTES.find(r => r.id === routeId);
    if (voiceEnabled && routeObj) {
      speechService.speak(`ค้นหาตู้ชาร์จตาม ${routeObj.name} ให้แล้วครับ`);
    }
  };

  const handleToggleWakeLock = async () => {
    if (isWakeLocked) {
      wakeLockService.releaseWakeLock();
      setIsWakeLocked(false);
    } else {
      const success = await wakeLockService.requestWakeLock();
      if (success) {
        setIsWakeLocked(true);
        if (voiceEnabled) speechService.speak('เปิดโหมดจอสว่างตลอดขณะขับขี่แล้วครับ');
      }
    }
  };

  const handleToggleRealGps = () => {
    if (isRealGpsActive) {
      if (geoWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
      setIsRealGpsActive(false);
      userLocationRef.current = null;
      setUserLocation(null);
      const targetList = getStationPoolForRoute(selectedRouteId);
      setStations(targetList);
      if (voiceEnabled) speechService.speak('ปิดระบบติดตาม GPS ชั่วคราว');
    } else {
      startGpsTracking();
      if (voiceEnabled) speechService.speak('เปิดระบบตรวจจับพิกัดดาวเทียม GPS จริงแล้วครับ');
    }
  };

  const handleRefreshGps = () => {
    startGpsTracking();
    soundEffects.playListening();
  };

  useEffect(() => {
    return () => {
      if (geoWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
      }
      wakeLockService.releaseWakeLock();
    };
  }, []);

  // Honest Refresh: Never fakes random plug counts — syncs real cloud crowdsource reports & live nationwide station feed
  const handleRefresh = async () => {
    setIsRefreshing(true);
    soundEffects.playListening();
    await Promise.all([syncCrowdReportsFromCloud(), syncThailandLiveFeed({ force: true })]);
    setLiveFeedMeta(getLiveFeedMeta());
    setCrowdVersion((v) => v + 1);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 450);
  };

  const openExternalUrl = (url) => {
    const opened = window.open(url, '_blank');
    if (!opened) {
      window.location.href = url;
    }
  };

  const handleNavigate = (station) => {
    if (!station) return;
    speechService.unlockAudio();
    const placeQuery = station.googleMapsQuery || `${station.name} ${station.province || ''}`.trim();
    const lat = Number(station.coordinates?.lat || 0);
    const lng = Number(station.coordinates?.lng || 0);

    // If inside Android APK, launch direct Turn-by-Turn Google Maps Navigation (projects straight onto Android Auto car screen!)
    let launchedNative = false;
    if (
      typeof window !== 'undefined' &&
      window.AndroidNativeTTS &&
      typeof window.AndroidNativeTTS.launchGoogleNavigation === 'function'
    ) {
      try {
        launchedNative = Boolean(window.AndroidNativeTTS.launchGoogleNavigation(lat, lng, placeQuery));
      } catch {
        launchedNative = false;
      }
    }

    if (!launchedNative) {
      const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(placeQuery)}&travelmode=driving`;
      openExternalUrl(url);
    }

    if (voiceEnabled) {
      const access = getStationAccessInfo(station);
      const distInfo = station.distanceKm != null ? ` ระยะทางประมาณ ${station.distanceKm} กิโลเมตร` : '';
      const bookingInfo = access?.isPureWalkIn ? ' ค่ายนี้ไม่ต้องจอง ขับเข้าเสียบชาร์จได้เลยครับ' : ' ช่องว่างเข้าชาร์จได้เลยครับ';
      speechService.speak(`เริ่มนำทางไปยัง ${station.name}${distInfo}${bookingInfo}`);
    }
  };

  const handleStationAlert = ({ station, title, message, isAvailable = true }) => {
    soundEffects.playAlert();
    showCoPilotAlertToast({
      station,
      title: title || station.name,
      message,
      isAvailable
    });
  };

  const handleReportStatus = (stationId, reportType) => {
    const applyReport = (s) => {
      if (s.id !== stationId) return s;
      if (reportType === 'full') {
        return syncStationPlugs(s, 0);
      } else if (reportType === 'available') {
        return syncStationPlugs(s, Math.max(1, s.availablePlugs || 1));
      } else if (reportType === 'broken') {
        return syncStationPlugs(s, Math.max(0, (s.availablePlugs || 1) - 1));
      }
      return s;
    };

    setStations(prev => prev.map(applyReport));
    setSelectedStation(prev => (prev && prev.id === stationId ? applyReport(prev) : prev));
  };

  void crowdVersion;
  const filteredStations = stations
    .filter(s => {
      const access = getStationAccessInfo(s);
      if (providerFilter !== 'ALL' && s.provider !== providerFilter) return false;
      if (onlyAvailableFilter && !access.canEnterImmediately) return false;
      if (emptyOnlyFilter && access.occupancyState !== 'EMPTY_ALL_FREE') return false;
      if (walkInOnlyFilter && !access.isPureWalkIn) return false;
      if (fastOnlyFilter && (s.powerKw || 0) < 150) return false;
      if (festivalBypassFilter && !getFestivalQueueProfile(s).isHiddenGem) return false;
      if (amenityFilter !== 'ALL' && !stationMatchesAmenity(s, amenityFilter)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = (s.name || '').toLowerCase().includes(q);
        const matchProv = (s.province || '').toLowerCase().includes(q);
        const matchAddr = (s.address || '').toLowerCase().includes(q);
        const matchProvider = (s.provider || '').toLowerCase().includes(q);
        if (!matchName && !matchProv && !matchAddr && !matchProvider) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'available') {
        return (
          getStationAccessInfo(b).effectiveAvailablePlugs - getStationAccessInfo(a).effectiveAvailablePlugs ||
          (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999)
        );
      }
      if (sortBy === 'power') {
        return (b.powerKw || 0) - (a.powerKw || 0) || ((a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
      }
      if (sortBy === 'price') {
        const rateA = getStationAccessInfo(a).currentRateBaht;
        const rateB = getStationAccessInfo(b).currentRateBaht;
        return rateA - rateB || ((a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
      }
      return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
    });

  // Live GPS AI Co-Pilot Effect: Quiet while parked, announces ONLY when driving (>= 15 km/h or moved >= 500m) with 90s cooldown
  useEffect(() => {
    if (!autoScoutEnabled || isSimulating || !userLocation || userLocation.isManual) return;
    const effectiveRadiusKm = batteryPct <= 25 ? Math.max(5, autoScoutRadiusKm) : autoScoutRadiusKm;

    // On initial GPS lock (e.g. parked at home/office), record anchor & suppress nearby spam alerts until the car starts moving
    if (!lastAutoAlertPosRef.current) {
      lastAutoAlertPosRef.current = { lat: userLocation.lat, lng: userLocation.lng };
      stations.forEach((s) => {
        if (s.distanceKm != null && s.distanceKm <= effectiveRadiusKm) {
          autoScoutAlertedRef.current.add(s.id);
        }
      });
      return;
    }

    // Reset already-alerted stations once the car moves well past them (supports return trips)
    for (const st of stations) {
      if (st.distanceKm != null && st.distanceKm > effectiveRadiusKm + 3.0 && autoScoutAlertedRef.current.has(st.id)) {
        autoScoutAlertedRef.current.delete(st.id);
      }
    }

    // Anti-spam guard 1: Global 90-second cooldown between automatic alerts
    const nowMs = Date.now();
    if (nowMs - lastAutoAlertAtRef.current < 90000) return;

    // Anti-spam guard 2: Only auto-alert while actually driving (>= 15 km/h) OR moved >= 0.5 km since anchor
    const movedKm = calculateDistance(
      lastAutoAlertPosRef.current.lat,
      lastAutoAlertPosRef.current.lng,
      userLocation.lat,
      userLocation.lng
    );
    const speedKmh = Number(userLocation.speedKmh || 0);
    if (speedKmh < 15 && movedKm < 0.5) return;

    const headingDeg =
      userLocation.headingDeg != null && !Number.isNaN(userLocation.headingDeg)
        ? userLocation.headingDeg
        : null;

    const candidatesInRange = stations.filter(
      (s) =>
        getStationCcs2Status(s).isCcs2Available &&
        s.distanceKm != null &&
        s.distanceKm <= effectiveRadiusKm &&
        !autoScoutAlertedRef.current.has(s.id)
    );
    if (candidatesInRange.length === 0) return;

    // Prefer stations ahead of vehicle heading when moving on highway
    const aheadInRange =
      headingDeg != null
        ? candidatesInRange.filter((s) =>
            isStationAheadOnHeading(
              userLocation.lat,
              userLocation.lng,
              headingDeg,
              s.coordinates?.lat,
              s.coordinates?.lng,
              80
            )
          )
        : candidatesInRange;

    const nearbyCcs2 = aheadInRange[0] || candidatesInRange[0];
    if (!nearbyCcs2) return;

    // Mark all currently nearby stations as seen & update cooldown + anchor so we never chain-alert city clusters
    candidatesInRange.forEach((s) => autoScoutAlertedRef.current.add(s.id));
    lastAutoAlertAtRef.current = nowMs;
    lastAutoAlertPosRef.current = { lat: userLocation.lat, lng: userLocation.lng };

    const info = buildAiCoPilotCcs2Message(nearbyCcs2);
    if (!info) return;

    const timer = setTimeout(() => {
      soundEffects.playAlert();
      if (voiceEnabled) {
        speechService.speak(info.speechText);
      }
      showCoPilotAlertToast({
        station: nearbyCcs2,
        title: info.shortTitle,
        message: info.shortSub,
        isAvailable: info.isAvailable
      });
    }, 0);

    return () => clearTimeout(timer);
  }, [autoScoutEnabled, autoScoutRadiusKm, isSimulating, userLocation, stations, batteryPct, voiceEnabled]);

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex flex-col font-sans">
      {/* Top Header */}
      <Header
        voiceEnabled={voiceEnabled}
        setVoiceEnabled={setVoiceEnabled}
        isSimulating={isSimulating}
        setIsSimulating={setIsSimulating}
        isRealGpsActive={isRealGpsActive}
        onToggleRealGps={handleToggleRealGps}
        isWakeLocked={isWakeLocked}
        onToggleWakeLock={handleToggleWakeLock}
        onOpenHud={() => setIsDrivingHudOpen(true)}
        themeMode={themeMode}
        onCycleThemeMode={handleCycleThemeMode}
        autoScoutEnabled={autoScoutEnabled}
        autoScoutRadiusKm={autoScoutRadiusKm}
        onToggleAutoScout={handleToggleAutoScout}
      />

      {/* Global Floating AI Co-Pilot Alert Banner (Visible above ALL tabs & full-screen Driving HUD) */}
      {driveAlertToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-xl animate-fade-in">
          <div
            className={`p-3.5 rounded-3xl border-2 shadow-[0_12px_35px_rgba(0,0,0,0.65)] backdrop-blur-xl space-y-2.5 ${
              driveAlertToast.isAvailable === false
                ? 'bg-amber-950/95 border-amber-400/75 text-amber-50'
                : 'bg-emerald-950/95 border-emerald-400/80 text-white'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="p-2 rounded-2xl bg-emerald-500/25 text-emerald-300 flex-shrink-0 mt-0.5">
                  <Volume2 size={18} className="animate-pulse" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-emerald-300 font-extrabold uppercase tracking-wider block">
                    AI CO-PILOT • แจ้งเตือนตู้ชาร์จ CCS2 ข้างหน้า
                  </span>
                  <p className="text-xs sm:text-sm font-extrabold text-white leading-snug mt-0.5">
                    {driveAlertToast.title}
                  </p>
                  <p className="text-[11px] text-slate-200 truncate mt-0.5">{driveAlertToast.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDriveAlertToast(null)}
                className="p-1.5 rounded-xl bg-slate-900/80 text-slate-300 hover:text-white flex-shrink-0"
                title="ปิดแจ้งเตือน"
              >
                <X size={15} />
              </button>
            </div>

            {driveAlertToast.station && (
              <div className="grid grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStation(driveAlertToast.station);
                    setDriveAlertToast(null);
                  }}
                  className="col-span-2 py-2 px-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-bold text-xs active:scale-95 transition"
                >
                  ดูหัวชาร์จ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleNavigate(driveAlertToast.station);
                    setDriveAlertToast(null);
                  }}
                  className="col-span-3 py-2 px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
                >
                  <Navigation size={14} className="stroke-[2.5]" />
                  <span>นำทางไปตู้นี้ทันที</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-4 pb-28">
        {/* Global Floating Charging Timer Bar (Visible on every tab to prevent Idle Fees) */}
        {chargingTimerRunning && (
          <div className="mb-3.5 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-950/90 via-slate-900/95 to-amber-950/85 border border-amber-400/55 shadow-[0_0_20px_rgba(251,191,36,0.2)] flex items-center justify-between gap-2 text-xs animate-fade-in">
            <button
              type="button"
              onClick={() => setActiveTab('calc')}
              className="flex items-center gap-2.5 min-w-0 text-left flex-1"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300 flex-shrink-0">
                <Timer size={16} className="animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-amber-300 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping flex-shrink-0" />
                  <span className="truncate">กำลังชาร์จถึง {chargingTimerTargetPct}% (กันค่าปรับจอดแช่)</span>
                </div>
                <div className="font-mono font-extrabold text-sm text-white">
                  เหลือ {String(Math.floor(chargingTimerRemainSec / 60)).padStart(2, '0')}:
                  {String(chargingTimerRemainSec % 60).padStart(2, '0')} นาที
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              {activeTab !== 'calc' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('calc')}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-[11px] active:scale-95 transition"
                >
                  ดูเวลา
                </button>
              )}
              <button
                type="button"
                onClick={handleStopChargingTimer}
                title="หยุดจับเวลาชาร์จ"
                className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 active:scale-95 transition"
              >
                <Square size={12} className="fill-rose-300" />
              </button>
            </div>
          </div>
        )}

        {/* Drive Simulation Bar (if activated) */}
        <DriveSimulatorBar
          isActive={isSimulating}
          onToggle={() => setIsSimulating(!isSimulating)}
          stations={stations}
          voiceEnabled={voiceEnabled}
          onStationAlert={handleStationAlert}
        />

        {/* Tab 1: Ultra-Clean & Simple EV Cockpit Home Screen */}
        {activeTab === 'route' && (
          <div className="space-y-3.5">
            {/* 1. COMPACT 1-LINE LOCATION BAR (Expandable on tap — Zero clutter!) */}
            <div className="rounded-2xl bg-slate-900/90 border border-slate-800 px-3 py-2.5 text-xs shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsCustomLocSearchOpen(!isCustomLocSearchOpen)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left"
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                      userLocation
                        ? 'bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse'
                        : isLocating
                        ? 'bg-amber-400 animate-ping'
                        : 'bg-slate-500'
                    }`}
                  />
                  <span className="font-bold text-white truncate">
                    {userLocation
                      ? userLocation.areaName || getAreaNameFromCoords(userLocation.lat, userLocation.lng)
                      : isLocating
                      ? 'กำลังค้นหาสัญญาณ GPS...'
                      : 'แตะเพื่อตั้งพิกัดรถ'}
                  </span>
                </button>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsCustomLocSearchOpen(!isCustomLocSearchOpen)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1 transition active:scale-95 ${
                      isCustomLocSearchOpen
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-950 text-emerald-300 border-slate-700'
                    }`}
                  >
                    <span>เปลี่ยนจุด</span>
                    {isCustomLocSearchOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>

                  <button
                    type="button"
                    onClick={handleRefreshGps}
                    title="จับพิกัดดาวเทียม GPS จริง"
                    className="p-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 active:scale-95 transition"
                  >
                    <Crosshair size={13} className={isLocating ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>

              {/* Expandable Location Picker (Google Maps Search + Quick Area Presets) */}
              {isCustomLocSearchOpen && (
                <div className="pt-2.5 border-t border-slate-800 space-y-2.5 animate-fade-in">
                  <div className="relative flex items-center">
                    <Search size={14} className="absolute left-3 text-emerald-400 pointer-events-none" />
                    <input
                      type="text"
                      value={customLocQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomLocQuery(val);
                        if (customLocTimerRef.current) clearTimeout(customLocTimerRef.current);
                        if (val.trim().length >= 2) {
                          customLocTimerRef.current = setTimeout(async () => {
                            const res = await searchOnlineThailandPlaces(val, userLocation);
                            setCustomLocOnlineResults(res);
                          }, 320);
                        } else {
                          setCustomLocOnlineResults([]);
                        }
                      }}
                      placeholder="พิมพ์ชื่อสถานที่, ถนน, ห้าง, จังหวัด..."
                      className="w-full bg-slate-950 border border-emerald-500/45 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                    />
                    {customLocQuery && (
                      <button
                        onClick={() => {
                          setCustomLocQuery('');
                          setCustomLocOnlineResults([]);
                        }}
                        className="absolute right-2.5 text-slate-400 hover:text-white"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {/* Quick Area Pills */}
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <button
                      onClick={() => {
                        handleRefreshGps();
                        setIsCustomLocSearchOpen(false);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 font-bold flex items-center gap-1"
                    >
                      <Crosshair size={11} />
                      <span>GPS ดาวเทียมจริง</span>
                    </button>
                    {[
                      { label: 'ไทรน้อย', lat: 13.98, lng: 100.315, name: 'ไทรน้อย (จ.นนทบุรี)', icon: Home },
                      { label: 'บางใหญ่', lat: 13.876, lng: 100.4115, name: 'เซ็นทรัล เวสต์เกต บางใหญ่', icon: Building2 },
                      { label: 'พระราม 2', lat: 13.628, lng: 100.412, name: 'เซ็นทรัล พระราม 2', icon: Car },
                      { label: 'บางนา', lat: 13.6465, lng: 100.68, name: 'เมกาบางนา', icon: Building2 }
                    ].map((loc) => {
                      const Icon = loc.icon;
                      return (
                        <button
                          key={loc.label}
                          onClick={() => {
                            handleSetCustomLocation(loc.lat, loc.lng, loc.name);
                            setIsCustomLocSearchOpen(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white font-semibold flex items-center gap-1"
                        >
                          <Icon size={11} />
                          <span>{loc.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Place Results */}
                  {customLocQuery.trim().length > 0 && (
                    <div className="max-h-44 overflow-y-auto rounded-xl bg-slate-950 border border-slate-800 divide-y divide-slate-800/70">
                      {[
                        ...searchLocalThailandPlaces(customLocQuery, userLocation, stations),
                        ...customLocOnlineResults
                      ]
                        .slice(0, 6)
                        .map((loc) => (
                          <button
                            key={loc.id}
                            onClick={() => {
                              handleSetCustomLocation(loc.lat, loc.lng, loc.name);
                              setIsCustomLocSearchOpen(false);
                              setCustomLocQuery('');
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-slate-800/80 flex items-center justify-between gap-2 transition"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <MapPin size={13} className="text-emerald-400 flex-shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{loc.name}</div>
                                <div className="text-[10px] text-slate-400 truncate">{loc.sub}</div>
                              </div>
                            </div>
                            <span className="text-[10px] text-emerald-400 font-bold flex-shrink-0">เลือก</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. STREAMLINED HERO CARD: JAECOO 5 EV + NEAREST AVAILABLE CHARGER */}
            {(() => {
              const nearestFree = stations.find((s) => getStationAccessInfo(s).canEnterImmediately) || stations[0];
              const nearestAccess = getStationAccessInfo(nearestFree);
              return (
                <div className="p-4 rounded-3xl bg-gradient-to-br from-[#122238] via-[#0e192b] to-[#0a121f] border border-emerald-500/45 shadow-lg space-y-3">
                  {/* Compact Car & Battery Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/35 flex items-center justify-center text-emerald-400 flex-shrink-0">
                        <Car size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-white text-sm truncate">{carData.model}</div>
                        <div className="text-xs text-slate-300 truncate">
                          แบต <b className="text-emerald-400 font-mono">{batteryPct}%</b> • วิ่งได้{' '}
                          <b className="text-white font-mono">~{estimatedRange} กม.</b>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsSosOpen(true)}
                        title="โหมดฉุกเฉินแบตใกล้หมด (SOS Rescue)"
                        className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1 active:scale-95 transition ${
                          batteryPct <= 20
                            ? 'bg-rose-500 text-white border-rose-400 animate-pulse shadow'
                            : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        <AlertTriangle size={12} />
                        <span>SOS</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsBatteryPickerOpen(!isBatteryPickerOpen)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-500/35 text-emerald-300 text-[11px] font-extrabold flex items-center gap-1 active:scale-95 transition"
                      >
                        <BatteryCharging size={13} />
                        <span>ปรับแบต</span>
                      </button>
                    </div>
                  </div>

                  {/* Collapsible Quick Battery Selector */}
                  {isBatteryPickerOpen && (
                    <div className="grid grid-cols-4 gap-1.5 pt-1 animate-fade-in">
                      {[20, 50, 80, 100].map((pct) => (
                        <button
                          key={pct}
                          onClick={() => {
                            handleSaveCarSettings(carData, pct);
                            setIsBatteryPickerOpen(false);
                          }}
                          className={`py-2 rounded-xl text-xs font-extrabold border transition active:scale-95 ${
                            batteryPct === pct
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                              : 'bg-slate-900 text-slate-300 border-slate-800'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Focused Nearest Available Charger Card (Honest Occupancy + 1-Tap Official App Check) */}
                  {nearestFree && nearestAccess && (() => {
                    void crowdVersion;
                    const nearestHonest = estimateStationFreeChance(nearestFree);
                    const nearestApp = getProviderAppLink(nearestFree.provider, nearestFree.providerAppUrl);
                    return (
                    <div className="p-3.5 rounded-2xl bg-slate-950/85 border border-emerald-500/30 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-emerald-400 font-extrabold flex items-center gap-1">
                          <Zap size={13} className="fill-emerald-400" />
                          <span>ตู้ชาร์จ CCS2 ใกล้สุดตอนนี้</span>
                        </span>
                        <span className="font-mono font-extrabold text-white text-xs">
                          {nearestFree.distanceKm != null ? `${nearestFree.distanceKm} กม.` : 'ใกล้คุณ'} • {nearestFree.powerKw || 120} kW
                        </span>
                      </div>

                      <div>
                        <h3
                          onClick={() => setSelectedStation(nearestFree)}
                          className="text-white font-extrabold text-sm sm:text-base leading-snug line-clamp-1 cursor-pointer hover:text-emerald-300"
                        >
                          {nearestFree.name}
                        </h3>
                        <div className="flex items-center justify-between gap-2 mt-1 text-[11px]">
                          <span className="text-emerald-300 font-bold truncate flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
                            <span className="truncate">{nearestHonest.badgeText}</span>
                          </span>
                          <span className="text-cyan-300 font-bold whitespace-nowrap flex-shrink-0 flex items-center gap-1">
                            {nearestAccess.isPureWalkIn ? (
                              <CheckCircle2 size={11} className="text-emerald-400" />
                            ) : (
                              <CalendarCheck size={11} />
                            )}
                            <span>{nearestAccess.isPureWalkIn ? 'ไม่ต้องจอง' : 'จองได้'}</span>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-5 gap-2 pt-0.5">
                        <a
                          href={nearestApp.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="col-span-2 min-h-[42px] py-2 px-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-extrabold text-xs flex items-center justify-center truncate active:scale-95 transition"
                        >
                          <span className="truncate">เช็กสดแอปค่าย</span>
                        </a>
                        <button
                          onClick={() => handleNavigate(nearestFree)}
                          className="col-span-3 min-h-[42px] py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm shadow flex items-center justify-center gap-1.5 active:scale-95 transition"
                        >
                          <Navigation size={14} className="stroke-[2.5]" />
                          <span>นำทางทันที</span>
                        </button>
                      </div>
                    </div>
                    );
                  })()}
                </div>
              );
            })()}

            {/* 2.5 COMPACT AI CO-PILOT CCS2 AUTO-ALERT BAR */}
            <div
              className={`p-3 rounded-2xl border transition space-y-2 text-xs ${
                autoScoutEnabled
                  ? 'bg-emerald-950/35 border-emerald-500/40'
                  : 'bg-slate-900/80 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      autoScoutEnabled
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <Volume2 size={14} className={autoScoutEnabled ? 'animate-pulse' : ''} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-white text-xs truncate">
                      AI คอยแจ้งตู้ชาร์จ CCS2 ว่างข้างหน้า
                    </div>
                    <div className="text-[10px] text-emerald-300 truncate">
                      {autoScoutEnabled
                        ? `เตือนเฉพาะตอนรถวิ่งจริง (เว้น 90 วิ) • ระยะ ${autoScoutRadiusKm} กม.`
                        : 'ปิดอยู่ (แตะเปิดเพื่อให้ AI คอยพูดเตือนขณะขับ)'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAnnounceAheadCcs2Now()}
                    className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-[11px] font-extrabold active:scale-95 transition whitespace-nowrap"
                  >
                    แจ้งข้างหน้า
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleAutoScout}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border active:scale-95 transition whitespace-nowrap ${
                      autoScoutEnabled
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {autoScoutEnabled ? 'เปิดอยู่' : 'ปิดอยู่'}
                  </button>
                </div>
              </div>

              {autoScoutEnabled && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-emerald-500/20 text-[10px]">
                  <span className="text-slate-300 font-semibold truncate">ระยะเตือนล่วงหน้า (เฉพาะหัว CCS2 ว่าง):</span>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {[2, 5, 10].map((km) => (
                      <button
                        key={km}
                        type="button"
                        onClick={() => handleChangeAutoScoutRadius(km)}
                        className={`px-2 py-0.5 rounded-lg font-extrabold border transition ${
                          autoScoutRadiusKm === km
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        {km} กม.
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3. CLEAN 1-LINE SEARCH + VOICE MIC + COLLAPSIBLE FILTER DRAWER */}
            {(() => {
              const activeFilterCount =
                (selectedRouteId !== 'all' ? 1 : 0) +
                (providerFilter !== 'ALL' ? 1 : 0) +
                (onlyAvailableFilter ? 1 : 0) +
                (emptyOnlyFilter ? 1 : 0) +
                (walkInOnlyFilter ? 1 : 0) +
                (fastOnlyFilter ? 1 : 0) +
                (festivalBypassFilter ? 1 : 0) +
                (amenityFilter !== 'ALL' ? 1 : 0) +
                (sortBy !== 'distance' ? 1 : 0);

              return (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="ค้นหาชื่อปั๊ม, ค่ายชาร์จ, จังหวัด..."
                        className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-slate-900/95 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    <button
                      onClick={() => {
                        soundEffects.playListening();
                        setIsVoiceModalOpen(true);
                      }}
                      title="ถามผู้ช่วยเสียง AI"
                      className="h-[42px] w-[42px] rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-400 flex items-center justify-center flex-shrink-0 active:scale-95 transition"
                    >
                      <Mic size={17} />
                    </button>

                    <button
                      onClick={() => setIsFilterDrawerOpen(!isFilterDrawerOpen)}
                      className={`h-[42px] px-3 rounded-2xl border text-xs font-extrabold flex items-center gap-1.5 flex-shrink-0 active:scale-95 transition ${
                        isFilterDrawerOpen || activeFilterCount > 0
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-200 border-slate-800'
                      }`}
                    >
                      <Filter size={14} />
                      <span>ตัวกรอง{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                    </button>
                  </div>

                  {/* 4 Everyday Quick Pills (Clean 2x2 Grid incl. Festival Bypass) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                    <button
                      onClick={() => setOnlyAvailableFilter(!onlyAvailableFilter)}
                      className={`py-2 px-2 rounded-xl font-extrabold border transition active:scale-95 truncate ${
                        onlyAvailableFilter
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900/90 text-slate-300 border-slate-800'
                      }`}
                    >
                      ว่างเข้าได้เลย
                    </button>

                    <button
                      onClick={() => setWalkInOnlyFilter(!walkInOnlyFilter)}
                      className={`py-2 px-2 rounded-xl font-extrabold border transition active:scale-95 truncate ${
                        walkInOnlyFilter
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900/90 text-slate-300 border-slate-800'
                      }`}
                    >
                      ไม่ต้องจอง
                    </button>

                    <button
                      onClick={() => setFestivalBypassFilter(!festivalBypassFilter)}
                      className={`py-2 px-2 rounded-xl font-extrabold border transition active:scale-95 truncate ${
                        festivalBypassFilter
                          ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                          : 'bg-slate-900/90 text-amber-300 border-slate-800'
                      }`}
                    >
                      หลบคิวเทศกาล
                    </button>

                    <button
                      onClick={() => {
                        const order = ['distance', 'available', 'power', 'price'];
                        const next = order[(order.indexOf(sortBy) + 1) % order.length];
                        setSortBy(next);
                      }}
                      className="py-2 px-2 rounded-xl font-extrabold border bg-slate-900/90 text-cyan-300 border-slate-800 active:scale-95 transition truncate"
                    >
                      เรียง:{' '}
                      {sortBy === 'distance'
                        ? 'ใกล้สุด'
                        : sortBy === 'available'
                        ? 'ว่างสุด'
                        : sortBy === 'power'
                        ? 'เร็วสุด'
                        : 'ถูกสุด'}
                    </button>
                  </div>

                  {/* Organized Collapsible Filter Drawer (Regions + 11 Brands + Sort + Special) */}
                  {isFilterDrawerOpen && (
                    <div className="p-4 rounded-3xl bg-slate-950/95 border border-slate-800 shadow-2xl space-y-3.5 text-xs animate-fade-in">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="font-extrabold text-white">ตัวกรองและเรียงลำดับทั้งหมด</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              handleSelectRoute('all');
                              setProviderFilter('ALL');
                              setOnlyAvailableFilter(false);
                              setEmptyOnlyFilter(false);
                              setWalkInOnlyFilter(false);
                              setFastOnlyFilter(false);
                              setFestivalBypassFilter(false);
                              setAmenityFilter('ALL');
                              setSortBy('distance');
                            }}
                            className="text-[11px] font-bold text-rose-400 hover:underline"
                          >
                            ล้างทั้งหมด
                          </button>
                          <button
                            onClick={() => setIsFilterDrawerOpen(false)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-extrabold text-[11px]"
                          >
                            เสร็จสิ้น
                          </button>
                        </div>
                      </div>

                      {/* Sort 4 Modes */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-400 block">1. เรียงลำดับสถานี:</span>
                        <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                          {[
                            { id: 'distance', label: 'ใกล้รถสุด' },
                            { id: 'available', label: 'ว่างมากสุด' },
                            { id: 'power', label: 'ชาร์จเร็วสุด' },
                            { id: 'price', label: 'ค่าไฟถูกสุด' }
                          ].map((s) => (
                            <button
                              key={s.id}
                              onClick={() => setSortBy(s.id)}
                              className={`py-2 px-1 rounded-xl font-extrabold border transition ${
                                sortBy === s.id
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-800'
                              }`}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Special Conditions */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-400 block">2. สิ่งอำนวยความสะดวกในปั๊ม / ห้าง:</span>
                        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                          {[
                            { id: 'coffee', label: 'มีร้านกาแฟ' },
                            { id: 'food', label: '7-Eleven / อาหาร' },
                            { id: 'roofed', label: 'ในห้าง / มีหลังคา' }
                          ].map((am) => (
                            <button
                              key={am.id}
                              onClick={() => setAmenityFilter(amenityFilter === am.id ? 'ALL' : am.id)}
                              className={`py-2 px-1.5 rounded-xl font-extrabold border transition truncate ${
                                amenityFilter === am.id
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-800'
                              }`}
                            >
                              {am.label}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <button
                            onClick={() => setEmptyOnlyFilter(!emptyOnlyFilter)}
                            className={`py-2 px-2.5 rounded-xl font-extrabold border transition ${
                              emptyOnlyFilter
                                ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                                : 'bg-slate-900 text-slate-300 border-slate-800'
                            }`}
                          >
                            โล่งไร้คน (ว่างครบทุกหัว)
                          </button>
                          <button
                            onClick={() => setFastOnlyFilter(!fastOnlyFilter)}
                            className={`py-2 px-2.5 rounded-xl font-extrabold border transition ${
                              fastOnlyFilter
                                ? 'bg-amber-400 text-slate-950 border-amber-300'
                                : 'bg-slate-900 text-slate-300 border-slate-800'
                            }`}
                          >
                            Ultra Fast (150 kW+)
                          </button>
                        </div>
                      </div>

                      {/* Region / Highway Selector */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-400 block">3. ภูมิภาค / เส้นทางหลวง:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {ROUTES.map((route) => (
                            <button
                              key={route.id}
                              onClick={() => handleSelectRoute(route.id)}
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                                selectedRouteId === route.id
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-800'
                              }`}
                            >
                              {route.name.split(' (')[0]}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* EV Charging Networks */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-400 block">4. เลือกเครือข่ายตู้ชาร์จ:</span>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            onClick={() => setProviderFilter('ALL')}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border ${
                              providerFilter === 'ALL'
                                ? 'bg-white text-slate-950 border-white'
                                : 'bg-slate-900 text-slate-300 border-slate-800'
                            }`}
                          >
                            ทุกค่าย ({stations.length})
                          </button>
                          {[
                            { id: 'EV STATION PLUZ', label: 'ปตท. PluZ' },
                            { id: 'PEA VOLTA', label: 'PEA VOLTA' },
                            { id: 'ALTERVIM', label: 'Altervim' },
                            { id: 'ELEXA (EGAT)', label: 'EleXA' },
                            { id: 'MEA EV', label: 'MEA EV' },
                            { id: 'EA ANYWHERE', label: 'EA Anywhere' },
                            { id: 'SHELL RECHARGE', label: 'Shell Recharge' },
                            { id: 'EVOLT', label: 'Evolt' },
                            { id: 'ON-ION', label: 'ON-ION' },
                            { id: 'SHARGE', label: 'SHARGE' },
                            { id: 'REVERSHARGER', label: 'RêverSharger' },
                            { id: 'TESLA SUPERCHARGER', label: 'Tesla' },
                            { id: 'SPARK EV', label: 'Spark EV' },
                            { id: 'MG SUPER CHARGE', label: 'MG Charge' },
                            { id: 'GWM HYPERCHARGE', label: 'GWM' }
                          ].map((brand) => (
                            <button
                              key={brand.id}
                              onClick={() => setProviderFilter(providerFilter === brand.id ? 'ALL' : brand.id)}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                                providerFilter === brand.id
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-800'
                              }`}
                            >
                              {brand.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 4. CRISP 1-ROW LIST BAR: Count | Card/Radar | Compare 2 Stations */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="text-white font-extrabold text-sm flex items-center gap-1.5 min-w-0">
                <span className="truncate">สถานีชาร์จ ({filteredStations.length})</span>
                {liveFeedMeta?.totalCount > 0 && (
                  <span className="hidden sm:inline-flex px-2 py-0.5 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-bold text-cyan-300 whitespace-nowrap">
                    ซิงก์ทั่วไทย {liveFeedMeta.updatedDateTh}
                  </span>
                )}
                <button
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                  title="รีเฟรชรายงานสดและดึงตู้เปิดใหม่ทั่วไทย"
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-emerald-400 active:scale-95 transition flex-shrink-0"
                >
                  <RotateCw size={12} className={isRefreshing ? 'animate-spin' : ''} />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setCompareStationAId(filteredStations[0]?.id || stations[0]?.id || null);
                    setIsCompareOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-xs text-cyan-300 font-bold flex items-center gap-1 active:scale-95 transition"
                >
                  <ArrowLeftRight size={12} />
                  <span>เทียบ 2 ตู้</span>
                </button>

                <div className="flex items-center bg-slate-900 p-0.5 rounded-xl border border-slate-800 text-xs">
                  <button
                    onClick={() => setViewMode('list')}
                    className={`px-2.5 py-1 rounded-lg font-extrabold flex items-center gap-1 transition ${
                      viewMode === 'list' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    <List size={12} />
                    <span>การ์ด</span>
                  </button>
                  <button
                    onClick={() => setViewMode('map')}
                    className={`px-2.5 py-1 rounded-lg font-extrabold flex items-center gap-1 transition ${
                      viewMode === 'map' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    <Radar size={12} />
                    <span>แผนที่</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Radar Map View OR Station Cards List */}
            {viewMode === 'map' ? (
              <Suspense fallback={<TabLoadingFallback />}>
                <InteractiveRadarMap
                  stations={filteredStations}
                  userLocation={userLocation}
                  onSelectStation={(s) => setSelectedStation(s)}
                  onNavigate={(s) => handleNavigate(s)}
                />
              </Suspense>
            ) : (
              <div className="space-y-4 pt-1">
                {filteredStations.slice(0, visibleStationLimit).map((station) => (
                  <StationCard
                    key={station.id}
                    station={station}
                    quickTagIds={stationTagsMap[station.id] || []}
                    crowdVersion={crowdVersion}
                    onSelect={(s) => setSelectedStation(s)}
                    onNavigate={(s) => handleNavigate(s)}
                  />
                ))}

                {filteredStations.length > visibleStationLimit && (
                  <button
                    type="button"
                    onClick={() => setVisibleStationLimit((n) => n + 30)}
                    className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 font-extrabold text-xs active:scale-[0.99] transition"
                  >
                    แสดงสถานีชาร์จเพิ่มอีก 30 แห่ง (แสดงอยู่ {visibleStationLimit} จาก {filteredStations.length} แห่ง)
                  </button>
                )}

                {filteredStations.length === 0 && (
                  <div className="text-center py-12 rounded-3xl bg-slate-900/50 border border-slate-800 p-6 space-y-3">
                    <p className="text-slate-300 font-semibold text-sm">ไม่พบสถานีตามตัวกรองที่เลือก</p>
                    <button
                      onClick={() => {
                        setProviderFilter('ALL');
                        setOnlyAvailableFilter(false);
                        setEmptyOnlyFilter(false);
                        setWalkInOnlyFilter(false);
                        setFastOnlyFilter(false);
                        setFestivalBypassFilter(false);
                        setAmenityFilter('ALL');
                        setSearchQuery('');
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
                    >
                      ล้างตัวกรองทั้งหมด
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Route Planner */}
        {activeTab === 'plan' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <RoutePlannerTab
              stations={stations}
              userLocation={userLocation}
              carData={carData}
              batteryPct={batteryPct}
              onSelect={(s) => setSelectedStation(s)}
              onNavigate={(s) => handleNavigate(s)}
            />
          </Suspense>
        )}

        {/* Tab 3: Dedicated Charging Calculator, Timer & Expense Tracker */}
        {activeTab === 'calc' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <ChargingCalculatorTab
              car={carData}
              batteryPct={batteryPct}
              onSaveCarSettings={handleSaveCarSettings}
              globalTimer={{
                running: chargingTimerRunning,
                remainingSec: chargingTimerRemainSec,
                targetPct: chargingTimerTargetPct,
                banner: chargingTimerBanner,
                onStart: handleStartChargingTimer,
                onStop: handleStopChargingTimer
              }}
            />
          </Suspense>
        )}

        {/* Tab 4: My EV Car (Battery, Speed Simulator, Parking Memo, V2L & Pre-Trip Checklist) */}
        {activeTab === 'car' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <MyCarTab
              car={carData}
              batteryPct={batteryPct}
              onSaveCarSettings={handleSaveCarSettings}
            />
          </Suspense>
        )}

        {/* Tab 5: Emergency Hotlines, Favorites & Cloud OTA */}
        {activeTab === 'saved' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <SavedStationsTab
              stations={stations}
              userLocation={userLocation}
              onSelect={(s) => setSelectedStation(s)}
              onNavigate={(s) => handleNavigate(s)}
              themeMode={themeMode}
              onChangeThemeMode={setThemeMode}
            />
          </Suspense>
        )}
      </main>

      {/* Side-by-Side 2-Station Comparator Modal */}
      {isCompareOpen && (
        <Suspense fallback={null}>
          <StationCompareModal
            isOpen={isCompareOpen}
            onClose={() => setIsCompareOpen(false)}
            stations={filteredStations.length >= 2 ? filteredStations : stations}
            initialStationAId={compareStationAId}
            onNavigate={handleNavigate}
            onSelectStation={(s) => setSelectedStation(s)}
          />
        </Suspense>
      )}

      {/* Full-Screen Driving HUD Mode */}
      {isDrivingHudOpen && (
        <Suspense fallback={null}>
          <DrivingHudModal
            isOpen={isDrivingHudOpen}
            onClose={() => setIsDrivingHudOpen(false)}
            carData={carData}
            batteryPct={batteryPct}
            onChangeBattery={handleSaveCarSettings}
            stations={stations}
            userLocation={userLocation}
            onNavigate={handleNavigate}
            onOpenVoice={() => setIsVoiceModalOpen(true)}
            onSelectStation={(s) => setSelectedStation(s)}
            autoScoutEnabled={autoScoutEnabled}
            autoScoutRadiusKm={autoScoutRadiusKm}
            onToggleAutoScout={handleToggleAutoScout}
            onChangeAutoScoutRadius={handleChangeAutoScoutRadius}
            onAnnounceAheadNow={handleAnnounceAheadCcs2Now}
            onOpenSos={() => {
              setIsDrivingHudOpen(false);
              setIsSosOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* SOS Low-Battery Emergency Rescue Modal */}
      {isSosOpen && (
        <Suspense fallback={null}>
          <SosRescueModal
            isOpen={isSosOpen}
            onClose={() => setIsSosOpen(false)}
            carData={carData}
            batteryPct={batteryPct}
            onChangeBattery={handleSaveCarSettings}
            stations={stations}
            onNavigate={handleNavigate}
            onSelectStation={(s) => setSelectedStation(s)}
          />
        </Suspense>
      )}

      {/* Station Details Bottom Sheet / Modal */}
      <StationDetailModal
        station={selectedStation}
        carData={carData}
        batteryPct={batteryPct}
        onClose={() => setSelectedStation(null)}
        onNavigate={handleNavigate}
        onReportStatus={handleReportStatus}
        onCompare={(s) => {
          setCompareStationAId(s.id);
          setIsCompareOpen(true);
        }}
      />

      {/* Voice Assistant Modal */}
      <VoiceModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        stations={stations}
        onSelectStation={(s) => setSelectedStation(s)}
        onNavigate={handleNavigate}
      />

      {/* Bottom Fixed Navigation Bar (5 Clearly Separated Tabs) */}
      <BottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        availableCount={stations.filter((s) => getStationAccessInfo(s).canEnterImmediately).length}
      />
    </div>
  );
}

export default App;
