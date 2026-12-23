// @vitest-environment happy-dom
// Composer : Joindre et Envoyer (nommés, Entrée envoie), ce qu'il dit quand l'agent n'est pas libre, le « @ » des
// artefacts et le « / » des commandes, les pièces du brouillon.
import { act, createElement, createRef, type ComponentProps } from 'react';
import { expect, it } from 'vitest';
import { Composer } from 'app/panel/components';
import { mount, press, T, type } from 'app/panel/tests/fixtures';
import type { VibeArtifact } from 'technicals/bridge';

async function shown(over: Partial<ComponentProps<typeof Composer>> = {}) {
  const calls: string[] = [];
  const input = createRef<HTMLTextAreaElement>();
  const ui = await mount(createElement(Composer, {
    t: T, draft: { text: 'salut', pieces: [] }, setText: (x) => calls.push(`text:${x}`), removePiece: (p) => calls.push(`remove:${p.kind}`),
    live: true, name: 'Agent', agent: 'idle', sending: false, status: '', setStatus() {}, dir: '/d',
    commands: new Map([['/d', [{ name: 'help', description: '' }]]]), probe: async () => ({ commands: [] }),
    onSend: () => calls.push('send'), onAside: () => calls.push('aside'), onAttach: () => calls.push('attach'), onFiles: (f) => calls.push(`files:${f.length}`),
    artifacts: [], artifactsDir: '', input, ...over,
  }));
  return { ...ui, calls, input: input.current! };
}

it('les deux icônes : nommées, leurs rappels ; Entrée envoie', async () => {
  const { page, calls, input } = await shown();
  const [attach, send] = ['#attach', '#send'].map((s) => page.querySelector<HTMLButtonElement>(s)!);
  expect([attach.getAttribute('aria-label'), send.getAttribute('aria-label')]).toEqual(['Joindre…', 'Envoyer']);
  attach.click();
  send.click();
  await press(input, 'Enter');
  await press(input, 'Enter', { shiftKey: true });
  expect(calls).toEqual(['attach', 'send', 'send']);
});

it('l\'agent travaille ou attend : on lui écrit quand même, le champ dit quand il lira', async () => {
  for (const [agent, why] of [['working', 'prochaine étape'], ['asking', 'attend votre réponse']] as const) {
    const { page, input, calls } = await shown({ agent });
    expect(input.placeholder).toContain(why);
    page.querySelector<HTMLButtonElement>('#send')!.click();
    page.querySelector<HTMLButtonElement>('.while-working button')!.click();
    await press(input, 'Enter', { ctrlKey: true });
    expect(calls).toEqual(['send', 'aside', 'aside']);
  }
  expect((await shown()).page.querySelector('.while-working')).toBeNull();
  expect((await shown({ agent: 'working', draft: { text: ' ', pieces: [] } })).page.querySelector('.while-working')).toBeNull();
});

const ARTS = [{ id: '1', name: 'plan.pdf' }, { id: '2', name: 'maquette.png' }] as VibeArtifact[];
async function typed(text: string, artifacts = ARTS, artifactsDir = '/art') {
  const r = await shown({ draft: { text: '', pieces: [] }, artifacts, artifactsDir });
  await type(r.input, text);
  const open = { mention: r.page.querySelector('.mention .slash-item')?.textContent ?? null, slash: !r.page.querySelector('#slash')!.hasAttribute('hidden') };
  r.input.value = text;   // le brouillon du test ne suit pas la frappe
  r.input.setSelectionRange(text.length, text.length);
  await press(r.input, 'Enter');
  return { ...r, open };
}

it('« @ » : la liste s\'ouvre, Entrée choisit et n\'envoie pas', async () => {
  const r = await typed('voir @pl');
  expect(r.open.mention).toBe('plan.pdf');
  expect(r.calls.at(-1)).toBe('text:voir /art/plan.pdf ');
  expect(r.calls).not.toContain('send');
});

it('« @ » : rien ne correspond, au milieu d\'un mot, sans dossier : Entrée envoie', async () => {
  for (const r of [await typed('@types/node'), await typed('a@pl'), await typed('@pl', ARTS, '')]) {
    expect(r.open.mention).toBeNull();
    expect(r.calls.at(-1)).toBe('send');
  }
});

it('« / » : les commandes gardent la main, pas de liste d\'artefacts', async () => {
  const r = await typed('/he');
  expect(r.open).toEqual({ slash: true, mention: null });
  expect(r.calls.at(-1)).toBe('text:/help ');
});

it('« / » : une commande écrite en entier part au premier Entrée ; /btw attend sa question', async () => {
  const r = await typed('/help');
  expect(r.calls.at(-1)).toBe('send');
  expect(r.page.querySelector('#slash')!.hasAttribute('hidden')).toBe(true);
  expect((await typed('/btw')).calls.at(-1)).toBe('text:/btw ');
});

it('les pièces du brouillon : libellé, × qui retire, fichier déposé → onFiles', async () => {
  const { page, calls, find } = await shown({ draft: { text: '', pieces: [{ kind: 'file', name: 'a.ts', path: '/p/a.ts' }] } });
  expect(find('.vc-prompt .piece').textContent).toContain('a.ts');
  await act(async () => page.querySelector<HTMLElement>('.piece .remove')!.click());
  const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { files: [new File(['x'], 'b.png')] } });
  await act(async () => { page.querySelector('.vc-prompt')!.dispatchEvent(drop); });
  expect(calls).toEqual(['remove:file', 'files:1']);
});
