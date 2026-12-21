const files = new Map();
const dirs = new Set(['/workspace']);
const opened = [];

function pathOf(uri) {
  return uri?.path ?? uri?.fsPath ?? String(uri);
}

function ensureDirs(path) {
  const parts = path.split('/').filter(Boolean);
  let current = '';
  for (const part of parts) {
    current = `${current}/${part}`;
    dirs.add(current);
  }
}

module.exports = {
  EventEmitter: class EventEmitter {
    fire() {}
    dispose() {}
    event() {
      return { dispose() {} };
    }
  },
  FileType: {
    File: 1,
    Directory: 2,
    SymbolicLink: 4,
  },
  Uri: {
      joinPath: (...parts) => {
        const joined = parts
          .map((part) => pathOf(part))
          .join('/')
          .replace(/\/+/g, '/');
        return { scheme: 'file', path: joined, fsPath: joined };
      },
      file: (path) => ({ scheme: 'file', path, fsPath: path }),
      parse: (value) => {
        const path = value.startsWith('/') ? value : `/${value}`;
        return { scheme: 'file', path, fsPath: path };
      },
    },
    workspace: {
    workspaceFolders: [
      {
        uri: { scheme: 'file', path: '/workspace', fsPath: '/workspace' },
        name: 'workspace',
      },
    ],
    isTrusted: true,
    getConfiguration() {
      return {
        get(key, fallback) {
          if (key === 'outputDir') {
            return process.env.AUTO_XAI_OUTPUT_DIR || fallback;
          }
          return fallback;
        },
      };
    },
    asRelativePath(uri) {
      return String(uri);
    },
    fs: {
      async stat(uri) {
        const path = pathOf(uri);
        if (dirs.has(path)) {
          return { type: module.exports.FileType.Directory };
        }
        if (files.has(path)) {
                  return { type: module.exports.FileType.File, size: files.get(path).length };
                }
        throw new Error(`ENOENT: ${path}`);
      },
      async createDirectory(uri) {
        ensureDirs(pathOf(uri));
      },
      async readDirectory(uri) {
        const path = pathOf(uri).endsWith('/')
          ? pathOf(uri)
          : `${pathOf(uri)}/`;
        const entries = [];
        for (const filePath of files.keys()) {
          if (filePath.startsWith(path) && !filePath.slice(path.length).includes('/')) {
            entries.push([filePath.slice(path.length), module.exports.FileType.File]);
          }
        }
        for (const dir of dirs) {
          if (
            dir.startsWith(path) &&
            dir !== path &&
            !dir.slice(path.length).includes('/')
          ) {
            entries.push([dir.slice(path.length), module.exports.FileType.Directory]);
          }
        }
        return entries;
      },
      async writeFile(uri, content) {
        const path = pathOf(uri);
        ensureDirs(path.substring(0, path.lastIndexOf('/')));
        files.set(path, Buffer.from(content));
      },
      async readFile(uri) {
        const path = pathOf(uri);
        if (!files.has(path)) {
          throw new Error(`ENOENT: ${path}`);
        }
        return files.get(path);
      },
    },
  },
  commands: {
    executeCommand: async (command, uri) => {
      opened.push({ command, uri });
    },
  },
  window: {
    activeTextEditor: null,
    showInformationMessage() {},
    showWarningMessage() {},
    showErrorMessage() {},
  },
  ThemeColor: class ThemeColor {
      constructor(id) {
        this.id = id;
      }
    },
    __files: files,
      __dirs: dirs,
      __opened: opened,
    };