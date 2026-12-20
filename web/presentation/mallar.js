// Mallarna blir vanliga bilder med redigerbar text och talaranteckningar.
import { tomtElement } from './modell.js'

export const mallar = [
  {
    namn: 'Lägesrapport', accent: '#145c57', bakgrund: '#edf7f4',
    bilder: [
      ['Lägesrapport', 'Projekt och datum', 'Vad har ändrats sedan sist?'],
      ['Resultat', 'Vårt viktigaste framsteg', 'Visa ett konkret exempel.'],
      ['Hinder', 'Det här behöver vi lösa', 'Beskriv konsekvensen om hindret kvarstår.'],
      ['Nästa steg', 'Ansvarig och tidplan', 'Bekräfta vem som gör vad och när.'],
    ],
  },
  {
    namn: 'Beslutsmöte', accent: '#743c27', bakgrund: '#fff5e8',
    bilder: [
      ['Beslutsmöte', 'Frågan vi ska avgöra', 'Vilka behöver vara med och besluta?'],
      ['Alternativ', 'Fördelar och nackdelar', 'Jämför kostnad, tid och nytta.'],
      ['Förslag', 'Vår rekommendation', 'Förklara den viktigaste avvägningen.'],
      ['Beslut', 'Uppföljning och ansvar', 'Läs upp beslutet innan ni avslutar.'],
    ],
  },
  {
    namn: 'Lektion', accent: '#40397e', bakgrund: '#f4f2ff',
    bilder: [
      ['Dagens ämne', 'Det här ska du lära dig', 'Knyt an till en tidigare lektion.'],
      ['Exempel', 'Så här fungerar det', 'Visa ett steg i taget.'],
      ['Övning', 'Prova själv eller i par', 'Hur lång tid har gruppen?'],
      ['Sammanfattning', 'Tre saker att ta med', 'Be deltagarna sammanfatta med egna ord.'],
    ],
  },
]

export function skapaFrånMall(mall, { bredd, hojd }) {
  const bas = Math.min(bredd, hojd * 1.5)
  function textruta(text, y, storlek, farg, fet = false) {
    return tomtElement('text', {
      x: bredd * 0.08, y: hojd * y, bredd: bredd * 0.84, hojd: hojd * 0.22,
      runs: [{ text, farg, fet, storlek: Math.round(bas * storlek) }],
    })
  }
  return {
    titel: mall.namn,
    tema: { farger: { accent: mall.accent } },
    slides: mall.bilder.map(([rubrik, innehåll, anteckningar], i) => ({
      anteckningar,
      bakgrund: i === 0 ? mall.accent : mall.bakgrund,
      bakgrundAnpassad: true,
      element: [
        textruta(rubrik, 0.31, 0.06, i === 0 ? '#ffffff' : mall.accent, true),
        textruta(innehåll, 0.56, 0.032, i === 0 ? mall.bakgrund : '#202124'),
      ],
    })),
  }
}
