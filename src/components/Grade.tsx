import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Aula, Problema, Projeto, Semestre } from '../lib/types'
import { aulasEsperadas, aulasEsperadasParte, celulaVizinha, corDocente, corTurma, inserirBloco, matrizDaTurma, moverBloco, situacaoCelulas, rotuloCelula, nomeDocente, periodoDaTurma, rotuloTurma, novaTurma as criarTurma, sugereModuloLivre, turmaCurta } from '../lib/model'
import { coincidem, duasEntradas, gruposSimultaneos, idTurma, modular, moduloDe, modulosDaTurma, emOrdemDeInicio, ordemTurmas, periodoDaAula, periodoNoSemestre } from '../lib/modular'
import { DatasModal, FaixaModulos } from './Modulos'
import { alocacaoNaCelula, chaveNaCelula, partesNaCelula, rotuloParte, sincronizar, temPartes } from '../lib/partes'
import { Vazio } from './ui'

export type Preset = { turmaId?: string; horario?: string; codigo?: string; nome?: string; ch?: number }

interface TabelaProps {
  proj: Projeto
  aulas: Aula[]
  turnos: string[]
  /** dias exibidos (índices de config.dias); padrão: todos */
  dias?: number[]
  conflitos?: Set<string>
  selecionada?: string | null
  pintando?: boolean
  mostrarTurma?: boolean
  cor?: { forte: string; clara: string }
  onCelula?: (cel: string, aulasNaCelula: Aula[]) => void
  /** quando presente, os blocos podem ser arrastados para outra célula */
  onMover?: (aulaId: string, de: string, para: string) => void
  /** situação das células (livre, ocupada, indisponível) para o componente em marcação ou sendo arrastado */
  situacaoPara?: (aulaId: string) => Map<string, 'livre' | 'ocupada' | 'indisponivel'> | undefined
  /** componente arrastado de fora da tabela (painel lateral) */
  focoExterno?: string | null
  /** soltar um componente vindo do painel lateral */
  onInserir?: (aulaId: string, cel: string) => void
}

export function GradeTabela({ proj, aulas, turnos, dias, conflitos, selecionada, pintando, mostrarTurma, cor, onCelula, onMover, situacaoPara, focoExterno, onInserir }: TabelaProps) {
  const [alvo, setAlvo] = useState<string | null>(null)
  const [arrastandoId, setArrastandoId] = useState<string | null>(null)
  const foco = arrastandoId ?? focoExterno ?? (pintando ? selecionada : null)
  const tabela = useRef<HTMLTableElement>(null)
  const [celFoco, setCelFoco] = useState<string | null>(null)
  const focar = (cel: string) => { setCelFoco(cel); requestAnimationFrame(() => tabela.current?.querySelector<HTMLElement>(`[data-cel="${cel}"]`)?.focus()) }
  const c = proj.config
  // células cobertas por um bloco contínuo (rowSpan) apontam para a célula onde o bloco começa
  const inicioDe = useRef(new Map<string, string>())
  const teclado = (e: React.KeyboardEvent, cel: string, as: Aula[]) => {
    const dir = ({ ArrowLeft: 'esq', ArrowRight: 'dir', ArrowUp: 'cima', ArrowDown: 'baixo' } as const)[e.key as 'ArrowLeft']
    if (dir) {
      e.preventDefault()
      let viz = celulaVizinha(c, cel, dir)
      // pula turnos ocultos e as células que fazem parte do mesmo bloco
      while (viz && ((!e.altKey && inicioDe.current.get(viz) === cel) || !tabela.current?.querySelector(`[data-cel="${inicioDe.current.get(viz) ?? viz}"]`))) viz = celulaVizinha(c, viz, dir)
      if (!viz) return
      const mover = e.altKey && onMover && as.length ? (as.find(a => a.id === selecionada) ?? as[0]) : null
      if (mover) onMover!(mover.id, cel, viz)
      focar(inicioDe.current.get(viz) ?? viz)
    } else if ((e.key === 'Enter' || e.key === ' ') && onCelula) { e.preventDefault(); onCelula(cel, as) }
  }
  const situacao = useMemo(() => (foco && situacaoPara ? situacaoPara(foco) : undefined), [foco, situacaoPara])
  const docMap = useMemo(() => new Map(proj.docentes.map(d => [d.id, d])), [proj.docentes])
  const porCel = useMemo(() => {
    const m = new Map<string, Aula[]>()
    for (const a of [...aulas].sort(modular(c) ? emOrdemDeInicio(c) : () => 0)) if (!a.moduloLivre) for (const h of a.horarios) m.set(h, [...(m.get(h) ?? []), a])
    return m
  }, [aulas, c])
  const tns = c.turnos.filter(t => turnos.includes(t.id))
  const diasVis = dias ?? c.dias.map((_, i) => i)
  // blocos contínuos: aulas seguidas do mesmo conjunto de componentes, no mesmo dia e sem intervalo entre elas.
  // Ao marcar horários célula a célula (pintando), cada célula fica separada para receber o clique.
  const blocos = useMemo(() => {
    const ini = new Map<string, string[]>()
    const coberta = new Map<string, string>()
    for (const tn of tns) for (const d of diasVis) {
      let atual: string | null = null
      let chaveAnt = ''
      tn.slots.forEach((sl, i) => {
        const cel = `${d}-${sl.id}`
        const chave = (porCel.get(cel) ?? []).map(a => chaveNaCelula(a, cel)).sort().join('+')
        const intervalo = i > 0 && tn.slots[i - 1].fim !== sl.inicio
        if (!pintando && chave && atual && chave === chaveAnt && !intervalo) { ini.get(atual)!.push(cel); coberta.set(cel, atual) }
        else { atual = cel; ini.set(cel, [cel]) }
        chaveAnt = chave
      })
    }
    return { ini, coberta }
  }, [tns, diasVis, porCel, pintando]) // eslint-disable-line react-hooks/exhaustive-deps
  inicioDe.current = blocos.coberta
  const slotDe = (cel: string) => { for (const tn of c.turnos) { const s = tn.slots.find(x => cel.endsWith('-' + x.id)); if (s) return s } return undefined }
  // num bloco contínuo, a célula de destino depende da altura em que o componente foi solto
  const celNoPonto = (cels: string[], e: React.DragEvent<HTMLElement>) => {
    if (cels.length < 2) return cels[0]
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.min(cels.length - 1, Math.max(0, Math.floor(((e.clientY - r.top) / (r.height || 1)) * cels.length)))
    return cels[i]
  }
  const primeira = tns[0]?.slots[0] && diasVis.length ? `${diasVis[0]}-${tns[0].slots[0].id}` : ''
  return (
    <div className="rolagem" style={cor ? { borderTop: `3px solid ${cor.forte}` } : undefined}>
      <table className={`grade ${diasVis.length === 1 ? 'um-dia' : ''}`} ref={tabela} role="grid" aria-label="Quadro de horários">
        <thead>
          <tr><th className="hora">Horário</th>{diasVis.map(d => <th key={d}>{c.dias[d]}</th>)}</tr>
        </thead>
        <tbody>
          {tns.map(tn => (
            [
              (tns.length > 1 || tn.id === 'N') && <tr className="sep" key={tn.id + '-sep'}><td colSpan={diasVis.length + 1}>{tn.nome}</td></tr>,
              ...tn.slots.map((sl, i) => {
                const intervalo = i > 0 && tn.slots[i - 1].fim !== sl.inicio
                return (
                  <tr key={sl.id} className={intervalo ? 'intervalo' : undefined}>
                    <td className="hora">{sl.inicio}<small>{sl.fim}</small></td>
                    {diasVis.map(d => {
                      const cel = `${d}-${sl.id}`
                      if (blocos.coberta.has(cel)) return null
                      const cels = blocos.ini.get(cel) ?? [cel]
                      const as = porCel.get(cel) ?? []
                      const acima = i > 0 && pintando ? (porCel.get(`${d}-${tn.slots[i - 1].id}`) ?? []) : []
                      const choque = as.length > 1 && cels.some(x => conflitos?.has(x)) && gruposSimultaneos(c, as).length > 0
                      const fim = slotDe(cels[cels.length - 1])?.fim ?? sl.fim
                      const cls = [as.length ? '' : 'vazia', cels.length === 1 ? 'um' : 'longo', pintando ? 'pintavel' : '', choque || (as.length < 2 && conflitos?.has(cel)) ? 'conflito' : '', alvo && cels.includes(alvo) ? 'alvo' : '', situacao?.get(cel) === 'livre' ? 'livre' : situacao?.get(cel) === 'indisponivel' ? 'indisp' : ''].join(' ')
                      return (
                        <td key={cel} rowSpan={cels.length > 1 ? cels.length : undefined} className={cls} onClick={onCelula ? () => { setCelFoco(cel); onCelula(cel, as) } : undefined} title={as.map(a => `${a.codigo} ${a.nome}`).join('\n') || undefined}
                          data-cel={cel} role="gridcell" tabIndex={onCelula ? ((celFoco ?? primeira) === cel ? 0 : -1) : undefined}
                          aria-label={`${c.dias[d]}, ${sl.inicio}${cels.length > 1 ? ` a ${fim}` : ''}: ${as.map(a => `${a.codigo} ${a.nome}`).join('; ') || 'livre'}${choque ? ', choque de horário' : ''}${situacao?.get(cel) === 'indisponivel' ? ', docente indisponível' : ''}`}
                          onKeyDown={onCelula ? e => teclado(e, cel, as) : undefined}
                          onDragEnter={onMover ? e => { if (e.dataTransfer.types.includes('application/x-ofertar')) e.preventDefault() } : undefined}
                          onDragOver={onMover ? e => { if (!e.dataTransfer.types.includes('application/x-ofertar')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const p = celNoPonto(cels, e); if (alvo !== p) setAlvo(p) } : undefined}
                          onDragLeave={onMover ? () => setAlvo(x => (x && cels.includes(x) ? null : x)) : undefined}
                          onDrop={onMover ? e => {
                            e.preventDefault(); setAlvo(null); setArrastandoId(null)
                            const para = celNoPonto(cels, e)
                            try { const { aulaId, de, novo } = JSON.parse(e.dataTransfer.getData('application/x-ofertar') || '{}'); if (novo && aulaId) onInserir?.(aulaId, para); else if (aulaId && de && de !== para) onMover(aulaId, de, para) } catch { /* nada a mover */ }
                          } : undefined}>
                          {as.length > 0 && (
                            <div className="cel-in">
                              {choque && <span className="choque-tit">Choque · {as.length} componentes</span>}
                              {as.map(a => {
                                const cont = acima.includes(a) && !intervalo
                                const aloc = alocacaoNaCelula(a, cel), pts = partesNaCelula(a, cel)
                                const d0 = aloc[0]?.docente ?? a.alocacao[0]?.docente
                                const h = d0 ? corDocente(d0) : 0
                                const docs = [...new Set(aloc.map(x => nomeDocente(docMap.get(x.docente))))].join(' + ')
                                return (
                                  <div key={a.id} className={`blk ${aloc.length ? '' : 'indef'} ${cont ? 'cont' : ''} ${selecionada === a.id ? 'sel' : ''} ${selecionada && selecionada !== a.id ? 'esmaecido' : ''}`} style={{ ['--h' as string]: h }}
                                    draggable={!!onMover} title={onMover ? 'Arraste para mudar o dia ou o horário' : undefined}
                                    onDragStart={onMover ? e => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-ofertar', JSON.stringify({ aulaId: a.id, de: cel })); setArrastandoId(a.id) } : undefined}
                                    onDragEnd={onMover ? () => { setArrastandoId(null); setAlvo(null) } : undefined}>
                                    <span className="cod">{a.codigo}{mostrarTurma ? ' · ' + a.turmas.map(x => turmaCurta(c, x)).join('+') : ''}</span>
                                    <span className="nm">{a.nome}</span>
                                    {pts.length > 0 && <span className="pt">{pts.map(rotuloParte).join(' + ')}</span>}
                                    <span className="dc">{docs || 'Docente a definir'}</span>
                                    {moduloDe(c, a) && <span className="dt">{periodoDaAula(c, a)}</span>}
                                    {cels.length > 1 && !choque && <span className="hr">{sl.inicio} – {fim}</span>}
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              }),
            ]
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Legenda dos estados do quadro. */
export function LegendaGrade() {
  return (
    <div className="legenda-grade" aria-label="Legenda do quadro">
      <span><i className="q choque" />Choque de horário</span>
      <span><i className="q indef" />Docente a definir</span>
      <span><i className="q indisp" />Docente indisponível</span>
      <span><i className="q livre" />Livre para o componente selecionado</span>
    </div>
  )
}

interface Props {
  proj: Projeto
  sem: Semestre
  mudarSem: (fn: (s: Semestre, p: Projeto) => void) => void
  problemas: Problema[]
  turmaSel: string
  setTurmaSel: (id: string) => void
  aulaSel: string | null
  setAulaSel: (id: string | null) => void
  alternarHorario: (aulaId: string, cel: string, parteId?: string) => void
  parteSel: string | null
  setParteSel: (id: string | null) => void
  abrirEditor: (aulaId: string | null, preset?: Preset) => void
}

export function GradeView({ proj, sem, mudarSem, problemas, turmaSel, setTurmaSel, aulaSel, setAulaSel, parteSel, setParteSel, alternarHorario, abrirEditor }: Props) {
  const c = proj.config
  const turmas = useMemo(() => [...sem.turmas].sort(ordemTurmas), [sem.turmas])
  const turma = sem.turmas.find(t => t.id === turmaSel) ?? turmas[0]
  const aulasTurma = useMemo(() => sem.aulas.filter(a => turma && a.turmas.includes(turma.id)), [sem.aulas, turma])
  const docMap = useMemo(() => new Map(proj.docentes.map(d => [d.id, d])), [proj.docentes])

  // curso modular: o quadro mostra uma época por vez — o módulo escolhido e tudo o que acontece junto com ele
  const ehModular = modular(c)
  const [modSel, setModSel] = useState<string | null>(null)
  const [datasAberto, setDatasAberto] = useState(false)
  const modulos = useMemo(() => (turma && ehModular ? modulosDaTurma(c, sem, turma.id) : []), [c, sem, turma, ehModular])
  const modAtual = modulos.find(a => a.id === aulaSel) ?? modulos.find(a => a.id === modSel) ?? modulos[0]
  const aulasQuadro = useMemo(() => (modAtual ? aulasTurma.filter(a => a.id === modAtual.id || coincidem(c, a, modAtual)) : aulasTurma), [aulasTurma, modAtual, c])

  const aulasNoTurno = useCallback((tid: string) => {
    const tn = c.turnos.find(t => t.id === tid)
    if (!tn) return 0
    return aulasQuadro.reduce((n, a) => n + (a.moduloLivre ? 0 : a.horarios.filter(h => tn.slots.some(s => h.endsWith('-' + s.id))).length), 0)
  }, [aulasQuadro, c.turnos])
  const usados = useMemo(() => c.turnos.filter(tn => aulasNoTurno(tn.id) > 0).map(t => t.id), [aulasNoTurno, c.turnos])
  const [turnos, setTurnos] = useState<string[]>([])
  const [novaTurma, setNovaTurma] = useState<{ ingresso: number; entrada: 1 | 2; habilitacao: string } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [movido, setMovido] = useState<string | null>(null)
  const [doPainel, setDoPainel] = useState<string | null>(null)
  useEffect(() => { if (!movido) return; const t = setTimeout(() => setMovido(null), 4000); return () => clearTimeout(t) }, [movido])
  const lerPref = (k: string) => { try { return localStorage.getItem('ofertas-curso:' + k) === '1' } catch { return false } }
  const gravarPref = (k: string, v: boolean) => { try { localStorage.setItem('ofertas-curso:' + k, v ? '1' : '0') } catch { /* ignore */ } }
  const [recC, setRecCRaw] = useState(() => lerPref('recolher-componentes'))
  const setRecC = (v: boolean) => { setRecCRaw(v); gravarPref('recolher-componentes', v) }
  useEffect(() => { setTurnos(usados.length ? usados : c.turnos.slice(0, 1).map(t => t.id)) }, [turma?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // turnos exibidos: começam pelos que a turma usa; o usuário pode mostrar ou esconder qualquer um (sempre fica ao menos um)
  const turnosVis = c.turnos.map(t => t.id).filter(id => turnos.includes(id))
  const ocultosComAula = c.turnos.filter(t => !turnosVis.includes(t.id) && aulasNoTurno(t.id) > 0)
  const ocultosVazios = c.turnos.filter(t => !turnosVis.includes(t.id) && aulasNoTurno(t.id) === 0)

  // no celular o quadro mostra um dia por vez
  const estreito = useEstreito()
  const [dia, setDia] = useState(0)

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.veu')) setAulaSel(null) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [setAulaSel])

  const conflitos = useMemo(() => {
    const s = new Set<string>()
    const ids = new Set(aulasQuadro.map(a => a.id))
    for (const p of problemas) if (p.celulas && p.aulaIds?.some(x => ids.has(x))) p.celulas.forEach(x => s.add(x))
    return s
  }, [problemas, aulasQuadro])

  const erros = (tid: string) => problemas.filter(p => p.turmaId === tid && p.nivel === 'erro').length
  const avisos = (tid: string) => problemas.filter(p => p.turmaId === tid && p.nivel === 'aviso').length

  const sel = sem.aulas.find(a => a.id === aulaSel)
  // componente com partes: os horários marcados vão para uma parte por vez
  const parteAtual = sel?.partes?.find(p => p.id === parteSel) ?? sel?.partes?.[0]
  const situacaoPara = useCallback((id: string) => { const a = sem.aulas.find(x => x.id === id); return a ? situacaoCelulas(proj, sem, a, a.id === aulaSel ? parteAtual?.id : undefined) : undefined }, [proj, sem, aulaSel, parteAtual])
  const naoOfertadas = useMemo(() => {
    if (!turma) return []
    const m = matrizDaTurma(c, turma)
    if (!m) return []
    const per = periodoDaTurma(sem, turma)
    const of = new Set(aulasTurma.map(a => a.codigo))
    return m.componentes.filter(x => x.nivel === per && x.natureza === 'obrigatoria' && !of.has(x.codigo))
  }, [c, turma, sem, aulasTurma])

  const cartao = (a: Aula) => {
    const esp = aulasEsperadas(c, a)
    const n = a.horarios.length
    const d0 = a.alocacao[0]?.docente
    const indisp = a.alocacao.some(x => docMap.get(x.docente)?.situacao !== 'ativo')
    const aberto = aulaSel === a.id
    return (
      <div key={a.id} className={`comp ${a.alocacao.length ? '' : 'indef'}`} style={{ ['--h' as string]: d0 ? corDocente(d0) : 0 }}
        role="button" tabIndex={0} aria-pressed={aberto}
        draggable={!a.moduloLivre} title={a.moduloLivre ? undefined : 'Clique para marcar horários ou arraste para o quadro'}
        onDragStart={a.moduloLivre ? undefined : e => { e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('application/x-ofertar', JSON.stringify({ aulaId: a.id, novo: true })); setDoPainel(a.id) }}
        onDragEnd={() => setDoPainel(null)}
        onClick={() => setAulaSel(aberto ? null : a.id)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAulaSel(aberto ? null : a.id) } }}>
        <span className="c">{a.codigo || 'sem código'} · {a.ch}h{a.optativa ? ' · optativa' : ''}{moduloDe(c, a) ? ` · ${periodoDaAula(c, a)}` : ''}</span>
        <span className="acoes"><button className="btn ghost sm" onClick={e => { e.stopPropagation(); abrirEditor(a.id) }} aria-label={`Editar ${a.nome}`}>Editar</button></span>
        <span className="t">{a.nome}</span>
        <span className={`d ${a.alocacao.length ? '' : 'indef'}`} style={{ gridColumn: '1 / -1' }}>{a.alocacao.map(x => nomeDocente(docMap.get(x.docente))).join(' + ') || 'Docente a definir'}</span>
        {!a.moduloLivre && (
          <span className={`carga ${n === esp ? 'ok' : n > esp ? 'mais' : ''}`}>
            <span className="barra"><i style={{ width: `${Math.min(100, (n / (esp || 1)) * 100)}%` }} /></span>
            <span className="num">{esp ? `${n} de ${esp} aulas` : `${n} aulas · sem datas`}</span>
          </span>
        )}
        {temPartes(a) && !a.moduloLivre && <span className="pts">{a.partes.map(p => `${p.nome} ${p.horarios.length}${aulasEsperadasParte(c, a, p) ? `/${aulasEsperadasParte(c, a, p)}` : ''}`).join(' · ')}</span>}
        {(aberto || a.moduloLivre) && (
          <span className="tags" style={{ marginTop: 2 }}>
            <button className="btn sm" onClick={e => { e.stopPropagation(); if (aberto) setAulaSel(null); mudarSem(s => { const x = s.aulas.find(y => y.id === a.id)!; x.moduloLivre = !x.moduloLivre }) }}>
              {a.moduloLivre ? '↑ Voltar para a grade' : '↓ Mover para módulo livre'}
            </button>
          </span>
        )}
        {(a.optativa || a.externo || a.turmas.length > 1 || indisp || (!a.moduloLivre && sugereModuloLivre(a.nome))) && (
          <span className="tags">
            {a.externo && <span className="tag warn">Externo</span>}
            {indisp && <span className="tag err">Docente indisponível</span>}
            {a.turmas.length > 1 && <span className="tag">Junto com {a.turmas.filter(x => x !== turma.id).map(x => turmaCurta(c, x)).join(', ')}</span>}
            {!a.moduloLivre && sugereModuloLivre(a.nome) && <span className="tag info" title="Estágios, práticas, ACE e TCC costumam ser ofertados em módulo livre">módulo livre?</span>}
          </span>
        )}
      </div>
    )
  }

  if (!turma) return <Vazio titulo="Este semestre ainda não tem turmas" texto="Crie as turmas em Configurações → Turmas do semestre, ou use Novo semestre para gerar uma turma por habilitação e período." />

  const ordenadas = [...aulasTurma].sort((a, b) => Number(a.moduloLivre) - Number(b.moduloLivre) || (ehModular ? Number(!a.modulo) - Number(!b.modulo) || emOrdemDeInicio(c)(a, b) : 0) || (a.horarios[0] ?? 'z').localeCompare(b.horarios[0] ?? 'z'))
  const matriz = matrizDaTurma(c, turma)
  const per = periodoDaTurma(sem, turma)
  const marcadas = aulasQuadro.filter(a => !a.moduloLivre).reduce((n, a) => n + a.horarios.length, 0)
  const esperadas = aulasQuadro.filter(a => !a.moduloLivre).reduce((n, a) => n + aulasEsperadas(c, a), 0)
  const daTurma = problemas.filter(p => p.turmaId === turma.id && p.nivel !== 'info' && p.tipo !== 'Obrigatória do período não ofertada')
    .sort((a, b) => (a.nivel === 'erro' ? 0 : 1) - (b.nivel === 'erro' ? 0 : 1))
  const diaVis = Math.min(dia, c.dias.length - 1)
  const aulasDoDia = (d: number) => aulasQuadro.filter(a => !a.moduloLivre && a.horarios.some(h => h.startsWith(d + '-'))).length
  const choqueNoDia = (d: number) => [...conflitos].some(x => x.startsWith(d + '-'))

  return (
    <div className="grade-pagina">
      <nav className="turmas-abas" aria-label="Turmas">
        {turmas.map(t => {
          const e = erros(t.id), w = avisos(t.id)
          return (
            <button key={t.id} className="turma-aba" aria-pressed={t.id === turma.id} onClick={() => { setTurmaSel(t.id); setAulaSel(null) }}
              title={`${rotuloTurma(c, sem, t)}${e ? ` · ${e} conflito${e > 1 ? 's' : ''}` : ''}${w ? ` · ${w} aviso${w > 1 ? 's' : ''}` : ''}`}>
              <i style={{ background: corTurma(c, t).forte }} />
              <b>{rotuloTurma(c, sem, t, true)}</b>
              <small>{periodoDaTurma(sem, t)}º</small>
              {e > 0 && <span className="badge err">{e}</span>}
            </button>
          )
        })}
        <button className="turma-aba nova" onClick={() => setNovaTurma(novaTurma ? null : { ingresso: sem.ano, entrada: 1, habilitacao: c.habilitacoes[0]?.id ?? '' })} aria-expanded={!!novaTurma}>+ Turma</button>
      </nav>
      {novaTurma && (() => {
        const id = idTurma(novaTurma.ingresso, novaTurma.habilitacao, novaTurma.entrada)
        const p = periodoNoSemestre(sem.ano, sem.periodo, novaTurma.ingresso, novaTurma.entrada)
        const existe = sem.turmas.some(t => t.id === id)
        return (
          <div className="nova-turma">
            <label className="campo"><span>Ano de ingresso</span><input className="inp num" style={{ width: 120, textAlign: 'left' }} type="number" value={novaTurma.ingresso} onChange={e => setNovaTurma({ ...novaTurma, ingresso: +e.target.value })} /></label>
            {duasEntradas(c) && <label className="campo"><span>Entrada</span><select className="inp" value={novaTurma.entrada} onChange={e => setNovaTurma({ ...novaTurma, entrada: +e.target.value as 1 | 2 })}><option value={1}>1º semestre</option><option value={2}>2º semestre</option></select></label>}
            <label className="campo"><span>Habilitação</span><select className="inp" value={novaTurma.habilitacao} onChange={e => setNovaTurma({ ...novaTurma, habilitacao: e.target.value })}>{c.habilitacoes.map(h => <option key={h.id} value={h.id}>{h.nome}</option>)}</select></label>
            <small className={existe || p < 1 ? '' : 'muted'} style={existe || p < 1 ? { color: 'var(--err)' } : undefined}>{existe ? 'Essa turma já existe.' : p < 1 ? 'Ingresso posterior ao semestre.' : `${turmaCurta(c, id)} · ${p}º semestre${p > c.niveis ? `, além dos ${c.niveis} do curso` : ''}`}</small>
            <button className="btn sm pri" disabled={existe || p < 1} onClick={() => { mudarSem(s => { s.turmas.push(criarTurma(novaTurma.ingresso, novaTurma.habilitacao, novaTurma.entrada)) }); setTurmaSel(id); setNovaTurma(null) }}>Adicionar</button>
            <button className="btn sm" onClick={() => setNovaTurma(null)}>Cancelar</button>
          </div>
        )
      })()}

      {ehModular && (modulos.length > 0 || aulasTurma.some(a => !a.moduloLivre)) && <FaixaModulos proj={proj} sem={sem} modulos={modulos} atual={modAtual?.id} onEscolher={id => { setModSel(id); setAulaSel(null) }} onDatas={() => setDatasAberto(true)} />}
      {datasAberto && <DatasModal proj={proj} sem={sem} turmaId={turma.id} mudarSem={mudarSem} onFechar={() => setDatasAberto(false)} onSalvo={m => { setDatasAberto(false); setMovido(m) }} />}

      <div className={`mesa ${recC ? 'rec-c' : ''}`}>
        <section className="grade-wrap">
          <div className="grade-topo">
            <div className="turnos-seg" role="group" aria-label="Turnos exibidos">
              {c.turnos.map(tn => {
                const on = turnosVis.includes(tn.id)
                return (
                  <button key={tn.id} aria-pressed={on} disabled={on && turnosVis.length === 1}
                    onClick={() => setTurnos(on ? turnos.filter(x => x !== tn.id) : [...turnos, tn.id])}
                    title={on ? `Esconder ${tn.nome.toLowerCase()}` : `Mostrar ${tn.nome.toLowerCase()}`}>
                    {tn.nome}<span className="num">{aulasNoTurno(tn.id)}</span>
                  </button>
                )
              })}
            </div>
            <span className="sub">{modAtual ? <><b>Quadro do {modAtual.codigo || modAtual.nome}</b> · {periodoDaAula(c, modAtual)}</> : <>{matriz ? matriz.nome : 'Sem matriz associada'} · {per}º semestre</>}</span>
            <button className="btn sm" onClick={() => setRecC(!recC)} title="Recolher ou mostrar o painel de componentes">{recC ? 'Mostrar componentes' : 'Ampliar quadro'}</button>
          </div>
          {estreito && (
            <div className="dias-seg" role="tablist" aria-label="Dia exibido">
              {c.dias.map((d, i) => (
                <button key={d} role="tab" aria-selected={i === diaVis} onClick={() => setDia(i)}>
                  {d.replace(/\s*-?feira$/i, '').slice(0, 3)}
                  <i className={choqueNoDia(i) ? 'err' : aulasDoDia(i) ? 'tem' : ''} />
                </button>
              ))}
            </div>
          )}
          {sel ? (
            <div className="dica">
              Marcando horários de <b>{sel.codigo} {sel.nome}</b>
              {parteAtual ? <span className="chips" role="group" aria-label="Parte">{sel.partes!.map(p => {
                const e = aulasEsperadasParte(c, sel, p)
                return <button key={p.id} type="button" className="chip" aria-pressed={p.id === parteAtual.id} onClick={() => setParteSel(p.id)}>{p.nome} <span className="num">{p.horarios.length}{e ? `/${e}` : ''}</span></button>
              })}</span>
                : <span className="num">· {sel.horarios.length}{aulasEsperadas(c, sel) ? ` de ${aulasEsperadas(c, sel)}` : ''} aulas na semana</span>}
              <span className="muted">Clique nas células para marcar ou desmarcar.</span>
              <button className="btn sm" onClick={() => setAulaSel(null)}>Concluir (Esc)</button>
            </div>
          ) : movido ? (
            <div className="dica">Feito: <b>{movido}</b>. Use Desfazer para voltar.</div>
          ) : null}
          {aviso && <div className="dica" style={{ background: 'var(--warn-bg)' }}>{aviso}<button className="btn sm" onClick={() => setAviso(null)}>OK</button></div>}
          <GradeTabela
            situacaoPara={situacaoPara}
            focoExterno={doPainel}
            onInserir={(aulaId, cel) => {
              setDoPainel(null)
              const a = sem.aulas.find(x => x.id === aulaId)
              if (!a) return
              if (moduloDe(c, a) && !aulasEsperadas(c, a)) { setAviso(`${a.codigo} ${a.nome} ainda não tem início e fim, então o app não sabe quantas aulas incluir. Informe em “Datas dos módulos” ou clique no componente e marque as células.`); return }
              // com partes, entra a primeira parte que ainda tem aulas a marcar
              const parte = a.partes?.find(p => aulasEsperadasParte(c, a, p) > p.horarios.length)
              const base = parte ?? a
              const faltam = (parte ? aulasEsperadasParte(c, a, parte) : aulasEsperadas(c, a)) - base.horarios.length
              if (faltam <= 0) { setAviso(`${a.codigo} ${a.nome} já tem todas as aulas da semana. Para mudar o dia ou o horário, arraste o bloco no quadro.`); return }
              const r = inserirBloco(c, base.horarios, cel, faltam)
              if (!r.inseridas) { setAviso('Esse horário já está marcado para o componente.'); return }
              mudarSem(s => { const x = s.aulas.find(y => y.id === aulaId); if (!x) return; (x.partes?.find(p => p.id === parte?.id) ?? x).horarios = r.horarios; sincronizar(x) })
              if (r.inseridas < faltam) setAviso(`${r.inseridas} de ${faltam} aulas incluídas: o turno acabou. Arraste de novo para colocar as outras ${faltam - r.inseridas}.`)
              else { setAviso(null); setMovido(`${a.codigo} ${a.nome}${parte ? ` · ${parte.nome}` : ''}: ${r.inseridas} aulas a partir de ${rotuloCelula(c, cel)}`) }
            }}
            onMover={(aulaId, de, para) => {
              const a = sem.aulas.find(x => x.id === aulaId)
              if (!a) return
              const naCel = partesNaCelula(a, de)
              const parte = naCel.find(p => p.id === parteAtual?.id) ?? naCel[0]
              const r = moverBloco(c, (parte ?? a).horarios, de, para)
              if ('erro' in r) { setAviso(r.erro); return }
              setAviso(null)
              mudarSem(s => { const x = s.aulas.find(y => y.id === aulaId); if (!x) return; (x.partes?.find(p => p.id === parte?.id) ?? x).horarios = r.horarios; sincronizar(x) })
              setMovido(`${a.codigo} ${a.nome}: ${rotuloCelula(c, de)} → ${rotuloCelula(c, para)}`)
            }}
            cor={corTurma(c, turma)} proj={proj} aulas={aulasQuadro} turnos={turnosVis} dias={estreito ? [diaVis] : undefined} conflitos={conflitos} selecionada={aulaSel} pintando={!!sel}
            onCelula={(cel, as) => {
              if (sel) return alternarHorario(sel.id, cel, parteAtual?.id)
              if (as.length) { setParteSel(partesNaCelula(as[0], cel)[0]?.id ?? null); return setAulaSel(as[0].id) }
              abrirEditor(null, { turmaId: turma.id, horario: cel })
            }}
          />
          {ocultosComAula.length > 0 && (
            <button className="turnos-ocultos aviso" onClick={() => setTurnos([...turnos, ...ocultosComAula.map(t => t.id)])}>
              {ocultosComAula.map(t => `${t.nome} (${aulasNoTurno(t.id)} aulas)`).join(' e ')} escondido{ocultosComAula.length > 1 ? 's' : ''} · mostrar
            </button>
          )}
          {ocultosComAula.length === 0 && ocultosVazios.length > 0 && (
            <button className="turnos-ocultos" onClick={() => setTurnos([...turnos, ...ocultosVazios.map(t => t.id)])}>
              {ocultosVazios.map((t, i) => i ? t.nome.toLowerCase() : t.nome).join(' e ')} sem aulas desta turma · mostrar
            </button>
          )}
          <LegendaGrade />
          {!sel && !estreito && <p className="dica-rodape">Clique num componente do painel para marcar horários, ou arraste-o para o quadro. Arraste um bloco para mudar o dia ou o horário. Teclado: setas navegam, Enter marca, Alt + setas movem o bloco.</p>}
          {turma.nota && <p className="nota-turma">{turma.nota}</p>}
        </section>

        {recC ? (
          <aside className="painel-mini">
            <button className="btn-painel" onClick={() => setRecC(false)} title="Mostrar componentes da turma" aria-label="Mostrar componentes da turma">«</button>
            <button className="vertical" onClick={() => setRecC(false)}>Componentes ({ordenadas.length})</button>
            <button className="btn-painel" onClick={() => abrirEditor(null, { turmaId: turma.id })} title="Incluir componente" aria-label="Incluir componente">+</button>
          </aside>
        ) : (
          <aside className="painel-lado">
            <section className="painel-comp">
              <header>
                <div>
                  <h3>Componentes da turma</h3>
                  <small className="muted num">{ordenadas.length} ofertado{ordenadas.length === 1 ? '' : 's'}{esperadas ? ` · ${marcadas}${aulasQuadro.some(a => moduloDe(c, a) && !aulasEsperadas(c, a)) ? '' : ` de ${esperadas}`} aulas marcadas${modAtual ? ' nesta época' : ''}` : ''}</small>
                </div>
                <button className="btn sm" onClick={() => abrirEditor(null, { turmaId: turma.id })}>+ Incluir</button>
              </header>
              {ordenadas.length === 0 && <p className="muted" style={{ margin: 0 }}>Nenhum componente ainda. Use “+ Incluir” ou as obrigatórias da matriz abaixo.</p>}
              {ordenadas.filter(a => !a.moduloLivre).map(a => cartao(a))}
              {ordenadas.some(a => a.moduloLivre) && <div className="rot-painel">Módulo livre (sem horário fixo)</div>}
              {ordenadas.filter(a => a.moduloLivre).map(a => cartao(a))}
            </section>

            {naoOfertadas.length > 0 && (
              <section className="painel-fora">
                <h4>{naoOfertadas.length} obrigatória{naoOfertadas.length > 1 ? 's' : ''} do {per}º semestre fora da oferta</h4>
                {naoOfertadas.slice(0, 4).map(x => (
                  <div key={x.codigo} className="fora-item">
                    <div><b>{x.nome}</b><small className="mono">{x.codigo} · {x.ch}h</small></div>
                    <button className="btn sm pri" onClick={() => abrirEditor(null, { turmaId: turma.id, codigo: x.codigo, nome: x.nome, ch: x.ch })}>Ofertar</button>
                  </div>
                ))}
                {naoOfertadas.length > 4 && <small className="muted">e mais {naoOfertadas.length - 4} — veja a aba Matriz.</small>}
              </section>
            )}

            {daTurma.length > 0 && (
              <section className="painel-pend">
                <h4>Nesta turma</h4>
                {daTurma.slice(0, 4).map(p => (
                  <button key={p.id} className={`pend-item ${p.nivel}`} onClick={() => p.tipo === 'Módulo sem datas' || p.tipo === 'Fim do módulo antes do início' ? setDatasAberto(true) : p.aulaIds?.[0] && setAulaSel(p.aulaIds[0])}>
                    <b>{p.tipo}</b>
                    <small>{p.detalhe ?? p.texto}</small>
                  </button>
                ))}
                {daTurma.length > 4 && <small className="muted">e mais {daTurma.length - 4} na aba Pendências.</small>}
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}

/** true quando a tela é estreita (celular). */
export function useEstreito(px = 760) {
  const q = `(max-width: ${px}px)`
  const [v, setV] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const m = matchMedia(q)
    const h = () => setV(m.matches)
    m.addEventListener('change', h)
    return () => m.removeEventListener('change', h)
  }, [q])
  return v
}
