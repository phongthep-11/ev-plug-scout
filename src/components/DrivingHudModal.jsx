import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Navigation,
  Mic,
  BatteryCharging,
  Zap,
  CheckCircle2,
  CalendarCheck,
  Clock,
  ChevronRight,
  Car,
  Sun,
  Moon,
  Compass,
  Gauge,
  Volume2,
  AlertTriangle,
  Radio,
  Info
} from 'lucide-react';
import {
  getStationAccessInfo,
  getOffPeakCountdownInfo,
  getCompassDirectionTh,
  isStationAheadOnHeading,
  getStationCcs2Status
} from '../utils/stationStatus';
import { speechService } from '../services/speechService';
import { soundEffects } from '../services/soundEffects';
import { wakeLockService } from '../services/wakeLockService';

const MANUAL_HEADING_OPTIONS = [
  { id: 'auto', label: 'ออโต้ GPS', deg: null },
  { id: 'north', label: 'เหนือ (N)', deg: 0 },
  { id: 'east', label: 'ออก (E)', deg: 90 },
  { id: 'south', label: 'ใต้ (S)', deg: 180 },
  { id: 'west', label: 'ตก (W)', deg: 270 }
];

export function DrivingHudModal({
  isOpen,
  onClose,
  carData,
  batteryPct,
  onChangeBattery,
  stations = [],
  userLocation,
  onNavigate,
  onOpenVoice,
  onSelectStation,
  autoScoutEnabled = true,
  autoScoutRadiusKm = 5,
  onToggleAutoScout,
  onChangeAutoScoutRadius,
  onAnnounceAheadNow,
  onOpenSos
}) {
  const [countdown, setCountdown] = useState(() => getOffPeakCountdownInfo(new Date()));
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [aheadOnly, setAheadOnly] = useState(true);
  const [headingOverride, setHeadingOverride] = useState('auto');
  const [showAaGuide, setShowAaGuide] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    wakeLockService.requestWakeLock();
    const timer = setInterval(() => {
      setCountdown(getOffPeakCountdownInfo(new Date()));
    }, 30000);
    return () => {
      clearInterval(timer);
    };
  }, [isOpen]);

  const handleTestCarSpeakerAudio = () => {
    speechService.unlockAudio();
    soundEffects.playListening();
    speechService.speak(
      'ทดสอบเสียงออกลำโพงรถ JAECOO 5 EV เรียบร้อยครับพี่นิค ระบบ AI เตือนตู้ CCS2 และส่งนำทางขึ้นจอ Android Auto พร้อมใช้งานแล้วครับ'
    );
  };

  const gpsSpeedKmh = userLocation?.speedKmh != null ? Math.max(0, Math.round(userLocation.speedKmh)) : 0;
  const activeHeadingDeg = useMemo(() => {
    if (headingOverride !== 'auto') {
      const opt = MANUAL_HEADING_OPTIONS.find((o) => o.id === headingOverride);
      return opt ? opt.deg : null;
    }
    return userLocation?.headingDeg != null && !Number.isNaN(userLocation.headingDeg)
      ? userLocation.headingDeg
      : null;
  }, [headingOverride, userLocation?.headingDeg]);

  const candidates = useMemo(() => {
    const ccs2Avail = stations.filter(
      (s) => getStationCcs2Status(s).isCcs2Available && getStationAccessInfo(s).canEnterImmediately
    );
    const pool = ccs2Avail.length > 0 ? ccs2Avail : stations;

    if (aheadOnly && activeHeadingDeg != null && userLocation?.lat && userLocation?.lng) {
      const aheadList = pool.filter((s) =>
        isStationAheadOnHeading(
          userLocation.lat,
          userLocation.lng,
          activeHeadingDeg,
          s.coordinates?.lat,
          s.coordinates?.lng,
          75
        )
      );
      if (aheadList.length > 0) return aheadList.slice(0, 6);
    }

    return pool.slice(0, 6);
  }, [stations, aheadOnly, activeHeadingDeg, userLocation]);

  if (!isOpen) return null;

  const safeIdx = selectedIdx < candidates.length ? selectedIdx : 0;
  const targetStation = candidates[safeIdx] || stations[0] || null;
  const access = targetStation ? getStationAccessInfo(targetStation) : null;

  const batterySizeKwh = carData?.batterySizeKwh || 67.0;
  const realWorldRangeKm = Math.round((batteryPct / 100) * batterySizeKwh * 5.6);

  return (
    <div className="fixed inset-0 z-50 bg-[#050811] text-slate-100 flex flex-col safe-top safe-bottom animate-fade-in overflow-y-auto">
      {/* Top Bar: Minimalist Cockpit Status + Exit Button */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/90 bg-[#090f1d]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 flex-shrink-0">
            <Car size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-white tracking-tight truncate">
              DRIVING HUD • {carData?.model || 'JAECOO 5 EV'}
            </div>
            <div className="text-[11px] text-emerald-400 font-semibold truncate">
              {userLocation?.areaName || 'กำลังตรวจจับพิกัด GPS ปัจจุบัน'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {onOpenSos && (
            <button
              type="button"
              onClick={onOpenSos}
              className={`px-2.5 py-2 rounded-2xl border font-extrabold text-xs flex items-center gap-1 active:scale-95 transition ${
                batteryPct <= 20
                  ? 'bg-rose-500 text-white border-rose-400 animate-pulse'
                  : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/45 text-rose-300'
              }`}
            >
              <AlertTriangle size={14} />
              <span>SOS</span>
            </button>
          )}
          <button
            onClick={onClose}
            className="px-3.5 py-2 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-extrabold text-xs flex items-center gap-1.5 active:scale-95 transition"
          >
            <X size={16} />
            <span>ออกโหมดขับขี่</span>
          </button>
        </div>
      </div>

      {/* Main High-Contrast Dual-Screen Driving Dashboard (Auto-Splits 2 Columns in Landscape / Wide Car Mount) */}
      <div className="flex-1 max-w-xl landscape:max-w-5xl md:max-w-5xl w-full mx-auto px-4 py-3.5 flex flex-col gap-3.5">
        {/* Android Auto Dual-Screen Companion Strip */}
        <div className="p-2.5 rounded-2xl bg-cyan-950/35 border border-cyan-500/40 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-extrabold text-cyan-300 flex items-center gap-1.5">
              <Radio size={14} className="animate-pulse flex-shrink-0" />
              <span>Android Auto Dual-Screen Mode (จอคู่ JAECOO 5 EV)</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleTestCarSpeakerAudio}
                className="px-2.5 py-1 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-[11px] flex items-center gap-1 active:scale-95 transition"
              >
                <Volume2 size={12} />
                <span>ทดสอบเสียงออกลำโพงรถ</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAaGuide(!showAaGuide)}
                className="px-2 py-1 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 font-bold text-[11px] flex items-center gap-1 active:scale-95 transition"
              >
                <Info size={12} />
                <span>{showAaGuide ? 'ซ่อนวิธี' : 'วิธีเชื่อม'}</span>
              </button>
            </div>
          </div>

          {showAaGuide && (
            <ol className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-[11px] text-slate-300 space-y-1 list-decimal list-inside leading-relaxed animate-fade-in">
              <li>เชื่อม S25 Ultra เข้ากับ <b className="text-white">Android Auto</b> ของรถ JAECOO 5 EV ตามปกติ (ไร้สายหรือสาย USB)</li>
              <li>วางมือถือบนแท่นหน้ารถ (ตั้งหรือนอนได้ จอจะจัดคอลัมน์ให้อัตโนมัติ) และแตะ <b className="text-cyan-300">ทดสอบเสียงออกลำโพงรถ</b></li>
              <li>เมื่อกดปุ่ม <b className="text-emerald-300">ส่งนำทางขึ้นจอ Android Auto ทันที</b> เส้นทาง Google Maps จะเริ่มนำทางบนจอใหญ่ของรถทันที ส่วนเสียง AI เตือนตู้ CCS2 จะลดเสียงเพลงแล้วพูดออกลำโพงรถให้เองครับ</li>
            </ol>
          )}
        </div>

        <div className="grid grid-cols-1 landscape:grid-cols-2 md:grid-cols-2 gap-3.5 items-start">
        {/* Column 1: Live GPS Speedometer + Compass Heading + Battery Telemetry Panel */}
        <div className="p-4 rounded-3xl bg-gradient-to-br from-[#0f2238] via-[#0b1628] to-[#08101c] border border-emerald-500/45 shadow-2xl space-y-3">
          {/* 3-Column Live Automotive Telemetry Row */}
          <div className="grid grid-cols-3 gap-2 items-center text-center">
            <div className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800">
              <span className="text-[10px] text-cyan-300 font-bold flex items-center justify-center gap-1">
                <Gauge size={12} />
                <span>ความเร็ว GPS</span>
              </span>
              <div className="text-3xl sm:text-4xl font-extrabold font-mono text-white leading-none mt-1">
                {gpsSpeedKmh}
              </div>
              <span className="text-[10px] text-slate-400 block mt-0.5">กม./ชม.</span>
            </div>

            <div className="p-2.5 rounded-2xl bg-emerald-950/45 border border-emerald-500/40">
              <span className="text-[10px] text-emerald-300 font-bold flex items-center justify-center gap-1">
                <BatteryCharging size={12} />
                <span>แบตเตอรี่</span>
              </span>
              <div className="text-3xl sm:text-4xl font-extrabold font-mono text-emerald-400 leading-none mt-1">
                {batteryPct}%
              </div>
              <span className="text-[10px] text-emerald-300 font-semibold block mt-0.5">LFP 67 kWh</span>
            </div>

            <div className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800">
              <span className="text-[10px] text-amber-300 font-bold block">วิ่งได้จริง</span>
              <div className="text-3xl sm:text-4xl font-extrabold font-mono text-white leading-none mt-1">
                {realWorldRangeKm}
              </div>
              <span className="text-[10px] text-slate-400 block mt-0.5">กม. (110 กม./ชม.)</span>
            </div>
          </div>

          {/* Compass Heading + Ahead-Only Directional Filter */}
          <div className="p-2.5 rounded-2xl bg-slate-950/85 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-200 flex items-center gap-1.5 truncate">
                <Compass size={14} className="text-cyan-400 flex-shrink-0" />
                <span className="truncate">
                  {activeHeadingDeg != null
                    ? `มุ่งหน้า ${getCompassDirectionTh(activeHeadingDeg)}`
                    : 'ทิศทางรถ: รอรถเคลื่อนที่ (หรือเลือกทิศด้านล่าง)'}
                </span>
              </span>

              <button
                onClick={() => {
                  setAheadOnly(!aheadOnly);
                  setSelectedIdx(0);
                }}
                className={`px-2.5 py-1 rounded-xl text-[10px] font-extrabold border whitespace-nowrap transition active:scale-95 ${
                  aheadOnly
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                    : 'bg-slate-900 text-slate-400 border-slate-700'
                }`}
              >
                {aheadOnly ? 'คัดเฉพาะตู้ด้านหน้า: เปิด' : 'คัดเฉพาะตู้ด้านหน้า: ปิด'}
              </button>
            </div>

            {/* Quick Direction Override Pills (Useful before starting to drive or when testing) */}
            <div className="grid grid-cols-5 gap-1 text-[10px]">
              {MANUAL_HEADING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => {
                    setHeadingOverride(opt.id);
                    setSelectedIdx(0);
                  }}
                  className={`py-1.5 px-1 rounded-lg font-extrabold border transition active:scale-95 whitespace-nowrap ${
                    headingOverride === opt.id
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                      : 'bg-slate-900 text-slate-400 border-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live AI Co-Pilot CCS2 Voice Announcer Control inside HUD */}
          <div className="p-2.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-emerald-300 flex items-center gap-1.5 truncate">
                <Volume2 size={14} className={autoScoutEnabled ? 'animate-pulse flex-shrink-0' : 'flex-shrink-0'} />
                <span className="truncate">AI คอยเตือน CCS2 ว่าง ({autoScoutRadiusKm} กม.)</span>
              </span>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {onAnnounceAheadNow && (
                  <button
                    type="button"
                    onClick={() => onAnnounceAheadNow(targetStation)}
                    className="px-2.5 py-1 rounded-xl bg-cyan-500 text-slate-950 font-extrabold text-[11px] active:scale-95 transition whitespace-nowrap"
                  >
                    พูดแจ้งตอนนี้
                  </button>
                )}
                {onToggleAutoScout && (
                  <button
                    type="button"
                    onClick={onToggleAutoScout}
                    className={`px-2.5 py-1 rounded-xl font-extrabold text-[11px] border active:scale-95 transition whitespace-nowrap ${
                      autoScoutEnabled
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    {autoScoutEnabled ? 'เปิดอยู่' : 'ปิด'}
                  </button>
                )}
              </div>
            </div>
            {autoScoutEnabled && onChangeAutoScoutRadius && (
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                {[2, 5, 10].map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onChangeAutoScoutRadius(km)}
                    className={`py-1 rounded-lg font-extrabold border transition ${
                      autoScoutRadiusKm === km
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-950 text-slate-300 border-slate-800'
                    }`}
                  >
                    เตือนล่วงหน้า {km} กม.
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Battery Adjuster */}
          <div className="grid grid-cols-4 gap-1.5">
            {[20, 40, 60, 80].map((pct) => (
              <button
                key={pct}
                onClick={() => onChangeBattery && onChangeBattery(carData, pct)}
                className={`min-h-[38px] rounded-xl text-xs font-extrabold border transition active:scale-95 ${
                  batteryPct === pct
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                    : 'bg-slate-900/90 text-slate-300 border-slate-800'
                }`}
              >
                แบต {pct}%
              </button>
            ))}
          </div>

          {/* Live Off-Peak Countdown Strip */}
          <div
            className={`px-3 py-2 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
              countdown.isOffPeak
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-950/40 border-amber-500/35 text-amber-300'
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              {countdown.isOffPeak ? (
                <Moon size={14} className="flex-shrink-0" />
              ) : (
                <Sun size={14} className="flex-shrink-0" />
              )}
              <span className="truncate">{countdown.headline}</span>
            </span>
            <span className="font-mono text-[11px] whitespace-nowrap flex items-center gap-1">
              <Clock size={12} />
              <span>{countdown.timeStr}</span>
            </span>
          </div>
        </div>

        {/* Column 2: Giant Next Available Charger Spotlight + Giant Android Auto Nav CTA */}
        <div className="space-y-3.5">
        {targetStation && access && (
          <div className="p-4 rounded-3xl bg-[#0e1626] border-2 border-emerald-500/60 shadow-[0_0_35px_rgba(16,185,129,0.18)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold whitespace-nowrap">
                {aheadOnly && activeHeadingDeg != null
                  ? `ตู้ว่างด้านหน้า #${safeIdx + 1}`
                  : `ตู้ชาร์จว่างแนะนำ #${safeIdx + 1}`}
              </span>

              {candidates.length > 1 && (
                <button
                  onClick={() => setSelectedIdx((prev) => (prev + 1) % candidates.length)}
                  className="px-3 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 active:scale-95 transition"
                >
                  <span>สลับตู้ถัดไป ({safeIdx + 1}/{candidates.length})</span>
                  <ChevronRight size={14} />
                </button>
              )}
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-emerald-400 uppercase tracking-wide">
                  {targetStation.provider} • {targetStation.power}
                </div>
                <h2 className="text-base sm:text-xl font-extrabold text-white leading-snug mt-0.5 line-clamp-2">
                  {targetStation.name}
                </h2>
              </div>

              <div className="text-right flex-shrink-0 bg-slate-950 px-3 py-2 rounded-2xl border border-slate-800">
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-emerald-400 leading-none">
                  {targetStation.distanceKm ?? '--'}
                </div>
                <span className="text-[11px] font-bold text-slate-400 block mt-0.5">กม.</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800 flex items-center gap-2 font-extrabold text-emerald-300">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
                <span className="truncate">{access.occupancyBadgeText}</span>
              </div>

              <div className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-2 font-extrabold">
                <span
                  className={`flex items-center gap-1.5 truncate ${
                    access.isPureWalkIn ? 'text-emerald-400' : 'text-cyan-300'
                  }`}
                >
                  {access.isPureWalkIn ? <CheckCircle2 size={14} /> : <CalendarCheck size={14} />}
                  <span className="truncate">
                    {access.isPureWalkIn ? 'ไม่ต้องจอง (Walk-in)' : 'เข้าได้เลย / จองได้'}
                  </span>
                </span>
                <span className="font-mono text-amber-300 whitespace-nowrap">
                  {access.currentRateBaht.toFixed(2)} บ.
                </span>
              </div>
            </div>

            <button
              onClick={() => {
                onClose();
                if (onSelectStation) onSelectStation(targetStation);
              }}
              className="w-full py-2.5 px-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Zap size={14} className="text-emerald-400" />
              <span>ดูหัวชาร์จรายช่องและโน้ตประจำสถานีนี้</span>
            </button>
          </div>
        )}

        {/* Extra-Large Safe Driving Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
          <button
            onClick={() => targetStation && onNavigate && onNavigate(targetStation)}
            className="min-h-[60px] py-3.5 px-4 rounded-3xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-extrabold text-sm sm:text-base shadow-[0_0_30px_rgba(16,185,129,0.4)] flex items-center justify-center gap-2 active:scale-95 transition"
          >
            <Navigation size={20} className="stroke-[2.6] flex-shrink-0" />
            <span>ส่งนำทางขึ้นจอ Android Auto</span>
          </button>

          <button
            onClick={() => {
              onClose();
              if (onOpenVoice) onOpenVoice();
            }}
            className="min-h-[60px] py-3.5 px-4 rounded-3xl bg-slate-900 hover:bg-slate-800 border-2 border-cyan-500/50 text-cyan-300 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 active:scale-95 transition"
          >
            <Mic size={20} className="stroke-[2.5] flex-shrink-0" />
            <span>ถามผู้ช่วยเสียง AI</span>
          </button>
        </div>
        </div>
        </div>
      </div>
    </div>
  );
}
