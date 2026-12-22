/** notice — une ligne d'avertissement : ce qui ne va pas, puis le détail, et
 *  au besoin un bouton (children). Ne connaît rien d'autre.
 *  Utilisé par : vibe-coder (le relevé, la disposition), panel-frame. */
import type { ReactNode } from 'react';

export function Notice({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="vc-error" role="status">
      <span title={text}><b>{title}</b> {text}</span>
      {children}
    </div>
  );
}
