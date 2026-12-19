// Statisk registrering av paritetsscenarierna. Ingen dynamisk import, så en
// trasig scenario-fil syns direkt i stället för att tyst hoppas över.

import { scenarier as gemensam } from './gemensam.mjs'
import { scenarier as skrivbord } from './skrivbord.mjs'
import { scenarier as dokument } from './dokument.mjs'
import { scenarier as ark } from './ark.mjs'
import { scenarier as presentation } from './presentation.mjs'
import { scenarier as drive } from './drive.mjs'
import { scenarier as kontakter } from './kontakter.mjs'
import { scenarier as uppgifter } from './uppgifter.mjs'
import { scenarier as kalender } from './kalender.mjs'
import { scenarier as mail } from './mail.mjs'
import { scenarier as meet } from './meet.mjs'

export const scenarier = [
  ...gemensam,
  ...skrivbord,
  ...dokument,
  ...ark,
  ...presentation,
  ...drive,
  ...kontakter,
  ...uppgifter,
  ...kalender,
  ...mail,
  ...meet,
]
