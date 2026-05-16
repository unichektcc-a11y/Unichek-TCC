/**
 * Aplica seed-usuarios-demo.sql: apaga usuários, matérias, turmas (e dependências), recria 21 contas
 * (6 staff + 15 alunos, 5 por turma), 3 turmas, 5 matérias por turma e vínculos professor–turma–matéria.
 * Uso na pasta api-unichek: node seed-usuarios-demo.js
 *   ou: npm run seed:usuarios-demo
 */
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const dbConfig = require('./dbConfig');

async function main() {
    const sqlPath = path.join(__dirname, 'seed-usuarios-demo.sql');
    const sqlText = fs.readFileSync(sqlPath, 'utf8');
    console.log('[UniChek] Conectando ao banco para seed de usuários (apaga dados ligados a usuários)…');
    const pool = await sql.connect(dbConfig);
    try {
        await pool.request().query(sqlText);
        const r = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Usuarios');
        console.log(
            '[UniChek] Seed concluído. Usuários:',
            r.recordset[0].n,
            '| 3 turmas, 5 alunos/turma, 5 matérias/turma. Lista: credenciais-demo-usuarios.txt',
        );
        console.log('[UniChek] Login: RA + senha 1234. Lista em api-unichek/credenciais-demo-usuarios.txt');
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha no seed:', e.message);
    process.exit(1);
});
