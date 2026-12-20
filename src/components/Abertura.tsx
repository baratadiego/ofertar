import marca from '../assets/marca.svg'
import { Icone } from './Icones'

export interface ResumoAbertura { titulo: string; sub: string; turmas: number; componentes: number; conflitos: number; fora: number }

// prévia fictícia do curso de exemplo, com os três pontos que o app confere
const DIAS = ['2ª feira', '3ª feira', '4ª feira', '5ª feira', '6ª feira', 'Sáb']
const HORAS = ['07:30', '08:20', '09:10', '10:20', '11:10', '12:00']
type Bloco = { d: number; h: number; n: number; nome: string; doc: string; tipo?: 'choque' | 'adef'; marca?: number }
const BLOCOS: Bloco[] = [
  { d: 0, h: 0, n: 2, nome: 'Biologia Celular × Leitura e Produção', doc: 'Choque · 2', tipo: 'choque', marca: 1 },
  { d: 1, h: 0, n: 3, nome: 'Química Geral', doc: 'Profa. Marta' },
  { d: 2, h: 0, n: 3, nome: 'Matemática Aplicada', doc: 'Docente a definir', tipo: 'adef', marca: 2 },
  { d: 3, h: 1, n: 2, nome: 'Leitura e Produção', doc: 'Profa. Ana Paula' },
  { d: 0, h: 3, n: 2, nome: 'Biologia Celular', doc: 'Profa. Carla' },
  { d: 4, h: 3, n: 2, nome: 'Química Geral', doc: 'Profa. Marta' },
]

function Previa() {
  return (
    <div className="ab-previa" aria-hidden="true">
      <div className="ab-janela">
        <div className="ab-barra"><i /><i /><i /><span>Curso de exemplo · Turma 2027 Bacharelado · manhã</span></div>
        <div className="ab-grade">
          <span />{DIAS.map(d => <span key={d} className="ab-dia">{d}</span>)}
          {HORAS.map((h, hi) => [<span key={h} className="ab-hora">{h}</span>, ...DIAS.map((_, di) => <i key={di} style={{ gridRow: hi + 2, gridColumn: di + 2 }} />)])}
          {BLOCOS.map((b, i) => (
            <div key={i} className={`ab-bloco ${b.tipo ?? ''}`} style={{ gridRow: `${b.h + 2} / span ${b.n}`, gridColumn: b.d + 2 }}>
              {b.tipo === 'choque' ? <><em>{b.doc}</em><b>{b.nome}</b></> : <><b>{b.nome}</b><small>{b.doc}</small></>}
              {b.marca && <span className="ab-num">{b.marca}</span>}
            </div>
          ))}
        </div>
        <div className="ab-carga">
          <b>Carga docente</b><span className="ab-min">mínimo 120h</span>
          {[['Profa. Carla', [['#D9631E', 30], ['#D9631E', 30]], '120h', ''], ['Profa. Juliana', [['#7B4FC9', 30], ['#1F8A6A', 22]], '105h', 'warn'], ['Profa. Helena', [['af', 22], ['af', 22], ['af', 22], ['af', 22]], 'afastada', 'err']].map(([n, segs, t, cls]) => (
            <div key={n as string} className="ab-lin">
              <span>{n as string}</span>
              <div className="ab-trilho">{(segs as [string, number][]).map(([cor, w], j) => <i key={j} className={cor === 'af' ? 'af' : ''} style={{ width: `${w}%`, background: cor === 'af' ? undefined : cor }} />)}<em /></div>
              <b className={cls as string}>{t as string}</b>
              {cls === 'warn' ? <span className="ab-num">3</span> : <span />}
            </div>
          ))}
        </div>
        <div className="ab-docs"><b>Documentos</b>{[['Oferta discentes', '.docx'], ['Departamento', '.pdf'], ['Memorando', '.docx'], ['Carga horária', '.csv']].map(([n, e]) => <span key={n}>{n}<small>{e}</small></span>)}</div>
      </div>
      <ol className="ab-legenda">
        <li><span className="ab-num">1</span>Choque de horário apontado assim que acontece</li>
        <li><span className="ab-num">2</span>Componentes sem docente viram um memorando</li>
        <li><span className="ab-num">3</span>Carga de cada docente contra o mínimo</li>
      </ol>
    </div>
  )
}

export function BoasVindas({ resumo, onContinuar, onAbrir, onExemplo, onExemploModular, onBranco, escuro, alternarTema, instalar }: {
  resumo: ResumoAbertura | null; onContinuar: () => void; onAbrir: () => void; onExemplo: () => void; onExemploModular: () => void; onBranco: () => void
  escuro: boolean; alternarTema: () => void; instalar?: () => void
}) {
  return (
    <div className="abertura">
      <div className="ab-topo">
        {instalar && <button className="btn sm" onClick={instalar}><Icone nome="instalar" />Instalar no computador</button>}
        <button className="btn ico tema-btn" onClick={alternarTema} title={escuro ? 'Usar tema claro' : 'Usar tema escuro'} aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'}>
          {escuro
            ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}
        </button>
      </div>
      <div className="ab-col">
        <div className="ab-logo"><img src={marca} alt="" /><span>Ofer<b>tar</b></span></div>
        <h1>Organize a oferta de disciplinas do curso num lugar só</h1>
        <p className="ab-lead">Monte a grade de cada turma, distribua a carga docente e deixe o app apontar choques de horário, componentes sem docente e obrigatórias que ficaram de fora. Os documentos saem prontos em Word e PDF.</p>
        {resumo && (
          <div className="ab-continuar">
            <div className="ab-cont-topo">
              <div><small>Continuar de onde parou</small><b>{resumo.titulo}</b><span>{resumo.sub}</span></div>
              <button className="btn pri" onClick={onContinuar}>Continuar →</button>
            </div>
            <div className="ab-stats">
              <div><b>{resumo.turmas}</b><span>turmas</span></div>
              <div><b>{resumo.componentes}</b><span>componentes</span></div>
              <div className={resumo.conflitos ? 'err' : ''}><b>{resumo.conflitos}</b><span>conflito{resumo.conflitos === 1 ? '' : 's'}</span></div>
              <div className={resumo.fora ? 'warn' : 'ok'}><b>{resumo.fora}</b><span>{resumo.fora ? 'fora do arquivo' : 'tudo no arquivo'}</span></div>
            </div>
          </div>
        )}
        <div className="ab-opcoes">
          <button className="ab-op" onClick={onAbrir}><i><Icone nome="pasta" /></i><b>Abrir arquivo .json</b><span>Um projeto salvo antes, por exemplo na pasta da secretaria.</span></button>
          <button className="ab-op" onClick={onExemplo}><i><Icone nome="grade" /></i><b>Ver o curso de exemplo</b><span>O curso fictício da prévia ao lado, com a oferta montada.</span></button>
          <button className="ab-op" onClick={onBranco}><i><Icone nome="mais" /></i><b>Começar curso novo</b><span>Assistente em 6 passos: curso, horários, matrizes, turmas, docentes.</span></button>
        </div>
        <p className="ab-modular">Curso em módulos, como Medicina? <button className="lnk" onClick={onExemploModular}>Ver o exemplo modular</button></p>
        {resumo && <p className="ab-aviso">Abrir o exemplo ou um curso novo substitui o projeto deste navegador: salve o .json antes.</p>}
        <p className="ab-priv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12l2 2 4-4" /></svg>Os dados ficam neste navegador e no arquivo que você salvar. Nada vai para servidores.</p>
      </div>
      <Previa />
      <footer className="ab-rodape">Ofertar · desenvolvido no Laboratório Multidisciplinar de Ensino (LAMEN) da Universidade Federal do Amapá · Francisco Diego Barros Barata · software livre (licença MIT) · <a href="https://doi.org/10.5281/zenodo.23567683" target="_blank" rel="noreferrer">DOI 10.5281/zenodo.23567683</a> · <a href="https://github.com/baratadiego/ofertar" target="_blank" rel="noreferrer">código e manual</a></footer>
    </div>
  )
}
