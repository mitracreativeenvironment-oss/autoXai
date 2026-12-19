import * as vscode from 'vscode';
import { sanitizeMemoryText } from '../memory/privacy';
import type { EditorSelectionContext } from '../shared/chat';
import { isSensitiveFilePath } from './fileMentions';

const MAX_ACTIVE_FILE_CHARS = 12_000;

export function getActiveEditorContext(options?: {
  includeFullFileIfNoSelection?: boolean;
}): EditorSelectionContext | null {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return null;
  }
  const doc = editor.document;
  const fileName = vscode.workspace.asRelativePath(doc.uri, false).replace(/\\/g, '/');

  if (isSensitiveFilePath(fileName)) {
    return {
      fileName,
      languageId: doc.languageId,
      selectionText: undefined,
      hasSelection: false,
      isSensitive: true,
    };
  }

  if (!editor.selection.isEmpty) {
    const selectionText = sanitizeMemoryText(doc.getText(editor.selection));
    return {
      fileName,
      languageId: doc.languageId,
      selectionText,
      hasSelection: selectionText.length > 0,
      isSensitive: false,
    };
  }

  if (options?.includeFullFileIfNoSelection) {
    const fullText = doc.getText();
    const trimmed =
      fullText.length > MAX_ACTIVE_FILE_CHARS
        ? `${fullText.slice(0, MAX_ACTIVE_FILE_CHARS)}\n... [dipotong di ${MAX_ACTIVE_FILE_CHARS} karakter]`
        : fullText;
    return {
      fileName,
      languageId: doc.languageId,
      selectionText: sanitizeMemoryText(trimmed),
      hasSelection: false,
      isSensitive: false,
    };
  }

  return {
    fileName,
    languageId: doc.languageId,
    selectionText: undefined,
    hasSelection: false,
    isSensitive: false,
  };
}

export async function insertCodeAtCursor(code: string): Promise<boolean> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage(
      'autoXai: Buka file di editor terlebih dahulu untuk menyisipkan kode.',
    );
    return false;
  }
  return editor.edit((builder) => {
    builder.insert(editor.selection.active, code);
  });
}

export async function replaceActiveSelection(code: string): Promise<boolean> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage(
      'autoXai: Buka file di editor terlebih dahulu untuk mengganti seleksi kode.',
    );
    return false;
  }
  if (editor.selection.isEmpty) {
    void vscode.window.showWarningMessage(
      'autoXai: Pilih/blok teks di editor terlebih dahulu sebelum memakai Replace.',
    );
    return false;
  }

  const fileName = vscode.workspace.asRelativePath(editor.document.uri, false);
  const confirm = await vscode.window.showWarningMessage(
    `Ganti seleksi kode saat ini di "${fileName}" dengan blok kode dari autoXai?`,
    { modal: true },
    'Ganti',
  );
  if (confirm !== 'Ganti') {
    return false;
  }

  return editor.edit((builder) => {
    builder.replace(editor.selection, code);
  });
}
