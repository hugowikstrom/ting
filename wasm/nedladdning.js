// Chrome kan gå direkt till nätet för länkar med download. Hämta via
// Service Worker först, så att även nedladdningar fungerar helt offline.
;(() => {
  const api = new URL('api/', document.currentScript.src).href
  document.addEventListener('click', async händelse => {
    const länk = händelse.target.closest('a[download]')
    if (!länk?.href.startsWith(api)) return
    händelse.preventDefault()
    try {
      const svar = await fetch(länk.href)
      if (!svar.ok) throw Error()
      const huvud = svar.headers.get('Content-Disposition')
      const filnamn = huvud?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
      const fil = document.createElement('a')
      fil.download = länk.download || (filnamn ? decodeURIComponent(filnamn) : 'kalender.ics')
      fil.href = URL.createObjectURL(await svar.blob())
      fil.click()
      setTimeout(() => URL.revokeObjectURL(fil.href), 60000)
    } catch {
      alert('Det gick inte att ladda ner filen.')
    }
  }, true)
})()
