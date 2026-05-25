/**
 * Datas/horas exibidas no app e na API — fuso America/Sao_Paulo (UTC−3, sem horário de verão).
 * O SQL Server (ex.: Somee) costuma gravar GETDATE() em UTC; o driver mssql devolve Date em UTC,
 * e formatar com toLocaleString() no servidor Node (UTC) deixa ~3h atrasado para o Brasil.
 */

const TZ = 'America/Sao_Paulo';

/**
 * Interpreta valor vindo do SQL (Date ou "YYYY-MM-DD HH:mm:ss") como horário de Brasília.
 * @param {Date|string|number|null|undefined} val
 * @returns {Date|null}
 */
function parseDataSql(val) {
    if (val == null || val === '') return null;
    if (val instanceof Date) {
        if (Number.isNaN(val.getTime())) return null;
        return val;
    }
    const s = String(val).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
        const [, y, mo, d, h = '0', mi = '0', se = '0'] = m;
        return new Date(`${y}-${mo}-${d}T${h.padStart(2, '0')}:${mi.padStart(2, '0')}:${se.padStart(2, '0')}-03:00`);
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * @param {Date|string|number|null|undefined} val
 * @param {{ soData?: boolean, vazio?: string }} [opts]
 */
function formatarDataHoraBr(val, opts = {}) {
    const d = parseDataSql(val);
    if (!d) return opts.vazio ?? '';
    const fmt = opts.soData
        ? { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }
        : {
              timeZone: TZ,
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
          };
    return new Intl.DateTimeFormat('pt-BR', fmt).format(d);
}

/** dd/mm/aaaa */
function formatarDataBrCurta(val) {
    return formatarDataHoraBr(val, { soData: true, vazio: '—' });
}

/** Mesmo dia civil em Brasília (substituição de correção OMR, etc.). */
function mesmoDiaBr(dataRef) {
    const d = parseDataSql(dataRef);
    if (!d) return false;
    const hoje = formatarDataBrCurta(new Date());
    return formatarDataBrCurta(d) === hoje;
}

/** Fragmento SQL: data/hora formatada em Brasília (SQL Server 2016+). */
function sqlFormatarDateTimeBr(coluna) {
    return `CONVERT(varchar(19), (${coluna}) AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time', 120)`;
}

module.exports = {
    TZ,
    parseDataSql,
    formatarDataHoraBr,
    formatarDataBrCurta,
    mesmoDiaBr,
    sqlFormatarDateTimeBr,
};
