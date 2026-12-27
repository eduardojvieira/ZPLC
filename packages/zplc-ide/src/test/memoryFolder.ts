/** A project folder in memory, by path: what another program writes goes straight into `disk`. */
export function memoryFolder() {
  const disk = new Map<string, string>();
  const notFound = () => Object.assign(new Error('not found'), { name: 'NotFoundError' });
  const fileAt = (path: string): FileSystemFileHandle =>
    ({
      kind: 'file',
      name: path.split('/').at(-1),
      getFile: async () => {
        const text = disk.get(path);
        if (text === undefined) throw notFound();
        return { size: text.length, text: async () => text };
      },
      createWritable: async () => ({ write: async (text: string) => void disk.set(path, text), close: async () => undefined }),
    }) as unknown as FileSystemFileHandle;
  /** A handle of the folder: a new one each time, as after a new start of the application. */
  const directory = (prefix = ''): FileSystemDirectoryHandle =>
    ({
      kind: 'directory',
      name: prefix || 'project',
      queryPermission: async () => 'granted',
      getDirectoryHandle: async (name: string) => directory(`${prefix}${name}/`),
      getFileHandle: async (name: string, options?: { create?: boolean }) => {
        if (!disk.has(prefix + name) && !options?.create) throw notFound();
        return fileAt(prefix + name);
      },
    }) as unknown as FileSystemDirectoryHandle;
  return { disk, notFound, fileAt, directory };
}
