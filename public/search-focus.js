export function installSearchFocus(documentRef = globalThis.document) {
  if (!documentRef) return
  documentRef.addEventListener('input', (event) => {
    const input = event.target
    if (!input || input.id !== 'filter-search') return
    const start = input.selectionStart
    const end = input.selectionEnd

    // app.js re-renders the task view on each search keystroke. Restore focus
    // to the replacement search input after that synchronous render completes.
    queueMicrotask(() => {
      const replacement = documentRef.getElementById('filter-search')
      if (!replacement) return
      replacement.focus({ preventScroll: true })
      if (typeof start === 'number' && typeof replacement.setSelectionRange === 'function') {
        replacement.setSelectionRange(start, typeof end === 'number' ? end : start)
      }
    })
  })
}

if (typeof document !== 'undefined') installSearchFocus(document)
