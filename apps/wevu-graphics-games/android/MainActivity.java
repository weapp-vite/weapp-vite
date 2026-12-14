package dev.wevu.dungeon;

import android.app.Activity;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String GAME_HOST = "appassets.androidplatform.net";
    private static final String GAME_PREFIX = "/game/";
    private static final String ENTRY_PATH = GAME_PREFIX + "index.html";
    private static final String ENTRY_URL = "https://" + GAME_HOST + ENTRY_PATH;
    private static final Map<String, String> ASSET_HEADERS =
            Collections.singletonMap("X-Content-Type-Options", "nosniff");
    private static final Map<String, String> HTML_HEADERS;
    private static final byte[] EMPTY_BODY = new byte[0];

    static {
        Map<String, String> headers = new HashMap<>(ASSET_HEADERS);
        headers.put("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                + "object-src 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'; "
                + "form-action 'none'; frame-ancestors 'none'");
        HTML_HEADERS = Collections.unmodifiableMap(headers);
    }

    private WebView webView;

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        enterImmersiveMode();

        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setBlockNetworkLoads(true);
        // 不提供 onCreateWindow，使新窗口请求无法变成当前页面的导航。
        settings.setSupportMultipleWindows(true);
        CookieManager.getInstance().setAcceptCookie(false);
        webView.setWebViewClient(new GameClient(getAssets()));
        setContentView(webView);
        webView.loadUrl(ENTRY_URL);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enterImmersiveMode();
        }
    }

    @SuppressWarnings("deprecation")
    private void enterImmersiveMode() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // 让同一个 WebView 重绘，游戏状态和帧循环仍归页面管理。
        if (webView != null) {
            webView.invalidate();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        destroyWebView();
        super.onDestroy();
    }

    private void destroyWebView() {
        if (webView != null) {
            WebView oldView = webView;
            webView = null;
            ((ViewGroup) oldView.getParent()).removeView(oldView);
            oldView.destroy();
        }
    }

    private void showFailure(WebView view, String detail) {
        if (view == webView) {
            destroyWebView();
            TextView message = new TextView(this);
            message.setGravity(Gravity.CENTER);
            message.setText("Could not load the game.\n" + detail);
            setContentView(message);
        }
    }

    private static boolean hasGameOrigin(Uri url) {
        return "https".equals(url.getScheme()) && GAME_HOST.equals(url.getEncodedAuthority());
    }

    private static boolean isEntryRequest(WebResourceRequest request) {
        Uri url = request.getUrl();
        return request.isForMainFrame() && "GET".equals(request.getMethod())
                && hasGameOrigin(url) && ENTRY_PATH.equals(url.getEncodedPath());
    }

    private static String assetPath(Uri url) {
        String path = hasGameOrigin(url) ? url.getEncodedPath() : null;
        if (path == null || !path.startsWith(GAME_PREFIX)) {
            return null;
        }
        StringBuilder asset = new StringBuilder("Game");
        // 按编码路径的斜线切分，再逐段解码；不让编码分隔符改变目录边界。
        for (String encoded : path.substring(GAME_PREFIX.length()).split("/", -1)) {
            String segment = encoded.indexOf('%') >= 0 ? Uri.decode(encoded) : encoded;
            if (segment.isEmpty() || segment.equals(".") || segment.equals("..")) {
                return null;
            }
            for (int i = 0; i < segment.length(); i++) {
                char character = segment.charAt(i);
                if (character == '/' || character == '\\' || character == '%'
                        || character == '\ufffd' || Character.isISOControl(character)) {
                    return null;
                }
            }
            asset.append('/').append(segment);
        }
        return asset.toString();
    }

    private static String contentType(String path) {
        int dot = path.lastIndexOf('.');
        String extension = dot < 0 ? "" : path.substring(dot + 1).toLowerCase(Locale.ROOT);
        switch (extension) {
            case "html": return "text/html";
            case "js":
            case "mjs": return "text/javascript";
            case "json": return "application/json";
            case "css": return "text/css";
            case "png": return "image/png";
            case "ttf": return "font/ttf";
            default: return "application/octet-stream";
        }
    }

    private static WebResourceResponse reject(int code, String reason, Map<String, String> headers) {
        return new WebResourceResponse("text/plain", "UTF-8", code, reason, headers,
                new ByteArrayInputStream(EMPTY_BODY));
    }

    private final class GameClient extends WebViewClient {
        private final AssetManager assets;

        GameClient(AssetManager assets) {
            this.assets = assets;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (!"GET".equals(request.getMethod())) {
                return reject(405, "Method Not Allowed", Collections.singletonMap("Allow", "GET"));
            }
            String path = assetPath(request.getUrl());
            if (path == null) {
                return reject(403, "Forbidden", Collections.emptyMap());
            }
            try {
                InputStream stream = assets.open(path, AssetManager.ACCESS_STREAMING);
                String mime = contentType(path);
                String encoding = mime.startsWith("text/") || mime.equals("application/json") ? "UTF-8" : null;
                return new WebResourceResponse(mime, encoding, 200, "OK",
                        mime.equals("text/html") ? HTML_HEADERS : ASSET_HEADERS, stream);
            } catch (IOException error) {
                return reject(404, "Not Found", Collections.emptyMap());
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !isEntryRequest(request);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
            if (isEntryRequest(request)) {
                showFailure(view, "The bundled game page is missing or unreadable.");
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (isEntryRequest(request)) {
                showFailure(view, "The bundled game page could not be opened.");
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            showFailure(view, "The web content process quit unexpectedly.");
            return true;
        }
    }
}
