package app.planq;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;

import com.getcapacitor.CapacitorWebView;

/**
 * 음성 기록 중에는 화면이 꺼져도 웹 화면을 얼리지 않는 WebView (2026-12-31 · docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md «5분 얼림»)
 *   크롬 엔진은 숨은 페이지를 약 5분 뒤 얼린다(실측 348초 freeze). 전경 서비스·마이크 사용은 예외가 아니다.
 *   그래서 hold 동안만 «창이 사라졌다» 를 엔진에 전하지 않는다. 페이지에는 따로 알린다(RecordingKeep 사건 screenHidden) — 안 알리면
 *   푸시 억제·새로고침이 «사람이 보고 있다» 로 안다. hold 가 끝나면 그때 전한다.
 *   res/layout/capacitor_bridge_layout_main.xml 이 이 클래스를 쓴다.
 */
public class KeepWebView extends CapacitorWebView {
  private boolean hold = false;
  private int windowVisibility = View.VISIBLE;

  public KeepWebView(Context context, AttributeSet attrs) { super(context, attrs); }

  @Override
  protected void onWindowVisibilityChanged(int visibility) {
    windowVisibility = visibility;
    if (!hold) { super.onWindowVisibilityChanged(visibility); return; }
    RecordingKeepPlugin.screenHidden(visibility != View.VISIBLE, false);
  }

  /** 메인 스레드에서만. 끌 때 화면이 꺼져 있으면 미룬 «사라짐» 을 전한다 */
  void setHold(boolean on) {
    if (hold == on) return;
    hold = on;
    if (windowVisibility == View.VISIBLE) return;
    if (on) {   // 서비스가 뜨는 사이 화면이 꺼졌다 — 엔진을 되돌린다
      super.onWindowVisibilityChanged(View.VISIBLE);
      RecordingKeepPlugin.screenHidden(true, false);
    } else {
      super.onWindowVisibilityChanged(windowVisibility);
      RecordingKeepPlugin.screenHidden(true, true);
    }
  }
}
