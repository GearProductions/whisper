import { describe, expect, it } from 'vitest';
import { duration, fileSize, stepName, t } from 'core/vibecoder';
import { phrases } from 'shared/status-line';

describe('duration', () => {
  it('secondes, minutes, heures et minutes sur deux chiffres', () => {
    expect(duration(12_400)).toBe('12 s');
    expect(duration(3 * 60_000 + 59_000)).toBe('3 min');
    expect(duration(2 * 3_600_000 + 5 * 60_000)).toBe('2 h 05');
  });

  it('une durée négative (horloge décalée) : 0 s', () => {
    expect(duration(-5000)).toBe('0 s');
  });
});

describe('fileSize', () => {
  it('octets, Ko, Mo en base 1024, dans la langue de l\'écran', () => {
    expect(fileSize(512, 'fr')).toBe('512 o');
    expect(fileSize(1536, 'fr')).toBe('1,5 Ko');
    expect(fileSize(10 * 1024 * 1024, 'en')).toBe('10 MB');
    expect(fileSize(0, 'en')).toBe('0 B');
  });
});

describe('pluriels du fil d\'Ariane et de la barre d\'état', () => {
  it('runsRunning : 1, N', () => {
    expect([1, 2].map(t('fr').runsRunning)).toEqual(['1 action en cours', '2 actions en cours']);
    expect([1, 2].map(t('en').runsRunning)).toEqual(['1 action running', '2 actions running']);
  });
});

describe('runProgress : l\'avancement d\'une course', () => {
  const full = { wave: 3, done: 8, total: 17, fixes: 2, opus: true };

  it('toutes les parties, dans les deux langues', () => {
    expect(t('fr').runProgress(full)).toBe('vague 3 · 8/17 modules · 2 corrections · relance Opus');
    expect(t('en').runProgress(full)).toBe('wave 3 · 8/17 modules · 2 fixes · Opus retry');
  });

  it('une partie à 0 ou fausse est absente', () => {
    expect(t('fr').runProgress({ wave: 1, done: 0, total: 5, fixes: 0, opus: false })).toBe('vague 1 · 0/5 modules');
    expect(t('fr').runProgress({ wave: 0, done: 0, total: 0, fixes: 1, opus: false })).toBe('1 correction');
    expect(t('fr').runProgress({ wave: 0, done: 0, total: 0, fixes: 0, opus: false })).toBe('');
  });

  it('les modules faits sont plafonnés au total', () => {
    expect(t('fr').runProgress({ ...full, done: 20 })).toContain('17/17 modules');
  });
});

describe('l\'arborescence des artefacts', () => {
  const problems = ['empty', 'dots', 'separator', 'hidden', 'long', 'windows', 'taken'];
  const entries = ['rename', 'trash', 'copy', 'cut', 'paste', 'duplicate', 'newFile', 'newFolder'];

  it('un motif par valeur de nameProblem et une entrée par action du menu, dans les deux langues', () => {
    for (const lang of ['fr', 'en'] as const) {
      expect(Object.keys(t(lang).nameProblem).sort()).toEqual([...problems].sort());
      expect(Object.keys(t(lang).artifactMenu).sort()).toEqual([...entries].sort());
    }
  });

  it('la confirmation : un élément nommé, n éléments comptés', () => {
    expect(t('fr').artifactConfirm(1, 'a.md')).toBe('Supprimer « a.md » ?');
    expect(t('fr').artifactConfirm(3, 'a.md')).toBe('Supprimer ces 3 éléments ?');
    expect(t('en').artifactConfirm(2, 'a.md')).toBe('Delete these 2 items?');
  });
});

describe('le sélecteur, la palette et les robots des agents', () => {
  it('le titre d\'un agent : dossier principal, worktree, PR #n', () => {
    expect((['main', 'worktree'] as const).map((k) => t('fr').agentTitle(k))).toEqual(['dossier principal', 'worktree']);
    expect(t('fr').agentTitle('pr', 42)).toBe('PR #42');
    expect(t('en').agentTitle('main')).toBe('main folder');
  });

  it('une activité par valeur d\'AgentActivity et une entrée par action de la palette, dans les deux langues', () => {
    for (const lang of ['fr', 'en'] as const) {
      expect(Object.keys(t(lang).activity).sort()).toEqual(['idle', 'waiting', 'working']);
      expect(Object.keys(t(lang).paletteActions).sort()).toEqual(['branches', 'create-branch', 'new-agent', 'stash']);
    }
  });

  it('le libellé de waiting : « t\'attend », en français et en anglais', () => {
    expect([t('fr').activity.waiting, t('en').activity.waiting]).toEqual(['t\'attend', 'waiting for you']);
  });

  it('tasksWatch : une tâche, plusieurs ; askAgent', () => {
    expect([1, 3].map(t('fr').tasksWatch)).toEqual(['surveille 1 tâche de fond', 'surveille 3 tâches de fond']);
    expect([1, 3].map(t('en').tasksWatch)).toEqual(['watching 1 background task', 'watching 3 background tasks']);
    expect([t('fr').askAgent, t('en').askAgent]).toEqual(['Poser une question à l\'agent', 'Ask the agent']);
  });

  it('tenue par un agent', () => {
    expect(t('fr').heldBy('Zoé')).toBe('tenue par Zoé');
  });

  it('l\'état d\'un agent : « Étape … · état », l\'état seul sans étape ; l\'aide de la palette, même nombre de touches', () => {
    expect(t('fr').agentStatus('Modules', 'travaille')).toBe('Étape Modules · travaille');
    expect(t('fr').agentStatus(null, 'au repos')).toBe('au repos');
    expect(t('en').paletteKeys).toHaveLength(t('fr').paletteKeys.length);
  });
});

describe('la page des réglages', () => {
  it('mêmes catégories, réglages, informations et commandes dans les deux langues', () => {
    for (const key of ['settingsCategory', 'settingLabel', 'settingInfo', 'settingRun', 'settingInfoValue'] as const) {
      expect(Object.keys(t('en')[key]).sort()).toEqual(Object.keys(t('fr')[key]).sort());
    }
    expect(Object.keys(t('fr').settingsCategory)).toHaveLength(6);
  });

  it('le téléchargement du modèle', () => {
    expect(t('fr').settingInfoValue.downloading(42)).toBe('téléchargement 42 %');
    expect(t('en').settingInfoValue.downloading(42)).toBe('downloading 42 %');
  });
});

// 0.16.0 : le contrôle en trois points (docs/tickets/feat/0.16.0-controle-en-trois-points.md).
describe('le contrôle en trois points', () => {
  it('l\'interrupteur Express, Arrêter et la ligne de chaque pause, dans les deux langues', () => {
    expect([t('fr').express, t('en').express]).toEqual(['Express', 'Express']);
    expect([t('fr').vibeStop, t('en').vibeStop]).toEqual(['Arrêter', 'Stop']);
    for (const lang of ['fr', 'en'] as const) {
      expect(Object.keys(t(lang).pause).sort()).toEqual(['note', 'withdrawn:forme', 'withdrawn:invariants', 'withdrawn:modules']);
      for (const text of [t(lang).expressTitle, t(lang).vibeStopTitle, ...Object.values(t(lang).pause)]) expect(text.length).toBeGreaterThan(10);
    }
    // La note a perdu son ✓ : la ligne le dit ; aux deux pauses, ce qu'il y a à regarder (statusLine.pause).
    expect(t('fr').pause.note).toContain('note');
    expect(Object.keys(t('fr').statusLine.pause)).toEqual(['invariants', 'modules']);
    expect(t('en').statusLine.pause.invariants).not.toBe(t('fr').statusLine.pause.invariants);
  });

  it('Arrêter, son infobulle et les lignes de pause : sans « Vibe », ni « Relancer » pour le moteur', () => {
    for (const lang of ['fr', 'en'] as const) {
      const s = t(lang);
      for (const text of [s.vibeStop, s.vibeStopTitle, s.express, s.expressTitle, ...Object.values(s.pause)]) expect(text).not.toMatch(/vibe/i);
      expect(Object.keys(s)).not.toContain('restart');
    }
    // Chaque pause dit « puis reprenez » ; la note n'a rien à reprendre (elle attend sa validation).
    expect(t('fr').statusLine.pause.invariants).toMatch(/puis reprenez$/);
    expect(t('fr').statusLine.pause.modules).toMatch(/puis reprenez$/);
    expect(t('en').statusLine.pause.invariants).toMatch(/then resume$/);
    expect(t('en').statusLine.pause.modules).toMatch(/then resume$/);
  });

  it('un ✓ d\'étape retiré à la main : une ligne par étape, qui la nomme et dit de la modifier ou de la revalider, sans « puis reprenez »', () => {
    const steps = [['forme', 'forme', 'shape'], ['invariants', 'invariants', 'invariants'], ['modules', 'modules', 'modules']] as const;
    for (const [step, fr, en] of steps) {
      const key = `withdrawn:${step}` as const;
      expect(t('fr').pause[key]).toContain(fr);
      expect(t('fr').pause[key]).toMatch(/modifiez-l.* ou revalidez-l.* pour reprendre$/);
      expect(t('fr').pause[key]).not.toMatch(/puis reprenez/);
      expect(t('en').pause[key]).toContain(en);
      expect(t('en').pause[key]).toMatch(/change .* or approve .* again to resume$/);
      expect(t('en').pause[key]).not.toMatch(/then resume/);
    }
  });

  it('la sortie preuve.md a son titre', () => {
    expect([t('fr').outputs['preuve.md'], t('en').outputs['preuve.md']]).toEqual(['Preuve des invariants', 'Proof of the invariants']);
  });
});

// 0.16.0 : l'écran de l'essentiel (docs/tickets/feat/0.16.0-ecran-essentiel.md).
describe('l\'écran de l\'essentiel', () => {
  const same = (a: object, b: object): void => {
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    for (const k of Object.keys(a) as (keyof typeof a)[]) {
      const [x, y] = [a[k], b[k]];
      if (x && typeof x === 'object' && !Array.isArray(x)) same(x, y);
      else expect(typeof y).toBe(typeof x);
    }
  };

  it('le français et l\'anglais portent les mêmes libellés', () => {
    same(t('fr'), t('en'));
  });

  it('les libellés que plus rien n\'affiche sont retirés : rien à prouver, la validation par le système', () => {
    for (const lang of ['fr', 'en'] as const) {
      const s = t(lang);
      expect(Object.keys(s)).not.toContain('noProof');
      expect(Object.keys(s)).not.toContain('systemCheck');
      expect(Object.keys(s)).not.toContain('ponytailWithChecks');
      expect(Object.keys(s.stepCheck).sort()).toEqual(['cascade', 'changed', 'none', 'ok']);
    }
  });

  it('un libellé du relecteur est toujours là : le badge, son infobulle, l\'écran, Poser une question', () => {
    for (const lang of ['fr', 'en'] as const) {
      const s = t(lang);
      for (const label of [s.reviewer, s.reviewerTitle, s.screenTitle, s.notInForme, s.askAgent]) {
        expect(label.length).toBeGreaterThan(1);
      }
    }
  });
});

// 0.16.0 : l'express visible (docs/tickets/feat/0.16.0-express-visible.md).
describe('l\'express visible', () => {
  const base = { wave: 3, done: 8, total: 17, fixes: 0, opus: false };

  it('les libellés du journal : ses sources, non vides, propres à chaque langue', () => {
    expect(Object.keys(t('fr').journal.sources).sort()).toEqual(['align', 'ci', 'review']);
    for (const lang of ['fr', 'en'] as const) {
      const j = t(lang).journal;
      for (const text of [j.title, j.decisions, j.none, j.cite, ...Object.values(j.sources)]) expect(text.length).toBeGreaterThan(1);
    }
    expect(t('fr').journal.title).not.toBe(t('en').journal.title);
  });

  it('un avancement avec une étape : « Code » en tête, puis le reste', () => {
    expect(t('fr').runProgress({ ...base, stage: 'Code' })).toBe('Code · vague 3 · 8/17 modules');
    expect(t('en').runProgress({ ...base, stage: 'Code' })).toBe('Code · wave 3 · 8/17 modules');
  });

  it('une étape seule, sans le reste : elle seule', () => {
    expect(t('fr').runProgress({ wave: 0, done: 0, total: 0, fixes: 0, opus: false, stage: 'Vérifications' })).toBe('Vérifications');
  });

  it('sans étape (absente ou vide) : l\'avancement comme avant', () => {
    expect(t('fr').runProgress(base)).toBe('vague 3 · 8/17 modules');
    expect(t('fr').runProgress({ ...base, stage: '' })).toBe('vague 3 · 8/17 modules');
  });

  it('les remarques de la revue : « 10 remarques, 9 appliquées, 1 écartée », au singulier pour 1', () => {
    expect(t('fr').journal.remarks(10, 9, 1)).toBe('10 remarques, 9 appliquées, 1 écartée');
    expect(t('fr').journal.remarks(1, 1, 0)).toBe('1 remarque, 1 appliquée, 0 écartée');
    expect(t('fr').journal.remarks(3, 0, 3)).toBe('3 remarques, 0 appliquée, 3 écartées');
    expect(t('en').journal.remarks(10, 9, 1)).toBe('10 remarks, 9 applied, 1 dropped');
    expect(t('en').journal.remarks(1, 1, 0)).toBe('1 remark, 1 applied, 0 dropped');
  });

  it('la ligne d\'une étape du journal : la ponctuation de chaque langue, le nom seul sans résultat', () => {
    expect(t('fr').journal.step('Forme', '6 modules')).toBe('Forme : 6 modules');
    expect(t('en').journal.step('Shape', '6 modules')).toBe('Shape: 6 modules');
    expect(t('fr').journal.step('Forme', '')).toBe('Forme');
  });

  it('le repère Express reste l\'interrupteur : son infobulle le dit, sans « vibe »', () => {
    expect(t('fr').expressTitle).toMatch(/clic/);
    expect(t('en').expressTitle).toMatch(/click/);
  });
});

// 0.16.0 : la revue essentielle (docs/tickets/feat/0.16.0-revue-essentielle.md).
describe('la revue essentielle', () => {
  const ids = ['note', 'forme', 'invariants', 'modules', 'revue', 'pr'] as const;

  it('relecteur : Note, Règles, Essai, Publier ; en anglais Note, Rules, Trial, Publish', () => {
    expect((['note', 'invariants', 'revue', 'pr'] as const).map((id) => stepName(t('fr'), 'review', id))).toEqual(['Note', 'Règles', 'Essai', 'Publier']);
    expect((['note', 'invariants', 'revue', 'pr'] as const).map((id) => stepName(t('en'), 'review', id))).toEqual(['Note', 'Rules', 'Trial', 'Publish']);
  });

  it('créateur : ses six noms d\'étape, inchangés', () => {
    expect(ids.map((id) => stepName(t('fr'), 'create', id))).toEqual(['Note', 'Forme', 'Invariants', 'Modules', 'Revue', 'PR']);
    expect(ids.map((id) => stepName(t('en'), 'create', id))).toEqual(['Note', 'Shape', 'Invariants', 'Modules', 'Review', 'PR']);
  });

  it('relecteur : une étape qu\'il n\'a plus (forme, modules) garde son nom de créateur', () => {
    expect(stepName(t('fr'), 'review', 'forme')).toBe('Forme');
  });

  it('les phrases, les libellés de Préparer la revue et ceux des vues : non vides, et propres à chaque langue', () => {
    const texts = (g: object): string[] => Object.values(g).flatMap((v) => (typeof v === 'object' ? texts(v) : typeof v === 'string' ? [v] : []));
    const [fr, en] = [texts(t('fr').essentialReview), texts(t('en').essentialReview)];
    expect(fr.length).toBe(en.length);
    for (const s of [...fr, ...en]) expect(s.length).toBeGreaterThan(3);
    expect(fr).not.toEqual(en);
  });

  it('la phrase du brouillon vide ne parle plus de commits', () => {
    for (const lang of ['fr', 'en'] as const) expect(t(lang).essentialReview.draftEmpty).not.toMatch(/commit/i);
  });

  it('les pluriels de la ligne d\'état', () => {
    const l = t('fr').essentialReview.statusLine;
    expect([1, 3].map(l.toJudge)).toEqual(['1 test à juger', '3 tests à juger']);
    expect([1, 3].map(l.tryApp)).toEqual(['Essayez l\'appli : 1 case à cocher', 'Essayez l\'appli : 3 cases à cocher']);
    expect(l.tryApp(0)).toBe('Essayez l\'appli');
  });
});

// 0.16.0 : l'interface pour la lecture (docs/tickets/feat/0.16.0-interface-lecture.md).
describe('l\'interface pour la lecture', () => {
  it('Apparence et Taille du texte : un libellé par langue', () => {
    expect([t('fr').settingLabel.vibeTheme, t('fr').settingLabel.vibeZoom]).toEqual(['Apparence', 'Taille du texte']);
    expect([t('en').settingLabel.vibeTheme, t('en').settingLabel.vibeZoom]).toEqual(['Appearance', 'Text size']);
  });

  it('la carte d\'une PR : brouillon, et l\'âge sous ses deux lectures (ago)', () => {
    const [d3, h2] = [3 * 86_400_000, 2 * 3_600_000];
    expect([t('fr').prCard.draft, t('en').prCard.draft]).toEqual(['Brouillon', 'Draft']);
    expect([t('fr').prCard.opened(d3), t('fr').prCard.updated(h2)]).toEqual(['ouverte il y a 3 j', 'mise à jour il y a 2 h']);
    expect([t('en').prCard.opened(d3), t('en').prCard.updated(h2)]).toEqual(['opened 3 d ago', 'updated 2 h ago']);
  });

  it('la carte d\'une PR reprend les libellés de Mes PR : un de CI par état, un de revue par valeur, conflit', () => {
    for (const lang of ['fr', 'en'] as const) {
      expect(Object.keys(t(lang).myPrs.ci).sort()).toEqual(['ko', 'none', 'ok', 'pending']);
      expect(Object.keys(t(lang).myPrs.review).sort()).toEqual(['approved', 'changes', 'commented', 'none']);
      expect(t(lang).myPrs.conflict.length).toBeGreaterThan(1);
    }
  });
});

// 0.16.0 : une lecture épurée (docs/tickets/feat/0.16.0-liste-a-faire.md).
describe('une lecture épurée : badges d\'état, pastilles de Source, rubriques de la note', () => {
  const states = ['doing', 'done', 'launched', 'testing'];
  const origins = ['defect', 'request', 'review'];

  it('le badge d\'un état (sans la branche) : un libellé par état, dans les deux langues', () => {
    expect(Object.keys(t('fr').todo.stateLabel).sort()).toEqual(states);
    expect(Object.keys(t('en').todo.stateLabel).sort()).toEqual(states);
    expect(Object.values(t('fr').todo.stateLabel)).toEqual(['Lancé', 'En cours', 'À tester', 'Fait']);
    expect(Object.values(t('en').todo.stateLabel)).toEqual(['Started', 'In progress', 'To test', 'Done']);
  });

  it('la pastille d\'une Source : demande, défaut, revue ; request, defect, review', () => {
    expect(Object.keys(t('fr').todo.origin).sort()).toEqual(origins);
    expect(Object.keys(t('en').todo.origin).sort()).toEqual(origins);
    expect([t('fr').todo.origin.request, t('fr').todo.origin.defect, t('fr').todo.origin.review]).toEqual(['demande', 'défaut', 'revue']);
    expect([t('en').todo.origin.request, t('en').todo.origin.defect, t('en').todo.origin.review]).toEqual(['request', 'defect', 'review']);
  });

  it('les rubriques de la note : déplier, replier, marquer lue, lue, non vides et propres à chaque langue', () => {
    const keys = ['fold', 'markRead', 'read', 'unfold'];
    for (const lang of ['fr', 'en'] as const) {
      expect(Object.keys(t(lang).noteSections).sort()).toEqual(keys);
      for (const text of Object.values(t(lang).noteSections)) expect(text.length).toBeGreaterThan(1);
    }
    expect(Object.values(t('fr').noteSections)).not.toEqual(Object.values(t('en').noteSections));
  });
});

describe('les phrases de la ligne d\'état : une seule copie, celle de shared/status-line', () => {
  it('t(lang) rend celles de phrases(lang)', () => {
    for (const lang of ['fr', 'en'] as const) {
      const p = phrases(lang), s = t(lang);
      expect(s.statusLine).toBe(p.line);
      expect(s.essentialReview.statusLine).toBe(p.review);
      expect(s.pause).toBe(p.pause);
      expect(s.runProgress).toBe(p.runProgress);
    }
  });
});
