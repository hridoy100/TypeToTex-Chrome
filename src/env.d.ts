/** The app version from package.json, set at build time. */
declare const __APP_VERSION__: string;

// Chrome has these File System Access API members; TypeScript's DOM types don't list them yet.
interface FileSystemDirectoryHandle {
  entries(): AsyncIterableIterator<[string, FileSystemFileHandle | FileSystemDirectoryHandle]>;
  keys(): AsyncIterableIterator<string>;
}
