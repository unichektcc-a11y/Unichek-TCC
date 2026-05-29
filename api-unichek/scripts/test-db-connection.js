/**
 * Testa conexão com o SQL Server.
 *
 * Opção A — recomendado no Somee: cole a connection string do painel na variável de ambiente
 *   PowerShell (sessão atual):
 *     $env:SQLSERVER_CONNECTION_STRING = "Server=...;Database=...;User Id=...;Password=...;"
 *     npm run test-db
 *
 * Opção B: preencha api-unichek/src/config/dbConfig.js e rode:
 *   npm run test-db
 *
 * Documentação Somee:
 *   https://somee.com/DOKA/Help/Article/103 (connection string)
 *   https://somee.com/DOKA/Help/Article/78 (conectar ao banco)
 */
const sql = require('mssql');

let base;
try {
    base = require('../src/config/dbConfig');
} catch (e) {
    console.error('Crie api-unichek/src/config/dbConfig.js a partir de dbConfig.example.js');
    process.exit(1);
}

function cloneConfig(patch) {
    return {
        ...base,
        ...patch,
        options: { ...base.options, ...(patch.options || {}) },
    };
}

/**
 * Node.js 18+ / driver Tedious: TLS com certificado "self-signed" do host exige
 * TrustServerCertificate=true (e no Somee costuma-se Encrypt=false).
 * A string copiada do painel muitas vezes não inclui isso.
 */
function reforcarTlsNaConnectionString(connStr) {
    let s = connStr.trim().replace(/;+$/, '');
    if (/encrypt\s*=/i.test(s)) {
        s = s.replace(/encrypt\s*=\s*[^;]+/gi, 'Encrypt=false');
    } else {
        s += ';Encrypt=false';
    }
    if (/trustservercertificate\s*=/i.test(s)) {
        s = s.replace(/trustservercertificate\s*=\s*[^;]+/gi, 'TrustServerCertificate=true');
    } else {
        s += ';TrustServerCertificate=true';
    }
    return s;
}

const variantsFromDbConfig = [
    { label: 'config atual (dbConfig.js)', cfg: base },
    {
        label: 'encrypt: true + trustServerCertificate: true',
        cfg: cloneConfig({ options: { encrypt: true, trustServerCertificate: true } }),
    },
    {
        label: 'sem database (só master) — testa se o login existe',
        cfg: cloneConfig({ database: 'master' }),
    },
];

async function tryConnect(label, configOrString) {
    process.stdout.write(`Tentando: ${label} … `);
    try {
        const pool = await sql.connect(configOrString);
        await pool.request().query('SELECT 1 AS ok');
        await pool.close();
        await sql.close();
        console.log('OK');
        return true;
    } catch (e) {
        console.log('falhou');
        console.log(`   → ${e.message}\n`);
    }
    try {
        await sql.close();
    } catch {
        /* ignore */
    }
    return false;
}

async function main() {
    const fromEnv = process.env.SQLSERVER_CONNECTION_STRING;
    if (fromEnv && fromEnv.trim()) {
        console.log('Usando SQLSERVER_CONNECTION_STRING (variável de ambiente).\n');
        const raw = fromEnv.trim();
        const comTls = reforcarTlsNaConnectionString(raw);

        let ok = await tryConnect('connection string (como colou)', raw);
        let usouSegundaTentativa = false;
        if (!ok) {
            usouSegundaTentativa = true;
            ok = await tryConnect(
                'connection string com Encrypt=false;TrustServerCertificate=true (Node / certificado)',
                comTls,
            );
        }
        if (ok) {
            if (usouSegundaTentativa) {
                console.log(
                    'A primeira tentativa falhou (ex.: certificado). Acrescente no final da string: Encrypt=false;TrustServerCertificate=true',
                );
            } else {
                console.log('Conexão OK com a string exatamente como está (TLS já incluído).');
            }
            console.log(
                'Para a API sem variável de ambiente: copie Server, Database, User Id e Password para dbConfig.js (já com options.encrypt / trustServerCertificate como no exemplo).',
            );
            return;
        }
        console.log('A connection string da variável de ambiente também falhou.\n');
    }

    console.log('Usando dbConfig.js:');
    console.log('  Servidor:', base.server);
    console.log('  Usuário: ', base.user);
    console.log('  Base:    ', base.database);
    console.log('');

    for (const { label, cfg } of variantsFromDbConfig) {
        const ok = await tryConnect(label, cfg);
        if (ok) {
            console.log('Ajuste dbConfig.js se precisar (por exemplo encrypt) conforme o teste que passou.');
            return;
        }
    }

    console.log('────────────────────────────────────────────────────────────');
    console.log('Login failed = o servidor rejeitou usuário e/ou senha (ou login inexistente).');
    console.log('O código do projeto não consegue “corrigir” isso sem dados válidos do Somee.');
    console.log('');
    console.log('Faça no painel Somee (MS SQL → seu banco → Connection string / Connection details):');
    console.log('  1) Clique em “Copy to clipboard” na connection string (ajuda Somee: artigo 103).');
    console.log('  2) No PowerShell, defina e teste:');
    console.log('     $env:SQLSERVER_CONNECTION_STRING = \'<cole aqui exatamente>\'');
    console.log('     npm run test-db');
    console.log('  3) Se passar com a string mas não com dbConfig, copie Server, Database, User Id e Password');
    console.log('     da string para os campos correspondentes em dbConfig.js.');
    console.log('  4) Conta gratuita: banco pode ter sido removido por inatividade — veja artigo 129 Somee.');
    console.log('');
    console.log('Links:');
    console.log('  https://somee.com/DOKA/Help/Article/103');
    console.log('  https://somee.com/DOKA/Help/Article/78');
    console.log('  https://somee.com/DOKA/Help/Article/129');
    process.exit(1);
}

main();
