import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { polyfill } from 'mobile-drag-drop'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// app instalável: registra o service worker quando o app é aberto por um endereço (http/https), não por arquivo local
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
}

// arrastar e soltar em telas de toque (tablets): segure o bloco por um instante e arraste
// (procura o elemento arrastável a partir do alvo do toque: com holdToDrag, o composedPath() do evento já vem vazio)
const arrastavel = (e: TouchEvent) => {
  let el = e.target as HTMLElement | null
  while (el && el !== document.body) { if (el.draggable) return el; el = el.parentElement }
  return undefined
}
if (polyfill({ holdToDrag: 250, tryFindDraggableTarget: arrastavel })) {
  window.addEventListener('touchmove', () => {}, { passive: false })
}
