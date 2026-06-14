/**
 * HTML da capa oficial (OMR) e da prova completa (capa + questões).
 * - Capa: identificação + gabarito por bolhas (com pré-preenchimento opcional para professor).
 * - Prova: capa seguida das questões com enunciado, alternativas e (opcional) imagem.
 */
const fs = require('fs');
const path = require('path');
const dtBr = require('./dateTimeBr');

const NUM_QUESTOES_DEFAULT = 10;
const OPCOES = ['A', 'B', 'C', 'D', 'E'];
const ALTURAS_IMAGEM = {
    pequena: 90,
    media: 160,
    grande: 240,
};

let logoDataUrlCache = null;

function getLogoDataUrl() {
    if (logoDataUrlCache !== null) return logoDataUrlCache;
    const logoPath = path.join(__dirname, '..', '..', '..', 'app-unichek', 'imgs', 'APPlogo1.png');
    try {
        if (fs.existsSync(logoPath)) {
            logoDataUrlCache = `data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`;
        } else {
            logoDataUrlCache = '';
        }
    } catch {
        logoDataUrlCache = '';
    }
    return logoDataUrlCache;
}

function escapeHtml(s) {
    if (s == null || s === undefined) return '';
    const t = String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    return t
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}


function bubbleRow(q, marcada) {
    const tds = OPCOES.map((o) => {
        const cls = o === marcada ? 'bubble bubble-marcada' : 'bubble';
        return `
          <td class="opt"><span class="bubble-cell"><span class="${cls}"></span><span class="lbl">${o}</span></span></td>`;
    }).join('');
    return `        <tr><td class="qnum">${q}</td>${tds}</tr>`;
}

function bubbleTable(startQ, endQ, gabarito) {
    const rows = [];
    for (let q = startQ; q <= endQ; q++) {
        const m = (gabarito && gabarito[q - 1]) ? String(gabarito[q - 1]).toUpperCase().charAt(0) : null;
        rows.push(bubbleRow(q, m));
    }
    /** Sem linha de cabeçalho Q./A–E: primeira linha já é a questão 1 (colunas são sempre A–E). */
    return `<table class="bubbles" aria-label="Gabarito questões ${startQ} a ${endQ}; colunas A a E">
      <tbody>
${rows.join('\n')}
      </tbody>
    </table>`;
}

function prefillOrDash(text) {
    const t = (text || '').trim();
    if (!t) return '<span class="prefill-txt prefill-empty">—</span>';
    return `<span class="prefill-txt">${escapeHtml(t)}</span>`;
}

function textoTurmaCapa(p) {
    const nome = String(p?.turma || p?.nome_turma || '').trim();
    const turno = String(p?.turno_turma || '').trim();
    if (nome && turno) return `${nome} (${turno})`;
    return nome || turno || '';
}

function normalizarAlturaImagem(v) {
    const k = String(v || '').trim().toLowerCase();
    if (ALTURAS_IMAGEM[k]) return { chave: k, px: ALTURAS_IMAGEM[k] };
    return { chave: 'media', px: ALTURAS_IMAGEM.media };
}

function _valorSqlParaTextoImagem(v) {
    if (v == null || v === undefined) return '';
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(v)) {
        return v.toString('utf8');
    }
    if (ArrayBuffer.isView(v)) {
        return Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('utf8');
    }
    return String(v);
}

/** Infere MIME a partir do prefixo base64 (RFC 4648). */
function _mimePorPrefixoBase64(b64) {
    const t = b64.slice(0, 16);
    if (t.startsWith('/9j/')) return 'image/jpeg';
    if (t.startsWith('iVBOR')) return 'image/png';
    if (t.startsWith('R0lGOD')) return 'image/gif';
    if (t.startsWith('UklGR')) return 'image/webp';
    return 'image/png';
}

/**
 * Coluna `imagem` (data URL, URL http ou base64 cru) + Buffer do driver SQL → URL válida para <img> / React Native.
 */
function normalizarImagemQuestaoDb(v) {
    let s = _valorSqlParaTextoImagem(v).trim().replace(/^\uFEFF/, '');
    if (!s || /^\[object .+\]$/.test(s)) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^data:image\//i.test(s)) {
        const lo = s.toLowerCase();
        const marker = ';base64,';
        const idx = lo.indexOf(marker);
        if (idx !== -1) {
            const head = s.slice(0, idx + marker.length);
            const body = s.slice(idx + marker.length).replace(/\s+/g, '');
            return head + body;
        }
        return s.replace(/\s+/g, '');
    }
    const b64 = s.replace(/\s+/g, '');
    if (!b64.length) return '';
    if (!/^[A-Za-z0-9+/=_-]+$/.test(b64)) return '';
    return `data:${_mimePorPrefixoBase64(b64)};base64,${b64}`;
}

function normalizarImagemSrc(v) {
    return normalizarImagemQuestaoDb(v);
}

/** Folha CSS partilhada entre capa e prova completa (para mantermos o mesmo visual). */
function estiloComum() {
    return `
    :root {
      --ink: #0f172a;
      --muted: #475569;
      --brand: #1e3a5f;
      --brand-light: #2d5a8a;
      --surface: #ffffff;
      --soft: #f1f5f9;
      --line: #cbd5e1;
      --accent: #e0e7ff;
    }
    /** Margens um pouco maiores para o driver de impressão/PDF não “comer” a lateral direita. */
    @page { size: A4; margin: 6mm; }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, "Segoe UI", Roboto, Arial, sans-serif;
      color: var(--ink);
      margin: 0;
      padding: 6mm 9mm 10mm 9mm;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-size: 11px;
      line-height: 1.45;
      background: linear-gradient(165deg, #e8eef5 0%, #f8fafc 28%, #fff 100%);
    }
    .sheet { max-width: 198mm; margin: 0 auto; }
    .page-card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px 16px 12px;
      box-shadow: 0 4px 24px rgba(30, 58, 95, 0.08);
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .page-main { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
    .page-main.capa-layout {
      min-height: calc(297mm - 30mm);
      display: flex;
      flex-direction: column;
    }
    .page-flow { flex: 0 0 auto; }
    .page-spacer { flex: 1 1 auto; min-height: 0; }
    .capa-spacer { flex: 1 1 auto; min-height: 10mm; }
    header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 14px;
      margin: -6px -6px 12px -6px;
      border-radius: 12px 12px 0 0;
      background: linear-gradient(125deg, var(--brand) 0%, var(--brand-light) 55%, #3b6f9e 100%);
      color: #fff;
      position: relative;
      overflow: hidden;
    }
    header::after {
      content: "";
      position: absolute;
      right: -20%;
      top: -40%;
      width: 55%;
      height: 180%;
      background: radial-gradient(ellipse, rgba(255,255,255,0.12) 0%, transparent 70%);
      pointer-events: none;
    }
    .logo-wrap {
      background: #fff;
      border-radius: 10px;
      padding: 6px 10px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.12);
      flex-shrink: 0;
      position: relative;
      z-index: 1;
    }
    header img { height: 42px; width: auto; object-fit: contain; display: block; }
    .brand { flex: 1; position: relative; z-index: 1; }
    .brand .tag {
      display: inline-block;
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      opacity: 0.92;
      margin-bottom: 4px;
      color: rgba(255,255,255,0.9);
    }
    .brand h1 {
      margin: 0;
      font-size: 1.35rem;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #fff;
      text-shadow: 0 1px 2px rgba(0,0,0,0.15);
    }
    .brand p {
      margin: 5px 0 0;
      font-size: 9px;
      color: rgba(255,255,255,0.88);
      line-height: 1.35;
      max-width: 42em;
    }
    .exam-panel {
      background: linear-gradient(180deg, var(--soft) 0%, #fff 100%);
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 10px 12px;
      margin-bottom: 12px;
    }
    .exam-panel .panel-title {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: var(--brand);
      margin: 0 0 8px;
    }
    .prova-titulo-doc { margin: 0 0 10px; padding-bottom: 8px; border-bottom: 1px dashed var(--line); }
    .lbl-mini {
      display: block;
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
      margin-bottom: 4px;
    }
    .titulo-txt { font-size: 12px; font-weight: 800; color: var(--brand); line-height: 1.3; display: block; }
    .exam-meta { display: flex; gap: 14px; align-items: flex-end; flex-wrap: nowrap; }
    .exam-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .exam-field .lbl {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .exam-line {
      border-bottom: 2px solid var(--brand);
      min-height: 16px;
      border-radius: 2px 2px 0 0;
      background: linear-gradient(180deg, rgba(30,58,95,0.04) 0%, transparent 100%);
      padding: 2px 0 4px;
    }
    .exam-prefill .prefill-txt { font-size: 11px; font-weight: 600; color: var(--ink); word-break: break-word; }
    .exam-prefill .prefill-empty { color: var(--muted); font-weight: 500; }
    .exam-field.mat { flex: 1.1; min-width: 0; }
    .exam-field.turma { flex: 1; min-width: 0; }
    .exam-field.dt { width: 48mm; flex-shrink: 0; }
    .exam-field.prof { width: 42mm; flex-shrink: 0; }
    .aluno-id-row {
      display: flex;
      gap: 14px;
      align-items: flex-end;
      margin: 0 0 12px;
    }
    .aluno-id-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }
    .aluno-id-field.nome-field { flex: 1 1 auto; }
    .aluno-id-field.ra-field { flex: 0 0 52mm; }
    .aluno-id-line {
      border-bottom: 2px solid #334155;
      min-height: 24px;
      border-radius: 2px 2px 0 0;
      background: linear-gradient(180deg, rgba(15, 23, 42, 0.03) 0%, transparent 100%);
    }
    .avisos {
      border: 1px solid var(--line);
      border-left: 5px solid var(--brand);
      border-radius: 0 10px 10px 0;
      background: linear-gradient(90deg, var(--accent) 0%, #fff 18%);
      padding: 8px 12px 8px 14px;
      margin-bottom: 12px;
      font-size: 9px;
      line-height: 1.4;
      color: var(--ink);
    }
    .avisos .avisos-title {
      font-size: 10px;
      font-weight: 800;
      color: var(--brand);
      margin: 0 0 5px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .avisos .avisos-title::before {
      content: "";
      width: 8px;
      height: 8px;
      background: var(--brand);
      border-radius: 50%;
      flex-shrink: 0;
    }
    .avisos ul { margin: 0; padding-left: 16px; }
    .avisos li { margin: 0 0 3px; }
    .avisos li:last-child { margin-bottom: 0; }
    .avisos strong { color: var(--brand); font-weight: 700; }
    .section-head {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin: 12px 0 8px;
      padding-bottom: 4px;
      border-bottom: 2px solid var(--brand);
    }
    .section-head:first-of-type { margin-top: 4px; }
    .section-head h2 {
      margin: 0;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--brand);
    }
    .section-head span { font-size: 9px; color: var(--muted); }
    .blk-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--brand);
      margin: 8px 0 3px;
    }
    .blk-label:first-of-type { margin-top: 0; }
    .blk-hint { font-size: 9px; color: var(--muted); margin: 0 0 5px; }
    .row-boxes { display: flex; flex-wrap: wrap; gap: 3px; margin-bottom: 4px; }
    .sq {
      display: inline-block;
      width: 14px;
      height: 17px;
      border: 1.5px solid #334155;
      border-radius: 4px;
      flex: 0 0 auto;
      background: #fff;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.9);
    }
    .gab-section {
      margin-top: 0;
      padding-top: 0;
      border-top: none;
      flex: 0 0 auto;
    }
    h2.gabarito {
      margin: 0 0 4px;
      font-size: 13px;
      font-weight: 800;
      color: var(--brand);
      letter-spacing: 0.04em;
    }
    .instr { font-size: 9.5px; color: var(--muted); margin: 0 0 6px; line-height: 1.3; }
    /** Gabarito em uma única tabela (linhas = questões, colunas = A–E). */
    .gab-wrap {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      justify-content: flex-start;
      width: 100%;
      gap: 0;
    }
    /**
     * Área OMR em largura total (como identificação e painel).
     * Quadrados pretos nos cantos externos do tracejado; tabela com margem interna para não encostar neles.
     */
    .gab-wrap.omr-gab-wrap {
      position: relative;
      width: 100%;
      /** Recua o tracejado + fiduciais da borda do cartão — evita corte na impressão. */
      padding: 0 3mm;
      box-sizing: border-box;
      border: 1px dashed rgba(30, 58, 95, 0.25);
      border-radius: 10px;
      background: linear-gradient(180deg, #fafbff 0%, #fff 100%);
    }
    .omr-fid {
      position: absolute;
      width: 4.5mm;
      height: 4.5mm;
      background: #0f172a;
      z-index: 3;
      pointer-events: none;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .omr-fid-tl { left: 0; top: 0; }
    .omr-fid-tr { right: 0; top: 0; }
    .omr-fid-br { right: 0; bottom: 0; }
    .omr-fid-bl { left: 0; bottom: 0; }
    .gab-col {
      flex: 0 0 auto;
      width: calc(100% - 14mm);
      max-width: calc(100% - 14mm);
      /** Margem direita um pouco maior que a esquerda — coluna E não encosta no tracejado. */
      margin: 5mm 8.5mm 5mm 5.5mm;
      border: 1px solid var(--line);
      border-radius: 10px;
      overflow: hidden;
      background: #fff;
      position: relative;
      z-index: 2;
    }
    table.bubbles {
      width: 100%;
      max-width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      font-size: 14px;
    }
    table.bubbles td {
      border: 1px solid var(--line);
      text-align: center;
      vertical-align: middle;
      padding: 6px 4px;
    }
    table.bubbles tbody tr:first-child td:first-child { border-radius: 8px 0 0 0; }
    table.bubbles tbody tr:first-child td:last-child { border-radius: 0 8px 0 0; }
    table.bubbles tbody tr:last-child td:first-child { border-radius: 0 0 0 8px; }
    table.bubbles tbody tr:last-child td:last-child { border-radius: 0 0 8px 0; }
    table.bubbles tbody tr:nth-child(even) td { background: #f8fafc; }
    /** Coluna da questão ~8%; A–E dividem o restante em partes iguais (evita coluna E espremida na lateral). */
    td.qnum {
      font-weight: 800;
      width: 8%;
      min-width: 26px;
      max-width: 36px;
      font-size: 14px;
      color: var(--brand);
      background: #f1f5f9 !important;
      padding: 6px 2px !important;
      white-space: nowrap;
    }
    td.opt {
      width: 18.4%;
      min-width: 0;
      padding-left: 2px !important;
      padding-right: 2px !important;
      overflow: hidden;
    }
    .bubble-cell {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 2px;
      max-width: 100%;
      min-width: 0;
    }
    .bubble {
      display: inline-block;
      width: 20px;
      height: 20px;
      border: 2px solid #1e293b;
      border-radius: 50%;
      vertical-align: middle;
      flex-shrink: 0;
      background: #fff;
    }
    .bubble-marcada {
      background: #1e293b;
      box-shadow: inset 0 0 0 4px #fff;
      border-color: #0f172a;
    }
    .lbl {
      display: inline;
      font-size: 10.5px;
      margin: 0;
      color: var(--muted);
      font-weight: 700;
      line-height: 1;
    }
    .legenda-prof {
      margin-top: 8px;
      font-size: 10px;
      color: var(--brand);
      font-weight: 600;
      text-align: center;
      letter-spacing: 0.04em;
    }
    .legenda-prof span.amostra {
      display: inline-block;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #1e293b;
      vertical-align: middle;
      margin-right: 5px;
      box-shadow: inset 0 0 0 4px #fff;
      border: 2px solid #0f172a;
    }
    .questoes-wrap { padding: 4px 4px 0; }
    .questao {
      page-break-inside: avoid;
      break-inside: avoid;
      margin-bottom: 14px;
      border-left: 3px solid var(--brand);
      padding: 8px 10px 8px 12px;
      background: #fbfbff;
      border-radius: 0 10px 10px 0;
    }
    .qnum-head {
      font-size: 10px;
      font-weight: 800;
      color: var(--brand);
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin: 0 0 4px;
    }
    .qenun { font-size: 11px; line-height: 1.45; color: var(--ink); margin: 0 0 8px; }
    .qimg-wrap { margin: 0 0 8px; text-align: center; }
    .qimg-wrap img {
      max-width: 100%;
      height: auto;
      border: 1px solid var(--line);
      border-radius: 6px;
      object-fit: contain;
      display: inline-block;
    }
    .qalts { display: flex; flex-direction: column; gap: 4px; }
    .qalt {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      font-size: 10.5px;
      line-height: 1.4;
      padding: 3px 6px;
      border-radius: 5px;
    }
    .qalt .letra {
      font-weight: 800;
      color: var(--brand);
      flex-shrink: 0;
      min-width: 14px;
    }
    .qalt.correta {
      background: rgba(46, 125, 50, 0.10);
      border: 1px dashed #2e7d32;
    }
    .qalt.correta .letra { color: #1b5e20; }
    .gabarito-final {
      margin-top: 14px;
      padding: 10px 12px;
      border: 1px dashed var(--brand);
      border-radius: 8px;
      background: var(--soft);
    }
    .gabarito-final h3 {
      margin: 0 0 6px;
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--brand);
    }
    .gabarito-final .resp-lista {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      font-size: 10px;
      color: var(--ink);
      font-weight: 600;
    }
    .gabarito-final .resp-lista span.r {
      background: #fff;
      border: 1px solid var(--line);
      border-radius: 5px;
      padding: 2px 6px;
    }
    .gabarito-final .resp-lista span.r b { color: var(--brand); }
    footer {
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1px solid var(--line);
      font-size: 8px;
      color: var(--muted);
      text-align: center;
      letter-spacing: 0.02em;
      break-inside: avoid;
      page-break-inside: avoid;
      flex-shrink: 0;
    }
    .pdf-completo .cover {
      page-break-after: always;
      break-after: page;
    }
    .quebra {
      page-break-before: auto;
      break-before: auto;
    }
    @media print {
      html { height: 100%; }
      body {
        padding: 0;
        margin: 0;
        background: #fff;
        font-size: 10px;
        width: 100%;
        min-height: 100%;
      }
      .sheet {
        max-width: none;
        width: 100%;
        margin: 0;
        min-height: calc(297mm - 8mm);
        box-sizing: border-box;
      }
      .page-card {
        box-shadow: none;
        border-radius: 6px;
        padding: 6mm 8mm 5mm 8mm;
        width: 100%;
        box-sizing: border-box;
      }
      .pdf-completo .page-card.cover {
        min-height: 0;
        height: auto;
        max-height: none;
        page-break-before: avoid;
        break-before: avoid;
        page-break-after: always;
        break-after: page;
      }
      /** Evita cortar a tabela/gabarito perto da borda direita no PDF. */
      .page-main { flex: 1; min-height: 0; overflow: visible; }
      .page-main.capa-layout { min-height: calc(281mm - 18mm); }
      .capa-spacer { min-height: 8mm; }
      header { padding: 8px 10px; margin: -4px -4px 8px -4px; }
      header img { height: 36px; }
      .brand h1 { font-size: 1.05rem; }
      .brand p { font-size: 8px; margin-top: 3px; }
      .exam-panel { padding: 8px 10px; margin-bottom: 8px; }
      .exam-panel .panel-title { margin-bottom: 6px; }
      .exam-line { min-height: 14px; }
      .aluno-id-row { margin-bottom: 8px; gap: 10px; }
      .aluno-id-line { min-height: 20px; }
      .avisos { padding: 6px 10px; margin-bottom: 8px; font-size: 8.5px; }
      .avisos li { margin-bottom: 2px; }
      .section-head { margin: 8px 0 6px; }
      .blk-label { margin: 6px 0 2px; }
      .blk-hint { margin-bottom: 3px; font-size: 8px; }
      .row-boxes { margin-bottom: 2px; }
      .sq { width: 13px; height: 16px; }
      .gab-section { margin-top: 0; padding-top: 0; }
      .instr { margin-bottom: 4px; font-size: 9px; line-height: 1.25; }
      h2.gabarito { font-size: 11px; margin-bottom: 3px; }
      .gab-wrap.omr-gab-wrap { padding: 0 2.5mm; }
      .gab-col {
        width: calc(100% - 13mm);
        max-width: calc(100% - 13mm);
        margin: 4mm 8mm 4mm 5mm;
      }
      table.bubbles { font-size: 13px; }
      table.bubbles td { padding: 4px 2px; }
      td.qnum {
        width: 8%;
        min-width: 24px;
        max-width: 32px;
        font-size: 12px;
        padding: 4px 1px !important;
      }
      td.opt {
        width: 18.4%;
        min-width: 0;
        padding-left: 2px !important;
        padding-right: 2px !important;
      }
      .bubble { width: 16px; height: 16px; border-width: 2px; }
      .bubble-marcada { box-shadow: inset 0 0 0 2px #fff; }
      .lbl { font-size: 8px; }
      .legenda-prof { font-size: 9px; margin-top: 6px; }
      .legenda-prof span.amostra { width: 18px; height: 18px; box-shadow: inset 0 0 0 2px #fff; border-width: 2px; }
      .omr-fid { width: 4mm; height: 4mm; }
      footer { margin-top: 4px; padding-top: 4px; font-size: 7.5px; page-break-before: avoid; }
      .no-print { display: none; }
    }
    `;
}

function montarCapaTopo(p, opts) {
    const versaoProfessor = Boolean(opts?.versaoProfessor);
    const logoDataUrl = getLogoDataUrl();
    const titulo = (p?.titulo || '').trim();
    const tituloBloco = titulo
        ? `<p class="prova-titulo-doc"><span class="lbl-mini">Título da prova</span><span class="titulo-txt">${escapeHtml(titulo)}</span></p>`
        : '';
    const subtituloHeader = versaoProfessor
        ? '<p>Identificação e gabarito oficial — versão do professor com respostas marcadas.</p>'
        : '<p>Escreva nome e RA abaixo dos dados da prova; marque o gabarito com atenção (correção por imagem).</p>';

    const blocoIdentAluno = versaoProfessor
        ? ''
        : `
    <div class="aluno-id-row" aria-label="Identificação do aluno">
      <div class="aluno-id-field nome-field">
        <span class="lbl">Nome completo</span>
        <div class="aluno-id-line"></div>
      </div>
      <div class="aluno-id-field ra-field">
        <span class="lbl">RA</span>
        <div class="aluno-id-line"></div>
      </div>
    </div>`;

    return `
    <div class="page-flow capa-top">
    <header>
      <div class="logo-wrap">
        <img src="${logoDataUrl}" alt="UniCheck" />
      </div>
      <div class="brand">
        <span class="tag">UniCheck</span>
        <h1>Capa de prova${versaoProfessor ? ' — gabarito oficial' : ''}</h1>
        ${subtituloHeader}
      </div>
    </header>

    <div class="exam-panel">
      <p class="panel-title">Dados da prova (preenchimento institucional)</p>
      ${tituloBloco}
      <div class="exam-meta">
        <div class="exam-field mat">
          <span class="lbl">Matéria</span>
          <div class="exam-line exam-prefill">${prefillOrDash(p?.materia)}</div>
        </div>
        <div class="exam-field turma">
          <span class="lbl">Turma</span>
          <div class="exam-line exam-prefill">${prefillOrDash(textoTurmaCapa(p))}</div>
        </div>
        <div class="exam-field dt">
          <span class="lbl">Data</span>
          <div class="exam-line exam-prefill">${prefillOrDash(p?.dataTexto)}</div>
        </div>
        <div class="exam-field prof">
          <span class="lbl">Professor</span>
          <div class="exam-line exam-prefill">${prefillOrDash(p?.professorNome)}</div>
        </div>
      </div>
    </div>

    ${blocoIdentAluno}

    <div class="avisos">
      <p class="avisos-title">Avisos importantes</p>
      <ul>
        <li>Escreva <strong>nome completo</strong> e <strong>RA</strong> com caneta nas linhas logo acima, em <strong>letras maiúsculas</strong> (nome) e algarismos/letras legíveis (RA).</li>
        <li>No gabarito, marque <strong>apenas uma</strong> alternativa por questão; preencha o círculo por completo com caneta preta ou azul.</li>
        <li>Evite dobras, borrões ou marcas fora das áreas indicadas — isso prejudica a leitura automática.</li>
        <li>Na foto para correção, mantenha boa luz e enquadre <strong>somente o gabarito</strong> nítido e paralelo à câmera.</li>
        <li>Os <strong>quatro quadrados pretos</strong> ficam nos <strong>cantos externos</strong> da moldura tracejada do gabarito (largura da folha); não os cubra nem corte a moldura fora da foto.</li>
      </ul>
    </div>
    </div>`;
}

function montarCapaGabarito(p, opts) {
    const numQ = Number(opts?.numeroQuestoes) > 0 ? Number(opts.numeroQuestoes) : NUM_QUESTOES_DEFAULT;
    const gabaritoPreenchido = Array.isArray(opts?.gabarito) ? opts.gabarito : null;
    const versaoProfessor = Boolean(opts?.versaoProfessor);
    const tableGabarito = bubbleTable(1, numQ, gabaritoPreenchido);

    const legendaProfessor = versaoProfessor
        ? '<p class="legenda-prof"><span class="amostra"></span>Bolha preenchida indica a alternativa correta (uso interno do professor).</p>'
        : '';

    return `
    <div class="page-flow capa-gab">
    <div class="gab-section">
      <h2 class="gabarito">Gabarito — ${numQ} questões</h2>
      <p class="instr">${versaoProfessor
            ? 'Versão do professor: uma tabela única (linhas 1–' +
              numQ +
              ', colunas A–E); a bolha preenchida indica a resposta oficial.'
            : 'Uma tabela única: cada linha é uma questão (1–' +
              numQ +
              ') e as colunas são A–E. Marque só uma alternativa por linha.'}</p>

      <div class="gab-wrap omr-gab-wrap" aria-label="Área do gabarito com marcas de alinhamento OMR">
        <span class="omr-fid omr-fid-tl" aria-hidden="true"></span>
        <span class="omr-fid omr-fid-tr" aria-hidden="true"></span>
        <span class="omr-fid omr-fid-br" aria-hidden="true"></span>
        <span class="omr-fid omr-fid-bl" aria-hidden="true"></span>
        <div class="gab-col">${tableGabarito}</div>
      </div>
      ${legendaProfessor}
    </div>
    </div>`;
}

/** @deprecated Use montarCapaTopo + montarCapaGabarito */
function montarBlocoCapa(p, opts) {
    return `${montarCapaTopo(p, opts)}${montarCapaGabarito(p, opts)}`;
}

/**
 * @param {{ materia?: string, nome_turma?: string, turno_turma?: string, dataTexto?: string, professorNome?: string, titulo?: string }} p
 * @param {{ numeroQuestoes?: number, gabarito?: string[], versaoProfessor?: boolean }} [opts]
 * @returns {string}
 */
function montarHtmlCapaProva(p, opts) {
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>UniCheck — Capa de prova</title>
  <style>${estiloComum()}</style>
</head>
<body>
  <div class="sheet">
    <p class="no-print" style="font-size:10px;color:#475569;margin:0 0 10px;">
      Para PDF: <strong>Ctrl+P</strong> → <strong>Salvar como PDF</strong>.
    </p>
    <div class="page-card cover">
    <div class="page-main capa-layout">
    ${montarCapaTopo(p || {}, opts || {})}
    <div class="page-spacer capa-spacer" aria-hidden="true"></div>
    ${montarCapaGabarito(p || {}, opts || {})}
    </div>

    <footer>UniCheck · documento A4 · capa e folha de respostas objetivas</footer>
    </div>
  </div>
</body>
</html>`;
}

function montarBlocoQuestoes(questoes, versaoProfessor) {
    const lista = Array.isArray(questoes) ? questoes : [];
    if (!lista.length) {
        return '<p class="qenun"><em>Esta prova ainda não possui questões cadastradas.</em></p>';
    }
    const blocos = lista.map((q, i) => {
        const n = i + 1;
        const enun = escapeHtml(q.enunciado || '');
        const correta = String(q.alternativa_correta || '').toUpperCase().charAt(0);
        const textos = [q.opcao_a, q.opcao_b, q.opcao_c, q.opcao_d, q.opcao_e];
        const opts = OPCOES.map((L, k) => {
            const txt = escapeHtml(textos[k] || '');
            const isCorreta = versaoProfessor && L === correta;
            return `<div class="qalt${isCorreta ? ' correta' : ''}"><span class="letra">${L})</span><span>${txt}</span></div>`;
        }).join('');
        const imgSrc = normalizarImagemSrc(q.imagem);
        const altura = normalizarAlturaImagem(q.imagem_altura);
        const imgBloco = imgSrc
            ? `<div class="qimg-wrap"><img src="${imgSrc}" alt="Imagem da questão ${n}" style="max-width:100%;width:auto;height:auto;max-height:${altura.px}px;object-fit:contain;display:block;margin:0 auto" /></div>`
            : '';
        return `<div class="questao">
        <p class="qnum-head">Questão ${n}</p>
        <p class="qenun">${enun}</p>
        ${imgBloco}
        <div class="qalts">${opts}</div>
      </div>`;
    }).join('\n');

    let gabaritoFinal = '';
    if (versaoProfessor) {
        const respostas = lista.map((q, i) => {
            const g = String(q.alternativa_correta || '').toUpperCase().charAt(0) || '—';
            return `<span class="r">Q${i + 1}: <b>${escapeHtml(g)}</b></span>`;
        }).join('');
        gabaritoFinal = `<div class="gabarito-final">
        <h3>Gabarito completo (uso interno)</h3>
        <div class="resp-lista">${respostas}</div>
      </div>`;
    }

    return `<div class="questoes-wrap">${blocos}${gabaritoFinal}</div>`;
}

/**
 * Monta HTML completo: capa + questões. A capa do professor já vem com as bolhas preenchidas
 * e cada questão correta destacada.
 * @param {object} p Dados da prova (titulo, nome_materia, nome_turma, turno_turma, dt_criacao, professorNome).
 * @param {Array<object>} questoes Lista de questões (enunciado, opcao_a..e, alternativa_correta, imagem, imagem_altura).
 * @param {{ versaoProfessor?: boolean }} [opts]
 */
function montarHtmlProvaCompleta(p, questoes, opts) {
    const versaoProfessor = Boolean(opts?.versaoProfessor);
    const lista = Array.isArray(questoes) ? questoes : [];
    const gabarito = versaoProfessor
        ? lista.map((q) => String(q?.alternativa_correta || '').toUpperCase().charAt(0))
        : null;
    const dadosCapa = {
        materia: p?.nome_materia || p?.materia || '',
        nome_turma: p?.nome_turma || '',
        turno_turma: p?.turno_turma || '',
        dataTexto:
            p?.dataTexto ||
            (p?.data_prova
                ? formatarDataProvaCapa(p.data_prova)
                : dtBr.formatarDataHoraBr(p?.dt_criacao, { soData: true, vazio: '' })),
        professorNome: p?.professorNome || p?.nome_professor || '',
        titulo: p?.titulo || '',
    };
    const tituloPag = `UniCheck — ${escapeHtml(p?.titulo || 'Prova')}${versaoProfessor ? ' (professor)' : ''}`;
    const subTitulo = `${escapeHtml(p?.nome_materia || '')} · ${escapeHtml(p?.nome_turma || '')}${
        p?.turno_turma ? ` (${escapeHtml(p.turno_turma)})` : ''
    }`;

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${tituloPag}</title>
  <style>${estiloComum()}</style>
</head>
<body>
  <div class="sheet pdf-completo">
    <div class="page-card cover">
      <div class="page-main capa-layout">
        ${montarCapaTopo(dadosCapa, { numeroQuestoes: lista.length, gabarito, versaoProfessor })}
        <div class="page-spacer capa-spacer" aria-hidden="true"></div>
        ${montarCapaGabarito(dadosCapa, { numeroQuestoes: lista.length, gabarito, versaoProfessor })}
      </div>
      <footer>UniCheck · capa de prova${versaoProfessor ? ' (versão professor)' : ''} · ${subTitulo}</footer>
    </div>

    <div class="page-card quebra">
      <div class="page-main">
        <header>
          <div class="logo-wrap">
            <img src="${getLogoDataUrl()}" alt="UniCheck" />
          </div>
          <div class="brand">
            <span class="tag">${versaoProfessor ? 'Versão do professor' : 'Caderno de questões'}</span>
            <h1>${escapeHtml(p?.titulo || 'Prova')}</h1>
            <p>${subTitulo}${dadosCapa.dataTexto ? ` · ${escapeHtml(dadosCapa.dataTexto)}` : ''}</p>
          </div>
        </header>
        ${montarBlocoQuestoes(lista, versaoProfessor)}
      </div>
      <footer>UniCheck · ${subTitulo}${versaoProfessor ? ' · gabarito do professor' : ''}</footer>
    </div>
  </div>
</body>
</html>`;
}

/** Data da prova na capa/PDF (coluna SQL DATE — sem deslocar fuso). */
function formatarDataProvaCapa(dt) {
    return dtBr.formatarDataSqlSomenteData(dt, { vazio: '' });
}

module.exports = {
    montarHtmlCapaProva,
    montarHtmlProvaCompleta,
    formatarDataProvaCapa,
    escapeHtml,
    getLogoDataUrl,
    ALTURAS_IMAGEM,
    normalizarAlturaImagem,
    normalizarImagemSrc,
    normalizarImagemQuestaoDb,
};
