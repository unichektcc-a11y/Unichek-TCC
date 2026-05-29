/**
 * Criptografa nome/e-mail existentes e converte senhas para bcrypt.
 * Uso: npm run migrate-criptografia-dados
 * Requer DATA_ENCRYPTION_KEY no .env (mesma chave usada pela API em produção).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const fs = require('fs');
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');
const crypto = require('../../src/services/cryptoService');
const password = require('../../src/services/passwordService');
const { sqlMigration } = require('../lib/paths');

async function aplicarSqlMigracao(pool) {
    const sqlText = fs.readFileSync(sqlMigration('migracao_criptografia_dados.sql'), 'utf8');
    const batches = sqlText
        .split(/^\s*GO\s*$/gim)
        .map((s) => s.trim())
        .filter(Boolean);
    for (const batch of batches) {
        try {
            await pool.request().query(batch);
        } catch (e) {
            if (!/does not exist|invalid object name/i.test(e.message || '')) throw e;
        }
    }
}

async function migrarUsuarios(pool) {
    const r = await pool.request().query('SELECT id, nome, ra, email, senha FROM dbo.Usuarios');
    let n = 0;
    for (const row of r.recordset || []) {
        const nome = crypto.criptografarCampo(row.nome);
        const email = row.email != null ? crypto.criptografarCampo(row.email) : null;
        let senha = row.senha;
        if (!password.senhaEstaComHash(senha)) {
            senha = await password.hashSenha(senha);
        }
        await pool
            .request()
            .input('id', sql.Int, row.id)
            .input('nome', sql.NVarChar, nome)
            .input('email', sql.NVarChar, email)
            .input('senha', sql.VarChar, senha)
            .query('UPDATE dbo.Usuarios SET nome = @nome, email = @email, senha = @senha WHERE id = @id');
        n += 1;
    }
    return n;
}

async function migrarSolicitacoesAcesso(pool) {
    try {
        const r = await pool.request().query('SELECT id, nome, email FROM dbo.SolicitacoesAcesso');
        let n = 0;
        for (const row of r.recordset || []) {
            await pool
                .request()
                .input('id', sql.Int, row.id)
                .input('nome', sql.NVarChar, crypto.criptografarCampo(row.nome))
                .input('email', sql.NVarChar, crypto.criptografarCampo(row.email))
                .query('UPDATE dbo.SolicitacoesAcesso SET nome = @nome, email = @email WHERE id = @id');
            n += 1;
        }
        return n;
    } catch {
        return 0;
    }
}

async function migrarCodigosSenha(pool) {
    try {
        const r = await pool
            .request()
            .query(
                "SELECT id, codigo_verificacao FROM dbo.SolicitacoesSenha WHERE codigo_verificacao IS NOT NULL AND LTRIM(codigo_verificacao) <> ''",
            );
        let n = 0;
        for (const row of r.recordset || []) {
            const c = row.codigo_verificacao;
            if (crypto.estaCriptografado(c)) continue;
            await pool
                .request()
                .input('id', sql.Int, row.id)
                .input('cod', sql.VarChar, crypto.criptografarCampo(c))
                .query('UPDATE dbo.SolicitacoesSenha SET codigo_verificacao = @cod WHERE id = @id');
            n += 1;
        }
        return n;
    } catch {
        return 0;
    }
}

async function main() {
    if (!crypto.chaveDisponivel()) {
        console.error('[UniChek] Defina DATA_ENCRYPTION_KEY no .env antes de migrar.');
        process.exit(1);
    }
    console.log('[UniChek] Migração de criptografia de dados pessoais…');
    const pool = await sql.connect(dbConfig);
    try {
        await aplicarSqlMigracao(pool);
        const u = await migrarUsuarios(pool);
        const a = await migrarSolicitacoesAcesso(pool);
        const c = await migrarCodigosSenha(pool);
        console.log(`[UniChek] Usuarios: ${u} | SolicitacoesAcesso: ${a} | códigos recuperação: ${c}`);
        console.log('[UniChek] Concluído. Reinicie a API.');
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});
