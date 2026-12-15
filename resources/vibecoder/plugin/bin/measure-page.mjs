// measure-page — la page du skill mesure, en JS lancé par node sans
// construction : le HTML statique de rapport/gains.html, sans script ni
// ressource distante (le panneau Artefacts le montre tel quel) ; une ligne par
// branche (coût, coût par famille de modèle, temps actif, sessions, écart à la
// médiane), le détail par action ; la branche de base hors des barres ; chaque
// nom échappé.
// Ne connaît pas : le disque, les transcriptions (il reçoit le relevé de
// measure-calc.mjs), le réseau.
// Utilisé par : plugin/bin/measure.mjs ; ses tests (tests/cli/measure-page.test.ts).

/** @typedef {import('./measure-calc.mjs').BranchRow} BranchRow */

const CSS = `:root{--s:#fff;--t1:#1d1d1d;--t2:#6b6b6b;--grid:#e6e6e6;--c1:#257de0;--c2:#f47230;--c3:#00b894;--c4:#8e5bd0;--t:#9c9c9c;--bon:#006c10;--mauvais:#b3261e}
@media (prefers-color-scheme:dark){:root{--s:#191919;--t1:#efefef;--t2:#9c9c9c;--grid:#333;--c1:#338ced;--c2:#e76624;--c3:#00a888;--c4:#a77be0;--t:#6b6b6b;--bon:#0aac23;--mauvais:#f2766b}}
body{font:14px/1.45 system-ui,sans-serif;background:var(--s);color:var(--t1);margin:24px;max-width:1150px}
h1{font-size:22px;margin:0 0 4px} h2{font-size:17px;margin:28px 0 6px} h3{font-size:14px;margin:16px 0 4px} p{color:var(--t2)}
table{border-collapse:collapse;width:100%;margin:6px 0} th{text-align:left;color:var(--t2);font-weight:500;font-size:12px;border-bottom:1px solid var(--grid);padding:4px 6px}
td{padding:4px 6px;border-bottom:1px solid var(--grid);vertical-align:middle} td.v{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
td.d{color:var(--t2);white-space:nowrap} td.g{width:20%} td.n{white-space:nowrap}
.bar{display:flex;gap:2px;height:12px} .seg{display:block;height:12px}
.c1{background:var(--c1)} .c2{background:var(--c2)} .c3{background:var(--c3)} .c4{background:var(--c4)} .t{background:var(--t)}
.lg{margin-right:14px;color:var(--t2);font-size:12px} .sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
.bon{color:var(--bon)} .mauvais{color:var(--mauvais)}`;

// escapeHtml(text: string) → string
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const e = escapeHtml;
const dollars = (x) => `${x.toFixed(2).replace('.', ',')} $`;
const minutes = (x) => `${Math.round(x)} min`;
const gap = (p) => (p == null ? '—' : `<span class="${p < 0 ? 'bon' : 'mauvais'}">${p < 0 ? '−' : '+'}${Math.abs(p).toFixed(0)} %</span>`);

// renderPage(rows: BranchRow[], opts: { measuredAt: string, base: string[], references: string[] }) → string
export const renderPage = (rows, { measuredAt, base, references }) => {
  const charted = rows.filter((r) => !base.includes(r.branch));
  const maxCost = Math.max(0, ...charted.map((r) => r.cost)) || 1;
  const maxMinutes = Math.max(0, ...charted.map((r) => r.minutes)) || 1;
  const withGap = rows.some((r) => r.gapCost != null || r.gapMinutes != null);
  // les familles vues, la plus chère d'abord, chacune sa couleur ; son nom, celui de la famille en majuscule
  const total = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.byFamily)) total[k] = (total[k] ?? 0) + v;
  const families = Object.keys(total).filter((k) => total[k] >= 0.01).sort((a, b) => total[b] - total[a]).slice(0, 4)
    .map((k, i) => [k, k[0].toUpperCase() + k.slice(1), `c${i + 1}`]);

  const costBar = (r) => `<div class="bar">${families.filter(([k]) => r.byFamily[k] >= 0.01).map(([k, name, c]) =>
    `<span class="seg ${c}" style="width:${(100 * r.byFamily[k] / maxCost).toFixed(2)}%" title="${name} : ${dollars(r.byFamily[k])}"></span>`).join('')}</div>`;
  const timeBar = (r) => `<div class="bar"><span class="seg t" style="width:${(100 * r.minutes / maxMinutes).toFixed(2)}%" title="${minutes(r.minutes)} actives"></span></div>`;

  const line = (r) => {
    const isBase = base.includes(r.branch);
    return `<tr><td class="n">${e(r.branch)}${references.includes(r.branch) ? ' <span class="lg">(référence)</span>' : ''}${isBase ? ' <span class="lg">(base)</span>' : ''}</td>`
      + `<td class="d">${e(r.first.slice(0, 10))}</td><td class="v">${dollars(r.cost)}</td><td class="g">${isBase ? '' : costBar(r)}</td>`
      + `<td class="v">${minutes(r.minutes)}</td><td class="g">${isBase ? '' : timeBar(r)}</td><td class="v">${r.sessions}</td>`
      + (withGap ? `<td class="v">${gap(r.gapCost)}</td><td class="v">${gap(r.gapMinutes)}</td>` : '') + '</tr>';
  };
  const detail = (r) => `<h3>${e(r.branch)}</h3><table><thead><tr><th>Action</th><th>Coût</th><th>Temps</th><th>Sessions</th></tr></thead><tbody>`
    + r.actions.map((a) => `<tr><td class="n">${e(a.action)}</td><td class="v">${dollars(a.cost)}</td><td class="v">${minutes(a.minutes)}</td><td class="v">${a.sessions}</td></tr>`).join('')
    + '</tbody></table>';

  const legend = [...families.map(([, name, c]) => `<span class="lg"><span class="sw ${c}"></span>${name}</span>`), '<span class="lg"><span class="sw t"></span>temps actif</span>'].join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Coût et temps par branche</title><style>${CSS}</style></head><body>
<h1>Coût et temps par branche</h1>
<p>Mesuré le ${e(measuredAt)}, d'après les transcriptions de Claude Code. Coût en équivalent API (l'abonnement ne facture pas ces montants : ils servent à comparer) ; temps actif : la somme des intervalles entre deux messages, chacun plafonné à 10 minutes.${withGap ? ` Écart : en % de la médiane des tickets de référence (${references.length}), la branche de base exclue.` : ''}</p>
${rows.length ? `<p>${legend}</p>
<table><thead><tr><th>Branche</th><th>Début</th><th>Coût</th><th>par modèle</th><th>Temps actif</th><th></th><th>Sessions</th>${withGap ? '<th>Écart coût</th><th>Écart temps</th>' : ''}</tr></thead><tbody>${rows.map(line).join('')}</tbody></table>
<h2>Détail par action</h2>
${rows.map(detail).join('\n')}` : '<p>Aucune branche mesurée.</p>'}
</body></html>
`;
};
