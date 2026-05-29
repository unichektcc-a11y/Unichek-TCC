/**
 * Aplica migracao_agenda.sql no servidor SQL configurado em dbConfig.js.
 * Uso: npm run migrate-agenda
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_agenda.sql', { label: 'Conectando ao banco para criar Agenda_Eventos (se não existir)' })
    .then(() => console.log('[UniChek] Migração da agenda aplicada com sucesso.'))
    .catch((e) => {
        console.error('[UniChek] Falha na migração:', e.message);
        process.exit(1);
    });
