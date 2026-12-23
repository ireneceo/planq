// 앱 시작 파일 받기 실패 복구 (2026-12-23) — classic script(모듈보다 먼저 · CSP 상 인라인 불가).
//   시작 모듈은 파일 수십 개를 한꺼번에 받는데, 그중 하나라도 끊기면 브라우저는 앱을 아예 시작하지 않고 다시 받지도 않는다 —
//   React 가 뜨기 전이라 앱 안의 청크 복구(utils/lazyWithRetry)도 못 돈다. 화면에는 검색용 소개 글만 남아 «끝내 안 뜬다» 가 됐다.
//   실측: 연결 하나로 약 1,000번 받으면 서버(nginx)가 연결을 바꾸고, 그 순간 받던 파일 3~23개가 함께 실패한다.
//   → 시작 모듈이 실패하면 1분에 2번까지만 새로 연다. 그래도 안 되면 «다시 시도» 를 보인다. 받아 둔 파일은 캐시에서 온다.
(function () {
  var KEY = 'pq-boot-recover';
  var handled = false;
  function showRetry() {
    var ko = (navigator.language || '').slice(0, 2) === 'ko';
    var el = document.getElementById('pq-boot');
    var msg = document.getElementById('pq-boot-msg');
    var btn = document.getElementById('pq-boot-retry');
    if (!el || !msg || !btn) return;
    msg.textContent = ko ? '화면을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.' : 'Could not load the page. Check your connection and try again.';
    btn.textContent = ko ? '다시 시도' : 'Try again';
    btn.onclick = function () { location.reload(); };
    el.removeAttribute('aria-hidden');
    el.style.display = '';
    el.className = 'slow';
  }
  function whenParsed(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn();
  }
  // 파일 받기 실패는 거품처럼 올라오지 않는다 — 캡처로 듣는다
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (handled || !t || t.tagName !== 'SCRIPT' || t.type !== 'module') return;
    handled = true;
    if (navigator.onLine === false) {
      whenParsed(showRetry);
      window.addEventListener('online', function () { location.reload(); });
      return;
    }
    var n = 99;   // 기록을 못 남기면(저장소 막힘) 스스로 새로 열지 않는다 — 끝없이 도는 것을 막는다
    try {
      var s = JSON.parse(sessionStorage.getItem(KEY) || '{}');
      n = s.at && Date.now() - s.at < 60000 ? (s.n || 0) : 0;
      if (n < 2) sessionStorage.setItem(KEY, JSON.stringify({ at: n ? s.at : Date.now(), n: n + 1 }));
    } catch (err) { n = 99; }
    if (n < 2) setTimeout(function () { location.reload(); }, n ? 1500 : 200);
    else whenParsed(showRetry);
  }, true);
})();
