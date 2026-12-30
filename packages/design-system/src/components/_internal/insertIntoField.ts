/**
 * Replaces `from`..`to` the way typing does: it fires `input`, which runs
 * React's `onChange`, and Undo takes it back. `execCommand` is deprecated but
 * the only way into the browser's undo stack; without it the text still goes in.
 */
export function insertIntoField(
  field: HTMLTextAreaElement,
  from: number,
  to: number,
  text: string,
) {
  field.focus(); // execCommand edits the focused element
  field.setSelectionRange(from, to);
  if (document.execCommand?.('insertText', false, text)) return;
  field.setRangeText(text, from, to, 'end');
  field.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }),
  );
}
