package br.com.centraltricolor.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {

    private View customFullscreenView;
    private android.webkit.WebChromeClient.CustomViewCallback customViewCallback;
    private FrameLayout fullscreenContainer;
    private OnBackPressedCallback fullscreenBackCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        fullscreenBackCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                exitFullscreenVideo();
            }
        };
        getOnBackPressedDispatcher().addCallback(this, fullscreenBackCallback);

        configureDarkSystemBars();
        configureWebViewForMediaAndSecurity();
    }

    private void configureDarkSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }
    }

    private void configureWebViewForMediaAndSecurity() {
        Bridge currentBridge = getBridge();
        if (currentBridge == null) {
            return;
        }
        WebView webView = currentBridge.getWebView();
        if (webView == null) {
            return;
        }

        WebSettings settings = webView.getSettings();
        // Exige interação explícita do usuário para iniciar reprodução de mídia
        settings.setMediaPlaybackRequiresUserGesture(true);
        // Bloqueia conteúdo misto HTTP dentro do WebView HTTPS
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.setBackgroundColor(Color.parseColor("#09090B"));
        webView.setWebChromeClient(new FullscreenBridgeWebChromeClient(currentBridge));
    }

    private void enterFullscreenVideo(
        View view,
        android.webkit.WebChromeClient.CustomViewCallback callback
    ) {
        if (customFullscreenView != null) {
            exitFullscreenVideo();
        }

        ViewGroup decorView = (ViewGroup) getWindow().getDecorView();
        fullscreenContainer = new FrameLayout(this);
        fullscreenContainer.setBackgroundColor(Color.BLACK);
        fullscreenContainer.addView(
            view,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        decorView.addView(
            fullscreenContainer,
            new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        customFullscreenView = view;
        customViewCallback = callback;
        if (fullscreenBackCallback != null) {
            fullscreenBackCallback.setEnabled(true);
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            decorView
        );
        if (controller != null) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
        }
    }

    private void exitFullscreenVideo() {
        if (fullscreenBackCallback != null) {
            fullscreenBackCallback.setEnabled(false);
        }
        ViewGroup decorView = (ViewGroup) getWindow().getDecorView();
        if (fullscreenContainer != null) {
            decorView.removeView(fullscreenContainer);
            fullscreenContainer.removeAllViews();
            fullscreenContainer = null;
        }
        customFullscreenView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            decorView
        );
        if (controller != null) {
            controller.show(WindowInsetsCompat.Type.systemBars());
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }
    }

    @Override
    public void onDestroy() {
        exitFullscreenVideo();
        super.onDestroy();
    }

    private final class FullscreenBridgeWebChromeClient extends BridgeWebChromeClient {

        FullscreenBridgeWebChromeClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            runOnUiThread(() -> enterFullscreenVideo(view, callback));
        }

        @Override
        public void onHideCustomView() {
            runOnUiThread(MainActivity.this::exitFullscreenVideo);
        }
    }
}
