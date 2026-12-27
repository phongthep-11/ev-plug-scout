import React, { useState, useEffect } from 'react';
import {
  Calculator,
  Zap,
  Timer,
  BellRing,
  Play,
  Square,
  PlusCircle,
  Trash2,
  BookOpen,
  TrendingDown,
  CreditCard,
  CheckCircle2,
  Sun,
  Moon,
  Home,
  Building2,
  Award,
  Download,
  BarChart3,
  Share2,
  Leaf
} from 'lucide-react';
import { speechService } from '../services/speechService';
import { soundEffects } from '../services/soundEffects';
import { getOffPeakCountdownInfo } from '../utils/stationStatus';
import { shareTextOrCopy } from '../utils/shareUtils';

const INITIAL_CHARGE_LOGS = [
  {
    id: 'log-1',
    date: '05 พ.ย. 2569',
    station: 'EV Station PluZ - ปตท. กาญจนาภิเษก บางใหญ่',
    kwh: 33.5,
    costBaht: 157,
    rateType: 'Off-Peak (4.7 บาท)'
  },
  {
    id: 'log-2',
    date: '02 พ.ย. 2569',
    station: 'ไฟบ้านมิเตอร์ TOU (บางใหญ่)',
    kwh: 40.2,
    costBaht: 106,
    rateType: 'Home TOU (2.63 บาท)'
  }
];

export function ChargingCalculatorTab({ car, batteryPct, onSaveCarSettings, globalTimer }) {
  const [activeSubMenu, setActiveSubMenu] = useState('tou'); // 'tou' | 'log' | 'promo'
  const [targetChargePct, setTargetChargePct] = useState(80);
  const [selectedChargerKw, setSelectedChargerKw] = useState(130);
  const [selectedTariff, setSelectedTariff] = useState('station'); // 'station' | 'home'
  const [startMode, setStartMode] = useState('now'); // 'now' | 'offpeak22'
  const [nowClockMs, setNowClockMs] = useState(() => Date.now());
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Home TOU Meter & Wallbox ROI Calculator State
  const [roiMonthlyKm, setRoiMonthlyKm] = useState(1500);
  const [roiInstallCost, setRoiInstallCost] = useState(25000);
  const [showScheduleGuide, setShowScheduleGuide] = useState(false);

  // Local banner override for test voice button (timer itself lives globally in App.jsx)
  const [localTimerBanner, setLocalTimerBanner] = useState('');

  // Expense Logs
  const [chargeLogs, setChargeLogs] = useState(() => {
    try {
      const saved = localStorage.getItem('ev_plug_scout_charge_logs');
      return saved ? JSON.parse(saved) : INITIAL_CHARGE_LOGS;
    } catch {
      return INITIAL_CHARGE_LOGS;
    }
  });
  const [logBrandInput, setLogBrandInput] = useState('EV Station PluZ (ปตท.)');

  // Live Thailand Time Off-Peak / On-Peak Countdown (updates every 30s cleanly)
  const [offPeakCountdown, setOffPeakCountdown] = useState(() => getOffPeakCountdownInfo(new Date()));

  useEffect(() => {
    const id = setInterval(() => {
      const nowD = new Date();
      setNowClockMs(nowD.getTime());
      setOffPeakCountdown(getOffPeakCountdownInfo(nowD));
    }, 30000);

    const handleLogsUpdated = () => {
      try {
        const saved = localStorage.getItem('ev_plug_scout_charge_logs');
        if (saved) setChargeLogs(JSON.parse(saved));
      } catch {}
    };
    window.addEventListener('ev-charge-logs-updated', handleLogsUpdated);

    return () => {
      clearInterval(id);
      window.removeEventListener('ev-charge-logs-updated', handleLogsUpdated);
    };
  }, []);

  const isOffPeakNow = offPeakCountdown.isOffPeak;

  const onPeakRate = selectedTariff === 'home' ? 5.79 : 7.70;
  const offPeakRate = selectedTariff === 'home' ? 2.63 : 4.70;

  const pctToAdd = Math.max(0, targetChargePct - batteryPct);
  const kwhToAdd = Math.round(((pctToAdd / 100) * (car?.batterySizeKwh || 67.0)) * 10) / 10;
  const effectiveSpeedKw =
    selectedChargerKw === 7.4 ? 7.0 : Math.min(selectedChargerKw, car?.maxChargeSpeedKw || 130) * 0.82;
  const chargeMinutes = pctToAdd > 0 ? Math.max(5, Math.round((kwhToAdd / effectiveSpeedKw) * 60)) : 0;
  const chargeTimeFormatted =
    chargeMinutes >= 60
      ? `ประมาณ ${Math.floor(chargeMinutes / 60)} ชม. ${chargeMinutes % 60} นาที`
      : `ประมาณ ${chargeMinutes} นาที`;
  const onPeakCostBaht = Math.round(kwhToAdd * onPeakRate);
  const offPeakCostBaht = Math.round(kwhToAdd * offPeakRate);
  const savingsBaht = Math.max(0, onPeakCostBaht - offPeakCostBaht);

  // Exact Finish-At Clock Calculator
  const finishClockInfo = (() => {
    const startDate = new Date(nowClockMs);
    if (startMode === 'offpeak22') {
      startDate.setHours(22, 0, 0, 0);
    }
    const finishDate = new Date(startDate.getTime() + chargeMinutes * 60000);
    const fmtTime = (d) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`;
    const isNextDay = finishDate.getDate() !== startDate.getDate();
    return {
      startStr: fmtTime(startDate),
      finishStr: fmtTime(finishDate),
      isNextDay
    };
  })();

  const timerRunning = Boolean(globalTimer?.running);
  const timerRemainingSec = timerRunning
    ? globalTimer.remainingSec
    : Math.max(5, chargeMinutes || 25) * 60;
  const timerStatusBanner = localTimerBanner || globalTimer?.banner || '';

  const handleStartTimer = (minutes) => {
    setLocalTimerBanner('');
    if (globalTimer?.onStart) {
      globalTimer.onStart(minutes, targetChargePct);
    }
  };

  const handleStopTimer = () => {
    setLocalTimerBanner('');
    if (globalTimer?.onStop) {
      globalTimer.onStop();
    }
  };

  const handleTestVoiceIdleAlert = () => {
    soundEffects.playAlert();
    speechService.speak(
      `ทดสอบเสียงแจ้งเตือนครับพี่นิค ขณะนี้รถ JAECOO 5 ชาร์จครบ ${targetChargePct} เปอร์เซ็นต์แล้ว กรุณาถอดสายชาร์จเพื่อป้องกันค่าปรับจอดแช่ นาทีละ 2 บาทครับ`
    );
    setLocalTimerBanner('ทดสอบเสียงพูดแจ้งเตือนถอดสายชาร์จเรียบร้อยแล้ว');
  };

  const handleAddChargeLog = (kwh, costBaht, stationLabel, rateLabel) => {
    const validKwh = Math.max(5, kwh || 30);
    const validCost = Math.max(15, costBaht || Math.round(validKwh * 4.7));
    const todayStr = new Date().toLocaleDateString('th-TH', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    const newEntry = {
      id: `log-${Date.now()}`,
      date: todayStr,
      station: stationLabel || logBrandInput,
      kwh: validKwh,
      costBaht: validCost,
      rateType: rateLabel || (isOffPeakNow ? `Off-Peak (${offPeakRate} บาท)` : `On-Peak (${onPeakRate} บาท)`)
    };
    const updated = [newEntry, ...chargeLogs];
    setChargeLogs(updated);
    try {
      localStorage.setItem('ev_plug_scout_charge_logs', JSON.stringify(updated));
    } catch {}
    setFeedbackMsg(`บันทึกยอดชาร์จ +${validKwh} kWh (${validCost} บาท) ลงสมุดรายจ่ายเรียบร้อย`);
    setTimeout(() => setFeedbackMsg(''), 3500);
  };

  const handleDeleteChargeLog = (id) => {
    const updated = chargeLogs.filter((item) => item.id !== id);
    setChargeLogs(updated);
    try {
      localStorage.setItem('ev_plug_scout_charge_logs', JSON.stringify(updated));
    } catch {}
  };

  const totalLoggedKwh = Math.round(chargeLogs.reduce((s, x) => s + (Number(x.kwh) || 0), 0) * 10) / 10;
  const totalLoggedBaht = Math.round(chargeLogs.reduce((s, x) => s + (Number(x.costBaht) || 0), 0));
  const totalDrivenKmFromLogs = Math.round(totalLoggedKwh * 6.3);
  const equivalentGasolineBaht = Math.round(totalDrivenKmFromLogs * 3.0);
  const totalSavedVsGasBaht = Math.max(0, equivalentGasolineBaht - totalLoggedBaht);
  const evCostBarPct = equivalentGasolineBaht > 0 ? Math.min(100, Math.max(8, Math.round((totalLoggedBaht / equivalentGasolineBaht) * 100))) : 25;
  const avgBahtPerKm = totalDrivenKmFromLogs > 0 ? (totalLoggedBaht / totalDrivenKmFromLogs).toFixed(2) : '0.75';
  const co2SavedKg = Math.round(totalDrivenKmFromLogs * 0.165 * 10) / 10;
  const treesEquivalent = Math.max(1, Math.round(co2SavedKg / 21));
  const currentMonthLabel = new Date(nowClockMs).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });

  const handleShareMonthlyReport = async () => {
    const reportText = [
      `รายงานความคุ้มค่า ${car?.model || 'JAECOO 5 EV'} ประจำเดือน ${currentMonthLabel}`,
      `ระยะทางวิ่งสะสมจากยอดชาร์จ: ${totalDrivenKmFromLogs.toLocaleString()} กม. (${totalLoggedKwh} kWh)`,
      `ค่าไฟจริงรวม: ${totalLoggedBaht.toLocaleString()} บาท (เฉลี่ยเพียง ${avgBahtPerKm} บาท/กม.)`,
      `เทียบค่าน้ำมันรถ SUV (3.00 บ./กม.): ${equivalentGasolineBaht.toLocaleString()} บาท`,
      `ประหยัดเงินสุทธิ: +${totalSavedVsGasBaht.toLocaleString()} บาท`,
      `ช่วยลดก๊าซ CO2 ได้ ${co2SavedKg} กก. (เทียบเท่าปลูกต้นไม้ ${treesEquivalent} ต้น)`,
      `บันทึกโดยแอป EV Plug Scout`
    ].join('\n');

    const res = await shareTextOrCopy({
      title: `รายงานความคุ้มค่า ${car?.model || 'JAECOO 5 EV'}`,
      text: reportText
    });
    if (res.message) {
      setFeedbackMsg(res.message);
      setTimeout(() => setFeedbackMsg(''), 3500);
    }
  };

  // Group expenses by charging network / home for breakdown chart
  const networkBreakdown = Object.values(
    chargeLogs.reduce((acc, item) => {
      const label = (item.station || 'อื่นๆ').split(' - ')[0].trim();
      if (!acc[label]) acc[label] = { label, baht: 0, kwh: 0, count: 0 };
      acc[label].baht += Number(item.costBaht) || 0;
      acc[label].kwh = Math.round((acc[label].kwh + (Number(item.kwh) || 0)) * 10) / 10;
      acc[label].count += 1;
      return acc;
    }, {})
  ).sort((a, b) => b.baht - a.baht);

  const handleExportCsv = () => {
    const headers = ['วันที่', 'สถานี / เครือข่าย', 'ประเภทเรทค่าไฟ', 'พลังงาน (kWh)', 'ค่าใช้จ่าย (บาท)'];
    const rows = chargeLogs.map((item) => [
      `"${(item.date || '').replace(/"/g, '""')}"`,
      `"${(item.station || '').replace(/"/g, '""')}"`,
      `"${(item.rateType || '').replace(/"/g, '""')}"`,
      item.kwh,
      item.costBaht
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    try {
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `EV-Plug-Scout-Charging-Log-${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setFeedbackMsg('ส่งออกไฟล์สมุดค่าไฟ CSV (เปิดใน Excel / Google Sheets ได้ทันที) เรียบร้อยแล้ว');
      setTimeout(() => setFeedbackMsg(''), 3500);
    } catch {
      setFeedbackMsg('ไม่สามารถดาวน์โหลดไฟล์ CSV บนอุปกรณ์นี้ได้');
      setTimeout(() => setFeedbackMsg(''), 3500);
    }
  };

  return (
    <div className="space-y-4 pb-24 animate-fade-in text-slate-100">
      {/* Page Title */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2 tracking-tight">
            <Calculator className="text-emerald-400" size={20} />
            <span>คำนวณค่าไฟและจัดการเวลาชาร์จ</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            คำนวณเรทค่าไฟ TOU จับเวลาถอดสายชาร์จ และบันทึกความคุ้มค่ารายเดือน
          </p>
        </div>
        <span
          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 whitespace-nowrap ${
            isOffPeakNow
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
          }`}
        >
          {isOffPeakNow ? <Moon size={12} /> : <Sun size={12} />}
          <span>{isOffPeakNow ? `Off-Peak (${offPeakRate} บาท)` : `On-Peak (${onPeakRate} บาท)`}</span>
        </span>
      </div>

      {/* Live Off-Peak / On-Peak Countdown Banner */}
      <div
        className={`p-3 rounded-2xl border flex items-center justify-between gap-2 text-xs ${
          isOffPeakNow
            ? 'bg-emerald-950/45 border-emerald-500/40 text-emerald-200'
            : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
        }`}
      >
        <div className="min-w-0">
          <div className="font-extrabold flex items-center gap-1.5">
            {isOffPeakNow ? <Moon size={14} className="text-emerald-400 flex-shrink-0" /> : <Sun size={14} className="text-amber-400 flex-shrink-0" />}
            <span className="truncate">{offPeakCountdown.headline}</span>
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5 truncate">{offPeakCountdown.subline}</p>
        </div>
        <span
          className={`px-2.5 py-1 rounded-xl font-mono text-[11px] font-extrabold whitespace-nowrap flex-shrink-0 ${
            isOffPeakNow ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'
          }`}
        >
          {offPeakCountdown.timeStr}
        </span>
      </div>

      {/* Segmented Sub-Navigation (Separates Tools Clearly) */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-slate-900/95 border border-slate-800 text-xs">
        {[
          { id: 'tou', label: 'คำนวณไฟ / จับเวลา', icon: Calculator },
          { id: 'log', label: 'สมุดบันทึกค่าไฟ', icon: BookOpen },
          { id: 'promo', label: 'เทียบราคา 11 ค่าย', icon: CreditCard }
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubMenu === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubMenu(tab.id)}
              className={`min-h-[40px] py-2 px-2 rounded-xl font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-95 ${
                active
                  ? 'bg-emerald-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon size={14} className="flex-shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedbackMsg && (
        <div className="p-3 rounded-2xl bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 size={16} className="text-emerald-400 flex-shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* SUB-MENU 1: Smart TOU Calculator + Countdown Timer */}
      {activeSubMenu === 'tou' && (
        <div className="space-y-4">
          {/* Card 1: Smart TOU Calculator */}
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#121e31] via-[#0e1726] to-[#0a101d] border border-slate-800 space-y-3.5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-white">เครื่องคำนวณค่าไฟ TOU และเวลาชาร์จ</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  จากแบตเตอรี่ปัจจุบัน <b className="text-emerald-400">{batteryPct}%</b> ไปยังเป้าหมาย{' '}
                  <b className="text-emerald-400">{targetChargePct}%</b>
                </p>
              </div>
              <div className="flex items-center gap-1">
                {[20, 40, 60].map((b) => (
                  <button
                    key={b}
                    onClick={() => onSaveCarSettings && onSaveCarSettings(car, b)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                      batteryPct === b
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                    }`}
                  >
                    เริ่ม {b}%
                  </button>
                ))}
              </div>
            </div>

            {/* Step 1: Tariff Rate */}
            <div className="space-y-1.5 text-xs">
              <span className="text-[11px] text-slate-400 font-semibold block">1. เลือกประเภทอัตราค่าไฟ:</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setSelectedTariff('station')}
                  className={`min-h-[42px] py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition active:scale-95 ${
                    selectedTariff === 'station'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800'
                  }`}
                >
                  <Building2 size={14} />
                  <span>ตู้สถานีชาร์จ (7.7 / 4.7 บ.)</span>
                </button>
                <button
                  onClick={() => setSelectedTariff('home')}
                  className={`min-h-[42px] py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition active:scale-95 ${
                    selectedTariff === 'home'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800'
                  }`}
                >
                  <Home size={14} />
                  <span>ไฟบ้าน TOU (5.8 / 2.63 บ.)</span>
                </button>
              </div>
            </div>

            {/* Step 2: Charger Speed */}
            <div className="space-y-1.5 text-xs">
              <span className="text-[11px] text-slate-400 font-semibold block">2. เลือกกำลังไฟตู้ชาร์จ:</span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { kw: 130, label: 'DC 130 kW' },
                  { kw: 50, label: 'DC 50 kW' },
                  { kw: 7.4, label: 'AC 7.4 kW' }
                ].map((sp) => (
                  <button
                    key={sp.kw}
                    onClick={() => setSelectedChargerKw(sp.kw)}
                    className={`min-h-[40px] py-2 px-2 rounded-xl text-xs font-extrabold border transition active:scale-95 ${
                      selectedChargerKw === sp.kw
                        ? 'bg-white text-slate-950 border-white shadow'
                        : 'bg-slate-900/90 text-slate-300 border-slate-800'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Step 3: Target Battery % */}
            <div className="space-y-1.5 text-xs">
              <span className="text-[11px] text-slate-400 font-semibold block">3. เป้าหมายระดับแบตเตอรี่:</span>
              <div className="grid grid-cols-3 gap-2">
                {[80, 90, 100].map((target) => (
                  <button
                    key={target}
                    onClick={() => setTargetChargePct(target)}
                    className={`min-h-[40px] py-2 px-2 rounded-xl text-xs font-extrabold border transition active:scale-95 ${
                      targetChargePct === target
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                        : 'bg-slate-900/90 text-slate-300 border-slate-800'
                    }`}
                  >
                    ชาร์จถึง {target}%
                  </button>
                ))}
              </div>
            </div>

            {/* Results Grid */}
            {pctToAdd > 0 ? (
              <>
                {/* Exact Finish-At Clock Strip */}
                <div className="p-3 rounded-2xl bg-cyan-950/35 border border-cyan-500/40 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-bold text-cyan-300">เวลาชาร์จเสร็จโดยประมาณ (Finish-At Clock):</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setStartMode('now')}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition ${
                          startMode === 'now'
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        เสียบตอนนี้
                      </button>
                      <button
                        type="button"
                        onClick={() => setStartMode('offpeak22')}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition ${
                          startMode === 'offpeak22'
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        เริ่ม 22:00 น. (Off-Peak)
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs sm:text-sm font-extrabold">
                    <span className="text-slate-300">
                      เริ่ม <b className="text-white font-mono">{finishClockInfo.startStr}</b> ({chargeTimeFormatted})
                    </span>
                    <span className="text-cyan-300 font-mono">
                      ครบ {targetChargePct}% เวลา {finishClockInfo.finishStr}
                      {finishClockInfo.isNextDay ? ' (พรุ่งนี้)' : ''}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">พลังงานที่เติม (+{pctToAdd}%)</span>
                    <span className="text-base sm:text-lg font-extrabold text-white font-mono">+{kwhToAdd} kWh</span>
                    <span className="text-[10px] text-emerald-400 font-bold block mt-0.5">{chargeTimeFormatted}</span>
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800">
                    <span className="text-[10px] text-amber-300 block">อัตรา On-Peak</span>
                    <span className="text-base sm:text-lg font-extrabold text-white font-mono">{onPeakCostBaht} บาท</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">09:00 - 22:00 น.</span>
                  </div>

                  <div className="p-3 rounded-2xl bg-emerald-950/50 border border-emerald-500/40">
                    <span className="text-[10px] text-emerald-300 font-bold block">อัตรา Off-Peak</span>
                    <span className="text-base sm:text-lg font-extrabold text-emerald-300 font-mono">{offPeakCostBaht} บาท</span>
                    <span className="text-[10px] text-emerald-400 font-extrabold block mt-0.5">ประหยัด {savingsBaht} บาท</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => handleStartTimer(chargeMinutes)}
                    className="min-h-[44px] py-2.5 px-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow active:scale-95 transition"
                  >
                    <Timer size={15} className="stroke-[2.4]" />
                    <span>เริ่มจับเวลาชาร์จ ({chargeMinutes} นาที)</span>
                  </button>

                  <button
                    onClick={() => {
                      handleAddChargeLog(
                        kwhToAdd,
                        isOffPeakNow ? offPeakCostBaht : onPeakCostBaht,
                        selectedTariff === 'home' ? 'ไฟบ้านมิเตอร์ TOU' : logBrandInput,
                        isOffPeakNow ? `Off-Peak (${offPeakRate} บาท)` : `On-Peak (${onPeakRate} บาท)`
                      );
                      setActiveSubMenu('log');
                    }}
                    className="min-h-[44px] py-2.5 px-3 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-extrabold text-xs flex items-center justify-center gap-2 active:scale-95 transition"
                  >
                    <PlusCircle size={15} />
                    <span>บันทึกยอดนี้ลงสมุดค่าไฟ ({isOffPeakNow ? offPeakCostBaht : onPeakCostBaht} บาท)</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 text-center text-xs text-emerald-300 font-semibold">
                ระดับแบตเตอรี่ปัจจุบัน ({batteryPct}%) สูงกว่าหรือเท่ากับเป้าหมาย ({targetChargePct}%) แล้ว
              </div>
            )}
          </div>

          {/* Card 2: Smart Charging Countdown Timer & Idle Fee Protection */}
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#161a2b] to-[#0c101b] border border-slate-800 space-y-3.5 shadow-lg">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Timer size={17} className="text-amber-400" />
                  <span>นาฬิกาจับเวลาชาร์จ (ป้องกันค่าปรับจอดแช่ Idle Fee)</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  นับเวลาต่อเนื่องลอยอยู่ทุกหน้าจอแม้สลับไปดูแผนที่ พร้อมเสียงพูดเตือนเมื่อเหลือ 5 นาที และเมื่อชาร์จเต็ม
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold whitespace-nowrap">
                กันค่าปรับ 1-2 บ./นาที
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-center sm:text-left">
                <span className="text-[11px] text-slate-400 block">
                  {timerRunning ? 'กำลังนับถอยหลังเวลาชาร์จ' : 'เวลาตั้งเตือนถอดสายชาร์จ'}
                </span>
                <div className="text-3xl sm:text-4xl font-extrabold font-mono text-amber-400 tracking-wider mt-0.5">
                  {String(Math.floor(timerRemainingSec / 60)).padStart(2, '0')}:
                  {String(timerRemainingSec % 60).padStart(2, '0')}
                  <span className="text-xs text-slate-400 font-sans ml-2">นาที</span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5 w-full sm:w-auto">
                {[15, 25, 30, 45].map((mins) => (
                  <button
                    key={mins}
                    onClick={() => handleStartTimer(mins)}
                    className="py-2 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 active:scale-95 transition whitespace-nowrap"
                  >
                    {mins} นาที
                  </button>
                ))}
              </div>
            </div>

            {timerStatusBanner && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center gap-2">
                <BellRing size={15} className="text-amber-400 flex-shrink-0" />
                <span>{timerStatusBanner}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {!timerRunning ? (
                <button
                  onClick={() => handleStartTimer(chargeMinutes || 25)}
                  className="min-h-[44px] py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
                >
                  <Play size={14} className="fill-slate-950" />
                  <span>เริ่มจับเวลา ({chargeMinutes || 25} นาที)</span>
                </button>
              ) : (
                <button
                  onClick={handleStopTimer}
                  className="min-h-[44px] py-2.5 px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
                >
                  <Square size={14} className="fill-white" />
                  <span>หยุดจับเวลา</span>
                </button>
              )}

              <button
                onClick={handleTestVoiceIdleAlert}
                className="min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <BellRing size={14} className="text-amber-400" />
                <span>ทดสอบเสียงเตือน</span>
              </button>
            </div>
          </div>

          {/* Card 3: Home TOU Meter & Wallbox ROI Calculator + JAECOO 5 EV 22:00 Scheduled Charging Guide */}
          {(() => {
            const monthlyKwh = Math.max(10, Math.round(roiMonthlyKm / 6.0));
            const touMonthly = Math.round(monthlyKwh * 2.63);
            const normalHomeMonthly = Math.round(monthlyKwh * 4.42);
            const publicDcMonthly = Math.round(monthlyKwh * 6.5);
            const saveYearVsNormal = Math.max(0, (normalHomeMonthly - touMonthly) * 12);
            const saveYearVsDc = Math.max(0, (publicDcMonthly - touMonthly) * 12);
            const paybackVsDcMonths =
              roiInstallCost > 0 ? Math.ceil(roiInstallCost / Math.max(1, publicDcMonthly - touMonthly)) : 0;
            const paybackVsNormalMonths =
              roiInstallCost > 0 ? Math.ceil(roiInstallCost / Math.max(1, normalHomeMonthly - touMonthly)) : 0;

            return (
              <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#0f2130] via-[#0c1724] to-[#0a101a] border border-cyan-500/35 space-y-3.5 shadow-xl">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <Home size={16} className="text-cyan-400" />
                      <span>คำนวณคุ้มทุนมิเตอร์ TOU / Wallbox ที่บ้าน</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      เทียบค่าไฟบ้าน TOU (2.63 บ.) vs ไฟบ้านปกติ (4.42 บ.) vs ตู้นอกบ้าน (6.50 บ.)
                    </p>
                  </div>
                  <span className="px-2 py-1 rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-[10px] font-mono font-extrabold whitespace-nowrap">
                    ~{monthlyKwh} kWh/ด.
                  </span>
                </div>

                {/* Monthly Driving Distance Selector */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-semibold">1. ระยะทางขับ JAECOO 5 EV ต่อเดือน:</span>
                    <span className="font-mono font-extrabold text-emerald-400">
                      {roiMonthlyKm.toLocaleString()} กม./เดือน
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                    {[800, 1500, 2500, 4000].map((km) => (
                      <button
                        key={km}
                        type="button"
                        onClick={() => setRoiMonthlyKm(km)}
                        className={`py-1.5 rounded-xl font-extrabold border transition active:scale-95 ${
                          roiMonthlyKm === km
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-900 text-slate-300 border-slate-800'
                        }`}
                      >
                        {km.toLocaleString()} กม.
                      </button>
                    ))}
                  </div>
                </div>

                {/* Installation Budget Selector */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-semibold">2. งบขอมิเตอร์ TOU + ติดตั้ง Wallbox:</span>
                    <span className="font-mono font-extrabold text-cyan-300">
                      {roiInstallCost === 0 ? 'มีแล้ว (0 บ.)' : `${roiInstallCost.toLocaleString()} บาท`}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                    {[
                      { val: 0, label: 'มีแล้ว' },
                      { val: 15000, label: '15,000 บ.' },
                      { val: 25000, label: '25,000 บ.' },
                      { val: 35000, label: '35,000 บ.' }
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setRoiInstallCost(opt.val)}
                        className={`py-1.5 rounded-xl font-extrabold border transition active:scale-95 ${
                          roiInstallCost === opt.val
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-900 text-slate-300 border-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3-Tier Monthly Cost Comparison */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-2xl bg-emerald-950/55 border border-emerald-500/45">
                    <span className="text-[10px] text-emerald-300 font-bold block">บ้าน TOU (22:00+)</span>
                    <span className="text-base font-extrabold text-emerald-300 font-mono">
                      {touMonthly.toLocaleString()} บ.
                    </span>
                    <span className="text-[10px] text-emerald-400 block">ต่อเดือน (คุ้มสุด)</span>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">ไฟบ้านปกติ</span>
                    <span className="text-base font-extrabold text-white font-mono">
                      {normalHomeMonthly.toLocaleString()} บ.
                    </span>
                    <span className="text-[10px] text-amber-300 block">แพงกว่า {saveYearVsNormal.toLocaleString()}/ปี</span>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-slate-950/90 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">ชาร์จตู้นอกบ้าน</span>
                    <span className="text-base font-extrabold text-rose-300 font-mono">
                      {publicDcMonthly.toLocaleString()} บ.
                    </span>
                    <span className="text-[10px] text-rose-400 block">แพงกว่า {saveYearVsDc.toLocaleString()}/ปี</span>
                  </div>
                </div>

                {/* Payback Summary Strip */}
                <div className="p-3 rounded-2xl bg-slate-950/85 border border-slate-800 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">ประหยัดเมื่อเทียบกับชาร์จตู้นอกบ้าน:</span>
                    <span className="font-mono font-extrabold text-emerald-400">
                      +{saveYearVsDc.toLocaleString()} บาท/ปี
                    </span>
                  </div>
                  {roiInstallCost > 0 && (
                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/80">
                      <span className="text-slate-400">ระยะคืนทุนค่าติดตั้ง ({roiInstallCost.toLocaleString()} บ.):</span>
                      <span className="font-extrabold text-cyan-300">
                        ~{paybackVsDcMonths} เดือน (เทียบตู้นอก) / ~{paybackVsNormalMonths} เดือน (เทียบไฟบ้าน)
                      </span>
                    </div>
                  )}
                </div>

                {/* Collapsible JAECOO 5 EV 22:00 Scheduled Charging Guide */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowScheduleGuide(!showScheduleGuide)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-extrabold text-xs flex items-center justify-between transition"
                  >
                    <span>ไกด์ตั้งเวลาชาร์จ Off-Peak 22:00 น. บนจอกลาง JAECOO 5 EV</span>
                    <span>{showScheduleGuide ? 'ซ่อน' : 'ดูขั้นตอน'}</span>
                  </button>

                  {showScheduleGuide && (
                    <ol className="mt-2 p-3 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1.5 text-[11px] text-slate-300 list-decimal list-inside leading-relaxed animate-fade-in">
                      <li>
                        แตะเมนู <b className="text-white">ตั้งค่ารถ (Vehicle) -&gt; พลังงาน (Energy / Charging)</b> บนหน้าจอกลาง JAECOO 5 EV
                      </li>
                      <li>
                        เปิดสวิตช์ <b className="text-emerald-300">ตั้งเวลาชาร์จล่วงหน้า (Scheduled Charging)</b> แล้วเลือกทำซ้ำทุกวัน
                      </li>
                      <li>
                        ตั้งเวลาเริ่ม <b className="text-cyan-300 font-mono">22:05 น.</b> และหยุด <b className="text-cyan-300 font-mono">08:55 น.</b> (เผื่อเวลาคลาดเคลื่อนมิเตอร์ กฟน./กฟภ. 5 นาที เพื่อได้เรท 2.63 บ. ชัวร์ 100%)
                      </li>
                      <li>
                        กลับถึงบ้านเสียบสาย Wallbox ทิ้งไว้ได้เลย รถจะเข้าโหมดรอและเริ่มดูดไฟอัตโนมัติตอน 22:05 น. ส่วนวันเสาร์-อาทิตย์ และวันหยุดราชการชาร์จได้เรท Off-Peak ทั้งวันครับ
                      </li>
                    </ol>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* SUB-MENU 2: Monthly Expense Log & Gasoline Comparison */}
      {activeSubMenu === 'log' && (
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#102229] via-[#0d1922] to-[#0a1118] border border-slate-800 space-y-4 shadow-xl animate-fade-in">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                <BookOpen size={18} className="text-emerald-400" />
                <span>สมุดบันทึกค่าไฟและเปรียบเทียบค่าน้ำมัน</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                คำนวณความประหยัดเทียบกับรถยนต์น้ำมัน SUV ขนาดเดียวกัน (3.00 บาท/กม.)
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1 whitespace-nowrap">
              <TrendingDown size={12} />
              <span>เฉลี่ย {avgBahtPerKm} บ./กม.</span>
            </span>
          </div>

          {/* Monthly JAECOO 5 EV Savings & CO2 Report Card + 1-Tap Share to LINE */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/75 via-[#0c1d28] to-slate-950 border border-emerald-500/45 space-y-3 shadow-lg">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold text-emerald-400 uppercase tracking-wider block">
                  EV ECO REPORT • {currentMonthLabel}
                </span>
                <h4 className="text-sm font-extrabold text-white mt-0.5">
                  รายงานความคุ้มค่า {car?.model || 'JAECOO 5 EV'}
                </h4>
              </div>
              <span className="px-2 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1 whitespace-nowrap">
                <Leaf size={12} />
                <span>ลด CO2 {co2SavedKg} กก.</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-slate-950/85 border border-slate-800">
                <span className="text-[10px] text-slate-400 block">ระยะทางวิ่งจริง</span>
                <span className="text-sm font-extrabold text-white font-mono">
                  {totalDrivenKmFromLogs.toLocaleString()} กม.
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/85 border border-slate-800">
                <span className="text-[10px] text-slate-400 block">ต้นทุนค่าไฟจริง</span>
                <span className="text-sm font-extrabold text-cyan-300 font-mono">{avgBahtPerKm} บ./กม.</span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40">
                <span className="text-[10px] text-emerald-300 block">ประหยัดค่าน้ำมัน</span>
                <span className="text-sm font-extrabold text-emerald-300 font-mono">
                  +{totalSavedVsGasBaht.toLocaleString()} บ.
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-teal-950/50 border border-teal-500/40">
                <span className="text-[10px] text-teal-300 block">เทียบปลูกต้นไม้</span>
                <span className="text-sm font-extrabold text-teal-300 font-mono">{treesEquivalent} ต้น</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleShareMonthlyReport}
              className="w-full min-h-[42px] py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow active:scale-95 transition"
            >
              <Share2 size={14} className="stroke-[2.4]" />
              <span>แชร์รายงานความคุ้มค่าเข้า LINE / โซเชียล</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">ค่าไฟสะสม ({chargeLogs.length} ครั้ง)</span>
              <span className="text-base sm:text-lg font-extrabold text-white font-mono">
                {totalLoggedBaht.toLocaleString()} บ.
              </span>
              <span className="text-[10px] text-emerald-400 font-bold block mt-0.5">รวม {totalLoggedKwh} kWh</span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">เทียบค่าน้ำมัน SUV</span>
              <span className="text-base sm:text-lg font-extrabold text-rose-300 font-mono line-through">
                {equivalentGasolineBaht.toLocaleString()} บ.
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">ระยะทาง {totalDrivenKmFromLogs} กม.</span>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-950/60 border border-emerald-500/40">
              <span className="text-[10px] text-emerald-300 font-bold block">ประหยัดเงินสุทธิ</span>
              <span className="text-base sm:text-lg font-extrabold text-emerald-300 font-mono">
                +{totalSavedVsGasBaht.toLocaleString()} บ.
              </span>
              <span className="text-[10px] text-emerald-400 font-extrabold block mt-0.5">ประหยัดกว่า 4 เท่า</span>
            </div>
          </div>

          {/* Visual EV vs Gasoline Bar Comparison & Network Breakdown Chart */}
          <div className="p-3.5 rounded-2xl bg-slate-950/85 border border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-white flex items-center gap-1.5">
                <BarChart3 size={14} className="text-emerald-400" />
                <span>กราฟเปรียบเทียบค่าไฟ EV vs ค่าน้ำมัน SUV</span>
              </span>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-2.5 py-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-[11px] font-extrabold flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
              >
                <Download size={12} />
                <span>ส่งออก Excel (CSV)</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-emerald-300 font-bold">ค่าไฟ JAECOO 5 EV จริง</span>
                  <span className="font-mono font-extrabold text-emerald-400">{totalLoggedBaht.toLocaleString()} บาท</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                    style={{ width: `${evCostBarPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-rose-300 font-semibold">ค่าน้ำมันรถ SUV ระยะเท่ากัน</span>
                  <span className="font-mono font-bold text-rose-300">{equivalentGasolineBaht.toLocaleString()} บาท</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-rose-500/80 to-amber-500/80 w-full" />
                </div>
              </div>
            </div>

            {networkBreakdown.length > 0 && (
              <div className="pt-2.5 border-t border-slate-800/90 space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 block">สัดส่วนค่าไฟแยกตามเครือข่าย / ไฟบ้าน:</span>
                {networkBreakdown.slice(0, 4).map((net) => {
                  const pct = totalLoggedBaht > 0 ? Math.max(8, Math.round((net.baht / totalLoggedBaht) * 100)) : 50;
                  return (
                    <div key={net.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="text-slate-200 font-semibold truncate">
                          {net.label} ({net.count} ครั้ง • {net.kwh} kWh)
                        </span>
                        <span className="font-mono font-extrabold text-cyan-300 whitespace-nowrap">
                          {net.baht.toLocaleString()} บ. ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                        <div className="h-full rounded-full bg-cyan-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add Log Row */}
          <div className="flex items-center gap-2 bg-slate-950/80 p-2.5 rounded-2xl border border-slate-800 text-xs">
            <select
              value={logBrandInput}
              onChange={(e) => setLogBrandInput(e.target.value)}
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-emerald-400"
            >
              <option value="EV Station PluZ (ปตท.)">EV Station PluZ (ปตท.)</option>
              <option value="ไฟบ้านมิเตอร์ TOU (บางใหญ่)">ไฟบ้านมิเตอร์ TOU (บางใหญ่)</option>
              <option value="PEA VOLTA (กฟภ.)">PEA VOLTA (กฟภ.)</option>
              <option value="Altervim (โลตัส/แม็คโคร)">Altervim (โลตัส/แม็คโคร)</option>
              <option value="EleXA (กฟผ./PT)">EleXA (กฟผ./PT)</option>
              <option value="EA Anywhere">EA Anywhere</option>
              <option value="Shell Recharge">Shell Recharge</option>
              <option value="Evolt (เซ็นทรัล เวสต์เกต)">Evolt (เซ็นทรัล เวสต์เกต)</option>
            </select>
            <button
              onClick={() =>
                handleAddChargeLog(
                  kwhToAdd > 0 ? kwhToAdd : 33.5,
                  kwhToAdd > 0 ? (isOffPeakNow ? offPeakCostBaht : onPeakCostBaht) : 157,
                  logBrandInput
                )
              }
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs whitespace-nowrap active:scale-95 transition flex items-center gap-1"
            >
              <PlusCircle size={14} />
              <span>เพิ่มรายการ</span>
            </button>
          </div>

          {/* Log List */}
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {chargeLogs.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-2xl bg-slate-950/85 border border-slate-800/90 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{item.station}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {item.date} • {item.rateType} • <b className="text-emerald-300">+{item.kwh} kWh</b>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="font-mono font-extrabold text-emerald-400 text-sm">{item.costBaht} บาท</span>
                  <button
                    onClick={() => handleDeleteChargeLog(item.id)}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 transition"
                    title="ลบรายการนี้"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-MENU 3: Live 11-Network Electricity Price Comparison + EV Privilege Guide */}
      {activeSubMenu === 'promo' && (
        <div className="space-y-4 animate-fade-in">
          {/* Card 1: Live 11-Brand Charging Price Comparison Table */}
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#121f30] via-[#0e1726] to-[#0a101b] border border-slate-800 space-y-3.5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                  <Zap size={18} className="text-emerald-400" />
                  <span>ตารางเทียบค่าไฟ 11 ค่ายตามเวลาจริงตอนนี้</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  คำนวณค่าชาร์จรถ JAECOO 5 EV สำหรับปริมาณไฟ{' '}
                  <b className="text-emerald-400">+{kwhToAdd > 0 ? kwhToAdd : 33.5} kWh</b> (เรียงจากถูกที่สุด)
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-xl text-[10px] font-extrabold border whitespace-nowrap ${
                  isOffPeakNow
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                }`}
              >
                {isOffPeakNow ? 'เรทตอนนี้: Off-Peak' : 'เรทตอนนี้: On-Peak'}
              </span>
            </div>

            <div className="space-y-2">
              {[
                { name: 'ไฟบ้านมิเตอร์ TOU (กฟน./กฟภ.)', offPeak: 2.63, onPeak: 5.79, note: 'ประหยัดที่สุดเมื่อชาร์จหลัง 22:00 น.' },
                { name: 'MEA EV (การไฟฟ้านครหลวง)', offPeak: 4.5, onPeak: 7.5, note: 'ไม่ต้องจอง Walk-in ตลอด 24 ชม.' },
                { name: 'PEA VOLTA (การไฟฟ้าส่วนภูมิภาค)', offPeak: 4.5, onPeak: 7.6, note: 'Walk-in 100% ครอบคลุมทั่วประเทศ' },
                { name: 'Altervim (Lotus’s / Makro)', offPeak: 4.5, onPeak: 7.7, note: 'แวะซื้อของโลตัส/แม็คโครคุ้มมาก' },
                { name: 'EV Station PluZ (ปตท. OR)', offPeak: 4.7, onPeak: 7.7, note: 'สะสมแต้ม blueplus+ แลกส่วนลดได้' },
                { name: 'MG Super Charge (รับทุกค่าย)', offPeak: 6.5, onPeak: 7.5, note: 'เรทเดียวคงที่หรือตามศูนย์บริการ' },
                { name: 'GWM / ReverSharger', offPeak: 6.7, onPeak: 7.7, note: 'หัวชาร์จ DC 120-160 kW จ่ายไฟนิ่ง' },
                { name: 'EA Anywhere', offPeak: 6.9, onPeak: 7.9, note: 'จุดชาร์จในห้างและอาคารสำนักงาน' },
                { name: 'EleXA (กฟผ. / ปั๊ม PT)', offPeak: 7.5, onPeak: 7.9, note: 'Walk-in เสียบชาร์จได้ทันที สะสมแต้ม PT' },
                { name: 'Evolt (เซ็นทรัล / คอมมูนิตี้มอลล์)', offPeak: 7.5, onPeak: 8.5, note: 'เน้นจุดจอดรถใกล้ทางเข้าห้าง' },
                { name: 'Shell Recharge (HPC 180-360 kW)', offPeak: 8.5, onPeak: 9.5, note: 'กำลังไฟแรงพิเศษ ชาร์จไวสุดบนสายหลัก' }
              ]
                .map((brand) => {
                  const activeRate = isOffPeakNow ? brand.offPeak : brand.onPeak;
                  const refKwh = kwhToAdd > 0 ? kwhToAdd : 33.5;
                  const totalCost = Math.round(refKwh * activeRate);
                  return { ...brand, activeRate, totalCost };
                })
                .sort((a, b) => a.totalCost - b.totalCost)
                .map((item, idx) => (
                  <div
                    key={item.name}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-2 text-xs ${
                      idx === 0
                        ? 'bg-emerald-950/45 border-emerald-500/45'
                        : idx === 1
                        ? 'bg-cyan-950/35 border-cyan-500/35'
                        : 'bg-slate-950/85 border-slate-800/90'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-white flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                          #{idx + 1}
                        </span>
                        <span className="truncate">{item.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        เรทตอนนี้ <b className="text-emerald-300">{item.activeRate.toFixed(2)} บ./kWh</b> • {item.note}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="font-mono font-extrabold text-sm text-emerald-400 block">
                        ~{item.totalCost} บาท
                      </span>
                      <span className="text-[10px] text-slate-500 block">
                        Off {item.offPeak} / On {item.onPeak}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Card 2: Privileges & Promo Guide */}
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#191d2b] to-[#0c101a] border border-slate-800 space-y-3.5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                  <Award size={18} className="text-emerald-400" />
                  <span>สิทธิพิเศษและส่วนลดค่าชาร์จทุกเครือข่าย</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  วิธีใช้คะแนนสะสมและช่วงเวลาลดค่าไฟสำหรับผู้ใช้รถยนต์ไฟฟ้า
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                <div className="font-extrabold text-emerald-400 text-sm">EV Station PluZ (เครือปตท. OR)</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  ผูกบัตรสมาชิก <b>blueplus+ (Blue Card)</b> ในแอปพลิเคชัน ชาร์จครบทุก 20 บาท รับ 1 คะแนน และใช้{' '}
                  <b>100 คะแนน แลกส่วนลดค่าชาร์จ 20 บาท</b> ได้ทันที
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                <div className="font-extrabold text-amber-400 text-sm">EleXA (กฟผ. และสถานีบริการ PT)</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  ผูกบัตร <b>PT Max Card</b> สะสมแต้มทุกหน่วย kWh เพื่อแลกคูปองส่วนลดค่าชาร์จไฟ และรับสิทธิ์ส่วนลดเครื่องดื่มร้านกาแฟพันธุ์ไทย
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                <div className="font-extrabold text-cyan-400 text-sm">PEA VOLTA / Altervim / MEA EV (เรท Off-Peak)</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  เข้าชาร์จในช่วงเวลา <b>Off-Peak (หลัง 22:00 - 09:00 น. หรือวันเสาร์-อาทิตย์ และวันหยุดนักขัตฤกษ์ทั้งวัน)</b>{' '}
                  อัตราค่าไฟลดลงจาก ~7.70 บาท เหลือเพียง <b>4.50 - 4.70 บาท/หน่วย (ประหยัดเกือบ 40%)</b>
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                <div className="font-extrabold text-purple-400 text-sm">สิทธิพิเศษบัตรเครดิตหมวด EV Charging</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  ชำระค่าชาร์จผ่านบัตรเครดิตที่ร่วมรายการหมวดสถานีชาร์จรถยนต์ไฟฟ้า รับเครดิตเงินคืน (Cashback) ตั้งแต่ <b>5% - 10%</b>
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

