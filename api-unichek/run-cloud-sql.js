/**
 * Aplica todos os scripts .sql do repositório no SQL Server configurado em dbConfig.js
 * (Somee, Azure, local, etc.).
 *
 * Uso (na pasta api-unichek):
 *   npm run migrate-cloud
 *
 * O setup_banco.sql é gerado para instalação local com CREATE DATABASE + USE [Unichek].
 * Em hospedagem compartilhada você já está conectado à base (ex.: unichekdb): este script
 * remove o bloco inicial (até após USE [Unichek] GO) e o final (USE [master] … ALTER DATABASE).
 *
 * Atenção: se as tabelas já existirem com dados, CREATE TABLE do setup pode falhar.
 * Nesse caso o script detecta esquema já presente e pula o setup_banco.sql, aplicando só migracao_*.sql.
 *
 * Variáveis de ambiente (opcional):
 *   MIGRATE_CLOUD_SKIP_SETUP=1  — nunca roda setup_banco.sql
 *   MIGRATE_CLOUD_FORCE_SETUP=1 — sempre tenta setup (falha se tabelas já existirem)
 */

const fs = require('fs');
const path = require('path');
const sql = require('mssql');

const dbConfig = require('./dbConfig');

const ROOT = path.join(__dirname, '..');

/** setup_banco.sql costuma ser UTF-16 LE (com ou sem BOM — export SSMS). */
function readTextSql(filePath) {
    const buf = fs.readFileSync(filePath);
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
        return buf.slice(2).toString('utf16le');
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
        return buf.slice(2).toString('utf16be');
    }
    // UTF-16 LE sem BOM: ASCII em byte par, 0x00 em byte ímpar
    if (buf.length >= 4 && buf[1] === 0 && buf[3] === 0 && buf[0] >= 0x20 && buf[0] < 0x7f) {
        return buf.toString('utf16le');
    }
    return buf.toString('utf8').replace(/^\uFEFF/, '');
}

/** Corta setup_banco.sql para rodar só o conteúdo da base de dados (sem criar DB). */
function prepararSetupBancoCloud(conteudo) {
    let s = conteudo.replace(/^\uFEFF/, '');
    const reUnichek = /\r?\nUSE\s*\[Unichek\]\s*\r?\nGO\s*/i;
    const m = reUnichek.exec(s);
    if (m) {
        s = s.slice(m.index + m[0].length);
    } else {
        const alt = /\r?\nUSE\s*\[unichekdb\]\s*\r?\nGO\s*/i.exec(s);
        if (alt) {
            s = s.slice(alt.index + alt[0].length);
        } else {
            console.warn(
                '[migrate-cloud] Aviso: não encontrei USE [Unichek] nem USE [unichekdb]. Tentando após primeiro "CREATE TABLE [dbo]."',
            );
            const idx = s.indexOf('CREATE TABLE [dbo].[Aluno_Materias]');
            if (idx === -1) {
                throw new Error(
                    'Não foi possível adaptar setup_banco.sql: marque manualmente o início (após USE da base de dados).',
                );
            }
            const setIdx = s.lastIndexOf('SET ANSI_NULLS ON', idx);
            s = s.slice(setIdx >= 0 ? setIdx : idx);
        }
    }
    const reMaster = /\r?\nUSE\s*\[master\]\s*\r?\nGO[\s\S]*$/i;
    const m2 = reMaster.exec(s);
    if (m2) {
        s = s.slice(0, m2.index).trim();
    }
    return s;
}

function dividirEmBatches(sql) {
    return sql
        .split(/\r?\nGO\r?\n/i)
        .map((b) => b.trim())
        .filter((b) => b.length > 0 && !/^\s*GO\s*$/i.test(b));
}

/** Se já existem tabelas centrais do UniCheck, não reaplicar setup_banco.sql (evita "already exists"). */
async function esquemaBaseJaInstalado(pool) {
    const r = await pool.request().query(`
        SELECT COUNT(*) AS n
        FROM sys.tables
        WHERE schema_id = SCHEMA_ID(N'dbo')
          AND name IN (N'Usuarios', N'Materias', N'Turmas', N'Aluno_Materias')
    `);
    return (r.recordset[0]?.n ?? 0) > 0;
}

async function executarArquivo(pool, label, conteudoBruto) {
    const batches = dividirEmBatches(conteudoBruto);
    console.log(`\n── ${label} (${batches.length} batch(es)) ──`);
    for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        if (/^\s*USE\s+\[/i.test(batch)) {
            console.log(`  [${i + 1}/${batches.length}] ignorando USE (contexto = ${dbConfig.database})`);
            continue;
        }
        try {
            await pool.request().query(batch);
            console.log(`  [${i + 1}/${batches.length}] OK`);
        } catch (e) {
            const preview = batch.slice(0, 120).replace(/\s+/g, ' ');
            console.error(`  [${i + 1}/${batches.length}] ERRO: ${e.message}`);
            console.error(`  Trecho: ${preview}…`);
            throw e;
        }
    }
}

async function main() {
    console.log(`[migrate-cloud] Servidor: ${dbConfig.server}`);
    console.log(`[migrate-cloud] Base:     ${dbConfig.database}`);
    console.log(`[migrate-cloud] Usuário:  ${dbConfig.user}`);

    const setupPath = path.join(ROOT, 'setup_banco.sql');
    if (!fs.existsSync(setupPath)) {
        throw new Error(`Arquivo não encontrado: ${setupPath}`);
    }

    const setupRaw = readTextSql(setupPath);
    const setupCloud = prepararSetupBancoCloud(setupRaw);

    const extras = [
        ['migracao_provas.sql', path.join(__dirname, 'migracao_provas.sql')],
        ['migracao_banco_questoes.sql', path.join(__dirname, 'migracao_banco_questoes.sql')],
        ['migracao_questoes_opcao_texto.sql', path.join(__dirname, 'migracao_questoes_opcao_texto.sql')],
        ['migracao_agenda.sql', path.join(__dirname, 'migracao_agenda.sql')],
        ['migracao_senhas_fluxo.sql', path.join(__dirname, 'migracao_senhas_fluxo.sql')],
    ];

    let pool;
    try {
        pool = await sql.connect(dbConfig);

        const force = process.env.MIGRATE_CLOUD_FORCE_SETUP === '1';
        const skip = process.env.MIGRATE_CLOUD_SKIP_SETUP === '1';

        let rodarSetup;
        if (skip) {
            rodarSetup = false;
            console.log('\n[migrate-cloud] MIGRATE_CLOUD_SKIP_SETUP=1 — pulando setup_banco.sql.\n');
        } else if (force) {
            rodarSetup = true;
            console.log('\n[migrate-cloud] MIGRATE_CLOUD_FORCE_SETUP=1 — executando setup_banco.sql (ignora detecção de esquema).\n');
        } else {
            const ja = await esquemaBaseJaInstalado(pool);
            rodarSetup = !ja;
            if (!rodarSetup) {
                console.log(
                    '\n[migrate-cloud] Esquema base já detectado (Usuarios / Materias / Turmas / Aluno_Materias). Pulando setup_banco.sql.',
                );
                console.log(
                    '[migrate-cloud] Base nova e vazia: MIGRATE_CLOUD_FORCE_SETUP=1 npm run migrate-cloud (cuidado: falha se tabelas existirem).',
                );
                console.log(
                    '[migrate-cloud] Só migrações: MIGRATE_CLOUD_SKIP_SETUP=1 npm run migrate-cloud\n',
                );
            }
        }

        if (rodarSetup) {
            await executarArquivo(pool, 'setup_banco.sql (adaptado cloud)', setupCloud);
        }
        for (const [nome, p] of extras) {
            if (!fs.existsSync(p)) {
                console.warn(`[migrate-cloud] Pulando (não existe): ${p}`);
                continue;
            }
            const raw = readTextSql(p);
            await executarArquivo(pool, nome, raw);
        }
        console.log('\n[migrate-cloud] Concluído com sucesso.');
    } finally {
        if (pool) {
            try {
                await pool.close();
            } catch {
                /* ignore */
            }
        }
        await sql.close();
    }
}

main().catch((err) => {
    console.error('\n[migrate-cloud] Falhou:', err.message);
    process.exit(1);
});
