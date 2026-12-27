package com.nick.evplugscout;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private TextToSpeech nativeTts;
    private boolean ttsReady = false;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private AudioAttributes navAudioAttrs;
    private AudioAttributes chimeAudioAttrs;

    // Synchronized single-token AudioFocus state machine so music NEVER stays paused after AI speaks
    private final Object audioLock = new Object();
    private boolean hasAudioFocus = false;
    private boolean ttsSpeaking = false;
    private int activeChimeCount = 0;
    private String activeUtteranceId = null;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable focusSafetyReleaseRunnable = null;

    private final AudioManager.OnAudioFocusChangeListener navFocusListener = focusChange -> {
        // Transient navigation guidance only ducks background music; no permanent takeover
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Style status bar & navigation bar for dark EV cockpit UI (Galaxy S25 Ultra & all Android phones)
        getWindow().setStatusBarColor(Color.parseColor("#0D121F"));
        getWindow().setNavigationBarColor(Color.parseColor("#0B101D"));

        WindowInsetsControllerCompat insetsController =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        // Handle Android 15/16 Edge-to-Edge & S25 Ultra camera cutout / bottom gesture bar insets
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.parseColor("#0B0F17"));
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        navAudioAttrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
        chimeAudioAttrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        // Build ONE reusable AudioFocusRequest (AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK) so abandoning ALWAYS matches cleanly
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(navAudioAttrs)
                .setAcceptsDelayedFocusGain(false)
                .setWillPauseWhenDucked(false)
                .setOnAudioFocusChangeListener(navFocusListener, mainHandler)
                .build();
        }

        // Initialize Native Android Thai Text-To-Speech with clean transient car-stereo ducking
        nativeTts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int res = nativeTts.setLanguage(Locale.forLanguageTag("th-TH"));
                if (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED) {
                    nativeTts.setSpeechRate(1.02f);
                    nativeTts.setAudioAttributes(navAudioAttrs);
                    nativeTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                            synchronized (audioLock) {
                                if (utteranceId != null && utteranceId.equals(activeUtteranceId)) {
                                    ttsSpeaking = true;
                                    requestNavAudioFocusLocked();
                                }
                            }
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            onTtsUtteranceFinished(utteranceId);
                        }

                        @Override
                        public void onError(String utteranceId) {
                            onTtsUtteranceFinished(utteranceId);
                        }

                        @Override
                        public void onError(String utteranceId, int errorCode) {
                            onTtsUtteranceFinished(utteranceId);
                        }

                        @Override
                        public void onStop(String utteranceId, boolean interrupted) {
                            if (!interrupted) {
                                onTtsUtteranceFinished(utteranceId);
                            } else {
                                synchronized (audioLock) {
                                    if (utteranceId != null && utteranceId.equals(activeUtteranceId)) {
                                        ttsSpeaking = false;
                                        activeUtteranceId = null;
                                        cancelFocusSafetyTimeoutLocked();
                                        abandonNavAudioFocusIfIdleLocked();
                                    }
                                }
                            }
                        }
                    });
                    ttsReady = true;
                }
            }
        });

        // Attach Native TTS, Chime & Android Auto Navigation Launcher JS Bridge
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            webView.addJavascriptInterface(new NativeTtsBridge(), "AndroidNativeTTS");
        }
    }

    private void onTtsUtteranceFinished(String utteranceId) {
        synchronized (audioLock) {
            if (utteranceId != null && utteranceId.equals(activeUtteranceId)) {
                ttsSpeaking = false;
                activeUtteranceId = null;
                cancelFocusSafetyTimeoutLocked();
                abandonNavAudioFocusIfIdleLocked();
            }
        }
    }

    private void requestNavAudioFocusLocked() {
        if (audioManager == null || hasAudioFocus) return;
        try {
            int result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                result = audioManager.requestAudioFocus(focusRequest);
            } else {
                result = audioManager.requestAudioFocus(
                    navFocusListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                );
            }
            if (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                hasAudioFocus = true;
            }
        } catch (Exception ignored) {
            // ignore edge audio focus errors
        }
    }

    private void abandonNavAudioFocusIfIdleLocked() {
        if (ttsSpeaking || activeChimeCount > 0 || !hasAudioFocus || audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                audioManager.abandonAudioFocusRequest(focusRequest);
            } else {
                audioManager.abandonAudioFocus(navFocusListener);
            }
        } catch (Exception ignored) {
            // ignore
        } finally {
            hasAudioFocus = false;
        }
    }

    private void forceAbandonNavAudioFocus() {
        synchronized (audioLock) {
            cancelFocusSafetyTimeoutLocked();
            ttsSpeaking = false;
            activeChimeCount = 0;
            activeUtteranceId = null;
            if (audioManager != null && hasAudioFocus) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                        audioManager.abandonAudioFocusRequest(focusRequest);
                    } else {
                        audioManager.abandonAudioFocus(navFocusListener);
                    }
                } catch (Exception ignored) {
                    // ignore
                }
            }
            hasAudioFocus = false;
        }
    }

    private void cancelFocusSafetyTimeoutLocked() {
        if (focusSafetyReleaseRunnable != null) {
            mainHandler.removeCallbacks(focusSafetyReleaseRunnable);
            focusSafetyReleaseRunnable = null;
        }
    }

    private void scheduleFocusSafetyTimeoutLocked(String expectedUtteranceId, long delayMs) {
        cancelFocusSafetyTimeoutLocked();
        focusSafetyReleaseRunnable = () -> {
            synchronized (audioLock) {
                if (expectedUtteranceId != null && expectedUtteranceId.equals(activeUtteranceId)) {
                    ttsSpeaking = false;
                    activeUtteranceId = null;
                    abandonNavAudioFocusIfIdleLocked();
                }
            }
        };
        mainHandler.postDelayed(focusSafetyReleaseRunnable, delayMs);
    }

    // Play a gentle native automotive chime on USAGE_ASSISTANCE_NAVIGATION_GUIDANCE
    // so Chromium WebView AudioContext is NEVER used and car music resumes/un-ducks cleanly!
    private void playNativeNavChime(boolean isAlert) {
        new Thread(() -> {
            AudioTrack track = null;
            try {
                final int sampleRate = 24000;
                final int durationMs = isAlert ? 220 : 140;
                final int numSamples = (sampleRate * durationMs) / 1000;
                final short[] pcm = new short[numSamples];
                final double fStart = isAlert ? 587.33 : 440.0;
                final double fEnd = isAlert ? 880.0 : 659.25;
                final double amp = isAlert ? 0.22 : 0.16;

                double phase = 0.0;
                for (int i = 0; i < numSamples; i++) {
                    double t = (double) i / numSamples;
                    double freq = fStart + (fEnd - fStart) * Math.min(1.0, t * 1.6);
                    phase += (2.0 * Math.PI * freq) / sampleRate;
                    double env = Math.sin(Math.PI * t);
                    pcm[i] = (short) Math.round(Math.sin(phase) * env * amp * Short.MAX_VALUE);
                }

                if (isAlert) {
                    synchronized (audioLock) {
                        activeChimeCount++;
                        requestNavAudioFocusLocked();
                    }
                }

                AudioFormat format = new AudioFormat.Builder()
                    .setSampleRate(sampleRate)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build();

                track = new AudioTrack.Builder()
                    .setAudioAttributes(chimeAudioAttrs)
                    .setAudioFormat(format)
                    .setBufferSizeInBytes(pcm.length * 2)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build();

                track.write(pcm, 0, pcm.length);
                track.play();
                Thread.sleep(durationMs + 45);
            } catch (Exception ignored) {
                // ignore chime failures
            } finally {
                if (track != null) {
                    try {
                        track.stop();
                    } catch (Exception ignored) {}
                    try {
                        track.release();
                    } catch (Exception ignored) {}
                }
                if (isAlert) {
                    synchronized (audioLock) {
                        if (activeChimeCount > 0) activeChimeCount--;
                        abandonNavAudioFocusIfIdleLocked();
                    }
                }
            }
        }).start();
    }

    @Override
    public void onDestroy() {
        forceAbandonNavAudioFocus();
        if (nativeTts != null) {
            nativeTts.stop();
            nativeTts.shutdown();
        }
        super.onDestroy();
    }

    private class NativeTtsBridge {
        @JavascriptInterface
        public boolean isReady() {
            return nativeTts != null && ttsReady;
        }

        @JavascriptInterface
        public void playChime(String type) {
            playNativeNavChime("alert".equals(type));
        }

        @JavascriptInterface
        public void speak(String text) {
            if (nativeTts != null && ttsReady && text != null && !text.trim().isEmpty()) {
                runOnUiThread(() -> {
                    String utteranceId = "ev_copilot_" + System.currentTimeMillis();
                    long safetyMs = Math.min(25000L, Math.max(5000L, text.length() * 140L + 2500L));
                    synchronized (audioLock) {
                        activeUtteranceId = utteranceId;
                        ttsSpeaking = true;
                        requestNavAudioFocusLocked();
                        scheduleFocusSafetyTimeoutLocked(utteranceId, safetyMs);
                    }
                    int status = nativeTts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
                    if (status == TextToSpeech.ERROR) {
                        onTtsUtteranceFinished(utteranceId);
                    }
                });
            }
        }

        @JavascriptInterface
        public void stop() {
            if (nativeTts != null) {
                runOnUiThread(() -> {
                    nativeTts.stop();
                    forceAbandonNavAudioFocus();
                });
            }
        }

        // Launch Direct Turn-by-Turn Google Maps Navigation (projects straight onto Android Auto car screen!)
        @JavascriptInterface
        public boolean launchGoogleNavigation(double lat, double lng, String label) {
            try {
                String uriStr = (lat != 0.0 && lng != 0.0)
                    ? "google.navigation:q=" + lat + "," + lng + "&mode=d"
                    : "google.navigation:q=" + Uri.encode(label != null ? label : "EV Charging Station") + "&mode=d";
                Intent navIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(uriStr));
                navIntent.setPackage("com.google.android.apps.maps");
                navIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (navIntent.resolveActivity(getPackageManager()) == null) {
                    return false;
                }
                runOnUiThread(() -> {
                    try {
                        startActivity(navIntent);
                    } catch (Exception ignored) {
                        // fallback handled in JS if needed
                    }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
