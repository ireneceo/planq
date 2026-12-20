// 사람 녹음 점검 — 정답(합성 원본)이 없는 진짜 녹음을 처리한 결과를 숫자로 잰다.
// 실행: node bench/real-voice-check.js <원본 파일> <voice id>   → data/voice/<id>/check.json
// ① 잘라낸 구간에 목소리가 있었나(구간별 최대 소리 크기) ② 처리본에 남은 쉼 길이
// ③ 자막(문장) 시작 vs 처리본 실제 말 시작 ④ 얼굴 동기 — 입 주변 움직임과 소리 크기의 엇갈림(lag)을 원본·처리본에서 같은 방법으로 재 비교
const fs = require('fs');
const path = require('path');
const { ffLog, probe } = require('../lib/ffmpeg');

const [src, id] = process.argv.slice(2);
if (!src || !id) { console.error('사용: node bench/real-voice-check.js <원본> <id>'); process.exit(1); }
const dir = path.join(__dirname, '..', 'data', 'voice', id);
const vj = JSON.parse(fs.readFileSync(path.join(dir, 'voice.json'), 'utf8'));
const total = probe(src).duration;

const sil = (file, db, d) => {
  const log = ffLog(['-i', file, '-vn', '-af', `silencedetect=noise=${db}dB:d=${d}`, '-f', 'null', '-']);
  const a = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const b = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  return a.map((x, i) => ({ a: x, b: b[i] ?? probe(file).duration }));
};
const peakDb = (file, a, b) => {
  const log = ffLog(['-ss', a.toFixed(3), '-t', Math.max(0.02, b - a).toFixed(3), '-i', file, '-vn', '-af', 'astats=metadata=0:reset=0', '-f', 'null', '-']);
  const m = [...log.matchAll(/RMS peak dB: (-?[\d.inf]+)/g)].map((x) => parseFloat(x[1]));
  return m.length ? Math.max(...m.filter(Number.isFinite)) : null;
};

// ① 잘라낸 구간
const spans = vj.spans;
const cuts = [];
let prev = 0;
for (const s of spans) { if (s.a - prev > 0.03) cuts.push({ a: prev, b: s.a }); prev = s.b; }
if (total - prev > 0.03) cuts.push({ a: prev, b: total });
const speechRef = peakDb(src, spans[0].a, spans[0].b);
const cutRows = cuts.map((c) => ({ a: +c.a.toFixed(2), b: +c.b.toFixed(2), len: +(c.b - c.a).toFixed(2), rmsPeak_dB: peakDb(src, c.a, c.b) }));

// ② 처리본에 남은 쉼(-35dB · 0.2초 이상)
const out = path.join(dir, 'voice.m4a');
const pauses = sil(out, -35, 0.2).map((x) => +(x.b - x.a).toFixed(2)).filter((x) => x < 5);

// ③ 자막 시작 vs 말 시작(처리본, 침묵 0.12초 이상 뒤)
const ons = [0, ...sil(out, -38, 0.12).map((x) => x.b)];
const caps = vj.sentences.map((s) => {
  const on = ons.reduce((best, o) => (Math.abs(o - s.t0) < Math.abs(best - s.t0) ? o : best), ons[0]);
  return { text: s.text.slice(0, 16), caption: s.t0, audio: +on.toFixed(3), diff_ms: Math.round((s.t0 - on) * 1000) };
});
const errs = caps.map((c) => Math.abs(c.diff_ms)).sort((a, b) => a - b);

// ④ 얼굴 동기 — 원본 프레임 시각(ffprobe)으로, 구간마다 남는 프레임 수 × 1/30 과 소리 길이의 누적 차이(=그 구간 시작에서 얼굴이 소리보다 늦은/이른 정도).
// 입 움직임·소리 상관은 손에 든 셀카의 흔들림에 묻혀(r≈0.1) 판정에 못 써서 버렸다(2026-12-20).
const FPS = 30;
let face = null;
const faceFile = path.join(dir, 'face.mp4');
if (fs.existsSync(faceFile)) {
  const { execFileSync } = require('child_process');
  const { FFPROBE } = require('../lib/ffmpeg');
  const pts = String(execFileSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'csv=p=0', src], { maxBuffer: 1 << 28 })).split('\n').filter(Boolean).map(Number);
  let vt = 0, at = 0; const rows = [];
  for (const s of spans) {
    const n = pts.filter((t) => t >= s.a && t <= s.b).length;
    rows.push({ span: `${s.a.toFixed(2)}–${s.b.toFixed(2)}`, drift_ms: Math.round((vt - at) * 1000) });
    vt += n / FPS; at += s.b - s.a;
  }
  const d = rows.map((r) => Math.abs(r.drift_ms));
  face = { method: 'frame-count', max_drift_ms: Math.max(...d), end_drift_ms: Math.round((vt - at) * 1000), rows, lengths: { audio: probe(out).duration, face: probe(faceFile).duration } };
}

const report = {
  source: { seconds: +total.toFixed(2) }, stt: vj.report,
  cuts: { n: cutRows.length, total_s: +cutRows.reduce((x, c) => x + c.len, 0).toFixed(2), speech_rmsPeak_dB: speechRef, rows: cutRows },
  pauses: { n: pauses.length, max_s: Math.max(0, ...pauses), list: pauses },
  captions: { n: caps.length, median_ms: errs[Math.floor(errs.length / 2)], max_ms: errs[errs.length - 1], rows: caps },
  face,
};
fs.writeFileSync(path.join(dir, 'check.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
