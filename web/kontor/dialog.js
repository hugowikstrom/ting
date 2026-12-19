// Tunn hjälp runt <dialog>. Att öppna och stänga är två rader, men de två
// raderna ska se likadana ut i dokument, presentationer och Drive.

export function öppnaDialog(dialog) {
  if (!dialog || dialog.open) return
  dialog.showModal()
}

export function stängDialog(dialog) {
  if (dialog?.open) dialog.close()
}

export function kopplaDialogStängning(dialog, valjare = '[data-stang]') {
  if (!dialog) return
  for (const knapp of dialog.querySelectorAll(valjare)) {
    knapp.addEventListener('click', () => stängDialog(dialog))
  }
}
