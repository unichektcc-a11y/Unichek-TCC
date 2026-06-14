const fs = require('fs');
const path = require('path');

const screensRoot = path.join(__dirname, '..', 'src', 'screens');

function walk(dir, acc = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, acc);
    else if (f.endsWith('.js')) acc.push(p);
  }
  return acc;
}

const files = walk(screensRoot);
const issues = [];

for (const file of files) {
  const txt = fs.readFileSync(file, 'utf8');
  const re = /from ['"]((?:\.\.\/)+)components\/(AppButton|AppNavCard|AppChipButton)['"]/g;
  let m;
  while ((m = re.exec(txt))) {
    const rel = path.relative(screensRoot, file).split(path.sep).join('/');
    const depth = rel.split('/').length - 1;
    const comp = m[2];
    const expected = `${'../'.repeat(depth + 1)}components/${comp}`;
    const actual = `${m[1]}components/${comp}`;
    if (actual !== expected) {
      issues.push({ file: rel, actual, expected });
    }
  }
}

if (issues.length) {
  console.error('Import path issues:');
  issues.forEach((i) => console.error(`  ${i.file}: ${i.actual} -> should be ${i.expected}`));
  process.exit(1);
}

console.log(`OK: ${files.length} screen files, component imports valid.`);
