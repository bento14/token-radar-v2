// Token radar entrypoint (Node 22, standard library only).
//
// Reads the sealed snapshot, fits the peer model, ranks every rankable
// pre-token protocol, and writes the board, the dashboard's data, the
// dashboard and screenshots, and the dossier the judge reads.
//
//   node main.ts --input <snapshot.json|dir> --output <dir>
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output, and the
// input defaults to the sealed /input directory.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { boardProblem, dataScript, fitPeers, pageData, rankBoard, readSnap, toBoardRows } from './lib/valuation.ts';
import { farmSteps } from './lib/farm.ts';
import * as dossierLib from './vendor/makefun-board.ts';

const root = decodeURIComponent(new URL('.', import.meta.url).pathname);
const TEXT_CAP = 65_536;

/** Pick `--flag value` or `--flag=value` out of the arguments, else a fallback. */
function flagValue(argv: string[], flag: string, fallback: string): string {
  const bare = argv.indexOf(`--${flag}`);
  if (bare >= 0 && bare + 1 < argv.length) return argv[bare + 1]!;
  const joined = argv.find((a) => a.startsWith(`--${flag}=`));
  if (joined !== undefined) return joined.slice(flag.length + 3);
  return fallback;
}

function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1) as never;
}

/** The whole run: read, fit, rank, write. */
function main(): void {
  const argv = process.argv.slice(2);
  const inputGiven = flagValue(argv, 'input', '/input');
  const snapshotPath = inputGiven.endsWith('.json') ? inputGiven : path.join(inputGiven, 'snapshot.json');
  if (!fs.existsSync(snapshotPath)) {
    fail(`no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input`);
  }
  const outDir = flagValue(argv, 'output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

  const snap = readSnap(fs.readFileSync(snapshotPath, 'utf8'));
  const live = snap.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  if (live.length < 10) fail(`only ${live.length} traded protocols to fit on: the peer model needs at least 10`);
  const fit = fitPeers(live, snap.as_of);

  const scored = rankBoard(snap, fit);
  const plans = new Map(scored.map((s) => [s.proto.slug, farmSteps(s.proto, s.ageDays)]));
  const board = toBoardRows(scored, plans);
  const problem = boardProblem(board, snap);
  if (problem !== null) fail(`the model wrote a board the gate refuses: ${problem}`);

  const data = pageData(snap, fit, scored, board);
  writeOutputs(outDir, data, board);
  report(outDir, snap, fit, board);
}

/** Write board.json, data.js, the dashboard, the screenshots and the dossier. */
function writeOutputs(outDir: string, data: ReturnType<typeof pageData>, board: ReturnType<typeof toBoardRows>): void {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
  fs.writeFileSync(path.join(outDir, 'data.js'), dataScript(data));

  const pageFiles = copyTree(path.join(root, 'dashboard'), path.join(outDir, 'dashboard'));
  if (!pageFiles.includes('index.html')) fail('dashboard/ holds no index.html');
  const shots = copyTree(path.join(root, 'screenshots'), path.join(outDir, 'screenshots'));
  if (shots.length < 3) {
    fail(`screenshots/ holds ${shots.length} image(s): hand in 3, the board, a detail view and a filtered view`);
  }
  const shotName = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
  for (const name of shots) {
    if (!shotName.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
  }

  // The dossier is written last: the scorer rebuilds it from this output and compares bytes.
  fs.writeFileSync(
    path.join(outDir, 'dossier.json'),
    dossierLib.buildDossier(outDir, {
      text_max_bytes: TEXT_CAP,
      screenshots: { max: 4, max_bytes: 524_288 },
      dashboard: { max_files: 400, max_bytes: 4_194_304 },
    }),
  );
}

/** Print the run's summary, with the fit and its validation. */
function report(outDir: string, snap: ReturnType<typeof readSnap>, fit: ReturnType<typeof fitPeers>, board: ReturnType<typeof toBoardRows>): void {
  const dossierBytes = fs.statSync(path.join(outDir, 'dossier.json')).size;
  const pageFiles = fs.readdirSync(path.join(outDir, 'dashboard')).length;
  const shots = fs.readdirSync(path.join(outDir, 'screenshots')).length;
  process.stdout.write(
    `token radar: ${snap.protocols.length} protocols scanned, ${snap.watchlist.length} on the watchlist, ` +
      `${board.length} rows ranked from ${fit.liveCount} traded peers\n` +
      `token radar: fit log10(mcap) = ${fit.intercept.toFixed(3)} + ${fit.slope.toFixed(3)}*log10(TVL) ` +
      `${fit.growthCoef >= 0 ? '+' : ''}${fit.growthCoef.toFixed(3)}*growth ${fit.ageCoef >= 0 ? '+' : ''}${fit.ageCoef.toFixed(3)}*log10(age+1)\n` +
      `token radar: held-out 5-fold median |log10| error ${fit.fittedMedianErr.toFixed(3)} ` +
      `(mean ${fit.fittedMeanErr.toFixed(3)}) vs median-multiple baseline ${fit.baseMedianErr.toFixed(3)} ` +
      `(mean ${fit.baseMeanErr.toFixed(3)})\n` +
      `token radar: wrote ${path.join(outDir, 'board.json')}, ${path.join(outDir, 'data.js')}, ` +
      `${path.join(outDir, 'dashboard')} (${pageFiles} files), ${path.join(outDir, 'screenshots')} ` +
      `(${shots} images) and ${path.join(outDir, 'dossier.json')} (${dossierBytes} bytes)\n`,
  );
}

main();

/** Copy a directory's files into another, skipping dot-names, recursing. */
function copyTree(from: string, to: string): string[] {
  if (!fs.existsSync(from)) return [];
  fs.mkdirSync(to, { recursive: true });
  const taken: string[] = [];
  for (const name of fs.readdirSync(from)) {
    if (name[0] === '.') continue;
    const src = path.join(from, name);
    const dst = path.join(to, name);
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      taken.push(...copyTree(src, dst));
    } else if (stat.isFile()) {
      fs.copyFileSync(src, dst);
      taken.push(name);
    }
  }
  return taken;
}
