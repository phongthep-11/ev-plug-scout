import React, { useState } from 'react';
import { PhoneCall, ShieldAlert, Search, Clock, MessageSquare, Volume2, WifiOff } from 'lucide-react';
import { THAILAND_EV_HOTLINES } from '../utils/stationStatus';
import { speechService } from '../services/speechService';
import { soundEffects } from '../services/soundEffects';

export function ChargerSupportSpeedDial() {
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'charger' | 'roadside'
  const [query, setQuery] = useState('');

  const filtered = THAILAND_EV_HOTLINES.filter((item) => {
    if (filterMode !== 'all' && item.category !== filterMode) return false;
    if (query.trim()) {
      const q = query.toLowerCase().trim();
      const hay = `${item.name} ${item.displayPhone} ${item.lineOa || ''} ${item.tip || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleReadUnlockGuide = () => {
    speechService.unlockAudio();
    soundEffects.playListening();
    speechService.speak(
      'หากดึงสายชาร์จ CCS2 ไม่ออกครับพี่นิค ขั้นแรกกดหยุดชาร์จในแอปค่ายหรือจอกลางรถ ขั้นสองกดปุ่มปลดล็อกบนกุญแจรีโมทซ้ำ 2 ครั้งติดกันแล้วรอ 3 วินาที ขั้นสามดันหัวชาร์จเข้าเล็กน้อยแล้วดึงออกตรงๆ หากตู้ยังค้างให้กดปุ่มโทรหาคอลเซ็นเตอร์ค่ายด้านล่างได้เลยครับ'
    );
  };

  const chargerCount = THAILAND_EV_HOTLINES.filter((h) => h.category === 'charger').length;
  const roadsideCount = THAILAND_EV_HOTLINES.filter((h) => h.category === 'roadside').length;

  return (
    <div className="p-4 rounded-3xl bg-gradient-to-br from-[#1f1324] via-[#131122] to-[#0b0e18] border border-rose-500/45 space-y-3 shadow-xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
            <PhoneCall size={17} className="text-rose-400 flex-shrink-0" />
            <span>ศูนย์รวมเบอร์โทรแก้ตู้ค้างทุกค่าย (1-Tap Speed Dial)</span>
          </h3>
          <p className="text-[11px] text-slate-300 mt-0.5">
            เบอร์คอลเซ็นเตอร์ทางการที่ตรวจสอบแล้ว กดปุ่มโทรออกทันทีเมื่อสายชาร์จล็อก ตู้ค้าง หรือเรียกรถสไลด์
          </p>
        </div>
        <span className="px-2 py-1 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-extrabold flex items-center gap-1 whitespace-nowrap flex-shrink-0">
          <WifiOff size={11} />
          <span>ออฟไลน์ได้</span>
        </span>
      </div>

      {/* Quick Panic Relief Banner + Voice Readout */}
      <div className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="text-[11px] text-slate-300 leading-relaxed">
          <b className="text-emerald-400">ทริคปลดล็อกสาย JAECOO 5 EV ก่อนโทร:</b> กดหยุดชาร์จในแอป/จอกลาง แล้วกดปุ่ม{' '}
          <b className="text-white">"ปลดล็อกประตู"</b> บนรีโมทซ้ำ 2 ครั้งติดกัน รอ 3 วิ แล้วดันหัวเข้าเล็กน้อยก่อนดึงออก
        </div>
        <button
          type="button"
          onClick={handleReadUnlockGuide}
          className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-300 text-[11px] font-extrabold flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap flex-shrink-0"
        >
          <Volume2 size={13} />
          <span>ให้ AI อ่านขั้นตอน</span>
        </button>
      </div>

      {/* Filter Tabs + Quick Search */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="grid grid-cols-3 gap-1.5 text-[11px] sm:w-auto flex-shrink-0">
          {[
            { id: 'all', label: `ทั้งหมด (${THAILAND_EV_HOTLINES.length})` },
            { id: 'charger', label: `ตู้ชาร์จ (${chargerCount})` },
            { id: 'roadside', label: `รถเสีย/เหตุด่วน (${roadsideCount})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`py-1.5 px-2 rounded-xl font-extrabold border transition active:scale-95 whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-rose-500 text-white border-rose-400'
                  : 'bg-slate-950 text-slate-300 border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search size={13} className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาชื่อค่าย เช่น PluZ, PEA, EleXA, Altervim..."
            className="w-full bg-slate-950/90 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-rose-400"
          />
        </div>
      </div>

      {/* 1-Tap Speed Dial Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {filtered.map((item) => {
          const isJaecoo = item.id === 'jaecoo';
          const isRoadside = item.category === 'roadside';
          return (
            <a
              key={item.id}
              href={`tel:${item.phone}`}
              className={`p-3 rounded-2xl border flex items-start justify-between gap-2.5 transition active:scale-[0.98] ${
                isJaecoo
                  ? 'bg-emerald-950/55 border-emerald-500/60 text-white shadow-md'
                  : isRoadside
                  ? 'bg-amber-950/35 border-amber-500/45 text-amber-50'
                  : 'bg-slate-950/90 border-slate-800 hover:border-rose-500/45 text-slate-100'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs font-extrabold leading-snug flex items-center gap-1.5">
                  {isRoadside && <ShieldAlert size={13} className="text-amber-400 flex-shrink-0" />}
                  <span className="truncate">{item.name}</span>
                </div>
                <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">{item.tip}</p>
                <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-400">
                  <span className="inline-flex items-center gap-1 text-slate-300 font-semibold">
                    <Clock size={10} className="text-emerald-400" />
                    {item.hours}
                  </span>
                  {item.lineOa && (
                    <span className="inline-flex items-center gap-1 text-cyan-300 font-mono">
                      <MessageSquare size={10} />
                      {item.lineOa}
                    </span>
                  )}
                </div>
              </div>

              <span
                className={`px-2.5 py-2 rounded-xl font-mono text-xs font-extrabold flex items-center gap-1.5 flex-shrink-0 self-center ${
                  isJaecoo
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : isRoadside
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-rose-500/20 border border-rose-500/45 text-rose-200'
                }`}
              >
                <PhoneCall size={12} />
                <span>{item.displayPhone}</span>
              </span>
            </a>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <p className="text-center text-xs text-slate-400 py-4">ไม่พบค่ายที่ค้นหา ลองลบคำค้นหาเพื่อดูทั้งหมด</p>
      )}
    </div>
  );
}
