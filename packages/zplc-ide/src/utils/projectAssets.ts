/**
 * Every bundled file of the example projects, in one chunk that Vite loads the first time a project is opened (IDE-015).
 * The list of examples lives in the start chunk through the small zplc.json glob of projectLoader.ts.
 */
export const projectAssetModules = import.meta.glob<string>('/projects/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
});
