package app.planq;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.WebView;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Iterator;

/**
 * 음성 기록 유지 — 화면(services/nativeRecKeep.ts)과 잇는 문. 아이폰은 RecordingKeep.swift 가 같은 이름·메서드 (docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md)
 *   getInfo() · start() · beat() · stop({alert}) · 사건 stopRequested · openPath · screenHidden(안드로이드만)
 */
@CapacitorPlugin(name = "RecordingKeep")
public class RecordingKeepPlugin extends Plugin {
  private static RecordingKeepPlugin instance = null;
  private PluginCall pending = null;
  private volatile boolean holdPage = false;

  @Override
  public void load() {
    instance = this;
    openFrom(getActivity().getIntent());
  }

  @PluginMethod
  public void getInfo(PluginCall call) {
    JSObject o = new JSObject();
    o.put("platform", "android");
    o.put("osVersion", Build.VERSION.RELEASE);
    o.put("backgroundAudio", true);
    o.put("notifications", NotificationManagerCompat.from(getContext()).areNotificationsEnabled() ? "granted" : "denied");
    call.resolve(o);
  }

  /** 화면이 보일 때만 부른다(12+ 는 뒤에서 시작 금지). 못 켜면 거절만 — 녹음은 옛 방식대로 이어진다. */
  @PluginMethod
  public void start(PluginCall call) {
    Context ctx = getContext();
    if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      call.reject("no_mic_permission");
      return;
    }
    holdPage = Boolean.TRUE.equals(call.getBoolean("holdPage", false));   // 서비스가 뜨기 전에 — started() 가 읽는다
    Intent i = new Intent(ctx, RecordingKeepService.class);
    i.putExtra("path", call.getString("path", "/notes"));
    Long at = call.getLong("startedAtMs");
    i.putExtra("startedAtMs", at == null ? System.currentTimeMillis() : at);
    Long every = call.getLong("remindEveryMs");
    i.putExtra("remindEveryMs", every == null ? 0L : every);
    JSObject labels = call.getObject("labels", new JSObject());
    for (Iterator<String> it = labels.keys(); it.hasNext(); ) {
      String k = it.next();
      i.putExtra(k, labels.getString(k, ""));
    }
    synchronized (this) {
      if (pending != null) pending.reject("replaced");
      pending = call;
    }
    try {
      ContextCompat.startForegroundService(ctx, i);
    } catch (RuntimeException e) {
      started(false);
      return;
    }
    // 화면이 안 보여도 웹 화면 과정을 먼저 죽이지 않게
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getActivity().runOnUiThread(() -> getBridge().getWebView().setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false));
    }
  }

  /** 기록 중에는 숨은 페이지를 얼리지 않는다 — 서비스가 뜬 동안만(RecordingKeepService 가 켜고 끈다) */
  static void hold(boolean on) {
    RecordingKeepPlugin p = instance;
    if (p == null || p.getActivity() == null) return;
    p.getActivity().runOnUiThread(() -> {
      WebView w = p.getBridge().getWebView();
      if (w instanceof KeepWebView) ((KeepWebView) w).setHold(on && p.holdPage);
    });
  }

  /** released = 덮어쓴 값만 걷어라(곧 엔진이 진짜 «숨음» 을 준다) — «보임» 으로 알리면 숨은 채 깨어난 줄 안다 */
  static void screenHidden(boolean hidden, boolean released) {
    RecordingKeepPlugin p = instance;
    if (p != null) p.notifyListeners("screenHidden", new JSObject().put("hidden", hidden).put("released", released));
  }

  static void started(boolean ok) {
    hold(ok);
    RecordingKeepPlugin p = instance;
    if (p == null) return;
    PluginCall c;
    synchronized (p) { c = p.pending; p.pending = null; }
    if (c == null) return;
    if (ok) c.resolve(new JSObject().put("ok", true)); else c.reject("fgs_not_allowed");
  }

  @PluginMethod
  public void beat(PluginCall call) {
    RecordingKeepService.lastBeat = SystemClock.elapsedRealtime();
    call.resolve(new JSObject().put("active", RecordingKeepService.running));
  }

  @PluginMethod
  public void stop(PluginCall call) {
    String alert = call.getString("alert");
    getActivity().runOnUiThread(() -> {
      RecordingKeepService s = RecordingKeepService.current;
      if (s != null) s.finish(alert);
      call.resolve();
    });
  }

  /** 알림의 [기록 멈추기] — 화면 엔진이 정리한다 */
  static void requestStop() {
    RecordingKeepPlugin p = instance;
    if (p != null) p.notifyListeners("stopRequested", new JSObject(), true);
    else if (RecordingKeepService.current != null) RecordingKeepService.current.finish(null);
  }

  @Override
  protected void handleOnNewIntent(Intent intent) { openFrom(intent); }

  private void openFrom(Intent intent) {
    String path = intent == null ? null : intent.getStringExtra(RecordingKeepService.EXTRA_PATH);
    if (path == null || !path.startsWith("/notes")) return;
    intent.removeExtra(RecordingKeepService.EXTRA_PATH);
    notifyListeners("openPath", new JSObject().put("path", path), true);
  }

  @Override
  protected void handleOnDestroy() {
    if (instance == this) instance = null;
    RecordingKeepService s = RecordingKeepService.current;
    if (s != null) s.finish(null);   // 화면이 사라졌다 — 마이크도 끝났다
  }
}
