/**
 * Aplica migracao_agenda_atividade_online.sql no SQL Server (lotes separados por GO).
 * Uso: npm run migrate-agenda-online
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_agenda_atividade_online.sql', { label: 'Aplicando migração agenda atividade online' })
    .then(() => console.log('[UniChek] Migração agenda online concluída.'))
    .catch((e) => {
        console.error('[UniChek] Falha:', e.message);
        process.exit(1);
    });
