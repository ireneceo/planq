// 엑셀(.xlsx) 만들기 — 글자·숫자 칸만 있는 단순한 표 (2026-12-28 · docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md)
//   ★ exceljs 를 쓰지 않는 이유: 딸려 오는 부품(unzipper·uuid)에 높음 등급 취약점이 있어 부품 점검(check-deps-audit)이 빨개진다.
//     읽기는 하지 않고 «쓰기» 만 하므로 xlsx 최소 구성(시트·공유 문자열·스타일)을 이미 있는 archiver 로 묶는다.
//   칸 값: 문자열 = 텍스트 칸(서식 @) · 숫자 = 숫자 칸 · null/''/undefined = 빈칸.
const archiver = require('archiver');

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// XML 1.0 이 허용하지 않는 제어 문자·짝 없는 대리쌍을 뺀다(하나라도 있으면 엑셀이 파일 전체를 «손상» 으로 연다)
const xmlSafe = (s) => String(s).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const esc = (s) => xmlSafe(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r\n?/g, '\n');

function colName(i) {
  let n = i + 1;
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/**
 * @param {Array<{name:string, rows:Array<Array<string|number|null>>, headerRows?:number, widths?:number[], textColumns?:number, numFmt?:'int'|'money'}>} sheets
 *   textColumns — 머리줄 아래 빈칸도 «텍스트» 서식으로 둘 열 수(홈택스 양식)
 * @returns {Promise<Buffer>}
 */
async function buildXlsx(sheets) {
  const strings = new Map();
  let refs = 0;
  const sid = (s) => { refs += 1; const v = xmlSafe(s); if (!strings.has(v)) strings.set(v, strings.size); return strings.get(v); };

  const sheetXml = sheets.map((sh) => {
    const head = sh.headerRows ?? 1;
    const body = sh.rows.map((row, r) => {
      const n = r >= head ? Math.max(row.length, sh.textColumns || 0) : row.length;
      let cells = '';
      for (let c = 0; c < n; c++) {
        const v = row[c];
        const ref = `${colName(c)}${r + 1}`;
        if (v === null || v === undefined || v === '') {
          if (r >= head && sh.textColumns) cells += `<c r="${ref}" s="1"/>`;
        } else if (typeof v === 'number') {
          if (!Number.isFinite(v)) throw new Error(`xlsx: 숫자가 아닌 값 ${ref}`);
          cells += `<c r="${ref}" s="${Number.isInteger(v) ? 3 : 4}"><v>${v}</v></c>`;
        } else {
          cells += `<c r="${ref}" s="${r < head ? 2 : 1}" t="s"><v>${sid(v)}</v></c>`;
        }
      }
      return `<row r="${r + 1}">${cells}</row>`;
    }).join('');
    const cols = (sh.widths || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const pane = sh.rows.length > head ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${body}</sheetData></worksheet>`;
  });

  const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const n = sheets.length;
  const files = {
    '[Content_Types].xml': `${XH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${CT}.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XH}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    // 칸 모양: 0 기본 · 1 텍스트(@) · 2 머리줄(굵게·줄바꿈·텍스트) · 3 정수 #,##0 · 4 소수 #,##0.00
    'xl/styles.xml': `${XH}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="맑은 고딕"/></font><font><b/><sz val="10"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  sheetXml.forEach((x, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = x; });
  files['xl/sharedStrings.xml'] = `${XH}<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${refs}" uniqueCount="${strings.size}">${[...strings.keys()].map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`;

  return new Promise((resolve, reject) => {
    const zip = archiver('zip', { zlib: { level: 6 } });
    const chunks = [];
    zip.on('data', (d) => chunks.push(d));
    zip.on('error', reject);
    zip.on('end', () => resolve(Buffer.concat(chunks)));
    for (const [name, body] of Object.entries(files)) zip.append(body, { name });
    zip.finalize();
  });
}

module.exports = { buildXlsx, XLSX_MIME: MIME };
