// Invariant de gh pour la liste À faire tenue dans les issues. Protégé : si un test échoue, corriger le code.
//   Note 0.16.0 docs/tickets/feat/0.16.0-a-faire-issues-github.md, « Ce que ça
//   ne doit pas faire » : « Lancer gh hors de la liste fermée des lectures
//   (GH_READ : pr view, pr list, issue list) » ; SPEC I-39 : lire les issues
//   ouvertes (openIssues) ne lance que gh issue list, jamais issue view (accordé,
//   pas pris), ni rien qui écrive. GH_READ lui-même : read-only.test.ts.
//   Même note : « Écrire sur GitHub depuis l'appli : créer, modifier, fermer,
//   commenter ou étiqueter une issue » (déjà tenu, I-39) : GH_READ ouvert à
//   issue list, gh issue create, edit, close, comment restent refusés.
// Un faux préfixe : node et un script qui relève ses arguments (ce que gh
// aurait reçu) et répond une liste d'issues.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ghRun, githubReader } from 'technicals/github';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vibecoder-gh-issues-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const LOG = path.join(tmp, 'appels.jsonl');
const FAKE = path.join(tmp, 'faux-prefixe.cjs');
fs.writeFileSync(FAKE, `require('fs').appendFileSync(${JSON.stringify(LOG)}, JSON.stringify(process.argv.slice(2)) + '\\n');
process.stdout.write('[{"number":12,"title":"t","body":"- [ ] #13"},{"number":13,"title":"u","body":""}]');\n`);
const PREFIX = [process.execPath, FAKE];

// Ce que le faux préfixe a reçu.
function launched() {
  const lines = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean) : [];
  fs.rmSync(LOG, { force: true });
  return lines.map((l) => JSON.parse(l) as string[]);
}

describe('lire les issues ouvertes, seulement en lecture', () => {
  it('openIssues : chaque lancement est gh issue list', async () => {
    const gh = githubReader(ghRun(tmp, PREFIX));

    await gh.openIssues();
    const calls = launched();

    // gh a bien été lancé
    expect(calls.length).toBeGreaterThan(0);
    // et seulement pour lister les issues (ni issue view, ni create, edit, close, comment)
    expect(calls.filter((a) => a[0] !== 'gh' || a[1] !== 'issue' || a[2] !== 'list')).toEqual([]);
  });

  it('gh issue view n’est pas lancé (accordé, pas pris)', async () => {
    // refusé
    expect(await ghRun(tmp, PREFIX)(['issue', 'view', '12'])).toBeNull();
    // sans que rien soit lancé
    expect(launched()).toEqual([]);
  });
});

// Note 0.16.0, « Écrire sur GitHub depuis l'appli : créer, modifier, fermer,
// commenter ou étiqueter une issue » (déjà tenu par I-39) : issue list ouvert,
// le reste de gh issue reste fermé.
describe('aucune issue n’est écrite par l’appli', () => {
  it('gh issue create n’est pas lancé', async () => {
    // refusé
    expect(await ghRun(tmp, PREFIX)(['issue', 'create', '--title', 't', '--body', 'b'])).toBeNull();
    // sans que rien soit lancé
    expect(launched()).toEqual([]);
  });

  it('gh issue edit n’est pas lancé', async () => {
    // refusé
    expect(await ghRun(tmp, PREFIX)(['issue', 'edit', '12', '--title', 't'])).toBeNull();
    // sans que rien soit lancé
    expect(launched()).toEqual([]);
  });

  it('gh issue close n’est pas lancé', async () => {
    // refusé
    expect(await ghRun(tmp, PREFIX)(['issue', 'close', '12'])).toBeNull();
    // sans que rien soit lancé
    expect(launched()).toEqual([]);
  });

  it('gh issue comment n’est pas lancé', async () => {
    // refusé
    expect(await ghRun(tmp, PREFIX)(['issue', 'comment', '12', '--body', 'b'])).toBeNull();
    // sans que rien soit lancé
    expect(launched()).toEqual([]);
  });

  it('gh issue edit --add-label (étiqueter) n’est pas lancé', async () => {
    // refusé
    expect(await ghRun(tmp, PREFIX)(['issue', 'edit', '12', '--add-label', 'bug'])).toBeNull();
    // sans que rien soit lancé
    expect(launched()).toEqual([]);
  });
});
