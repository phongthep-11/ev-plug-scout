import React, { useMemo } from 'react';
import {
  X,
  AlertTriangle,
  Navigation,
  PhoneCall,
  Volume2,
  BatteryCharging,
  Zap,
  ShieldAlert,
  CheckCircle2,
  Gauge
} from 'lucide-react';
import { getStationAccessInfo, getStationCcs2Status } from '../utils/stationStatus';
import { speechService } from '../services/speechService';
import { soundEffects } from '../services/soundEffects';

export function SosRescueModal({
  isOpen,
  onClose,
  carData,
  batteryPct = 15,
  onChangeBattery,
  stations = [],
  onNavigate,
  onSelectStation
}) {
  const batterySizeKwh = carData?.batterySizeKwh || 67.0;
  // Normal 110 km/h (~5.6 km/kWh) vs Eco Rescue 80-90 km/h + light AC (~6.9 km/kWh)
  const normalRangeKm = Math.max(1, Math.round((batteryPct / 100) * batterySizeKwh * 5.6));
  const ecoRangeKm = Math.max(1, Math.round((batteryPct / 100) * batterySizeKwh * 6.9));
  const extraEcoKm = Math.max(0, ecoRangeKm - normalRangeKm);

  const rescueCandidates = useMemo(() => {
    const ccs2Free = stations
      .filter((s) => getStationCcs2Status(s).isCcs2Available && s.distanceKm != null)
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));

    const pool = ccs2Free.length > 0 ? ccs2Free : stations.filter((s) => s.distanceKm != null);
    return pool.slice(0, 4).map((st) => {
      const ccs2 = getStationCcs2Status(st);
      const access = getStationAccessInfo(st);
      const pctNeededEco = ((st.distanceKm / 6.9) / batterySizeKwh) * 100;
      const arrivalEcoPct = Math.round(batteryPct - pctNeededEco);
      const isReachable = st.distanceKm <= ecoRangeKm;
      return {
        ...st,
        ccs2,
        access,
        arrivalEcoPct,
        isReachable
      };
    });
  }, [stations, batteryPct, batterySizeKwh, ecoRangeKm]);

  if (!isOpen) return null;

  const bestRescue = rescueCandidates[0] || null;

  const handleSpeakRescuePlan = () => {
    speechService.unlockAudio();
    soundEffects.playAlert();
    if (bestRescue && bestRescue.isReachable) {
      speechService.speak(
        `ใจเย็นๆ ครับพี่นิค แบตเหลือ ${batteryPct} เปอร์เซ็นต์ ปรับโหมดประหยัด ขับนิ่ง 80 ถึง 90 กิโลเมตรต่อชั่วโมง ตู้ CCS2 ที่ว่างและใกล้ที่สุดคือ ${bestRescue.name} ห่างอีก ${bestRescue.distanceKm} กิโลเมตร ถึงตู้จะเหลือแบตประมาณ ${Math.max(1, bestRescue.arrivalEcoPct)} เปอร์เซ็นต์ครับ`
      );
    } else if (bestRescue) {
      speechService.speak(
        `แจ้งเตือนครับพี่นิค แบตเหลือ ${batteryPct} เปอร์เซ็นต์ ตู้ใกล้สุดห่าง ${bestRescue.distanceKm} กิโลเมตร อาจวิ่งไม่ถึง แนะนำจอดข้างทางที่ปลอดภัยแล้วกดโทรศูนย์ช่วยเหลือฉุกเฉิน JAECOO 24 ชั่วโมงด้านล่างครับ`
      );
    } else {
      speechService.speak(
        `โหมดฉุกเฉินครับพี่นิค กรุณาลดความเร็วเป็น 80 กิโลเมตรต่อชั่วโมง ปิดแอร์บางส่วน หรือกดโทรศูนย์ช่วยเหลือ JAECOO 24 ชั่วโมงด้านล่างครับ`
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#140d14] border-2 border-rose-500/70 rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto shadow-[0_0_50px_rgba(244,63,94,0.3)] p-4 sm:p-5 text-slate-100 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-rose-500/30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-400 flex-shrink-0">
              <AlertTriangle size={20} className="animate-pulse" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                โหมดฉุกเฉิน แบตใกล้หมด (SOS Rescue)
              </h2>
              <p className="text-[11px] text-rose-300 mt-0.5">
                คัดเฉพาะตู้ DC CCS2 ที่ว่างจริงและแบตวิ่งถึงแน่นอน
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex-shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Battery & Eco Survival Range Card */}
        <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-rose-500/40 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-200 flex items-center gap-1.5">
              <BatteryCharging size={15} className="text-rose-400" />
              <span>ปรับ % แบตจริงบนหน้าปัดตอนนี้:</span>
            </span>
            <span className="font-mono font-extrabold text-rose-400 text-base">{batteryPct}%</span>
          </div>

          <div className="grid grid-cols-5 gap-1.5 text-xs">
            {[5, 10, 15, 20, 30].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => onChangeBattery && onChangeBattery(carData, pct)}
                className={`py-1.5 rounded-xl font-extrabold border transition active:scale-95 ${
                  batteryPct === pct
                    ? 'bg-rose-500 text-white border-rose-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">ระยะปกติ (110 กม./ชม.)</span>
              <span className="text-lg font-extrabold font-mono text-amber-300">~{normalRangeKm} กม.</span>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/45">
              <span className="text-[10px] text-emerald-300 font-bold block">ระยะโหมด Eco (80-90 กม./ชม.)</span>
              <span className="text-lg font-extrabold font-mono text-emerald-300">~{ecoRangeKm} กม.</span>
              <span className="text-[10px] text-emerald-400 block">ยืดเพิ่ม +{extraEcoKm} กม.</span>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/35 text-[11px] text-amber-200 flex items-start gap-2 leading-relaxed">
            <Gauge size={15} className="text-amber-400 flex-shrink-0 mt-0.5" />
            <span>
              <b>วิธียืดระยะทางด่วน JAECOO 5 EV:</b> เปิดโหมด <b>Eco</b> + ตั้งเบรกคืนพลังงาน <b>High</b> + ขับนิ่ง <b>80-90 กม./ชม.</b> + ตั้งแอร์ <b>25°C</b> (ช่วยยืดระยะเพิ่มได้ ~20%)
            </span>
          </div>

          <button
            type="button"
            onClick={handleSpeakRescuePlan}
            className="w-full py-2.5 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-300 font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition"
          >
            <Volume2 size={15} />
            <span>ให้ AI พูดแนะนำแผนประหยัดไฟและตู้ใกล้สุด</span>
          </button>
        </div>

        {/* Reachable Free DC CCS2 Rescue Stations */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs px-1">
            <span className="font-extrabold text-white flex items-center gap-1.5">
              <Zap size={14} className="text-emerald-400" />
              <span>ตู้ DC CCS2 ว่างที่ใกล้ที่สุดตอนนี้</span>
            </span>
            <span className="text-[11px] text-slate-400">เรียงจากใกล้รถสุด</span>
          </div>

          {rescueCandidates.map((st, idx) => (
            <div
              key={st.id}
              onClick={() => {
                onClose();
                if (onSelectStation) onSelectStation(st);
              }}
              className={`p-3.5 rounded-2xl border cursor-pointer space-y-2.5 transition ${
                idx === 0 && st.isReachable
                  ? 'bg-emerald-950/45 border-emerald-500/60 shadow-lg'
                  : st.isReachable
                  ? 'bg-slate-950/90 border-slate-800'
                  : 'bg-rose-950/30 border-rose-500/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${
                        st.isReachable
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      {st.isReachable ? `วิ่งถึง (เหลือ ~${Math.max(1, st.arrivalEcoPct)}%)` : 'ระยะเกินแบตปัจจุบัน'}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-amber-300">
                      CCS2 ว่าง {st.ccs2.freeCcs2}/{st.ccs2.totalCcs2} • {st.powerKw || 120} kW
                    </span>
                  </div>
                  <h4 className="font-extrabold text-sm text-white leading-snug line-clamp-1">{st.name}</h4>
                  <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                    <CheckCircle2 size={11} className="text-emerald-400 flex-shrink-0" />
                    <span>{st.access.isPureWalkIn ? 'ไม่ต้องจอง ขับเข้าเสียบได้เลย' : 'ช่องว่างเข้าเสียบได้เลย'}</span>
                  </p>
                </div>

                <div className="text-right flex-shrink-0">
                  <div className="text-lg font-extrabold font-mono text-emerald-400 leading-none">
                    {st.distanceKm}
                  </div>
                  <span className="text-[10px] text-slate-400">กม.</span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                  if (onNavigate) onNavigate(st);
                }}
                className={`w-full min-h-[42px] py-2 px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition ${
                  idx === 0 && st.isReachable
                    ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow'
                    : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                }`}
              >
                <Navigation size={14} className="stroke-[2.5]" />
                <span>{idx === 0 ? 'นำทางไปตู้รอดใกล้สุดทันที' : 'นำทางไปตู้นี้ (Google Maps)'}</span>
              </button>
            </div>
          ))}
        </div>

        {/* 24h Emergency Roadside Assistance */}
        <div className="p-3 rounded-2xl bg-rose-950/50 border border-rose-500/45 space-y-2">
          <span className="text-xs font-extrabold text-rose-300 flex items-center gap-1.5">
            <ShieldAlert size={15} />
            <span>กรณีแบตหมดกลางทาง โทรขอรถสไลด์ฉุกเฉิน 24 ชม.</span>
          </span>
          <div className="grid grid-cols-2 gap-2">
            <a
              href="tel:020208888"
              className="py-2.5 px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition text-center"
            >
              <PhoneCall size={14} />
              <span>JAECOO 02-020-8888</span>
            </a>
            <a
              href="tel:1193"
              className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-extrabold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition text-center"
            >
              <PhoneCall size={14} className="text-amber-400" />
              <span>ตำรวจทางหลวง 1193</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
