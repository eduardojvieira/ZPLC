// The badges of the project tree speak the language of the application, their explanation for a screen reader included.
import { expect, it } from 'bun:test';
import { setupDom } from '../test/dom';

const dom = await setupDom();
const { TreeMarkBadge } = await import('./treeMarks');
const { TreeMarksContext } = await import('./treeMarksContext');

it('the badges of a library and of a file that no build reads are in English and in Spanish', () => {
  const texts = (locale: 'en' | 'es') => {
    const view = dom.render(
      <TreeMarksContext
        value={
          new Map([
            ['lib', 'library'],
            ['old.st', 'not-compiled'],
          ])
        }
      >
        <TreeMarkBadge path="lib" />
        <TreeMarkBadge path="old.st" />
        <TreeMarkBadge path="src" />
      </TreeMarksContext>,
      { locale },
    );
    const shown = [...document.querySelectorAll('[data-tree-mark]')].map((badge) => badge.textContent!);
    view.unmount();
    return shown;
  };
  expect(texts('en').map((text) => text.split(':')[0])).toEqual(['library', 'not compiled']);
  const [library, notCompiled] = texts('es');
  expect(library).toStartWith('biblioteca: Una carpeta de biblioteca');
  expect(notCompiled).toStartWith('sin compilar: Ninguna compilación lee este archivo');
});
