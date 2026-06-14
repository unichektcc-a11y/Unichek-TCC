const { resumoAuditoria } = require('./auditService');

async function querySafe(pool, sqlText, fallback = []) {
    try {
        const r = await pool.request().query(sqlText);
        return r.recordset || [];
    } catch (e) {
        if (/invalid object name/i.test(e.message || '')) return fallback;
        throw e;
    }
}

function truncLabel(s, max = 22) {
    const t = String(s || '').trim();
    if (t.length <= max) return t || '—';
    return `${t.slice(0, max - 1)}…`;
}

function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function round2(v) {
    return Math.round(num(v) * 100) / 100;
}

/**
 * Agrega dados para gráficos do painel administrativo.
 * Consultas toleram tabelas ausentes (retornam listas vazias).
 */
async function obterGraficosAdmin(pool) {
    const usuariosTipo = await querySafe(
        pool,
        `
        SELECT
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='aluno' THEN 1 ELSE 0 END) AS alunos,
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='professor' THEN 1 ELSE 0 END) AS professores,
            SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='admin' THEN 1 ELSE 0 END) AS admins,
            COUNT(*) AS total
        FROM dbo.Usuarios
        WHERE (ativo IS NULL OR ativo = 1)
        `,
        [{ alunos: 0, professores: 0, admins: 0, total: 0 }],
    );
    const u0 = usuariosTipo[0] || {};
    const usuarios_por_perfil = [
        { label: 'Alunos', valor: num(u0.alunos), cor: '#7CB342' },
        { label: 'Professores', valor: num(u0.professores), cor: '#1A4371' },
        { label: 'Admins', valor: num(u0.admins), cor: '#C62828' },
    ];

    const alunosTurmaRaw = await querySafe(
        pool,
        `
        SELECT TOP 12
            ISNULL(t.nome_turma, N'Sem turma') AS label,
            COUNT(*) AS valor
        FROM dbo.Usuarios u
        LEFT JOIN dbo.Turmas t ON t.id = u.id_turma
        WHERE LOWER(LTRIM(RTRIM(ISNULL(u.tipo,'')))) = 'aluno'
          AND (u.ativo IS NULL OR u.ativo = 1)
        GROUP BY t.nome_turma
        ORDER BY valor DESC, label ASC
        `,
    );
    const alunos_por_turma = alunosTurmaRaw.map((r) => ({
        label: truncLabel(r.label, 26),
        valor: num(r.valor),
    }));

    const provasMesRaw = await querySafe(
        pool,
        `
        SELECT
            FORMAT(COALESCE(p.data_prova, p.dt_criacao), 'yyyy-MM') AS mes,
            COUNT(*) AS valor
        FROM dbo.Provas p
        WHERE COALESCE(p.data_prova, p.dt_criacao) >= DATEADD(month, -5, DATEFROMPARTS(YEAR(SYSDATETIME()), MONTH(SYSDATETIME()), 1))
        GROUP BY FORMAT(COALESCE(p.data_prova, p.dt_criacao), 'yyyy-MM')
        ORDER BY mes ASC
        `,
    );
    const provas_por_mes = provasMesRaw.map((r) => ({
        label: String(r.mes || '').slice(5) + '/' + String(r.mes || '').slice(2, 4),
        valor: num(r.valor),
        mes: r.mes,
    }));

    const correcoesMesRaw = await querySafe(
        pool,
        `
        SELECT
            FORMAT(c.atualizado_em, 'yyyy-MM') AS mes,
            COUNT(*) AS valor
        FROM dbo.Correcoes_Prova_Omr c
        WHERE c.atualizado_em >= DATEADD(month, -5, DATEFROMPARTS(YEAR(SYSDATETIME()), MONTH(SYSDATETIME()), 1))
        GROUP BY FORMAT(c.atualizado_em, 'yyyy-MM')
        ORDER BY mes ASC
        `,
    );
    const correcoes_por_mes = correcoesMesRaw.map((r) => ({
        label: String(r.mes || '').slice(5) + '/' + String(r.mes || '').slice(2, 4),
        valor: num(r.valor),
        mes: r.mes,
    }));

    const mediaMateriaRaw = await querySafe(
        pool,
        `
        SELECT TOP 10
            ISNULL(m.nome_materia, N'Sem matéria') AS label,
            AVG(CAST(c.nota_zero_dez AS FLOAT)) AS media,
            COUNT(*) AS total
        FROM dbo.Correcoes_Prova_Omr c
        INNER JOIN dbo.Provas p ON p.id = c.id_prova
        LEFT JOIN dbo.Materias m ON m.id = p.id_materia
        GROUP BY m.nome_materia
        HAVING COUNT(*) >= 1
        ORDER BY media DESC
        `,
    );
    const media_nota_por_materia = mediaMateriaRaw.map((r) => ({
        label: truncLabel(r.label, 24),
        valor: round2(r.media),
        total: num(r.total),
    }));

    const aprovacaoTurmaRaw = await querySafe(
        pool,
        `
        SELECT TOP 10
            ISNULL(t.nome_turma, N'Sem turma') AS label,
            COUNT(*) AS total,
            SUM(CASE WHEN CAST(c.nota_zero_dez AS FLOAT) >= 6.0 THEN 1 ELSE 0 END) AS aprovados
        FROM dbo.Correcoes_Prova_Omr c
        LEFT JOIN dbo.Turmas t ON t.id = c.id_turma
        GROUP BY t.nome_turma
        HAVING COUNT(*) >= 1
        ORDER BY total DESC
        `,
    );
    const taxa_aprovacao_por_turma = aprovacaoTurmaRaw.map((r) => {
        const total = num(r.total);
        const aprov = num(r.aprovados);
        return {
            label: truncLabel(r.label, 24),
            valor: total > 0 ? round2((aprov / total) * 100) : 0,
            total,
            aprovados: aprov,
        };
    });

    const distNotasRaw = await querySafe(
        pool,
        `
        SELECT
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) < 2 THEN 1 ELSE 0 END) AS faixa_0_2,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 2 AND CAST(nota_zero_dez AS FLOAT) < 4 THEN 1 ELSE 0 END) AS faixa_2_4,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 4 AND CAST(nota_zero_dez AS FLOAT) < 6 THEN 1 ELSE 0 END) AS faixa_4_6,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 6 AND CAST(nota_zero_dez AS FLOAT) < 8 THEN 1 ELSE 0 END) AS faixa_6_8,
            SUM(CASE WHEN CAST(nota_zero_dez AS FLOAT) >= 8 THEN 1 ELSE 0 END) AS faixa_8_10
        FROM dbo.Correcoes_Prova_Omr
        `,
        [{ faixa_0_2: 0, faixa_2_4: 0, faixa_4_6: 0, faixa_6_8: 0, faixa_8_10: 0 }],
    );
    const d0 = distNotasRaw[0] || {};
    const distribuicao_notas = [
        { label: '0–2', valor: num(d0.faixa_0_2), cor: '#EF5350' },
        { label: '2–4', valor: num(d0.faixa_2_4), cor: '#FF7043' },
        { label: '4–6', valor: num(d0.faixa_4_6), cor: '#FFA726' },
        { label: '6–8', valor: num(d0.faixa_6_8), cor: '#66BB6A' },
        { label: '8–10', valor: num(d0.faixa_8_10), cor: '#2E7D32' },
    ];

    const questoesBancoRaw = await querySafe(
        pool,
        `
        SELECT TOP 10
            ISNULL(m.nome_materia, N'Sem matéria') AS label,
            COUNT(*) AS valor
        FROM dbo.Questoes_Banco qb
        LEFT JOIN dbo.Materias m ON m.id = qb.id_materia
        GROUP BY m.nome_materia
        ORDER BY valor DESC
        `,
    );
    const questoes_banco_por_materia = questoesBancoRaw.map((r) => ({
        label: truncLabel(r.label, 24),
        valor: num(r.valor),
    }));

    const topProvasRaw = await querySafe(
        pool,
        `
        SELECT TOP 8
            ISNULL(p.titulo, N'Prova') AS label,
            COUNT(*) AS valor
        FROM dbo.Correcoes_Prova_Omr c
        INNER JOIN dbo.Provas p ON p.id = c.id_prova
        GROUP BY p.titulo
        ORDER BY valor DESC
        `,
    );
    const provas_mais_corrigidas = topProvasRaw.map((r) => ({
        label: truncLabel(r.label, 28),
        valor: num(r.valor),
    }));

    const agendaRaw = await querySafe(
        pool,
        `
        SELECT ISNULL(LOWER(LTRIM(tipo)), 'outro') AS label, COUNT(*) AS valor
        FROM dbo.Agenda_Eventos
        GROUP BY LOWER(LTRIM(tipo))
        ORDER BY valor DESC
        `,
    );
    const agenda_por_tipo = agendaRaw.map((r) => ({
        label: truncLabel(r.label, 16),
        valor: num(r.valor),
    }));

    let auditoria_por_categoria = [];
    try {
        const audit = await resumoAuditoria(pool);
        auditoria_por_categoria = (audit.por_categoria_7d || []).map((r) => ({
            label: truncLabel(r.categoria, 18),
            valor: num(r.n),
        }));
    } catch {
        auditoria_por_categoria = [];
    }

    const kpis = {
        total_correcoes: 0,
        correcoes_6_meses: correcoes_por_mes.reduce((a, b) => a + b.valor, 0),
        media_geral_notas: null,
        total_questoes_banco: questoes_banco_por_materia.reduce((a, b) => a + b.valor, 0),
    };
    const totalCorrRaw = await querySafe(
        pool,
        `SELECT COUNT(*) AS n FROM dbo.Correcoes_Prova_Omr`,
        [{ n: 0 }],
    );
    kpis.total_correcoes = num(totalCorrRaw[0]?.n);
    const mediaGeralRaw = await querySafe(
        pool,
        `SELECT AVG(CAST(nota_zero_dez AS FLOAT)) AS media FROM dbo.Correcoes_Prova_Omr`,
        [{ media: null }],
    );
    if (mediaGeralRaw[0]?.media != null) {
        kpis.media_geral_notas = round2(mediaGeralRaw[0].media);
    }

    const inativosRaw = await querySafe(
        pool,
        `SELECT COUNT(*) AS n FROM dbo.Usuarios WHERE ativo = 0`,
        [{ n: 0 }],
    );
    kpis.usuarios_inativos = num(inativosRaw[0]?.n);

    return {
        usuarios_por_perfil,
        alunos_por_turma,
        provas_por_mes,
        correcoes_por_mes,
        media_nota_por_materia,
        taxa_aprovacao_por_turma,
        distribuicao_notas,
        questoes_banco_por_materia,
        provas_mais_corrigidas,
        agenda_por_tipo,
        auditoria_por_categoria,
        kpis,
    };
}

module.exports = { obterGraficosAdmin };
