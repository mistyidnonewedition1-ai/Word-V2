/** Historique Annuler / Rétablir (max 200 étapes, y compris objets riches). */

export class UndoStack {
  constructor(limit = 200) {
    this.limit = limit;
    this.stack = [];
    this.index = -1;
    this.suppress = false;
  }

  snapshot(html, caret = null) {
    if (this.suppress) return;
    const cur = this.stack[this.index];
    if (cur && cur.html === html) return;
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push({ html, caret });
    if (this.stack.length > this.limit) {
      this.stack.shift();
    } else {
      this.index++;
    }
  }

  canUndo() {
    return this.index > 0;
  }

  canRedo() {
    return this.index >= 0 && this.index < this.stack.length - 1;
  }

  undo() {
    if (!this.canUndo()) return null;
    this.index--;
    return this.stack[this.index];
  }

  redo() {
    if (!this.canRedo()) return null;
    this.index++;
    return this.stack[this.index];
  }

  clear() {
    this.stack = [];
    this.index = -1;
  }
}
