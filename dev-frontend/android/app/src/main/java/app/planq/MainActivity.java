package app.planq;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  /** 앱을 보고 있는가 — 뒤에서 하는 확인(PresenceWorker)이 건너뛸지 본다. 권한 창이 위에 떠도(onPause) 보고 있는 것이다. */
  static volatile boolean inFront = false;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    // 앱 안 플러그인은 super.onCreate 전에 등록한다(Capacitor 규약) — #434 다른 앱의 «공유» 받기
    registerPlugin(ShareReceivePlugin.class);
    registerPlugin(PresenceCheckPlugin.class);   // 뒤에서 하는 사무실 도착 확인(2026-12-23)
    registerPlugin(RecordingKeepPlugin.class);   // 화면이 꺼져도 음성 기록 유지(2026-12-31)
    super.onCreate(savedInstanceState);
  }

  @Override
  public void onStart() { super.onStart(); inFront = true; }

  @Override
  public void onStop() { inFront = false; super.onStop(); }
}
