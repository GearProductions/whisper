// @vitest-environment happy-dom
// useFileDraft : le disque suivi, la modification gardée, périmée si le disque change autrement que par elle,
// abandonnée ou enregistrée ; une par chemin.
import { act, createElement, useState } from 'react';
import { expect, it } from 'vitest';
import { mount, T } from '../../../tests/fixtures';
import { DraftFoot, useFileDraft, type Drafts, type FileDraft } from '../../file-draft';

async function shown(onSave: (text: string) => Promise<boolean> = async () => true) {
  let d!: FileDraft;
  const Probe = ({ path, text }: { path: string; text: string }) => { d = useFileDraft({ path, text }, onSave, useState<Drafts>({})); return null; };
  const at = (text: string, path = 'n.md') => createElement(Probe, { path, text });
  const { render } = await mount(at('a'));
  return { disk: (text: string, path?: string) => render(at(text, path)), get d() { return d; } };
}

it('suit le disque ; la modification est gardée, périmée quand le disque change, abandonnée', async () => {
  const v = await shown();
  await v.disk('a2');
  expect(v.d).toMatchObject({ text: 'a2', draft: false });
  await act(async () => v.d.change('b'));
  expect(v.d).toMatchObject({ text: 'b', draft: true, stale: false });
  await v.disk('c');
  expect(v.d).toMatchObject({ text: 'b', draft: true, stale: true });
  await act(async () => v.d.drop());
  expect(v.d).toMatchObject({ text: 'c', draft: false, stale: false });
});

it('enregistrée : écrite par onSave, supprimée quand le disque la rejoint ; tapée entre-temps, elle reste', async () => {
  const saved: string[] = [];
  const v = await shown(async (text) => { saved.push(text); return true; });
  await act(async () => v.d.change('b'));
  await act(async () => v.d.save());
  await act(async () => v.d.change('b2'));
  await v.disk('b');
  expect(v.d).toMatchObject({ text: 'b2', draft: true, stale: false });
  await act(async () => v.d.save());
  await v.disk('b2');
  expect(v.d).toMatchObject({ text: 'b2', draft: false });
  expect(saved).toEqual(['b', 'b2']);
});

it('périmée ou absente : rien ne s\'enregistre', async () => {
  const saved: string[] = [];
  const v = await shown(async (text) => { saved.push(text); return true; });
  await act(async () => v.d.save());
  await act(async () => v.d.change('b'));
  await v.disk('c');
  await act(async () => v.d.save());
  expect(saved).toEqual([]);
});

it('une modification par chemin', async () => {
  const v = await shown();
  await act(async () => v.d.change('b'));
  await v.disk('autre', 'm.md');
  expect(v.d).toMatchObject({ text: 'autre', draft: false });
  await v.disk('a');
  expect(v.d).toMatchObject({ text: 'b', draft: true });
});

it('le pied : Enregistrer grisé sans modification ou périmée ; Abandonner seulement périmée', async () => {
  const labels = async (draft: boolean, stale: boolean) => {
    const { page } = await mount(createElement(DraftFoot, { d: { text: '', draft, stale } as FileDraft, t: T }));
    return [...page.querySelectorAll('button')].map((b) => [b.textContent, b.disabled]);
  };
  expect(await labels(false, false)).toEqual([['Enregistrer', true]]);
  expect(await labels(true, false)).toEqual([['Enregistrer', false]]);
  expect(await labels(true, true)).toEqual([['Abandonner', false], ['Enregistrer', true]]);
});
