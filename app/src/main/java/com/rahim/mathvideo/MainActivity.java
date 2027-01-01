package com.rahim.mathvideo;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    // Served from a private https address so the microphone and storage work offline.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 1, MIC = 2, STORAGE = 3;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);

        web.addJavascriptInterface(new Saver(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                try {
                    String path = u.getPath() == null ? "" : u.getPath().replaceFirst("^/", "");
                    String mime = path.endsWith(".js") ? "application/javascript" : path.endsWith(".css") ? "text/css"
                            : path.endsWith(".ttf") ? "font/ttf" : "text/html";
                    return new WebResourceResponse(mime, "utf-8", getAssets().open(path));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost()); // never leave the app
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(params.createIntent(), PICK);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (!HOST.equals(request.getOrigin().getHost())) { request.deny(); return; }
                    List<String> need = new ArrayList<>();
                    for (String r : request.getResources()) {
                        String p = PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) ? Manifest.permission.RECORD_AUDIO
                                : PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) ? Manifest.permission.CAMERA : null;
                        if (p != null && checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) need.add(p);
                    }
                    if (need.isEmpty()) {
                        request.grant(request.getResources());
                    } else {
                        pending = request;
                        requestPermissions(need.toArray(new String[0]), MIC);
                    }
                });
            }
        });
        if (Build.VERSION.SDK_INT < 29
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, STORAGE);
        }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code != MIC || pending == null) return;
        boolean ok = results.length > 0;
        for (int r : results) ok &= r == PackageManager.PERMISSION_GRANTED;
        if (ok) pending.grant(pending.getResources());
        else pending.deny();
        pending = null;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK || fileCallback == null) return;
        fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        fileCallback = null;
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack ? window.onBack() : false",
            handled -> { if (!"true".equals(handled)) finish(); });
    }

    /** Receives a finished file from the page in pieces and puts it where the gallery can see it. */
    private class Saver {
        private OutputStream out;
        private Uri uri;
        private File file;
        private Encoder encoder;
        private File temp;
        private Uri last;
        private String error = "";

        private boolean fail(Exception e) {
            error = String.valueOf(e);
            android.util.Log.e("MathVideo", "export", e);
            cancel();
            return false;
        }

        @JavascriptInterface
        public String lastError() { return error; }

        @JavascriptInterface
        public boolean videoStart(int w, int h, int fps, int bitrate) {
            try {
                cancel();
                error = "";
                temp = new File(getCacheDir(), "export.mp4");
                encoder = new Encoder(temp, w, h, fps, bitrate);
                return true;
            } catch (Exception e) {
                return fail(e);
            }
        }

        @JavascriptInterface
        public boolean videoSound(String base64) {
            try {
                encoder.sound(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return fail(e);
            }
        }

        @JavascriptInterface
        public boolean videoSoundEnd() {
            try {
                encoder.soundEnd();
                return true;
            } catch (Exception e) {
                return fail(e);
            }
        }

        @JavascriptInterface
        public boolean videoFrame(String base64) {
            try {
                encoder.frame(base64.isEmpty() ? null : Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return fail(e);
            }
        }

        /** Closes the MP4 and copies it to the gallery. */
        @JavascriptInterface
        public boolean videoFinish(String name) {
            try {
                encoder.finish();
                encoder = null;
                if (!begin(name, "video/mp4")) throw new IOException("cannot create file in gallery");
                try (java.io.InputStream in = new java.io.FileInputStream(temp)) {
                    byte[] b = new byte[65536];
                    for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                }
                if (!end(true)) throw new IOException("cannot write file");
                temp.delete();
                return true;
            } catch (Exception e) {
                return fail(e);
            }
        }

        @JavascriptInterface
        public void cancel() {
            if (encoder != null) encoder.close();
            encoder = null;
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> ((android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE))
                    .setPrimaryClip(android.content.ClipData.newPlainText("MyReels", text)));
        }

        @JavascriptInterface
        public void share() { send(Intent.ACTION_SEND); }

        @JavascriptInterface
        public void open() { send(Intent.ACTION_VIEW); }

        private void send(String action) {
            if (last == null) return;
            Intent i = new Intent(action);
            if (Intent.ACTION_SEND.equals(action)) {
                i.setType("video/mp4");
                i.putExtra(Intent.EXTRA_STREAM, last);
            } else {
                i.setDataAndType(last, "video/mp4");
            }
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            runOnUiThread(() -> {
                try {
                    startActivity(Intent.createChooser(i, "MyReels"));
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public boolean begin(String name, String mime) {
            try {
                name = name.replaceAll("[\\\\/:*?\"<>|]", " ");
                String dir = mime.startsWith("video") ? Environment.DIRECTORY_MOVIES
                        : mime.startsWith("image") ? Environment.DIRECTORY_PICTURES
                        : Environment.DIRECTORY_DOWNLOADS;
                uri = null;
                file = null;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime.split(";")[0]);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, dir + "/MyReels");
                    v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri base = mime.startsWith("video") ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                            : mime.startsWith("image") ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                            : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    uri = getContentResolver().insert(base, v);
                    out = getContentResolver().openOutputStream(uri);
                } else {
                    File folder = new File(Environment.getExternalStoragePublicDirectory(dir), "MyReels");
                    folder.mkdirs();
                    file = new File(folder, System.currentTimeMillis() + " " + name);
                    out = new FileOutputStream(file);
                }
                return out != null;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean chunk(String base64) {
            try {
                out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean end(boolean keep) {
            try {
                out.close();
                if (uri != null) {
                    if (keep) {
                        ContentValues v = new ContentValues();
                        v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        getContentResolver().update(uri, v, null, null);
                        last = uri;
                    } else {
                        getContentResolver().delete(uri, null, null);
                    }
                } else if (file != null) {
                    if (keep) MediaScannerConnection.scanFile(MainActivity.this, new String[]{file.getPath()}, null, (path, u) -> last = u);
                    else file.delete();
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
