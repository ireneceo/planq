package app.planq;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * 뒤에서 하는 사무실 도착 확인 — 확인 열쇠 보관 (docs/ATTENDANCE_ARRIVAL_DESIGN.md §9)
 *
 * 열쇠(planq_prs_…)는 AndroidKeyStore 의 AES-GCM 키로 싸서 앱 전용 SharedPreferences 에 둔다.
 * 풀지 못하면(키가 사라짐·값이 깨짐) 지운다 — 평문으로 두는 길은 없다. 앱을 다시 열면 서버가 새로 준다.
 * 이 파일의 값은 백업·기기 이전에서 빠진다(allowBackup=false · data_extraction_rules).
 */
final class PresenceStore {
  static final String TOKEN_PREFIX = "planq_prs_";
  static final Set<String> ORIGINS = new HashSet<>(Arrays.asList("https://planq.kr", "https://dev.planq.kr"));
  static final int DAILY_MAX = 30;

  private static final String PREFS = "planq_presence";
  private static final String KEY_ALIAS = "planq_presence_v1";
  private static final Object LOCK = new Object();

  private final SharedPreferences prefs;

  PresenceStore(Context ctx) {
    prefs = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  boolean save(String token, String origin, int userId, int businessId, long issuedAt) {
    synchronized (LOCK) {
      try {
        String sealed = seal(token);
        clearLocked();
        return prefs.edit().putString("token", sealed).putString("origin", origin)
          .putInt("userId", userId).putInt("businessId", businessId).putLong("issuedAt", issuedAt).commit();
      } catch (Exception e) {
        clearLocked();
        return false;
      }
    }
  }

  /** 풀린 열쇠. 없거나 풀 수 없으면 null — 풀 수 없는 값은 지운다. */
  String token() {
    synchronized (LOCK) {
      String sealed = prefs.getString("token", null);
      if (sealed == null) return null;
      try {
        String t = open(sealed);
        if (t.startsWith(TOKEN_PREFIX)) return t;
      } catch (Exception ignored) { /* 아래에서 지운다 */ }
      clearLocked();
      return null;
    }
  }

  void clear() { synchronized (LOCK) { clearLocked(); } }

  /** 확인하는 사이 다른 계정으로 바뀌었으면 그 새 열쇠는 건드리지 않는다. */
  boolean clearIf(String token) {
    synchronized (LOCK) {
      if (!token.equals(token())) return false;
      clearLocked();
      return true;
    }
  }

  void setNextAtIf(String token, long at) {
    synchronized (LOCK) {
      if (token.equals(token())) prefs.edit().putLong("nextAt", at).commit();
    }
  }

  private void clearLocked() {
    // 기기 id 는 열쇠가 아니다 — 남겨서 서버가 같은 기기의 옛 열쇠를 끊게 한다
    prefs.edit().remove("token").remove("origin").remove("userId").remove("businessId").remove("issuedAt")
      .remove("nextAt").remove("day").remove("count").commit();
  }

  String origin() { return prefs.getString("origin", ""); }
  int userId() { return prefs.getInt("userId", 0); }
  int businessId() { return prefs.getInt("businessId", 0); }
  long issuedAt() { return prefs.getLong("issuedAt", 0); }
  long nextAt() { return prefs.getLong("nextAt", 0); }

  /** 오늘 몫(30번)이 남았으면 하나 쓰고 참. */
  boolean takeDaily() {
    synchronized (LOCK) {
      String today = new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date());
      int n = today.equals(prefs.getString("day", "")) ? prefs.getInt("count", 0) : 0;
      if (n >= DAILY_MAX) return false;
      prefs.edit().putString("day", today).putInt("count", n + 1).commit();
      return true;
    }
  }

  String deviceId() {
    synchronized (LOCK) {
      String id = prefs.getString("deviceId", "");
      if (id.isEmpty()) {
        id = UUID.randomUUID().toString().replace("-", "");
        prefs.edit().putString("deviceId", id).commit();
      }
      return id;
    }
  }

  private static SecretKey key() throws Exception {
    KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
    ks.load(null);
    SecretKey k = (SecretKey) ks.getKey(KEY_ALIAS, null);
    if (k != null) return k;
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build());
    return g.generateKey();
  }

  private static String seal(String plain) throws Exception {
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.ENCRYPT_MODE, key());   // IV 는 Keystore 가 매번 새로 만든다
    byte[] body = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
    return Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(body, Base64.NO_WRAP);
  }

  private static String open(String sealed) throws Exception {
    String[] p = sealed.split(":", 2);
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
    return new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
  }
}
