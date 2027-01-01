package app.planq;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * 음성 기록 유지 — 마이크 전경 서비스 (2026-12-31 · docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md)
 *   녹음은 웹 화면이 그대로 한다. 이 서비스는 «이 앱이 지금 마이크를 쓰는 중» 을 OS 에 알려 화면이 꺼져도 소리가 막히지 않게 하고 알림을 보인다.
 *   맥박(beat)은 화면이 소리 조각을 받을 때만 온다 — 60초 없으면 스스로 내려가 «멈췄습니다» 를 띄운다(거짓 «기록 중» 을 남기지 않는다).
 *   문구는 화면이 ko/en 으로 넘긴다. 노트 제목·받아쓴 글은 알림에 넣지 않는다(잠금 화면).
 */
public class RecordingKeepService extends Service {
  static final String ACTION_STOP = "app.planq.recording.STOP";
  static final String EXTRA_PATH = "planq_rec_path";
  static final String CH_KEEP = "rec_keep";
  static final String CH_ALERT = "rec_alert";
  static final int ID_KEEP = 7301;
  static final int ID_ALERT = 7302;
  static final long PULSE_MS = 60_000L;
  static final long WAKE_MS = 250 * 60_000L;   // 서버 최장 4시간 + 여유

  /** 지금 서비스가 떠 있는가 — 플러그인이 beat 답에 싣는다 */
  static volatile boolean running = false;
  static volatile long lastBeat = 0L;
  static RecordingKeepService current = null;

  private final Handler handler = new Handler(Looper.getMainLooper());
  private PowerManager.WakeLock wake;
  private Intent args;
  private long remindEveryMs = 0L;
  private long nextRemindAt = 0L;

  private final Runnable watch = new Runnable() {
    @Override
    public void run() {
      long now = SystemClock.elapsedRealtime();
      if (now - lastBeat > PULSE_MS) {
        finish("lost");
        return;
      }
      if (remindEveryMs > 0 && now >= nextRemindAt) {
        nextRemindAt = now + remindEveryMs;
        // 앱을 보고 있으면 상기하지 않는다
        if (!MainActivity.inFront) alert(text("remindTitle"), text("remindBody"));
      }
      handler.postDelayed(this, 10_000L);
    }
  };

  @Override
  public IBinder onBind(Intent intent) { return null; }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent == null) { stopSelf(); return START_NOT_STICKY; }
    if (ACTION_STOP.equals(intent.getAction())) {
      RecordingKeepPlugin.requestStop();
      if (!running) stopSelf();
      return START_NOT_STICKY;
    }
    boolean fresh = args == null;
    args = intent;
    channels();
    try {
      ServiceCompat.startForeground(this, ID_KEEP, keepNotification(),
          Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0);
    } catch (RuntimeException e) {
      // 뒤에서 시작 금지·마이크 권한 없음 — 녹음은 옛 방식대로 계속된다
      RecordingKeepPlugin.started(false);
      stopSelf();
      return START_NOT_STICKY;
    }
    manager().cancel(ID_ALERT);
    current = this;
    running = true;
    lastBeat = SystemClock.elapsedRealtime();
    if (fresh) {
      remindEveryMs = intent.getLongExtra("remindEveryMs", 0L);
      nextRemindAt = lastBeat + remindEveryMs;
      wake = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "planq:recording");
      wake.setReferenceCounted(false);
      wake.acquire(WAKE_MS);
      handler.postDelayed(watch, 10_000L);
    }
    RecordingKeepPlugin.started(true);
    return START_NOT_STICKY;
  }

  /** alert: null = 사용자가 멈춤 · "lost" = 끊김 · "silence" = 오래 무음 */
  void finish(String alert) {
    running = false;
    RecordingKeepPlugin.hold(false);
    if (alert != null) alert(text("stoppedTitle"), text("silence".equals(alert) ? "stoppedSilence" : "stoppedLost"));
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
    stopSelf();
  }

  @Override
  public void onDestroy() {
    handler.removeCallbacks(watch);
    if (wake != null && wake.isHeld()) wake.release();
    running = false;
    RecordingKeepPlugin.hold(false);
    if (current == this) current = null;
    super.onDestroy();
  }

  private NotificationManager manager() { return (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE); }

  private String text(String key) {
    String v = args == null ? null : args.getStringExtra(key);
    return v == null ? "" : v;
  }

  private void channels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationChannel keep = new NotificationChannel(CH_KEEP, text("channelKeep"), NotificationManager.IMPORTANCE_LOW);
    keep.setShowBadge(false);
    manager().createNotificationChannel(keep);
    manager().createNotificationChannel(new NotificationChannel(CH_ALERT, text("channelAlert"), NotificationManager.IMPORTANCE_DEFAULT));
  }

  private PendingIntent open(int code) {
    Intent i = new Intent(this, MainActivity.class);
    i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    i.putExtra(EXTRA_PATH, text("path"));
    return PendingIntent.getActivity(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  private Notification keepNotification() {
    Intent stop = new Intent(this, RecordingKeepService.class).setAction(ACTION_STOP);
    PendingIntent stopPi = PendingIntent.getService(this, 2, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    return new NotificationCompat.Builder(this, CH_KEEP)
        .setSmallIcon(R.drawable.ic_rec_keep)
        .setContentTitle(text("title"))
        .setContentText(text("body"))
        .setWhen(args.getLongExtra("startedAtMs", System.currentTimeMillis()))
        .setUsesChronometer(true)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .setContentIntent(open(1))
        .addAction(0, text("stop"), stopPi)
        .build();
  }

  private void alert(String title, String body) {
    try {
      manager().notify(ID_ALERT, new NotificationCompat.Builder(this, CH_ALERT)
          .setSmallIcon(R.drawable.ic_rec_keep)
          .setContentTitle(title)
          .setContentText(body)
          .setAutoCancel(true)
          .setContentIntent(open(3))
          .build());
    } catch (SecurityException ignored) { /* 알림 권한 없음 */ }
  }
}
