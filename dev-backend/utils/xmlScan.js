// utils/xmlScan.js — 오피스 파일(docx·xlsx·pptx)의 XML 을 **앞으로만** 읽는다 (2026-12-23, Fable 완료 검증 차단 B1).
//   옛 방식(정규식 하나로 태그·주석을 찾기)은 닫히지 않은 `<a <a <a …` 나 `<!--` 에서 크기의 제곱으로 느려졌다 —
//   메일로 온 571바이트 docx 하나가 서버 전체를 49초 멈췄다. 여기는 indexOf 로만 가고, 모양이 틀리면 바로 던진다.
class XmlError extends Error {}
const NAME = /[^\s/>"'<=]+/y; const ATTR = /\s*([^\s=/>"'<]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y; const GAP = /\s*/y;

/** 여는/닫는 태그·글자를 순서대로 알린다. 짝이 안 맞거나 안 닫힌 것이 있으면 XmlError. maxTags 를 넘어도 XmlError('too_many'). */
function scanXml(xml, { open, close, text, maxTags = 5_000_000 } = {}) {
  const stack = []; let i = 0; let tags = 0; const end = xml.length;
  const upto = (s, from) => { const k = xml.indexOf(s, from); if (k < 0) throw new XmlError('unclosed'); return k; };
  while (i < end) {
    const lt = xml.indexOf('<', i);
    if (lt !== i) { if (text) text(xml.slice(i, lt < 0 ? end : lt), false); if (lt < 0) break; }
    const c = xml[lt + 1];
    if (c === '!') {
      if (xml.startsWith('<!--', lt)) i = upto('-->', lt + 4) + 3;
      else if (xml.startsWith('<![CDATA[', lt)) { const k = upto(']]>', lt + 9); if (text) text(xml.slice(lt + 9, k), true); i = k + 3; } else throw new XmlError('doctype');   // 오피스 파일에는 DOCTYPE 이 없다
    } else if (c === '?') i = upto('?>', lt + 2) + 2;
    else if (c === '/') {
      const gt = upto('>', lt); const name = xml.slice(lt + 2, gt).trim();
      if (stack.pop() !== name) throw new XmlError('mismatch');
      if (close) close(name); i = gt + 1;
    } else {
      if ((tags += 1) > maxTags) throw new XmlError('too_many');
      NAME.lastIndex = lt + 1; const nm = NAME.exec(xml); if (!nm) throw new XmlError('tag');
      const attrs = open ? [] : null; let p = NAME.lastIndex; let m;
      for (ATTR.lastIndex = p; (m = ATTR.exec(xml)); ATTR.lastIndex = p) { p = ATTR.lastIndex; if (attrs) attrs.push([m[1], m[2] !== undefined ? m[2] : m[3]]); }
      GAP.lastIndex = p; GAP.exec(xml); p = GAP.lastIndex;
      const self = xml[p] === '/'; if (self) p += 1;
      if (xml[p] !== '>') throw new XmlError('tag');
      if (open) open(nm[0], attrs, self); if (!self) stack.push(nm[0]);
      i = p + 1;
    }
  }
  if (stack.length) throw new XmlError('unclosed');
}
const isWellFormed = (xml) => { try { scanXml(xml); return true; } catch { return false; } };
module.exports = { scanXml, isWellFormed, XmlError };
