import { LocalFsAdapter } from './local-fs.mjs';
import { GoogleDriveAdapter } from './google-drive.mjs';

export { LocalFsAdapter, GoogleDriveAdapter };

// createStorage({ kind: 'localfs', root }) | createStorage({ kind: 'gdrive', rootFolderId, credentials, knownFolderIds })
export function createStorage(cfg = {}) {
  const kind = cfg.kind ?? (cfg.rootFolderId && !cfg.root ? 'gdrive' : 'localfs');
  if (kind === 'gdrive') return new GoogleDriveAdapter(cfg);
  return new LocalFsAdapter({ root: cfg.root ?? process.env.BF_BUS_ROOT ?? '/book-factory' });
}
