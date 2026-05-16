import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Alert,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getApiUrl } from '../../config/api';
import { GabaritoOficialVersusLeitura, leiturasFromOmrQuestoes } from '../../components/OmrGabaritoPreview';

const GREEN = { primary: '#2E7D32', secondary: '#4CAF50', pale: '#F1F8E9' };

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Acerto claro pela leitura OMR guardada pelo professor */
function leituraConsideradaCorreta(q) {
  return (
    !!q.acertou &&
    q.certeza &&
    !q.alerta_multi_marca &&
    String(q.leitura || '').trim() !== '' &&
    String(q.leitura || '').trim() !== '?'
  );
}

function textoHtmlSeguro(txt) {
  return escapeHtml(String(txt ?? '').trim()).replace(/\r\n|\n|\r/g, '<br/>');
}

const LETRAS_GAB_PDF = ['A', 'B', 'C', 'D', 'E'];

/** Letra válida ou null quando vazio/incerta na leitura */
function marcaLeituraAluno(q) {
  const raw = String(q.leitura ?? '').trim().toUpperCase().charAt(0);
  if (!raw || raw === '?') return null;
  return LETRAS_GAB_PDF.includes(raw) ? raw : null;
}

function bubbleRowRevisaoPdf(numQ, letraMarcada, incerta) {
  const tds = LETRAS_GAB_PDF.map((L) => {
    const hit = letraMarcada && L === letraMarcada;
    let bubbleCls = 'pg-bubble';
    if (hit) bubbleCls += incerta ? ' pg-bubble-incerta' : ' pg-bubble-marcada';
    return `
      <td class="pg-opt"><span class="pg-bubble-cell"><span class="${bubbleCls}"></span><span class="pg-lbl">${L}</span></span></td>`;
  }).join('');
  return `        <tr><td class="pg-q">${numQ}</td>${tds}</tr>`;
}

function tabelaBolhasRevisaoPdf(questoes, modo) {
  const rows = (questoes || []).map((q) => {
    const n = Number(q.ordem) || 0;
    if (modo === 'oficial') {
      const le = String(q.letra_correta || q.gabarito || '').trim().toUpperCase().charAt(0);
      const m = LETRAS_GAB_PDF.includes(le) ? le : null;
      return bubbleRowRevisaoPdf(n, m, false);
    }
    const marca = marcaLeituraAluno(q);
    const incerta = marca != null && ((q || {}).certeza === false || !!(q || {}).alerta_multi_marca);
    return bubbleRowRevisaoPdf(n, marca, marca ? incerta : false);
  });
  return `
    <table class="pg-bubbles">
      <tbody>
${rows.join('\n')}
      </tbody>
    </table>`;
}

function blocoDualGabaritoPdf(questoes) {
  if (!Array.isArray(questoes) || questoes.length === 0) return '';
  return `
  <section class="dual-gab-section" aria-label="Gabarito oficial e marcação do aluno">
    <h2 class="dual-gab-tit">Gabaritos — prova inteira</h2>
    <p class="dual-gab-intro">
      À esquerda, o gabarito <strong>oficial da prova</strong> (cadastro). À direita, as alternativas
      <strong>detectadas no seu cartão-resposta</strong> pela leitura digital.
      Bolha preenchida em escuro = marcação estável na leitura; <strong style="color:#e65100;">laranja</strong> quando a leitura foi considerada ambígua (várias marcas pouco marcadas ou dúvidas ao processar).
    </p>
    <div class="dual-gab-grid">
      <div class="dual-gab-col">
        <h3 class="dual-gab-sub dual-gab-sub-oficial">Oficial (cadastro)</h3>
        ${tabelaBolhasRevisaoPdf(questoes, 'oficial')}
      </div>
      <div class="dual-gab-col">
        <h3 class="dual-gab-sub dual-gab-sub-leitura">Sua marcação na folha</h3>
        ${tabelaBolhasRevisaoPdf(questoes, 'leitura')}
      </div>
    </div>
  </section>`;
}

/** src seguro para &lt;img&gt; no HTML do PDF: data URLs permitidas ou http(s) relativamente curta. */
function srcImgPdfSegura(raw) {
  const d = String(raw || '').trim();
  if (!d) return '';
  if (/^https?:\/\//i.test(d)) {
    if (d.length > 4096) return '';
    return d.replace(/"/g, '&quot;').replace(/\s+/g, '');
  }
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(d)) return '';
  return d.replace(/"/g, '&quot;').replace(/\s+/g, '');
}

function htmlFiguraPdf(src, wrapClass, legendaPt) {
  const s = srcImgPdfSegura(src);
  if (!s) return '';
  const cap = legendaPt ? `<figcaption>${escapeHtml(legendaPt)}</figcaption>` : '';
  return `<figure class="${wrapClass}"><img src="${s}" alt=""/>${cap}</figure>`;
}

function montarHtmlRevisaoPdf(cab, questoes) {
  const tituloProva = escapeHtml(cab?.titulo_prova || 'Prova');
  const materia = escapeHtml(cab?.nome_materia || '—');
  const turma = escapeHtml(cab?.nome_turma || '');
  const turno = escapeHtml(cab?.turno_turma || '');
  const turmaLinha =
    turma && turno
      ? `${turma} · ${turno}`
      : turma || turno || '—';
  const notaStr =
    cab?.nota_zero_dez != null ? escapeHtml(String(cab.nota_zero_dez).replace('.', ',')) : '—';
  const atualizado = escapeHtml(cab?.atualizado_em || '—');

  const totalQ = Array.isArray(questoes) ? questoes.length : 0;
  const questoesOrdenadas = [...(questoes || [])].sort((a, b) => Number(a.ordem) - Number(b.ordem));

  const blocoFotoProf = htmlFiguraPdf(
    cab?.foto_omr_imagem,
    'pdf-foto-omr',
    'Foto do seu cartão-resposta utilizada pelo professor nesta correção',
  );
  const blocoImgGlobal = htmlFiguraPdf(
    cab?.imagem_pdf_meio,
    'pdf-extra-meio',
    'Figura adicionada pelo professor (entre os gabaritos e o detalhe das questões)',
  );

  const blocos = questoesOrdenadas.map((q) => {
    const temFiguraEnunciado = !!(q.imagem_enunciado && String(q.imagem_enunciado).trim());
    const stemPlain =
      (q.enunciado || '').trim() ||
      (temFiguraEnunciado || q.tem_imagem
        ? '[Enunciado com figura cadastrada na prova — veja ilustração abaixo.]'
        : '—');
    const certo = leituraConsideradaCorreta(q);
    const statusClass = certo ? 'hit' : 'miss';
    const statusLabel = certo ? 'Acerto (leitura confiável)' : 'Erro ou leitura incerta';

    let obsInner = '';
    if (!certo) {
      const leu = escapeHtml(String(q.leitura || '—'));
      const extraPlain =
        !q.certeza || q.alerta_multi_marca || String(q.leitura) === '?'
          ? ' Leitura automática incerta; em caso de dúvida fale com o professor.'
          : '';
      obsInner = `<div class="obs"><span class="obs-lab">Sua marcação registrada:</span> <strong>${leu}</strong>${extraPlain}</div>`;
    }

    const letraCor = escapeHtml(String(q.letra_correta || '?').toUpperCase().charAt(0));
    const textoCorreta = textoHtmlSeguro(q.texto_resposta_certa || '—');

    const blocoImgEnunciado = htmlFiguraPdf(
      q.imagem_enunciado,
      'pdf-img-enunciado',
      `Figura do enunciado (cadastro da prova) — Q${Number(q.ordem) || ''}`,
    );

    const imgRev = q.imagem_revisao_professor || q.imagem_revisao_opcional;
    const revExtra =
      imgRev &&
      String(imgRev).trim() &&
      String(imgRev).trim() !== String(q.imagem_enunciado || '').trim();

    const blocoImgRevisaoProf = revExtra
      ? htmlFiguraPdf(
          imgRev,
          'pdf-img-revisao-prof',
          `Figura opcional incluída pelo professor ao salvar esta correção — Q${Number(q.ordem) || ''}`,
        )
      : '';

    return `
      <article class="q-card ${statusClass}">
        <div class="q-top">
          <span class="q-badge">Q${Number(q.ordem) || ''}</span>
          <span class="q-chip ${statusClass}">${escapeHtml(statusLabel)}</span>
        </div>
        <div class="q-stem">${textoHtmlSeguro(stemPlain)}</div>
        ${blocoImgEnunciado}
        ${blocoImgRevisaoProf}
        <div class="ans-block ${statusClass}">
          <span class="ans-letter">${letraCor}</span>
          <div class="ans-body">
            <span class="ans-label">Alternativa correta</span>
            <span class="ans-text">${textoCorreta}</span>
          </div>
        </div>
        ${obsInner}
      </article>`;
  });

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Gabarito corrigido (oficial e sua marcação) — ${tituloProva}</title>
<style>
  @page { margin: 12mm 14mm; size: auto; }

  :root {
    --ink: #1a237e;
    --text: #263238;
    --muted: #546e7a;
    --line: #e0e0e0;
    --ok-dark: #1b5e20;
    --ok-soft: #e8f5e9;
    --ok-border: #a5d6a7;
    --bad-dark: #b71c1c;
    --bad-soft: #ffebee;
    --bad-border: #ef9a9a;
    --top: #2e7d32;
    --top-dark: #1b5e20;
    --surface: #fafafa;
    --radius: 10px;
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }

  html, body {
    font-family: "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    color: var(--text);
    font-size: 10.5pt;
    line-height: 1.45;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  body { background: #fff; padding: 0 0 24px; }

  .masthead {
    background: linear-gradient(135deg, var(--top) 0%, var(--top-dark) 100%);
    color: #fff;
    padding: 14px 18px;
    margin-bottom: 16px;
    border-radius: var(--radius);
  }
  .masthead-brand { font-size: 9pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; opacity: .92; margin-bottom: 4px; }
  .masthead-title { font-size: 17pt; font-weight: 800; letter-spacing: -.02em; line-height: 1.25; }

  .prova-heading {
    margin: 0 0 12px;
    font-size: 14pt;
    font-weight: 800;
    color: var(--ink);
    line-height: 1.35;
    border-bottom: 2px solid var(--top);
    padding-bottom: 8px;
  }

  .summary {
    display: table;
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    margin-bottom: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .summary-row {
    display: table-row;
  }
  .summary-cell {
    display: table-cell;
    width: 33.33%;
    padding: 10px 14px;
    vertical-align: top;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  .summary-row:last-child .summary-cell { border-bottom: none; }
  .summary-k { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin-bottom: 4px; }
  .summary-v { font-size: 10.5pt; font-weight: 600; color: var(--ink); }

  .nota-highlight {
    font-size: 22pt !important;
    font-weight: 800 !important;
    color: var(--top-dark) !important;
    line-height: 1.1 !important;
  }

  .dual-gab-section {
    margin-bottom: 16px;
    page-break-inside: avoid;
  }
  .dual-gab-tit {
    font-size: 11pt;
    font-weight: 800;
    color: var(--ink);
    margin: 14px 0 6px;
    padding-bottom: 6px;
    border-bottom: 2px solid var(--top);
  }
  .dual-gab-intro {
    font-size: 9pt;
    color: var(--muted);
    line-height: 1.45;
    margin-bottom: 10px;
  }
  .dual-gab-grid {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 12px;
    align-items: flex-start;
  }
  .dual-gab-col {
    flex: 1;
    min-width: 148px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 8px 8px 10px;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0,0,0,.04);
  }
  .dual-gab-sub {
    font-size: 7.8pt;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: .06em;
    margin: 0 0 8px;
  }
  .dual-gab-sub-oficial { color: #3949ab; }
  .dual-gab-sub-leitura { color: #e65100; }

  table.pg-bubbles {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 8.5pt;
  }
  table.pg-bubbles td {
    border: 1px solid var(--line);
    vertical-align: middle;
    padding: 3px 1px;
  }
  table.pg-bubbles tbody tr:nth-child(even) td { background: #fafafa; }
  td.pg-q {
    font-weight: 800;
    width: 10%;
    min-width: 18px;
    text-align: center;
    font-size: 8.5pt;
    color: #1a237e;
    background: #eef2ff !important;
  }
  td.pg-opt { width: 18%; padding: 2px !important; }
  .pg-bubble-cell {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 1px;
    max-width: 100%;
  }
  .pg-bubble {
    display: inline-block;
    width: 12px;
    height: 12px;
    border: 1.5px solid #1e293b;
    border-radius: 50%;
    flex-shrink: 0;
    background: #fff;
  }
  .pg-bubble-marcada {
    background: #1e293b;
    box-shadow: inset 0 0 0 3px #fff;
    border-color: #0f172a;
  }
  .pg-bubble-incerta {
    background: #ef6c00;
    box-shadow: inset 0 0 0 2px #fff;
    border-color: #e65100;
  }
  .pg-lbl {
    font-size: 7px;
    font-weight: 700;
    color: #78909c;
    margin-left: 1px;
  }

  .legend {
    font-size: 9pt;
    color: var(--muted);
    border-left: 4px solid var(--top);
    padding: 10px 12px;
    margin-bottom: 18px;
    background: var(--surface);
    border-radius: 0 var(--radius) var(--radius) 0;
  }

  .q-card {
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 12px 14px 14px;
    margin-bottom: 14px;
    page-break-inside: avoid;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0,0,0,.04);
  }

  .q-card.hit {
    border-left: 5px solid var(--ok-dark);
    background: linear-gradient(90deg, var(--ok-soft) 0%, #fff 18%);
  }

  .q-card.miss {
    border-left: 5px solid var(--bad-dark);
    background: linear-gradient(90deg, var(--bad-soft) 0%, #fff 18%);
  }

  .q-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
  }

  .q-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 36px;
    height: 36px;
    padding: 0 10px;
    border-radius: 10px;
    font-weight: 800;
    font-size: 11pt;
    color: #fff;
    background: var(--ink);
  }

  .q-chip {
    font-size: 8.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .05em;
    padding: 5px 10px;
    border-radius: 999px;
  }

  .q-chip.hit {
    background: var(--ok-soft);
    color: var(--ok-dark);
    border: 1px solid var(--ok-border);
  }

  .q-chip.miss {
    background: var(--bad-soft);
    color: var(--bad-dark);
    border: 1px solid var(--bad-border);
  }

  .q-stem {
    color: #212121;
    font-size: 10.5pt;
    line-height: 1.5;
    margin-bottom: 12px;
    text-align: justify;
    hyphens: auto;
  }

  .ans-block {
    display: table;
    width: 100%;
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid var(--line);
  }

  .ans-block.hit { border-color: var(--ok-border); background: var(--ok-soft); }
  .ans-block.miss { border-color: var(--bad-border); background: var(--bad-soft); }

  .ans-letter {
    display: table-cell;
    width: 44px;
    vertical-align: middle;
    text-align: center;
    font-size: 16pt;
    font-weight: 900;
    color: #fff;
    padding: 10px;
  }

  .ans-block.hit .ans-letter { background: var(--ok-dark); }
  .ans-block.miss .ans-letter { background: var(--bad-dark); }

  .ans-body {
    display: table-cell;
    vertical-align: top;
    padding: 12px 14px;
  }

  .ans-label {
    display: block;
    font-size: 8pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .08em;
    color: var(--muted);
    margin-bottom: 4px;
  }

  .ans-text {
    display: block;
    font-size: 10.5pt;
    font-weight: 600;
    line-height: 1.48;
    color: var(--ink);
  }

  .ans-block.hit .ans-text { color: var(--ok-dark); }
  .ans-block.miss .ans-text { color: var(--bad-dark); }

  .obs {
    margin-top: 10px;
    font-size: 9pt;
    color: var(--muted);
    line-height: 1.45;
    padding: 8px 10px;
    background: #fff;
    border-radius: 8px;
    border: 1px dashed var(--line);
  }

  .obs-lab { font-weight: 600; color: var(--text); }

  figure.pdf-foto-omr,
  figure.pdf-extra-meio,
  figure.pdf-img-questao,
  figure.pdf-img-enunciado,
  figure.pdf-img-revisao-prof {
    margin: 14px 0;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    page-break-inside: avoid;
    text-align: center;
  }

  figure.pdf-foto-omr img {
    display: block;
    max-width: 100%;
    max-height: 300px;
    margin: 0 auto;
    object-fit: contain;
  }

  figure.pdf-extra-meio img {
    display: block;
    max-width: 100%;
    max-height: 260px;
    margin: 0 auto;
    object-fit: contain;
  }

  figure.pdf-img-questao img,
  figure.pdf-img-enunciado img,
  figure.pdf-img-revisao-prof img {
    display: block;
    max-width: 100%;
    max-height: 220px;
    margin: 4px auto 0;
    object-fit: contain;
  }

  figure.pdf-foto-omr figcaption,
  figure.pdf-extra-meio figcaption,
  figure.pdf-img-questao figcaption,
  figure.pdf-img-enunciado figcaption,
  figure.pdf-img-revisao-prof figcaption {
    font-size: 8.5pt;
    color: var(--muted);
    margin-top: 10px;
    text-align: center;
    font-weight: 600;
    line-height: 1.35;
  }

  .doc-foot {
    margin-top: 22px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    font-size: 8pt;
    color: #90a4ae;
    text-align: center;
  }

  @media print {
    .masthead { margin-top: 0; }
  }
</style>
</head>
<body>
  <header class="masthead">
    <div class="masthead-brand">UniCheck</div>
    <div class="masthead-title">Gabarito corrigido · oficial × sua marcação</div>
  </header>

  <h1 class="prova-heading">${tituloProva}</h1>

  <table class="summary">
    <tr class="summary-row">
      <td class="summary-cell"><div class="summary-k">Nota (0 a 10)</div><div class="summary-v nota-highlight">${notaStr}</div></td>
      <td class="summary-cell"><div class="summary-k">Matéria</div><div class="summary-v">${materia}</div></td>
      <td class="summary-cell"><div class="summary-k">Turma / período</div><div class="summary-v">${turmaLinha || '—'}</div></td>
    </tr>
    <tr class="summary-row">
      <td colspan="3" class="summary-cell">
        <div class="summary-k">Atualização</div>
        <div class="summary-v" style="font-weight:600;color:#37474f;">${atualizado} · ${totalQ} ${totalQ === 1 ? 'questão listada' : 'questões listadas'}</div>
      </td>
    </tr>
  </table>

  ${blocoDualGabaritoPdf(questoesOrdenadas)}

  ${blocoFotoProf}
  ${blocoImgGlobal}

  <p class="legend">
    Abaixo, cada questão traz o enunciado e, quando existirem na prova cadastrada, as <strong>figuras do enunciado</strong>;
    só depois aparece eventual <strong>imagem extra enviada pelo professor</strong> ao registrar a correção (se diferente da
    figura da questão); em seguida o destaque da <strong>alternativa correta</strong>; e — se houver erro ou leitura
    incerta — como a sua marcação foi lida. Acima: tabelas de bolhas, foto do cartão (quando guardada) e figura geral
    opcional do professor entre os gabaritos e este detalhe.
  </p>

  <div class="questions">
    ${blocos.join('\n')}
  </div>

  <footer class="doc-foot">
    UniCheck · documento para uso do aluno · não substitui o comunicado oficial de notas da instituição
  </footer>
</body>
</html>`;
}

export default function CorrecoesProvaAluno({ user, onBack }) {
  const [loading, setLoading] = useState(true);
  const [lista, setLista] = useState([]);
  const [abertoId, setAbertoId] = useState(null);
  const [pdfBusyId, setPdfBusyId] = useState(null);

  const carregar = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const apiUrl = await getApiUrl();
      const r = await fetch(`${apiUrl}/aluno/${user.id}/correcoes-prova-omr`);
      const data = await r.json();
      if (!data.success) {
        Alert.alert('Aviso', data.message || 'Não foi possível carregar as correções.');
        setLista([]);
        return;
      }
      setLista(Array.isArray(data.lista) ? data.lista : []);
    } catch {
      Alert.alert('Erro', 'Falha de rede ao carregar correções.');
      setLista([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  const gerarPdfRevisao = async (idCorrecao) => {
    if (!user?.id || !idCorrecao) return;
    setPdfBusyId(idCorrecao);
    try {
      const apiUrl = await getApiUrl();
      const r = await fetch(`${apiUrl}/aluno/${user.id}/correcoes-prova-omr/${idCorrecao}/revisao`);
      let data = {};
      try {
        data = await r.json();
      } catch {
        Alert.alert('PDF', `Resposta inválida do servidor (HTTP ${r.status}).`);
        return;
      }
      if (!r.ok || !data.success || !Array.isArray(data.questoes)) {
        Alert.alert('PDF', data.message || 'Não foi possível montar a revisão para PDF.');
        return;
      }

      const html = montarHtmlRevisaoPdf(data.cabecalho, data.questoes);

      if (Platform.OS === 'web') {
        Alert.alert('PDF na web', 'Abra pelo app no celular para gerar o PDF, ou imprima pela função Imprimir do navegador se estiver usando a versão web.');
        return;
      }

      const printOpts = { html, width: 595, height: 842 };
      if (Platform.OS === 'android') printOpts.textZoom = 100;
      if (Platform.OS === 'ios') printOpts.margins = { left: 10, right: 10, top: 10, bottom: 10 };

      let uri;
      try {
        const out = await Print.printToFileAsync(printOpts);
        uri = out?.uri;
      } catch (pe) {
        Alert.alert('Falha ao gerar PDF', pe?.message || String(pe));
        return;
      }
      if (!uri) {
        Alert.alert('PDF', 'O gerador não devolveu o arquivo.');
        return;
      }
      try {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            UTI: Platform.OS === 'ios' ? 'com.adobe.pdf' : undefined,
            dialogTitle: 'Gabarito oficial e sua marcação (PDF)',
          });
        } else {
          Alert.alert('PDF', `Arquivo em: ${uri}`);
        }
      } catch {
        Alert.alert('PDF', `Salvo internamente.\n${uri}`);
      }
    } catch {
      Alert.alert('Erro', 'Falha de rede ao obter dados da revisão.');
    } finally {
      setPdfBusyId(null);
    }
  };

  useEffect(() => {
    carregar();
  }, [carregar]);

  const fmtNota = (v) => (v === null || v === undefined ? '—' : String(Number(v).toFixed(2)).replace('.', ','));

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={GREEN.primary} />
      <View style={[styles.header, { backgroundColor: GREEN.primary }]}>
        <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notas e gabaritos</Text>
        <View style={{ width: 44 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN.secondary} />
        </View>
      ) : lista.length === 0 ? (
        <View style={styles.center}>
          <MaterialCommunityIcons name="clipboard-text-off-outline" size={48} color="#BDBDBD" />
          <Text style={styles.emptyTit}>Nenhuma correção publicada</Text>
          <Text style={styles.emptySub}>Quando o professor registrar sua prova por foto, a nota e o gabarito aparecem aqui.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.intro}>
            Corrigido automaticamente a partir da capa com bolhas. Em caso de dúvida, fale com o professor.
          </Text>
          {lista.map((row) => {
            const sel = row.id_correcao === abertoId;
            const qs = Array.isArray(row.questoes) ? row.questoes : [];
            const oficial = qs.map((q) =>
              String(q?.gabarito || '?').trim().toUpperCase().charAt(0),
            );
            const { leituras, certezas } = leiturasFromOmrQuestoes(qs, oficial.length || qs.length || 10);
            return (
              <View key={String(row.id_correcao)} style={styles.card}>
                <TouchableOpacity
                  style={styles.cardHead}
                  onPress={() => setAbertoId(sel ? null : row.id_correcao)}
                  activeOpacity={0.85}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitulo} numberOfLines={2}>
                      {row.titulo_prova || 'Prova'}
                    </Text>
                    <Text style={styles.cardMeta} numberOfLines={2}>
                      {row.nome_materia || 'Matéria'} · {row.nome_turma || ''}{row.turno_turma ? ` · ${row.turno_turma}` : ''}
                    </Text>
                    <Text style={styles.cardData}>Atualizado: {row.atualizado_em || '—'}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
                    <Text style={styles.notaLabel}>Nota (0–10)</Text>
                    <Text style={styles.notaVal}>{fmtNota(row.nota_zero_dez)}</Text>
                    {row.nota_confiavel_zero_dez != null ? (
                      <Text style={styles.notaConf}>
                        Confiável: {fmtNota(row.nota_confiavel_zero_dez)} ({row.acertos_total ?? 0}/{row.total_questoes ?? 0}{' '}
                        acertos)
                      </Text>
                    ) : null}
                  </View>
                  <MaterialCommunityIcons name={sel ? 'chevron-up' : 'chevron-down'} size={24} color="#999" />
                </TouchableOpacity>
                {sel && oficial.length > 0 ? (
                  <View style={styles.detail}>
                    <TouchableOpacity
                      style={styles.btnPdf}
                      onPress={() => gerarPdfRevisao(row.id_correcao)}
                      disabled={pdfBusyId === row.id_correcao}
                      accessibilityLabel="Gerar PDF da revisão"
                    >
                      {pdfBusyId === row.id_correcao ? (
                        <ActivityIndicator color="#FFF" size="small" />
                      ) : (
                        <>
                          <MaterialCommunityIcons name="file-pdf-box" size={22} color="#FFF" style={{ marginRight: 8 }} />
                          <Text style={styles.btnPdfTxt}>PDF — gabarito oficial e sua marcação</Text>
                        </>
                      )}
                    </TouchableOpacity>
                    <Text style={styles.pdfAjuda}>
                      O PDF inclui as figuras cadastradas no enunciado de cada questão; em seguida, se o professor enviou outra imagem só na correção, ela aparece separada. Também há a foto da capa quando guardada e as grades de bolhas.
                    </Text>
                    <GabaritoOficialVersusLeitura
                      oficial={oficial}
                      leituras={leituras}
                      certezas={certezas}
                      tituloDireita="Suas marcações (salvas)"
                      scrollStyle={{ maxHeight: 280 }}
                    />
                  </View>
                ) : sel ? (
                  <Text style={styles.semDet}>Detalhe por questão indisponível para este registro.</Text>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerBtn: { padding: 12 },
  headerTitle: { color: '#FFF', fontSize: 17, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  scroll: { padding: 16, paddingBottom: 32 },
  intro: { fontSize: 13, color: '#546E57', marginBottom: 14, lineHeight: 20 },
  emptyTit: { fontSize: 17, fontWeight: 'bold', color: '#555', marginTop: 14, textAlign: 'center' },
  emptySub: { fontSize: 14, color: '#888', marginTop: 8, textAlign: 'center', lineHeight: 20 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    marginBottom: 12,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  cardTitulo: { fontSize: 16, fontWeight: '700', color: '#1B5E20' },
  cardMeta: { fontSize: 12, color: '#666', marginTop: 4 },
  cardData: { fontSize: 11, color: '#999', marginTop: 6 },
  notaLabel: { fontSize: 11, fontWeight: '700', color: '#757575', textTransform: 'uppercase' },
  notaVal: { fontSize: 22, fontWeight: '800', color: GREEN.primary },
  notaConf: { fontSize: 11, color: '#888', marginTop: 4, maxWidth: 140, textAlign: 'right' },
  detail: { paddingHorizontal: 12, paddingBottom: 14, borderTopWidth: 1, borderTopColor: '#E8F5E9' },
  btnPdf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1B5E20',
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 8,
  },
  btnPdfTxt: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  pdfAjuda: { fontSize: 11, color: '#666', marginBottom: 10, lineHeight: 16 },
  semDet: { padding: 12, fontSize: 13, color: '#999', fontStyle: 'italic' },
});
