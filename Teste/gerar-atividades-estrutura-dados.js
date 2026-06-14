/**
 * Gera caderno de ATIVIDADES práticas para estudar Estrutura de Dados (HTML + PDF).
 *
 * Uso:
 *   node Teste/gerar-atividades-estrutura-dados.js --pdf
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const DIR = __dirname;
const HTML_PATH = path.join(DIR, 'Atividades_Estrutura_de_Dados.html');
const PDF_PATH = path.join(DIR, 'Atividades_Estrutura_de_Dados.pdf');
const RAIZ = path.join(DIR, '..');
const querPdf = process.argv.includes('--pdf') || !process.argv.includes('--html-only');

function escapeHtml(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

const ATIVIDADES = [
    {
        num: 1,
        titulo: 'Filas — rastreio FIFO',
        tipo: 'Prática no papel',
        enunciado: `Uma fila vazia recebe, nesta ordem, as operações: <strong>enfileirar(10)</strong>, <strong>enfileirar(20)</strong>, <strong>desenfileirar()</strong>, <strong>enfileirar(30)</strong>, <strong>enfileirar(40)</strong>, <strong>desenfileirar()</strong>, <strong>desenfileirar()</strong>.`,
        tarefas: [
            'Desenhe a fila após cada operação (use caixas com setas início → fim).',
            'Anote o valor retornado em cada desenfileirar.',
            'Qual elemento está na frente da fila ao final?',
            'A fila está vazia ao final? Justifique.',
        ],
        espaco: 'grande',
    },
    {
        num: 2,
        titulo: 'Filas — aplicação do cotidiano',
        tipo: 'Reflexão escrita',
        enunciado: 'Escolha <strong>dois</strong> exemplos reais de fila (diferentes de “fila de impressão” e “senhas no banco”).',
        tarefas: [
            'Para cada exemplo: descreva quem “entra” na fila e quem “sai”.',
            'Explique por que FIFO é adequado nesse caso.',
        ],
        espaco: 'medio',
    },
    {
        num: 3,
        titulo: 'Vetor em C — declaração e índices',
        tipo: 'Complete e responda',
        enunciado: 'Considere: <code>int notas[5] = {7, 8, 6, 9, 10};</code>',
        tarefas: [
            'Qual é o índice da primeira posição? E da última posição válida?',
            'Sem executar no computador: o que imprime <code>printf("%d", notas[0]);</code>?',
            'E <code>printf("%d", notas[4]);</code>?',
            'O que acontece se acessar <code>notas[5]</code>? (comportamento indefinido / fora dos limites)',
        ],
        espaco: 'medio',
    },
    {
        num: 4,
        titulo: 'Percorrer vetor com for',
        tipo: 'Código',
        enunciado: 'Dado um vetor <code>int v[] = {3, 1, 4, 1, 5}</code> com 5 elementos, escreva em C um laço <code>for</code> que:',
        tarefas: [
            'Percorra todas as posições do vetor.',
            'Some todos os valores em uma variável <code>soma</code>.',
            'Ao final, imprima a soma.',
            'Bônus: altere o laço para imprimir apenas valores maiores que 2.',
        ],
        espaco: 'codigo',
    },
    {
        num: 5,
        titulo: 'Matriz — declaração e acesso',
        tipo: 'Prática no papel',
        enunciado: 'Uma matriz <code>int m[3][4]</code> possui 3 linhas e 4 colunas.',
        tarefas: [
            'Quantos elementos inteiros cabem na matriz?',
            'Escreva a declaração correta em C.',
            'Como acessar o elemento da <strong>linha 2</strong> e <strong>coluna 3</strong> (lembre: índice começa em 0)?',
            'Desenhe a matriz como uma tabela 3×4 e numere linhas e colunas a partir de 0.',
        ],
        espaco: 'grande',
    },
    {
        num: 6,
        titulo: 'Matriz — preenchimento',
        tipo: 'Código',
        enunciado: 'Escreva um trecho em C (pode ser só os laços) que preencha uma matriz <code>int m[3][3]</code> com:',
        tarefas: [
            'Valor 1 na diagonal principal (m[0][0], m[1][1], m[2][2]).',
            'Valor 0 nas demais posições.',
            'Depois, imprima a matriz linha a linha com dois laços <code>for</code> aninhados.',
        ],
        espaco: 'codigo',
    },
    {
        num: 7,
        titulo: 'Vetor vs fila com vetor',
        tipo: 'Compare',
        enunciado: 'Uma fila implementada com vetor de tamanho fixo 5 precisa de variáveis <code>inicio</code> e <code>fim</code> (ou equivalentes).',
        tarefas: [
            'Explique a diferença entre “inserir no final do vetor” em um vetor comum e enfileirar em uma fila.',
            'O que significa “fila cheia” quando o vetor já tem 5 elementos?',
            'Liste uma vantagem e uma limitação de usar vetor fixo para fila.',
        ],
        espaco: 'medio',
    },
    {
        num: 8,
        titulo: 'Desafio — simular fila no caderno',
        tipo: 'Desafio',
        enunciado: 'Simule manualmente uma fila com capacidade 4 nos valores inteiros. Estado inicial: vazia.',
        tarefas: [
            'Enfileirar: 5, 12, 8 → desenhe.',
            'Desenfileirar uma vez → desenhe e anote o valor removido.',
            'Enfileirar: 20, 1 → desenhe.',
            'Tente enfileirar 99. A operação deve ser rejeitada? Por quê?',
        ],
        espaco: 'grande',
    },
    {
        num: 9,
        titulo: 'Leitura de código',
        tipo: 'Análise',
        enunciado: `<pre class="codigo-inline">int a[4] = {10, 20, 30, 40};
for (int i = 0; i &lt; 4; i++) {
    if (a[i] % 20 == 0)
        printf("%d ", a[i]);
}</pre>`,
        tarefas: [
            'Sem compilar: qual será a saída do programa?',
            'Quantas vezes o <code>if</code> é verdadeiro?',
            'Altere mentalmente o vetor para {11, 20, 31, 40} — qual seria a nova saída?',
        ],
        espaco: 'medio',
    },
    {
        num: 10,
        titulo: 'Autoavaliação',
        tipo: 'Checklist',
        enunciado: 'Marque com ✓ o que você já domina (sem consultar material):',
        tarefas: [
            'Explicar FIFO com minhas próprias palavras.',
            'Declarar vetor e matriz em C.',
            'Sabre que o primeiro índice em C é 0.',
            'Percorrer vetor com for.',
            'Acessar m[i][j] em uma matriz.',
            'Diferenciar fila com vetor fixo e fila com ponteiros (ideia geral).',
            'Identificar quando a fila está cheia ou vazia.',
        ],
        espaco: 'checklist',
    },
];

const RESPOSTAS = [
    { num: 1, texto: 'Após todas as ops: fila contém só <strong>30</strong> na frente. Desenfileirar retornou 10, depois 40, depois 20. Não está vazia (resta 30).' },
    { num: 3, texto: 'Primeiro índice: 0. Último válido: 4. Imprime 7 e 10. notas[5] está fora do vetor.' },
    { num: 4, texto: 'Ex.: for (int i=0;i&lt;5;i++) soma += v[i]; — bônus: if (v[i]&gt;2) printf(...)' },
    { num: 5, texto: '12 elementos. int m[3][4]; acesso: m[1][2] para linha 2 coluna 3.' },
    { num: 6, texto: 'for(i) for(j) m[i][j] = (i==j) ? 1 : 0;' },
    { num: 8, texto: 'Após 5,12,8, desfila 5 → 12,8; enfileira 20,1 → 12,8,20,1 (cheia). 99 deve ser rejeitado.' },
    { num: 9, texto: 'Saída: 20 40. If verdadeiro 2 vezes. Novo vetor: saída 20 40 (mesmos múltiplos de 20).' },
];

function espacoResposta(tipo) {
    if (tipo === 'grande') {
        return '<div class="linhas linhas-grande"></div><div class="linhas linhas-grande"></div>';
    }
    if (tipo === 'codigo') {
        return `<div class="area-codigo">
      <span class="codigo-linha">// Escreva seu código aqui</span>
      <br/><br/><br/><br/><br/><br/>
    </div>`;
    }
    if (tipo === 'checklist') {
        return '<p class="check-item">☐ &nbsp; ☐ &nbsp; ☐ &nbsp; ☐ &nbsp; ☐ &nbsp; ☐ &nbsp; ☐</p><p class="obs-check">Marque cada item acima à mão após ler a lista.</p>';
    }
    return '<div class="linhas linhas-media"></div>';
}

function blocoAtividade(a) {
    const tarefas = a.tarefas.map((t) => `<li>${t}</li>`).join('\n');
    return `
    <article class="atividade">
      <div class="atividade-head">
        <span class="atividade-num">Atividade ${a.num}</span>
        <span class="atividade-tipo">${escapeHtml(a.tipo)}</span>
      </div>
      <h3>${escapeHtml(a.titulo)}</h3>
      <div class="enunciado">${a.enunciado}</div>
      <p class="faca"><strong>O que fazer:</strong></p>
      <ul class="tarefas">${tarefas}</ul>
      <p class="faca"><strong>Espaço para resposta:</strong></p>
      ${espacoResposta(a.espaco)}
    </article>`;
}

function blocoRespostas() {
    const itens = RESPOSTAS.map(
        (r) => `<li><strong>Atividade ${r.num}:</strong> <span>${r.texto}</span></li>`,
    ).join('\n');
    return `
    <p class="resp-aviso">Atividades 2, 7 e 10 são abertas — não há resposta única. Use o restante para conferir.</p>
    <ul class="respostas">${itens}</ul>`;
}

function gerarHtml() {
    const dataGeracao = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const blocos = ATIVIDADES.map(blocoAtividade).join('\n');

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Atividades — Estrutura de Dados</title>
  <style>
    @page { size: A4; margin: 16mm 14mm 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Calibri, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.45;
      color: #1a1a1a;
      max-width: 210mm;
      margin: 0 auto;
      padding: 10px 6px 20px;
    }
    .capa {
      text-align: center;
      padding: 24px 12px 28px;
      border-bottom: 3px solid #2E7D32;
      margin-bottom: 20px;
    }
    .capa h1 { font-size: 21pt; color: #1B5E20; margin: 0 0 6px; }
    .capa .sub { font-size: 13pt; color: #388E3C; font-weight: 600; }
    .capa .meta { font-size: 10pt; color: #546E7A; margin-top: 12px; }
    .badge {
      display: inline-block;
      background: #E8F5E9;
      color: #2E7D32;
      font-size: 9pt;
      font-weight: 700;
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 10px;
      text-transform: uppercase;
    }
    h2 {
      font-size: 13pt;
      color: #1B5E20;
      border-left: 4px solid #43A047;
      padding-left: 10px;
      margin: 22px 0 12px;
    }
    .instrucoes {
      background: #F1F8E9;
      border: 1px solid #C5E1A5;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 18px;
      font-size: 10.5pt;
    }
    .instrucoes ol { margin: 8px 0 0 18px; }
    .atividade {
      margin-bottom: 22px;
      padding-bottom: 16px;
      border-bottom: 1px dashed #CFD8DC;
      page-break-inside: avoid;
    }
    .atividade-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .atividade-num {
      font-size: 9pt;
      font-weight: 800;
      color: #fff;
      background: #43A047;
      padding: 3px 10px;
      border-radius: 6px;
    }
    .atividade-tipo {
      font-size: 9pt;
      color: #558B2F;
      font-weight: 700;
      text-transform: uppercase;
    }
    .atividade h3 { font-size: 12pt; color: #2E7D32; margin: 0 0 8px; }
    .enunciado { margin-bottom: 8px; }
    .faca { font-size: 10pt; margin: 10px 0 4px; color: #37474F; }
    .tarefas { margin: 0 0 8px 18px; padding: 0; }
    .tarefas li { margin-bottom: 4px; }
    .linhas {
      border-bottom: 1px solid #B0BEC5;
      margin-bottom: 14px;
      min-height: 22px;
    }
    .linhas-media { min-height: 28px; margin-bottom: 18px; }
    .linhas-grande { min-height: 36px; margin-bottom: 22px; }
    .area-codigo {
      background: #263238;
      color: #A5D6A7;
      font-family: Consolas, 'Courier New', monospace;
      font-size: 10pt;
      padding: 12px 14px;
      border-radius: 8px;
      min-height: 140px;
      margin-top: 6px;
    }
    .codigo-linha { color: #81C784; }
    pre.codigo-inline, .enunciado pre {
      background: #ECEFF1;
      padding: 10px 12px;
      border-radius: 6px;
      font-size: 10pt;
      overflow-x: auto;
      margin: 8px 0;
    }
    code { font-family: Consolas, monospace; font-size: 10pt; background: #ECEFF1; padding: 1px 4px; border-radius: 3px; }
    .check-item { font-size: 14pt; letter-spacing: 0.3em; margin: 12px 0; }
    .obs-check { font-size: 9pt; color: #78909C; }
    .page-break { page-break-before: always; }
    .resp-aviso { font-size: 10pt; color: #546E7A; font-style: italic; }
    .respostas { margin: 12px 0 0 18px; }
    .respostas li { margin-bottom: 8px; }
    .rodape {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #CFD8DC;
      font-size: 9pt;
      color: #78909C;
      text-align: center;
    }
    @media print { .print-hint { display: none; } body { padding: 0; } }
    .print-hint {
      background: #E8F5E9;
      border: 1px solid #43A047;
      padding: 10px;
      border-radius: 8px;
      margin-bottom: 16px;
      font-size: 10pt;
    }
  </style>
</head>
<body>
  <div class="print-hint"><strong>PDF:</strong> Ctrl+P → Salvar como PDF · margens padrão.</div>

  <header class="capa">
    <div class="badge">Caderno de atividades</div>
    <h1>Estrutura de Dados</h1>
    <p class="sub">Filas · Vetores · Matrizes — para estudar fazendo</p>
    <p class="meta">${ATIVIDADES.length} atividades · Imprima ou preencha no PDF · ${escapeHtml(dataGeracao)}</p>
  </header>

  <section>
    <h2>Como usar este caderno</h2>
    <div class="instrucoes">
      <ol>
        <li>Faça <strong>uma atividade por vez</strong>, sem pular para o gabarito.</li>
        <li>Use lápis e papel para desenhos de fila e matriz (atividades 1, 5 e 8).</li>
        <li>Para atividades de código (4 e 6), escreva no espaço ou no seu editor C.</li>
        <li>Confira as respostas sugeridas só no final do PDF.</li>
        <li>Marque a atividade 10 honestamente — ela guia o que revisar antes da prova.</li>
      </ol>
    </div>
  </section>

  <section>
    <h2>Atividades</h2>
    ${blocos}
  </section>

  <section class="page-break">
    <h2>Gabarito e orientações (professor / autoestudo)</h2>
    ${blocoRespostas()}
  </section>

  <footer class="rodape">UniCheck · Atividades Estrutura de Dados · Material de estudo</footer>
</body>
</html>`;
}

async function gerarPdf(htmlPath, pdfPath) {
    let mdToPdfFn;
    try {
        ({ mdToPdf: mdToPdfFn } = require('md-to-pdf'));
    } catch {
        console.log('[UniCheck] Instalando md-to-pdf...');
        execSync('npm install md-to-pdf --no-save', { cwd: RAIZ, stdio: 'inherit', timeout: 300000 });
        ({ mdToPdf: mdToPdfFn } = require('md-to-pdf'));
    }
    const html = fs.readFileSync(htmlPath, 'utf8');
    await mdToPdfFn(
        { content: html },
        {
            dest: pdfPath,
            pdf_options: {
                format: 'A4',
                printBackground: true,
                margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' },
            },
        },
    );
    return fs.existsSync(pdfPath);
}

async function main() {
    const html = gerarHtml();
    fs.writeFileSync(HTML_PATH, html, 'utf8');
    console.log('[UniCheck] HTML:', HTML_PATH);

    if (querPdf) {
        try {
            console.log('[UniCheck] Gerando PDF...');
            const ok = await gerarPdf(HTML_PATH, PDF_PATH);
            if (ok) console.log('[UniCheck] PDF:', PDF_PATH);
            else throw new Error('PDF não criado');
        } catch (e) {
            console.warn('[UniCheck] PDF falhou:', e.message || e);
            console.warn('[UniCheck] Abra o HTML e use Ctrl+P.');
        }
    }
}

main();
