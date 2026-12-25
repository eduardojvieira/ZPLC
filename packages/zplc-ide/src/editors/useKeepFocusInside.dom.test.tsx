/** SU-19: the keyboard stays with the editor when what held the focus is taken away. */
import { describe, expect, it } from 'bun:test';
import { useRef, useState } from 'react';
import { setupDom } from '../test/dom';
import { useKeepFocusInside } from './useKeepFocusInside';

const dom = await setupDom();

function Editor() {
  const root = useRef<HTMLDivElement>(null);
  const [block, setBlock] = useState(true);
  useKeepFocusInside(root);
  return (
    <>
      <input id="outside" />
      <button id="undo" onClick={() => setBlock(false)} />
      <div ref={root} id="editor" tabIndex={0}>
        {block && <button id="block">block</button>}
      </div>
    </>
  );
}

describe('an editor whose focused element is removed', () => {
  it('takes the focus itself', async () => {
    await dom.render(<Editor />);
    document.getElementById('block')!.focus();
    await dom.act(async () => document.getElementById('undo')!.click());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement?.id).toBe('editor');
  });

  it('leaves the focus where the person put it', async () => {
    await dom.render(<Editor />);
    document.getElementById('block')!.focus();
    document.getElementById('outside')!.focus();
    await dom.act(async () => document.getElementById('undo')!.click());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement?.id).toBe('outside');
  });
});
