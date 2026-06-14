function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderTabela(t) {
  if (!t || !Array.isArray(t.linhas) || t.linhas.length === 0) {
    return `<p class="vazio">Nenhum registro no período selecionado.</p>`;
  }
  const cols = t.colunas || [];
  const head = cols.map((c) => `<th>${escHtml(c)}</th>`).join('');
  const body = t.linhas
    .map(
      (row) =>
        `<tr>${(Array.isArray(row) ? row : []).map((cell) => `<td>${escHtml(cell)}</td>`).join('')}</tr>`,
    )
    .join('');
  return `
    <div class="tbl-wrap">
      <h4>${escHtml(t.titulo || 'Detalhes')}</h4>
      <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
    </div>`;
}

function renderSecao(sec) {
  const linhas = (sec.linhas || [])
    .map(
      (l) =>
        `<div class="kpi"><span class="kpi-l">${escHtml(l.label)}</span><span class="kpi-v">${escHtml(l.valor)}</span></div>`,
    )
    .join('');

  const nota = sec.nota ? `<p class="nota">${escHtml(sec.nota)}</p>` : '';
  const periodo = sec.periodo ? `<p class="sub">${escHtml(sec.periodo)}</p>` : '';

  const tabelas = [];
  if (sec.tabela) tabelas.push(renderTabela(sec.tabela));
  if (Array.isArray(sec.tabelas)) sec.tabelas.forEach((t) => tabelas.push(renderTabela(t)));

  return `
    <section class="sec">
      <h3>${escHtml(sec.titulo)}</h3>
      ${periodo}
      <div class="kpis">${linhas}</div>
      ${nota}
      ${tabelas.join('')}
    </section>`;
}

export function htmlRelatorioAdmin(relatorio) {
  const r = relatorio || {};
  const f = r.filtros || {};
  const secoes = (r.secoes || []).map(renderSecao).join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8"/>
  <title>${escHtml(r.titulo || 'Relatório UniCheck')}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Helvetica, Arial, sans-serif; color: #212121; margin: 0; padding: 28px 32px; font-size: 13px; line-height: 1.45; }
    .capa { background: linear-gradient(135deg, #9A1F1F 0%, #6A1B9A 100%); color: #fff; border-radius: 16px; padding: 24px 28px; margin-bottom: 24px; }
    .capa h1 { margin: 0 0 8px; font-size: 22px; font-weight: 800; }
    .capa p { margin: 4px 0; opacity: 0.92; font-size: 13px; }
    .meta { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 20px; }
    .meta span { background: #F3E5F5; color: #4A148C; padding: 6px 12px; border-radius: 999px; font-weight: 700; font-size: 12px; }
    .sec { margin-bottom: 28px; page-break-inside: avoid; }
    .sec h3 { color: #9A1F1F; font-size: 16px; margin: 0 0 6px; border-bottom: 2px solid #FFCDD2; padding-bottom: 6px; }
    .sub { color: #666; font-size: 12px; margin: 0 0 10px; }
    .nota { font-size: 11px; color: #888; font-style: italic; margin: 8px 0 12px; }
    .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 12px; }
    .kpi { background: #FAFAFA; border: 1px solid #EEE; border-radius: 10px; padding: 10px 14px; min-width: 140px; }
    .kpi-l { display: block; font-size: 11px; color: #757575; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; }
    .kpi-v { display: block; font-size: 20px; font-weight: 800; color: #1A237E; margin-top: 4px; }
    .tbl-wrap { margin-top: 12px; }
    .tbl-wrap h4 { font-size: 13px; color: #3949AB; margin: 0 0 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #E8EAF6; color: #283593; text-align: left; padding: 8px 10px; font-weight: 700; }
    td { border-bottom: 1px solid #ECEFF1; padding: 7px 10px; vertical-align: top; }
    tr:nth-child(even) td { background: #FAFAFA; }
    .vazio { color: #999; font-style: italic; }
    .rodape { margin-top: 32px; text-align: center; color: #B0BEC5; font-size: 11px; border-top: 1px solid #EEE; padding-top: 16px; }
  </style>
</head>
<body>
  <div class="capa">
    <h1>${escHtml(r.titulo || 'Relatório UniCheck')}</h1>
    <p>Período: ${escHtml(f.periodo_label || '—')}</p>
    <p>Gerado em: ${escHtml(r.gerado_em_br || '')}</p>
  </div>
  <div class="meta">
    <span>${escHtml(f.escopo_label || f.escopo || 'Relatório')}</span>
    <span>${escHtml(f.periodo_label || '')}</span>
  </div>
  ${secoes}
  <div class="rodape">UniCheck · Relatório administrativo · Documento gerado automaticamente</div>
</body>
</html>`;
}

export function nomePdfRelatorio(relatorio) {
  const escopo = String(relatorio?.filtros?.escopo || 'geral');
  const periodo = String(relatorio?.filtros?.periodo || 'tudo');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `Relatorio UniCheck ${escopo} ${periodo} ${stamp}.pdf`.replace(/\s+/g, ' ');
}
