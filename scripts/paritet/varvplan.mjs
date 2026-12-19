// Varvplanen styr vilka scenarier som körs i varje varv. Den är en
// startordning, inte ett kontrakt: nya fynd kan flytta fokus, men varvet
// avgör alltid vilka taggar som är i spel.

export const VARVPLAN = {
  0: {
    titel: 'Förberedelse: harness, backlog och baslinje',
    taggar: ['smoke'],
    gate: ['npm test'],
  },
  1: {
    titel: 'Datasäkerhet och sparning',
    taggar: ['smoke', 'dataforlust'],
    gate: ['npm test', 'npm run e2e:dokument', 'npm run e2e', 'npm run e2e:presentation'],
  },
  2: {
    titel: 'Spara- och exportlivscykel',
    taggar: ['smoke', 'export', 'dataforlust'],
    gate: ['npm test', 'npm run e2e:dokument', 'npm run e2e:presentation', 'npm run e2e:drive'],
  },
  3: {
    titel: 'Visuell riktning, pass 1',
    taggar: ['smoke', 'visuell'],
    gate: ['npm run kontroll'],
  },
  4: {
    titel: 'Skrivarens redigeringskorrekthet',
    taggar: ['smoke', 'dokument'],
    gate: ['npm test', 'npm run e2e:dokument'],
  },
  5: {
    titel: 'Presentationernas redigeringskorrekthet',
    taggar: ['smoke', 'presentation'],
    gate: ['npm test', 'npm run e2e:presentation'],
  },
  6: {
    titel: 'Kalkylarkets formler och referenser',
    taggar: ['smoke', 'ark'],
    gate: ['npm test', 'npm run e2e', 'npm run e2e:funktioner'],
  },
  7: {
    titel: 'PPTX-import och -export, första halvan',
    taggar: ['smoke', 'pptx'],
    gate: ['npm test', 'npm run jamfor:pptx-libreoffice'],
  },
  8: {
    titel: 'DOCX- och XLSX-fidelity samt PPTX-export',
    taggar: ['smoke', 'fidelity'],
    gate: ['npm test', 'npm run jamfor:docx-libreoffice', 'npm run jamfor:pecka'],
  },
  9: {
    titel: 'Skrivarens funktionsgap',
    taggar: ['smoke', 'dokument', 'funktion'],
    gate: ['npm test', 'npm run e2e:dokument'],
  },
  10: {
    titel: 'Kalkylarkets funktionsgap',
    taggar: ['smoke', 'ark', 'funktion'],
    gate: ['npm test', 'npm run e2e', 'npm run e2e:funktioner', 'npm run e2e:mus'],
  },
  11: {
    titel: 'Presentationernas funktionsgap',
    taggar: ['smoke', 'presentation', 'funktion'],
    gate: ['npm test', 'npm run e2e:presentation'],
  },
  12: {
    titel: 'Drive och startvy',
    taggar: ['smoke', 'drive', 'funktion'],
    gate: ['npm test', 'npm run e2e:drive'],
  },
  13: {
    titel: 'Layout, utskrift och visuell pass 2',
    taggar: ['smoke', 'layout', 'dokument', 'ark', 'presentation'],
    gate: ['npm test', 'npm run e2e:dokument', 'npm run e2e:presentation'],
  },
  14: {
    titel: 'Regression, korpus, SSIM och prestanda',
    taggar: ['alla'],
    gate: ['npm run kontroll', 'npm run kontroll:full'],
  },
  15: {
    titel: 'Polish och slutlig revision',
    taggar: ['alla'],
    gate: ['npm run kontroll', 'npm run kontroll:full'],
  },
  16: {
    titel: 'Katalog, uppgifter och kalender',
    taggar: ['smoke', 'kontakter', 'uppgifter', 'kalender', 'funktion'],
    gate: ['npm test', 'npm run e2e:kontakter', 'npm run e2e:uppgifter', 'npm run e2e:kalender'],
  },
  17: {
    titel: 'Mail och Meet',
    taggar: ['smoke', 'mail', 'meet', 'funktion'],
    gate: ['npm test', 'npm run e2e:mail', 'npm run e2e:meet'],
  },
  18: {
    titel: 'Inloggning, polish och demokopia',
    taggar: ['alla'],
    gate: ['npm run kontroll', 'npm run paritet -- --all --krav'],
  },
  19: {
    titel: 'Slutlig revision av hela arbetsytan',
    taggar: ['alla'],
    gate: ['npm run kontroll', 'npm run paritet -- --all --krav'],
  },
}

export function valjScenarier(scenarier, { varv = 0, app = null, scenario = null, smoke = false, all = false }) {
  const plan = VARVPLAN[varv] ?? VARVPLAN[0]
  return scenarier.filter((s) => {
    if (app && s.app !== app) return false
    if (scenario && !s.id.includes(scenario)) return false
    if (smoke && !s.taggar.includes('smoke')) return false
    if (all) return true
    if (plan.taggar.includes('alla')) return true
    return s.taggar.some((tagg) => plan.taggar.includes(tagg))
  })
}
