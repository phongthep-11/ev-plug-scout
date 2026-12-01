package com.nick.evplugscout;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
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

        // Initialize Native Android Thai Text-To-Speech with car-stereo music ducking for Android Auto
        nativeTts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int res = nativeTts.setLanguage(new Locale("th", "TH"));
                if (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED) {
                    nativeTts.setSpeechRate(1.02f);
                    nativeTts.setAudioAttributes(navAudioAttrs);
                    nativeTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                            requestNavAudioFocus();
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            abandonNavAudioFocus();
                        }

                        @Override
                        public void onError(String utteranceId) {
                            abandonNavAudioFocus();
                        }
                    });
                    ttsReady = true;
                }
            }
        });

        // Attach Native TTS & Android Auto Navigation Launcher JS Bridge
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            webView.addJavascriptInterface(new NativeTtsBridge(), "AndroidNativeTTS");
        }
    }

    private void requestNavAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(navAudioAttrs)
                    .setWillPauseWhenDucked(false)
                    .build();
                audioManager.requestAudioFocus(focusRequest);
            } else {
                audioManager.requestAudioFocus(
                    null,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                );
            }
        } catch (Exception ignored) {
            // ignore audio focus edge errors
        }
    }

    private void abandonNavAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                audioManager.abandonAudioFocusRequest(focusRequest);
            } else {
                audioManager.abandonAudioFocus(null);
            }
        } catch (Exception ignored) {
            // ignore
        }
    }

    @Override
    public void onDestroy() {
        abandonNavAudioFocus();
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
        public void speak(String text) {
            if (nativeTts != null && ttsReady && text != null && !text.trim().isEmpty()) {
                runOnUiThread(() -> {
                    requestNavAudioFocus();
                    nativeTts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "ev_copilot_" + System.currentTimeMillis());
                });
            }
        }

        @JavascriptInterface
        public void stop() {
            if (nativeTts != null) {
                runOnUiThread(() -> {
                    nativeTts.stop();
                    abandonNavAudioFocus();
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
