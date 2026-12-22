/** panel-window (variantes) — la fenêtre classique : barre des tâches, ni au premier plan ni sur tous les bureaux,
 *  taille retenue ; la fermer quitte l'appli. L'apparence (note 0.16.0-interface-lecture) : le thème natif (jamais
 *  system), le fond et la barre de titre du thème, le zoom, à la création et après un réglage ; Ctrl + / Ctrl − / Ctrl 0
 *  changent le palier, le retiennent et l'appliquent. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Cfg = { vibeSize?: { width: number; height: number }; vibeTheme?: string; vibeZoom?: number };
type Page = (...a: any[]) => void;

const fake = vi.hoisted(() => {
  const opts: Record<string, unknown>[] = [];
  const calls: string[] = [];
  const on = new Map<string, () => void>();
  const page = new Map<string, Page>();                                 // les gestionnaires posés sur la page
  const applied = { background: [] as string[], overlay: [] as unknown[], zoom: [] as number[], destroyed: false };
  class Win {
    webContents = {
      on: (ev: string, fn: Page) => { page.set(ev, fn); return this.webContents; },
      setWindowOpenHandler() {},
      setWebRTCIPHandlingPolicy() {},
      setZoomFactor: (z: number) => { applied.zoom.push(z); },
    };
    constructor(o: Record<string, unknown>) { opts.push(o); }
    on(ev: string, fn: () => void) { on.set(ev, fn); return this; }
    once() { return this; }
    loadFile() {}
    isDestroyed() { return applied.destroyed; }
    setBackgroundColor(c: string) { applied.background.push(c); }
    setTitleBarOverlay(o: unknown) { applied.overlay.push(o); }
    setAlwaysOnTop() { calls.push('setAlwaysOnTop'); } setVisibleOnAllWorkspaces() { calls.push('setVisibleOnAllWorkspaces'); }
  }
  const nativeTheme = { themeSource: 'system' as string, sets: [] as string[] };
  return { Win, opts, calls, on, page, applied, nativeTheme, cfg: {} as Cfg, quit: vi.fn(), refresh: vi.fn() };
});

vi.mock('electron', () => ({
  BrowserWindow: fake.Win, app: { quit: fake.quit },
  nativeTheme: { get themeSource() { return fake.nativeTheme.themeSource; }, set themeSource(v: string) { fake.nativeTheme.themeSource = v; fake.nativeTheme.sets.push(v); } },
}));
vi.mock('app/controllers', () => ({ pushAgents() {}, selectAgent() {}, refreshVibe: fake.refresh }));
vi.mock('app/settings', () => ({
  loadConfig: () => fake.cfg, page: (p: string) => p, preload: (p: string) => p,
  saveConfig: (patch: Cfg) => { fake.cfg = { ...fake.cfg, ...patch }; return fake.cfg; },
}));

const { createWindow, applyAppearance, WINDOW_COLORS } = await import('../../panel-window');
const { state } = await import('app/state');

const DARK = WINDOW_COLORS.dark, LIGHT = WINDOW_COLORS.light;
const key = (k: object) => ({ type: 'keyDown', key: '', code: '', control: true, meta: false, alt: false, shift: false, ...k });
// Une touche reçue par la fenêtre ; rend le preventDefault pour voir si elle a été prise.
function press(k: object) {
  const preventDefault = vi.fn();
  fake.page.get('before-input-event')!({ preventDefault }, key(k));
  return preventDefault;
}
const lastZoom = () => fake.applied.zoom.at(-1);

describe('createWindow', () => {
  beforeEach(() => {
    fake.opts.length = 0; fake.calls.length = 0; fake.quit.mockClear(); fake.refresh.mockClear(); fake.cfg = {};
    fake.page.clear(); fake.nativeTheme.themeSource = 'system'; fake.nativeTheme.sets.length = 0;
    Object.assign(fake.applied, { background: [], overlay: [], zoom: [], destroyed: false });
    state.panel = null;
  });

  it('une fenêtre classique : barre des tâches, ni au premier plan ni sur tous les bureaux', () => {
    createWindow();
    const o = fake.opts[0];
    expect(o).not.toHaveProperty('frame');
    expect(o).not.toHaveProperty('skipTaskbar');
    expect(o).not.toHaveProperty('alwaysOnTop');
    expect(o).not.toHaveProperty('resizable');
    expect(fake.calls).toEqual([]);
  });

  it('la taille retenue (vibeSize), au moins la taille minimale', () => {
    fake.cfg = { vibeSize: { width: 1500, height: 700 } };
    createWindow();
    expect(fake.opts[0]).toMatchObject({ width: 1500, height: 700 });
    fake.cfg = { vibeSize: { width: 100, height: 100 } };
    createWindow();
    expect(fake.opts[1]).toMatchObject({ width: 960, height: 600 });
  });

  it('fermer la fenêtre quitte l\'appli', () => {
    createWindow();
    fake.on.get('closed')!();
    expect(fake.quit).toHaveBeenCalled();
  });

  describe('l\'apparence', () => {
    it('aucun réglage : themeSource dark, couleurs sombres (à la création et posées), zoom 1', () => {
      createWindow();
      expect(fake.opts[0]).toMatchObject({ backgroundColor: DARK.background, titleBarOverlay: { color: DARK.titleBar, symbolColor: DARK.symbols, height: 48 } });
      applyAppearance();
      expect(fake.nativeTheme.themeSource).toBe('dark');
      expect(fake.applied.background).toEqual([DARK.background]);
      expect(fake.applied.overlay).toEqual([{ color: DARK.titleBar, symbolColor: DARK.symbols, height: 48 }]);
      expect(lastZoom()).toBe(1);
    });

    it('light et 120 retenus : themeSource light, couleurs claires, zoom 1,2', () => {
      fake.cfg = { vibeTheme: 'light', vibeZoom: 120 };
      createWindow();
      expect(fake.opts[0]).toMatchObject({ backgroundColor: LIGHT.background, titleBarOverlay: { color: LIGHT.titleBar, symbolColor: LIGHT.symbols } });
      applyAppearance();
      expect(fake.nativeTheme.themeSource).toBe('light');
      expect(fake.applied.background).toEqual([LIGHT.background]);
      expect(fake.applied.overlay).toEqual([{ color: LIGHT.titleBar, symbolColor: LIGHT.symbols, height: 48 }]);
      expect(lastZoom()).toBe(1.2);
    });

    it('les deux thèmes ont des couleurs différentes (la clarté ne reste pas sombre)', () => {
      expect(LIGHT).not.toEqual(DARK);
      expect(LIGHT.background).toBe('#f6f4ef');
    });

    it('Apparence écrite par la page : thème et barre changent sans relancer', () => {
      createWindow();
      applyAppearance();
      fake.cfg = { ...fake.cfg, vibeTheme: 'light' };
      applyAppearance();
      expect(fake.nativeTheme.themeSource).toBe('light');
      expect(fake.applied.background.at(-1)).toBe(LIGHT.background);
      expect(fake.applied.overlay.at(-1)).toMatchObject({ color: LIGHT.titleBar, symbolColor: LIGHT.symbols });
      expect(fake.opts).toHaveLength(1);
    });

    it('Ctrl + depuis 140 deux fois : 150, retenu dans la configuration', () => {
      fake.cfg = { vibeZoom: 140 };
      createWindow();
      press({ key: '+', code: 'Equal', shift: true });
      expect(fake.cfg.vibeZoom).toBe(150);
      press({ key: '+', code: 'Equal', shift: true });
      expect(fake.cfg.vibeZoom).toBe(150);
      expect(lastZoom()).toBe(1.5);
    });

    it('Ctrl − baisse d\'un palier, retenu et appliqué', () => {
      fake.cfg = { vibeZoom: 100 };
      createWindow();
      press({ key: '-', code: 'Digit6' });
      expect(fake.cfg.vibeZoom).toBe(90);
      expect(lastZoom()).toBe(0.9);
    });

    it('un zoom au clavier renvoie la vue (la liste Taille du texte des réglages ouverts suit) ; une autre touche non', () => {
      fake.cfg = { vibeZoom: 100 };
      createWindow();
      press({ key: 'a', code: 'KeyA' });
      expect(fake.refresh).not.toHaveBeenCalled();
      press({ key: '+', code: 'Equal', shift: true });
      expect(fake.refresh).toHaveBeenCalledWith({ now: true });
    });

    it('Ctrl 0 : 100 ; la touche est prise (le menu d\'Electron ne zoome pas en plus)', () => {
      fake.cfg = { vibeZoom: 130 };
      createWindow();
      const taken = press({ key: 'à', code: 'Digit0' });
      expect(fake.cfg.vibeZoom).toBe(100);
      expect(lastZoom()).toBe(1);
      expect(taken).toHaveBeenCalled();
    });

    it.each([
      ['une autre touche', { key: 'a', code: 'KeyA' }],
      ['+ sans Ctrl', { key: '+', code: 'Equal', control: false }],
      ['une touche relâchée', { type: 'keyUp', key: '-', code: 'Minus' }],
      ['Ctrl Alt +', { key: '+', code: 'Equal', alt: true }],
    ])('%s : rien de retenu, rien d\'appliqué, la touche suit son chemin', (_n, k) => {
      fake.cfg = { vibeZoom: 120 };
      createWindow();
      const taken = press(k);
      expect(fake.cfg.vibeZoom).toBe(120);
      expect(fake.applied.zoom).toEqual([]);
      expect(taken).not.toHaveBeenCalled();
    });

    it('themeSource jamais system, quelle que soit la valeur lue', () => {
      createWindow();
      for (const vibeTheme of [undefined, 'dark', 'light', 'system', 'auto', 3]) {
        fake.cfg = { vibeTheme: vibeTheme as string };
        applyAppearance();
      }
      expect(fake.nativeTheme.sets.length).toBe(6);
      expect(fake.nativeTheme.sets).not.toContain('system');
      expect(fake.nativeTheme.sets.every((t) => t === 'dark' || t === 'light')).toBe(true);
    });

    it('le zoom survit à un rechargement de la page (did-finish-load le repose)', () => {
      fake.cfg = { vibeZoom: 110 };
      createWindow();
      fake.page.get('did-finish-load')!();
      expect(lastZoom()).toBe(1.1);
    });

    it('aucune fenêtre, ou fermée : rien n\'est posé, rien n\'échoue', () => {
      expect(() => applyAppearance()).not.toThrow();
      createWindow();
      fake.applied.destroyed = true;
      expect(() => applyAppearance()).not.toThrow();
      expect(fake.nativeTheme.sets).toEqual([]);
      expect(fake.applied.zoom).toEqual([]);
    });
  });
});
