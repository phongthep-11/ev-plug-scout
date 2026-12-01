package com.nick.evplugscout;

import android.graphics.Color;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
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

        // Initialize Native Android Thai Text-To-Speech for crystal-clear hands-free driving alerts
        nativeTts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int res = nativeTts.setLanguage(new Locale("th", "TH"));
                if (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED) {
                    nativeTts.setSpeechRate(1.02f);
                    nativeTts.setAudioAttributes(
                        new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    );
                    ttsReady = true;
                }
            }
        });

        // Attach Native TTS JS Bridge & allow driving audio alerts without tap gesture lock
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
            webView.addJavascriptInterface(new NativeTtsBridge(), "AndroidNativeTTS");
        }
    }

    @Override
    public void onDestroy() {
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
                runOnUiThread(() ->
                    nativeTts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "ev_copilot_" + System.currentTimeMillis())
                );
            }
        }

        @JavascriptInterface
        public void stop() {
            if (nativeTts != null) {
                runOnUiThread(() -> nativeTts.stop());
            }
        }
    }
}
