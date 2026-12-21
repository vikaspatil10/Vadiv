package com.vadhiv.pos;

import android.os.Bundle;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private long lastBackPressAt = 0L;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BluetoothPrinterPlugin.class);
        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    String currentUrl = webView.getUrl();
                    boolean isRootRoute = currentUrl != null
                        && (currentUrl.endsWith("/login")
                            || currentUrl.endsWith("/dashboard")
                            || currentUrl.endsWith("/"));

                    if (!isRootRoute && webView.canGoBack()) {
                        webView.goBack();
                        return;
                    }
                }

                long now = System.currentTimeMillis();
                if (now - lastBackPressAt < 2000L) {
                    moveTaskToBack(true);
                } else {
                    lastBackPressAt = now;
                    Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }
}
