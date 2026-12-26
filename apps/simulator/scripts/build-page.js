// Puts the simulator and the page into one HTML file that works without a server.
//   node scripts/build-page.js out.html
import { readFile, writeFile } from 'node:fs/promises';

const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), 'utf8');
const files = ['cities', 'fleets', 'core', 'types/ebike', 'types/reefer', 'index'];
const wrapped = [];
// The data files become plain constants, with the names that cities.js and fleets.js import.
for (const [name, f] of [['cityData', 'cities'], ['fleetData', 'fleets']]) {
  wrapped.push(`const ${name} = ${JSON.stringify(JSON.parse(await read(`sim/data/${f}.json`))).replaceAll('<', '\\u003c')};`);
}
for (const f of files) {
  const code = await read(`sim/${f}.js`);
  const names = [...code.matchAll(/^export (?:const|class|function) (\w+)/gm)].map((m) => m[1]);
  const body = code.replace(/^import .*\n/gm, '').replace(/^export /gm, '');
  wrapped.push(`// ---- sim/${f}.js\nconst { ${names.join(', ')} } = (() => {\n${body}\nreturn { ${names.join(', ')} };\n})();`);
}
const page = await read('index.html');
const line = "import { Simulator, TYPES, alertsFor } from './sim/index.js';";
if (!page.includes(line)) throw new Error('import line not found in index.html');
await writeFile(process.argv[2] ?? 'page.html', page.replace(line, () => wrapped.join('\n')));
