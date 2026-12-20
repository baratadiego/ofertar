import { useEffect, type ReactNode } from 'react'

export function Modal({ titulo, onClose, children, rodape, largura, extra }: { titulo: string; onClose: () => void; children: ReactNode; rodape?: ReactNode; largura?: number; extra?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="veu" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo} style={largura ? { width: `min(${largura}px, 100%)` } : undefined}>
        <header><div className="modal-tit"><h3>{titulo}</h3>{extra}</div><button className="btn ghost sm" onClick={onClose} aria-label="Fechar">✕</button></header>
        <div className="corpo">{children}</div>
        {rodape && <footer>{rodape}</footer>}
      </div>
    </div>
  )
}

export function Campo({ rotulo, children, style }: { rotulo: string; children: ReactNode; style?: React.CSSProperties }) {
  return <label className="campo" style={style}><span>{rotulo}</span>{children}</label>
}

export function Pill({ tipo, children }: { tipo: 'ok' | 'warn' | 'err' | 'mute'; children: ReactNode }) {
  return <span className={`pill ${tipo}`}>{children}</span>
}

export function Vazio({ titulo, texto, acao }: { titulo: string; texto: string; acao?: React.ReactNode }) {
  return (
    <div className="estado-vazio">
      <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="9" width="36" height="30" rx="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M6 18h36M18 9v30M30 9v30" stroke="currentColor" strokeWidth="2" opacity=".5" /></svg>
      <b>{titulo}</b>
      <p>{texto}</p>
      {acao}
    </div>
  )
}
