import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { textoCorrecaoPor } from '../../utils/rotuloAutor';
import { nomePdfGabaritoAluno, prepararPdfParaCompartilhar } from '../../utils/nomeArquivoPdf';
import { useHardwareBack } from '../../hooks/useHardwareBack';
import AppButton from '../../components/AppButton';

const GREEN = { primary: '#2E7D32', secondary: '#4CAF50', pale: '#F1F8E9' };

function fmtNota(v) {
  return v === null || v === undefined ? '—' : String(Number(v).toFixed(2)).replace('.', ',');
}

function corNota(nota) {
  if (nota == null || Number.isNaN(Number(nota))) return '#9E9E9E';
  const n = Number(nota);
  if (n >= 7) return '#2E7D32';
  if (n >= 5) return '#EF6C00';
  return '#C62828';
}

function mediaDasCorrecoes(lista) {
  const comNota = (lista || []).filter((r) => r.nota_zero_dez != null && !Number.isNaN(Number(r.nota_zero_dez)));
  if (!comNota.length) return null;
  const soma = comNota.reduce((acc, r) => acc + Number(r.nota_zero_dez), 0);
  return Math.round((soma / comNota.length) * 100) / 100;
}

function rotuloFaixaNota(n) {
  if (n == null || Number.isNaN(Number(n))) return '—';
  const v = Number(n);
  if (v >= 9) return 'Excelente';
  if (v >= 7) return 'Bom';
  if (v >= 5) return 'Regular';
  return 'Atenção';
}

function gerarInsight(stats) {
  const { media, tendencia, seqAprov, taxaAcertos, qtd } = stats;
  if (tendencia === 'subindo') {
    return 'Suas provas mais recentes estão melhores que as anteriores. Continue usando o gabarito para revisar o que errou.';
  }
  if (tendencia === 'caindo') {
    return 'Houve queda nas últimas notas. Vale abrir os gabaritos e anotar os padrões de erro antes da próxima prova.';
  }
  if (media >= 8.5) {
    return `Média ${fmtNota(media)} — ritmo de destaque. Você domina a maior parte do conteúdo avaliado até aqui.`;
  }
  if (media >= 7) {
    return 'Desempenho sólido. Pequenos ajustes por matéria podem elevar sua média ainda mais.';
  }
  if (seqAprov >= 2) {
    return `${seqAprov} provas seguidas com nota ≥ 5. Mantenha o foco para alongar essa sequência.`;
  }
  if (taxaAcertos != null && taxaAcertos >= 75) {
    return `${taxaAcertos}% de acertos no total — você acerta a maior parte das questões; refine os detalhes.`;
  }
  if (qtd === 1) {
    return 'Primeira correção no histórico. Cada nova prova vai montando o retrato do seu semestre.';
  }
  return 'Cada nota publicada é um retrato do que revisar. Use os gabaritos como roteiro de estudo.';
}

function calcularStatsHistorico(lista) {
  const comNota = (lista || []).filter((r) => r.nota_zero_dez != null && !Number.isNaN(Number(r.nota_zero_dez)));
  if (!comNota.length) return null;

  const notas = comNota.map((r) => Number(r.nota_zero_dez));
  const media = mediaDasCorrecoes(lista);
  const melhor = Math.max(...notas);
  const pior = Math.min(...notas);
  const melhorRow = comNota.find((r) => Number(r.nota_zero_dez) === melhor);
  const piorRow = comNota.find((r) => Number(r.nota_zero_dez) === pior);

  let totalAc = 0;
  let totalQ = 0;
  comNota.forEach((r) => {
    totalAc += r.acertos_total ?? 0;
    totalQ += r.total_questoes ?? 0;
  });
  const taxaAcertos = totalQ > 0 ? Math.round((totalAc / totalQ) * 100) : null;

  const faixas = { otimo: 0, bom: 0, regular: 0, baixo: 0 };
  notas.forEach((n) => {
    if (n >= 9) faixas.otimo += 1;
    else if (n >= 7) faixas.bom += 1;
    else if (n >= 5) faixas.regular += 1;
    else faixas.baixo += 1;
  });

  const porMateria = {};
  comNota.forEach((r) => {
    const m = r.nome_materia || 'Outras';
    if (!porMateria[m]) porMateria[m] = { soma: 0, n: 0 };
    porMateria[m].soma += Number(r.nota_zero_dez);
    porMateria[m].n += 1;
  });
  const materias = Object.entries(porMateria)
    .map(([nome, v]) => ({ nome, media: Math.round((v.soma / v.n) * 100) / 100, qtd: v.n }))
    .sort((a, b) => b.media - a.media);

  let tendencia = 'estavel';
  let tendenciaLabel = 'Estável';
  let tendenciaIcon = 'minus';
  let tendenciaCor = '#757575';
  if (comNota.length >= 3) {
    const recent = notas.slice(0, 2);
    const antigas = notas.slice(2, 4);
    if (antigas.length) {
      const mRec = recent.reduce((a, b) => a + b, 0) / recent.length;
      const mAnt = antigas.reduce((a, b) => a + b, 0) / antigas.length;
      const diff = mRec - mAnt;
      if (diff > 0.35) {
        tendencia = 'subindo';
        tendenciaLabel = 'Em alta';
        tendenciaIcon = 'trending-up';
        tendenciaCor = '#2E7D32';
      } else if (diff < -0.35) {
        tendencia = 'caindo';
        tendenciaLabel = 'Em queda';
        tendenciaIcon = 'trending-down';
        tendenciaCor = '#C62828';
      }
    }
  }

  let seqAprov = 0;
  for (const n of notas) {
    if (n >= 5) seqAprov += 1;
    else break;
  }

  const ultimasSpark = notas.slice(0, Math.min(6, notas.length)).reverse();

  const conquistas = [];
  conquistas.push({ icon: 'flag-checkered', tit: 'No radar', sub: `${comNota.length} prova(s)`, cor: '#5C6BC0' });
  if (melhor >= 9.5) conquistas.push({ icon: 'trophy', tit: 'Nota 10', sub: 'Parabéns!', cor: '#F9A825' });
  else if (melhor >= 9) conquistas.push({ icon: 'star-circle', tit: 'Quase 10', sub: fmtNota(melhor), cor: '#FF8F00' });
  if (seqAprov >= 2) conquistas.push({ icon: 'fire', tit: 'Sequência', sub: `${seqAprov} ≥ 5,0`, cor: '#E65100' });
  if (taxaAcertos != null && taxaAcertos >= 80) {
    conquistas.push({ icon: 'bullseye-arrow', tit: 'Atirador', sub: `${taxaAcertos}% acertos`, cor: '#00897B' });
  }
  if (materias.length >= 2) conquistas.push({ icon: 'bookshelf', tit: 'Polímata', sub: `${materias.length} matérias`, cor: '#6A1B9A' });
  if (media != null && media >= 7) conquistas.push({ icon: 'thumb-up', tit: 'Média 7+', sub: fmtNota(media), cor: '#2E7D32' });
  if (faixas.otimo >= 2) conquistas.push({ icon: 'diamond-stone', tit: 'Brilho', sub: `${faixas.otimo} notas 9+`, cor: '#1565C0' });

  const aprovadas = notas.filter((n) => n >= 5).length;
  const pctAprovacao = Math.round((aprovadas / notas.length) * 100);

  return {
    media,
    melhor,
    pior,
    melhorRow,
    piorRow,
    taxaAcertos,
    totalAc,
    totalQ,
    faixas,
    materias,
    tendencia,
    tendenciaLabel,
    tendenciaIcon,
    tendenciaCor,
    seqAprov,
    conquistas,
    insight: gerarInsight({ media, tendencia, seqAprov, taxaAcertos, qtd: comNota.length }),
    ultimasSpark,
    pctAprovacao,
    aprovadas,
    qtd: comNota.length,
  };
}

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
  const professorPdf = escapeHtml(textoCorrecaoPor(cab?.nome_professor) || 'Professor responsável');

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
        <div class="summary-k">Publicado por</div>
        <div class="summary-v" style="font-weight:600;color:#37474f;">${professorPdf}</div>
      </td>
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

export default function CorrecoesProvaAluno({ user, onBack, initialAba = 'notas' }) {
  const { headerPadTop } = useEdgeToEdgeScreen(8);
  const [loading, setLoading] = useState(true);
  const [lista, setLista] = useState([]);
  const [trabalhos, setTrabalhos] = useState([]);
  const [aba, setAba] = useState(initialAba === 'gabarito' ? 'gabarito' : 'notas');
  const [abertoId, setAbertoId] = useState(null);
  const [pdfBusyId, setPdfBusyId] = useState(null);
  const [ordemNotas, setOrdemNotas] = useState('recente');

  const carregar = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const apiUrl = await getApiUrl();
      const [r, rb] = await Promise.all([
        fetch(`${apiUrl}/aluno/${user.id}/correcoes-prova-omr`),
        fetch(`${apiUrl}/aluno/${user.id}/boletim`),
      ]);
      const data = await r.json();
      if (!data.success) {
        Alert.alert('Aviso', data.message || 'Não foi possível carregar as correções.');
        setLista([]);
      } else {
        setLista(Array.isArray(data.lista) ? data.lista : []);
      }
      const boletimData = await rb.json();
      if (boletimData?.success) {
        const materias = boletimData.boletim?.materias || [];
        const turma = boletimData.boletim?.turma || '';
        const turno = boletimData.boletim?.turno_turma || '';
        const flat = materias.flatMap((m) => (m.trabalhos || []).map((t) => ({
          ...t,
          id_materia: m.id_materia,
          nome_materia: m.nome_materia,
          nome_professor: m.nome_professor,
          nome_turma: turma,
          turno_turma: turno,
        })));
        setTrabalhos(flat);
      } else {
        setTrabalhos([]);
      }
    } catch {
      Alert.alert('Erro', 'Falha de rede ao carregar notas.');
      setLista([]);
      setTrabalhos([]);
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

      const tituloProva = data.cabecalho?.titulo_prova || 'Prova';
      const nomeAluno = user?.nome || 'Aluno';
      try {
        uri = await prepararPdfParaCompartilhar(uri, nomePdfGabaritoAluno(tituloProva, nomeAluno));
      } catch {
        /* mantém URI original se falhar a cópia */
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

  const voltarHardware = useCallback(() => {
    if (abertoId != null) {
      setAbertoId(null);
      return true;
    }
    if (aba !== 'notas') {
      setAba('notas');
      return true;
    }
    onBack();
    return true;
  }, [abertoId, aba, onBack]);

  useHardwareBack(voltarHardware);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const stats = useMemo(() => calcularStatsHistorico(lista), [lista]);

  const listaOrdenada = useMemo(() => {
    const copy = [...lista];
    if (ordemNotas === 'maior') {
      return copy.sort((a, b) => (Number(b.nota_zero_dez) || 0) - (Number(a.nota_zero_dez) || 0));
    }
    if (ordemNotas === 'menor') {
      return copy.sort((a, b) => (Number(a.nota_zero_dez) || 0) - (Number(b.nota_zero_dez) || 0));
    }
    return copy;
  }, [lista, ordemNotas]);

  const trabalhosOrdenados = useMemo(() => {
    return [...trabalhos].sort((a, b) => String(b.atualizado_em || '').localeCompare(String(a.atualizado_em || '')));
  }, [trabalhos]);

  const mediaTrabalhos = useMemo(() => {
    const notas = trabalhos
      .map((t) => t.nota_zero_dez)
      .filter((n) => n != null && !Number.isNaN(Number(n)))
      .map(Number);
    if (!notas.length) return null;
    return Math.round((notas.reduce((acc, n) => acc + n, 0) / notas.length) * 100) / 100;
  }, [trabalhos]);

  const abrirGabarito = (idCorrecao) => {
    setAba('gabarito');
    setAbertoId(idCorrecao);
  };

  const renderLinhaProfessor = (row) => {
    const txt = textoCorrecaoPor(row?.nome_professor);
    return (
      <View style={styles.autorLinha}>
        <MaterialCommunityIcons name="account-tie-outline" size={14} color="#558B2F" />
        <Text style={styles.autorTxt} numberOfLines={2}>
          {txt}
          {row?.atualizado_em ? ` · ${row.atualizado_em}` : ''}
        </Text>
      </View>
    );
  };

  const renderResumoHero = () => {
    if (!stats) return null;
    const corMedia = corNota(stats.media);
    return (
      <View style={styles.hero}>
        <View style={styles.heroLeft}>
          <Text style={styles.heroLabel}>Média geral</Text>
          <Text style={[styles.heroMedia, { color: corMedia }]}>
            {stats.media != null ? fmtNota(stats.media) : '—'}
          </Text>
          <Text style={styles.heroSub}>
            {stats.qtd} {stats.qtd === 1 ? 'prova' : 'provas'} · {stats.pctAprovacao}% com nota ≥ 5
          </Text>
          <View style={styles.heroMiniRow}>
            <View style={styles.heroMini}>
              <MaterialCommunityIcons name="arrow-up-bold" size={14} color="#2E7D32" />
              <Text style={styles.heroMiniVal}>{fmtNota(stats.melhor)}</Text>
              <Text style={styles.heroMiniLab}>melhor</Text>
            </View>
            <View style={styles.heroMiniDiv} />
            <View style={styles.heroMini}>
              <MaterialCommunityIcons name="arrow-down-bold" size={14} color="#C62828" />
              <Text style={styles.heroMiniVal}>{fmtNota(stats.pior)}</Text>
              <Text style={styles.heroMiniLab}>menor</Text>
            </View>
            {stats.taxaAcertos != null ? (
              <>
                <View style={styles.heroMiniDiv} />
                <View style={styles.heroMini}>
                  <MaterialCommunityIcons name="check-all" size={14} color="#1565C0" />
                  <Text style={styles.heroMiniVal}>{stats.taxaAcertos}%</Text>
                  <Text style={styles.heroMiniLab}>acertos</Text>
                </View>
              </>
            ) : null}
          </View>
        </View>
        <View style={[styles.heroIconWrap, { backgroundColor: `${corMedia}18` }]}>
          <MaterialCommunityIcons name="chart-arc" size={40} color={corMedia} />
        </View>
      </View>
    );
  };

  const renderInsight = () => {
    if (!stats?.insight) return null;
    return (
      <View style={styles.insightBox}>
        <MaterialCommunityIcons name="lightbulb-on-outline" size={22} color="#F9A825" />
        <Text style={styles.insightTxt}>{stats.insight}</Text>
      </View>
    );
  };

  const renderTendenciaSpark = () => {
    if (!stats?.ultimasSpark?.length) return null;
    const maxN = Math.max(...stats.ultimasSpark, 10);
    return (
      <View style={styles.painel}>
        <View style={styles.painelHead}>
          <MaterialCommunityIcons name={stats.tendenciaIcon} size={20} color={stats.tendenciaCor} />
          <Text style={styles.painelTit}>Evolução recente</Text>
          <View style={[styles.tagTend, { backgroundColor: `${stats.tendenciaCor}18` }]}>
            <Text style={[styles.tagTendTxt, { color: stats.tendenciaCor }]}>{stats.tendenciaLabel}</Text>
          </View>
        </View>
        <Text style={styles.painelSub}>Últimas {stats.ultimasSpark.length} provas (mais antiga → mais recente)</Text>
        <View style={styles.sparkRow}>
          {stats.ultimasSpark.map((n, i) => {
            const h = Math.max(8, Math.round((n / maxN) * 56));
            const cor = corNota(n);
            const isLast = i === stats.ultimasSpark.length - 1;
            return (
              <View key={`sp-${i}`} style={styles.sparkCol}>
                <View style={[styles.sparkBar, { height: h, backgroundColor: cor, opacity: isLast ? 1 : 0.65 }]} />
                <Text style={[styles.sparkNota, { color: cor }]}>{fmtNota(n)}</Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  const renderDistribuicao = () => {
    if (!stats) return null;
    const total = stats.qtd || 1;
    const blocos = [
      { key: 'otimo', label: '9–10', cor: '#2E7D32', n: stats.faixas.otimo },
      { key: 'bom', label: '7–8,9', cor: '#558B2F', n: stats.faixas.bom },
      { key: 'regular', label: '5–6,9', cor: '#EF6C00', n: stats.faixas.regular },
      { key: 'baixo', label: '< 5', cor: '#C62828', n: stats.faixas.baixo },
    ];
    return (
      <View style={styles.painel}>
        <Text style={styles.painelTit}>Distribuição das notas</Text>
        <Text style={styles.painelSub}>Quantas provas caem em cada faixa</Text>
        {blocos.map((b) => {
          const pct = Math.round((b.n / total) * 100);
          return (
            <View key={b.key} style={styles.faixaRow}>
              <Text style={styles.faixaLab}>{b.label}</Text>
              <View style={styles.faixaTrack}>
                <View style={[styles.faixaFill, { width: `${pct}%`, backgroundColor: b.cor }]} />
              </View>
              <Text style={styles.faixaCnt}>{b.n}</Text>
            </View>
          );
        })}
      </View>
    );
  };

  const renderMaterias = () => {
    if (!stats?.materias?.length) return null;
    return (
      <View style={styles.painel}>
        <Text style={styles.painelTit}>Por matéria</Text>
        <Text style={styles.painelSub}>Média em cada disciplina corrigida</Text>
        {stats.materias.map((m) => {
          const cor = corNota(m.media);
          const pctBar = Math.min(100, Math.round((m.media / 10) * 100));
          return (
            <View key={m.nome} style={styles.matRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.matNome} numberOfLines={1}>{m.nome}</Text>
                <Text style={styles.matQtd}>{m.qtd} {m.qtd === 1 ? 'prova' : 'provas'}</Text>
              </View>
              <View style={styles.matDir}>
                <Text style={[styles.matMedia, { color: cor }]}>{fmtNota(m.media)}</Text>
                <View style={styles.matBarTrack}>
                  <View style={[styles.matBarFill, { width: `${pctBar}%`, backgroundColor: cor }]} />
                </View>
              </View>
            </View>
          );
        })}
      </View>
    );
  };

  const renderConquistas = () => {
    if (!stats?.conquistas?.length) return null;
    return (
      <View style={styles.painelFlush}>
        <Text style={[styles.painelTit, { marginHorizontal: 16, marginBottom: 10 }]}>Conquistas do período</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.conqRow}>
          {stats.conquistas.map((c, i) => (
            <View key={`${c.tit}-${i}`} style={[styles.conqCard, { borderColor: `${c.cor}44` }]}>
              <View style={[styles.conqIcon, { backgroundColor: `${c.cor}18` }]}>
                <MaterialCommunityIcons name={c.icon} size={26} color={c.cor} />
              </View>
              <Text style={styles.conqTit}>{c.tit}</Text>
              <Text style={styles.conqSub}>{c.sub}</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };

  const renderDestaqueMelhor = () => {
    if (!stats?.melhorRow) return null;
    const r = stats.melhorRow;
    const cor = corNota(stats.melhor);
    return (
      <View style={[styles.destaqueCard, { borderLeftColor: cor }]}>
        <View style={[styles.destaqueBadge, { backgroundColor: `${cor}18` }]}>
          <MaterialCommunityIcons name="medal-outline" size={28} color={cor} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.destaqueLab}>Melhor desempenho</Text>
          <Text style={styles.destaqueTit} numberOfLines={2}>{r.titulo_prova || 'Prova'}</Text>
          <Text style={styles.destaqueMeta}>{r.nome_materia} · nota {fmtNota(stats.melhor)}</Text>
          {r.nome_professor ? (
            <Text style={styles.destaqueProf}>{textoCorrecaoPor(r.nome_professor)}</Text>
          ) : null}
        </View>
      </View>
    );
  };

  const renderFiltrosLista = () => (
    <View style={styles.filtroRow}>
      <Text style={styles.filtroLab}>Ordenar:</Text>
      {[
        { k: 'recente', label: 'Recentes' },
        { k: 'maior', label: 'Maior nota' },
        { k: 'menor', label: 'Menor nota' },
      ].map((f) => {
        const ativo = ordemNotas === f.k;
        return (
          <TouchableOpacity
            key={f.k}
            style={[styles.filtroChip, ativo && styles.filtroChipAtivo]}
            onPress={() => setOrdemNotas(f.k)}
            activeOpacity={0.85}
          >
            <Text style={[styles.filtroChipTxt, ativo && styles.filtroChipTxtAtivo]}>{f.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const renderListaNotas = () => (
    <>
      <Text style={styles.listaSecTit}>Todas as provas</Text>
      {listaOrdenada.length === 0 ? (
        <View style={styles.emptyTrabBox}>
          <MaterialCommunityIcons name="clipboard-text-outline" size={34} color="#B0BEC5" />
          <Text style={styles.emptyTrabTxt}>Nenhuma nota de prova publicada ainda.</Text>
        </View>
      ) : listaOrdenada.map((row, idx) => {
        const card = renderCardNotas(row);
        if (!card) return null;
        const isRecent = ordemNotas === 'recente' && idx === 0;
        return (
          <View key={String(row.id_correcao)}>
            {isRecent ? (
              <View style={styles.novoTag}>
                <Text style={styles.novoTagTxt}>Mais recente</Text>
              </View>
            ) : null}
            {card}
          </View>
        );
      })}
    </>
  );

  const renderCardNotas = (row) => {
    const nota = row.nota_zero_dez;
    const cor = corNota(nota);
    const total = row.total_questoes ?? 0;
    const acertos = row.acertos_total ?? 0;
    const pct = total > 0 ? Math.min(100, Math.round((acertos / total) * 100)) : 0;

    return (
      <View key={String(row.id_correcao)} style={styles.notaHistCard}>
        <View style={[styles.notaBadge, { borderColor: cor, backgroundColor: `${cor}14` }]}>
          <Text style={[styles.notaBadgeNum, { color: cor }]}>{fmtNota(nota)}</Text>
          <Text style={styles.notaBadgeEsc}>0–10</Text>
        </View>
        <View style={styles.notaHistBody}>
          <Text style={styles.notaHistTit} numberOfLines={2}>
            {row.titulo_prova || 'Prova'}
          </Text>
          <View style={styles.notaChipRow}>
            <View style={[styles.notaChip, { backgroundColor: `${cor}18` }]}>
              <Text style={[styles.notaChipTxt, { color: cor }]}>{rotuloFaixaNota(nota)}</Text>
            </View>
            {row.nome_materia ? (
              <View style={styles.notaChipMat}>
                <Text style={styles.notaChipMatTxt} numberOfLines={1}>{row.nome_materia}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.notaHistMeta} numberOfLines={1}>
            {row.nome_turma || ''}
            {row.turno_turma ? ` · ${row.turno_turma}` : ''}
          </Text>
          {total > 0 ? (
            <View style={styles.acertosBlock}>
              <View style={styles.acertosLinha}>
                <Text style={styles.acertosTxt}>
                  {acertos}/{total} acertos
                </Text>
                <Text style={[styles.acertosPct, { color: cor }]}>{pct}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: cor }]} />
              </View>
            </View>
          ) : null}
          {row.nota_confiavel_zero_dez != null ? (
            <Text style={styles.notaConfLinha}>
              Nota confiável: {fmtNota(row.nota_confiavel_zero_dez)}
            </Text>
          ) : null}
          {renderLinhaProfessor(row)}
          <AppButton
            title="Ver gabarito"
            variant="outline"
            icon="file-check-outline"
            iconRight="chevron-right"
            color={GREEN.primary}
            onPress={() => abrirGabarito(row.id_correcao)}
            style={{ marginTop: 10 }}
          />
        </View>
      </View>
    );
  };

  const renderTrabalhos = () => (
    <>
      <View style={styles.trabHero}>
        <View>
          <Text style={styles.trabHeroLabel}>Média dos trabalhos</Text>
          <Text style={[styles.trabHeroNota, { color: corNota(mediaTrabalhos) }]}>
            {mediaTrabalhos != null ? fmtNota(mediaTrabalhos) : '—'}
          </Text>
          <Text style={styles.trabHeroSub}>
            {trabalhos.length} {trabalhos.length === 1 ? 'trabalho lançado' : 'trabalhos lançados'}
          </Text>
        </View>
        <View style={[styles.trabHeroIcon, { backgroundColor: `${corNota(mediaTrabalhos)}18` }]}>
          <MaterialCommunityIcons name="file-document-edit-outline" size={36} color={corNota(mediaTrabalhos)} />
        </View>
      </View>

      <Text style={styles.listaSecTit}>Notas de trabalho</Text>
      {trabalhosOrdenados.length === 0 ? (
        <View style={styles.emptyTrabBox}>
          <MaterialCommunityIcons name="file-document-outline" size={34} color="#B0BEC5" />
          <Text style={styles.emptyTrabTxt}>Nenhuma nota de trabalho lançada ainda.</Text>
        </View>
      ) : (
        trabalhosOrdenados.map((t) => {
          const cor = corNota(t.nota_zero_dez);
          return (
            <View key={`${t.id_materia}-${t.id}`} style={[styles.trabCard, { borderLeftColor: cor }]}>
              <View style={[styles.trabNotaBadge, { backgroundColor: `${cor}16` }]}>
                <Text style={[styles.trabNotaNum, { color: cor }]}>{fmtNota(t.nota_zero_dez)}</Text>
                <Text style={styles.trabNotaLab}>nota</Text>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.trabTit} numberOfLines={2}>{t.titulo || 'Trabalho'}</Text>
                <Text style={styles.trabMeta} numberOfLines={1}>{t.nome_materia || 'Matéria'}</Text>
                {t.descricao ? <Text style={styles.trabDesc}>{t.descricao}</Text> : null}
                <Text style={styles.trabFoot} numberOfLines={2}>
                  {t.nome_professor ? textoCorrecaoPor(t.nome_professor) : 'Professor não definido'}
                  {t.atualizado_em ? ` · ${t.atualizado_em}` : ''}
                </Text>
              </View>
            </View>
          );
        })
      )}
    </>
  );

  const renderCardGabarito = (row) => {
    const sel = row.id_correcao === abertoId;
    const qs = Array.isArray(row.questoes) ? row.questoes : [];
    const oficial = qs.map((q) => String(q?.gabarito || '?').trim().toUpperCase().charAt(0));
    const { leituras, certezas } = leiturasFromOmrQuestoes(qs, oficial.length || qs.length || 10);
    const cor = corNota(row.nota_zero_dez);

    return (
      <View key={String(row.id_correcao)} style={styles.card}>
        <TouchableOpacity
          style={styles.cardHead}
          onPress={() => setAbertoId(sel ? null : row.id_correcao)}
          activeOpacity={0.85}
        >
          <View style={[styles.gabIconMini, { backgroundColor: `${cor}18` }]}>
            <MaterialCommunityIcons name="file-document-outline" size={22} color={cor} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.cardTitulo} numberOfLines={2}>
              {row.titulo_prova || 'Prova'}
            </Text>
            <Text style={styles.cardMeta} numberOfLines={1}>
              {row.nome_materia || 'Matéria'}
            </Text>
            {renderLinhaProfessor(row)}
            <Text style={styles.cardData}>Nota: {fmtNota(row.nota_zero_dez)}</Text>
          </View>
          <MaterialCommunityIcons name={sel ? 'chevron-up' : 'chevron-down'} size={24} color="#999" />
        </TouchableOpacity>
        {sel && oficial.length > 0 ? (
          <View style={styles.detail}>
            <AppButton
              title="PDF — gabarito oficial e sua marcação"
              icon="file-pdf-box"
              color={GREEN.primary}
              onPress={() => gerarPdfRevisao(row.id_correcao)}
              loading={pdfBusyId === row.id_correcao}
              disabled={pdfBusyId === row.id_correcao}
              style={{ marginBottom: 10 }}
            />
            <Text style={styles.pdfAjuda}>
              Oficial da prova à esquerda; suas bolhas marcadas à direita. Em caso de dúvida, fale com o professor.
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
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={GREEN.primary} />
      <View style={[styles.header, { backgroundColor: GREEN.primary , paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notas e gabaritos</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={[styles.abaBar, { backgroundColor: GREEN.pale }]}>
        <TouchableOpacity
          style={[styles.abaCel, aba === 'notas' && styles.abaCelAtiva]}
          onPress={() => setAba('notas')}
          activeOpacity={0.88}
        >
          <MaterialCommunityIcons
            name="chart-timeline-variant"
            size={20}
            color={aba === 'notas' ? GREEN.primary : '#666'}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.abaTxt, aba === 'notas' && styles.abaTxtAtiva]}>Prova</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.abaCel, aba === 'gabarito' && styles.abaCelAtiva]}
          onPress={() => setAba('gabarito')}
          activeOpacity={0.88}
        >
          <MaterialCommunityIcons
            name="file-check-outline"
            size={20}
            color={aba === 'gabarito' ? GREEN.primary : '#666'}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.abaTxt, aba === 'gabarito' && styles.abaTxtAtiva]}>Gabaritos</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.abaCel, aba === 'trabalhos' && styles.abaCelAtiva]}
          onPress={() => setAba('trabalhos')}
          activeOpacity={0.88}
        >
          <MaterialCommunityIcons
            name="file-document-edit-outline"
            size={20}
            color={aba === 'trabalhos' ? GREEN.primary : '#666'}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.abaTxt, aba === 'trabalhos' && styles.abaTxtAtiva]}>Notas de trabalho</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN.secondary} />
        </View>
      ) : lista.length === 0 && trabalhos.length === 0 ? (
        <View style={styles.center}>
          <MaterialCommunityIcons name="clipboard-text-off-outline" size={48} color="#BDBDBD" />
          <Text style={styles.emptyTit}>Nenhuma nota publicada</Text>
          <Text style={styles.emptySub}>
            Quando o professor registrar prova ou trabalho, as notas aparecem aqui.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {aba === 'notas' ? (
            <>
              {renderResumoHero()}
              {renderInsight()}
              {renderTendenciaSpark()}
              {renderDistribuicao()}
              {renderMaterias()}
              {renderConquistas()}
              {renderDestaqueMelhor()}
              {renderFiltrosLista()}
              {renderListaNotas()}
            </>
          ) : aba === 'gabarito' ? (
            <>
              <Text style={styles.intro}>
                Compare o gabarito oficial com o que foi lido na sua folha. Toque na prova para expandir ou gere o PDF completo.
              </Text>
              {lista.length === 0 ? (
                <View style={styles.emptyTrabBox}>
                  <MaterialCommunityIcons name="file-check-outline" size={34} color="#B0BEC5" />
                  <Text style={styles.emptyTrabTxt}>Nenhum gabarito publicado ainda.</Text>
                </View>
              ) : (
                lista.map(renderCardGabarito)
              )}
            </>
          ) : (
            renderTrabalhos()
          )}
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
  abaBar: { flexDirection: 'row', marginHorizontal: 12, marginTop: 10, marginBottom: 4, borderRadius: 14, padding: 4 },
  abaCel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
  },
  abaCelAtiva: { backgroundColor: '#FFF', elevation: 2 },
  abaTxt: { fontSize: 12, fontWeight: '600', color: '#666' },
  abaTxtAtiva: { color: '#1B5E20', fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
  scroll: { padding: 16, paddingBottom: 32 },
  intro: { fontSize: 13, color: '#546E57', marginBottom: 14, lineHeight: 20 },
  emptyTit: { fontSize: 17, fontWeight: 'bold', color: '#555', marginTop: 14, textAlign: 'center' },
  emptySub: { fontSize: 14, color: '#888', marginTop: 8, textAlign: 'center', lineHeight: 20 },

  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E8F5E9',
    elevation: 3,
    shadowColor: '#1B5E20',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  heroLeft: { flex: 1 },
  heroLabel: { fontSize: 12, fontWeight: '700', color: '#757575', textTransform: 'uppercase', letterSpacing: 0.6 },
  heroMedia: { fontSize: 36, fontWeight: '900', marginTop: 4 },
  heroSub: { fontSize: 12, color: '#888', marginTop: 4 },
  heroIconWrap: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  heroMiniRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, flexWrap: 'wrap' },
  heroMini: { alignItems: 'center', minWidth: 52 },
  heroMiniVal: { fontSize: 14, fontWeight: '800', color: '#333', marginTop: 2 },
  heroMiniLab: { fontSize: 10, color: '#999', marginTop: 1 },
  heroMiniDiv: { width: 1, height: 28, backgroundColor: '#E0E0E0', marginHorizontal: 10 },

  insightBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFDE7',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FFF9C4',
  },
  insightTxt: { flex: 1, marginLeft: 10, fontSize: 13, color: '#5D4037', lineHeight: 20 },

  painel: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  painelFlush: { marginBottom: 14 },
  painelHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  painelTit: { flex: 1, fontSize: 15, fontWeight: '800', color: '#1B5E20', marginLeft: 8 },
  painelSub: { fontSize: 12, color: '#888', marginBottom: 12 },
  tagTend: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  tagTendTxt: { fontSize: 11, fontWeight: '800' },

  sparkRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 80, paddingTop: 8 },
  sparkCol: { flex: 1, alignItems: 'center', marginHorizontal: 2 },
  sparkBar: { width: '70%', maxWidth: 28, borderRadius: 6, minHeight: 8 },
  sparkNota: { fontSize: 10, fontWeight: '700', marginTop: 6 },

  faixaRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  faixaLab: { width: 52, fontSize: 12, fontWeight: '600', color: '#555' },
  faixaTrack: { flex: 1, height: 10, backgroundColor: '#ECEFF1', borderRadius: 5, overflow: 'hidden', marginHorizontal: 8 },
  faixaFill: { height: '100%', borderRadius: 5 },
  faixaCnt: { width: 20, fontSize: 13, fontWeight: '800', color: '#333', textAlign: 'right' },

  matRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEE' },
  matNome: { fontSize: 14, fontWeight: '700', color: '#212121' },
  matQtd: { fontSize: 11, color: '#999', marginTop: 2 },
  matDir: { width: 72, alignItems: 'flex-end' },
  matMedia: { fontSize: 18, fontWeight: '900' },
  matBarTrack: { width: 72, height: 4, backgroundColor: '#ECEFF1', borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  matBarFill: { height: '100%', borderRadius: 2 },

  conqRow: { paddingHorizontal: 16, paddingBottom: 4, gap: 10 },
  conqCard: {
    width: 108,
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.5,
    marginRight: 10,
    alignItems: 'center',
    elevation: 1,
  },
  conqIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  conqTit: { fontSize: 12, fontWeight: '800', color: '#333', textAlign: 'center' },
  conqSub: { fontSize: 10, color: '#888', marginTop: 4, textAlign: 'center' },

  destaqueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderLeftWidth: 5,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  destaqueBadge: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  destaqueLab: { fontSize: 11, fontWeight: '700', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5 },
  destaqueTit: { fontSize: 15, fontWeight: '800', color: '#212121', marginTop: 2 },
  destaqueMeta: { fontSize: 12, color: '#666', marginTop: 4 },
  destaqueProf: { fontSize: 11, color: '#33691E', marginTop: 6, fontWeight: '600' },

  filtroRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 },
  filtroLab: { fontSize: 13, fontWeight: '600', color: '#555', marginRight: 8 },
  filtroChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#C8E6C9',
    backgroundColor: '#FFF',
    marginRight: 8,
    marginBottom: 4,
  },
  filtroChipAtivo: { backgroundColor: GREEN.primary, borderColor: GREEN.primary },
  filtroChipTxt: { fontSize: 12, fontWeight: '700', color: '#424242' },
  filtroChipTxtAtivo: { color: '#FFF' },

  listaSecTit: { fontSize: 14, fontWeight: '800', color: '#555', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.8 },
  novoTag: { alignSelf: 'flex-start', backgroundColor: GREEN.primary, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginBottom: 6 },
  novoTagTxt: { fontSize: 10, fontWeight: '800', color: '#FFF', letterSpacing: 0.4 },

  notaChipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 6, gap: 6 },
  notaChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  notaChipTxt: { fontSize: 11, fontWeight: '800' },
  notaChipMat: { maxWidth: '60%', backgroundColor: '#F5F5F5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  notaChipMatTxt: { fontSize: 11, color: '#616161', fontWeight: '600' },

  notaHistCard: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  notaBadge: {
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 2,
    paddingVertical: 10,
    marginRight: 12,
  },
  notaBadgeNum: { fontSize: 22, fontWeight: '900' },
  notaBadgeEsc: { fontSize: 10, color: '#9E9E9E', marginTop: 2, fontWeight: '600' },
  notaHistBody: { flex: 1 },
  notaHistTit: { fontSize: 16, fontWeight: '700', color: '#212121', lineHeight: 22 },
  notaHistMeta: { fontSize: 12, color: '#666', marginTop: 4 },
  acertosBlock: { marginTop: 10 },
  acertosLinha: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  acertosTxt: { fontSize: 12, color: '#555', fontWeight: '600' },
  acertosPct: { fontSize: 12, fontWeight: '800' },
  progressTrack: { height: 6, backgroundColor: '#ECEFF1', borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  notaConfLinha: { fontSize: 11, color: '#888', marginTop: 8 },
  notaHistData: { fontSize: 11, color: '#AAA', marginTop: 6 },
  autorLinha: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8, gap: 6 },
  autorTxt: { flex: 1, fontSize: 11, color: '#33691E', fontWeight: '600', lineHeight: 16 },
  btnVerGabarito: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E8F5E9',
  },
  btnVerGabaritoTxt: { flex: 1, marginLeft: 6, fontSize: 14, fontWeight: '700', color: GREEN.primary },

  trabHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E3F2FD',
    elevation: 2,
  },
  trabHeroLabel: { fontSize: 12, fontWeight: '800', color: '#607D8B', textTransform: 'uppercase', letterSpacing: 0.6 },
  trabHeroNota: { fontSize: 34, fontWeight: '900', marginTop: 4 },
  trabHeroSub: { fontSize: 12, color: '#78909C', marginTop: 2 },
  trabHeroIcon: { width: 62, height: 62, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emptyTrabBox: { backgroundColor: '#FFF', borderRadius: 16, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: '#ECEFF1' },
  emptyTrabTxt: { color: '#78909C', fontSize: 13, fontWeight: '700', marginTop: 8, textAlign: 'center' },
  trabCard: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderLeftWidth: 5,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  trabNotaBadge: { width: 66, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingVertical: 10 },
  trabNotaNum: { fontSize: 20, fontWeight: '900' },
  trabNotaLab: { fontSize: 10, color: '#90A4AE', fontWeight: '800', marginTop: 2 },
  trabTit: { fontSize: 16, fontWeight: '800', color: '#263238' },
  trabMeta: { color: '#607D8B', fontSize: 12, fontWeight: '700', marginTop: 4 },
  trabDesc: { color: '#546E7A', fontSize: 12, lineHeight: 17, marginTop: 6 },
  trabFoot: { color: '#33691E', fontSize: 11, fontWeight: '600', lineHeight: 16, marginTop: 8 },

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
  gabIconMini: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitulo: { fontSize: 16, fontWeight: '700', color: '#1B5E20' },
  cardMeta: { fontSize: 12, color: '#666', marginTop: 4 },
  cardData: { fontSize: 11, color: '#999', marginTop: 6 },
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
