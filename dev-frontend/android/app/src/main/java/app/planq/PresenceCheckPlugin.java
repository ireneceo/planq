package app.planq;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 뒤에서 하는 사무실 도착 확인 — 화면(services/nativePresence.ts)과 잇는 문. 아이폰은 PresenceCheck.swift 가 같은 이름·메서드 (docs/ATTENDANCE_ARRIVAL_DESIGN.md §9)
 *   getInfo()   지금 상태 — 열쇠 자체는 돌려주지 않는다.
 *   configure() 확인 열쇠를 넣고 주기 작업을 건다. 폰만 — 사무실에 두고 다니는 태블릿은 사람이 아니다.
 *   clear()     열쇠를 지우고 작업을 끈다(로그아웃·계정 전환·대상 아님).
 */
@CapacitorPlugin(name = "PresenceCheck")
public class PresenceCheckPlugin extends Plugin {
  private boolean phone() {
    return getContext().getApplicationContext().getResources().getConfiguration().smallestScreenWidthDp < 600;
  }

  @PluginMethod
  public void getInfo(PluginCall call) {
    PresenceStore s = new PresenceStore(getContext());
    boolean has = s.token() != null;   // 풀리지 않는 값이면 여기서 지워지고 «없음» 이 된다
    JSObject o = new JSObject();
    o.put("phone", phone());
    o.put("userId", has ? s.userId() : 0);
    o.put("businessId", has ? s.businessId() : 0);
    o.put("issuedAt", has ? s.issuedAt() : 0);
    o.put("origin", has ? s.origin() : "");
    o.put("deviceId", s.deviceId());
    call.resolve(o);
  }

  @PluginMethod
  public void configure(PluginCall call) {
    String token = call.getString("token", "");
    String origin = call.getString("origin", "");
    if (!phone()) { call.reject("not_phone"); return; }
    if (token == null || !token.startsWith(PresenceStore.TOKEN_PREFIX) || !PresenceStore.ORIGINS.contains(origin)) {
      call.reject("invalid credential");
      return;
    }
    Integer uid = call.getInt("userId", 0);
    Integer bid = call.getInt("businessId", 0);
    PresenceStore s = new PresenceStore(getContext());
    if (!s.save(token, origin, uid == null ? 0 : uid, bid == null ? 0 : bid, System.currentTimeMillis())) {
      PresenceWorker.cancel(getContext());
      call.reject("keystore");
      return;
    }
    PresenceWorker.schedule(getContext());
    call.resolve();
  }

  @PluginMethod
  public void clear(PluginCall call) {
    new PresenceStore(getContext()).clear();
    PresenceWorker.cancel(getContext());
    call.resolve();
  }
}
