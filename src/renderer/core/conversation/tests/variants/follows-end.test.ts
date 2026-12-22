import { describe, expect, it } from 'vitest';
import { followsEnd } from 'core/conversation';
import type { Message, Thread } from 'technicals/bridge';

const m = (role: Message['role']): Message => ({ role, text: role, kind: null, context: '', files: [], time: null, audio: false, images: [], tools: [] });
const thread = (over: Partial<Thread> = {}): Thread => ({
  key: 'alpha', live: true, name: 'alpha', color: '#000', title: '', status: 'idle',
  messages: [m('user'), m('assistant'), m('user'), m('assistant')], ...over,
});
const asked = { key: 1 } as Thread['permission'];

describe('le fil descend après ce rendu', () => {
  it('autre conversation, demande d\'autorisation : en bas', () => {
    expect(followsEnd(null, thread(), false)).toBe(true);
    expect(followsEnd(thread(), thread({ key: 'beta' }), false)).toBe(true);
    expect(followsEnd(thread(), thread({ permission: asked }), false)).toBe(true);
  });

  it('qui est en bas y reste, sans arracher la lecture', () => {
    const grown = thread({ messages: [...thread().messages, m('user')] });
    expect(followsEnd(thread(), grown, true)).toBe(true);
    expect(followsEnd(thread(), grown, false)).toBe(false);
    expect(followsEnd(thread({ status: 'working' }), thread(), true)).toBe(true);   // « Écouter » arrive à la fin du tour
  });

  it('une demande affichée ne bouge plus', () => {
    expect(followsEnd(thread({ permission: asked }), thread({ permission: asked, status: 'working' }), true)).toBe(false);
  });
});
