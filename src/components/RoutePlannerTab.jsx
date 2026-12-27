import React, { useState, useMemo, useEffect, useRef, lazy, Suspense } from 'react';
import {
  Route,
  Navigation,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  ArrowUpDown,
  Crosshair,
  List,
  CheckCircle2,
  CalendarCheck,
  Search,
  X,
  Loader2,
  Share2,
  Bookmark,
  Trash2,
  Sun,
  Cloud,
  CloudRain,
  CloudLightning,
  AlertTriangle,
  Gauge,
  Clock,
  Moon,
  RefreshCw,
  BatteryCharging,
  ExternalLink
} from 'lucide-react';
import { NATIONWIDE_STATIONS } from '../data/stations';
import {
  getStationAccessInfo,
  stationMatchesAmenity,
  isThailandOffPeakNow,
  getFestivalQueueProfile,
  getPreBookSlotAdvice
} from '../utils/stationStatus';
import { shareTextOrCopy } from '../utils/shareUtils';
import {
  THAILAND_PLACES_DB,
  calculateHaversineKm,
  inferCorridorFromCoords,
  searchLocalThailandPlaces,
  searchOnlineThailandPlaces,
  reverseGeocodeThailand,
  fetchRealDrivingRoute,
  fetchDestinationWeather
} from '../services/placeSearchService';

const RouteLeafletMap = lazy(() =>
  import('./RouteLeafletMap').then((m) => ({ default: m.RouteLeafletMap }))
);

const DEFAULT_SAVED_TRIPS = [
  {
    id: 'trip-huahin',
    label: 'บางใหญ่ -> หัวหิน',
    origin: THAILAND_PLACES_DB[0],
    dest: THAILAND_PLACES_DB.find((p) => p.name.includes('หัวหิน')) || THAILAND_PLACES_DB[20],
    isRoundTrip: false
  },
  {
    id: 'trip-pattaya',
    label: 'บางใหญ่ -> พัทยา',
    origin: THAILAND_PLACES_DB[0],
    dest: THAILAND_PLACES_DB.find((p) => p.name.includes('พัทยา')) || THAILAND_PLACES_DB[36],
    isRoundTrip: false
  },
  {
    id: 'trip-khaoyai',
    label: 'บางใหญ่ -> เขาใหญ่',
    origin: THAILAND_PLACES_DB[0],
    dest: THAILAND_PLACES_DB.find((p) => p.name.includes('เขาใหญ่')) || THAILAND_PLACES_DB[44],
    isRoundTrip: false
  }
];

function resolveBestLocalPlace(queryText, userLocation, fallback, stationCatalog = NATIONWIDE_STATIONS) {
  if (!queryText) return fallback;
  const q = queryText.trim().toLowerCase();

  if (q.includes('ตำแหน่งปัจจุบัน') || q.includes('พิกัดรถ') || q.includes('gps')) {
    if (userLocation && userLocation.lat && userLocation.lng) {
      return {
        name: userLocation.areaName || 'ตำแหน่งปัจจุบันของรถ (GPS)',
        sub: `พิกัด ${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}`,
        lat: userLocation.lat,
        lng: userLocation.lng,
        corridor: inferCorridorFromCoords(userLocation.lat, userLocation.lng)
      };
    }
  }

  const localMatches = searchLocalThailandPlaces(queryText, userLocation, stationCatalog);
  if (localMatches.length > 0) {
    return localMatches[0];
  }

  return fallback;
}

export function RoutePlannerTab({ stations, userLocation, carData, batteryPct = 80, onSelect, onNavigate }) {
  const stationCatalog = useMemo(
    () => (Array.isArray(stations) && stations.length > 0 ? stations : NATIONWIDE_STATIONS),
    [stations]
  );

  const [originPlace, setOriginPlace] = useState(() => {
    if (userLocation && userLocation.lat && userLocation.lng) {
      return {
        name: userLocation.areaName || 'ตำแหน่งปัจจุบันของฉัน (GPS)',
        sub: 'พิกัดดาวเทียมปัจจุบันของรถ',
        lat: userLocation.lat,
        lng: userLocation.lng,
        corridor: inferCorridorFromCoords(userLocation.lat, userLocation.lng),
        isCurrentGps: true
      };
    }
    return THAILAND_PLACES_DB[0];
  });

  const [destPlace, setDestPlace] = useState(() => {
    return THAILAND_PLACES_DB.find((p) => p.name.includes('หัวหิน')) || THAILAND_PLACES_DB[20];
  });

  const [originText, setOriginText] = useState(() => originPlace.name);
  const [destText, setDestText] = useState(() => destPlace.name);

  // Optional Mid-Trip Waypoint
  const [hasWaypoint, setHasWaypoint] = useState(false);
  const [waypointPlace, setWaypointPlace] = useState(null);
  const [waypointText, setWaypointText] = useState('');

  // Speed, Round-Trip, Festival Anti-Queue Mode, Departure ETA Clock & Saved Trips
  const [cruiseSpeedKmh, setCruiseSpeedKmh] = useState(110); // 90 | 110 | 120
  const [isRoundTrip, setIsRoundTrip] = useState(false);
  const [festivalMode, setFestivalMode] = useState(false); // Holiday / Songkran / New Year Anti-Queue Mode
  const [departureMode, setDepartureMode] = useState('now'); // 'now' | 'early0400' | 'early0530' | 'night2030' | 'night2130' | 'custom'
  const [customDepartTime, setCustomDepartTime] = useState('06:00');
  const [travelDayType, setTravelDayType] = useState('today'); // 'today' | 'weekend'
  const [nowClockMs, setNowClockMs] = useState(() => Date.now());
  const [savedTrips, setSavedTrips] = useState(() => {
    try {
      const saved = localStorage.getItem('ev_plug_scout_saved_trips');
      return saved ? JSON.parse(saved) : DEFAULT_SAVED_TRIPS;
    } catch {
      return DEFAULT_SAVED_TRIPS;
    }
  });

  useEffect(() => {
    const id = setInterval(() => setNowClockMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  // Live Autocomplete, OSRM Routing & Destination Weather
  const [activeField, setActiveField] = useState(null); // 'origin' | 'waypoint' | 'dest' | null
  const [onlineSuggestions, setOnlineSuggestions] = useState([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [realRoadRoute, setRealRoadRoute] = useState(null);
  const [destWeather, setDestWeather] = useState(null);
  const [gpsAddressName, setGpsAddressName] = useState('');
  const [showAllCorridorStops, setShowAllCorridorStops] = useState(false);
  const [planBSwaps, setPlanBSwaps] = useState({}); // { [legIndex]: backupStationId }
  const [openPlanBLegIdx, setOpenPlanBLegIdx] = useState(null);
  const [feedbackBanner, setFeedbackBanner] = useState('');
  const searchTimeoutRef = useRef(null);

  // Reverse-geocode GPS coords cleanly
  useEffect(() => {
    let active = true;
    if (userLocation?.lat && userLocation?.lng) {
      reverseGeocodeThailand(userLocation.lat, userLocation.lng).then((addr) => {
        if (active && addr) {
          setGpsAddressName(addr);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [userLocation?.lat, userLocation?.lng]);

  // Live Online Thailand Place Search (Nominatim OSM Thailand)
  useEffect(() => {
    if (!activeField) return;
    const query =
      activeField === 'origin' ? originText : activeField === 'waypoint' ? waypointText : destText;
    const cleanQ = (query || '').replace(/ตำแหน่งปัจจุบัน.*/, '').trim();

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (cleanQ.length < 2) return;

    searchTimeoutRef.current = setTimeout(async () => {
      setIsSearchingOnline(true);
      const results = await searchOnlineThailandPlaces(cleanQ, userLocation);
      setOnlineSuggestions(results);
      setIsSearchingOnline(false);
    }, 320);

    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [originText, waypointText, destText, activeField, userLocation]);

  const resolvedOrigin = useMemo(() => {
    if (originPlace && originText.trim() === originPlace.name.trim()) return originPlace;
    return resolveBestLocalPlace(originText, userLocation, originPlace, stationCatalog);
  }, [originText, originPlace, userLocation, stationCatalog]);

  const resolvedDest = useMemo(() => {
    if (destPlace && destText.trim() === destPlace.name.trim()) return destPlace;
    return resolveBestLocalPlace(destText, userLocation, destPlace, stationCatalog);
  }, [destText, destPlace, userLocation, stationCatalog]);

  // Fetch Real 2-Point or 3-Point OSRM Highway Route
  useEffect(() => {
    let active = true;
    const activeWp = hasWaypoint && waypointPlace?.lat ? waypointPlace : null;
    if (resolvedOrigin?.lat && resolvedDest?.lat) {
      fetchRealDrivingRoute(
        resolvedOrigin.lat,
        resolvedOrigin.lng,
        resolvedDest.lat,
        resolvedDest.lng,
        activeWp
      ).then((routeData) => {
        if (active) setRealRoadRoute(routeData);
      });
    }
    return () => {
      active = false;
    };
  }, [resolvedOrigin, resolvedDest, hasWaypoint, waypointPlace]);

  // Fetch Live Destination Weather via Open-Meteo API
  useEffect(() => {
    let active = true;
    if (resolvedDest?.lat && resolvedDest?.lng) {
      fetchDestinationWeather(resolvedDest.lat, resolvedDest.lng).then((w) => {
        if (active) setDestWeather(w);
      });
    }
    return () => {
      active = false;
    };
  }, [resolvedDest]);

  const combinedSuggestions = useMemo(() => {
    if (!activeField) return [];
    const query =
      activeField === 'origin' ? originText : activeField === 'waypoint' ? waypointText : destText;
    const cleanQ = (query || '').replace(/ตำแหน่งปัจจุบัน.*/, '').trim();
    const localList = searchLocalThailandPlaces(cleanQ, userLocation, stationCatalog);

    const seen = new Set(localList.map((i) => i.name.toLowerCase()));
    const merged = [...localList];
    if (cleanQ.length >= 2) {
      for (const onl of onlineSuggestions) {
        const key = onl.name.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(onl);
        }
      }
    }
    return merged.slice(0, 10);
  }, [activeField, originText, waypointText, destText, onlineSuggestions, userLocation, stationCatalog]);

  const handleSelectSuggestion = (field, place) => {
    if (field === 'origin') {
      setOriginPlace(place);
      setOriginText(place.name);
    } else if (field === 'waypoint') {
      setWaypointPlace(place);
      setWaypointText(place.name);
    } else {
      setDestPlace(place);
      setDestText(place.name);
    }
    setPlanBSwaps({});
    setOpenPlanBLegIdx(null);
    setActiveField(null);
  };

  const handleUseCurrentGpsAsOrigin = () => {
    if (userLocation?.lat && userLocation?.lng) {
      const addr =
        gpsAddressName ||
        userLocation.areaName ||
        `พิกัด ${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}`;
      const gpsPlace = {
        name: `ตำแหน่งปัจจุบัน (${addr})`,
        sub: addr,
        lat: userLocation.lat,
        lng: userLocation.lng,
        corridor: inferCorridorFromCoords(userLocation.lat, userLocation.lng),
        isCurrentGps: true
      };
      setOriginPlace(gpsPlace);
      setOriginText(gpsPlace.name);
      setActiveField(null);
    } else {
      const fallback = THAILAND_PLACES_DB[0];
      setOriginPlace(fallback);
      setOriginText(fallback.name);
      setActiveField(null);
    }
  };

  // Dynamic Route, Real Speed Efficiency, Weather Adjustment & Highway Charging Stop Calculation
  const routeCalculation = useMemo(() => {
    const originLoc = resolvedOrigin;
    const destLoc = resolvedDest;

    let straightDist = calculateHaversineKm(originLoc.lat, originLoc.lng, destLoc.lat, destLoc.lng) || 120;
    if (hasWaypoint && waypointPlace?.lat) {
      const leg1 = calculateHaversineKm(originLoc.lat, originLoc.lng, waypointPlace.lat, waypointPlace.lng) || 40;
      const leg2 = calculateHaversineKm(waypointPlace.lat, waypointPlace.lng, destLoc.lat, destLoc.lng) || 80;
      straightDist = leg1 + leg2;
    }

    const oneWayDistanceKm = realRoadRoute?.distanceKm || Math.max(10, Math.round(straightDist * 1.26));
    const drivingDistanceKm = isRoundTrip ? oneWayDistanceKm * 2 : oneWayDistanceKm;

    const speedAdjustFactor = cruiseSpeedKmh === 90 ? 1.12 : cruiseSpeedKmh === 120 ? 0.9 : 1.0;
    const baseOneWayMinutes = realRoadRoute?.durationMin || Math.round((oneWayDistanceKm / 78) * 60);
    const oneWayMinutes = Math.max(5, Math.round(baseOneWayMinutes * speedAdjustFactor));
    const minutes = isRoundTrip ? oneWayMinutes * 2 : oneWayMinutes;
    const hoursPart = Math.floor(minutes / 60);
    const minsPart = minutes % 60;
    const driveTimeText = hoursPart > 0 ? `~${hoursPart} ชม. ${minsPart} นาที` : `~${minsPart} นาที`;

    // Real Speed & Live Weather Consumption for JAECOO 5 EV Ultra
    const baseKmPerKwh = cruiseSpeedKmh === 90 ? 6.4 : cruiseSpeedKmh === 110 ? 5.6 : 4.8;
    const weatherFactor = destWeather?.efficiencyFactor || 1.0;
    const effectiveKmPerKwh = Math.round(baseKmPerKwh * weatherFactor * 100) / 100;

    const batteryCapacityKwh = carData?.batterySizeKwh || 67.0;
    const batteryUsedKwh = Math.round((drivingDistanceKm / effectiveKmPerKwh) * 10) / 10;
    const batteryUsedPct = Math.round((batteryUsedKwh / batteryCapacityKwh) * 100);
    const oneWayUsedPct = Math.round(((oneWayDistanceKm / effectiveKmPerKwh) / batteryCapacityKwh) * 100);
    const directArrivalPct = Math.round(batteryPct - oneWayUsedPct);

    const estTripEvCostBaht = Math.round(batteryUsedKwh * 5.2);
    const estTripGasCostBaht = Math.round(drivingDistanceKm * 3.1);
    const estTripSavingsBaht = Math.max(0, estTripGasCostBaht - estTripEvCostBaht);

    const destCorridor = destLoc.corridor || inferCorridorFromCoords(destLoc.lat, destLoc.lng);
    let highwayName = 'เส้นทางหลวงหลักตามพิกัด Google Maps';
    if (destCorridor === 'south') highwayName = 'ถ.กาญจนาภิเษก ทล.9 -> ถ.พระราม 2 -> ถ.เพชรเกษม ทล.4';
    else if (destCorridor === 'east') highwayName = 'ถ.กาญจนาภิเษก ทล.9 -> มอเตอร์เวย์ สาย 7 -> ถ.สุขุมวิท';
    else if (destCorridor === 'northeast') highwayName = 'ถ.พหลโยธิน -> มอเตอร์เวย์ M6 / ถ.มิตรภาพ ทล.2';
    else if (destCorridor === 'north') highwayName = 'ถ.สายเอเชีย ทล.32 -> ถ.พหลโยธิน ทล.1';
    else if (destCorridor === 'west') highwayName = 'มอเตอร์เวย์ M81 (บางใหญ่-กาญจนบุรี) -> ถ.แสงชูโต';

    const maxPerpKm = oneWayDistanceKm > 400 ? 80 : 50;
    const routeLegs = [];
    if (hasWaypoint && waypointPlace?.lat) {
      const l1 = calculateHaversineKm(originLoc.lat, originLoc.lng, waypointPlace.lat, waypointPlace.lng) || 1;
      const l2 = calculateHaversineKm(waypointPlace.lat, waypointPlace.lng, destLoc.lat, destLoc.lng) || 1;
      const tot = l1 + l2;
      const leg1Km = Math.max(5, Math.round((l1 / tot) * oneWayDistanceKm));
      routeLegs.push({ start: originLoc, end: waypointPlace, offsetKm: 0, lengthKm: leg1Km });
      routeLegs.push({ start: waypointPlace, end: destLoc, offsetKm: leg1Km, lengthKm: Math.max(5, oneWayDistanceKm - leg1Km) });
    } else {
      routeLegs.push({ start: originLoc, end: destLoc, offsetKm: 0, lengthKm: oneWayDistanceKm });
    }

    const dLng = destLoc.lng - originLoc.lng;
    const isHeadingSouth = destLoc.lat < originLoc.lat - 0.15;
    const allCorridorStops = [];
    for (const st of stationCatalog) {
      if (!st?.coordinates?.lat || !st?.coordinates?.lng) continue;
      if (oneWayDistanceKm > 60 && (st.id.includes('siamparagon') || st.id.includes('iconsiam'))) continue;
      if (dLng > 0 && st.id === 'east-pluz-motorway-inbound') continue;
      if (dLng < 0 && st.id === 'east-pluz-motorway-outbound') continue;
      if (!hasWaypoint && destCorridor === 'south' && isHeadingSouth && st.coordinates.lat > originLoc.lat + 0.03) continue;

      let bestMatch = null;
      for (const leg of routeLegs) {
        const legDLat = leg.end.lat - leg.start.lat;
        const legDLng = leg.end.lng - leg.start.lng;
        const legL2 = legDLat * legDLat + legDLng * legDLng || 0.00001;
        const vLat = st.coordinates.lat - leg.start.lat;
        const vLng = st.coordinates.lng - leg.start.lng;
        const t = (vLat * legDLat + vLng * legDLng) / legL2;
        const perpDist = (Math.abs(legDLat * vLng - legDLng * vLat) / Math.sqrt(legL2)) * 111.0;

        if (t >= 0.06 && t <= 1.08 && perpDist <= maxPerpKm) {
          const kmAlongRoute = Math.max(
            5,
            Math.min(oneWayDistanceKm, Math.round(leg.offsetKm + t * leg.lengthKm))
          );
          if (!bestMatch || perpDist < bestMatch.perpDist) {
            bestMatch = { t, kmAlongRoute, perpDist };
          }
        }
      }

      if (bestMatch && (oneWayDistanceKm <= 45 || bestMatch.kmAlongRoute >= 15)) {
        allCorridorStops.push({
          ...st,
          t: bestMatch.t,
          distFromOrigin: bestMatch.kmAlongRoute,
          perpDist: Math.round(bestMatch.perpDist * 10) / 10,
          isRoofed: stationMatchesAmenity(st, 'roofed')
        });
      }
    }

    if (allCorridorStops.length === 0) {
      const midLat = (originLoc.lat + destLoc.lat) / 2;
      const midLng = (originLoc.lng + destLoc.lng) / 2;
      const fallbackList = stationCatalog
        .filter((st) => st?.coordinates?.lat && st?.coordinates?.lng)
        .map((st) => {
          const distFromStart = Math.round(
            (calculateHaversineKm(originLoc.lat, originLoc.lng, st.coordinates.lat, st.coordinates.lng) || 20) * 1.2
          );
          const distToMid = calculateHaversineKm(midLat, midLng, st.coordinates.lat, st.coordinates.lng) || 999;
          return { ...st, distFromOrigin: distFromStart, distToMid, isRoofed: stationMatchesAmenity(st, 'roofed') };
        })
        .sort((a, b) => a.distToMid - b.distToMid)
        .slice(0, 5)
        .sort((a, b) => a.distFromOrigin - b.distFromOrigin);
      allCorridorStops.push(...fallbackList);
    } else {
      allCorridorStops.sort((a, b) => a.distFromOrigin - b.distFromOrigin);
    }

    const curatedStops = [];
    let primaryStop = allCorridorStops[0];

    if (oneWayDistanceKm > 400) {
      const stop1 =
        allCorridorStops.find((st) => st.distFromOrigin >= 160 && st.distFromOrigin <= 310 && st.powerKw >= 120) ||
        allCorridorStops.find((st) => st.distFromOrigin >= 120 && st.distFromOrigin <= 340);
      const stop2 =
        allCorridorStops.find((st) => st.distFromOrigin >= 350 && st.distFromOrigin <= 580 && st.id !== stop1?.id && st.powerKw >= 120) ||
        allCorridorStops.find((st) => st.distFromOrigin >= 340 && st.distFromOrigin <= 600 && st.id !== stop1?.id);
      const destStop = allCorridorStops.find(
        (st) => st.distFromOrigin >= oneWayDistanceKm - 40 && st.id !== stop1?.id && st.id !== stop2?.id
      );

      primaryStop = stop1 || stop2 || allCorridorStops[0];
      if (stop1) curatedStops.push({ ...stop1, stopRole: 'จุดแวะหลักที่ 1', isRecommended: true });
      if (stop2) curatedStops.push({ ...stop2, stopRole: 'จุดแวะหลักที่ 2', isRecommended: true });
      if (destStop) curatedStops.push({ ...destStop, stopRole: 'จุดชาร์จปลายทาง', isRecommended: false });
    } else {
      let bestScore = -1;
      allCorridorStops.forEach((st) => {
        const ratio = st.distFromOrigin / (oneWayDistanceKm || 1);
        if (ratio >= 0.22 && ratio <= 0.85) {
          // If raining at destination, prefer roofed/mall chargers slightly!
          const score = (st.powerKw || 120) + (destWeather?.isRainy && st.isRoofed ? 40 : 0);
          if (score > bestScore) {
            bestScore = score;
            primaryStop = st;
          }
        }
      });

      const backupStop = allCorridorStops.find((st) => {
        const ratio = st.distFromOrigin / (oneWayDistanceKm || 1);
        return ratio >= 0.14 && ratio <= 0.45 && st.id !== primaryStop?.id && st.distFromOrigin < (primaryStop?.distFromOrigin || 999);
      });
      const destinationStop = allCorridorStops.find(
        (st) => st.distFromOrigin >= oneWayDistanceKm - 30 && st.id !== primaryStop?.id && st.id !== backupStop?.id
      );

      if (backupStop) curatedStops.push({ ...backupStop, stopRole: 'จุดสำรองต้นทาง', isRecommended: false });
      if (primaryStop) curatedStops.push({ ...primaryStop, stopRole: 'จุดแวะหลักที่แนะนำ', isRecommended: true });
      if (destinationStop) curatedStops.push({ ...destinationStop, stopRole: 'จุดชาร์จปลายทาง', isRecommended: false });
    }

    curatedStops.sort((a, b) => a.distFromOrigin - b.distFromOrigin);

    const firstStopDist = primaryStop?.distFromOrigin || oneWayDistanceKm;
    const pctUsedToFirstStop = Math.round(((firstStopDist / effectiveKmPerKwh) / batteryCapacityKwh) * 100);
    const arrivalBatteryAtPrimary = Math.round(batteryPct - pctUsedToFirstStop);
    const isBatteryRiskToFirstStop = arrivalBatteryAtPrimary < 15;

    return {
      originLoc,
      destLoc,
      oneWayDistanceKm,
      drivingDistanceKm,
      oneWayMinutes,
      driveTimeText,
      highwayName,
      effectiveKmPerKwh,
      batteryCapacityKwh,
      batteryUsedKwh,
      batteryUsedPct,
      directArrivalPct,
      estTripEvCostBaht,
      estTripGasCostBaht,
      estTripSavingsBaht,
      arrivalBatteryAtPrimary,
      isBatteryRiskToFirstStop,
      primaryStop,
      smartStops: curatedStops.length > 0 ? curatedStops : allCorridorStops.slice(0, 3),
      allCorridorStops
    };
  }, [resolvedOrigin, resolvedDest, realRoadRoute, carData, batteryPct, isRoundTrip, hasWaypoint, waypointPlace, cruiseSpeedKmh, destWeather, stationCatalog]);

  // Multi-Stop Leg-by-Leg SoC Journey Planner + Plan B Backup Swaps + Live Trip ETA Clock
  const multiStopPlan = useMemo(() => {
    const baseNow = new Date(nowClockMs);
    const departDate = new Date(baseNow);

    if (departureMode === 'early0400') {
      departDate.setHours(4, 0, 0, 0);
    } else if (departureMode === 'early0530') {
      departDate.setHours(5, 30, 0, 0);
    } else if (departureMode === 'night2030') {
      departDate.setHours(20, 30, 0, 0);
    } else if (departureMode === 'night2130') {
      departDate.setHours(21, 30, 0, 0);
    } else if (departureMode === 'custom') {
      const [hh, mm] = String(customDepartTime || '06:00').split(':').map((n) => Number(n) || 0);
      departDate.setHours(hh, mm, 0, 0);
    }

    const fmtClock = (d) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`;

    const oneWayKm = Math.max(10, routeCalculation.oneWayDistanceKm || 100);
    const oneWayMins = Math.max(5, routeCalculation.oneWayMinutes || 60);
    const batteryCap = routeCalculation.batteryCapacityKwh || 67.0;
    const effKmPerKwh = routeCalculation.effectiveKmPerKwh || 5.6;
    const kmPerPct = Math.max(1.5, (batteryCap * effKmPerKwh) / 100);
    // Festival Mode raises safety reserve to 30% so driver always has ~110km left to bail out of a packed queue!
    const RESERVE_PCT = festivalMode ? 30 : 18;
    const BASE_TARGET_PCT = festivalMode ? 75 : 80;

    const corridor = routeCalculation.allCorridorStops || [];
    const legs = [];
    const usedIds = new Set();

    let currentKm = 0;
    let currentSoc = batteryPct;
    let elapsedMins = 0;
    let fromLabel = (routeCalculation.originLoc?.name || 'ต้นทาง').split(' (')[0];

    const MAX_LEGS = 8;
    for (let legIdx = 0; legIdx < MAX_LEGS; legIdx++) {
      const remKm = Math.max(0, oneWayKm - currentKm);
      const destSocDirect = Math.round(currentSoc - remKm / kmPerPct);

      // Can reach destination directly with comfortable reserve (or on final leg cap)
      if (destSocDirect >= RESERVE_PCT || remKm <= 25 || legIdx === MAX_LEGS - 1) {
        const legDriveMins = Math.max(5, Math.round((remKm / oneWayKm) * oneWayMins));
        const arriveDate = new Date(departDate.getTime() + (elapsedMins + legDriveMins) * 60000);
        legs.push({
          legIndex: legIdx,
          isFinalLeg: true,
          isLowRisk: destSocDirect < 12,
          fromLabel,
          toLabel: (routeCalculation.destLoc?.name || 'ปลายทาง').split(' (')[0],
          legKm: Math.round(remKm),
          legDriveMins,
          startSoc: currentSoc,
          arriveSoc: Math.max(0, destSocDirect),
          arriveClockStr: fmtClock(arriveDate),
          isNextDay: arriveDate.getDate() !== departDate.getDate(),
          stop: null,
          backupStops: []
        });
        elapsedMins += legDriveMins;
        break;
      }

      // Need a charging stop ahead on this leg
      const forwardCandidates = corridor.filter(
        (st) => st.distFromOrigin > currentKm + 25 && st.distFromOrigin < oneWayKm - 12 && !usedIds.has(st.id)
      );

      if (forwardCandidates.length === 0) {
        const legDriveMins = Math.max(5, Math.round((remKm / oneWayKm) * oneWayMins));
        const arriveDate = new Date(departDate.getTime() + (elapsedMins + legDriveMins) * 60000);
        legs.push({
          legIndex: legIdx,
          isFinalLeg: true,
          isLowRisk: destSocDirect < 12,
          fromLabel,
          toLabel: (routeCalculation.destLoc?.name || 'ปลายทาง').split(' (')[0],
          legKm: Math.round(remKm),
          legDriveMins,
          startSoc: currentSoc,
          arriveSoc: Math.max(0, destSocDirect),
          arriveClockStr: fmtClock(arriveDate),
          isNextDay: arriveDate.getDate() !== departDate.getDate(),
          stop: null,
          backupStops: []
        });
        elapsedMins += legDriveMins;
        break;
      }

      const comfortMaxKm = currentKm + Math.max(40, (currentSoc - RESERVE_PCT) * kmPerPct);
      const hardMaxKm = currentKm + Math.max(55, (currentSoc - 8) * kmPerPct);
      let reachable = forwardCandidates.filter((st) => st.distFromOrigin <= comfortMaxKm);
      if (reachable.length === 0) {
        reachable = forwardCandidates.filter((st) => st.distFromOrigin <= hardMaxKm);
      }
      if (reachable.length === 0) {
        reachable = [forwardCandidates[0]];
      }

      // Score candidates: prefer optimal highway spacing (~88% of comfort reach), 120kW+, free plugs, roofed if raining, and hidden gems in Festival Mode
      const idealKm = Math.min(oneWayKm - 30, comfortMaxKm * 0.88);
      const scored = [...reachable].sort((a, b) => {
        const scoreFn = (st) => {
          const distPenalty = Math.abs(st.distFromOrigin - idealKm) * 1.1;
          const kwBonus = Math.min(180, st.powerKw || 120) * 0.45;
          const freeBonus = getStationAccessInfo(st).canEnterImmediately ? 35 : -20;
          const roofBonus = destWeather?.isRainy && st.isRoofed ? 30 : 0;
          const holidayBonus = festivalMode ? getFestivalQueueProfile(st).holidayScoreBonus : 0;
          return kwBonus + freeBonus + roofBonus + holidayBonus - distPenalty;
        };
        return scoreFn(b) - scoreFn(a);
      });

      const defaultStop = scored[0];

      // Pick up to 2 Plan B Backup Stations close to this leg's charging stop (prioritize low-crowd gems in Festival Mode)
      const backupPool = forwardCandidates
        .filter((st) => st.id !== defaultStop.id)
        .sort((a, b) => {
          const dA = Math.abs(a.distFromOrigin - defaultStop.distFromOrigin) - (festivalMode ? getFestivalQueueProfile(a).holidayScoreBonus * 0.6 : 0);
          const dB = Math.abs(b.distFromOrigin - defaultStop.distFromOrigin) - (festivalMode ? getFestivalQueueProfile(b).holidayScoreBonus * 0.6 : 0);
          return dA - dB;
        })
        .slice(0, 2);

      // Apply user's Plan B swap for this leg if chosen
      const swappedId = planBSwaps[legIdx];
      const legOptions = [defaultStop, ...backupPool];
      const swappedObj = swappedId ? legOptions.find((s) => s.id === swappedId) : null;
      const activeStop = swappedObj || defaultStop;
      const backupStops = legOptions.filter((s) => s.id !== activeStop.id);
      const isPlanBActive = Boolean(swappedObj && swappedObj.id !== defaultStop.id);

      const legKm = Math.max(5, Math.round(activeStop.distFromOrigin - currentKm));
      const legDriveMins = Math.max(5, Math.round((legKm / oneWayKm) * oneWayMins));
      const arriveSoc = Math.max(2, Math.round(currentSoc - legKm / kmPerPct));

      // Smart target charge: Fast-Hop 75% in Festival Mode or 80% normal (bump slightly only if it eliminates an extra stop)
      const afterRemKm = Math.max(0, oneWayKm - activeStop.distFromOrigin);
      const neededToFinish = Math.ceil(afterRemKm / kmPerPct) + RESERVE_PCT;
      const chargeTargetPct =
        neededToFinish > BASE_TARGET_PCT && neededToFinish <= (festivalMode ? 85 : 90)
          ? neededToFinish
          : BASE_TARGET_PCT;

      const pctAdded = Math.max(10, chargeTargetPct - arriveSoc);
      const kwhAdded = Math.round(((pctAdded / 100) * batteryCap) * 10) / 10;
      const effKw = Math.min(130, activeStop.powerKw || 120) * (chargeTargetPct > 84 ? 0.68 : 0.78);
      const chargeMins = Math.max(12, Math.round((kwhAdded / effKw) * 60));

      const arriveDate = new Date(departDate.getTime() + (elapsedMins + legDriveMins) * 60000);
      const departStopDate = new Date(arriveDate.getTime() + chargeMins * 60000);
      const stopIsOffPeak = travelDayType === 'weekend' ? true : isThailandOffPeakNow(arriveDate);
      const stopAccess = getStationAccessInfo(activeStop);
      const stopCostOffPeak = Math.round(kwhAdded * (stopAccess?.offPeakBaht || 4.7));
      const stopCostOnPeak = Math.round(kwhAdded * (stopAccess?.onPeakBaht || 7.7));
      const stopCostBaht = stopIsOffPeak ? stopCostOffPeak : stopCostOnPeak;
      const festivalProfile = getFestivalQueueProfile(activeStop);
      const preBookAdvice = getPreBookSlotAdvice(activeStop, arriveDate);

      legs.push({
        legIndex: legIdx,
        isFinalLeg: false,
        fromLabel,
        toLabel: activeStop.name,
        legKm,
        legDriveMins,
        startSoc: currentSoc,
        arriveSoc,
        chargeTargetPct,
        kwhAdded,
        chargeMins,
        arriveClockStr: fmtClock(arriveDate),
        departClockStr: fmtClock(departStopDate),
        stopIsOffPeak,
        stopCostBaht,
        stopCostOffPeak,
        stopCostOnPeak,
        isPlanBActive,
        festivalProfile,
        preBookAdvice,
        stop: activeStop,
        backupStops
      });

      usedIds.add(activeStop.id);
      currentKm = activeStop.distFromOrigin;
      currentSoc = chargeTargetPct;
      elapsedMins += legDriveMins + chargeMins;
      fromLabel = activeStop.name.replace(/^EV Station PluZ - |^PEA VOLTA - |^EA Anywhere - /i, '').slice(0, 26);
    }

    const chargingLegs = legs.filter((l) => !l.isFinalLeg && l.stop);
    const finalLeg = legs[legs.length - 1];
    const totalChargeMins = chargingLegs.reduce((s, l) => s + l.chargeMins, 0);
    const totalStopKwh = Math.round(chargingLegs.reduce((s, l) => s + l.kwhAdded, 0) * 10) / 10;
    const totalStopCostNow = chargingLegs.reduce((s, l) => s + l.stopCostBaht, 0);
    const totalStopCostOffPeak = chargingLegs.reduce((s, l) => s + l.stopCostOffPeak, 0);
    const totalStopCostOnPeak = chargingLegs.reduce((s, l) => s + l.stopCostOnPeak, 0);

    // For short trips requiring 0 stops, compute optional stop reference for ETA Off-Peak display
    const refStop = chargingLegs[0]?.stop || routeCalculation.primaryStop;
    const refRatio = refStop
      ? Math.min(0.92, Math.max(0.18, (refStop.distFromOrigin || oneWayKm * 0.55) / oneWayKm))
      : 0.55;
    const refStopArriveDate = new Date(departDate.getTime() + Math.max(5, Math.round(oneWayMins * refRatio)) * 60000);
    const refStopIsOffPeak = travelDayType === 'weekend' ? true : isThailandOffPeakNow(refStopArriveDate);
    const refKwh = totalStopKwh > 0 ? totalStopKwh : 24.0;
    const refOffPeakSave =
      chargingLegs.length > 0
        ? Math.max(0, totalStopCostOnPeak - totalStopCostOffPeak)
        : Math.max(0, Math.round(refKwh * 7.7) - Math.round(refKwh * 4.7));

    const totalH = Math.floor(elapsedMins / 60);
    const totalM = elapsedMins % 60;
    const totalElapsedText = totalH > 0 ? `${totalH} ชม. ${totalM} น.` : `${totalM} น.`;

    const mapStops =
      chargingLegs.length > 0
        ? chargingLegs.map((l, idx) => ({
            ...l.stop,
            stopRole: `จุดชาร์จที่ ${idx + 1}`,
            isRecommended: true
          }))
        : routeCalculation.smartStops;

    const firstChargingLeg = chargingLegs[0] || null;

    return {
      legs,
      chargingLegs,
      stopCount: chargingLegs.length,
      totalChargeMins,
      totalStopKwh: refKwh,
      totalStopCostNow: chargingLegs.length > 0 ? totalStopCostNow : Math.round(refKwh * (refStopIsOffPeak ? 4.7 : 7.7)),
      totalStopCostOffPeak: chargingLegs.length > 0 ? totalStopCostOffPeak : Math.round(refKwh * 4.7),
      offPeakExtraSaveBaht: refOffPeakSave,
      finalArrivalSoc: finalLeg ? finalLeg.arriveSoc : Math.max(0, routeCalculation.directArrivalPct),
      departStr: fmtClock(departDate),
      stopArriveStr: firstChargingLeg ? firstChargingLeg.arriveClockStr : fmtClock(refStopArriveDate),
      stopIsOffPeak: firstChargingLeg ? firstChargingLeg.stopIsOffPeak : refStopIsOffPeak,
      destArriveStr: finalLeg ? finalLeg.arriveClockStr : fmtClock(new Date(departDate.getTime() + oneWayMins * 60000)),
      isDestNextDay: Boolean(finalLeg?.isNextDay),
      needsChargeStop: chargingLegs.length > 0,
      stopChargeMins: totalChargeMins > 0 ? totalChargeMins : 18,
      totalElapsedText,
      mapStops
    };
  }, [nowClockMs, departureMode, customDepartTime, travelDayType, routeCalculation, batteryPct, planBSwaps, destWeather, festivalMode]);

  const etaPlan = multiStopPlan;

  const handleSwapRoute = () => {
    const tempPlace = resolvedOrigin;
    const tempText = originText;
    setOriginPlace(resolvedDest);
    setOriginText(destText);
    setDestPlace(tempPlace);
    setDestText(tempText);
    setPlanBSwaps({});
    setOpenPlanBLegIdx(null);
    setActiveField(null);
  };

  const handleSaveCurrentTrip = () => {
    const shortOrigin = resolvedOrigin.name.split(' (')[0].replace('ตำแหน่งปัจจุบัน', 'จุดปัจจุบัน');
    const shortDest = resolvedDest.name.split(' (')[0];
    const label = `${shortOrigin} -> ${shortDest}`;
    const newTrip = {
      id: `trip-${Date.now()}`,
      label,
      origin: resolvedOrigin,
      dest: resolvedDest,
      waypoint: hasWaypoint && waypointPlace ? waypointPlace : null,
      isRoundTrip
    };
    const updated = [newTrip, ...savedTrips.filter((t) => t.label !== label)].slice(0, 8);
    setSavedTrips(updated);
    try {
      localStorage.setItem('ev_plug_scout_saved_trips', JSON.stringify(updated));
    } catch {}
    setFeedbackBanner(`บันทึกทริปประจำ "${label}" เรียบร้อยแล้ว`);
    setTimeout(() => setFeedbackBanner(''), 3200);
  };

  const handleLoadSavedTrip = (trip) => {
    if (trip.origin) {
      setOriginPlace(trip.origin);
      setOriginText(trip.origin.name);
    }
    if (trip.dest) {
      setDestPlace(trip.dest);
      setDestText(trip.dest.name);
    }
    if (trip.waypoint) {
      setHasWaypoint(true);
      setWaypointPlace(trip.waypoint);
      setWaypointText(trip.waypoint.name);
    } else {
      setHasWaypoint(false);
      setWaypointPlace(null);
      setWaypointText('');
    }
    setIsRoundTrip(Boolean(trip.isRoundTrip));
    setPlanBSwaps({});
    setOpenPlanBLegIdx(null);
    setActiveField(null);
  };

  const handleDeleteSavedTrip = (id) => {
    const updated = savedTrips.filter((t) => t.id !== id);
    setSavedTrips(updated);
    try {
      localStorage.setItem('ev_plug_scout_saved_trips', JSON.stringify(updated));
    } catch {}
  };

  const buildFullTripGoogleMapsUrl = () => {
    const { originLoc, destLoc, primaryStop } = routeCalculation;
    if (!destLoc) return '';
    const originParam = originLoc.isCurrentGps
      ? ''
      : `&origin=${encodeURIComponent(originLoc.name || `${originLoc.lat},${originLoc.lng}`)}`;
    const destPlaceStr = destLoc.name || `${destLoc.lat},${destLoc.lng}`;
    let url = `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(destPlaceStr)}&travelmode=driving`;
    const waypointsList = [];
    if (hasWaypoint && waypointText.trim()) waypointsList.push(waypointText.trim());
    if (multiStopPlan.chargingLegs.length > 0) {
      multiStopPlan.chargingLegs.slice(0, 3).forEach((leg) => {
        if (leg.stop) {
          waypointsList.push(leg.stop.googleMapsQuery || `${leg.stop.name} ${leg.stop.province || ''}`.trim());
        }
      });
    } else if (primaryStop) {
      waypointsList.push(primaryStop.googleMapsQuery || `${primaryStop.name} ${primaryStop.province || ''}`.trim());
    }
    if (waypointsList.length > 0) url += `&waypoints=${encodeURIComponent(waypointsList.join('|'))}`;
    return url;
  };

  const handleOpenFullTripGoogleMaps = () => {
    const url = buildFullTripGoogleMapsUrl();
    if (!url) return;
    const opened = window.open(url, '_blank');
    if (!opened) window.location.href = url;
  };

  const handleShareTripPlan = async () => {
    const { originLoc, destLoc, drivingDistanceKm, estTripEvCostBaht, estTripSavingsBaht, primaryStop } =
      routeCalculation;
    const mapsUrl = buildFullTripGoogleMapsUrl();
    const wpLine = hasWaypoint && waypointText.trim() ? `\nจุดแวะระหว่างทาง: ${waypointText.trim()}` : '';
    const weatherLine = destWeather ? `\nอากาศปลายทาง: ${destWeather.label} ${destWeather.tempC}°C` : '';
    const stopLine =
      multiStopPlan.chargingLegs.length > 0
        ? '\nแผนแวะชาร์จทีละขา:\n' +
          multiStopPlan.chargingLegs
            .map(
              (l, idx) =>
                `- ขา ${idx + 1}: ${l.stop.name} (ถึง ${l.arriveClockStr} เหลือ ${l.arriveSoc}% -> ชาร์จ ${l.chargeMins} น. -> ${l.chargeTargetPct}%)`
            )
            .join('\n')
        : primaryStop
        ? `\nจุดแวะเสริมแนะนำ: ${primaryStop.name} (กม.ที่ ${primaryStop.distFromOrigin})`
        : '';
    const etaLine = `\nเวลาเดินทางจริง (ETA): ออก ${etaPlan.departStr} -> ถึงปลายทาง ${etaPlan.destArriveStr}${etaPlan.isDestNextDay ? ' (พรุ่งนี้)' : ''} (รวม ${etaPlan.totalElapsedText})`;
    const text = `แผนเดินทาง EV (JAECOO 5 EV • ความเร็ว ${cruiseSpeedKmh} กม./ชม.)\nต้นทาง: ${originLoc.name}${wpLine}\nปลายทาง: ${destLoc.name}${weatherLine}${etaLine}\nระยะทาง: ${drivingDistanceKm} กม. (${isRoundTrip ? 'รวมไป-กลับ' : 'ขาไปเที่ยวเดียว'})\nงบค่าไฟ ~${estTripEvCostBaht} บ. (ประหยัดน้ำมัน ${estTripSavingsBaht} บ.)${stopLine}\nเปิดเส้นทางใน Google Maps:`;

    const res = await shareTextOrCopy({
      title: `แผนทริป EV: ${originLoc.name} -> ${destLoc.name}`,
      text,
      url: mapsUrl
    });
    if (res.message) {
      setFeedbackBanner(res.message);
      setTimeout(() => setFeedbackBanner(''), 3500);
    }
  };

  const WeatherIcon =
    destWeather?.condition === 'storm'
      ? CloudLightning
      : destWeather?.isRainy
      ? CloudRain
      : destWeather?.condition === 'cloudy'
      ? Cloud
      : Sun;

  return (
    <div className="space-y-4 pb-24 animate-fade-in text-slate-100">
      {/* Clean Page Title + Save Current Trip Button */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2 tracking-tight">
            <Route className="text-emerald-400" size={20} />
            <span>วางแผนทริปทางไกล</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            เช็กจุดชาร์จ สภาพอากาศปลายทาง และคำนวณแบตตามความเร็วจริง
          </p>
        </div>

        <button
          type="button"
          onClick={handleSaveCurrentTrip}
          className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap active:scale-95 transition"
        >
          <Bookmark size={13} />
          <span>บันทึกทริปนี้</span>
        </button>
      </div>

      {feedbackBanner && (
        <div className="p-3 rounded-2xl bg-emerald-950/85 border border-emerald-500/45 text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-400 flex-shrink-0" />
          <span>{feedbackBanner}</span>
        </div>
      )}

      {/* Compact Horizontal Saved Favorite Trips Strip */}
      {savedTrips.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-xs">
          <span className="text-[11px] font-bold text-slate-400 flex-shrink-0">ทริปประจำ:</span>
          {savedTrips.map((trip) => (
            <div
              key={trip.id}
              className="flex items-center rounded-xl bg-slate-900 border border-slate-800 overflow-hidden flex-shrink-0"
            >
              <button
                type="button"
                onClick={() => handleLoadSavedTrip(trip)}
                className="px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:text-emerald-300 whitespace-nowrap"
              >
                {trip.label}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSavedTrip(trip.id)}
                title="ลบทริปนี้"
                className="px-1.5 py-1.5 text-slate-500 hover:text-rose-400 border-l border-slate-800"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* UNIFIED CLEAN ROUTE INPUT CARD (Origin / Optional Waypoint / Destination) */}
      <div className="p-4 rounded-3xl bg-[#121826] border border-slate-800 space-y-3 shadow-lg">
        {/* 1-Tap Festival / Holiday Anti-Queue Mode Toggle */}
        <div
          className={`p-3 rounded-2xl border transition space-y-1.5 text-xs ${
            festivalMode
              ? 'bg-amber-950/45 border-amber-400/65 shadow-md'
              : 'bg-slate-950/85 border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-extrabold text-white flex items-center gap-1.5">
                <CalendarCheck size={14} className={festivalMode ? 'text-amber-400' : 'text-slate-400'} />
                <span className="truncate">โหมดหนีคิวเทศกาล / หยุดยาว</span>
              </div>
              <p className="text-[10px] text-slate-300 mt-0.5 leading-snug">
                {festivalMode
                  ? 'เปิดอยู่: กันแบต 30% + ชาร์จไว 75% (Fast-Hop) + เลี่ยง ปตท. สายหลัก ดันค่ายคนน้อย'
                  : 'สำหรับปีใหม่ / สงกรานต์: กันแบต 30% เผื่อหนีคิว + เลี่ยงปั๊มใหญ่ + แนะนำเวลาจองสล็อต'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !festivalMode;
                setFestivalMode(next);
                setPlanBSwaps({});
                setOpenPlanBLegIdx(null);
                if (next) {
                  setTravelDayType('weekend');
                }
              }}
              className={`px-3 py-1.5 rounded-xl font-extrabold text-[11px] border flex-shrink-0 active:scale-95 transition whitespace-nowrap ${
                festivalMode
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                  : 'bg-slate-900 text-amber-300 border-amber-500/40'
              }`}
            >
              {festivalMode ? 'เปิดโหมดเทศกาล' : 'เปิดหนีคิว'}
            </button>
          </div>
        </div>

        {/* Origin Input */}
        <div className="relative">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-emerald-400 font-bold flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>จุดเริ่มต้น</span>
            </span>
            <button
              type="button"
              onClick={handleUseCurrentGpsAsOrigin}
              className="text-cyan-400 font-bold flex items-center gap-1 hover:underline"
            >
              <Crosshair size={11} />
              <span>ใช้พิกัดรถตอนนี้</span>
            </button>
          </div>
          <div className="relative flex items-center">
            <Search size={14} className="absolute left-3 text-emerald-400 pointer-events-none" />
            <input
              type="text"
              value={originText}
              onFocus={() => setActiveField('origin')}
              onChange={(e) => {
                setOriginText(e.target.value);
                setActiveField('origin');
              }}
              placeholder="พิมพ์จุดเริ่มต้น (เช่น บางใหญ่, ไทรน้อย, สยาม)..."
              className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-8 py-2.5 text-xs sm:text-sm text-white font-semibold focus:outline-none focus:border-emerald-500"
            />
            {originText && (
              <button
                type="button"
                onClick={() => {
                  setOriginText('');
                  setActiveField('origin');
                }}
                className="absolute right-2.5 text-slate-400 hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {activeField === 'origin' && (
            <div className="mt-1.5 rounded-2xl bg-[#0b1322] border border-emerald-500/45 shadow-2xl max-h-56 overflow-y-auto divide-y divide-slate-800/80">
              <div className="px-3 py-1.5 bg-slate-900 flex items-center justify-between text-[10px] text-slate-400">
                <span>ค้นหาสถานที่ทั่วไทย</span>
                <button type="button" onClick={() => setActiveField(null)} className="text-emerald-400 font-bold">
                  ปิด
                </button>
              </div>
              {isSearchingOnline && (
                <div className="px-3 py-2 text-xs text-cyan-300 flex items-center gap-1.5">
                  <Loader2 size={12} className="animate-spin" />
                  <span>กำลังค้นหาบนแผนที่...</span>
                </div>
              )}
              {combinedSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSuggestion('origin', item)}
                  className="w-full px-3 py-2 text-left hover:bg-slate-800/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{item.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">{item.sub}</div>
                  </div>
                  {item.distanceKm != null && (
                    <span className="text-[10px] font-mono text-slate-400 flex-shrink-0">{item.distanceKm} กม.</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Swap & Optional Waypoint Buttons */}
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleSwapRoute}
            className="px-3 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 text-[11px] font-bold flex items-center gap-1 active:scale-95 transition"
          >
            <ArrowUpDown size={12} />
            <span>สลับไป-กลับ</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (hasWaypoint) {
                setHasWaypoint(false);
                setWaypointPlace(null);
                setWaypointText('');
                if (activeField === 'waypoint') setActiveField(null);
              } else {
                setHasWaypoint(true);
                setActiveField('waypoint');
              }
            }}
            className={`px-3 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1 active:scale-95 transition ${
              hasWaypoint
                ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                : 'bg-slate-900 text-cyan-300 border-slate-700'
            }`}
          >
            <span>{hasWaypoint ? 'ลบจุดแวะ' : '+ เพิ่มจุดแวะระหว่างทาง'}</span>
          </button>
        </div>

        {/* Optional Waypoint Input */}
        {hasWaypoint && (
          <div className="relative animate-fade-in">
            <span className="text-[11px] text-cyan-400 font-bold flex items-center gap-1.5 mb-1">
              <span className="w-2 h-2 rounded-full bg-cyan-400" />
              <span>จุดแวะระหว่างทาง (Waypoint)</span>
            </span>
            <div className="relative flex items-center">
              <Search size={14} className="absolute left-3 text-cyan-400 pointer-events-none" />
              <input
                type="text"
                value={waypointText}
                onFocus={() => setActiveField('waypoint')}
                onChange={(e) => {
                  setWaypointText(e.target.value);
                  setActiveField('waypoint');
                }}
                placeholder="พิมพ์จุดแวะพัก (เช่น แม่กลอง, ชะอำ, นครปฐม)..."
                className="w-full bg-slate-950 border border-cyan-500/45 rounded-xl pl-9 pr-8 py-2.5 text-xs sm:text-sm text-white font-semibold focus:outline-none focus:border-cyan-400"
              />
              {waypointText && (
                <button
                  type="button"
                  onClick={() => {
                    setWaypointText('');
                    setWaypointPlace(null);
                  }}
                  className="absolute right-2.5 text-slate-400 hover:text-white"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {activeField === 'waypoint' && (
              <div className="mt-1.5 rounded-2xl bg-[#0b1322] border border-cyan-500/45 shadow-2xl max-h-52 overflow-y-auto divide-y divide-slate-800/80">
                <div className="px-3 py-1.5 bg-slate-900 flex items-center justify-between text-[10px] text-slate-400">
                  <span>เลือกจุดแวะระหว่างทาง</span>
                  <button type="button" onClick={() => setActiveField(null)} className="text-cyan-400 font-bold">
                    ปิด
                  </button>
                </div>
                {combinedSuggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSuggestion('waypoint', item)}
                    className="w-full px-3 py-2 text-left hover:bg-slate-800/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{item.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{item.sub}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Destination Input */}
        <div className="relative">
          <span className="text-[11px] text-amber-400 font-bold flex items-center gap-1.5 mb-1">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span>จุดหมายปลายทาง</span>
          </span>
          <div className="relative flex items-center">
            <Search size={14} className="absolute left-3 text-amber-400 pointer-events-none" />
            <input
              type="text"
              value={destText}
              onFocus={() => setActiveField('dest')}
              onChange={(e) => {
                setDestText(e.target.value);
                setActiveField('dest');
              }}
              placeholder="พิมพ์ปลายทางทั่วไทย (เช่น หัวหิน, เขาค้อ, เชียงใหม่, พัทยา)..."
              className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-8 py-2.5 text-xs sm:text-sm text-white font-semibold focus:outline-none focus:border-amber-400"
            />
            {destText && (
              <button
                type="button"
                onClick={() => {
                  setDestText('');
                  setActiveField('dest');
                }}
                className="absolute right-2.5 text-slate-400 hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {activeField === 'dest' && (
            <div className="mt-1.5 rounded-2xl bg-[#0b1322] border border-amber-500/45 shadow-2xl max-h-56 overflow-y-auto divide-y divide-slate-800/80">
              <div className="px-3 py-1.5 bg-slate-900 flex items-center justify-between text-[10px] text-slate-400">
                <span>เลือกจุดหมายปลายทาง</span>
                <button type="button" onClick={() => setActiveField(null)} className="text-amber-400 font-bold">
                  ปิด
                </button>
              </div>
              {isSearchingOnline && (
                <div className="px-3 py-2 text-xs text-amber-300 flex items-center gap-1.5">
                  <Loader2 size={12} className="animate-spin" />
                  <span>กำลังค้นหาบนแผนที่...</span>
                </div>
              )}
              {combinedSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSuggestion('dest', item)}
                  className="w-full px-3 py-2 text-left hover:bg-slate-800/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{item.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">{item.sub}</div>
                  </div>
                  {item.distanceKm != null && (
                    <span className="text-[10px] font-mono text-slate-400 flex-shrink-0">{item.distanceKm} กม.</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Speed Selector (90 / 110 / 120+) + One-Way/Round-Trip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <div className="p-1.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-[10px] text-slate-400 font-bold px-1.5 flex items-center gap-1">
              <Gauge size={11} className="text-cyan-400" />
              <span>ความเร็วขับจริง ({routeCalculation.effectiveKmPerKwh} กม./kWh)</span>
            </span>
            <div className="grid grid-cols-3 gap-1 text-[11px]">
              {[
                { sp: 90, label: '90 ประหยัด' },
                { sp: 110, label: '110 ปกติ' },
                { sp: 120, label: '120+ เร็ว' }
              ].map((opt) => (
                <button
                  key={opt.sp}
                  type="button"
                  onClick={() => setCruiseSpeedKmh(opt.sp)}
                  className={`py-1.5 rounded-xl font-extrabold transition ${
                    cruiseSpeedKmh === opt.sp
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-1.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-[10px] text-slate-400 font-bold px-1.5 block">รูปแบบการคำนวณระยะ</span>
            <div className="grid grid-cols-2 gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => setIsRoundTrip(false)}
                className={`py-1.5 rounded-xl font-extrabold transition ${
                  !isRoundTrip ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                ขาไป ({routeCalculation.oneWayDistanceKm} กม.)
              </button>
              <button
                type="button"
                onClick={() => setIsRoundTrip(true)}
                className={`py-1.5 rounded-xl font-extrabold transition ${
                  isRoundTrip ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                ไป-กลับ ({routeCalculation.oneWayDistanceKm * 2} กม.)
              </button>
            </div>
          </div>
        </div>

        {/* Live Destination Weather Card (Open-Meteo Real-Time) */}
        {destWeather && (
          <div
            className={`p-3 rounded-2xl border flex items-start justify-between gap-2.5 text-xs ${
              destWeather.isRainy
                ? 'bg-cyan-950/45 border-cyan-500/45'
                : destWeather.isHot
                ? 'bg-amber-950/35 border-amber-500/40'
                : 'bg-slate-950/90 border-slate-800'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`p-2 rounded-xl flex-shrink-0 ${
                  destWeather.isRainy
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : destWeather.isHot
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-400'
                }`}
              >
                <WeatherIcon size={18} />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                  <span>อากาศปลายทางตอนนี้: {destWeather.label}</span>
                  <span className="font-mono text-emerald-400">{destWeather.tempC}°C</span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">{destWeather.evAdvice}</p>
              </div>
            </div>
          </div>
        )}

        {/* Low Battery Warning Alert (If Current Battery Cannot Reach First Stop Safely) */}
        {routeCalculation.isBatteryRiskToFirstStop && (
          <div className="p-3 rounded-2xl bg-rose-950/50 border border-rose-500/50 text-xs flex items-start gap-2 text-rose-200">
            <AlertTriangle size={16} className="text-rose-400 flex-shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <b className="text-rose-300 block">
                คำเตือน: แบตปัจจุบัน ({batteryPct}%) ที่ความเร็ว {cruiseSpeedKmh} กม./ชม. อาจไม่พอถึงจุดแวะแรก!
              </b>
              <span>
                คาดว่าเหลือแบตเพียง {Math.max(0, routeCalculation.arrivalBatteryAtPrimary)}% — แนะนำลดความเร็วเป็น 90 กม./ชม. หรือแวะชาร์จใกล้ต้นทางก่อนออกเดินทางครับ
              </span>
            </div>
          </div>
        )}

        {/* LIVE TRIP ETA CLOCK (INCL. CHARGING STOP) + OFF-PEAK DEPARTURE OPTIMIZER */}
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#0e1f33] via-[#0c1727] to-slate-950 border border-cyan-500/40 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-extrabold text-white flex items-center gap-1.5">
              <Clock size={14} className="text-cyan-400" />
              <span>นาฬิกาถึงปลายทางจริง (ETA) & เรท Off-Peak</span>
            </span>

            <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-xl border border-slate-800 text-[10px]">
              <button
                type="button"
                onClick={() => setTravelDayType('today')}
                className={`px-2 py-0.5 rounded-lg font-extrabold transition ${
                  travelDayType === 'today' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={() => setTravelDayType('weekend')}
                className={`px-2 py-0.5 rounded-lg font-extrabold transition ${
                  travelDayType === 'weekend' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                ส.-อา. (Off-Peak)
              </button>
            </div>
          </div>

          {/* Departure Time Selector Pills (Adds 04:00 & 21:30 Holiday Traffic Escape Presets in Festival Mode) */}
          <div className="grid grid-cols-4 gap-1.5 text-[11px]">
            {(festivalMode
              ? [
                  { id: 'now', label: 'ออกตอนนี้' },
                  { id: 'early0400', label: 'ตี 04:00' },
                  { id: 'night2130', label: '21:30 น.' },
                  { id: 'custom', label: 'กำหนดเอง' }
                ]
              : [
                  { id: 'now', label: 'ออกตอนนี้' },
                  { id: 'early0530', label: '05:30 น.' },
                  { id: 'night2030', label: '20:30 น.' },
                  { id: 'custom', label: 'กำหนดเอง' }
                ]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDepartureMode(opt.id)}
                className={`py-1.5 px-1 rounded-xl font-extrabold border transition active:scale-95 whitespace-nowrap ${
                  departureMode === opt.id
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                    : 'bg-slate-950 text-slate-300 border-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {departureMode === 'custom' && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/40">
              <span className="text-[11px] font-bold text-cyan-300">เลือกเวลาออกเดินทางที่ต้องการ:</span>
              <input
                type="time"
                value={customDepartTime}
                onChange={(e) => setCustomDepartTime(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          )}

          {/* 3-Point Real Clock Timeline */}
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="p-2 rounded-xl bg-slate-950/90 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">ออกเดินทาง</span>
              <span className="text-sm font-extrabold font-mono text-white block mt-0.5">
                {etaPlan.departStr}
              </span>
              <span className="text-[10px] text-emerald-400 block truncate">ต้นทาง</span>
            </div>

            <div
              className={`p-2 rounded-xl border ${
                etaPlan.stopIsOffPeak
                  ? 'bg-emerald-950/45 border-emerald-500/45'
                  : 'bg-amber-950/35 border-amber-500/40'
              }`}
            >
              <span className="text-[10px] text-slate-300 block">ถึงจุดแวะชาร์จ</span>
              <span className="text-sm font-extrabold font-mono text-white block mt-0.5">
                {etaPlan.stopArriveStr}
              </span>
              <span
                className={`text-[10px] font-extrabold block ${
                  etaPlan.stopIsOffPeak ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {etaPlan.stopIsOffPeak ? 'Off-Peak 4.7 บ.' : 'On-Peak 7.7 บ.'}
              </span>
            </div>

            <div className="p-2 rounded-xl bg-cyan-950/40 border border-cyan-500/40">
              <span className="text-[10px] text-cyan-300 font-bold block">ถึงปลายทางจริง</span>
              <span className="text-sm font-extrabold font-mono text-cyan-300 block mt-0.5">
                {etaPlan.destArriveStr}
              </span>
              <span className="text-[10px] text-slate-300 block">
                {etaPlan.needsChargeStop
                  ? `รวมชาร์จ ~${etaPlan.stopChargeMins} น.`
                  : `วิ่งตรง (${etaPlan.isDestNextDay ? 'พรุ่งนี้' : etaPlan.totalElapsedText})`}
              </span>
            </div>
          </div>

          {/* Off-Peak Savings Advice Strip */}
          {etaPlan.stopIsOffPeak ? (
            <div className="p-2.5 rounded-xl bg-emerald-950/55 border border-emerald-500/45 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Moon size={14} className="text-emerald-400 flex-shrink-0" />
                <span className="leading-snug">
                  <b>ตรงช่วง Off-Peak (4.70 บ./kWh)!</b> ชาร์จระหว่างทาง ~{etaPlan.totalStopKwh} kWh ({etaPlan.stopChargeMins} น.) จ่ายเพียง <b className="text-emerald-300">{etaPlan.totalStopCostOffPeak} บ.</b> (ประหยัดกว่า On-Peak +{etaPlan.offPeakExtraSaveBaht} บ.)
                </span>
              </div>
            </div>
          ) : (
            <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/45 text-[11px] text-amber-200 flex items-center justify-between gap-2">
              <div className="min-w-0 leading-snug">
                <b>ถึงจุดแวะช่วง On-Peak (7.70 บ. • ~{etaPlan.totalStopCostNow} บ.)</b> — ออกเช้ามืด 05:30 น. / ค่ำ 20:30 น. หรือ ส.-อา. ประหยัดเพิ่ม <b className="text-emerald-300">+{etaPlan.offPeakExtraSaveBaht} บ.</b>
              </div>
              <button
                type="button"
                onClick={() => setDepartureMode('early0530')}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[10px] whitespace-nowrap flex-shrink-0 active:scale-95 transition"
              >
                ลอง Off-Peak
              </button>
            </div>
          )}
        </div>

        {/* Clean 3-Stat Trip Summary Row */}
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="p-2.5 rounded-2xl bg-slate-950 border border-slate-800">
            <span className="text-[10px] text-slate-400 block">ระยะทางถนนจริง</span>
            <span className="text-base font-extrabold text-white font-mono">
              {routeCalculation.drivingDistanceKm} กม.
            </span>
            <span className="text-[10px] text-emerald-400 font-bold block">{routeCalculation.driveTimeText}</span>
          </div>

          <div className="p-2.5 rounded-2xl bg-slate-950 border border-slate-800">
            <span className="text-[10px] text-slate-400 block">แบตถึงปลายทาง</span>
            <span
              className={`text-base font-extrabold font-mono ${
                multiStopPlan.finalArrivalSoc < 15 ? 'text-rose-400' : 'text-cyan-300'
              }`}
            >
              {multiStopPlan.finalArrivalSoc}%
            </span>
            <span className="text-[10px] text-slate-400 block">
              {multiStopPlan.stopCount === 0
                ? 'วิ่งตรงไม่ต้องแวะ'
                : `แวะชาร์จ ${multiStopPlan.stopCount} จุด`}
            </span>
          </div>

          <div className="p-2.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/35">
            <span className="text-[10px] text-emerald-300 font-bold block">งบค่าไฟทั้งทริป</span>
            <span className="text-base font-extrabold text-emerald-300 font-mono">
              ~{routeCalculation.estTripEvCostBaht} บ.
            </span>
            <span className="text-[10px] text-emerald-400 font-bold block">
              ประหยัด {routeCalculation.estTripSavingsBaht} บ.
            </span>
          </div>
        </div>

        {/* Action Buttons: Google Maps + Share to LINE */}
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={handleOpenFullTripGoogleMaps}
            className="col-span-2 min-h-[44px] py-2.5 px-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
          >
            <Navigation size={15} className="stroke-[2.5]" />
            <span>นำทางทั้งทริป (Google Maps)</span>
          </button>

          <button
            type="button"
            onClick={handleShareTripPlan}
            className="min-h-[44px] py-2.5 px-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition"
          >
            <Share2 size={14} />
            <span>แชร์ทริป</span>
          </button>
        </div>
      </div>

      {/* LIVE INTERACTIVE OSRM ROUTE MAP */}
      <Suspense
        fallback={
          <div className="h-[220px] rounded-3xl bg-[#121826] border border-slate-800 flex items-center justify-center text-xs text-slate-400">
            กำลังโหลดแผนที่เส้นทางถนนจริง...
          </div>
        }
      >
        <RouteLeafletMap
          origin={resolvedOrigin}
          waypoint={hasWaypoint && waypointPlace?.lat ? waypointPlace : null}
          destination={resolvedDest}
          routePolyline={realRoadRoute?.geometryLatLngs || []}
          stops={multiStopPlan.mapStops}
          onSelectStop={onSelect}
        />
      </Suspense>

      {/* LEG-BY-LEG MULTI-STOP SOC JOURNEY PLAN + 1-TAP PLAN B BACKUP SWAPS */}
      <div className="p-4 rounded-3xl bg-gradient-to-br from-[#101e33] via-[#0d1626] to-[#0a101c] border border-emerald-500/45 space-y-3 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
              <BatteryCharging size={16} className="text-emerald-400" />
              <span>แผนชาร์จทีละขา (Leg-by-Leg SoC & ตู้สำรอง Plan B)</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {multiStopPlan.stopCount > 0
                ? `แวะชาร์จ ${multiStopPlan.stopCount} จุด • พักชาร์จรวม ~${multiStopPlan.totalChargeMins} นาที • ถึงปลายทางเหลือ ~${multiStopPlan.finalArrivalSoc}%`
                : `แบตปัจจุบัน (${batteryPct}%) วิ่งตรงถึงปลายทางได้เลย เหลือ ~${multiStopPlan.finalArrivalSoc}%`}
            </p>
          </div>

          {Object.keys(planBSwaps).length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPlanBSwaps({});
                setOpenPlanBLegIdx(null);
              }}
              className="px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-amber-300 flex items-center gap-1 flex-shrink-0"
            >
              <RefreshCw size={11} />
              <span>คืนค่าตู้หลัก</span>
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {multiStopPlan.legs.map((leg) => {
            if (leg.isFinalLeg) {
              return (
                <div
                  key={`leg-final-${leg.legIndex}`}
                  className={`p-3 rounded-2xl border space-y-1.5 ${
                    leg.isLowRisk
                      ? 'bg-rose-950/40 border-rose-500/50'
                      : 'bg-cyan-950/35 border-cyan-500/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-lg bg-cyan-500 text-slate-950 font-extrabold text-[10px]">
                      ขาที่ {leg.legIndex + 1} • ถึงปลายทาง
                    </span>
                    <span className="font-mono font-extrabold text-cyan-300 text-xs">
                      ถึงเวลา {leg.arriveClockStr} ({leg.legKm} กม.)
                    </span>
                  </div>
                  <div className="text-xs font-extrabold text-white">
                    {leg.fromLabel} -&gt; {leg.toLabel}
                  </div>
                  <div className="flex items-center justify-between text-[11px] bg-slate-950/80 px-2.5 py-1.5 rounded-xl border border-slate-800">
                    <span className="text-slate-300">
                      ออก <b className="text-white font-mono">{leg.startSoc}%</b> -&gt; ถึงปลายทางเหลือ{' '}
                      <b className={`font-mono ${leg.arriveSoc < 15 ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {leg.arriveSoc}%
                      </b>
                    </span>
                    <span className="text-slate-400">ขับ ~{leg.legDriveMins} น.</span>
                  </div>
                </div>
              );
            }

            const access = getStationAccessInfo(leg.stop);
            const isPlanBOpen = openPlanBLegIdx === leg.legIndex;

            return (
              <div
                key={`leg-stop-${leg.legIndex}-${leg.stop.id}`}
                className="p-3.5 rounded-2xl bg-slate-950/90 border border-emerald-500/45 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-500 text-slate-950 font-extrabold text-[10px]">
                        ขาที่ {leg.legIndex + 1} • จุดแวะชาร์จ #{leg.legIndex + 1}
                      </span>
                      {leg.isPlanBActive && (
                        <span className="px-1.5 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 font-extrabold text-[10px]">
                          ใช้ตู้สำรอง Plan B
                        </span>
                      )}
                      {festivalMode && leg.festivalProfile?.isHiddenGem && (
                        <span className="px-1.5 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-extrabold text-[10px]">
                          หลบคิวเทศกาล
                        </span>
                      )}
                      {festivalMode && leg.festivalProfile?.isHighCrowdHoliday && (
                        <span className="px-1.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 font-extrabold text-[10px]">
                          สายหลัก (ควรจองล่วงหน้า)
                        </span>
                      )}
                      <span className="text-[11px] font-mono font-bold text-amber-300">
                        กม.ที่ {leg.stop.distFromOrigin} • {leg.stop.powerKw || 120} kW
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelect(leg.stop)}
                      className="text-left font-extrabold text-sm text-white hover:text-emerald-300 leading-snug block"
                    >
                      {leg.stop.name}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(leg.stop)}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[11px] flex items-center gap-1 flex-shrink-0 active:scale-95 transition"
                  >
                    <Navigation size={12} className="stroke-[2.5]" />
                    <span>นำทาง</span>
                  </button>
                </div>

                {/* Exact SoC Flow Bar: Start % -> Arrive % -> Charge mins -> Depart % */}
                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-slate-200">
                      ออก <b className="text-white font-mono">{leg.startSoc}%</b> -&gt; ถึงเหลือ{' '}
                      <b className={`font-mono ${leg.arriveSoc < 15 ? 'text-rose-400' : 'text-amber-300'}`}>
                        {leg.arriveSoc}%
                      </b>{' '}
                      -&gt; ชาร์จ <b className="text-cyan-300 font-mono">{leg.chargeMins} น.</b> -&gt;{' '}
                      <b className="text-emerald-400 font-mono">{leg.chargeTargetPct}%</b>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10px] pt-1 border-t border-slate-800/80 flex-wrap">
                    <span className="text-slate-300 font-mono">
                      ถึง {leg.arriveClockStr} • ออก {leg.departClockStr} (+{leg.kwhAdded} kWh • ~{leg.stopCostBaht} บ.)
                    </span>
                    <span
                      className={`font-extrabold ${
                        leg.stopIsOffPeak ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {leg.stopIsOffPeak ? 'Off-Peak 4.7 บ.' : 'On-Peak 7.7 บ.'}
                    </span>
                  </div>
                </div>

                {/* ETA-Synced Pre-Booking Slot Advisor (For Bookable Networks during Festivals or Busy Days) */}
                {leg.preBookAdvice && (
                  leg.preBookAdvice.canPreBook ? (
                    <div className="p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/40 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0 leading-snug">
                        <div className="font-extrabold text-amber-300">
                          จองคิวล่วงหน้า: สล็อต {leg.preBookAdvice.slotText}
                        </div>
                        <div className="text-[10px] text-slate-300">
                          ควรเปิดแอปจองก่อน {leg.preBookAdvice.bookByStr} (กันคิวเทศกาล)
                        </div>
                      </div>
                      <a
                        href={leg.preBookAdvice.openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[10px] flex items-center gap-1 whitespace-nowrap flex-shrink-0 active:scale-95 transition"
                      >
                        <ExternalLink size={11} />
                        <span>จอง {leg.preBookAdvice.appName}</span>
                      </a>
                    </div>
                  ) : (
                    festivalMode && (
                      <div className="px-2.5 py-1.5 rounded-xl bg-emerald-950/45 border border-emerald-500/35 text-[10px] text-emerald-300 font-bold flex items-center gap-1.5">
                        <CheckCircle2 size={12} className="flex-shrink-0" />
                        <span>ค่ายนี้ไม่ต้องจอง (Walk-in • จุดหลบคิวโอกาสว่างสูงช่วงเทศกาล)</span>
                      </div>
                    )
                  )
                )}

                {/* Occupancy + 1-Tap Plan B Backup Drawer Toggle */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-emerald-300 font-bold truncate flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full flex-shrink-0 ${
                        access.availPlugs > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                      }`}
                    />
                    <span className="truncate">
                      {access.occupancyBadgeText} • {access.isPureWalkIn ? 'ไม่ต้องจอง' : 'เข้าได้เลย'}
                    </span>
                  </span>

                  {leg.backupStops.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOpenPlanBLegIdx(isPlanBOpen ? null : leg.legIndex)}
                      className={`px-2.5 py-1 rounded-xl border text-[10px] font-extrabold flex items-center gap-1 flex-shrink-0 transition active:scale-95 ${
                        isPlanBOpen
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                          : 'bg-slate-900 text-cyan-300 border-cyan-500/40'
                      }`}
                    >
                      <span>ตู้สำรอง Plan B ({leg.backupStops.length})</span>
                      {isPlanBOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                  )}
                </div>

                {/* Plan B Backup Stations List (1-Tap Swap or Direct Navigate) */}
                {isPlanBOpen && leg.backupStops.length > 0 && (
                  <div className="pt-2 border-t border-slate-800 space-y-2 animate-fade-in">
                    <span className="text-[10px] font-bold text-cyan-300 block">
                      กรณีปั๊มหลักคิวยาว/ตู้เสีย — เลือกสลับหรือนำทางไปตู้สำรองใกล้เคียงทันที:
                    </span>
                    {leg.backupStops.map((alt) => {
                      const altAccess = getStationAccessInfo(alt);
                      const diffKm = Math.round(alt.distFromOrigin - leg.stop.distFromOrigin);
                      const diffLabel = diffKm >= 0 ? `เลยไป +${diffKm} กม.` : `ก่อนถึง ${Math.abs(diffKm)} กม.`;
                      return (
                        <div
                          key={alt.id}
                          className="p-2.5 rounded-xl bg-slate-900/95 border border-cyan-500/35 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{alt.name}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                                กม.ที่ {alt.distFromOrigin} ({diffLabel}) • {alt.powerKw || 120} kW • {altAccess.occupancyBadgeText}
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPlanBSwaps((prev) => ({ ...prev, [leg.legIndex]: alt.id }));
                                setOpenPlanBLegIdx(null);
                                setFeedbackBanner(`สลับขาที่ ${leg.legIndex + 1} ไปใช้ตู้สำรอง "${alt.name}" และคำนวณแบตใหม่แล้ว`);
                                setTimeout(() => setFeedbackBanner(''), 3200);
                              }}
                              className="py-1.5 px-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-[11px] flex items-center justify-center gap-1 active:scale-95 transition"
                            >
                              <RefreshCw size={11} />
                              <span>สลับใช้ตู้นี้ในแผน</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate(alt)}
                              className="py-1.5 px-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-300 font-extrabold text-[11px] flex items-center justify-center gap-1 active:scale-95 transition"
                            >
                              <Navigation size={11} />
                              <span>นำทางทันที</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* CURATED CHARGING STOPS ALONG ROUTE */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <ShieldCheck size={16} className="text-emerald-400" />
            <span>จุดแวะชาร์จแนะนำ ({routeCalculation.smartStops.length} จุด)</span>
          </h3>
          <span className="text-[11px] text-slate-400 truncate max-w-[50%]">{routeCalculation.highwayName}</span>
        </div>

        {routeCalculation.smartStops.map((st) => {
          const access = getStationAccessInfo(st);
          const isFree = access.availPlugs > 0;
          return (
            <div
              key={st.id}
              onClick={() => onSelect(st)}
              className={`p-4 rounded-3xl border cursor-pointer transition space-y-2.5 shadow-md ${
                st.isRecommended
                  ? 'bg-gradient-to-br from-[#132338] to-[#0c1422] border-emerald-500/55'
                  : 'bg-[#121826] border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${
                        st.isRecommended ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-cyan-300'
                      }`}
                    >
                      {st.stopRole}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-amber-300">
                      กม.ที่ {st.distFromOrigin} • {st.powerKw || 120} kW
                    </span>
                    {destWeather?.isRainy && st.isRoofed && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">
                        มีหลังคากันฝน
                      </span>
                    )}
                  </div>
                  <h4 className="font-extrabold text-white text-sm leading-snug">{st.name}</h4>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigate(st);
                  }}
                  className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1 flex-shrink-0 active:scale-95 transition"
                >
                  <Navigation size={13} className="stroke-[2.5]" />
                  <span>นำทาง</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                <span className="text-emerald-300 font-bold flex items-center gap-1.5 truncate">
                  <span className={`w-2 h-2 rounded-full ${isFree ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                  <span className="truncate">{access.occupancyBadgeText}</span>
                </span>
                <span className={`font-bold flex items-center gap-1 flex-shrink-0 ${access.isPureWalkIn ? 'text-emerald-400' : 'text-cyan-300'}`}>
                  {access.isPureWalkIn ? <CheckCircle2 size={12} /> : <CalendarCheck size={12} />}
                  <span>{access.isPureWalkIn ? 'ไม่ต้องจอง' : 'เข้าได้เลย / จองได้'}</span>
                </span>
              </div>
            </div>
          );
        })}

        {/* Expandable All Corridor Stations */}
        {routeCalculation.allCorridorStops.length > routeCalculation.smartStops.length && (
          <div>
            <button
              type="button"
              onClick={() => setShowAllCorridorStops(!showAllCorridorStops)}
              className="w-full py-2.5 px-4 rounded-2xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-300 hover:text-white flex items-center justify-center gap-1.5"
            >
              <List size={14} className="text-emerald-400" />
              <span>
                {showAllCorridorStops
                  ? 'ซ่อนรายชื่อสถานีทั้งหมดตลอดเส้นทาง'
                  : `ดูตู้ชาร์จทั้งหมดตามเส้นทางนี้ (${routeCalculation.allCorridorStops.length} แห่ง)`}
              </span>
              {showAllCorridorStops ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showAllCorridorStops && (
              <div className="mt-2 space-y-2 animate-fade-in">
                {routeCalculation.allCorridorStops.map((st) => {
                  const access = getStationAccessInfo(st);
                  return (
                    <div
                      key={st.id}
                      onClick={() => onSelect(st)}
                      className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{st.name}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          กม.ที่ {st.distFromOrigin} • {st.powerKw} kW • {access.occupancyBadgeText} ({access.isPureWalkIn ? 'ไม่ต้องจอง' : 'จองได้'})
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate(st);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex-shrink-0"
                      >
                        นำทาง
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
