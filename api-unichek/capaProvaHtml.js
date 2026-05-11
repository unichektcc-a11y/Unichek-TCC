/**
 * HTML da capa oficial (OMR) — mesma folha usada em documentação/capa-prova-unicheck.
 * Matéria, data, professor e título vêm da prova criada no banco.
 */
const fs = require('fs');
const path = require('path');

const NUM_QUESTOES = 10;
const OPCOES = ['A', 'B', 'C', 'D', 'E'];

let logoDataUrlCache = null;

function getLogoDataUrl() {
    if (logoDataUrlCache !== null) return logoDataUrlCache;
    const logoPath = path.join(__dirname, '..', 'app-unichek', 'imgs', 'APPlogo1.png');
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

function cells(n) {
    return Array.from({ length: n }, () => '<span class="sq"></span>').join('');
}

function bubbleRow(q) {
    const tds = OPCOES.map(
        (o) => `
          <td class="opt"><span class="bubble"></span><span class="lbl">${o}</span></td>`,
    ).join('');
    return `        <tr><td class="qnum">${q}</td>${tds}</tr>`;
}

function bubbleTable(startQ, endQ) {
    const rows = [];
    for (let q = startQ; q <= endQ; q++) rows.push(bubbleRow(q));
    return `<table class="bubbles" aria-label="Gabarito questões ${startQ} a ${endQ}">
      <thead>
        <tr>
          <th>Q.</th>
          <th>A</th>
          <th>B</th>
          <th>C</th>
          <th>D</th>
          <th>E</th>
        </tr>
      </thead>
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

/**
 * @param {{ materia?: string, dataTexto?: string, professorNome?: string, titulo?: string }} p
 * @returns {string}
 */
function montarHtmlCapaProva(p) {
    const logoDataUrl = getLogoDataUrl();
    const half = Math.ceil(NUM_QUESTOES / 2);
    const tableLeft = bubbleTable(1, half);
    const tableRight = bubbleTable(half + 1, NUM_QUESTOES);
    const titulo = (p.titulo || '').trim();
    const tituloBloco = titulo
        ? `<p class="prova-titulo-doc"><span class="lbl-mini">Título da prova</span><span class="titulo-txt">${escapeHtml(titulo)}</span></p>`
        : '';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>UniCheck — Capa de prova</title>
  <style>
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
    @page { size: A4; margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, "Segoe UI", Roboto, Arial, sans-serif;
      color: var(--ink);
      margin: 0;
      padding: 6mm 8mm 10mm;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-size: 11px;
      line-height: 1.45;
      background: linear-gradient(165deg, #e8eef5 0%, #f8fafc 28%, #fff 100%);
    }
    .sheet { max-width: 202mm; margin: 0 auto; }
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
    .page-flow { flex: 0 0 auto; }
    .page-spacer { flex: 1 1 auto; min-height: 0; }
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
    .exam-field.mat { flex: 1; }
    .exam-field.dt { width: 54mm; flex-shrink: 0; }
    .exam-field.prof { width: 46mm; flex-shrink: 0; }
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
    .gab-section { margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--line); }
    h2.gabarito {
      margin: 0 0 4px;
      font-size: 11px;
      font-weight: 800;
      color: var(--brand);
      letter-spacing: 0.04em;
    }
    .instr { font-size: 9px; color: var(--muted); margin: 0 0 7px; line-height: 1.35; }
    .gab-wrap { display: flex; gap: 10px; align-items: flex-start; }
    .gab-col { flex: 1; min-width: 0; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: #fff; }
    table.bubbles { width: 100%; border-collapse: collapse; font-size: 9px; }
    table.bubbles th {
      text-align: center;
      font-weight: 700;
      padding: 5px 3px;
      background: var(--brand);
      color: #fff;
      border: 1px solid var(--brand);
      font-size: 9px;
      letter-spacing: 0.04em;
    }
    table.bubbles th:first-child { border-radius: 7px 0 0 0; }
    table.bubbles thead tr:first-child th:last-child { border-radius: 0 7px 0 0; }
    table.bubbles td {
      border: 1px solid var(--line);
      text-align: center;
      vertical-align: middle;
      padding: 4px 3px;
    }
    table.bubbles tbody tr:nth-child(even) td { background: #f8fafc; }
    td.qnum {
      font-weight: 800;
      width: 24px;
      font-size: 9px;
      color: var(--brand);
      background: #f1f5f9 !important;
    }
    td.opt { width: 14.5%; }
    .bubble {
      display: inline-block;
      width: 10px;
      height: 10px;
      border: 1.5px solid #1e293b;
      border-radius: 50%;
      vertical-align: middle;
      background: #fff;
    }
    .lbl { display: block; font-size: 7px; margin-top: 2px; color: var(--muted); font-weight: 600; }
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
        padding: 6mm 7mm 5mm;
        width: 100%;
        min-height: calc(297mm - 8mm);
        height: calc(297mm - 8mm);
        max-height: calc(297mm - 8mm);
        box-sizing: border-box;
      }
      .page-main { flex: 1; min-height: 0; overflow: hidden; }
      header { padding: 8px 10px; margin: -4px -4px 8px -4px; }
      header img { height: 36px; }
      .brand h1 { font-size: 1.05rem; }
      .brand p { font-size: 8px; margin-top: 3px; }
      .exam-panel { padding: 8px 10px; margin-bottom: 8px; }
      .exam-panel .panel-title { margin-bottom: 6px; }
      .exam-line { min-height: 14px; }
      .avisos { padding: 6px 10px; margin-bottom: 8px; font-size: 8.5px; }
      .avisos li { margin-bottom: 2px; }
      .section-head { margin: 8px 0 6px; }
      .blk-label { margin: 6px 0 2px; }
      .blk-hint { margin-bottom: 3px; font-size: 8px; }
      .row-boxes { margin-bottom: 2px; }
      .sq { width: 13px; height: 16px; }
      .gab-section { margin-top: 8px; padding-top: 6px; }
      .instr { margin-bottom: 5px; }
      table.bubbles th { padding: 4px 2px; font-size: 8px; }
      table.bubbles td { padding: 3px 2px; }
      .bubble { width: 9px; height: 9px; }
      .lbl { font-size: 6.5px; margin-top: 1px; }
      footer { margin-top: 4px; padding-top: 4px; font-size: 7.5px; page-break-before: avoid; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <p class="no-print" style="font-size:10px;color:#475569;margin:0 0 10px;">
      Para PDF: <strong>Ctrl+P</strong> → <strong>Salvar como PDF</strong>.
    </p>
    <div class="page-card">
    <div class="page-main">
    <div class="page-flow">
    <header>
      <div class="logo-wrap">
        <img src="${logoDataUrl}" alt="UniCheck" />
      </div>
      <div class="brand">
        <span class="tag">UniCheck</span>
        <h1>Capa de prova</h1>
        <p>Identificação e respostas oficiais — preencha com atenção (correção por imagem).</p>
      </div>
    </header>

    <div class="exam-panel">
      <p class="panel-title">Dados da prova (preenchimento institucional)</p>
      ${tituloBloco}
      <div class="exam-meta">
        <div class="exam-field mat">
          <span class="lbl">Matéria</span>
          <div class="exam-line exam-prefill">${prefillOrDash(p.materia)}</div>
        </div>
        <div class="exam-field dt">
          <span class="lbl">Data</span>
          <div class="exam-line exam-prefill">${prefillOrDash(p.dataTexto)}</div>
        </div>
        <div class="exam-field prof">
          <span class="lbl">Professor</span>
          <div class="exam-line exam-prefill">${prefillOrDash(p.professorNome)}</div>
        </div>
      </div>
    </div>

    <div class="avisos">
      <p class="avisos-title">Avisos importantes</p>
      <ul>
        <li>Preencha <strong>nome, RA e turma</strong> em <strong>LETRAS MAIÚSCULAS</strong> e algarismos, <strong>um caractere por quadrado</strong>, centralizado e sem encostar nas bordes.</li>
        <li>No gabarito, marque <strong>apenas uma</strong> alternativa por questão; preencha o círculo por completo com caneta preta ou azul.</li>
        <li>Evite dobras, borrões ou marcas fora das áreas indicadas — isso prejudica a leitura automática.</li>
        <li>Na foto para correção, mantenha boa luz e enquadre <strong>identificação + gabarito</strong> nítidos e paralelos à câmera.</li>
      </ul>
    </div>

    <div class="section-head">
      <h2>Identificação do aluno</h2>
      <span>Um caractere por quadrado · caixa alta</span>
    </div>

    <div class="blk-label">Nome completo</div>
    <p class="blk-hint">Use letras maiúsculas; deixe em branco os quadrados que sobrarem.</p>
    <div class="row-boxes">${cells(26)}</div>

    <div class="blk-label">RA</div>
    <p class="blk-hint">Apenas números ou letras do seu registro, um por quadrado.</p>
    <div class="row-boxes">${cells(12)}</div>

    <div class="blk-label">Turma</div>
    <p class="blk-hint">Código da turma em letras maiúsculas.</p>
    <div class="row-boxes">${cells(8)}</div>

    <div class="gab-section">
      <h2 class="gabarito">Gabarito — 10 questões</h2>
      <p class="instr">Marque somente a alternativa que considerar correta em cada questão.</p>

      <div class="gab-wrap">
        <div class="gab-col">${tableLeft}</div>
        <div class="gab-col">${tableRight}</div>
      </div>
    </div>
    </div>
    <div class="page-spacer" aria-hidden="true"></div>
    </div>

    <footer>UniCheck · documento A4 · capa e folha de respostas objetivas</footer>
    </div>
  </div>
</body>
</html>`;
}

function formatarDataProvaCapa(dt) {
    if (dt == null || dt === undefined) return '';
    const d = dt instanceof Date ? dt : new Date(dt);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

module.exports = {
    montarHtmlCapaProva,
    formatarDataProvaCapa,
    escapeHtml,
    getLogoDataUrl,
};
