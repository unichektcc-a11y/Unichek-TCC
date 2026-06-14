/**
 * Aplica migracao_usuario_ativo.sql
 * Uso: npm run migrate-usuario-ativo
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_usuario_ativo.sql', { label: 'Aplicando migração usuário ativo/inativo' })
    .then(() => console.log('[UniCheck] Migração usuário ativo concluída.'))
    .catch((e) => {
        console.error('[UniCheck] Falha:', e.message);
        process.exit(1);
    });
