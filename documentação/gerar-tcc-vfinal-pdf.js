/**
 * Gera PDF atualizado do TCC UniCheck (novidades maio/2026).
 *
 *   node documentação/gerar-tcc-vfinal-pdf.js
 *   node documentação/gerar-tcc-vfinal-pdf.js --pdf   (tenta md-to-pdf)
 */
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const mdPath = path.join(__dirname, 'UNICHECK_vfinal_atualizado.md');
const htmlPath = path.join(__dirname, 'UNICHECK_vfinal_atualizado.html');
const pdfPath = path.join(__dirname, 'UNICHECK vfinal (1) (1).pdf');
const cssPath = path.join(__dirname, 'como-funciona-pdf.css');
const querPdf = process.argv.includes('--pdf');

function garantirMarked() {
    try {
        return require('marked');
    } catch {
        console.log('[UniCheck] Instalando marked...');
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
  <title>UniCheck TCC — Versão atualizada maio/2026</title>
  <style>${css}
  @media print {
    body { font-size: 10pt; }
    h1, h2, h3 { page-break-after: avoid; }
    table { page-break-inside: avoid; }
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
    <strong>Salvar como PDF:</strong> Ctrl+P → destino <em>Salvar como PDF</em>.
    Este HTML substitui o conteúdo desatualizado do TCC original (QR Code / web).
  </div>
  ${body}
  <hr />
  <p style="font-size:9pt;color:#666;">UniCheck TCC atualizado · ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p>
</body>
</html>`;

    fs.writeFileSync(htmlPath, html, 'utf8');
    console.log('[UniCheck] HTML:', htmlPath);
    return htmlPath;
}

async function tentarPdf() {
    let mdToPdfFn;
    try {
        ({ mdToPdf: mdToPdfFn } = require('md-to-pdf'));
    } catch {
        console.log('[UniCheck] Instalando md-to-pdf (pode demorar)...');
        execSync('npm install md-to-pdf --no-save', { cwd: raiz, stdio: 'inherit', timeout: 300000 });
        ({ mdToPdf: mdToPdfFn } = require('md-to-pdf'));
    }
    const css = fs.readFileSync(cssPath, 'utf8');
    console.log('[UniCheck] Gerando PDF...');
    await mdToPdfFn(
        { path: mdPath },
        {
            dest: pdfPath,
            pdf_options: {
                format: 'A4',
                printBackground: true,
                margin: { top: '18mm', bottom: '20mm', left: '16mm', right: '16mm' },
            },
            css,
        },
    );
    return fs.existsSync(pdfPath);
}

async function main() {
    if (!fs.existsSync(mdPath)) {
        console.error('Não encontrado:', mdPath);
        process.exit(1);
    }
    gerarHtml();
    if (querPdf) {
        try {
            if (await tentarPdf()) {
                console.log('[UniCheck] PDF atualizado:', pdfPath);
            } else {
                throw new Error('PDF não criado');
            }
        } catch (e) {
            console.warn('[UniCheck] PDF automático falhou:', e.message || e);
            console.warn('[UniCheck] Abra UNICHECK_vfinal_atualizado.html e use Ctrl+P.');
        }
    } else {
        console.log('[UniCheck] Para PDF: node documentação/gerar-tcc-vfinal-pdf.js --pdf');
    }
}

main();
