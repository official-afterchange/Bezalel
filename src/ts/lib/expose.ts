// Rend les modules partagés disponibles aux scripts de l'interface (chargés en scripts classiques).
// Chargé en premier (type="module") : les scripts "defer" suivants s'exécutent après lui.
import * as color from './color.ts'
import * as layers from './layers.ts'
import * as pixels from './pixels.ts'
import * as skinLayout from './skin-layout.ts'

window.BezalelColorLib = color
window.BezalelLayers = layers
window.BezalelPixels = pixels
window.BezalelSkinLayout = skinLayout
