/**
 * Gera material de revisão (HTML + PDF) para a prova de Estrutura de Dados.
 * Fonte: Teste/Perguntas.txt
 *
 * Uso:
 *   node Teste/gerar-revisao-estrutura-dados.js
 *   node Teste/gerar-revisao-estrutura-dados.js --pdf
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const DIR = __dirname;
const PERGUNTAS_PATH = path.join(DIR, 'Perguntas.txt');
const HTML_PATH = path.join(DIR, 'Revisao_Estrutura_de_Dados.html');
const PDF_PATH = path.join(DIR, 'Revisao_Estrutura_de_Dados.pdf');
const RAIZ = path.join(DIR, '..');
const querPdf = process.argv.includes('--pdf');

function parsePerguntas(text) {
    const parts = text.split(/\r?\nGabarito\r?\n/i);
    const body = parts[0] || '';
    const gabPart = parts[1] || '';
    const gabarito = {};
    for (const line of gabPart.split(/\r?\n/)) {
        const m = line.trim().match(/^(\d+)\s*[–\-]\s*([A-E])/i);
        if (m) gabarito[Number(m[1])] = m[2].toUpperCase();
    }

    const lines = body.split(/\r?\n/);
    const questoes = [];
    let current = null;
    let section = null;

    for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const qStart = line.match(/^(\d+)\)\s*(.*)$/);
        if (qStart) {
            if (current) questoes.push(current);
            current = { num: Number(qStart[1]), enunciado: qStart[2], opcoes: {} };
            section = 'enunciado';
            continue;
        }
        const opt = line.match(/^([A-E])\)\s*(.*)$/i);
        if (opt && current) {
            section = opt[1].toUpperCase();
            current.opcoes[section] = opt[2];
            continue;
        }
        if (!current) continue;
        if (section === 'enunciado') {
            current.enunciado = `${current.enunciado}\n${line}`.trim();
        } else if (section) {
            current.opcoes[section] = `${current.opcoes[section] || ''} ${line}`.trim();
        }
    }
    if (current) questoes.push(current);

    return questoes.map((q) => ({
        ...q,
        correta: gabarito[q.num] || '?',
    }));
}

function escapeHtml(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function blocoQuestao(q, { mostrarGabarito = false } = {}) {
    const ops = ['A', 'B', 'C', 'D', 'E']
        .map((L) => {
            const txt = q.opcoes[L] || '';
            const marca = mostrarGabarito && q.correta === L ? ' <strong class="certa">✓</strong>' : '';
            return `<li><span class="letra">${L})</span> ${escapeHtml(txt)}${marca}</li>`;
        })
        .join('\n');
    const enu = escapeHtml(q.enunciado).replace(/\n/g, '<br/>');
    return `
    <article class="questao">
      <h3>Questão ${q.num}</h3>
      <p class="enunciado">${enu}</p>
      <ol class="alternativas" type="A">${ops}</ol>
    </article>`;
}

function gerarHtml(questoes) {
    const dataGeracao = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const blocosPratica = questoes.map((q) => blocoQuestao(q)).join('\n');
    const blocosGabarito = questoes.map((q) => blocoQuestao(q, { mostrarGabarito: true })).join('\n');
    const tabelaGabarito = questoes
        .map((q) => `<tr><td>${q.num}</td><td class="letra-gab">${q.correta}</td></tr>`)
        .join('\n');

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Revisão — Estrutura de Dados</title>
  <style>
    @page { size: A4; margin: 18mm 16mm 20mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Calibri, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.45;
      color: #1a1a1a;
      max-width: 210mm;
      margin: 0 auto;
      padding: 12px 8px 24px;
    }
    .capa {
      text-align: center;
      padding: 28px 16px 32px;
      border-bottom: 3px solid #3949AB;
      margin-bottom: 24px;
    }
    .capa h1 {
      font-size: 22pt;
      color: #1A237E;
      margin: 0 0 8px;
      letter-spacing: -0.02em;
    }
    .capa .sub { font-size: 13pt; color: #3949AB; font-weight: 600; margin-bottom: 16px; }
    .capa .meta { font-size: 10pt; color: #546E7A; }
    .badge {
      display: inline-block;
      background: #E8EAF6;
      color: #3949AB;
      font-size: 9pt;
      font-weight: 700;
      padding: 4px 12px;
      border-radius: 999px;
      margin-top: 12px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    h2 {
      font-size: 14pt;
      color: #1A237E;
      border-left: 4px solid #3949AB;
      padding-left: 10px;
      margin: 28px 0 14px;
      page-break-after: avoid;
    }
    .resumo {
      background: #F5F7FA;
      border: 1px solid #CFD8DC;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 20px;
    }
    .resumo ul { margin: 8px 0 0 18px; padding: 0; }
    .resumo li { margin-bottom: 6px; }
    .dica {
      background: #FFF8E1;
      border-left: 4px solid #FFA000;
      padding: 10px 14px;
      margin: 16px 0;
      font-size: 10pt;
    }
    .questao {
      margin-bottom: 18px;
      padding-bottom: 14px;
      border-bottom: 1px solid #ECEFF1;
      page-break-inside: avoid;
    }
    .questao h3 {
      font-size: 11pt;
      color: #3949AB;
      margin: 0 0 8px;
    }
    .enunciado { margin: 0 0 10px; }
    .alternativas {
      margin: 0;
      padding-left: 0;
      list-style: none;
    }
    .alternativas li {
      margin-bottom: 5px;
      padding-left: 4px;
    }
    .letra { font-weight: 700; color: #37474F; margin-right: 4px; }
    .certa { color: #2E7D32; }
    table.gabarito-resumo {
      width: 100%;
      max-width: 280px;
      border-collapse: collapse;
      margin: 12px 0 20px;
      font-size: 11pt;
    }
    table.gabarito-resumo th, table.gabarito-resumo td {
      border: 1px solid #B0BEC5;
      padding: 6px 12px;
      text-align: center;
    }
    table.gabarito-resumo th { background: #E8EAF6; color: #1A237E; }
    .letra-gab { font-weight: 800; color: #2E7D32; }
    .page-break { page-break-before: always; }
    .rodape {
      margin-top: 32px;
      padding-top: 12px;
      border-top: 1px solid #CFD8DC;
      font-size: 9pt;
      color: #78909C;
      text-align: center;
    }
    @media print {
      .print-hint { display: none; }
      body { padding: 0; }
    }
    .print-hint {
      background: #E3F2FD;
      border: 1px solid #1565C0;
      padding: 12px;
      border-radius: 8px;
      margin-bottom: 20px;
      font-size: 10pt;
    }
  </style>
</head>
<body>
  <div class="print-hint">
    <strong>Salvar como PDF:</strong> Ctrl+P → destino <em>Salvar como PDF</em> · margens padrão · gráficos de fundo ativados.
  </div>

  <header class="capa">
    <div class="badge">Material de revisão</div>
    <h1>Estrutura de Dados</h1>
    <p class="sub">Filas · Vetores · Matrizes</p>
    <p class="meta">UniCheck · ${questoes.length} questões objetivas · Gerado em ${escapeHtml(dataGeracao)}</p>
  </header>

  <section>
    <h2>O que revisar</h2>
    <div class="resumo">
      <p><strong>Conteúdos desta prova:</strong></p>
      <ul>
        <li><strong>Filas (Queue):</strong> princípio FIFO, inserção no final e remoção no início, aplicações (impressão, senhas).</li>
        <li><strong>Implementação:</strong> vetor (tamanho fixo) vs ponteiros/lista (crescimento dinâmico).</li>
        <li><strong>Vetores em C:</strong> declaração <code>int v[n]</code>, índice base 0, laço <code>for</code> para percorrer.</li>
        <li><strong>Matrizes:</strong> organização em linhas e colunas, declaração <code>int m[lin][col]</code>, acesso <code>m[i][j]</code>.</li>
      </ul>
    </div>
    <div class="dica">
      <strong>Dica:</strong> Responda todas as questões abaixo <em>sem consultar o gabarito</em>. Depois confira na seção final e revise os tópicos em que errou.
    </div>
  </section>

  <section>
    <h2>Questões para prática</h2>
    ${blocosPratica}
  </section>

  <section class="page-break">
    <h2>Gabarito resumido</h2>
    <table class="gabarito-resumo">
      <thead><tr><th>Questão</th><th>Resposta</th></tr></thead>
      <tbody>${tabelaGabarito}</tbody>
    </table>

    <h2>Gabarito comentado</h2>
    <p style="font-size:10pt;color:#546E7A;margin-bottom:16px;">Alternativa correta marcada com ✓ em cada questão.</p>
    ${blocosGabarito}
  </section>

  <footer class="rodape">
    UniCheck — Revisão Estrutura de Dados · Uso acadêmico · Não divulgar durante a prova.
  </footer>
</body>
</html>`;
}

async function gerarPdf(htmlPath, pdfPath) {
    let mdToPdfFn;
    try {
        ({ mdToPdf: mdToPdfFn } = require('md-to-pdf'));
    } catch {
        console.log('[UniCheck] Instalando md-to-pdf (pode demorar na 1ª vez)...');
        execSync('npm install md-to-pdf --no-save', { cwd: RAIZ, stdio: 'inherit', timeout: 300000 });
        ({ mdToPdf: mdToPdfFn } = require('md-to-pdf'));
    }
    const html = fs.readFileSync(htmlPath, 'utf8');
    console.log('[UniCheck] Gerando PDF...');
    await mdToPdfFn(
        { content: html },
        {
            dest: pdfPath,
            pdf_options: {
                format: 'A4',
                printBackground: true,
                margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
            },
        },
    );
    return fs.existsSync(pdfPath);
}

async function main() {
    if (!fs.existsSync(PERGUNTAS_PATH)) {
        console.error('Arquivo não encontrado:', PERGUNTAS_PATH);
        process.exit(1);
    }
    const questoes = parsePerguntas(fs.readFileSync(PERGUNTAS_PATH, 'utf8'));
    if (!questoes.length) {
        console.error('Nenhuma questão parseada em Perguntas.txt');
        process.exit(1);
    }

    const html = gerarHtml(questoes);
    fs.writeFileSync(HTML_PATH, html, 'utf8');
    console.log('[UniCheck] HTML:', HTML_PATH);
    console.log('[UniCheck]', questoes.length, 'questões incluídas.');

    if (querPdf) {
        try {
            const ok = await gerarPdf(HTML_PATH, PDF_PATH);
            if (ok) console.log('[UniCheck] PDF:', PDF_PATH);
            else throw new Error('PDF não criado');
        } catch (e) {
            console.warn('[UniCheck] PDF automático falhou:', e.message || e);
            console.warn('[UniCheck] Abra o HTML no navegador e use Ctrl+P → Salvar como PDF.');
        }
    } else {
        console.log('[UniCheck] Para PDF: node Teste/gerar-revisao-estrutura-dados.js --pdf');
    }
}

main();
