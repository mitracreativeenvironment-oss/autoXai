import * as vscode from 'vscode';
import type { EditorSelectionContext } from '../shared/chat';

export function getActiveEditorContext(): EditorSelectionContext | null {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return null;
  }
  const doc = editor.document;
  const fileName = vscode.workspace.asRelativePath(doc.uri, false);
  const selectionText = editor.selection.isEmpty ? undefined : doc.getText(editor.selection);
  return {
    fileName,
    languageId: doc.languageId,
    selectionText,
    hasSelection: Boolean(selectionText && selectionText.length > 0),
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
