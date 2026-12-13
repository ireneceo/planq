// 녹음 기반(①) 시험 — 사람 녹음 대신 합성 음성으로 먼저 잰다 (Irene 12-14 «AI 가 먼저 시험»).
//   대본을 문장·«음/어»·침묵 조각으로 직접 이어 붙이므로 «정답 시각» 을 안다 → 자르기·자막 시각·얼굴 동기를 숫자로 채점.
//   ① 문장마다 OpenAI TTS(gpt-4o-mini-tts · nova) · 채움말도 따로 합성 · 침묵은 무음
//   ② 정답 = 조각마다 실제 소리 시작·끝(무음 감지) — 원본 축
//   ③ 얼굴 대신 시험 영상: 화면 밝기 = 원본 시각(0.1초 단위, 25.6초마다 한 바퀴) → 잘린 뒤 프레임 밝기로 «원본 몇 초» 를 읽는다
//   ④ prep-voice(Deepgram → 자르기 → 처리본) 실행 → 채점 → data/bench/report.json
// 실행: node bench/voice-bench.js [--id=bench-voice]
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ff, ffLog, probe } = require('../lib/ffmpeg');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'data', 'bench');
const ID = (process.argv.find((a) => a.startsWith('--id=')) || '--id=bench-voice').slice(5);
const SR = 24000;

const PARTS = [
  { say: '고객 요청, 카톡에 묻혀서 놓친 적 있으시죠?' },
  { sil: 1.5 },
  { say: 'PlanQ는 고객과의 대화를 프로젝트 안에서 나눕니다.' },
  { filler: '음…' },
  { say: '대화 속에서 요청이 나오면, AI가 그걸 업무 후보로 찾아 줘요.' },
  { say: '확인하고 누르기만 하면, 바로 담당자가 있는 업무가 됩니다.' },
  { sil: 2.0 },
  { filler: '어…' },
  { say: '업무 목록에서는 누가, 언제까지, 얼마나 했는지 한눈에 보이고요.' },
  { say: '회의는 큐노트가 받아 적고, 끝나면 요약까지 정리해 줍니다.' },
  { sil: 1.2 },
  { say: '자료는 프로젝트별로 모이고, 일이 끝나면 청구와 수금까지 같은 흐름으로 이어집니다.' },
  { filler: '음…' },
  { say: '고객은 앱 설치 없이, 링크 하나로 들어와서 자기 프로젝트만 봅니다.' },
  { sil: 1.8 },
  { filler: '어…' },
  { say: '흩어진 도구를 오가며 찾는 시간, 이제 줄여 보세요.' },
  { say: '일을 일답게 하다, PlanQ였습니다.' },
];

async function tts(text, kind) {
  const f = path.join(DIR, 'tts', crypto.createHash('md5').update(kind + text).digest('hex') + '.wav');
  if (fs.existsSync(f)) return f;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const r = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice: 'nova', input: text, response_format: 'wav',
      instructions: kind === 'filler' ? 'A short hesitant filler sound in Korean, like thinking aloud. Just the sound, nothing else.' : 'Speak naturally and warmly, like a Korean product manager explaining a feature in a short video.' }),
  });
  if (!r.ok) throw new Error(`TTS ${r.status}: ${(await r.text()).slice(0, 200)}`);
  // 24kHz 모노로 맞춰 둔다(이어 붙이기 쉽게)
  const raw = f + '.in.wav'; fs.writeFileSync(raw, Buffer.from(await r.arrayBuffer()));
  ff(['-i', raw, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', f]); fs.unlinkSync(raw);
  return f;
}

// 조각 안 실제 소리 구간(앞뒤 무음 제외)
function speechBounds(file) {
  const d = probe(file).duration;
  const log = ffLog(['-i', file, '-af', 'silencedetect=noise=-40dB:d=0.05', '-f', 'null', '-']);
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  let on = 0, off = d;
  if (starts.length && starts[0] < 0.02 && ends.length) on = ends[0];
  if (starts.length && starts[starts.length - 1] > on && (ends.length < starts.length || ends[ends.length - 1] >= d - 0.02)) off = starts[starts.length - 1];
  return { on, off, d };
}

// 소리 처리본의 말 시작 시각들(침묵 0.12초 이상 뒤)
function onsets(file) {
  const log = ffLog(['-i', file, '-af', 'silencedetect=noise=-38dB:d=0.12', '-f', 'null', '-']);
  return [0, ...[...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1])];
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  // ① 이어 붙이기 + 정답
  const truth = []; const list = []; let t = 0, k = 0;
  for (const p of PARTS) {
    let f, kind;
    if (p.sil) { f = path.join(DIR, `sil-${p.sil}.wav`); if (!fs.existsSync(f)) ff(['-f', 'lavfi', '-t', String(p.sil), '-i', `anullsrc=r=${SR}:cl=mono`, '-c:a', 'pcm_s16le', f]); kind = 'silence'; }
    else if (p.filler) { f = await tts(p.filler, 'filler'); kind = 'filler'; }
    else { f = await tts(p.say, 'say'); kind = 'say'; }
    const b = p.sil ? { on: 0, off: p.sil, d: p.sil } : speechBounds(f);
    truth.push({ k: k++, kind, text: p.say || p.filler || `(침묵 ${p.sil}s)`, on: +(t + b.on).toFixed(3), off: +(t + b.off).toFixed(3), clip: [+t.toFixed(3), +(t + b.d).toFixed(3)] });
    list.push(`file '${f}'`); t += b.d;
  }
  const lst = path.join(DIR, 'list.txt'); fs.writeFileSync(lst, list.join('\n'));
  const audio = path.join(DIR, 'narration.wav');
  ff(['-f', 'concat', '-safe', '0', '-i', lst, '-c:a', 'pcm_s16le', audio]);
  const total = probe(audio).duration;
  // ③ 시험 «얼굴» 영상 — 밝기 = 원본 시각(0.1초 단위)
  const src = path.join(DIR, 'narration-face.mp4');
  ff(['-f', 'lavfi', '-i', `color=c=gray:s=320x240:r=30:d=${total.toFixed(3)}`, '-i', audio,
    '-vf', "geq=lum='mod(floor(T*10),256)':cb=128:cr=128", '-c:v', 'libx264', '-qp', '0', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', src]);
  fs.writeFileSync(path.join(DIR, 'truth.json'), JSON.stringify(truth, null, 1));
  console.log(`대본 합성 ${total.toFixed(1)}s · 문장 ${truth.filter((x) => x.kind === 'say').length} · 채움말 ${truth.filter((x) => x.kind === 'filler').length} · 침묵 ${truth.filter((x) => x.kind === 'silence').length}`);

  // ④ 실제 녹음 기반 흐름
  const { prepVoice } = require('../prep-voice');
  const r = await prepVoice({ file: src, id: ID, face: true });
  const vdir = r.dir;
  const vj = JSON.parse(fs.readFileSync(path.join(vdir, 'voice.json'), 'utf8'));
  const { mapper } = require('../lib/voice');
  const { map, acc } = mapper(vj.spans);
  const inv = (e) => { for (const s of acc) if (e <= s.at + (s.b - s.a) + 1e-6) return s.a + (e - s.at); return null; };
  const kept = (a, b) => vj.spans.reduce((n, s) => n + Math.max(0, Math.min(b, s.b) - Math.max(a, s.a)), 0) / Math.max(0.01, b - a);

  // 채점 1 — 채움말이 잘렸나(남은 비율 20% 미만 = 잘림)
  const fillers = truth.filter((x) => x.kind === 'filler').map((x) => ({ text: x.text, at: x.on, keptRatio: +kept(x.on, x.off).toFixed(2), removed: kept(x.on, x.off) < 0.2 }));
  // 채점 2 — 침묵이 줄었나(앞 소리 끝 ~ 뒤 소리 시작, 편집 뒤)
  const silences = [];
  truth.forEach((x, i) => {
    if (x.kind !== 'silence') return;
    const prev = truth.slice(0, i).reverse().find((y) => y.kind !== 'silence');
    const next = truth.slice(i + 1).find((y) => y.kind === 'say');
    if (!prev || !next) return;
    silences.push({ inserted: +(x.off - x.on).toFixed(2), before: +(next.on - prev.off).toFixed(2), after: +(map(next.on) - map(prev.off)).toFixed(2) });
  });
  // 채점 3 — 자막(문장) 시작 vs 처리본에서 실제로 말이 시작되는 시각
  const ons = onsets(r.audioOut);
  const says = truth.filter((x) => x.kind === 'say');
  const caps = says.map((x) => {
    const expect = map(x.on);
    const sent = vj.sentences.reduce((best, s) => (Math.abs(s.t0 - expect) < Math.abs(best.t0 - expect) ? s : best), vj.sentences[0]);
    const audioOn = ons.reduce((best, o) => (Math.abs(o - expect) < Math.abs(best - expect) ? o : best), ons[0]);
    return { text: x.text.slice(0, 18), expect: +expect.toFixed(3), caption: sent.t0, audio: +audioOn.toFixed(3), captionMinusAudio_ms: Math.round((sent.t0 - audioOn) * 1000), firstWord: sent.words[0] && sent.words[0].w };
  });
  const errs = caps.map((c) => Math.abs(c.captionMinusAudio_ms)).sort((a, b) => a - b);
  // 채점 4 — 얼굴(시험 영상) 동기: 자른 경계 뒤 0.15초마다 프레임 밝기 = 원본 시각(mod 25.6)
  const face = [];
  if (r.faceOut) {
    for (const s of acc) for (const off of [0.2, (s.b - s.a) / 2]) {
      const e = s.at + off; if (off > s.b - s.a - 0.1) continue;
      const y = +((/YAVG=([\d.]+)/.exec(ffLog(['-ss', e.toFixed(3), '-i', r.faceOut, '-frames:v', '1', '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-'])) || [0, 0])[1]);
      const want = inv(e); const got10 = y; const want10 = (want * 10) % 256;
      let d = Math.abs(got10 - want10); d = Math.min(d, 256 - d);
      face.push({ edited: +e.toFixed(2), rawExpect: +want.toFixed(2), off_s: +(d / 10).toFixed(2) });
    }
  }
  const faceErr = face.map((x) => x.off_s).sort((a, b) => a - b);
  const report = {
    tts: 'OpenAI gpt-4o-mini-tts · nova', stt: vj.report,
    length: { original: +total.toFixed(2), edited: vj.report.edited, removed: vj.report.removed },
    fillers, silences,
    captions: { n: caps.length, median_ms: errs[Math.floor(errs.length / 2)], p90_ms: errs[Math.floor(errs.length * 0.9)], max_ms: errs[errs.length - 1], rows: caps },
    face: { samples: face.length, median_s: faceErr[Math.floor(faceErr.length / 2)] ?? null, max_s: faceErr[faceErr.length - 1] ?? null, within_0_1s: face.filter((x) => x.off_s <= 0.1).length },
    words: { recognized: vj.sentences.reduce((n, s) => n + s.words.length, 0) },
  };
  fs.writeFileSync(path.join(DIR, 'report.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ length: report.length, fillers, silences, captions: { median_ms: report.captions.median_ms, p90_ms: report.captions.p90_ms, max_ms: report.captions.max_ms }, face: report.face }, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
