// Audio effects for driving assistant chimes
// Uses Native Android navigation-channel AudioTrack inside APK so Chromium WebView AudioContext
// NEVER steals permanent AUDIOFOCUS_GAIN from Spotify / YouTube Music / Android Auto!
class SoundEffects {
  constructor() {
    this.audioCtx = null;
    this.suspendTimer = null;
  }

  isAndroidAppOrWebView() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return (
      Boolean(window.AndroidNativeTTS) ||
      Boolean(window.Capacitor) ||
      /;\s*wv\)/i.test(ua)
    );
  }

  tryNativeChime(type) {
    if (typeof window === 'undefined') return false;
    if (window.AndroidNativeTTS && typeof window.AndroidNativeTTS.playChime === 'function') {
      try {
        window.AndroidNativeTTS.playChime(type);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  init() {
    if (typeof window !== 'undefined' && !this.audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.audioCtx = new AudioContext();
      }
    }
  }

  scheduleSuspendContext(delayMs = 450) {
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => {
      try {
        if (this.audioCtx && this.audioCtx.state === 'running') {
          this.audioCtx.suspend();
        }
      } catch {
        // ignore
      }
    }, delayMs);
  }

  // Play pleasant automotive notification chime
  playAlert() {
    // 1. Inside Android APK v4.0.1+: play native navigation-ducking chime (music resumes automatically!)
    if (this.tryNativeChime('alert')) return;

    // 2. Inside Android WebView without playChime (older APK): skip WebAudio AudioContext
    //    because Chromium WebView requests permanent AUDIOFOCUS_GAIN and hard-pauses car music!
    if (this.isAndroidAppOrWebView()) return;

    try {
      this.init();
      if (!this.audioCtx) return;
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now); // D5
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.15); // A5

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start(now);
      osc.stop(now + 0.35);
      this.scheduleSuspendContext(450);
    } catch {
      // AudioContext might be blocked before first user interaction
    }
  }

  // Play listening start tone
  playListening() {
    if (this.tryNativeChime('listening')) return;
    if (this.isAndroidAppOrWebView()) return;

    try {
      this.init();
      if (!this.audioCtx) return;
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now); // A4
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.1); // E5

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start(now);
      osc.stop(now + 0.2);
      this.scheduleSuspendContext(320);
    } catch {
      // ignore
    }
  }
}

export const soundEffects = new SoundEffects();
