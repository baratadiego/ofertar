import { useMemo, useState } from 'react'
import type { Aula, Avisar, Docente, Problema, Projeto, Semestre, Versao } from '../lib/types'
import { corTurma, diferencas, distribuicaoCH, norm, validar, type LinhaCH, minimoEnsino, matrizDaTurma, nomeDocente, periodoDaTurma, resumoHorarios, rotuloTurma, turmaCurta, uid } from '../lib/model'
import { csvCargaHoraria, gerarDocx, gerarHorarioDocente, gerarQuadroDepartamento, memorandoADefinir } from '../lib/exportar'
import { gerarHorarioDocentePdf, gerarPdf, gerarQuadroDepartamentoPdf } from '../lib/exportarPdf'
import { baixar } from '../lib/storage'
import { Campo, Modal, Vazio } from './ui'
import { GradeTabela, type Preset } from './Grade'
import { horariosDoDocente, partesDoDocente, vistaDoDocente } from '../lib/partes'
import { aulasNaSemana, coincidem, datasValidas, gruposSimultaneos, moduloDe, ordemTurmas, periodoDaAula, rotuloIngresso } from '../lib/modular'
import { Icone } from './Icones'

type MudarSem = (fn: (s: Semestre, p: Projeto) => void) => void
type Mudar = (fn: (p: Projeto) => void) => void

// Horário de um docente (do curso ou de outro colegiado) em um modal
function HorarioDocenteModal({ proj, sem, docente: d, onFechar, onEditar, irPara }: { proj: Projeto; sem: Semestre; docente: Docente; onFechar: () => void; onEditar: () => void; irPara: (turmaId: string, aulaId?: string) => void }) {
  const c = proj.config
  const [copiado, setCopiado] = useState(false)
  const itens = useMemo(() => sem.aulas.filter(a => a.alocacao.some(x => x.docente === d.id))
    // com partes, o docente vê só os horários das partes em que está
    .map(a => ({ aula: vistaDoDocente(a, d.id), ch: a.alocacao.filter(x => x.docente === d.id).reduce((t, x) => t + (+x.ch || 0), 0), parte: partesDoDocente(a, d.id) }))
    .sort((a, b) => a.aula.codigo.localeCompare(b.aula.codigo)), [sem.aulas, d.id])
  const aulas = itens.map(i => i.aula)
  const naGrade = aulas.filter(a => !a.moduloLivre && a.horarios.length)
  const turnos = c.turnos.filter(tn => naGrade.some(a => a.horarios.some(h => tn.slots.some(sl => h.endsWith('-' + sl.id))))).map(t => t.id)
  // choques: a mesma célula ocupada por dois componentes diferentes do docente
  const conflitos = useMemo(() => {
    const vistos = new Map<string, Aula[]>()
    for (const a of naGrade) for (const h of new Set(a.horarios)) vistos.set(h, [...(vistos.get(h) ?? []), a])
    return new Set([...vistos].filter(([, as]) => gruposSimultaneos(c, as).length).map(([h]) => h))
  }, [naGrade, c])
  const emChoque = new Set(naGrade.filter(a => a.horarios.some(h => conflitos.has(h))).map(a => a.id))
  const slotsSemana = aulasNaSemana(c, naGrade)
  const diasIdx = c.dias.map((_, i) => i).filter(i => naGrade.some(a => a.horarios.some(h => h.startsWith(i + '-'))))
  const turnosNomes = c.turnos.filter(t => turnos.includes(t.id)).map(t => t.nome.toLowerCase())
  const graduacao = itens.reduce((t, i) => t + i.ch, 0)
  const externo = d.vinculo === 'externo'
  const pos = sem.chPos?.[d.id] ?? 0
  const prevista = sem.chPrevista?.[d.id] ?? 0
  const total = graduacao + (externo ? 0 : pos)
  const min = minimoEnsino(c)
  const abaixo = !externo && d.situacao === 'ativo' && !sem.reducaoPaid?.[d.id] && total < min
  const colegiados = [...new Set(aulas.map(a => a.colegiado).filter(Boolean))]
  const nome = `${d.tratamento} ${d.nome}`.trim()
  const escala = Math.max(min * 2, prevista, total, 60)
  const pct = (v: number) => `${Math.min(100, (v / escala) * 100)}%`
  const cor = (a: Aula) => { const t = sem.turmas.find(x => x.id === a.turmas[0]); return t ? corTurma(c, t).forte : 'var(--muted)' }

  const resumo = [
    `${nome} — horário ${sem.rotulo} (${c.sigla || c.curso})`,
    ...itens.map(({ aula: a, ch, parte }) => `${a.codigo} ${a.nome}${parte ? ` (${parte})` : ''} · ${a.turmas.map(x => turmaCurta(c, x)).join(' + ')} · ${ch}h · ${a.moduloLivre ? 'módulo livre' : resumoHorarios(c, a.horarios) || 'sem horário'}${moduloDe(c, a) ? ` · ${periodoDaAula(c, a, true)}` : ''}`),
    `Total no curso: ${graduacao}h`,
  ].join('\n')
  const copiar = async () => { try { await navigator.clipboard.writeText(resumo); setCopiado(true); setTimeout(() => setCopiado(false), 1800) } catch { /* sem permissão de área de transferência */ } }
  const arq = `Horario_${(d.curto || d.nome).replace(/\s+/g, '_')}_${sem.rotulo.replace(/\W+/g, '_')}`

  return (
    <Modal titulo={`${nome} · horário ${sem.rotulo}`} onClose={onFechar} largura={1180}
      extra={<div className="pills">
        <span className={`pill ${externo ? 'info' : 'acc'}`}>{externo ? 'Outro colegiado' : 'Docente do curso'}</span>
        {d.situacao !== 'ativo' && <span className="pill err">{d.situacao === 'afastado' ? 'Afastado' : 'Dispensado'}</span>}
        {conflitos.size > 0 && <span className="pill err">Choque em {conflitos.size} {conflitos.size === 1 ? 'horário' : 'horários'}</span>}
        {abaixo && <span className="pill warn">Abaixo do mínimo · faltam {min - total}h</span>}
        {externo && colegiados.length > 0 && <span className="muted" style={{ fontSize: 13 }}>{colegiados.join(' · ')}</span>}
      </div>}
      rodape={<>
        <button className="btn" onClick={onEditar}>Editar docente</button>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={copiar} title="Copia a lista de componentes e horários, para enviar ao docente"><Icone nome="copiar" />{copiado ? 'Copiado ✓' : 'Copiar resumo'}</button>
          <button className="btn" disabled={!itens.length} onClick={async () => baixar(await gerarHorarioDocente(proj, sem, d.id), arq + '.docx')} title="Baixa o horário do docente em Word">Word</button>
          <button className="btn" disabled={!itens.length} onClick={() => baixar(gerarHorarioDocentePdf(proj, sem, d.id), arq + '.pdf')} title="Baixa o horário do docente em PDF">PDF</button>
          <button className="btn pri" onClick={onFechar}>Fechar</button>
        </span>
      </>}>
      <div className="hd-corpo">
        <div className="hd-lado">
          <div className="hd-gauge">
            <div className="hd-gauge-top"><b className={abaixo ? 'warn' : ''}>{total}h</b><span className="muted">{externo ? 'neste curso' : prevista && prevista !== min ? `mín. ${min}h · prevista ${prevista}h` : `mín.${prevista === min ? ' e prevista' : ''} ${min}h`}</span></div>
            <div className="regua-barra" aria-hidden="true">
              {itens.map(({ aula: a, ch }) => <i key={a.id} style={{ width: pct(ch), background: cor(a) }} />)}
              {!externo && pos > 0 && <i className="pos" style={{ width: pct(pos) }} />}
              {!externo && <span className="min" style={{ left: pct(min) }} />}
              {prevista > 0 && <span className="prev" style={{ left: pct(prevista) }} />}
            </div>
            <dl>
              <dt>{externo ? 'CH neste curso' : 'Graduação'}</dt><dd>{graduacao}h</dd>
              {!externo && <><dt>Pós-graduação</dt><dd>{pos ? `${pos}h` : '—'}</dd></>}
              {!externo && <><dt>Prevista (PAID)</dt><dd className={prevista && prevista !== total ? 'warn' : ''}>{prevista ? `${prevista}h` : '—'}</dd></>}
              <dt>Aulas na grade</dt><dd>{slotsSemana} h/a por semana</dd>
              <dt>Dias</dt><dd>{diasIdx.length ? diasIdx.map(i => c.dias[i].replace(' feira', '')).join(', ') + (turnosNomes.length ? ' · ' + turnosNomes.join(' e ') : '') : '—'}</dd>
            </dl>
          </div>
          <h4 className="hd-tit">Componentes</h4>
          {itens.length === 0 && <p className="muted" style={{ margin: 0 }}>Nenhum componente neste semestre.</p>}
          {itens.map(({ aula: a, ch, parte }) => (
            <div key={a.id} className={`hd-comp ${emChoque.has(a.id) ? 'choque' : ''}`}>
              <div className="hd-comp-l1"><i style={{ background: cor(a) }} /><span className="mono muted">{a.codigo}</span><b>{a.nome}{parte && <span className="muted"> · {parte}</span>}</b><span className="num">{ch}h</span></div>
              <div className="muted hd-comp-l2">{a.turmas.map(x => turmaCurta(c, x)).join(' + ')}{a.turmas[0] && sem.turmas.find(t => t.id === a.turmas[0]) ? ` · ${periodoDaTurma(sem, sem.turmas.find(t => t.id === a.turmas[0])!)}º` : ''} · {a.moduloLivre ? 'módulo livre' : resumoHorarios(c, a.horarios) || <span className="warn">sem horário</span>}{moduloDe(c, a) ? <b> · {periodoDaAula(c, a)}</b> : null}</div>
              {a.alocacao.length > 1 && <div className="muted hd-comp-l2">com {a.alocacao.filter(x => x.docente !== d.id).map(x => nomeDocente(proj.docentes.find(y => y.id === x.docente))).join(', ')}</div>}
              {a.turmas[0] && <button className="lnk" onClick={() => irPara(a.turmas[0], a.id)}>Ver na grade →</button>}
            </div>
          ))}
          {(d.indisponivel?.length ?? 0) > 0 && <div className="muted" style={{ fontSize: 13 }}>Indisponível: {c.dias.flatMap((dia, i) => c.turnos.filter(tn => d.indisponivel!.includes(`${i}-${tn.id}`)).map(tn => `${dia.replace(' feira', '')} ${tn.nome.toLowerCase()}`)).join(', ')}</div>}
        </div>
        <div className="hd-grade">
          {turnos.length > 0
            ? <GradeTabela proj={proj} aulas={naGrade} turnos={turnos} conflitos={conflitos} mostrarTurma />
            : <p className="muted" style={{ margin: 0 }}>Nenhum componente deste docente tem horário na grade{aulas.some(a => a.moduloLivre) ? ' (só módulo livre)' : ''}.</p>}
          {turnos.length > 0 && turnos.length < c.turnos.length && <div className="muted hd-nota">{c.turnos.filter(t => !turnos.includes(t.id)).map(t => t.nome).join(' e ')} sem aulas deste docente</div>}
        </div>
      </div>
    </Modal>
  )
}

// =============== DOCENTES ===============
type FiltroDoc = 'todos' | 'abaixo' | 'diverge' | 'sem-prevista' | 'confere'

/** texto de situação da linha na régua de carga */
function situacaoLinha(l: LinhaCH, min: number): { txt: string; cls: string } {
  const extras = [l.funcao, l.pos ? `${l.pos}h na pós` : '', l.reducao ? 'Redução PAID' : ''].filter(Boolean)
  const base = l.abaixoMinimo ? { txt: `Abaixo do mínimo · faltam ${min - l.total}h`, cls: 'warn' }
    : l.status === 'diverge' ? { txt: `Diverge da prevista (${l.prevista}h)`, cls: 'warn' }
    : l.status === 'confere' ? { txt: 'Confere com a prevista', cls: 'ok' }
    : { txt: 'Prevista em branco', cls: '' }
  if (l.status === 'confere' && extras.length) base.txt = 'Confere'
  return { txt: [base.txt, ...extras].join(' · '), cls: base.cls }
}

export function DocentesView({ proj, sem, mudar, mudarSem, irPara }: { proj: Projeto; sem: Semestre; mudar: Mudar; mudarSem: MudarSem; irPara: (turmaId: string, aulaId?: string) => void }) {
  const c = proj.config
  const min = minimoEnsino(c)
  const [filtro, setFiltro] = useState<FiltroDoc>('todos')
  const [aberto, setAberto] = useState<string | null>(null)
  const [horarioDe, setHorarioDe] = useState<Docente | null>(null)
  const [editando, setEditando] = useState<Docente | null>(null)
  const dist = useMemo(() => distribuicaoCH(proj, sem), [proj, sem])
  const passa = (l: LinhaCH, f: FiltroDoc) => f === 'todos' || (f === 'abaixo' ? l.abaixoMinimo : l.status === f)
  const linhas = dist.comAulas.filter(l => passa(l, filtro))
  const filtros: [FiltroDoc, string][] = [['todos', 'Todos'], ['abaixo', `Abaixo de ${min}h`], ['diverge', 'Divergem da prevista'], ['sem-prevista', 'Prevista em branco'], ['confere', 'Conferem']]
  const externos = proj.docentes.filter(d => d.vinculo === 'externo').map(d => ({ d, aulas: sem.aulas.filter(a => a.alocacao.some(x => x.docente === d.id)) })).filter(x => x.aulas.length)
  const novo = () => setEditando({ id: uid('d'), nome: '', curto: '', tratamento: 'Prof.', vinculo: 'curso', situacao: 'ativo', obs: '' })
  // escala comum: de 0 até o dobro do mínimo (ou o maior total), em passos de 60h
  const maior = Math.max(min * 2, ...dist.comAulas.map(l => Math.max(l.total, l.prevista)))
  const escala = Math.ceil(maior / 60) * 60
  const pct = (v: number) => `${Math.min(100, (v / escala) * 100)}%`
  const marcas = Array.from({ length: escala / 60 + 1 }, (_, i) => i * 60)
  const turmasUsadas = sem.turmas.filter(t => sem.aulas.some(a => a.turmas[0] === t.id && a.alocacao.length)).sort(ordemTurmas)
  const corAula = (a: Aula) => { const t = sem.turmas.find(x => x.id === a.turmas[0]); return t ? corTurma(c, t) : null }
  const inpFuncao = (id: string, nome: string) => <input className="inp" style={{ width: 150 }} aria-label={`Função de ${nome}`} value={sem.funcoes?.[id] ?? ''} placeholder="—" onChange={e => mudarSem(s => { s.funcoes = { ...s.funcoes, [id]: e.target.value } })} />
  const inpPos = (id: string, nome: string, v: number) => <input className="inp num" type="number" min={0} step={15} title="CH de ensino na pós-graduação neste semestre" aria-label={`CH na pós-graduação de ${nome}`} value={v || ''} placeholder="—" onChange={e => mudarSem(s => { s.chPos = { ...s.chPos, [id]: +e.target.value } })} />
  const inpPrev = (id: string, nome: string, v: number, cls = '') => <input className={`inp num ${cls}`} type="number" min={0} step={15} aria-label={`CH prevista de ${nome}`} title="CH prevista no PAID" value={v || ''} placeholder="—" onChange={e => mudarSem(s => { s.chPrevista = { ...s.chPrevista, [id]: +e.target.value } })} />
  const chkReducao = (l: LinhaCH) => <label className="check" title="Redução de carga pela Res. PAID art. 50 §1 — dispensa o mínimo de ensino"><input type="checkbox" checked={l.reducao} onChange={e => mudarSem(s => { s.reducaoPaid = { ...s.reducaoPaid, [l.docente.id]: e.target.checked } })} /> Redução PAID (art. 50 §1)</label>
  const btnIco = (rot: string, ico: 'horario' | 'editar', fn: () => void, off = false) => (
    <button className="btn ico-q" onClick={fn} disabled={off} title={rot} aria-label={rot}>
      {ico === 'horario'
        ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" /></svg>
        : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>}
    </button>
  )

  return (
    <div className="doc-layout">
      <section className="bloco doc-main">
        <header className="doc-cab">
          <div>
            <h3>Carga de ensino por docente</h3>
            <p className="muted">Graduação + pós neste semestre, na mesma régua. A linha laranja marca o mínimo de {min}h; o traço escuro, a CH prevista.</p>
          </div>
          <button className="btn pri" onClick={novo}><Icone nome="mais" />Docente</button>
        </header>
        <div className="doc-filtros" role="group" aria-label="Filtrar docentes">
          {filtros.map(([k, n]) => {
            const qt = dist.comAulas.filter(l => passa(l, k)).length
            return <button key={k} aria-pressed={filtro === k} className={k === 'abaixo' || k === 'diverge' ? (qt ? 'warn' : '') : k === 'confere' ? 'ok' : ''} onClick={() => setFiltro(k)}><b>{qt}</b><span>{n}</span></button>
          })}
        </div>
        <div className="regua-tab" role="table" aria-label="Carga de ensino por docente">
          <div className="regua-lin cab" role="row">
            <span role="columnheader">Docente</span>
            <span role="columnheader" className="regua-esc" aria-label={`Escala de 0 a ${escala} horas`}>{marcas.map(m => <i key={m} style={{ left: pct(m) }} className={m === min ? 'min' : ''}>{m}h{m === min ? ' mín.' : ''}</i>)}</span>
            <span role="columnheader" className="r">Total</span>
            <span role="columnheader">Prevista</span>
            <span />
          </div>
          {linhas.length === 0 && <div className="vazio">Nenhum docente neste filtro.</div>}
          {linhas.map(l => {
            const st = situacaoLinha(l, min)
            const ab = aberto === l.docente.id
            return (
              <div key={l.docente.id} className={`regua-item ${ab ? 'aberto' : ''}`}>
                <div className="regua-lin" role="row">
                  <button className="regua-nome" role="cell" onClick={() => setAberto(ab ? null : l.docente.id)} aria-expanded={ab} title="Ver componentes, função e pós-graduação">
                    <b>{l.docente.tratamento} {l.docente.nome}</b><span className={st.cls}>{st.txt}</span>
                  </button>
                  <div role="cell" className="regua-barra" style={{ ['--min' as string]: pct(min) }} aria-label={`${l.graduacao}h na graduação${l.pos ? `, ${l.pos}h na pós` : ''}`}>
                    {l.itens.map(it => { const cr = corAula(it.aula); return <i key={it.aula.id} style={{ width: pct(it.ch), background: cr?.forte ?? 'var(--muted)' }} title={`${it.aula.codigo} ${it.aula.nome} · ${it.ch}h`}>{it.aula.codigo}</i> })}
                    {l.pos > 0 && <i className="pos" style={{ width: pct(l.pos) }} title={`Pós-graduação · ${l.pos}h`} />}
                    <span className="min" style={{ left: pct(min) }} />
                    {l.prevista > 0 && <span className="prev" style={{ left: pct(l.prevista) }} title={`Prevista ${l.prevista}h`} />}
                  </div>
                  <div role="cell" className="r regua-total"><b className={l.abaixoMinimo ? 'warn' : ''}>{l.total}h</b><span className="muted">{l.semanais} h/a</span></div>
                  <div role="cell">{inpPrev(l.docente.id, l.docente.nome, l.prevista, l.status === 'diverge' || l.abaixoMinimo ? 'warn' : '')}</div>
                  <div role="cell" className="regua-acoes">
                    {btnIco('Horário', 'horario', () => setHorarioDe(l.docente), !l.itens.length)}
                    {btnIco('Editar docente', 'editar', () => setEditando(structuredClone(l.docente)))}
                  </div>
                </div>
                {ab && (
                  <div className="regua-det">
                    <div className="regua-comps">
                      {l.itens.map(it => (
                        <a key={it.aula.id} href="#" onClick={e => { e.preventDefault(); irPara(it.aula.turmas[0], it.aula.id) }}>
                          <i style={{ background: corAula(it.aula)?.forte ?? 'var(--muted)' }} /><span className="mono muted">{it.aula.codigo}</span> {it.aula.nome}
                          <span className="muted"> · {it.aula.turmas.map(x => turmaCurta(c, x)).join(' + ')} · {it.ch}h</span>
                        </a>
                      ))}
                    </div>
                    <div className="regua-campos">
                      <Campo rotulo="Função">{inpFuncao(l.docente.id, l.docente.nome)}</Campo>
                      <Campo rotulo="Pós-graduação (h)">{inpPos(l.docente.id, l.docente.nome, l.pos)}</Campo>
                      {chkReducao(l)}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <footer className="doc-rodape">
          <div className="legenda">
            {turmasUsadas.map(t => <span key={t.id}><i style={{ background: corTurma(c, t).forte }} />{turmaCurta(c, t.id)}</span>)}
            {dist.totalPos > 0 && <span><i className="pos" />Pós-graduação</span>}
            <span><i className="prev" />CH prevista (PAID)</span>
          </div>
          <span>Total do curso <b>{dist.totalGrad}h{dist.totalPos ? ` + ${dist.totalPos}h na pós` : ''}</b></span>
        </footer>
      </section>

      <aside className="doc-lado">
        <section className="bloco">
          <header><h3>Afastados e dispensados</h3><span className={`badge ${dist.indisponiveis.some(l => l.itens.length) ? 'err' : ''}`}>{dist.indisponiveis.length}</span></header>
          {dist.indisponiveis.length === 0 && <p className="muted lado-vazio">Nenhum docente afastado ou dispensado.</p>}
          {dist.indisponiveis.map(l => (
            <div key={l.docente.id} className="lado-item">
              <div>
                <b>{l.docente.tratamento} {l.docente.nome}</b>
                <span className={l.itens.length ? 'err' : 'muted'}>{l.docente.obs || (l.docente.situacao === 'afastado' ? 'Afastado' : 'Dispensado')}{l.itens.length ? ` · ainda alocad${l.docente.tratamento === 'Profa.' ? 'a' : 'o'} em ${l.itens.length} componente${l.itens.length > 1 ? 's' : ''}` : ' · sem componentes'}</span>
                {l.itens.length > 0 && <small className="mono muted">{l.itens.map(i => i.aula.codigo).join(' · ')}</small>}
              </div>
              {l.itens.length > 0
                ? <button className="btn sm" onClick={() => irPara(l.itens[0].aula.turmas[0], l.itens[0].aula.id)} title="Abrir o primeiro componente na grade para trocar o docente">Trocar</button>
                : <button className="btn sm ghost" onClick={() => setEditando(structuredClone(l.docente))}>Editar</button>}
            </div>
          ))}
        </section>
        <section className="bloco">
          <header><h3>Sem ensino em {sem.rotulo}</h3><span className={`badge ${dist.semAlocacao.some(l => l.abaixoMinimo) ? 'warn' : ''}`}>{dist.semAlocacao.length}</span></header>
          {dist.semAlocacao.length === 0 && <p className="muted lado-vazio">Todos os docentes ativos têm componentes.</p>}
          {dist.semAlocacao.map(l => {
            const ab = aberto === 'sem-' + l.docente.id
            return (
              <div key={l.docente.id} className="lado-item">
                <div>
                  <b>{l.docente.tratamento} {l.docente.nome}</b>
                  <span className={l.abaixoMinimo || l.status === 'funcao-sem-componente' ? 'warn' : 'muted'}>{[l.funcao || 'Sem função registrada', l.status === 'funcao-sem-componente' ? 'função sem componente' : '', l.abaixoMinimo ? `não cumpre o mínimo de ${min}h` : '', l.reducao ? 'redução PAID' : ''].filter(Boolean).join(' · ')}</span>
                  {ab && <div className="regua-campos">
                    <Campo rotulo="Função">{inpFuncao(l.docente.id, l.docente.nome)}</Campo>
                    <Campo rotulo="Pós (h)">{inpPos(l.docente.id, l.docente.nome, l.pos)}</Campo>
                    {chkReducao(l)}
                  </div>}
                </div>
                <button className="btn sm" aria-expanded={ab} onClick={() => setAberto(ab ? null : 'sem-' + l.docente.id)}>{ab ? 'Fechar' : 'Detalhes'}</button>
              </div>
            )
          })}
        </section>
        <section className="bloco">
          <header><h3>De outros colegiados</h3><span className="badge">{externos.length}</span></header>
          {externos.length === 0 && <p className="muted lado-vazio">Nenhum docente externo alocado neste semestre.</p>}
          {externos.map(({ d, aulas }) => (
            <div key={d.id} className="lado-item">
              <div>
                <b>{d.tratamento} {d.nome}</b>
                <span className="muted">{[d.obs, ...aulas.map(a => `${a.codigo} ${a.nome} · ${a.alocacao.filter(x => x.docente === d.id).reduce((t, x) => t + (+x.ch || 0), 0)}h`)].filter(Boolean).join(' · ')}</span>
              </div>
              <button className="btn sm" onClick={() => setHorarioDe(d)}>Horário</button>
            </div>
          ))}
        </section>
      </aside>

      {horarioDe && <HorarioDocenteModal proj={proj} sem={sem} docente={horarioDe} onFechar={() => setHorarioDe(null)} onEditar={() => { setEditando(structuredClone(horarioDe)); setHorarioDe(null) }} irPara={(t, a) => { setHorarioDe(null); irPara(t, a) }} />}
      {editando && <DocenteModal config={proj.config} docente={editando} existe={proj.docentes.some(d => d.id === editando.id)}
        emUso={proj.semestres.flatMap(s => s.aulas.filter(a => a.alocacao.some(x => x.docente === editando.id)).map(a => `${a.codigo} (${s.rotulo})`))}
        onFechar={() => setEditando(null)}
        onSalvar={d => { mudar(p => { const i = p.docentes.findIndex(x => x.id === d.id); if (i >= 0) p.docentes[i] = d; else p.docentes.push(d) }); setEditando(null) }}
        onExcluir={id => { mudar(p => { p.docentes = p.docentes.filter(x => x.id !== id) }); setEditando(null) }} />}
    </div>
  )
}

function DocenteModal({ config: c, docente, existe, emUso, onSalvar, onExcluir, onFechar }: { config: Projeto['config']; docente: Docente; existe: boolean; emUso: string[]; onSalvar: (d: Docente) => void; onExcluir: (id: string) => void; onFechar: () => void }) {
  const [d, setD] = useState(docente)
  const [conf, setConf] = useState(false)
  return (
    <Modal titulo={existe ? 'Editar docente' : 'Novo docente'} onClose={onFechar} largura={600} rodape={<>
      <div>{existe && (emUso.length ? <span className="bloqueio" title={emUso.join(', ')}>Não dá para excluir: alocad{d.tratamento === 'Profa.' ? 'a' : 'o'} em {emUso.slice(0, 3).join(', ')}{emUso.length > 3 ? ` e mais ${emUso.length - 3}` : ''}. Troque nesses componentes ou marque como afastado.</span> : conf ? <span className="confirma">Excluir do cadastro? <button className="btn sm danger" onClick={() => onExcluir(d.id)}>Excluir</button></span> : <button className="btn danger" onClick={() => setConf(true)}>Excluir</button>)}</div>
      <div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={onFechar}>Cancelar</button><button className="btn pri" disabled={!d.nome.trim()} onClick={() => onSalvar({ ...d, curto: d.curto.trim() || d.nome.split(' ').slice(0, 2).join(' ') })}>Salvar</button></div>
    </>}>
      <Campo rotulo="Nome completo"><input className="inp" id="dc-nome" value={d.nome} onChange={e => setD({ ...d, nome: e.target.value })} /></Campo>
      <div className="linha">
        <Campo rotulo="Nome na grade"><input className="inp" id="dc-curto" value={d.curto} placeholder="Ex.: Raphaelle" onChange={e => setD({ ...d, curto: e.target.value })} /></Campo>
        <Campo rotulo="Tratamento" style={{ flex: '0 0 110px' }}><select className="inp" value={d.tratamento} onChange={e => setD({ ...d, tratamento: e.target.value })}><option>Prof.</option><option>Profa.</option><option value="">—</option></select></Campo>
      </div>
      <div className="linha">
        <Campo rotulo="Vínculo"><select className="inp" value={d.vinculo} onChange={e => setD({ ...d, vinculo: e.target.value as Docente['vinculo'] })}><option value="curso">Docente do curso</option><option value="externo">Externo (outro colegiado)</option></select></Campo>
        <Campo rotulo="Situação"><select className="inp" value={d.situacao} onChange={e => setD({ ...d, situacao: e.target.value as Docente['situacao'] })}><option value="ativo">Ativo</option><option value="afastado">Afastado</option><option value="dispensado">Dispensado do ensino</option></select></Campo>
      </div>
      <Campo rotulo="Observação"><input className="inp" id="dc-obs" value={d.obs} onChange={e => setD({ ...d, obs: e.target.value })} placeholder="Ex.: afastamento até 2027.1" /></Campo>
      <div>
        <div className="rot-campo" style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>Disponibilidade</div>
        <p className="muted" style={{ margin: '0 0 6px', fontSize: 12.5 }}>Marque os dias e turnos em que o docente <b>não</b> pode dar aula. A grade avisa quando um horário cair nesses períodos.</p>
        <table className="disp">
          <thead><tr><th></th>{c.dias.map(x => <th key={x}>{x.replace(' feira', '')}</th>)}</tr></thead>
          <tbody>{c.turnos.map(tn => (
            <tr key={tn.id}><th>{tn.nome}</th>{c.dias.map((_, i) => {
              const k = `${i}-${tn.id}`
              const off = (d.indisponivel ?? []).includes(k)
              return <td key={k}><button type="button" className={off ? 'off' : ''} aria-pressed={off} aria-label={`${c.dias[i]}, ${tn.nome}: ${off ? 'indisponível' : 'disponível'}`}
                onClick={() => setD({ ...d, indisponivel: off ? (d.indisponivel ?? []).filter(x => x !== k) : [...(d.indisponivel ?? []), k] })}>{off ? 'Não' : '✓'}</button></td>
            })}</tr>
          ))}</tbody>
        </table>
      </div>
    </Modal>
  )
}

// =============== MATRIZ ===============
/** rótulo do semestre em que a turma cursa (ou cursou) o período k */
function semestreDoPeriodo(sem: Semestre, per: number, k: number) {
  const idx = sem.ano * 2 + (sem.periodo - 1) + (k - per)
  return `${Math.floor(idx / 2)}.${(idx % 2) + 1}`
}

export function MatrizView({ proj, sem, turmaSel, setTurmaSel, abrirEditor }: { proj: Projeto; sem: Semestre; turmaSel: string; setTurmaSel: (id: string) => void; abrirEditor: (id: string | null, preset?: Preset) => void }) {
  const c = proj.config
  const turma = sem.turmas.find(t => t.id === turmaSel) ?? sem.turmas[0]
  const [soPeriodo, setSoPeriodo] = useState(false)
  if (!turma) return <Vazio titulo="Nenhuma turma neste semestre" texto="Crie as turmas em Configurações → Semestre e turmas. Cada turma usa a matriz do seu ano de ingresso." />
  const turmas = [...sem.turmas].sort(ordemTurmas)
  const faltando = (t: typeof turma) => {
    const mt = matrizDaTurma(c, t); if (!mt) return 0
    const p = periodoDaTurma(sem, t)
    const of = new Set(sem.aulas.filter(a => a.turmas.includes(t.id)).map(a => a.codigo))
    return mt.componentes.filter(x => x.nivel === p && x.natureza === 'obrigatoria' && !of.has(x.codigo)).length
  }
  const m = matrizDaTurma(c, turma)
  const per = periodoDaTurma(sem, turma)
  const ofertas = new Map(sem.aulas.filter(a => a.turmas.includes(turma.id)).map(a => [a.codigo, a]))
  const foraMatriz = sem.aulas.filter(a => a.turmas.includes(turma.id) && !(m?.componentes ?? []).some(x => x.codigo === a.codigo))
  const obrigAgora = (m?.componentes ?? []).filter(x => x.nivel === per && x.natureza === 'obrigatoria')
  const ofertadasAgora = obrigAgora.filter(x => ofertas.has(x.codigo)).length
  const maxNivel = Math.max(c.niveis || 0, ...(m?.componentes ?? []).map(x => x.nivel))
  const niveis = soPeriodo ? [per] : Array.from({ length: maxNivel }, (_, i) => i + 1)
  const optativas = (m?.componentes ?? []).filter(x => !x.nivel)
  const estado = (codigo: string) => {
    const of = ofertas.get(codigo)
    if (!of) return null
    const docs = of.alocacao.map(a => proj.docentes.find(d => d.id === a.docente))
    if (!docs.length) return { cls: 'adef', txt: 'Docente a definir' }
    const fora = docs.find(d => d && d.situacao !== 'ativo')
    if (fora) return { cls: 'afast', txt: `${nomeDocente(fora)} · ${fora.situacao}` }
    return { cls: 'ok', txt: docs.map(d => nomeDocente(d)).join(', ') }
  }
  const IcoEstado = ({ cls }: { cls: string }) => <i className={`me-ico ${cls}`} aria-hidden="true" />

  return (
    <div className="secao matriz-pag">
      <nav className="turmas-abas" aria-label="Turmas">
        {turmas.map(t => {
          const f = faltando(t)
          return (
            <button key={t.id} className="turma-aba" aria-pressed={t.id === turma.id} onClick={() => setTurmaSel(t.id)} title={`${rotuloTurma(c, sem, t)}${f ? ` · ${f} obrigatória${f > 1 ? 's' : ''} fora da oferta` : ''}`}>
              <i style={{ background: corTurma(c, t).forte }} /><b>{rotuloTurma(c, sem, t, true)}</b><small>{periodoDaTurma(sem, t)}º</small>
              {f > 0 && <span className="badge warn">{f}</span>}
            </button>
          )
        })}
      </nav>
      {!m ? <Vazio titulo={`Sem matriz para ${turma.habilitacao} · ingresso ${rotuloIngresso(c, turma)}`} texto="Cadastre a matriz curricular em Configurações → Matrizes. Dá para importar do PDF do PPC ou de uma planilha." /> : (
        <section className="bloco percurso">
          <header className="percurso-cab">
            <div>
              <h3>Percurso da turma na matriz</h3>
              <p className="muted">{m.nome} · cada coluna é um período. A turma está no {per}º: é ali que as obrigatórias precisam estar ofertadas em {sem.rotulo}.</p>
            </div>
            <div className="percurso-prog">
              <div><span>Obrigatórias do {per}º ofertadas</span><b>{ofertadasAgora} de {obrigAgora.length}</b></div>
              <div className="trilho"><i style={{ width: obrigAgora.length ? `${(ofertadasAgora / obrigAgora.length) * 100}%` : 0 }} /></div>
            </div>
            <div className="tema seg" role="group" aria-label="Visualização">
              <button aria-pressed={!soPeriodo} onClick={() => setSoPeriodo(false)}>Percurso completo</button>
              <button aria-pressed={soPeriodo} onClick={() => setSoPeriodo(true)}>Só o {per}º período</button>
            </div>
          </header>
          <div className={`percurso-cols ${soPeriodo ? 'so' : ''}`} style={soPeriodo ? undefined : { gridTemplateColumns: niveis.map(k => k === per ? 'minmax(220px, 1.7fr)' : 'minmax(108px, 1fr)').join(' ') }}>
            {niveis.map(k => {
              const comps = m.componentes.filter(x => x.nivel === k)
              const agora = k === per
              return (
                <div key={k} className={`pcol ${agora ? 'agora' : k < per ? 'passado' : 'futuro'}`}>
                  <div className="pcol-cab"><b>{k}º período</b><span>{agora ? `agora · ${sem.rotulo}` : k < per ? `cursado em ${semestreDoPeriodo(sem, per, k)}` : `em ${semestreDoPeriodo(sem, per, k)}`}</span></div>
                  {comps.map(x => {
                    const e = estado(x.codigo)
                    if (!agora && !e) return <div key={x.codigo} className="pchip"><div><span className="mono">{x.codigo}</span><span className="num">{x.ch}h</span></div><span>{x.nome}</span></div>
                    if (!e) return (
                      <div key={x.codigo} className={`pcard ${x.natureza === 'obrigatoria' ? 'falta' : ''}`}>
                        <div className="pcard-l1"><IcoEstado cls="falta" /><span className="mono">{x.codigo}</span><span className="num">{x.ch}h</span></div>
                        <b>{x.nome}</b>
                        <span className="pcard-st warn">{x.natureza === 'obrigatoria' ? 'Obrigatória não ofertada' : 'Optativa · não ofertada'}</span>
                        <button className="btn sm pri" onClick={() => abrirEditor(null, { turmaId: turma.id, codigo: x.codigo, nome: x.nome, ch: x.ch })}><Icone nome="mais" />Ofertar nesta turma</button>
                      </div>
                    )
                    return (
                      <button key={x.codigo} className={`pcard ${e.cls}`} onClick={() => abrirEditor(ofertas.get(x.codigo)!.id)} title="Editar componente">
                        <div className="pcard-l1"><IcoEstado cls={e.cls} /><span className="mono">{x.codigo}</span><span className="num">{x.ch}h</span></div>
                        <b>{x.nome}</b>
                        <span className={`pcard-st ${e.cls === 'ok' ? '' : e.cls === 'adef' ? 'warn' : 'err'}`}>{e.txt}{!agora ? ` · ofertado em ${sem.rotulo}` : ''}</span>
                      </button>
                    )
                  })}
                  {agora && <button className="lnk" onClick={() => abrirEditor(null, { turmaId: turma.id })}>+ Optativa ou outro componente</button>}
                </div>
              )
            })}
          </div>
          {!soPeriodo && optativas.length > 0 && (
            <div className="percurso-opt">
              <b>Optativas da matriz</b>
              <div>{optativas.map(x => { const e = estado(x.codigo); return <span key={x.codigo} className={`pchip ${e ? 'of' : ''}`} title={e ? `Ofertada em ${sem.rotulo}: ${e.txt}` : undefined}><span className="mono">{x.codigo}</span> {x.nome} · {x.ch}h</span> })}</div>
            </div>
          )}
          <footer className="percurso-rod">
            <div className="legenda">
              <span><IcoEstado cls="ok" />Ofertado com docente</span>
              <span><IcoEstado cls="adef" />Docente a definir</span>
              <span><IcoEstado cls="afast" />Docente afastado</span>
              <span><IcoEstado cls="falta" />Obrigatória fora da oferta</span>
            </div>
            {foraMatriz.length > 0 && <span className="fora-nota">Fora da matriz desta turma: {foraMatriz.map(a => `${a.codigo || 'sem código'} ${a.nome}`).join(', ')} (remanescentes, equivalência ou código errado?)</span>}
          </footer>
        </section>
      )}
    </div>
  )
}

// =============== PENDÊNCIAS ===============
type ItemPend = Problema & { ids: string[] }
export function PendenciasView({ proj, sem, problemas, mudarSem, irPara, irDocentes, abrirEditor }: { proj: Projeto; sem: Semestre; problemas: Problema[]; mudarSem: MudarSem; irPara: (turmaId: string, aulaId?: string) => void; irDocentes: () => void; abrirEditor?: (id: string | null, preset?: Preset) => void }) {
  const c = proj.config
  const [txt, setTxt] = useState('')
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<string>('todos')
  const [todosAvisos, setTodosAvisos] = useState(false)
  // docente afastado: uma linha por docente, com os componentes em que está alocado
  const agrupar = (ps: Problema[]): ItemPend[] => {
    const outros = ps.filter(p => p.tipo !== 'Docente afastado ou dispensado').map(p => ({ ...p, ids: [p.id] }))
    const m = new Map<string, Problema[]>()
    for (const p of ps.filter(p => p.tipo === 'Docente afastado ou dispensado')) m.set(p.docenteId ?? p.id, [...(m.get(p.docenteId ?? p.id) ?? []), p])
    const afast = [...m].map(([did, qs]) => {
      const d = proj.docentes.find(x => x.id === did)
      const comps = qs.flatMap(q => q.aulaIds ?? []).map(id => sem.aulas.find(a => a.id === id)).filter(Boolean).map(a => `${a!.codigo} ${a!.nome}`)
      return { ...qs[0], ids: qs.map(q => q.id), texto: `${d ? nomeDocente(d) : did} (${d?.situacao ?? 'indisponível'}) está alocad${d?.tratamento === 'Profa.' ? 'a' : 'o'} em ${qs.length} componente${qs.length > 1 ? 's' : ''}`, detalhe: [comps.join(' · '), d?.obs].filter(Boolean).join(' — ') }
    })
    return [...afast, ...outros]
  }
  const itens = useMemo(() => agrupar(problemas), [problemas]) // eslint-disable-line react-hooks/exhaustive-deps
  const cientes = useMemo(() => {
    const ign = new Set(sem.ignorados ?? [])
    if (!ign.size) return []
    return agrupar(validar(proj, { ...sem, ignorados: [] }).filter(p => ign.has(p.id)))
  }, [proj, sem]) // eslint-disable-line react-hooks/exhaustive-deps
  const tipos = (nivelErro: boolean) => {
    const m = new Map<string, number>()
    for (const p of itens.filter(p => (p.nivel === 'erro') === nivelErro)) m.set(p.tipo, (m.get(p.tipo) ?? 0) + 1)
    return [...m].sort((a, b) => b[1] - a[1])
  }
  const nErro = itens.filter(p => p.nivel === 'erro').length
  const nConf = itens.length - nErro
  const texto = (p: ItemPend) => norm(`${p.texto} ${p.detalhe ?? ''} ${p.turmaId ? turmaCurta(c, p.turmaId) : ''}`)
  const visiveis = itens.filter(p => (filtro === 'todos' || p.tipo === filtro) && (!busca || texto(p).includes(norm(busca))))
  const erros = visiveis.filter(p => p.nivel === 'erro')
  const conferir = visiveis.filter(p => p.nivel !== 'erro')
  const LIM = 8
  const conferirVis = todosAvisos || filtro !== 'todos' || busca ? conferir : conferir.slice(0, LIM)
  const resto = conferir.slice(conferirVis.length)
  const restoTipos = [...resto.reduce((m, p) => m.set(p.tipo, (m.get(p.tipo) ?? 0) + 1), new Map<string, number>())].map(([t, n]) => `${t.toLowerCase()} (${n})`).join(', ')
  const feitos = sem.pendencias.filter(p => p.feito).length

  const local = (p: ItemPend) => {
    const t = p.turmaId ? sem.turmas.find(x => x.id === p.turmaId) : undefined
    const cor = t ? corTurma(c, t).forte : 'var(--muted)'
    if (p.ids.length > 1) { const ts = [...new Set(p.ids.flatMap(id => problemas.find(q => q.id === id)?.aulaIds ?? []).flatMap(id => sem.aulas.find(a => a.id === id)?.turmas ?? []))]; return { cor, l1: `${ts.length} turma${ts.length > 1 ? 's' : ''}`, l2: ts.map(x => turmaCurta(c, x)).slice(0, 2).join(' · ') } }
    if (t) {
      const cel = p.celulas?.length ? p.celulas : undefined
      const l2 = cel ? `${c.dias[+cel[0].split('-')[0]]?.slice(0, 2) ?? ''} ${cel[0].split('-')[1]}${cel.length > 1 ? '–' + cel[cel.length - 1].split('-')[1] : ''}` : `${periodoDaTurma(sem, t)}º período`
      return { cor, l1: turmaCurta(c, t.id), l2 }
    }
    if (p.docenteId) { const d = proj.docentes.find(x => x.id === p.docenteId); const tot = distribuicaoCH(proj, sem).comAulas.find(l => l.docente.id === p.docenteId)?.total; return { cor: 'var(--info)', l1: 'Docente', l2: tot !== undefined ? `${tot}h / ${minimoEnsino(c)}h` : (d?.curto ?? '') } }
    return { cor: 'var(--muted)', l1: 'Projeto', l2: '' }
  }
  const acao = (p: ItemPend) => {
    if (p.tipo === 'Docente afastado ou dispensado' && p.aulaIds?.[0]) { const a = sem.aulas.find(x => x.id === p.aulaIds![0]); if (a?.turmas[0]) return <button className="btn sm" onClick={() => irPara(a.turmas[0], a.id)}>Trocar docente</button> }
    if (p.tipo === 'Obrigatória do período não ofertada' && abrirEditor && p.turmaId) {
      const t = sem.turmas.find(x => x.id === p.turmaId); const cod = p.id.split(':').pop()!
      const comp = t && matrizDaTurma(c, t)?.componentes.find(x => x.codigo === cod)
      if (comp) return <button className="btn sm" onClick={() => abrirEditor(null, { turmaId: p.turmaId!, codigo: comp.codigo, nome: comp.nome, ch: comp.ch })}>Ofertar</button>
    }
    if (p.turmaId) return <button className="btn sm" onClick={() => irPara(p.turmaId!, p.aulaIds?.[0])}>Ver na grade</button>
    if (p.docenteId) return <button className="btn sm" onClick={irDocentes}>Ver docentes</button>
    return null
  }
  const ciente = (p: ItemPend) => mudarSem(s => { s.ignorados = [...(s.ignorados ?? []), ...p.ids] })
  const linha = (p: ItemPend, comCiente: boolean) => {
    const lc = local(p)
    return (
      <div className="pend-lin" key={p.ids.join('|')}>
        <div className="pend-loc" style={{ borderLeftColor: lc.cor }}><b>{lc.l1}</b>{lc.l2 && <span className="mono">{lc.l2}</span>}</div>
        <div className="pend-tx"><b>{p.texto}</b><span>{p.detalhe || p.tipo}</span></div>
        <div className="pend-ac">{acao(p)}{comCiente && <button className="btn sm ghost" title="Marcar como ciente: some da lista e vai para o arquivo" onClick={() => ciente(p)}><Icone nome="check" />Ciente</button>}</div>
      </div>
    )
  }
  const tiposErro = tipos(true), tiposConf = tipos(false)
  const itemFiltro = (k: string, rot: string, n: number, cls: string) => (
    <button key={k} className={`pf-item ${cls}`} aria-pressed={filtro === k} onClick={() => setFiltro(k)}><i /><span>{rot}</span><b>{n}</b></button>
  )

  return (
    <div className="pend-layout">
      <aside className="bloco pend-filtros">
        <label className="busca"><Icone nome="busca" /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar docente, código ou turma" aria-label="Buscar nas pendências" /></label>
        {itemFiltro('todos', 'Tudo em aberto', itens.length, 'todos')}
        {tiposErro.length > 0 && <div className="pf-rot">Impedem o envio · {nErro}</div>}
        {tiposErro.map(([t, n]) => itemFiltro(t, t, n, 'err'))}
        {tiposConf.length > 0 && <div className="pf-rot">Para conferir · {nConf}</div>}
        {tiposConf.map(([t, n]) => itemFiltro(t, t, n, 'warn'))}
        {cientes.length > 0 && <><div className="pf-rot">Arquivo</div>{itemFiltro('cientes', 'Marcados como ciente', cientes.length, 'mute')}</>}
        <div className="lembretes">
          <div className="lem-cab"><b>Meus lembretes</b><span className="muted">{sem.pendencias.length ? `${feitos} de ${sem.pendencias.length} feitos` : ''}</span></div>
          {sem.pendencias.map(p => (
            <div key={p.id} className={`lem ${p.feito ? 'feito' : ''}`}>
              <label className="check"><input type="checkbox" checked={p.feito} onChange={e => mudarSem(s => { s.pendencias = s.pendencias.map(x => x.id === p.id ? { ...x, feito: e.target.checked } : x) })} /> <span>{p.texto}</span></label>
              <button className="btn ghost sm" aria-label="Remover lembrete" title="Remover lembrete" onClick={() => mudarSem(s => { s.pendencias = s.pendencias.filter(x => x.id !== p.id) })}>✕</button>
            </div>
          ))}
          <form onSubmit={e => { e.preventDefault(); if (!txt.trim()) return; mudarSem(s => { s.pendencias.push({ id: uid('p'), texto: txt.trim(), feito: false }) }); setTxt('') }}>
            <input className="inp" id="novo-lembrete" value={txt} onChange={e => setTxt(e.target.value)} placeholder="Novo lembrete…" />
            <button className="btn pri ico-q" type="submit" aria-label="Adicionar lembrete"><Icone nome="mais" /></button>
          </form>
        </div>
      </aside>

      <div className="pend-main">
        {filtro === 'cientes' ? (
          <section className="bloco pend-sec arq">
            <header><h3>Marcados como ciente · {cientes.length}</h3><span>Desfazer devolve o item à lista</span></header>
            {cientes.map(p => (
              <div className="pend-lin" key={p.ids.join('|')}>
                <div className="pend-tx"><b>{p.texto}</b>{p.detalhe && <span>{p.detalhe}</span>}</div>
                <div className="pend-ac"><button className="btn sm" onClick={() => mudarSem(s => { s.ignorados = (s.ignorados ?? []).filter(x => !p.ids.includes(x)) })}>Desfazer ciente</button></div>
              </div>
            ))}
          </section>
        ) : <>
          {itens.length === 0 && <Vazio titulo="Oferta consistente" texto="Nenhum choque de horário, docente a definir ou obrigatória fora da oferta. Guarde uma versão antes de enviar ao colegiado." />}
          {itens.length > 0 && visiveis.length === 0 && <div className="bloco vazio">Nada encontrado com esse filtro.</div>}
          {erros.length > 0 && (
            <section className="bloco pend-sec s-err">
              <header><h3><Icone nome="pendencias" />Impedem o envio <b>{erros.length}</b></h3><span>Precisa resolver antes de enviar</span></header>
              {erros.map(p => linha(p, false))}
            </section>
          )}
          {conferir.length > 0 && (
            <section className="bloco pend-sec s-warn">
              <header><h3><Icone nome="pendencias" />Para conferir <b>{conferir.length}</b></h3><span>Confira e marque como ciente se estiver correto</span></header>
              {conferirVis.map(p => linha(p, true))}
              {resto.length > 0 && <footer className="pend-mais"><span>Mais {resto.length}: {restoTipos}</span><button className="lnk" onClick={() => setTodosAvisos(true)}>Mostrar todos</button></footer>}
            </section>
          )}
          {cientes.length > 0 && filtro === 'todos' && !busca && (
            <section className="bloco pend-sec arq">
              <header><h3>Marcados como ciente · {cientes.length}</h3><span>Desfazer devolve o item à lista</span></header>
              {cientes.slice(0, 3).map(p => <div key={p.ids.join('|')} className="arq-lin">{p.texto}{p.detalhe ? ` — ${p.detalhe}` : ''}</div>)}
              <footer className="pend-mais"><span /><button className="lnk" onClick={() => setFiltro('cientes')}>Ver arquivo</button></footer>
            </section>
          )}
          {proj.docentes.length === 0 && <p className="muted">Cadastre docentes na aba Docentes.</p>}
        </>}
      </div>
    </div>
  )
}

// =============== VERSÕES ===============
type Snap = Versao['snapshot']
/** pares de componentes em choque (mesma turma ou mesmo docente no mesmo horário) */
function choquesDe(c: Projeto['config'], aulas: Aula[]) {
  const porId = new Map(aulas.map(a => [a.id, a]))
  const porChave = new Map<string, string[]>()
  for (const a of aulas) {
    if (a.moduloLivre) continue
    for (const h of a.horarios) {
      for (const t of a.turmas) { const k = `t:${t}:${h}`; porChave.set(k, [...(porChave.get(k) ?? []), a.id]) }
      for (const x of a.alocacao) if (horariosDoDocente(a, x.docente).includes(h)) { const k = `d:${x.docente}:${h}`; porChave.set(k, [...(porChave.get(k) ?? []), a.id]) }
    }
  }
  const pares = new Map<string, { a: string; b: string; cel: string; docente?: string; turma?: string }>()
  for (const [k, ids] of porChave) {
    const u = [...new Set(ids)]
    if (u.length < 2) continue
    const [tipo, quem, ...cel] = k.split(':')
    for (let i = 0; i < u.length; i++) for (let j = i + 1; j < u.length; j++) {
      const [a, b] = [u[i], u[j]].sort()
      if (!coincidem(c, porId.get(a)!, porId.get(b)!)) continue
      pares.set(`${a}|${b}|${cel.join(':')}`, { a, b, cel: cel.join(':'), ...(tipo === 'd' ? { docente: quem } : { turma: quem }) })
    }
  }
  return pares
}

export function VersoesView({ proj, sem, mudarSem, avisar }: { proj: Projeto; sem: Semestre; mudarSem: MudarSem; avisar: Avisar }) {
  const c = proj.config
  const [nome, setNome] = useState(`v${sem.versoes.length + 1}`)
  const [nota, setNota] = useState('')
  const [de, setDe] = useState<string | null>(null)
  const [para, setPara] = useState<string>('agora')
  const [restaurar, setRestaurar] = useState<Versao | null>(null)
  const [excluir, setExcluir] = useState<string | null>(null)
  const agora: Snap = { turmas: sem.turmas, aulas: sem.aulas, chPrevista: sem.chPrevista }
  const paradas = [...sem.versoes.map(v => ({ id: v.id, v })), { id: 'agora', v: null as Versao | null }]
  const idx = (id: string) => paradas.findIndex(p => p.id === id)
  const iPara = Math.max(0, idx(para))
  const iDe = de && idx(de) >= 0 && idx(de) < iPara ? idx(de) : iPara - 1
  const snapDe = iDe >= 0 ? paradas[iDe].v!.snapshot : null
  const snapPara = paradas[iPara].v?.snapshot ?? agora
  const nomeParada = (i: number) => paradas[i].v?.nome ?? 'agora'
  const dif = useMemo(() => snapDe ? diferencas(proj, snapDe, snapPara) : [], [proj, snapDe, snapPara])
  // choques que existem no destino e não existiam na origem
  const novosChoques = useMemo(() => {
    if (!snapDe) return []
    const antes = choquesDe(c, snapDe.aulas)
    return [...choquesDe(c, snapPara.aulas)].filter(([k]) => !antes.has(k)).map(([, v]) => v)
  }, [snapDe, snapPara, c])
  const nomeAula = (id: string) => { const a = snapPara.aulas.find(x => x.id === id); return a ? `${a.codigo} ${a.nome}` : id }
  const choquesDaAula = (id: string) => {
    const vs = novosChoques.filter(x => x.a === id || x.b === id)
    const outros = [...new Map(vs.map(x => { const o = x.a === id ? x.b : x.a; return [o, x] })).entries()]
    return outros.map(([o, x]) => `Gerou choque com ${nomeAula(o)}${x.docente ? ` (${nomeDocente(proj.docentes.find(d => d.id === x.docente))})` : ' na turma'}`)
  }
  const cont = { incluido: dif.filter(d => d.tipo === 'incluido').length, removido: dif.filter(d => d.tipo === 'removido').length, alterado: dif.filter(d => d.tipo === 'alterado').length }

  // mapa semanal: só as turmas afetadas
  const mapa = useMemo(() => {
    if (!snapDe) return []
    const A = new Map(snapDe.aulas.map(a => [a.id, a])), B = new Map(snapPara.aulas.map(a => [a.id, a]))
    const mudou = new Set(dif.map(d => d.id))
    const turmas = new Set<string>()
    for (const id of mudou) { for (const t of A.get(id)?.turmas ?? []) turmas.add(t); for (const t of B.get(id)?.turmas ?? []) turmas.add(t) }
    return [...turmas].map(tid => {
      const est = new Map<string, string>()
      const marca = (cel: string, e: string) => { const pr = ['sem', 'ant', 'novo', 'inc', 'choque']; if (pr.indexOf(e) > pr.indexOf(est.get(cel) ?? '')) est.set(cel, e) }
      for (const b of snapPara.aulas.filter(a => a.turmas.includes(tid) && !a.moduloLivre)) {
        const a = A.get(b.id)
        for (const h of b.horarios) marca(h, !a ? 'inc' : mudou.has(b.id) && !(a.horarios.includes(h) && a.turmas.includes(tid)) ? 'novo' : 'sem')
      }
      for (const a of snapDe.aulas.filter(x => x.turmas.includes(tid) && !x.moduloLivre)) {
        const b = B.get(a.id)
        for (const h of a.horarios) if (!b || !b.horarios.includes(h) || !b.turmas.includes(tid)) marca(h, 'ant')
      }
      for (const ch of novosChoques) {
        const ta = B.get(ch.a)?.turmas ?? [], tb = B.get(ch.b)?.turmas ?? []
        if (ta.includes(tid) || tb.includes(tid)) marca(ch.cel, 'choque')
      }
      const mudadas = [...est].filter(([, e]) => e !== 'sem').map(([k]) => k)
      const turnos = c.turnos.filter(tn => mudadas.some(k => tn.slots.some(sl => k.endsWith('-' + sl.id))))
      const t = sem.turmas.find(x => x.id === tid) ?? snapPara.turmas.find(x => x.id === tid)
      return { tid, t, est, turnos }
    }).filter(x => x.turnos.length)
  }, [snapDe, snapPara, dif, novosChoques, c.turnos, sem.turmas])

  const guardar = (n = nome, nt = nota) => {
    mudarSem(s => { s.versoes.push({ id: uid('v'), nome: n.trim() || `v${s.versoes.length + 1}`, nota: nt, criadaEm: new Date().toISOString(), snapshot: structuredClone({ turmas: s.turmas, aulas: s.aulas, chPrevista: s.chPrevista }) }) })
  }
  const fazerRestaurar = (v: Versao, antes: boolean) => {
    if (antes) guardar(`Antes de restaurar ${v.nome}`, `Guardada automaticamente em ${new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`)
    mudarSem(s => { s.turmas = structuredClone(v.snapshot.turmas); s.aulas = structuredClone(v.snapshot.aulas); s.chPrevista = { ...v.snapshot.chPrevista } })
    setRestaurar(null)
    avisar(`Oferta restaurada para “${v.nome}”${antes ? ' (a anterior ficou guardada)' : ''}`)
  }
  const data = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' ·')
  const copiar = () => {
    const txt = [`Mudanças na oferta ${sem.rotulo} — de ${nomeParada(iDe)} para ${nomeParada(iPara)}`, '', ...dif.map(d => `${d.tipo === 'incluido' ? 'INCLUÍDO' : d.tipo === 'removido' ? 'REMOVIDO' : 'ALTERADO'}: ${d.aula}${d.mudancas.length ? '\n  - ' + d.mudancas.join('\n  - ') : ''}`)].join('\n')
    navigator.clipboard?.writeText(txt).then(() => avisar('Lista de mudanças copiada'), () => avisar('Não foi possível copiar', { erro: true }))
  }
  const ROT: Record<string, string> = { inc: 'Incluído', novo: 'Novo horário', ant: 'Horário anterior', choque: 'Choque criado', sem: 'Sem mudança' }

  return (
    <div className="secao ver-pag">
      <section className="bloco ver-linha">
        <header><h3>Envios da oferta</h3><span className="muted">{sem.versoes.length ? 'Escolha duas paradas da linha para comparar' : 'Guarde uma versão sempre que enviar a oferta'}</span></header>
        <div className="ver-trilho" style={{ gridTemplateColumns: `repeat(${paradas.length}, minmax(200px, 1fr))` }}>
          {paradas.map((p, i) => {
            const sel = i === iDe || i === iPara
            const entre = iDe >= 0 && i >= iDe && i < iPara
            return (
              <div key={p.id} className={`ver-par ${sel ? 'sel' : ''} ${entre ? 'entre' : ''} ${p.v ? '' : 'agora'}`}>
                <button className="ver-no" aria-label={`Comparar ${p.v?.nome ?? 'agora'}`} aria-pressed={sel} onClick={() => { if (i < iPara) setDe(p.id); else if (i > 0) { setPara(p.id); if (iDe >= i) setDe(paradas[i - 1].id) } }}><i /></button>
                {p.v ? <>
                  <div className="ver-tit"><b>{p.v.nome}</b>{p.v.nota && <span className="ver-nota-t"> · {p.v.nota.split(/[.\n]/)[0]}</span>}<span className="mono muted"> {data(p.v.criadaEm)}</span></div>
                  {p.v.nota && p.v.nota.split(/[.\n]/).slice(1).join(' ').trim() && <span className="muted">{p.v.nota.split(/[.\n]/).slice(1).join(' ').trim()}</span>}
                  <span className="muted">{p.v.snapshot.aulas.length} componentes</span>
                  <div className="ver-acoes">
                    <button className="lnk" onClick={() => setRestaurar(p.v)}>Restaurar</button>
                    {excluir === p.id
                      ? <span className="confirma">Excluir esta versão? <button className="btn sm danger" onClick={() => { mudarSem(s => { s.versoes = s.versoes.filter(x => x.id !== p.id) }); setExcluir(null) }}>Excluir</button><button className="btn sm" onClick={() => setExcluir(null)}>Não</button></span>
                      : <button className="lnk mute" onClick={() => setExcluir(p.id)}>Excluir</button>}
                  </div>
                </> : <>
                  <div className="ver-tit"><b>Agora</b></div>
                  <span className="muted">Ainda não guardada{sem.versoes.length ? ` · ${diferencas(proj, sem.versoes[sem.versoes.length - 1].snapshot, agora).length} mudanças desde ${sem.versoes[sem.versoes.length - 1].nome}` : ''}</span>
                  <span className="muted">{sem.aulas.length} componentes</span>
                  <form className="ver-form" onSubmit={e => { e.preventDefault(); guardar(); avisar(`Versão “${nome.trim() || `v${sem.versoes.length + 1}`}” guardada`); setNome(`v${sem.versoes.length + 2}`); setNota('') }}>
                    <input className="inp" id="v-nome" value={nome} onChange={e => setNome(e.target.value)} aria-label="Nome da versão" />
                    <input className="inp" id="v-nota" value={nota} onChange={e => setNota(e.target.value)} placeholder="Para quem foi enviada" aria-label="Nota da versão" />
                    <button className="btn pri" type="submit">Guardar</button>
                  </form>
                </>}
              </div>
            )
          })}
        </div>
      </section>

      {sem.versoes.length === 0 ? <Vazio titulo="Nenhuma versão guardada" texto="Guarde a oferta atual quando enviar a prévia ao colegiado. Na próxima mudança, esta tela mostra exatamente o que mudou e onde." /> : (
        <div className="ver-cols">
          <section className="bloco ver-dif">
            <header>
              <h3>O que mudou de {nomeParada(iDe)} para {nomeParada(iPara)}</h3>
              <div className="pills">
                {cont.incluido > 0 && <span className="pill ok">{cont.incluido} incluído{cont.incluido > 1 ? 's' : ''}</span>}
                {cont.removido > 0 && <span className="pill err">{cont.removido} removido{cont.removido > 1 ? 's' : ''}</span>}
                {cont.alterado > 0 && <span className="pill acc">{cont.alterado} alterado{cont.alterado > 1 ? 's' : ''}</span>}
              </div>
              <button className="btn sm" disabled={!dif.length} onClick={copiar}><Icone nome="copiar" />Copiar lista para o e-mail</button>
            </header>
            {dif.length === 0 && <p className="muted lado-vazio">Nenhuma diferença na grade entre {nomeParada(iDe)} e {nomeParada(iPara)}.</p>}
            {dif.map(d => (
              <div key={d.id + d.tipo} className="dif-lin">
                <span className={`pill ${d.tipo === 'incluido' ? 'ok' : d.tipo === 'removido' ? 'err' : 'acc'}`}>{d.tipo === 'incluido' ? 'Incluído' : d.tipo === 'removido' ? 'Removido' : 'Alterado'}</span>
                <div><b>{d.aula}</b>{d.mudancas.map((m, j) => <span key={j}>{m}</span>)}{choquesDaAula(d.id).map((m, j) => <span key={'c' + j} className="err">{m}</span>)}</div>
              </div>
            ))}
          </section>
          <section className="bloco ver-mapa">
            <header><div><h3>Mapa das mudanças na semana</h3><span className="muted">Só as turmas afetadas. Cada célula é um horário.</span></div></header>
            {mapa.length === 0 && <p className="muted lado-vazio">Nenhum horário mudou.</p>}
            {mapa.map(({ tid, t, est, turnos }) => (
              <div key={tid} className="mapa-turma" style={{ borderLeftColor: t ? corTurma(c, t).forte : 'var(--muted)' }}>
                <div className="mapa-tit"><b>{turmaCurta(c, tid)}</b><span className="muted">{turnos.map(tn => tn.nome).join(' e ')}</span></div>
                <div className="mapa-grade" style={{ gridTemplateColumns: `28px repeat(${c.dias.length}, minmax(0, 1fr))` }}>
                  <span />{c.dias.map(d => <span key={d} className="mapa-dia">{d.replace(' feira', '').replace('Sábado', 'Sáb')}</span>)}
                  {turnos.flatMap(tn => tn.slots.map(sl => [
                    <span key={sl.id} className="mapa-slot mono">{sl.id}</span>,
                    ...c.dias.map((_, di) => { const e = est.get(`${di}-${sl.id}`); return <i key={di} className={e ?? ''} title={e ? `${c.dias[di]} ${sl.inicio}: ${ROT[e]}` : undefined} /> }),
                  ]))}
                </div>
              </div>
            ))}
            <footer className="legenda mapa-leg">{['inc', 'novo', 'ant', 'choque', 'sem'].map(k => <span key={k}><i className={`mq ${k}`} />{ROT[k]}</span>)}</footer>
          </section>
        </div>
      )}
      {restaurar && (
        <Modal titulo={`Restaurar ${restaurar.nome}?`} onClose={() => setRestaurar(null)} largura={540} rodape={<>
          <button className="btn" onClick={() => setRestaurar(null)}>Cancelar</button>
          <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn danger" onClick={() => fazerRestaurar(restaurar, false)}>Restaurar sem guardar</button>
            <button className="btn pri" onClick={() => fazerRestaurar(restaurar, true)}>Guardar a atual e restaurar</button>
          </span>
        </>}>
          <p style={{ margin: 0 }}>A oferta atual ({sem.aulas.length} componentes) será substituída pela de <b>{restaurar.nome}</b> ({restaurar.snapshot.aulas.length} componentes), de {data(restaurar.criadaEm)}.</p>
          <div className="aviso-box"><b>{diferencas(proj, restaurar.snapshot, agora).length} mudanças</b> feitas depois de {restaurar.nome} sairão da grade. Guardando antes, a oferta atual vira uma versão e pode voltar quando quiser.</div>
        </Modal>
      )}
    </div>
  )
}

// =============== DOCUMENTOS ===============
function Miniatura({ tipo, cores }: { tipo: 'grade' | 'quadro' | 'docente' | 'planilha'; cores: string[] }) {
  const cs = cores.length ? cores : ['#1F5FA8', '#6B3FA0', '#1E7F4C', '#A0480F']
  const grade = (cor: string, k: number) => <div className="mn-grade" key={k}><i style={{ background: cor }} />{Array.from({ length: 15 }, (_, j) => <b key={j} style={(j * 7 + k * 3) % 4 === 0 ? { background: cor } : undefined} />)}</div>
  return (
    <div className="miniatura" aria-hidden="true">
      <div className={`papel ${tipo}`}>
        <div className="mn-cab"><i /><i /></div>
        {tipo === 'grade' && <div className="mn-g2">{cs.slice(0, 4).map(grade)}</div>}
        {tipo === 'quadro' && <div className="mn-linhas">{Array.from({ length: 9 }, (_, i) => <i key={i} className={i === 0 ? 'h' : ''} />)}</div>}
        {tipo === 'docente' && <div className="mn-doc"><div className="mn-g2 um">{grade(cs[1] ?? cs[0], 1)}</div><div className="mn-barras">{cs.concat(cs).slice(0, 5).map((c2, i) => <i key={i} style={{ background: c2, width: `${[80, 95, 60, 75, 50][i]}%` }} />)}</div></div>}
        {tipo === 'planilha' && <div className="mn-plan">{Array.from({ length: 30 }, (_, i) => <i key={i} className={i < 5 ? 'h' : ''} />)}</div>}
      </div>
    </div>
  )
}

export function ExportarView({ proj, sem, avisar, salvarArquivo, arquivo }: { proj: Projeto; sem: Semestre; avisar: Avisar; salvarArquivo: () => void; arquivo?: { nome: string | null; texto: string; pendente: boolean } }) {
  const c = proj.config
  const aDefinir = sem.aulas.filter(a => a.alocacao.length === 0)
  // componentes "A definir" que o próprio curso vai assumir ficam fora do memorando (só nesta tela)
  const [foraMemo, setForaMemo] = useState<Set<string>>(() => new Set())
  const [gerando, setGerando] = useState('')
  const [resumo, setResumo] = useState(false)
  const rotCol = (a: Aula) => a.colegiado.trim() || 'Sem colegiado informado'
  const colegiados = [...new Set(aDefinir.map(rotCol))]
  const [colSel, setColSel] = useState<string>('')
  const colAtual = colegiados.includes(colSel) ? colSel : colegiados.find(k => aDefinir.some(a => rotCol(a) === k && !foraMemo.has(a.id))) ?? colegiados[0] ?? ''
  const memoCol = memorandoADefinir(proj, sem, new Set([...foraMemo, ...aDefinir.filter(a => rotCol(a) !== colAtual).map(a => a.id)]))
  const memoTodos = memorandoADefinir(proj, sem, foraMemo)
  const base = `Ofertas_${c.sigla || 'Curso'}_${sem.rotulo.replace('.', '_')}`
  const nomeQuadro = `OFERTA_${sem.rotulo.replace('.', '_')}_${c.sigla || 'CURSO'}_${[...c.habilitacoes].sort((x, y) => y.nome.localeCompare(x.nome)).map(h => (h.abrev || h.nome)[0]).join('_')}`
  const gerar = async (chave: string, fazer: () => Blob | Promise<Blob>, nome: string, ok: string) => {
    setGerando(chave)
    try { baixar(await fazer(), nome); avisar(ok) }
    catch (e) { avisar('Erro ao gerar o documento: ' + (e as Error).message, { erro: true, acao: { rotulo: 'Tentar de novo', fn: () => gerar(chave, fazer, nome, ok) } }) }
    finally { setGerando('') }
  }
  const botoes = (chave: string, word: () => Promise<Blob>, pdf: () => Blob, nome: string, ok: string) => (
    <div className="doc-bts">
      <button className="btn pri" disabled={!!gerando} onClick={() => gerar(chave, word, nome + '.docx', ok)}><Icone nome="instalar" />{gerando === chave ? 'Gerando…' : 'Word'}</button>
      <button className="btn" disabled={!!gerando} onClick={() => gerar(chave + '-pdf', pdf, nome + '.pdf', ok)}><Icone nome="instalar" />{gerando === chave + '-pdf' ? 'Gerando…' : 'PDF'}</button>
    </div>
  )
  const cores = [...sem.turmas].sort(ordemTurmas).map(t => corTurma(c, t).forte).filter((x, i, arr) => arr.indexOf(x) === i)
  const semCoord = c.habilitacoes.filter(h => !h.coordenador)
  const externos = new Set(sem.aulas.flatMap(a => a.alocacao.map(x => x.docente)).filter(id => proj.docentes.find(d => d.id === id)?.vinculo === 'externo')).size
  const docentesCurso = proj.docentes.filter(d => d.vinculo === 'curso').length
  const semDatas = sem.aulas.filter(a => { const m = moduloDe(c, a); return m && !datasValidas(m) }).length

  return (
    <div className="secao doc-pag">
      {semDatas > 0 && <div className="aviso-box">{semDatas} módulo{semDatas > 1 ? 's ainda não têm' : ' ainda não tem'} início e fim. Nos documentos, o período sai como “datas a definir”. Informe em Grade → Datas dos módulos.</div>}
      <div className="doc-cards">
        <article className="bloco doc-card">
          <Miniatura tipo="grade" cores={cores} />
          <h3>Oferta para discentes</h3>
          <p>Grades de todas as turmas com componentes, CH, docentes, módulo livre e observações.</p>
          <span className="meta">{sem.turmas.length} turmas · {sem.aulas.length} componentes · paisagem</span>
          {botoes('discente', () => gerarDocx(proj, sem, 'discente'), () => gerarPdf(proj, sem, 'discente'), `${base}_Discentes`, 'Documento gerado')}
        </article>
        <article className="bloco doc-card">
          <Miniatura tipo="quadro" cores={cores} />
          <h3>Quadro para o Departamento</h3>
          <p>Uma linha por componente e docente, com CH e horário no padrão do Sigaa (ex.: 2M12), por habilitação.</p>
          <span className="meta">{nomeQuadro}</span>
          {semCoord.length > 0 && <div className="aviso-box">Falta o coordenador {semCoord.length === 1 ? `da ${semCoord[0].nome}` : `de ${semCoord.length} habilitações`} em Configurações → Curso.</div>}
          {botoes('quadro', () => gerarQuadroDepartamento(proj, sem), () => gerarQuadroDepartamentoPdf(proj, sem), nomeQuadro, 'Quadro do Departamento gerado')}
        </article>
        <article className="bloco doc-card">
          <Miniatura tipo="docente" cores={cores} />
          <h3>Oferta para docentes e colegiado</h3>
          <p>As grades mais a carga docente, os componentes a definir e os docentes externos.</p>
          <span className="meta">Inclui {aDefinir.length} a definir · {externos} externo{externos === 1 ? '' : 's'}</span>
          {botoes('docente', () => gerarDocx(proj, sem, 'docente'), () => gerarPdf(proj, sem, 'docente'), `${base}_Docentes`, 'Documento gerado')}
        </article>
        <article className="bloco doc-card">
          <Miniatura tipo="planilha" cores={cores} />
          <h3>Planilha de carga horária</h3>
          <p>CSV que abre no Excel: CH prevista, alocada e componentes de cada docente.</p>
          <span className="meta">{docentesCurso} docentes · separador ;</span>
          <div className="doc-bts"><button className="btn pri" onClick={() => baixar(new Blob([csvCargaHoraria(proj, sem)], { type: 'text/csv' }), `${base}_CH_docente.csv`)}><Icone nome="instalar" />Baixar .csv</button></div>
        </article>
      </div>

      <div className="doc-baixo">
        <section className="bloco memo-card">
          <div className="memo-lado">
            <h3>Memorando: pedir docente</h3>
            <p className="muted">Um memorando por colegiado responsável (informado no componente). Desmarque o que o próprio curso vai assumir.</p>
            {aDefinir.length === 0 && <p className="muted">Nenhum componente A definir neste semestre.</p>}
            {colegiados.map(k => (
              <div key={k} className="memo-grupo">
                <div className="memo-rot">{k}</div>
                {aDefinir.filter(a => rotCol(a) === k).map(a => (
                  <label key={a.id} className="check">
                    <input type="checkbox" checked={!foraMemo.has(a.id)} onChange={e => setForaMemo(prev => { const n = new Set(prev); if (e.target.checked) n.delete(a.id); else n.add(a.id); return n })} />
                    <span><span className="mono muted">{a.codigo}</span> {a.nome}{foraMemo.has(a.id) ? <span className="muted"> · o curso assume</span> : ''}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
          <div className="memo-texto">
            <div className="memo-abas">
              <div role="tablist" aria-label="Colegiado">
                {colegiados.map(k => { const n = aDefinir.filter(a => rotCol(a) === k && !foraMemo.has(a.id)).length; return <button key={k} role="tab" aria-selected={k === colAtual} onClick={() => setColSel(k)} disabled={!n}>{k} · {n}</button> })}
              </div>
              <button className="btn sm pri" disabled={!memoCol} onClick={() => navigator.clipboard?.writeText(memoCol).then(() => avisar('Texto copiado'), () => avisar('Não foi possível copiar; selecione o texto manualmente', { erro: true }))}><Icone nome="copiar" />Copiar texto</button>
            </div>
            <pre className="memo papel-memo">{memoCol || (aDefinir.length ? 'Todos os componentes deste colegiado foram desmarcados.' : 'Nenhum componente A definir neste semestre.')}</pre>
            {colegiados.length > 1 && memoTodos && <button className="lnk" onClick={() => navigator.clipboard?.writeText(memoTodos).then(() => avisar('Todos os memorandos copiados'), () => avisar('Não foi possível copiar', { erro: true }))}>Copiar todos os memorandos ({colegiados.length})</button>}
          </div>
        </section>
        <section className="bloco arq-card">
          <h3>Arquivo do projeto</h3>
          <p className="muted">Todos os semestres, docentes e matrizes num único .json. É a cópia de segurança e o que outra pessoa abre para continuar.</p>
          {arquivo && <div className={`arq-estado ${arquivo.pendente ? 'pend' : 'ok'}`}><b className="mono">{arquivo.nome ?? 'ainda não salvo em arquivo'}</b><span>{arquivo.texto}</span></div>}
          <button className="btn pri" onClick={salvarArquivo}><Icone nome="salvar" />Salvar arquivo .json</button>
          <button className="arq-resumo" onClick={() => setResumo(true)}><Icone nome="grade" /><span>Resumo por componente ({sem.aulas.length})</span><b>Abrir →</b></button>
        </section>
      </div>

      {resumo && (
        <Modal titulo={`Resumo por componente · ${sem.rotulo}`} onClose={() => setResumo(false)} largura={1000}>
          <div className="scroll-x"><table className="tab" style={{ minWidth: 760 }}>
            <thead><tr><th>Código</th><th>Componente</th><th>Turmas</th><th>Horário</th><th>Docentes</th></tr></thead>
            <tbody>{[...sem.aulas].sort((a, b) => a.codigo.localeCompare(b.codigo)).map(a => (
              <tr key={a.id}><td className="mono">{a.codigo}</td><td>{a.nome} <span className="muted num">{a.ch}h</span></td><td>{a.turmas.map(x => turmaCurta(c, x)).join(' + ')}</td>
                <td className="muted" style={{ fontSize: 13 }}>{a.moduloLivre ? 'Módulo livre' : resumoHorarios(c, a.horarios) || '—'}{moduloDe(c, a) && <div>{periodoDaAula(c, a, true)}</div>}</td>
                <td>{a.alocacao.map(x => `${nomeDocente(proj.docentes.find(d => d.id === x.docente))}${a.alocacao.length > 1 ? ` (${x.ch}h)` : ''}`).join(', ') || <span style={{ color: 'var(--warn)' }}>A definir</span>}</td></tr>
            ))}</tbody>
          </table></div>
        </Modal>
      )}
    </div>
  )
}
