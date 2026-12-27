// Speech Synthesis (Text-to-Speech) & Speech Recognition Service
import {
  getStationAccessInfo,
  isThailandOffPeakNow,
  getStationCcs2Status,
  buildAiCoPilotCcs2Message
} from '../utils/stationStatus';

class SpeechService {
  constructor() {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.isSpeaking = false;
    this.recognition = null;
    this.audioEl = null;
    this.audioQueue = [];
    this.speakSeq = 0;
    this._activeUtterance = null;
    this.cachedVoices = [];
    if (this.synth) {
      try {
        this.cachedVoices = this.synth.getVoices() || [];
        this.synth.onvoiceschanged = () => {
          this.cachedVoices = this.synth.getVoices() || [];
        };
      } catch {}
    }
    this.initRecognition();
  }

  initRecognition() {
    if (typeof window === 'undefined') return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        this.recognition = new SpeechRecognition();
        this.recognition.lang = 'th-TH';
        this.recognition.continuous = false;
        this.recognition.interimResults = false;
      } catch (err) {
        console.warn('SpeechRecognition initialization error:', err);
      }
    }
  }

  isAndroidWebViewEnv() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /;\s*wv\)/i.test(ua) || (Boolean(window?.Capacitor) && /android/i.test(ua));
  }

  isNativeTtsReady() {
    return (
      typeof window !== 'undefined' &&
      Boolean(window.AndroidNativeTTS) &&
      typeof window.AndroidNativeTTS.speak === 'function' &&
      (typeof window.AndroidNativeTTS.isReady !== 'function' || window.AndroidNativeTTS.isReady())
    );
  }

  // Prime HTML5 Audio element ONLY when Native Android TTS bridge is NOT active!
  // Playing HTML5 <audio> inside Android WebView triggers Chromium permanent AUDIOFOCUS_GAIN,
  // which hard-pauses Spotify / YouTube Music on Android Auto and prevents auto-resume.
  unlockAudio() {
    if (typeof window === 'undefined') return;
    if (this.isNativeTtsReady() || Boolean(window.AndroidNativeTTS)) return;
    if (!this.audioEl) {
      const a = new Audio();
      a.preload = 'auto';
      a.volume = 1.0;
      this.audioEl = a;
    }
    try {
      // Short silent WAV data URI primes media playback gesture lock cleanly in web browsers
      this.audioEl.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      const p = this.audioEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }

  splitIntoSpeechChunks(text, maxLen = 155) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    if (clean.length <= maxLen) return [clean];
    const parts = clean.split(/(?<=[.!?]|\s+)/);
    const chunks = [];
    let buf = '';
    for (const part of parts) {
      if ((buf + part).length > maxLen && buf.trim()) {
        chunks.push(buf.trim());
        buf = part;
      } else {
        buf += part;
      }
    }
    if (buf.trim()) chunks.push(buf.trim());
    return chunks;
  }

  speakWithAudioStream(text, seqId, onStart, onEnd) {
    if (typeof window === 'undefined') {
      if (onEnd) onEnd();
      return;
    }
    const chunks = this.splitIntoSpeechChunks(text, 155);
    if (chunks.length === 0) {
      if (onEnd) onEnd();
      return;
    }

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.volume = 1.0;
    }

    let idx = 0;
    let started = false;

    const finish = () => {
      if (this.speakSeq !== seqId) return;
      this.isSpeaking = false;
      try {
        if (this.audioEl) {
          this.audioEl.pause();
          this.audioEl.removeAttribute('src');
          this.audioEl.load();
        }
      } catch {}
      if (onEnd) onEnd();
    };

    const playNext = () => {
      if (this.speakSeq !== seqId) return;
      if (idx >= chunks.length) {
        finish();
        return;
      }
      const chunk = chunks[idx++];
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=th&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const audio = this.audioEl;
      audio.onplay = () => {
        if (this.speakSeq !== seqId) return;
        this.isSpeaking = true;
        if (!started) {
          started = true;
          if (onStart) onStart();
        }
      };
      audio.onended = () => {
        playNext();
      };
      audio.onerror = () => {
        finish();
      };
      audio.src = url;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          finish();
        });
      }
    };

    playNext();
  }

  getThaiVoice() {
    if (!this.synth) return null;
    const voices = this.synth.getVoices()?.length ? this.synth.getVoices() : this.cachedVoices;
    const thaiVoice = voices.find(
      (v) => v.lang.includes('th') || v.lang.includes('TH') || v.name.toLowerCase().includes('thai')
    );
    return thaiVoice || voices[0] || null;
  }

  speak(text, onStart, onEnd) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return;

    this.stop();
    const seqId = ++this.speakSeq;

    // Layer 1: Native Android TextToSpeech Bridge (MainActivity.java — works 100% offline & loud on S25 Ultra APK!)
    const nativeReady =
      typeof window !== 'undefined' &&
      window.AndroidNativeTTS &&
      typeof window.AndroidNativeTTS.speak === 'function' &&
      (typeof window.AndroidNativeTTS.isReady !== 'function' || window.AndroidNativeTTS.isReady());

    if (nativeReady) {
      try {
        this.isSpeaking = true;
        if (onStart) onStart();
        window.AndroidNativeTTS.speak(cleanText);
        const estMs = Math.min(12000, Math.max(2200, cleanText.length * 75));
        setTimeout(() => {
          if (this.speakSeq === seqId) {
            this.isSpeaking = false;
            if (onEnd) onEnd();
          }
        }, estMs);
        return;
      } catch (err) {
        console.warn('AndroidNativeTTS fallback:', err);
      }
    }

    // Layer 2: Android WebView (Capacitor OTA before APK reinstall) -> Play real Thai Google Voice MP3 directly
    if (this.isAndroidWebViewEnv() || !this.synth) {
      this.speakWithAudioStream(cleanText, seqId, onStart, onEnd);
      return;
    }

    // Layer 3: Browser SpeechSynthesis with 900ms silent-failure watchdog -> auto-fallback to Thai MP3 stream
    try {
      if (this.synth.paused) this.synth.resume();
    } catch {}

    let didStart = false;
    let fellBack = false;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    this._activeUtterance = utterance;
    utterance.lang = 'th-TH';
    utterance.rate = 1.04;
    utterance.pitch = 1.0;

    const voice = this.getThaiVoice();
    if (voice) {
      utterance.voice = voice;
    }

    const fallbackWatchdog = setTimeout(() => {
      if (!didStart && !fellBack && this.speakSeq === seqId) {
        fellBack = true;
        try {
          this.synth.cancel();
        } catch {}
        this.speakWithAudioStream(cleanText, seqId, onStart, onEnd);
      }
    }, 900);

    utterance.onstart = () => {
      didStart = true;
      clearTimeout(fallbackWatchdog);
      if (this.speakSeq !== seqId) return;
      this.isSpeaking = true;
      if (onStart) onStart();
    };

    utterance.onend = () => {
      clearTimeout(fallbackWatchdog);
      if (fellBack || this.speakSeq !== seqId) return;
      this.isSpeaking = false;
      this._activeUtterance = null;
      if (onEnd) onEnd();
    };

    utterance.onerror = () => {
      clearTimeout(fallbackWatchdog);
      if (!didStart && !fellBack && this.speakSeq === seqId) {
        fellBack = true;
        this.speakWithAudioStream(cleanText, seqId, onStart, onEnd);
        return;
      }
      this.isSpeaking = false;
      this._activeUtterance = null;
      if (onEnd) onEnd();
    };

    this.synth.speak(utterance);
  }

  stop() {
    this.speakSeq += 1;
    this.isSpeaking = false;
    if (typeof window !== 'undefined' && window.AndroidNativeTTS && typeof window.AndroidNativeTTS.stop === 'function') {
      try {
        window.AndroidNativeTTS.stop();
      } catch {}
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {}
    }
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch {}
    }
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
    }
  }

  listen({ onResult, onError, onStart, onEnd }) {
    if (!this.recognition) {
      if (onError) onError('เบราว์เซอร์ไม่รองรับ Speech Recognition หรือยังไม่อนุญาตไมโครโฟน');
      return;
    }

    this.recognition.onstart = () => {
      if (onStart) onStart();
    };

    this.recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      if (onResult) onResult(transcript);
    };

    this.recognition.onerror = (event) => {
      if (onError) onError(event.error || 'เกิดข้อผิดพลาดในการฟังเสียง');
    };

    this.recognition.onend = () => {
      if (onEnd) onEnd();
    };

    try {
      this.recognition.start();
    } catch (e) {
      console.warn('Recognition start failed:', e);
      if (onError) onError(e.message);
    }
  }

  generateAnswer(query, stations) {
    if (!Array.isArray(stations) || stations.length === 0) {
      return {
        text: 'ขณะนี้ยังไม่พบข้อมูลสถานีชาร์จในรายการ กรุณาแตะรีเฟรชหรือล้างตัวกรองแล้วลองถามใหม่อีกครั้งครับ',
        targetStation: null
      };
    }

    const q = (query || '').toLowerCase().trim();
    const nextStation = stations.find((s) => s.isNextOnRoute) || stations[0];
    const nextAccess = getStationAccessInfo(nextStation);
    const fmtDist = (st, prefix = 'ห่างไป ') =>
      st?.distanceKm != null ? `${prefix}${st.distanceKm} กิโลเมตร ` : '';

    // Case A: Ask about stuck plug / unlocking CCS2
    if (q.includes('ดึงสาย') || q.includes('ล็อก') || q.includes('ถอดไม่ออก') || q.includes('ฉุกเฉิน')) {
      return {
        text: `หากหัวชาร์จ CCS2 ล็อกดึงไม่ออก ให้พี่นิคกดสั่งหยุดชาร์จในแอปหรือที่จอกลางรถก่อน แล้วกดปุ่มปลดล็อกรถบนรีโมทกุญแจซ้ำ 2 ครั้งติดกัน กลอนล็อกไฟฟ้าที่เบ้าชาร์จ JAECOO 5 จะคลายตัวทันทีครับ`,
        targetStation: nextStation
      };
    }

    // Case B: Ask about cheapest electricity rate / Off-Peak right now
    if (q.includes('ถูกสุด') || q.includes('ค่าไฟ') || q.includes('กี่บาท') || q.includes('ออฟพีค') || q.includes('off-peak')) {
      const offPeakNow = isThailandOffPeakNow();
      const cheapest =
        [...stations]
          .filter((s) => getStationAccessInfo(s).canEnterImmediately)
          .sort((a, b) => getStationAccessInfo(a).currentRateBaht - getStationAccessInfo(b).currentRateBaht)[0] ||
        nextStation;
      const cAccess = getStationAccessInfo(cheapest);
      const timeStatus = offPeakNow ? 'ขณะนี้เป็นช่วงเวลา Off-Peak ค่าไฟถูกลงพิเศษครับ' : 'ขณะนี้เป็นช่วงเวลา On-Peak ครับ';
      return {
        text: `${timeStatus} สถานีที่ว่างและค่าไฟคุ้มที่สุดใกล้พี่นิคคือ ${cheapest.name} ${fmtDist(cheapest)}เรทตอนนี้ ${cAccess.currentRateBaht} บาทต่อหน่วย ชาร์จ 30 ถึง 80 เปอร์เซ็นต์ใช้เงินประมาณ ${cAccess.estCost30To80Baht} บาท และ${cAccess.bookingShortBadge}ครับ`,
        targetStation: cheapest
      };
    }

    // Case C: Ask about coffee shop / clean restroom / food
    if (q.includes('กาแฟ') || q.includes('ห้องน้ำ') || q.includes('อเมซอน') || q.includes('ของกิน')) {
      const withAmenity =
        stations.find(
          (s) =>
            getStationAccessInfo(s).canEnterImmediately &&
            (s.amenities || []).some((a) => a.includes('Amazon') || a.includes('กาแฟ') || a.includes('7-Eleven') || a.includes('ห้องน้ำ'))
        ) || nextStation;
      const aAccess = getStationAccessInfo(withAmenity);
      return {
        text: `แนะนำแวะพักที่ ${withAmenity.name} ${fmtDist(withAmenity)}มี${(withAmenity.amenities || []).slice(0, 3).join(' ')} ตอนนี้${aAccess.occupancyBadgeText} และ${aAccess.bookingShortBadge}ครับ`,
        targetStation: withAmenity
      };
    }

    // Case 0: Ask about Booking / Walk-in / Nobody there
    if (q.includes('จอง') || q.includes('เข้าได้เลย') || q.includes('มีคนไหม') || q.includes('โล่ง')) {
      const walkInStations = stations.filter((s) => {
        const acc = getStationAccessInfo(s);
        return acc.canEnterImmediately && acc.isPureWalkIn;
      });
      const emptyStations = stations.filter((s) => getStationAccessInfo(s).occupancyState === 'EMPTY_ALL_FREE');
      const target = walkInStations[0] || emptyStations[0] || nextStation;
      const tAccess = getStationAccessInfo(target);
      return {
        text: `สถานี ${target.name} ${fmtDist(target)}ตอนนี้${tAccess.occupancyBadgeText} และ${tAccess.bookingShortBadge} พี่นิคสามารถขับเข้าไปเสียบสายชาร์จได้เลยครับ`,
        targetStation: target
      };
    }

    // Case: Inquire about user's car (Jaecoo 5 EV Ultra)
    if (q.includes('รถฉัน') || q.includes('jaecoo') || q.includes('แจกู') || q.includes('สเปก') || q.includes('เหมาะกับ')) {
      return {
        text: `รถ JAECOO 5 EV Ultra ของพี่นิค แบตเตอรี่ 67 กิโลวัตต์ชั่วโมง รองรับหัวจ่าย CCS2 ความเร็ว DC สูงสุด 130 kW ครับ สามารถแวะชาร์จที่สถานีข้างหน้า ${nextStation.name} ซึ่ง${nextAccess.occupancyBadgeText} และ${nextAccess.bookingShortBadge} ได้ทันทีครับ`,
        targetStation: nextStation
      };
    }

    // Case: Search by City or Province
    const majorLocations = [
      { key: 'เชียงใหม่', label: 'เชียงใหม่' },
      { key: 'พัทยา', label: 'พัทยา' },
      { key: 'โคราช', label: 'นครราชสีมา' },
      { key: 'ขอนแก่น', label: 'ขอนแก่น' },
      { key: 'หัวหิน', label: 'หัวหิน' },
      { key: 'ภูเก็ต', label: 'ภูเก็ต' },
      { key: 'บางนา', label: 'บางนา' },
      { key: 'อยุธยา', label: 'อยุธยา' },
      { key: 'ชะอำ', label: 'ชะอำ' },
      { key: 'ระยอง', label: 'ระยอง' },
      { key: 'สุราษฎร์', label: 'สุราษฎร์ธานี' }
    ];
    for (const loc of majorLocations) {
      if (q.includes(loc.key)) {
        const found = stations.find(
          (s) =>
            (s.name || '').includes(loc.label) ||
            (s.address || '').includes(loc.label) ||
            (s.province || '').includes(loc.label)
        );
        if (found) {
          const fAccess = getStationAccessInfo(found);
          return {
            text: `พบสถานีชาร์จในพื้นที่ ${loc.label} คือ ${found.name} ตอนนี้${fAccess.occupancyBadgeText} ${fAccess.bookingShortBadge} กำลังไฟ ${found.power} ครับ`,
            targetStation: found
          };
        }
      }
    }

    // Case 1: Ultra Fast chargers
    if (q.includes('ultra') || q.includes('เร็วสุด') || q.includes('360')) {
      const ultra = stations.find((s) => s.powerKw >= 300);
      if (ultra) {
        const uAccess = getStationAccessInfo(ultra);
        return {
          text: `สถานีที่ชาร์จเร็วที่สุดคือ ${ultra.name} ${fmtDist(ultra, 'ระยะทางอีก ')}มีหัวชาร์จ ${ultra.powerKw} kW ตอนนี้${uAccess.occupancyBadgeText} ${uAccess.bookingShortBadge} ครับ`,
          targetStation: ultra
        };
      }
    }

    // Case 2: Inquire about next station, front station, or CCS2 charger ahead
    if (q.includes('ข้างหน้า') || q.includes('ถัดไป') || q.includes('ว่างไหม') || q.includes('ปั๊มหน้า') || q.includes('ccs2') || !q) {
      const nextCcs2 = getStationCcs2Status(nextStation);
      if (nextCcs2.isCcs2Available && nextAccess.canEnterImmediately) {
        const msg = buildAiCoPilotCcs2Message(nextStation);
        return {
          text: msg.speechText,
          targetStation: nextStation
        };
      } else {
        const altStation = stations.find(
          (s) => s.id !== nextStation.id && getStationCcs2Status(s).hasCcs2 && getStationAccessInfo(s).canEnterImmediately
        );
        const altCcs2 = getStationCcs2Status(altStation);
        const altAccess = getStationAccessInfo(altStation);
        const altText = altStation
          ? `แนะนำขับเลยไปที่ ${altStation.name} มีหัวชาร์จ CCS2 ${altCcs2.totalCcs2 || altStation.totalPlugs || 2} หัว ตอนนี้${altAccess.occupancyBadgeText} แนะนำเช็กสดในแอปค่ายก่อนเข้าครับ`
          : 'แนะนำเปิดแอปค่ายชาร์จเพื่อเช็กสถานะสดของสถานีข้างเคียงครับ';

        return {
          text: `แจ้งเตือนครับ สถานีข้างหน้า ${nextStation.name} ${fmtDist(nextStation, 'อีก ')}${nextAccess.occupancyBadgeText} ${altText}`,
          targetStation: altStation || nextStation
        };
      }
    }

    // Case 3: Nearest available station
    if (q.includes('ใกล้สุด') || q.includes('หาตู้ว่าง')) {
      const available = stations
        .filter((s) => getStationAccessInfo(s).canEnterImmediately)
        .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999))[0];
      if (available) {
        const aAccess = getStationAccessInfo(available);
        return {
          text: `สถานีที่มีตู้ว่างที่ใกล้ที่สุดคือ ${available.name} ${fmtDist(available, 'ระยะทาง ')}ตอนนี้${aAccess.occupancyBadgeText} ${aAccess.bookingShortBadge} ครับ`,
          targetStation: available
        };
      }
    }

    // Default response
    return {
      text: `ขณะนี้สถานีข้างหน้า ${nextStation.name} ${fmtDist(nextStation)}${nextAccess.occupancyBadgeText} ${nextAccess.bookingShortBadge} ครับ`,
      targetStation: nextStation
    };
  }
}

export const speechService = new SpeechService();
