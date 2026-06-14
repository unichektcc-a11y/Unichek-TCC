/**
 * Gera COMO-FUNCIONA.html (sempre) e opcionalmente COMO-FUNCIONA.pdf.
 *
 * Uso recomendado (rápido, não trava):
 *   node documentação/gerar-como-funciona-pdf.js
 *   → Abra COMO-FUNCIONA.html no Chrome/Edge → Ctrl+P → Salvar como PDF
 *
 * PDF automático (pode demorar na 1ª vez — baixa Chromium):
 *   node documentação/gerar-como-funciona-pdf.js --pdf
 */
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const mdPath = path.join(raiz, 'COMO-FUNCIONA.md');
const htmlPath = path.join(raiz, 'COMO-FUNCIONA.html');
const htmlDocPath = path.join(__dirname, 'COMO-FUNCIONA.html');
const pdfPath = path.join(raiz, 'COMO-FUNCIONA.pdf');
const cssPath = path.join(__dirname, 'como-funciona-pdf.css');
const querPdf = process.argv.includes('--pdf');

function garantirMarked() {
    try {
        return require('marked');
    } catch {
        console.log('[UniCheck] Instalando marked (leve, ~2s)...');
        execSync('npm install marked --no-save', { cwd: raiz, stdio: 'inherit' });
        return require('marked');
    }
}

function gerarHtml() {
    const marked = garantirMarked();
    const md = fs.readFileSync(mdPath, 'utf8');
    const css = fs.readFileSync(cssPath, 'utf8');
    const body = marked.parse(md, { gfm: true, breaks: false });

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>UniCheck — Como funciona (TCC)</title>
  <style>${css}
  @media print {
    body { font-size: 10pt; }
    h1, h2, h3 { page-break-after: avoid; }
    pre, table { page-break-inside: avoid; }
  }
  .print-hint {
    background: #e8f4fc; border: 1px solid #1a4371; padding: 12px 16px;
    border-radius: 8px; margin-bottom: 24px; font-size: 10pt;
  }
  @media print { .print-hint { display: none; } }
  </style>
</head>
<body>
  <div class="print-hint">
    <strong>Salvar como PDF:</strong> pressione <kbd>Ctrl+P</kbd> (ou Arquivo → Imprimir),
    destino <em>Salvar como PDF</em>, margens padrão, gráficos de fundo ativados.
  </div>
  ${body}
  <hr />
  <p style="font-size:9pt;color:#666;">UniCheck — documentação técnica · gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p>
</body>
</html>`;

    fs.writeFileSync(htmlPath, html, 'utf8');
    fs.writeFileSync(htmlDocPath, html, 'utf8');
    console.log('[UniCheck] HTML gerado:', htmlPath);
    console.log('[UniCheck] Cópia para estudo:', htmlDocPath);
    return htmlPath;
}

async function tentarPdf() {
    let mdToPdf;
    try {
        mdToPdf = require('md-to-pdf');
    } catch {
        console.log('[UniCheck] Instalando md-to-pdf (pode demorar — baixa Chromium)...');
        execSync('npm install md-to-pdf --no-save', {
            cwd: raiz,
            stdio: 'inherit',
            timeout: 300000,
        });
        mdToPdf = require('md-to-pdf');
    }
    const css = fs.readFileSync(cssPath, 'utf8');
    console.log('[UniCheck] Gerando PDF (aguarde até 2 min)...');
    await mdToPdf(
        { path: mdPath },
        {
            dest: pdfPath,
            pdf_options: {
                format: 'A4',
                printBackground: true,
                margin: { top: '20mm', bottom: '22mm', left: '16mm', right: '16mm' },
            },
            css,
        },
    );
    if (fs.existsSync(pdfPath)) {
        console.log('[UniCheck] PDF gerado:', pdfPath);
        return true;
    }
    return false;
}

async function main() {
    if (!fs.existsSync(mdPath)) {
        console.error('Não encontrado:', mdPath);
        process.exit(1);
    }

    gerarHtml();

    if (querPdf) {
        try {
            const ok = await tentarPdf();
            if (!ok) throw new Error('PDF não criado');
        } catch (e) {
            console.warn('[UniCheck] PDF automático falhou:', e.message || e);
            console.warn('[UniCheck] Use o HTML: abra COMO-FUNCIONA.html e Ctrl+P → Salvar como PDF.');
        }
    } else {
        console.log('[UniCheck] Para PDF: abra o HTML no navegador e use Ctrl+P.');
        console.log('[UniCheck] Ou rode: node documentação/gerar-como-funciona-pdf.js --pdf');
    }
}

main();
