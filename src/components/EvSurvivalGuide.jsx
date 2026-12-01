import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Volume2,
  PhoneCall,
  AlertTriangle,
  Zap,
  RotateCcw,
  BatteryCharging,
  CloudRain,
  KeyRound,
  ShieldAlert,
  WifiOff
} from 'lucide-react';
import { speechService } from '../services/speechService';
import { soundEffects } from '../services/soundEffects';

const SURVIVAL_TOPICS = [
  {
    id: 'stuck-ccs2',
    category: 'charge',
    title: 'ดึงหัวชาร์จ CCS2 ไม่ออก / ตู้ชาร์จค้าง',
    quickSummary: 'กดหยุดชาร์จ -> กด "ปลดล็อกรถ" บนรีโมทซ้ำ 2 ครั้งติดกัน -> ดันหัวเข้าเล็กน้อยแล้วดึงออก',
    icon: Zap,
    accent: 'emerald',
    steps: [
      'กดสั่ง "หยุดชาร์จ (Stop Charging)" ในแอปค่ายชาร์จ หรือบนหน้าจอกลางของรถก่อน หากตู้ค้างสนิทให้กดปุ่ม Emergency Stop (ปุ่มแดง) ที่ตัวตู้ชาร์จ',
      'กดปุ่ม "ปลดล็อกประตู (Unlock)" บนกุญแจรีโมทซ้ำ 2 ครั้งติดกัน แล้วรอประมาณ 3 วินาทีเพื่อให้กลอนไฟฟ้าที่เบ้าชาร์จคลายตัว',
      'จับด้ามหัวจ่ายดันเข้าหาตัวรถเล็กน้อยเพื่อลดแรงขัดที่สลัก แล้วดึงออกตรงๆ อย่างนุ่มนวล',
      'กรณีไฟตู้ดับหรือกลอนไฟฟ้าไม่คลาย: เปิดฝากระโปรงหน้าหรือช่องเปิดฉุกเฉินบริเวณซุ้มใกล้พอร์ตชาร์จ ดึง "สายสลิงปลดล็อกฉุกเฉิน (Manual Release)" เบาๆ พร้อมดึงหัวชาร์จออก'
    ],
    dontDo: 'ห้ามใช้แรงกระชากแรงๆ หรือใช้ไขควงงัดสลักหัวจ่าย CCS2 เด็ดขาด เพราะอาจทำให้เข็มสื่อสารไฟฟ้าแรงสูงเสียหาย',
    speechText:
      'วิธีปลดล็อกหัวชาร์จ CCS2 กรณีดึงไม่ออกครับพี่นิค ข้อหนึ่ง กดหยุดชาร์จในแอปหรือที่จอกลางรถก่อน ข้อสอง กดปุ่มปลดล็อกบนกุญแจรีโมทซ้ำ 2 ครั้งติดกัน รอ 3 วินาที ข้อสาม ดันหัวชาร์จเข้าเล็กน้อยแล้วดึงออกตรงๆ หากยังไม่หลุดให้ดึงสายสลิงปลดล็อกฉุกเฉินใกล้เบ้าชาร์จ ห้ามงัดหรือกระชากแรงนะครับ'
  },
  {
    id: 'screen-freeze',
    category: 'car',
    title: 'จอกลางค้าง / แฮงก์ / CarPlay-Android Auto หลุด',
    quickSummary: 'จอดเกียร์ P -> กดปุ่ม Power/Mute ค้าง 10-15 วินาที เพื่อรีบูตจอใหม่ (ไม่กระทบการขับขี่)',
    icon: RotateCcw,
    accent: 'cyan',
    steps: [
      'เข้าเกียร์ P ในที่ปลอดภัย (การรีเซ็ตจอกลางไม่ส่งผลต่อระบบขับเคลื่อนหรือเบรกของรถ)',
      'กดปุ่มเปิด/ปิดเสียง (Power / Mute) หรือปุ่มรีเซ็ตระบบบันเทิงบนคอนโซลกลาง/พวงมาลัยค้างไว้ประมาณ 10-15 วินาที จนหน้าจอดับแล้วขึ้นโลโก้ JAECOO รีบูตใหม่',
      'กรณีจอยังไม่ตอบสนอง: กดปิดระบบรถ (Power Off) ลงจากรถ ล็อกประตูด้วยรีโมทแล้วเดินห่างรถประมาณ 5 เมตร รอ 5-10 นาทีให้กล่อง ECU หลับ (Sleep Mode) แล้วค่อยกลับมาปลดล็อกเปิดรถใหม่'
    ],
    dontDo: 'ห้ามพยายามถอดขั้วแบตเตอรี่ 12V เองโดยไม่จำเป็น หากรีเซ็ตด้วยวิธี Sleep Mode แล้วยังไม่หายให้โทรศูนย์ JAECOO',
    speechText:
      'วิธีรีเซ็ตจอกลางค้างครับพี่นิค ให้จอดรถในที่ปลอดภัย กดปุ่มเปิดปิดเสียงหรือปุ่มรีเซ็ตค้างไว้ 10 ถึง 15 วินาทีจนจอดับแล้วเปิดใหม่ หากยังไม่หายให้ดับรถ ล็อกประตู เดินห่างตัวรถ 5 เมตร รอ 5 ถึง 10 นาทีแล้วค่อยกลับมาสตาร์ทใหม่ครับ'
  },
  {
    id: 'dead-12v',
    category: 'car',
    title: 'แบตลูกเล็ก 12V อ่อน / รถเปิดไม่ติด / ไม่ขึ้น READY',
    quickSummary: 'ใช้ลูกกุญแจเหล็กไขประตู -> เปิดฝากระโปรงหน้า -> จั๊มป์แบต 12V ที่ขั้วบวก (+) และจุดกราวด์ (-)',
    icon: BatteryCharging,
    accent: 'amber',
    steps: [
      'ดึงลูกกุญแจเหล็กสำรองที่ซ่อนอยู่ในรีโมทออกมา ไขเปิดประตูฝั่งคนขับ แล้วดึงคันโยกเปิดฝากระโปรงหน้า',
      'เปิดฝาครอบพลาสติกห้องเครื่องด้านหน้าจะพบแบตเตอรี่ 12V คีบปากคีบเครื่องจั๊มป์สตาร์ทพกพา (12V Jump Starter) สีแดงเข้าขั้วบวก (+) ก่อน แล้วคีบสีดำเข้าจุดกราวด์โลหะตัวถัง (-)',
      'เปิดเครื่องจั๊มป์สตาร์ท เหยียบแป้นเบรกและเปิดระบบรถให้ขึ้นคำว่า "READY" ระบบแปลงไฟ DC-DC ของรถจะดึงไฟจากแบตใหญ่มาชาร์จแบต 12V ทันที',
      'ถอดสายคีบออก (ถอดสีดำก่อน แล้วค่อยถอดสีแดง) เปิดรถทิ้งไว้ 20-30 นาที แล้วนำเข้าตรวจสุขภาพแบต 12V ที่ศูนย์บริการ'
    ],
    dontDo: 'ห้ามนำรถ EV ไปพ่วงแบตช่วยสตาร์ทรถน้ำมันคันอื่น และห้ามแตะต้องสายไฟสีส้ม (ไฟฟ้าแรงสูง High Voltage) เด็ดขาด',
    speechText:
      'กรณีแบตลูกเล็ก 12 โวลต์อ่อนจนเปิดรถไม่ติดครับพี่นิค ให้ดึงลูกกุญแจเหล็กในรีโมทมาไขประตูแล้วเปิดฝากระโปรงหน้า คีบเครื่องจั๊มป์สตาร์ท 12 โวลต์เข้าขั้วบวกสีแดงก่อนแล้วค่อยคีบจุดกราวด์ตัวถัง จากนั้นเหยียบเบรกเปิดรถให้ขึ้น READY ห้ามยุ่งกับสายไฟสีส้มเด็ดขาดครับ'
  },
  {
    id: 'tow-neutral',
    category: 'road',
    title: 'วิธีใส่เกียร์ N และเรียกรถสไลด์ (ห้ามลากจูง!)',
    quickSummary: 'ต้องใช้ "รถสไลด์ยกลอยทั้ง 4 ล้อ" เท่านั้น ห้ามลากให้ล้อหมุนติดพื้นเด็ดขาด',
    icon: ShieldAlert,
    accent: 'rose',
    steps: [
      'เปิดไฟฉุกเฉินและตั้งป้ายสามเหลี่ยมสะท้อนแสง หากต้องยกรถให้แจ้งผู้ให้บริการว่า "รถไฟฟ้า EV ต้องใช้รถสไลด์ยกลอยทั้ง 4 ล้อ (Flatbed Truck)" เท่านั้น',
      'วิธีใส่เกียร์ N เพื่อเข็นขึ้นถาดสไลด์: เหยียบเบรก -> เปิดระบบรถ (ON) -> ดันคันเกียร์ไปตำแหน่ง N -> กดปลดเบรกมือไฟฟ้า (EPB) ลง',
      'หากเปิดประตูแล้วรถเด้งกลับเข้าเกียร์ P อัตโนมัติ ให้คาดเข็มขัดนิรภัยฝั่งคนขับทิ้งไว้ หรือเปิดโหมด Car Wash / Transport Mode บนจอกลางรถ',
      'แงะฝาปิดช่องหูลากที่กันชนหน้า แล้วขันเกลียวหูลากจูง (Tow Eye) จากชุดเครื่องมือท้ายรถให้แน่นสำหรับดึงขึ้นถาดสไลด์'
    ],
    dontDo: 'ห้ามลากจูงแบบให้ล้อขับเคลื่อนหมุนติดพื้นเด็ดขาด เพราะมอเตอร์จะปั่นกระแสไฟย้อนกลับทำให้อินเวอร์เตอร์ไหม้เสียหายหนัก',
    speechText:
      'ข้อสำคัญเมื่อรถเสียกลางทางครับพี่นิค รถไฟฟ้าต้องใช้รถสไลด์ยกลอยทั้ง 4 ล้อเท่านั้น ห้ามลากจูงให้ล้อหมุนติดพื้นเด็ดขาด การใส่เกียร์ว่างให้เหยียบเบรก เข้าเกียร์ N กดปลดเบรกมือไฟฟ้า และคาดเข็มขัดนิรภัยฝั่งคนขับค้างไว้ไม่ให้รถเด้งกลับเกียร์ P ครับ'
  },
  {
    id: 'flood-wading',
    category: 'road',
    title: 'ข้อควรระวังเมื่อต้องขับลุยน้ำท่วมรอระบาย',
    quickSummary: 'เลี่ยงน้ำลึกเกินครึ่งล้อ (~30 ซม.) -> ปิดแอร์ + ปิด Auto Hold -> ขับช้านิ่ง 5-10 กม./ชม.',
    icon: CloudRain,
    accent: 'cyan',
    steps: [
      'ประเมินระดับน้ำก่อนลุย: แม้แบตเตอรี่ LFP จะมีซีลกันน้ำระดับสูง (IP67/IP68) แต่ควรหลีกเลี่ยงน้ำลึกเกินครึ่งล้อ (~30 ซม. หรือระดับขอบประตู) เพื่อป้องกันน้ำเข้าพัดลมระบายความร้อนและกล่องฟิวส์ 12V',
      'ก่อนขับลุยให้ปิดแอร์ (A/C OFF) และปิดระบบ Auto Hold เพื่อคุมคันเร่งให้นิ่งที่สุด',
      'เดินคันเร่งช้าและสม่ำเสมอประมาณ 5-10 กม./ชม. ทิ้งระยะห่างจากคันหน้าเพื่อไม่ให้คลื่นน้ำซัดเข้าด้านหน้ารถ และหลีกเลี่ยงการหยุดจอดแช่น้ำนาน',
      'เมื่อพ้นจุดน้ำท่วม ให้แตะแป้นเบรกย้ำเบาๆ 2-3 ครั้งเพื่อไล่น้ำออกจากจานเบรกและผ้าเบรก'
    ],
    dontDo: 'ห้ามเสียบชาร์จ DC Fast Charge ทันทีหลังลุยน้ำท่วมลึกจนถึงใต้ท้องรถหรือช่องชาร์จ ควรจอดเช็กความแห้งของพอร์ตชาร์จก่อนเสมอ',
    speechText:
      'วิธีขับลุยน้ำท่วมรอระบายอย่างปลอดภัยครับพี่นิค หลีกเลี่ยงน้ำลึกเกินครึ่งล้อหรือประมาณ 30 เซนติเมตร ปิดแอร์และปิดออโต้โฮลด์ ขับช้านิ่งๆ 5 ถึง 10 กิโลเมตรต่อชั่วโมง ห้ามจอดแช่น้ำนาน เมื่อพ้นน้ำให้แตะเบรกย้ำเบาๆ ไล่น้ำ และยังไม่ควรเสียบชาร์จ DC ทันทีหากลุยน้ำลึกครับ'
  },
  {
    id: 'dead-keyfob',
    category: 'car',
    title: 'กุญแจรีโมทถ่านหมด / หน้าจอขึ้น "ไม่พบกุญแจ"',
    quickSummary: 'ไขประตูด้วยกุญแจเหล็ก -> วางรีโมทแนบจุดสัญลักษณ์กุญแจที่คอนโซลกลาง -> เหยียบเบรกสตาร์ทได้ทันที',
    icon: KeyRound,
    accent: 'emerald',
    steps: [
      'กดสลักด้านหลังรีโมทเพื่อดึง "ลูกกุญแจเหล็กสำรอง" ออกมา ไขเปิดประตูฝั่งคนขับ (อาจมีเสียงสัญญาณกันขโมยดังชั่วคราว เป็นอาการปกติ)',
      'นำตัวรีโมทไปวางแนบตรง "จุดอ่านชิปกุญแจสำรอง (มีรูปสัญลักษณ์กุญแจ/คลื่นสัญญาณ)" บริเวณช่องวางแก้วหรือถาดคอนโซลกลาง',
      'เหยียบแป้นเบรกให้สุด รถจะตรวจจับชิป Immobilizer ได้โดยไม่ต้องใช้ถ่านรีโมท สัญญาณกันขโมยจะหยุดและพร้อมเข้าเกียร์ขับไปซื้อถ่านกระดุม CR2032 เปลี่ยนใหม่ได้ทันที'
    ],
    dontDo: 'อย่าลืมเปลี่ยนถ่านรีโมท (CR2032) ทันทีเมื่อหน้าจอบนรถเริ่มเตือนแบตกุญแจอ่อน เพื่อความสะดวกในการใช้งานประจำวัน',
    speechText:
      'กรณีกุญแจรีโมทถ่านหมดครับพี่นิค ให้ดึงลูกกุญแจเหล็กสำรองในรีโมทมาไขประตูฝั่งคนขับ จากนั้นนำตัวรีโมทไปวางแนบตรงจุดรูปสัญลักษณ์กุญแจบริเวณคอนโซลกลาง แล้วเหยียบเบรกให้สุด รถจะปลดล็อกระบบและขับต่อได้ทันทีครับ'
  }
];

export function EvSurvivalGuide() {
  const [expandedId, setExpandedId] = useState('stuck-ccs2');
  const [filterCat, setFilterCat] = useState('all'); // 'all' | 'charge' | 'car' | 'road'

  const filteredTopics =
    filterCat === 'all' ? SURVIVAL_TOPICS : SURVIVAL_TOPICS.filter((t) => t.category === filterCat);

  const handleSpeakTopic = (topic) => {
    speechService.unlockAudio();
    soundEffects.playListening();
    speechService.speak(topic.speechText);
  };

  return (
    <div className="p-4 rounded-3xl bg-gradient-to-br from-[#121e32] via-[#0e1626] to-[#0a101b] border border-emerald-500/45 space-y-3 shadow-xl">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
            <BookOpen size={17} className="text-emerald-400 flex-shrink-0" />
            <span>คู่มือแก้ปัญหาเฉพาะหน้า JAECOO 5 EV</span>
          </h3>
          <p className="text-[11px] text-slate-300 mt-0.5">
            อ่านจบใน 5 วินาที พร้อมเสียง AI อ่านให้ฟัง เปิดดูได้แม้ไม่มีสัญญาณเน็ต
          </p>
        </div>

        <span className="px-2 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1 whitespace-nowrap flex-shrink-0">
          <WifiOff size={11} />
          <span>ออฟไลน์ 100%</span>
        </span>
      </div>

      {/* Category Filter Chips */}
      <div className="grid grid-cols-4 gap-1.5 text-[11px]">
        {[
          { id: 'all', label: `ทั้งหมด (${SURVIVAL_TOPICS.length})` },
          { id: 'charge', label: 'สายชาร์จ' },
          { id: 'car', label: 'จอ / แบต 12V' },
          { id: 'road', label: 'รถสไลด์ / น้ำ' }
        ].map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setFilterCat(cat.id);
              const first =
                cat.id === 'all'
                  ? SURVIVAL_TOPICS[0]
                  : SURVIVAL_TOPICS.find((t) => t.category === cat.id);
              if (first) setExpandedId(first.id);
            }}
            className={`py-1.5 px-1.5 rounded-xl font-extrabold border transition active:scale-95 truncate ${
              filterCat === cat.id
                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                : 'bg-slate-950 text-slate-300 border-slate-800'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Accordion Survival Cards */}
      <div className="space-y-2">
        {filteredTopics.map((topic) => {
          const Icon = topic.icon;
          const isOpen = expandedId === topic.id;
          const accentIcon =
            topic.accent === 'rose'
              ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
              : topic.accent === 'amber'
              ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
              : topic.accent === 'cyan'
              ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'
              : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40';

          return (
            <div
              key={topic.id}
              className={`rounded-2xl border overflow-hidden transition ${
                isOpen
                  ? 'bg-slate-950/95 border-emerald-500/50 shadow-md'
                  : 'bg-slate-950/75 border-slate-800 hover:border-slate-700'
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : topic.id)}
                className="w-full p-3 text-left flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-8 h-8 rounded-xl border flex items-center justify-center flex-shrink-0 ${accentIcon}`}>
                    <Icon size={15} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-white leading-snug">
                      {topic.title}
                    </div>
                    {!isOpen && (
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">{topic.quickSummary}</div>
                    )}
                  </div>
                </div>
                <span className="text-slate-400 flex-shrink-0">
                  {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </span>
              </button>

              {isOpen && (
                <div className="px-3 pb-3 pt-0.5 space-y-2.5 animate-fade-in">
                  {/* 5-Second Quick Action Banner */}
                  <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 font-bold leading-relaxed">
                    <span className="text-[10px] text-emerald-400 uppercase tracking-wider block mb-0.5">
                      สรุปทำทันทีใน 5 วินาที
                    </span>
                    {topic.quickSummary}
                  </div>

                  {/* Step-by-Step Checklist */}
                  <ol className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
                    {topic.steps.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-emerald-400 font-mono font-extrabold text-[10px] flex items-center justify-center flex-shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>

                  {/* Important DO NOT Warning */}
                  <div className="p-2.5 rounded-xl bg-rose-950/45 border border-rose-500/45 text-[11px] text-rose-200 flex items-start gap-2 leading-relaxed">
                    <AlertTriangle size={14} className="text-rose-400 flex-shrink-0 mt-0.5" />
                    <span>
                      <b className="text-rose-300">ข้อควรระวัง / ห้ามทำ: </b>
                      {topic.dontDo}
                    </span>
                  </div>

                  {/* Hands-Free Voice Readout + Direct JAECOO Roadside Call */}
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleSpeakTopic(topic)}
                      className="py-2 px-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-300 font-extrabold text-[11px] flex items-center justify-center gap-1.5 active:scale-95 transition"
                    >
                      <Volume2 size={13} />
                      <span>ให้ AI อ่านให้ฟัง</span>
                    </button>

                    <a
                      href="tel:020208888"
                      className="py-2 px-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5 active:scale-95 transition text-center"
                    >
                      <PhoneCall size={13} />
                      <span>โทร JAECOO 24 ชม.</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
