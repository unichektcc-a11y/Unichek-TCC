const { resumoAuditoria } = require('./auditService');

const ESCOPOS_VALIDOS = new Set(['geral', 'usuarios', 'provas', 'notas', 'agenda', 'auditoria', 'conteudo']);
const PERIODOS_VALIDOS = new Set(['tudo', 'hoje', 'dia', 'mes', 'ano', 'intervalo']);

function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function round2(v) {
    return Math.round(num(v) * 100) / 100;
}

function truncLabel(s, max = 28) {
    const t = String(s || '').trim();
    if (t.length <= max) return t || '—';
    return `${t.slice(0, max - 1)}…`;
}

function pad2(n) {
    return String(n).padStart(2, '0');
}

function formatarDataBr(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const [y, m, d] = iso.split('-');
    if (!y || !m || !d) return iso;
    return `${d}/${m}/${y}`;
}

function hojeIsoLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function validarIsoData(s) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '').trim());
}

function validarIsoMes(s) {
    return /^\d{4}-\d{2}$/.test(String(s || '').trim());
}

function validarAno(s) {
    const y = parseInt(String(s || ''), 10);
    return Number.isFinite(y) && y >= 2000 && y <= 2100;
}

/**
 * @param {object} q query params
 */
function parseFiltrosRelatorio(q = {}) {
    const escopo = String(q.escopo || 'geral').toLowerCase().trim();
    const periodo = String(q.periodo || 'tudo').toLowerCase().trim();

    if (!ESCOPOS_VALIDOS.has(escopo)) {
        throw new Error(`Escopo inválido. Use: ${[...ESCOPOS_VALIDOS].join(', ')}.`);
    }
    if (!PERIODOS_VALIDOS.has(periodo)) {
        throw new Error(`Período inválido. Use: ${[...PERIODOS_VALIDOS].join(', ')}.`);
    }

    const data = String(q.data || '').trim();
    const mes = String(q.mes || '').trim();
    const ano = String(q.ano || '').trim();
    const data_inicio = String(q.data_inicio || q.inicio || '').trim();
    const data_fim = String(q.data_fim || q.fim || '').trim();

    if (periodo === 'dia' && !validarIsoData(data)) {
        throw new Error('Informe data no formato AAAA-MM-DD para o período "dia".');
    }
    if (periodo === 'mes' && !validarIsoMes(mes)) {
        throw new Error('Informe mês no formato AAAA-MM para o período "mes".');
    }
    if (periodo === 'ano' && !validarAno(ano)) {
        throw new Error('Informe ano válido (AAAA) para o período "ano".');
    }
    if (periodo === 'intervalo') {
        if (!validarIsoData(data_inicio) || !validarIsoData(data_fim)) {
            throw new Error('Informe data_inicio e data_fim (AAAA-MM-DD) para o intervalo.');
        }
        if (data_inicio > data_fim) {
            throw new Error('data_inicio não pode ser posterior a data_fim.');
        }
    }

    return { escopo, periodo, data, mes, ano, data_inicio, data_fim };
}

/**
 * Gera cláusula SQL AND para filtro de período em coluna datetime/date.
 * @returns {{ sql: string, label: string }}
 */
function clausulaPeriodo(filtros, colExpr) {
    const { periodo, data, mes, ano, data_inicio, data_fim } = filtros;
    const col = colExpr;

    if (periodo === 'tudo') {
        return { sql: '', label: 'Todo o histórico' };
    }
    if (periodo === 'hoje') {
        const h = hojeIsoLocal();
        return {
            sql: ` AND CAST(${col} AS DATE) = CAST(SYSDATETIME() AS DATE)`,
            label: `Hoje (${formatarDataBr(h)})`,
        };
    }
    if (periodo === 'dia') {
        const dEsc = data.replace(/'/g, "''");
        return {
            sql: ` AND CAST(${col} AS DATE) = CAST('${dEsc}' AS DATE)`,
            label: `Dia ${formatarDataBr(data)}`,
        };
    }
    if (periodo === 'mes') {
        const mEsc = mes.replace(/'/g, "''");
        return {
            sql: ` AND FORMAT(${col}, 'yyyy-MM') = '${mEsc}'`,
            label: `Mês ${mes.split('-')[1]}/${mes.split('-')[0]}`,
        };
    }
    if (periodo === 'ano') {
        return {
            sql: ` AND YEAR(${col}) = ${parseInt(ano, 10)}`,
            label: `Ano ${ano}`,
        };
    }
    if (periodo === 'intervalo') {
        const iEsc = data_inicio.replace(/'/g, "''");
        const fEsc = data_fim.replace(/'/g, "''");
        return {
            sql: ` AND CAST(${col} AS DATE) >= CAST('${iEsc}' AS DATE) AND CAST(${col} AS DATE) <= CAST('${fEsc}' AS DATE)`,
            label: `De ${formatarDataBr(data_inicio)} a ${formatarDataBr(data_fim)}`,
        };
    }
    return { sql: '', label: 'Todo o histórico' };
}

async function querySafe(pool, sqlText, fallback = []) {
    try {
        const r = await pool.request().query(sqlText);
        return r.recordset || [];
    } catch (e) {
        if (/invalid object name/i.test(e.message || '')) return fallback;
        throw e;
    }
}

async function secaoUsuarios(pool) {
    const raw = await querySafe(
        pool,
        `
        SELECT
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='aluno' THEN 1 ELSE 0 END) AS alunos,
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='professor' THEN 1 ELSE 0 END) AS professores,
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='admin' THEN 1 ELSE 0 END) AS admins,
            COUNT(*) AS total
        FROM dbo.Usuarios
        `,
        [{ alunos: 0, professores: 0, admins: 0, total: 0 }],
    );
    const u = raw[0] || {};
    const turmas = await querySafe(
        pool,
        `
        SELECT TOP 10 ISNULL(t.nome_turma, N'Sem turma') AS turma, COUNT(*) AS alunos
        FROM dbo.Usuarios u
        LEFT JOIN dbo.Turmas t ON t.id = u.id_turma
        WHERE LOWER(LTRIM(RTRIM(ISNULL(u.tipo,'')))) = 'aluno'
        GROUP BY t.nome_turma
        ORDER BY alunos DESC
        `,
    );
    return {
        titulo: 'Comunidade UniCheck',
        linhas: [
            { label: 'Total de usuários', valor: num(u.total) },
            { label: 'Alunos', valor: num(u.alunos) },
            { label: 'Professores', valor: num(u.professores) },
            { label: 'Administradores', valor: num(u.admins) },
        ],
        tabela: {
            titulo: 'Alunos por turma (top 10)',
            colunas: ['Turma', 'Alunos'],
            linhas: turmas.map((r) => [truncLabel(r.turma, 32), num(r.alunos)]),
        },
        nota: 'Cadastro de usuários não possui filtro por data — valores refletem o estado atual.',
    };
}

async function secaoProvas(pool, filtros) {
    const p = clausulaPeriodo(filtros, 'COALESCE(p.data_prova, p.dt_criacao)');
    const totais = await querySafe(
        pool,
        `
        SELECT COUNT(*) AS total
        FROM dbo.Provas p
        WHERE 1=1 ${p.sql}
        `,
        [{ total: 0 }],
    );
    const porMes = await querySafe(
        pool,
        `
        SELECT TOP 12
            FORMAT(COALESCE(p.data_prova, p.dt_criacao), 'yyyy-MM') AS mes,
            COUNT(*) AS qtd
        FROM dbo.Provas p
        WHERE 1=1 ${p.sql}
        GROUP BY FORMAT(COALESCE(p.data_prova, p.dt_criacao), 'yyyy-MM')
        ORDER BY mes DESC
        `,
    );
    const porMateria = await querySafe(
        pool,
        `
        SELECT TOP 10
            ISNULL(m.nome_materia, N'Sem matéria') AS materia,
            COUNT(*) AS qtd
        FROM dbo.Provas p
        LEFT JOIN dbo.Materias m ON m.id = p.id_materia
        WHERE 1=1 ${p.sql}
        GROUP BY m.nome_materia
        ORDER BY qtd DESC
        `,
    );
    const recentes = await querySafe(
        pool,
        `
        SELECT TOP 15
            ISNULL(p.titulo, N'Prova') AS titulo,
            ISNULL(m.nome_materia, N'—') AS materia,
            CONVERT(varchar(10), COALESCE(p.data_prova, p.dt_criacao), 103) AS data_ref
        FROM dbo.Provas p
        LEFT JOIN dbo.Materias m ON m.id = p.id_materia
        WHERE 1=1 ${p.sql}
        ORDER BY COALESCE(p.data_prova, p.dt_criacao) DESC
        `,
    );
    return {
        titulo: 'Provas',
        periodo: p.label,
        linhas: [{ label: 'Provas no período', valor: num(totais[0]?.total) }],
        tabelas: [
            {
                titulo: 'Provas por mês',
                colunas: ['Mês', 'Quantidade'],
                linhas: porMes.map((r) => [String(r.mes || '—'), num(r.qtd)]),
            },
            {
                titulo: 'Provas por matéria (top 10)',
                colunas: ['Matéria', 'Quantidade'],
                linhas: porMateria.map((r) => [truncLabel(r.materia, 30), num(r.qtd)]),
            },
            {
                titulo: 'Últimas provas do período',
                colunas: ['Título', 'Matéria', 'Data'],
                linhas: recentes.map((r) => [truncLabel(r.titulo, 36), truncLabel(r.materia, 20), r.data_ref || '—']),
            },
        ],
    };
}

async function secaoNotas(pool, filtros) {
    const p = clausulaPeriodo(filtros, 'COALESCE(c.atualizado_em, c.criado_em)');
    const totais = await querySafe(
        pool,
        `
        SELECT
            COUNT(*) AS total,
            AVG(CAST(c.nota_zero_dez AS FLOAT)) AS media,
            SUM(CASE WHEN CAST(c.nota_zero_dez AS FLOAT) >= 6 THEN 1 ELSE 0 END) AS aprovados
        FROM dbo.Correcoes_Prova_Omr c
        WHERE 1=1 ${p.sql}
        `,
        [{ total: 0, media: null, aprovados: 0 }],
    );
    const t = totais[0] || {};
    const total = num(t.total);
    const dist = await querySafe(
        pool,
        `
        SELECT
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) < 2 THEN 1 ELSE 0 END) AS faixa_0_2,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 2 AND CAST(nota_zero_dez AS FLOAT) < 4 THEN 1 ELSE 0 END) AS faixa_2_4,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 4 AND CAST(nota_zero_dez AS FLOAT) < 6 THEN 1 ELSE 0 END) AS faixa_4_6,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 6 AND CAST(nota_zero_dez AS FLOAT) < 8 THEN 1 ELSE 0 END) AS faixa_6_8,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 8 THEN 1 ELSE 0 END) AS faixa_8_10
        FROM dbo.Correcoes_Prova_Omr c
        WHERE 1=1 ${p.sql}
        `,
        [{ faixa_0_2: 0, faixa_2_4: 0, faixa_4_6: 0, faixa_6_8: 0, faixa_8_10: 0 }],
    );
    const d = dist[0] || {};
    const porTurma = await querySafe(
        pool,
        `
        SELECT TOP 10
            ISNULL(t.nome_turma, N'Sem turma') AS turma,
            COUNT(*) AS qtd,
            AVG(CAST(c.nota_zero_dez AS FLOAT)) AS media
        FROM dbo.Correcoes_Prova_Omr c
        LEFT JOIN dbo.Turmas t ON t.id = c.id_turma
        WHERE 1=1 ${p.sql}
        GROUP BY t.nome_turma
        ORDER BY qtd DESC
        `,
    );
    const topProvas = await querySafe(
        pool,
        `
        SELECT TOP 10
            ISNULL(p.titulo, N'Prova') AS prova,
            COUNT(*) AS qtd,
            AVG(CAST(c.nota_zero_dez AS FLOAT)) AS media
        FROM dbo.Correcoes_Prova_Omr c
        INNER JOIN dbo.Provas p ON p.id = c.id_prova
        WHERE 1=1 ${p.sql}
        GROUP BY p.titulo
        ORDER BY qtd DESC
        `,
    );
    return {
        titulo: 'Notas e correções OMR',
        periodo: p.label,
        linhas: [
            { label: 'Correções no período', valor: total },
            { label: 'Média geral', valor: t.media != null ? round2(t.media) : '—' },
            {
                label: 'Taxa de aprovação (≥ 6,0)',
                valor: total > 0 ? `${round2((num(t.aprovados) / total) * 100)}%` : '—',
            },
        ],
        tabelas: [
            {
                titulo: 'Distribuição por faixa de nota',
                colunas: ['Faixa', 'Quantidade'],
                linhas: [
                    ['0–2', num(d.faixa_0_2)],
                    ['2–4', num(d.faixa_2_4)],
                    ['4–6', num(d.faixa_4_6)],
                    ['6–8', num(d.faixa_6_8)],
                    ['8–10', num(d.faixa_8_10)],
                ],
            },
            {
                titulo: 'Por turma (top 10)',
                colunas: ['Turma', 'Correções', 'Média'],
                linhas: porTurma.map((r) => [truncLabel(r.turma, 28), num(r.qtd), round2(r.media)]),
            },
            {
                titulo: 'Provas mais corrigidas',
                colunas: ['Prova', 'Correções', 'Média'],
                linhas: topProvas.map((r) => [truncLabel(r.prova, 32), num(r.qtd), round2(r.media)]),
            },
        ],
    };
}

async function secaoAgenda(pool, filtros) {
    const p = clausulaPeriodo(filtros, 'e.data_evento');
    const totais = await querySafe(
        pool,
        `
        SELECT COUNT(*) AS total
        FROM dbo.Agenda_Eventos e
        WHERE 1=1 ${p.sql}
        `,
        [{ total: 0 }],
    );
    const porTipo = await querySafe(
        pool,
        `
        SELECT ISNULL(LOWER(LTRIM(e.tipo)), 'outro') AS tipo, COUNT(*) AS qtd
        FROM dbo.Agenda_Eventos e
        WHERE 1=1 ${p.sql}
        GROUP BY LOWER(LTRIM(e.tipo))
        ORDER BY qtd DESC
        `,
    );
    const proximos = await querySafe(
        pool,
        `
        SELECT TOP 20
            ISNULL(e.titulo, N'Evento') AS titulo,
            ISNULL(LOWER(LTRIM(e.tipo)), 'outro') AS tipo,
            CONVERT(varchar(10), e.data_evento, 103) AS data_ev,
            ISNULL(t.nome_turma, N'—') AS turma
        FROM dbo.Agenda_Eventos e
        LEFT JOIN dbo.Turmas t ON t.id = e.id_turma
        WHERE 1=1 ${p.sql}
        ORDER BY e.data_evento DESC, e.id DESC
        `,
    );
    return {
        titulo: 'Agenda acadêmica',
        periodo: p.label,
        linhas: [{ label: 'Eventos no período', valor: num(totais[0]?.total) }],
        tabelas: [
            {
                titulo: 'Eventos por tipo',
                colunas: ['Tipo', 'Quantidade'],
                linhas: porTipo.map((r) => [truncLabel(r.tipo, 16), num(r.qtd)]),
            },
            {
                titulo: 'Eventos do período',
                colunas: ['Título', 'Tipo', 'Data', 'Turma'],
                linhas: proximos.map((r) => [
                    truncLabel(r.titulo, 28),
                    truncLabel(r.tipo, 12),
                    r.data_ev || '—',
                    truncLabel(r.turma, 18),
                ]),
            },
        ],
    };
}

async function secaoAuditoria(pool, filtros) {
    const p = clausulaPeriodo(filtros, 'a.dt_evento');
    const totais = await querySafe(
        pool,
        `
        SELECT COUNT(*) AS total
        FROM dbo.Audit_Log a
        WHERE 1=1 ${p.sql}
        `,
        [{ total: 0 }],
    );
    const porCat = await querySafe(
        pool,
        `
        SELECT TOP 12 LOWER(LTRIM(a.categoria)) AS categoria, COUNT(*) AS qtd
        FROM dbo.Audit_Log a
        WHERE 1=1 ${p.sql}
        GROUP BY LOWER(LTRIM(a.categoria))
        ORDER BY qtd DESC
        `,
    );
    const ultimos = await querySafe(
        pool,
        `
        SELECT TOP 25
            CONVERT(varchar(16), a.dt_evento, 120) AS quando,
            LOWER(LTRIM(a.categoria)) AS categoria,
            ISNULL(a.descricao, N'—') AS descricao,
            ISNULL(a.nome_executor, N'Sistema') AS executor
        FROM dbo.Audit_Log a
        WHERE 1=1 ${p.sql}
        ORDER BY a.dt_evento DESC
        `,
    );
    return {
        titulo: 'Auditoria do sistema',
        periodo: p.label,
        linhas: [{ label: 'Eventos registrados', valor: num(totais[0]?.total) }],
        tabelas: [
            {
                titulo: 'Por categoria',
                colunas: ['Categoria', 'Quantidade'],
                linhas: porCat.map((r) => [truncLabel(r.categoria, 20), num(r.qtd)]),
            },
            {
                titulo: 'Últimos eventos',
                colunas: ['Data/hora', 'Categoria', 'Descrição', 'Executor'],
                linhas: ultimos.map((r) => [
                    r.quando || '—',
                    truncLabel(r.categoria, 14),
                    truncLabel(r.descricao, 40),
                    truncLabel(r.executor, 18),
                ]),
            },
        ],
    };
}

async function secaoConteudo(pool, filtros) {
    const p = clausulaPeriodo(filtros, 'qb.dt_criacao');
    const totais = await querySafe(
        pool,
        `
        SELECT COUNT(*) AS total
        FROM dbo.Questoes_Banco qb
        WHERE 1=1 ${p.sql}
        `,
        [{ total: 0 }],
    );
    const porMateria = await querySafe(
        pool,
        `
        SELECT TOP 12
            ISNULL(m.nome_materia, N'Sem matéria') AS materia,
            COUNT(*) AS qtd
        FROM dbo.Questoes_Banco qb
        LEFT JOIN dbo.Materias m ON m.id = qb.id_materia
        WHERE 1=1 ${p.sql}
        GROUP BY m.nome_materia
        ORDER BY qtd DESC
        `,
    );
    return {
        titulo: 'Banco de questões',
        periodo: p.label,
        linhas: [{ label: 'Questões cadastradas no período', valor: num(totais[0]?.total) }],
        tabela: {
            titulo: 'Questões por matéria',
            colunas: ['Matéria', 'Quantidade'],
            linhas: porMateria.map((r) => [truncLabel(r.materia, 30), num(r.qtd)]),
        },
    };
}

const TITULOS_ESCOPO = {
    geral: 'Relatório geral UniCheck',
    usuarios: 'Relatório de usuários',
    provas: 'Relatório de provas',
    notas: 'Relatório de notas e correções',
    agenda: 'Relatório da agenda acadêmica',
    auditoria: 'Relatório de auditoria',
    conteudo: 'Relatório do banco de questões',
};

async function obterRelatorioAdmin(pool, filtrosRaw) {
    const filtros = parseFiltrosRelatorio(filtrosRaw);
    const { escopo, periodo } = filtros;

    const periodoLabel =
        periodo === 'tudo' ? 'Todo o histórico' : clausulaPeriodo(filtros, 'SYSDATETIME()').label;

    const secoes = [];
    const mapa = {
        usuarios: () => secaoUsuarios(pool),
        provas: () => secaoProvas(pool, filtros),
        notas: () => secaoNotas(pool, filtros),
        agenda: () => secaoAgenda(pool, filtros),
        auditoria: () => secaoAuditoria(pool, filtros),
        conteudo: () => secaoConteudo(pool, filtros),
    };

    if (escopo === 'geral') {
        secoes.push(await secaoUsuarios(pool));
        secoes.push(await secaoProvas(pool, filtros));
        secoes.push(await secaoNotas(pool, filtros));
        secoes.push(await secaoAgenda(pool, filtros));
        secoes.push(await secaoConteudo(pool, filtros));
        try {
            secoes.push(await secaoAuditoria(pool, filtros));
        } catch {
            /* audit table may be missing */
        }
    } else if (mapa[escopo]) {
        secoes.push(await mapa[escopo]());
    }

    const resumo = {
        escopo,
        escopo_label: TITULOS_ESCOPO[escopo] || escopo,
        periodo,
        periodo_label: periodoLabel,
    };

    // KPIs rápidos para relatório geral
    if (escopo === 'geral' || escopo === 'notas') {
        const notasSec = secoes.find((s) => s.titulo?.includes('Notas'));
        if (notasSec?.linhas) {
            notasSec.linhas.forEach((l) => {
                resumo[l.label] = l.valor;
            });
        }
    }

    let auditResumo = null;
    try {
        auditResumo = await resumoAuditoria(pool);
    } catch {
        auditResumo = null;
    }

    return {
        titulo: TITULOS_ESCOPO[escopo] || 'Relatório UniCheck',
        gerado_em: new Date().toISOString(),
        gerado_em_br: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
        filtros: resumo,
        secoes,
        audit_disponivel: !!(auditResumo && auditResumo.disponivel),
    };
}

module.exports = {
    parseFiltrosRelatorio,
    obterRelatorioAdmin,
    ESCOPOS_VALIDOS,
    PERIODOS_VALIDOS,
};
