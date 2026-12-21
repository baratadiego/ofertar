import { useRef, useState } from 'react'
import type { Avisar, ComponenteMatriz, Matriz, Projeto, Semestre } from '../lib/types'
import { corTurma, criarSemestre, habil, novaTurma as criarTurma, PALETA_TURMAS, periodoDaTurma, podeReaproveitar, rotuloParaAnoPeriodo, rotuloTurma, uid } from '../lib/model'
import { baixar } from '../lib/storage'
import { ehPdf, lerMatrizSigaaPdf, type MatrizSigaa } from '../lib/sigaa'
import { Campo, Modal } from './ui'
import { Icone } from './Icones'
import { duasEntradas, idTurma, modular, ordemTurmas, periodoNoSemestre } from '../lib/modular'
import { aplicarFormato, formatoDe, FormatoModal, resumoFormato, turmasQueFaltam } from './Formato'

type Mudar = (fn: (p: Projeto) => void) => void
type MudarSem = (fn: (s: Semestre, p: Projeto) => void) => void

const MODELO_CSV = [
  'nivel;codigo;nome;ch;natureza',
  '1;ABC0101;Introdução ao Curso;60;obrigatoria',
  '1;ABC0102;Fundamentos de Matemática;75;obrigatoria',
  '2;ABC0201;Estatística;60;obrigatoria',
  '3;ABC0301;Atividade Curricular de Extensão – ACE I;90;obrigatoria',
  '0;ABC0901;Tópicos Especiais;60;optativa',
].join('\r\n') + '\r\n'
export const baixarModelo = () => baixar(new Blob(['\ufeff' + MODELO_CSV], { type: 'text/csv' }), 'modelo-matriz.csv')

/** Lê o arquivo em UTF-8; se vier do Excel em ANSI (Windows-1252), decodifica nesse padrão para não estragar os acentos */
export async function lerTexto(f: File) {
  const buf = await f.arrayBuffer()
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('windows-1252').decode(buf) }
}

export function lerCSVMatriz(txt: string): ComponenteMatriz[] {
  const linhas = txt.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim())
  if (!linhas.length) return []
  const sep = linhas[0].includes(';') ? ';' : linhas[0].includes('\t') ? '\t' : ','
  const cab = linhas[0].toLowerCase().split(sep).map(x => x.trim())
  const temCab = cab.includes('codigo') || cab.includes('código')
  const idx = (n: string[], def: number) => { const i = cab.findIndex(x => n.includes(x)); return temCab && i >= 0 ? i : def }
  const iN = idx(['nivel', 'nível'], 0), iC = idx(['codigo', 'código'], 1), iNm = idx(['nome', 'componente'], 2), iCh = idx(['ch', 'carga horária', 'carga'], 3), iNat = idx(['natureza', 'tipo'], 4)
  return linhas.slice(temCab ? 1 : 0).map(l => {
    const c = l.split(sep).map(x => x.trim().replace(/^"|"$/g, ''))
    const nivel = parseInt(c[iN]) || 0
    const nat = (c[iNat] || '').toLowerCase()
    return { nivel, codigo: (c[iC] || '').toUpperCase(), nome: c[iNm] || '', ch: parseInt(c[iCh]) || 0, natureza: nat.startsWith('opt') || nivel === 0 ? 'optativa' : 'obrigatoria' } as ComponenteMatriz
  }).filter(x => x.codigo && x.nome)
}

/** Lê a matriz de um .csv (modelo do app) ou do PDF da estrutura curricular do Sigaa */
export async function lerArquivoMatriz(f: File): Promise<{ componentes: ComponenteMatriz[]; sigaa?: MatrizSigaa; ignoradas: number }> {
  if (ehPdf(f)) {
    const sigaa = await lerMatrizSigaaPdf(f)
    return { componentes: sigaa.componentes, sigaa, ignoradas: 0 }
  }
  const txt = await lerTexto(f)
  const componentes = lerCSVMatriz(txt)
  return { componentes, ignoradas: Math.max(0, txt.split(/\r?\n/).filter(l => l.trim()).length - 1 - componentes.length) }
}

/** Aviso de conferência: a soma da CH lida bate com o total declarado no PDF? */
export function resumoImportacao(r: { componentes: ComponenteMatriz[]; sigaa?: MatrizSigaa; ignoradas: number }) {
  const n = r.componentes.length, obr = r.componentes.filter(x => x.natureza === 'obrigatoria').length
  let msg = `${n} componentes importados (${obr} obrigatórios, ${n - obr} optativos)`
  if (r.sigaa?.chTotal) {
    const soma = r.componentes.reduce((a, c) => a + c.ch, 0)
    msg += soma === r.sigaa.chTotal ? ` · CH confere com o Sigaa (${soma}h)` : ` · atenção: soma ${soma}h, o Sigaa declara ${r.sigaa.chTotal}h; confira a lista`
  }
  if (r.ignoradas) msg += ` · ${r.ignoradas} linha(s) ignorada(s) por falta de código ou nome`
  return msg
}

const minutos = (hm: string) => { const [h, m] = hm.split(':').map(Number); return (h || 0) * 60 + (m || 0) }
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/** Régua do dia: as aulas de cada turno numa linha do tempo; arraste as bordas para mudar início e fim */
function ReguaHorarios({ proj, sem, mudar }: { proj: Projeto; sem: Semestre; mudar: Mudar }) {
  const c = proj.config
  const ref = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState<{ ti: number; si: number } | null>(null)
  const [arr, setArr] = useState<{ ti: number; si: number; lado: 'ini' | 'fim'; min: number } | null>(null)
  const todos = c.turnos.flatMap(t => t.slots)
  const h0 = Math.max(0, Math.floor(Math.min(7 * 60, ...todos.map(s => minutos(s.inicio))) / 60))
  const h1 = Math.min(24, Math.ceil(Math.max(23 * 60, ...todos.map(s => minutos(s.fim))) / 60))
  const span = (h1 - h0) * 60
  const pos = (min: number) => `${((min - h0 * 60) / span) * 100}%`
  const valor = (ti: number, si: number, lado: 'ini' | 'fim') => {
    if (arr && arr.ti === ti && arr.si === si && arr.lado === lado) return arr.min
    const s = c.turnos[ti].slots[si]
    return minutos(lado === 'ini' ? s.inicio : s.fim)
  }
  const iniciar = (e: React.PointerEvent, ti: number, si: number, lado: 'ini' | 'fim') => {
    e.preventDefault(); e.stopPropagation()
    setSel({ ti, si })
    const r = ref.current!.getBoundingClientRect()
    const s0 = c.turnos[ti].slots[si]
    const calc = (x: number) => {
      let m = Math.round((((x - r.left) / r.width) * span + h0 * 60) / 5) * 5
      if (lado === 'ini') m = Math.min(m, minutos(s0.fim) - 10)
      else m = Math.max(m, minutos(s0.inicio) + 10)
      return Math.max(h0 * 60, Math.min(h1 * 60, m))
    }
    let ultimo = minutos(lado === 'ini' ? s0.inicio : s0.fim)
    const original = ultimo
    setArr({ ti, si, lado, min: ultimo })
    const mover = (ev: PointerEvent) => { ultimo = calc(ev.clientX); setArr({ ti, si, lado, min: ultimo }) }
    const soltar = () => {
      window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar)
      setArr(null)
      if (ultimo !== original) mudar(p => { const s = p.config.turnos[ti].slots[si]; if (lado === 'ini') s.inicio = hhmm(ultimo); else s.fim = hhmm(ultimo) })
    }
    window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar)
  }
  // turnos que se sobrepõem ao anterior (ex.: tarde até 18:50, noite desde 18:10) descem para a 2ª faixa
  const faixa: number[] = []
  c.turnos.forEach((tn, ti) => {
    const ini = tn.slots.length ? minutos(tn.slots[0].inicio) : Infinity
    const ant = ti > 0 ? c.turnos[ti - 1] : null
    const fimAnt = ant?.slots.length ? minutos(ant.slots[ant.slots.length - 1].fim) : -Infinity
    faixa[ti] = ini < fimAnt && faixa[ti - 1] === 0 ? 1 : 0
  })
  const duasFaixas = faixa.includes(1)
  const slotSel = sel && c.turnos[sel.ti]?.slots[sel.si]
  const usos = slotSel ? sem.aulas.filter(a => a.horarios.some(h => h.endsWith('-' + slotSel.id))) : []
  const ultimoDoTurno = sel ? sel.si === c.turnos[sel.ti].slots.length - 1 : false

  return (
    <section className="bloco cfg-horarios">
      <header><div><h3>Horários das aulas</h3><p className="muted">Arraste as bordas de uma aula na régua, ou clique nela e digite. Remover a última aula de um turno não apaga horários já marcados.</p></div></header>
      <div className="regua-dia">
        <div className={`rd-area ${duasFaixas ? 'duas' : ''}`} ref={ref}>
          {Array.from({ length: h1 - h0 + 1 }, (_, i) => <span key={i} className="rd-hora" style={{ left: pos((h0 + i) * 60) }}><i />{String(h0 + i).padStart(2, '0')}h</span>)}
          {c.turnos.map((tn, ti) => {
            const ini = tn.slots.length ? valor(ti, 0, 'ini') : null
            const fimUlt = tn.slots.length ? valor(ti, tn.slots.length - 1, 'fim') : null
            return (
              <div key={tn.id} className={faixa[ti] ? 'rd-f2' : undefined}>
                {ini !== null && <span className="rd-turno" style={{ left: pos(ini) }}>{tn.nome}</span>}
                {tn.slots.map((s, si) => {
                  const a = valor(ti, si, 'ini'), b = valor(ti, si, 'fim')
                  const on = sel?.ti === ti && sel?.si === si
                  return (
                    <div key={s.id} className={`rd-slot ${on ? 'sel' : ''}`} style={{ left: pos(a), width: `calc(${pos(b)} - ${pos(a)} - 2px)` }}
                      role="button" tabIndex={0} aria-label={`${s.id}, ${hhmm(a)} a ${hhmm(b)}`} aria-pressed={on}
                      onClick={() => setSel(on ? null : { ti, si })} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(on ? null : { ti, si }) } }}>
                      <i className="rd-borda ini" onPointerDown={e => iniciar(e, ti, si, 'ini')} title="Arraste para mudar o início" />
                      <span>{s.id}</span>
                      <i className="rd-borda fim" onPointerDown={e => iniciar(e, ti, si, 'fim')} title="Arraste para mudar o fim" />
                      {arr && arr.ti === ti && arr.si === si && <b className="rd-dica">{hhmm(arr.min)}</b>}
                    </div>
                  )
                })}
                <button className="rd-mais" style={{ left: `calc(${pos(fimUlt ?? h0 * 60 + 60)} + 4px)` }} title={`Adicionar aula no fim do turno ${tn.nome.toLowerCase()}`} aria-label={`Adicionar aula: ${tn.nome}`}
                  onClick={() => { mudar(p => { const t = p.config.turnos[ti]; const last = t.slots[t.slots.length - 1]; const ini2 = last ? minutos(last.fim) : h0 * 60; const dur = last ? minutos(last.fim) - minutos(last.inicio) : 50; t.slots.push({ id: `${t.id}${t.slots.length + 1}`, inicio: hhmm(ini2), fim: hhmm(Math.min(24 * 60 - 1, ini2 + dur)) }) }); setSel({ ti, si: tn.slots.length }) }}>+</button>
              </div>
            )
          })}
        </div>
      </div>
      {slotSel && sel ? (
        <div className="rd-editor">
          <b>{slotSel.id} · {c.turnos[sel.ti].nome}</b>
          <input className="inp mono" aria-label={`Início ${slotSel.id}`} value={slotSel.inicio} onChange={e => mudar(p => { p.config.turnos[sel.ti].slots[sel.si].inicio = e.target.value })} />
          <input className="inp mono" aria-label={`Fim ${slotSel.id}`} value={slotSel.fim} onChange={e => mudar(p => { p.config.turnos[sel.ti].slots[sel.si].fim = e.target.value })} />
          <span className="muted">{minutos(slotSel.fim) - minutos(slotSel.inicio)} min · {usos.length ? `usada por ${usos.length} componente${usos.length > 1 ? 's' : ''} (${usos.slice(0, 3).map(a => a.codigo).join(', ')}${usos.length > 3 ? '…' : ''})` : 'nenhum componente usa'}</span>
          {ultimoDoTurno
            ? <button className="lnk err" onClick={() => { mudar(p => { p.config.turnos[sel.ti].slots.pop() }); setSel(null) }}>Remover aula</button>
            : <span className="muted" title="Só a última aula de cada turno pode ser removida, para não trocar os horários já marcados">Só a última aula do turno pode ser removida</span>}
        </div>
      ) : <div className="rd-editor muted">Clique numa aula para editar o início e o fim.</div>}
    </section>
  )
}

export function ConfigView({ proj, sem, mudar, mudarSem, setSemId, avisar, abrir, salvarComo, salvarArquivo, sair }: {
  proj: Projeto; sem: Semestre; mudar: Mudar; mudarSem: MudarSem; setSemId: (id: string) => void; avisar: Avisar
  abrir: () => void; salvarComo: () => void; salvarArquivo?: () => void; sair: () => void
}) {
  const c = proj.config
  const [novoSem, setNovoSem] = useState(false)
  const [matrizEd, setMatrizEd] = useState<Matriz | null>(null)
  const [confExcluirSem, setConfExcluirSem] = useState(false)
  const [confSair, setConfSair] = useState(false)
  const [addTurma, setAddTurma] = useState(false)
  const [novaTurma, setNovaTurma] = useState<{ ingresso: number; entrada: 1 | 2; habilitacao: string }>({ ingresso: sem.ano, entrada: 1, habilitacao: c.habilitacoes[0]?.id ?? '' })
  const [formatoAberto, setFormatoAberto] = useState(false)
  const idNova = idTurma(novaTurma.ingresso, novaTurma.habilitacao, novaTurma.entrada)
  const perNova = periodoNoSemestre(sem.ano, sem.periodo, novaTurma.ingresso, novaTurma.entrada)
  const turmasUsando = (m: Matriz) => proj.semestres.some(s => s.turmas.some(t => t.habilitacao === m.habilitacao && t.ingresso >= m.ingressoDe && t.ingresso <= m.ingressoAte))
  const novaMatriz = () => setMatrizEd({ id: uid('m'), habilitacao: c.habilitacoes[0]?.id ?? '', nome: '', ingressoDe: sem.ano, ingressoAte: 9999, componentes: [] })
  const porAula = c.chPorAulaSemanal || 15
  const minimo = c.chMinimaEnsino ?? 120

  return (
    <div className="secao cfg-pag">
      <ReguaHorarios proj={proj} sem={sem} mudar={mudar} />
      <div className="cfg-cols">
        <section className="bloco cfg-card">
          <h3>Curso</h3>
          <div className="cfg-formato"><div><span>Formato do curso</span><b>{resumoFormato(formatoDe(c))}</b></div><button className="btn sm" onClick={() => setFormatoAberto(true)}>Mudar formato</button></div>
          <Campo rotulo="Instituição"><input className="inp" id="cfg-inst" value={c.instituicao} onChange={e => mudar(p => { p.config.instituicao = e.target.value })} /></Campo>
          <Campo rotulo="Departamento (cabeçalho dos documentos)"><input className="inp" id="cfg-unid" value={c.unidade ?? ''} placeholder="Ex.: Departamento de Ciências Exatas" onChange={e => mudar(p => { p.config.unidade = e.target.value })} /></Campo>
          <div className="linha">
            <Campo rotulo="Curso"><input className="inp" id="cfg-curso" value={c.curso} onChange={e => mudar(p => { p.config.curso = e.target.value })} /></Campo>
            <Campo rotulo="Sigla" style={{ flex: '0 0 90px' }}><input className="inp" id="cfg-sigla" value={c.sigla} onChange={e => mudar(p => { p.config.sigla = e.target.value })} /></Campo>
          </div>
          <div className="linha">
            <Campo rotulo="Semestres"><input className="inp num" id="cfg-niveis" type="number" min={1} max={14} value={c.niveis} onChange={e => mudar(p => { p.config.niveis = +e.target.value })} /></Campo>
            {!modular(c) && <Campo rotulo="h por aula semanal"><input className="inp num" id="cfg-chaula" type="number" min={1} value={c.chPorAulaSemanal} onChange={e => mudar(p => { p.config.chPorAulaSemanal = +e.target.value })} /></Campo>}
            <Campo rotulo="CH mínima de ensino"><input className="inp num" id="cfg-chmin" type="number" min={0} step={15} value={minimo} onChange={e => mudar(p => { p.config.chMinimaEnsino = +e.target.value })} /></Campo>
          </div>
          <small className="muted">{modular(c) ? `Cada aula conta 1h. No módulo, a CH é dividida pelas semanas dele; no componente de semestre todo, por ${c.semanasLetivas ?? 18} semanas. A redução PAID dispensa o mínimo.` : <>Com {porAula} h por aula semanal, 60h = {Math.round(60 / porAula)} h/a por semana e o mínimo de {minimo}h = {Math.round(minimo / porAula)} h/a. A redução PAID dispensa o mínimo.</>}</small>
          <div className="cfg-rot">Habilitações</div>
          {c.habilitacoes.map((h, i) => (
            <div className="cfg-hab" key={i}>
              <input className="inp hab-ab" aria-label={`Abreviação de ${h.nome}`} title="Abreviação" value={h.abrev} onChange={e => mudar(p => { p.config.habilitacoes[i].abrev = e.target.value })} />
              <div>
                <input className="inp hab-nome" aria-label="Nome da habilitação" value={h.nome} onChange={e => mudar(p => { p.config.habilitacoes[i].nome = e.target.value })} />
                <input className={`inp ${h.coordenador ? '' : 'warn'}`} aria-label={`Coordenador(a) de ${h.nome}`} placeholder={`Coordenador(a) da ${h.nome}`} value={h.coordenador ?? ''} onChange={e => mudar(p => { p.config.habilitacoes[i].coordenador = e.target.value })} />
              </div>
            </div>
          ))}
          {c.habilitacoes.filter(h => !h.coordenador).map(h => <div key={h.id} className="aviso-box">Sem coordenador da {h.nome}, o Quadro do Departamento sai com a assinatura em branco.</div>)}
          <button className="lnk" onClick={() => mudar(p => { const n = p.config.habilitacoes.length + 1; p.config.habilitacoes.push({ id: `H${n}`, nome: 'Nova habilitação', abrev: `H${n}` }) })}>+ Habilitação</button>
        </section>

        <section className="bloco cfg-card">
          <h3>Turmas de {sem.rotulo}</h3>
          <p className="muted">A cor vale para todas as turmas {duasEntradas(c) ? 'da mesma entrada' : 'do mesmo ano de ingresso'}.</p>
          <label className="cfg-sit"><span>Situação</span><select className="inp" value={sem.status} onChange={e => mudarSem(s => { s.status = e.target.value })}>
            {['Em elaboração', 'Prévia enviada', 'Aprovada pelo colegiado', 'Em andamento', 'Encerrada'].map(x => <option key={x}>{x}</option>)}
          </select></label>
          <div className="cfg-turmas">
            {sem.turmas.length === 0 && <p className="muted">Nenhuma turma. Adicione abaixo.</p>}
            {[...sem.turmas].sort(ordemTurmas).map(t => {
              const usada = sem.aulas.some(a => a.turmas.includes(t.id))
              return (
                <div key={t.id} className="cfg-turma">
                  <select className="cor-sel" aria-label={`Cor da turma ${t.id}`} title="Cor dos quadros das turmas deste ano de ingresso" value={corTurma(c, t).forte.toUpperCase()}
                    style={{ background: corTurma(c, t).forte }}
                    onChange={e => mudarSem(s => { s.turmas.filter(x => x.ingresso === t.ingresso && (x.entrada ?? 1) === (t.entrada ?? 1)).forEach(x => { x.cor = e.target.value }) })}>
                    {PALETA_TURMAS.map(([f]) => <option key={f} value={f} style={{ background: f, color: '#fff' }}>■ {f}</option>)}
                  </select>
                  <b>{rotuloTurma(c, sem, t, true)} · {periodoDaTurma(sem, t)}º</b>
                  <input className="inp" aria-label={`Observação da turma ${t.id}`} placeholder="Observação abaixo da grade" value={t.nota} onChange={e => mudarSem(s => { s.turmas.find(x => x.id === t.id)!.nota = e.target.value })} />
                  <button className="btn ghost sm" aria-label="Remover turma" disabled={usada} title={usada ? 'A turma tem componentes' : 'Remover turma'} onClick={() => mudarSem(s => { s.turmas = s.turmas.filter(x => x.id !== t.id) })}>✕</button>
                </div>
              )
            })}
          </div>
          {addTurma && (
            <div className="linha cfg-nova-turma">
              <Campo rotulo="Ano de ingresso" style={{ flex: '0 0 110px' }}><input className="inp num" type="number" value={novaTurma.ingresso} onChange={e => setNovaTurma({ ...novaTurma, ingresso: +e.target.value })} /></Campo>
              {duasEntradas(c) && <Campo rotulo="Entrada" style={{ flex: '0 0 90px' }}><select className="inp" value={novaTurma.entrada} onChange={e => setNovaTurma({ ...novaTurma, entrada: +e.target.value as 1 | 2 })}><option value={1}>1º sem.</option><option value={2}>2º sem.</option></select></Campo>}
              <Campo rotulo="Habilitação"><select className="inp" value={novaTurma.habilitacao} onChange={e => setNovaTurma({ ...novaTurma, habilitacao: e.target.value })}>{c.habilitacoes.map(h => <option key={h.id} value={h.id}>{h.nome}</option>)}</select></Campo>
              <button className="btn" disabled={perNova < 1 || sem.turmas.some(t => t.id === idNova)} title={perNova < 1 ? 'Ingresso posterior ao semestre' : `${perNova}º período em ${sem.rotulo}`} onClick={() => { mudarSem(s => { s.turmas.push(criarTurma(novaTurma.ingresso, novaTurma.habilitacao, novaTurma.entrada)) }); setAddTurma(false) }}>Adicionar</button>
            </div>
          )}
          <div className="cfg-bts">
            <button className="btn" aria-expanded={addTurma} onClick={() => setAddTurma(!addTurma)}><Icone nome="mais" />Turma</button>
            <button className="btn pri" onClick={() => setNovoSem(true)}><Icone nome="grade" />Novo semestre</button>
          </div>
          {proj.semestres.length > 1 && (confExcluirSem
            ? <div className="confirma-barra perigo"><span>Excluir {sem.rotulo} com {sem.aulas.length} componentes e {sem.versoes.length} versões? Dá para desfazer logo em seguida.</span><div><button className="btn sm danger" onClick={() => { const resto = proj.semestres.filter(s => s.id !== sem.id); mudar(p => { p.semestres = p.semestres.filter(s => s.id !== sem.id) }); setSemId(resto[resto.length - 1].id); setConfExcluirSem(false); avisar(`Semestre ${sem.rotulo} excluído. Use Desfazer (Ctrl+Z) se precisar.`) }}>Excluir</button><button className="btn sm" onClick={() => setConfExcluirSem(false)}>Não</button></div></div>
            : <button className="lnk err" onClick={() => setConfExcluirSem(true)}>Excluir o semestre {sem.rotulo}</button>)}
        </section>

        <div className="cfg-lado">
          <section className="bloco cfg-card">
            <div className="cfg-cab"><div><h3>Matrizes curriculares</h3><p className="muted">Escolhida pelo ano de ingresso da turma.</p></div><button className="btn sm pri" onClick={novaMatriz}>+ Matriz</button></div>
            {c.matrizes.length === 0 && <p className="muted">Nenhuma matriz cadastrada.</p>}
            {c.matrizes.map(m => (
              <div key={m.id} className="lado-item">
                <div><b>{m.nome || 'Sem nome'}</b><span className="muted">{habil(c, m.habilitacao).nome} · ingresso {m.ingressoDe}{m.ingressoAte >= 9999 ? ' em diante' : `–${m.ingressoAte}`} · {m.componentes.length} comp.</span></div>
                <button className="lnk" onClick={() => setMatrizEd(structuredClone(m))}>Editar</button>
              </div>
            ))}
            <div className="cfg-links"><button className="lnk" onClick={novaMatriz}>Importar do Sigaa ou de um .csv</button> · <button className="lnk" onClick={baixarModelo}>Baixar modelo</button></div>
          </section>
          <section className="bloco cfg-card">
            <h3>Dados neste navegador</h3>
            <p className="muted">Tudo é salvo aqui automaticamente. O .json é a cópia para levar a outro computador.</p>
            <div className="cfg-bts">
              <button className="btn" onClick={abrir}>Abrir outro arquivo…</button>
              <button className="btn" onClick={salvarComo}>Salvar como…</button>
            </div>
            {confSair
              ? <div className="confirma-barra perigo">
                  <span>Isto apaga os dados deste navegador. O arquivo .json salvo não é afetado.</span>
                  <div>{salvarArquivo && <button className="btn sm" onClick={salvarArquivo}>Salvar o .json antes</button>}<button className="btn sm danger" onClick={sair}>Apagar</button><button className="btn sm" onClick={() => setConfSair(false)}>Cancelar</button></div>
                </div>
              : <button className="btn perigo-btn" onClick={() => setConfSair(true)}><span>Fechar projeto e limpar este navegador</span><Icone nome="sair" /></button>}
          </section>
        </div>
      </div>

      <section className="bloco cfg-card">
        <h3>Quadro de ofertas para o Departamento</h3>
        <div className="grid2">
          <Campo rotulo="Cabeçalho (uma linha por linha)"><textarea className="inp" id="cfg-qd-cab" rows={5} value={c.quadroDepartamento?.cabecalho ?? ''} onChange={e => mudar(p => { p.config.quadroDepartamento = { cabecalho: e.target.value, orientacoes: p.config.quadroDepartamento?.orientacoes ?? '' } })} /></Campo>
          <Campo rotulo="Orientações impressas no fim (uma por linha; a numeração é automática)"><textarea className="inp" id="cfg-qd-ori" rows={5} value={c.quadroDepartamento?.orientacoes ?? ''} onChange={e => mudar(p => { p.config.quadroDepartamento = { cabecalho: p.config.quadroDepartamento?.cabecalho ?? '', orientacoes: e.target.value } })} /></Campo>
        </div>
        <small className="muted">Componentes de turma conjunta Lic. + Bach. aparecem uma vez, na habilitação cuja matriz tem o código.</small>
      </section>

      {formatoAberto && <FormatoModal proj={proj} sem={sem} onFechar={() => setFormatoAberto(false)} onSalvar={(e, incluir) => {
        mudar(p => { aplicarFormato(p.config, e); if (incluir) { const s = p.semestres.find(x => x.id === sem.id)!; s.turmas.push(...turmasQueFaltam(p.config, s)) } })
        setFormatoAberto(false); avisar(`Formato do curso: ${resumoFormato(e)}`)
      }} />}
      {novoSem && <NovoSemestre proj={proj} onFechar={() => setNovoSem(false)} onCriar={s => { mudar(p => { p.semestres.push(s); p.semestres.sort((a, b) => a.ano - b.ano || a.periodo - b.periodo) }); setSemId(s.id); setNovoSem(false); avisar(`Semestre ${s.rotulo} criado com ${s.turmas.length} turmas e ${s.aulas.length} componentes`) }} />}
      {matrizEd && <MatrizModal proj={proj} matriz={matrizEd} emUso={turmasUsando(matrizEd)} onFechar={() => setMatrizEd(null)} avisar={avisar}
        onSalvar={m => { mudar(p => { const i = p.config.matrizes.findIndex(x => x.id === m.id); if (i >= 0) p.config.matrizes[i] = m; else p.config.matrizes.push(m) }); setMatrizEd(null) }}
        onExcluir={id => { mudar(p => { p.config.matrizes = p.config.matrizes.filter(x => x.id !== id) }); setMatrizEd(null) }} />}
    </div>
  )
}

function NovoSemestre({ proj, onFechar, onCriar }: { proj: Projeto; onFechar: () => void; onCriar: (s: Semestre) => void }) {
  const ult = [...proj.semestres].sort((a, b) => b.ano - a.ano || b.periodo - a.periodo)[0]
  const sug = ult ? (ult.periodo === 1 ? `${ult.ano}.2` : `${ult.ano + 1}.1`) : `${new Date().getFullYear()}.1`
  const [rot, setRot] = useState(sug)
  const ap = rotuloParaAnoPeriodo(rot)
  const mesmoPeriodo = proj.semestres.filter(s => ap && podeReaproveitar(proj.config, s, ap) && s.ano * 2 + s.periodo < ap.ano * 2 + ap.periodo).sort((a, b) => b.ano - a.ano || b.periodo - a.periodo)
  const [base, setBase] = useState<string>('')
  const [op, setOp] = useState({ turmas: true, componentes: true, horarios: true })
  const existe = ap && proj.semestres.some(s => s.id === `${ap.ano}-${ap.periodo}`)
  const baseEf = base || (mesmoPeriodo[0]?.id ?? 'vazio')
  const baseSem = proj.semestres.find(s => s.id === baseEf)
  const previa = ap && !existe ? criarSemestre(proj, rot, baseEf === 'vazio' ? null : baseEf, op) : null
  const opcao = (k: keyof typeof op, tit: string, desc: string, off = false) => (
    <label className={`ns-op ${op[k] && !off ? 'on' : ''} ${off ? 'off' : ''}`}>
      <input type="checkbox" checked={op[k] && !off} disabled={off} onChange={e => setOp({ ...op, [k]: e.target.checked })} />
      <span><b>{tit}</b><small>{desc}</small></span>
    </label>
  )
  return (
    <Modal titulo="Novo semestre" onClose={onFechar} largura={600} rodape={<><span className="muted" style={{ fontSize: 13 }}>{previa ? `${previa.turmas.length} turmas · ${previa.aulas.length} componentes` : ''}</span><div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={onFechar}>Cancelar</button>
      <button className="btn pri" disabled={!ap || !!existe} onClick={() => onCriar(criarSemestre(proj, rot, baseEf === 'vazio' ? null : baseEf, op))}>Criar {ap ? `${ap.ano}.${ap.periodo}` : ''}</button></div></>}>
      <div className="linha">
        <Campo rotulo="Semestre (ano.período)" style={{ flex: '0 0 160px' }}><input className="inp" id="ns-rot" value={rot} onChange={e => setRot(e.target.value)} placeholder="2027.2" /></Campo>
        <Campo rotulo="Ponto de partida">
          <select className="inp" value={baseEf} onChange={e => setBase(e.target.value)}>
            {mesmoPeriodo.map(s => <option key={s.id} value={s.id}>Reaproveitar {s.rotulo}</option>)}
            <option value="vazio">Começar vazio</option>
          </select>
        </Campo>
      </div>
      {!ap && <small style={{ color: 'var(--err)' }}>Use o formato 2027.1 ou 2027.2.</small>}
      {existe && <small style={{ color: 'var(--err)' }}>Esse semestre já existe.</small>}
      {baseSem ? <>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>As turmas avançam de período: cada componente de {baseSem.rotulo} vai para a turma que estará no mesmo período em {ap ? `${ap.ano}.${ap.periodo}` : 'o novo semestre'}.</p>
        {opcao('turmas', 'Trazer turmas', `Observações e cores das ${baseSem.turmas.length} turmas de ${baseSem.rotulo}`)}
        {opcao('componentes', 'Trazer componentes e docentes', `${baseSem.aulas.length} componentes, com os docentes alocados e a CH de cada um`)}
        {opcao('horarios', 'Trazer horários', 'Os horários marcados na grade. Desmarque para montar a grade do zero', !op.componentes)}
        {modular(proj.config) && op.componentes && baseSem.aulas.some(a => a.modulo) && <div className="aviso-box">As datas dos {baseSem.aulas.filter(a => a.modulo).length} módulos vêm em branco, porque mudam a cada ano. Informe em Grade → Datas dos módulos: dá para repetir nas turmas de mesma sequência.</div>}
      </> : <small className="muted">As turmas são criadas automaticamente para cada habilitação e período. Para reaproveitar a oferta, é preciso um semestre de mesmo período (ex.: 2026.2 → 2027.2).</small>}
    </Modal>
  )
}

function MatrizModal({ proj, matriz, emUso, onSalvar, onExcluir, onFechar, avisar }: { proj: Projeto; matriz: Matriz; emUso: boolean; onSalvar: (m: Matriz) => void; onExcluir: (id: string) => void; onFechar: () => void; avisar: Avisar }) {
  const [m, setM] = useState(matriz)
  const [conf, setConf] = useState(false)
  const [ajuda, setAjuda] = useState(!matriz.componentes.length)
  const existe = proj.config.matrizes.some(x => x.id === m.id)
  const importar = () => {
    const inp = document.createElement('input')
    inp.type = 'file'; inp.accept = '.csv,.txt,.pdf,application/pdf'
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return
      let r: Awaited<ReturnType<typeof lerArquivoMatriz>>
      try { r = await lerArquivoMatriz(f) } catch (e) { return avisar('Não consegui ler o arquivo: ' + (e as Error).message, { erro: true }) }
      if (!r.componentes.length) return avisar(ehPdf(f)
        ? 'Nenhum componente reconhecido no PDF. Use o PDF da estrutura curricular do Sigaa (Portal do Coordenador → Estrutura curricular → imprimir → salvar como PDF).'
        : 'Nenhum componente reconhecido. Confira se o arquivo segue o modelo (baixe o modelo para comparar).', { erro: true })
      const sg = r.sigaa
      const hab = sg?.habilitacao && proj.config.habilitacoes.find(h => h.nome.toLowerCase() === sg.habilitacao!.toLowerCase())
      setM({
        ...m, componentes: r.componentes,
        nome: m.nome.trim() || (sg?.codigo ? `${sg.habilitacao ?? 'Matriz'} – ${sg.codigo}${sg.vigor ? ` (vigor ${sg.vigor.ano}.${sg.vigor.periodo})` : ''}` : m.nome),
        habilitacao: !existe && hab ? hab.id : m.habilitacao,
        ingressoDe: !existe && sg?.vigor ? sg.vigor.ano : m.ingressoDe,
      })
      setAjuda(false)
      avisar(resumoImportacao(r))
    }
    inp.click()
  }
  const exportar = () => baixar(new Blob(['﻿nivel;codigo;nome;ch;natureza\n' + m.componentes.map(x => [x.nivel, x.codigo, x.nome, x.ch, x.natureza].join(';')).join('\n')], { type: 'text/csv' }), `matriz-${m.id}.csv`)
  const alterar = (i: number, x: Partial<ComponenteMatriz>) => { const l = [...m.componentes]; l[i] = { ...l[i], ...x }; setM({ ...m, componentes: l }) }
  const niveis = [...new Set(m.componentes.map(x => x.nivel))].sort((a, b) => (a || 99) - (b || 99))
  const chNivel = (nv: number) => m.componentes.filter(x => x.nivel === nv).reduce((t, x) => t + (+x.ch || 0), 0)
  const maxCh = Math.max(1, ...niveis.filter(Boolean).map(chNivel))
  const total = m.componentes.reduce((t, x) => t + (+x.ch || 0), 0)
  const codigos = m.componentes.reduce((mp, x) => mp.set(x.codigo, [...(mp.get(x.codigo) ?? []), x.nivel]), new Map<string, number[]>())
  const duplicados = [...codigos].filter(([k, v]) => k && v.length > 1)
  const semCh = m.componentes.filter(x => !x.ch).length
  const turmas = proj.semestres.flatMap(s => s.turmas).filter(t => t.habilitacao === m.habilitacao && t.ingresso >= m.ingressoDe && t.ingresso <= m.ingressoAte)
  const ingressos = [...new Set(turmas.map(t => t.ingresso))].sort()
  return (
    <Modal titulo={existe ? `Editar matriz · ${matriz.nome}` : 'Nova matriz'} onClose={onFechar} largura={1180}
      extra={<span className="muted modal-sub">{ingressos.length ? `Usada pelas turmas de ingresso ${ingressos[0]}${ingressos.length > 1 ? ` a ${ingressos[ingressos.length - 1]}` : ''} · ` : ''}{m.componentes.length} componentes · {total.toLocaleString('pt-BR')}h</span>}
      rodape={<>
        <div className="confirma-pe">{existe && (emUso ? <><button className="btn ghost danger" disabled>Excluir matriz</button><span className="muted">Não pode ser excluída enquanto houver turmas usando</span></>
          : conf ? <span className="confirma">Excluir a matriz {m.nome}? <button className="btn sm danger" onClick={() => onExcluir(m.id)}>Excluir</button><button className="btn sm" onClick={() => setConf(false)}>Não</button></span> : <button className="btn ghost danger" onClick={() => setConf(true)}>Excluir matriz</button>)}</div>
        <div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={onFechar}>Cancelar</button><button className="btn pri" disabled={!m.nome.trim()} onClick={() => onSalvar(m)}>Salvar matriz</button></div>
      </>}>
      <div className="mz-topo">
        <Campo rotulo="Nome"><input className="inp" id="mz-nome" value={m.nome} onChange={e => setM({ ...m, nome: e.target.value })} placeholder="Licenciatura – currículo 2025" /></Campo>
        <Campo rotulo="Habilitação"><select className="inp" value={m.habilitacao} onChange={e => setM({ ...m, habilitacao: e.target.value })}>{proj.config.habilitacoes.map(h => <option key={h.id} value={h.id}>{h.nome}</option>)}</select></Campo>
        <Campo rotulo="Ingresso de"><input className="inp num" type="number" value={m.ingressoDe} onChange={e => setM({ ...m, ingressoDe: +e.target.value })} /></Campo>
        <Campo rotulo="até"><input className="inp num" type="number" placeholder="em diante" value={m.ingressoAte >= 9999 ? '' : m.ingressoAte} onChange={e => setM({ ...m, ingressoAte: e.target.value ? +e.target.value : 9999 })} title="Em branco = em diante" /></Campo>
        <div className="mz-bts">
          <button className="btn pri" onClick={importar} title="Planilha no modelo do app ou o PDF da estrutura curricular do Sigaa"><Icone nome="exportar" />Importar .csv ou PDF</button>
          <button className="btn" onClick={baixarModelo}><Icone nome="instalar" />Modelo</button>
          {m.componentes.length > 0 && <button className="btn" onClick={exportar}><Icone nome="exportar" />Exportar .csv</button>}
        </div>
      </div>
      <div className="mz-corpo">
        <div className="mz-tabela">
          <div className="mz-lin cab"><span>Nível</span><span>Código</span><span>Nome</span><span>CH</span><span>Natureza</span><span /></div>
          {m.componentes.length === 0 && <div className="vazio">Nenhum componente. Importe o PDF do Sigaa ou um .csv, ou adicione um por um.</div>}
          {niveis.map(nv => [
            <div key={'g' + nv} className="mz-grupo">{nv ? `${nv}º período` : 'Optativas (sem nível)'}<span>{chNivel(nv)}h</span></div>,
            ...m.componentes.map((x, i) => x.nivel !== nv ? null : (
              <div key={i} className={`mz-lin ${duplicados.some(([k]) => k === x.codigo) ? 'dup' : ''} ${!x.ch ? 'sem-ch' : ''}`}>
                <input className="inp num" type="number" aria-label="Nível" value={x.nivel} onChange={e => alterar(i, { nivel: +e.target.value })} />
                <input className="inp mono" aria-label="Código" value={x.codigo} onChange={e => alterar(i, { codigo: e.target.value.toUpperCase() })} />
                <input className="inp" aria-label="Nome" value={x.nome} onChange={e => alterar(i, { nome: e.target.value })} />
                <input className="inp num" type="number" aria-label="CH" value={x.ch} onChange={e => alterar(i, { ch: +e.target.value })} />
                <div className="tema seg mz-nat" role="group" aria-label="Natureza">
                  <button aria-pressed={x.natureza === 'obrigatoria'} onClick={() => alterar(i, { natureza: 'obrigatoria' })}>Obrigatória</button>
                  <button aria-pressed={x.natureza === 'optativa'} onClick={() => alterar(i, { natureza: 'optativa' })}>Optativa</button>
                </div>
                <button className="btn ghost sm" aria-label={`Remover ${x.codigo}`} onClick={() => setM({ ...m, componentes: m.componentes.filter((_, j) => j !== i) })}>✕</button>
              </div>
            )),
          ])}
          <button className="lnk mz-add" onClick={() => setM({ ...m, componentes: [...m.componentes, { nivel: niveis.filter(Boolean).slice(-1)[0] ?? 1, codigo: '', nome: '', ch: 60, natureza: 'obrigatoria' }] })}>+ Componente</button>
        </div>
        <aside className="mz-lado">
          {niveis.some(Boolean) && <div className="mz-ch">
            <b>CH por período</b>
            {niveis.filter(Boolean).map(nv => <div key={nv} className="mz-barra"><span>{nv}º</span><div><i style={{ width: `${(chNivel(nv) / maxCh) * 100}%` }} /></div><span className="num">{chNivel(nv)}h</span></div>)}
            <div className="mz-total"><span>Obrigatórias + optativas</span><b>{total.toLocaleString('pt-BR')}h</b></div>
          </div>}
          {(duplicados.length > 0 || semCh > 0) && <div className="aviso-box"><b>Conferir</b><br />{duplicados.map(([k, v]) => `${k} aparece no ${v.map(n => n ? n + 'º' : 'sem nível').join(' e no ')} período. `).join('')}{semCh ? `${semCh} componente${semCh > 1 ? 's' : ''} sem CH.` : ''}</div>}
          <div className="mz-ajuda">
            <button className="mz-ajuda-cab" aria-expanded={ajuda} onClick={() => setAjuda(!ajuda)}><span>De onde tirar a matriz</span><b>{ajuda ? '−' : '+'}</b></button>
            {ajuda && <div className="mz-ajuda-corpo">
              <p><b>PDF do Sigaa:</b> Portal do Coordenador → Estrutura curricular → Imprimir → Salvar como PDF. O app lê códigos, nomes, CH, níveis e optativos, e confere a soma da CH com o total do documento. O PDF é lido no próprio navegador.</p>
              <p>Ou um .csv com as colunas (o cabeçalho é opcional; aceita ; , ou tabulação):</p>
              <pre>nivel;codigo;nome;ch;natureza{'\n'}1;ABC0101;Introdução;60;obrigatoria{'\n'}0;ABC0901;Tópicos;45;optativa</pre>
              <p className="muted">Nível 0 = optativa sem período. Importar substitui os componentes desta matriz.</p>
            </div>}
          </div>
        </aside>
      </div>
    </Modal>
  )
}
