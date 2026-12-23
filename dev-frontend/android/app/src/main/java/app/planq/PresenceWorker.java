package app.planq;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.HttpsURLConnection;

/**
 * 뒤에서 하는 사무실 도착 확인 — 와이파이일 때 15분마다(OS 가 늦출 수 있음) 서버에 «여기 있어요» 한 번 (docs/ATTENDANCE_ARRIVAL_DESIGN.md §9)
 *
 * 서버가 접속 주소로 사무실인지 가리고 알림도 서버가 보낸다. 여기서는 위치·와이파이 이름을 읽지 않고, 알림도 띄우지 않는다.
 * 서버가 준 «다음 확인 시각» 전에는 네트워크를 쓰지 않는다.
 */
public class PresenceWorker extends Worker {
  static final String NAME = "planq-presence";
  private static final long MIN_SEC = 15 * 60;
  private static final long MAX_SEC = 72 * 3600;

  public PresenceWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

  static void schedule(Context ctx) {
    // 사무실 주소는 사실상 와이파이로만 잡힌다 — 모바일 데이터로는 폰을 깨우지 않는다
    Constraints wifi = new Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED).build();
    PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(PresenceWorker.class, 15, TimeUnit.MINUTES).setConstraints(wifi).build();
    WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, req);
  }

  static void cancel(Context ctx) { WorkManager.getInstance(ctx).cancelUniqueWork(NAME); }

  @NonNull
  @Override
  public Result doWork() {
    Context ctx = getApplicationContext();
    PresenceStore store = new PresenceStore(ctx);
    String token = store.token();
    if (token == null) { cancel(ctx); return Result.success(); }
    if (MainActivity.inFront) return Result.success();               // 앱을 보고 있으면 화면이 묻는다
    long now = System.currentTimeMillis();
    long next = store.nextAt();
    // 폰 시계를 되돌려 놓은 경우 — 서버가 줄 수 있는 최대(72시간)보다 먼 값은 믿지 않는다
    if (now < next && next - now <= MAX_SEC * 1000) return Result.success();
    String origin = store.origin();
    if (!PresenceStore.ORIGINS.contains(origin) || !store.takeDaily()) return Result.success();

    HttpsURLConnection c = null;
    try {
      c = (HttpsURLConnection) new URL(origin + "/api/widget/presence").openConnection();
      c.setRequestMethod("POST");
      c.setConnectTimeout(10000);
      c.setReadTimeout(10000);
      c.setInstanceFollowRedirects(false);                           // 열쇠가 다른 주소로 따라가지 않게
      c.setUseCaches(false);
      c.setRequestProperty("Authorization", "Bearer " + token);
      c.setRequestProperty("Accept", "application/json");
      c.setDoOutput(true);
      c.setFixedLengthStreamingMode(0);
      c.getOutputStream().close();
      int code = c.getResponseCode();
      if (code == 401) { drop(ctx, store, token); return Result.success(); }
      if (code != 200) return Result.success();                      // 잠깐의 오류 — 다음 주기에
      JSONObject data = new JSONObject(read(c.getInputStream())).getJSONObject("data");
      if (!data.optBoolean("enabled", true)) { drop(ctx, store, token); return Result.success(); }
      long sec = Math.max(MIN_SEC, Math.min(MAX_SEC, data.optLong("next_after_sec", 3600)));
      store.setNextAtIf(token, now + sec * 1000);
    } catch (Exception ignored) {
      // 네트워크 없음·응답 모양이 다름 — 다음 주기에 다시
    } finally {
      if (c != null) c.disconnect();
    }
    return Result.success();
  }

  private static void drop(Context ctx, PresenceStore store, String token) {
    if (store.clearIf(token)) cancel(ctx);
  }

  private static String read(InputStream in) throws Exception {
    try (InputStream s = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      byte[] buf = new byte[2048];
      int r;
      while ((r = s.read(buf)) != -1 && out.size() < 16384) out.write(buf, 0, r);
      return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
  }
}
