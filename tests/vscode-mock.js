module.exports = {
  EventEmitter: class EventEmitter {
    fire() {}
    dispose() {}
    event() {
      return { dispose() {} };
    }
  },
  workspace: {
    workspaceFolders: [],
    getConfiguration() {
      return { get: (_key, fallback) => fallback };
    },
    asRelativePath(uri) {
      return String(uri);
    },
  },
  window: {
    showInformationMessage() {},
    showWarningMessage() {},
    showErrorMessage() {},
  },
  ThemeColor: class ThemeColor {
    constructor(id) {
      this.id = id;
    }
  },
};
