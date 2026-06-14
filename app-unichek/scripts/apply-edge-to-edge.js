/**
 * Aplica useEdgeToEdgeScreen nas telas do app (execução única / manutenção).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../src/screens');

const COLORED = [
  { rel: 'Administrador/DashboardAdmin.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Administrador/LogsAuditoriaAdmin.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Administrador/GerenciarUsuarios.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Administrador/GerenciarMaterias.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Administrador/GerenciarTurmas.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Administrador/GerenciarGradeCurricular.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Administrador/GerenciarSolicitacoes.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Professor/HomeProfessor.js', extra: 12, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Professor/MateriaisTurmaProfessor.js', extra: 12, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Professor/MediasTurmasProfessor.js', extra: 12, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Professor/LancamentoTrabalhosProfessor.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Professor/CorrigirProvaProfessor.js', extra: 8, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Professor/CriarProvaProfessor.js', extra: 8, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Professor/BancoQuestoesProfessor.js', extra: 8, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Aluno/HomeAluno.js', extra: 12, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Aluno/MateriaisAluno.js', extra: 12, headerStyle: 'styles.header', headerInline: true },
  { rel: 'Aluno/BoletimAluno.js', extra: 12, headerStyle: 'styles.header' },
  { rel: 'Aluno/CorrecoesProvaAluno.js', extra: 8, headerStyle: 'styles.header', headerInline: true },
  { rel: 'CalendarioAcademico.js', extra: 12, headerStyle: 'styles.hdr', headerInline: true },
];

const PLAIN = [
  'Home/HomeScreen.js',
  'Home/LoginProfessor.js',
  'Home/LoginAluno.js',
  'Home/LoginAdmin.js',
  'Home/EsqueciSenha.js',
  'Home/SolicitarAcesso.js',
  'Home/AlterarSenhaObrigatoria.js',
];

function hookImport(rel) {
  const depth = rel.split('/').length - 1;
  return `${ '../'.repeat(depth + 1) }hooks/useEdgeToEdgeScreen`;
}

function ensureImport(src, importPath) {
  const line = `import { useEdgeToEdgeScreen } from '${importPath}';`;
  if (src.includes('useEdgeToEdgeScreen')) return src;
  const m = src.match(/^import .+;\n/m);
  if (m) {
    const idx = src.lastIndexOf(m[0]);
    return src.slice(0, idx + m[0].length) + line + '\n' + src.slice(idx + m[0].length);
  }
  return line + '\n' + src;
}

function ensureHookInComponent(src, extra) {
  if (src.includes('useEdgeToEdgeScreen(')) return src;
  const fnMatch = src.match(/export default function \w+\([^)]*\)\s*\{/);
  if (!fnMatch) return src;
  const insertAt = fnMatch.index + fnMatch[0].length;
  const hook =
    extra != null
      ? `\n  const { headerPadTop } = useEdgeToEdgeScreen(${extra});`
      : `\n  const { safeTop } = useEdgeToEdgeScreen(0);`;
  return src.slice(0, insertAt) + hook + src.slice(insertAt);
}

function stripHeaderPadding(src) {
  return src
    .replace(/paddingTop:\s*Platform\.OS\s*===\s*'android'\s*\?\s*\d+\s*:\s*\d+,?\n?\s*/g, '')
    .replace(/paddingTop:\s*(50|48|44|56|52),?\n?\s*/g, '');
}

function patchColored(entry) {
  const file = path.join(ROOT, entry.rel);
  let src = fs.readFileSync(file, 'utf8');
  src = ensureImport(src, hookImport(entry.rel));
  src = ensureHookInComponent(src, entry.extra);
  src = stripHeaderPadding(src);

  const plainHeader = `<View style={${entry.headerStyle}}>`;
  const patchedHeader = `<View style={[${entry.headerStyle}, { paddingTop: headerPadTop }]}>`;
  if (entry.headerInline) {
    // styles.header with inline backgroundColor array
    src = src.replace(
      /<View style=\{\[styles\.header, \{ backgroundColor: ([^\]]+)\}\]\}>/g,
      '<View style={[styles.header, { backgroundColor: $1, paddingTop: headerPadTop }]}>'
    );
  } else if (src.includes(plainHeader)) {
    src = src.replace(plainHeader, patchedHeader);
  }

  fs.writeFileSync(file, src);
  console.log('OK colored', entry.rel);
}

function patchPlain(rel) {
  const file = path.join(ROOT, rel);
  let src = fs.readFileSync(file, 'utf8');
  src = ensureImport(src, hookImport(rel));
  src = ensureHookInComponent(src, null);

  if (!src.includes('paddingTop: safeTop')) {
    src = src.replace(
      /<View style=\{styles\.container\}>/,
      '<View style={[styles.container, { paddingTop: safeTop }]}>'
    );
  }
  fs.writeFileSync(file, src);
  console.log('OK plain', rel);
}

COLORED.forEach(patchColored);
PLAIN.forEach(patchPlain);

console.log('Done');
