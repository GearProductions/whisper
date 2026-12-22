/** file-draft — la modification gardée d'un fichier du relevé et son pied
 *  (Abandonner, Enregistrer). Sans modification, la vue suit le disque ; une
 *  modification est gardée par chemin (Drafts, tenues par l'appelant) jusqu'à ce
 *  que le disque la rejoigne, jamais jetée sans geste. Le disque a changé
 *  autrement que par elle (stale) : Enregistrer est grisé, Abandonner remet son
 *  texte.
 *  Ne connaît pas : le pont (rappel passé), le disque. Utilisé par : note-view. */
import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { Strings } from 'core/vibecoder';

// base : les textes du disque que la modification connaît (celui de son début, ceux qu'elle a enregistrés).
export type Drafts = Record<string, { text: string; base: string[] }>;

export type FileDraft = {
  text: string;
  draft: boolean;
  stale: boolean;
  change(text: string): void;
  save(): Promise<void>;
  drop(): void;
};

export function useFileDraft({ path, text: disk }: { path: string; text: string }, onSave: (text: string) => Promise<boolean>,
  [drafts, setDrafts]: readonly [Drafts, Dispatch<SetStateAction<Drafts>>]): FileDraft {
  const draft = drafts[path];
  const drop = () => setDrafts(({ [path]: _, ...rest }) => rest);
  useEffect(() => { if (draft?.text === disk) drop(); }, [path, draft?.text, disk]);
  const stale = !!draft && draft.text !== disk && !draft.base.includes(disk);
  return {
    text: draft?.text ?? disk, draft: !!draft, stale, drop,
    change: (text) => setDrafts((all) => ({ ...all, [path]: { text, base: all[path]?.base ?? [disk] } })),
    save: async () => {
      if (!draft || stale || !await onSave(draft.text)) return;
      setDrafts((all) => (all[path] ? { ...all, [path]: { ...all[path], base: [...all[path].base, draft.text] } } : all));
    },
  };
}

export function DraftFoot({ d, t }: { d: FileDraft; t: Strings }) {
  return (
    <div className="vc-draft-foot">
      {d.stale ? <button type="button" className="vc-mini" title={t.discardTitle} onClick={d.drop}>{t.discard}</button> : null}
      <button type="button" className="vc-mini" disabled={!d.draft || d.stale} title={d.stale ? t.changedOnDisk : t.saveTitle} onClick={d.save}>{t.save}</button>
    </div>
  );
}
