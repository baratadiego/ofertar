import { useMemo, useState } from 'react'
import type { Aula, Docente, Projeto, Semestre } from '../lib/types'
import { aulasEsperadas, matrizDaTurma, norm, periodoDaTurma, resumoHorarios, rotuloTurma, sugereModuloLivre, turmaCurta, uid } from '../lib/model'
import { modular, ordemTurmas, sugereModulo } from '../lib/modular'
import { CamposModulo } from './Modulos'
import { CamposPartes } from './Partes'
import { nGrupos, sincronizar, temPartes } from '../lib/partes'
import { Icone } from './Icones'
import { Campo, Modal } from './ui'
import type { Preset } from './Grade'

interface Props {
  proj: Projeto
  sem: Semestre
  aula: Aula | null
  preset?: Preset
  onSalvar: (a: Aula, novoDocente?: Docente) => void
  onExcluir: (id: string) => void
  onFechar: () => void
  /** salva e abre a grade com o componente selecionado para marcar os horários */
  onMarcarNaGrade?: (a: Aula, novoDocente?: Docente, parteId?: string) => void
}

export function Editor({ proj, sem, aula, preset, onSalvar, onExcluir, onFechar, onMarcarNaGrade }: Props) {
  const c = proj.config
  const [a, setA] = useState<Aula>(() => aula ? structuredClone(aula) : {
    id: uid('a'), codigo: preset?.codigo ?? '', nome: preset?.nome ?? '', ch: preset?.ch ?? 60,
    turmas: preset?.turmaId ? [preset.turmaId] : [], alocacao: [], horarios: preset?.horario ? [preset.horario] : [],
    moduloLivre: !preset?.horario && sugereModuloLivre(preset?.nome ?? ''), externo: false, colegiado: '', optativa: false, obs: '',
    ...(sugereModulo(proj, preset?.codigo ?? '') ? { modulo: { inicio: '', fim: '' } } : {}),
  })
  const [busca, setBusca] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [novoDoc, setNovoDoc] = useState<Docente | null>(null)
  const [chNovo, setChNovo] = useState(0)
  const [novoParte, setNovoParte] = useState<string | null>(null)
  const set = (patch: Partial<Aula>) => setA(x => ({ ...x, ...patch }))

  const docentes = useMemo(() => {
    const l = [...proj.docentes]
    if (novoDoc) l.push(novoDoc)
    return l.sort((x, y) => Number(x.vinculo === 'externo') - Number(y.vinculo === 'externo') || x.nome.localeCompare(y.nome))
  }, [proj.docentes, novoDoc])

  const [outrasHab, setOutrasHab] = useState(false)
  const [todasTurmas, setTodasTurmas] = useState(false)
  // habilitações das turmas marcadas (ou da turma de origem)
  const habs = useMemo(() => new Set(sem.turmas.filter(t => a.turmas.includes(t.id)).map(t => t.habilitacao)), [sem.turmas, a.turmas])
  const matrizesDasTurmas = useMemo(() => {
    const ms = sem.turmas.filter(t => a.turmas.includes(t.id)).map(t => matrizDaTurma(c, t)).filter(Boolean) as typeof c.matrizes
    return [...new Set(ms)]
  }, [sem.turmas, a.turmas, c])

  const sugestoes = useMemo(() => {
    const q = norm(busca)
    const lista: { m: string; codigo: string; nome: string; ch: number; nivel: number }[] = []
    // sem busca: só a(s) matriz(es) das turmas marcadas; com busca: matrizes da mesma habilitação
    // (outros currículos da mesma habilitação valem para remanescentes); outras habilitações só se o usuário pedir
    const mats = q
      ? [...matrizesDasTurmas, ...c.matrizes.filter(m => !matrizesDasTurmas.includes(m) && (outrasHab || !habs.size || habs.has(m.habilitacao)))]
      : (matrizesDasTurmas.length ? matrizesDasTurmas : c.matrizes.filter(m => outrasHab || !habs.size || habs.has(m.habilitacao)))
    const vistos = new Set<string>()
    for (const m of mats) for (const k of m.componentes) {
      if (q && !norm(k.codigo + ' ' + k.nome).includes(q)) continue
      if (vistos.has(k.codigo)) continue
      vistos.add(k.codigo)
      lista.push({ m: m.nome, codigo: k.codigo, nome: k.nome, ch: k.ch, nivel: k.nivel })
    }
    return lista.slice(0, 40)
  }, [busca, c, matrizesDasTurmas, habs, outrasHab])

  // turmas que podem ser conjuntas: mesma habilitação, ou outra habilitação cuja matriz tem o mesmo código
  const podeJuntar = (tid: string) => {
    if (todasTurmas || a.turmas.includes(tid) || !habs.size) return true
    const t = sem.turmas.find(x => x.id === tid)!
    if (habs.has(t.habilitacao)) return true
    if (!a.codigo) return false
    return !!matrizDaTurma(c, t)?.componentes.some(k => k.codigo === a.codigo)
  }
  const turmasOrd = [...sem.turmas].sort(ordemTurmas)
  const ocultas = turmasOrd.filter(t => !podeJuntar(t.id)).length
  // docente recém-cadastrado: vai para a parte que pediu o cadastro (no 1º grupo sem docente) ou para o componente
  const alocarNovo = () => {
    if (!novoDoc) return
    const p = a.partes?.find(x => x.id === novoParte)
    if (!p) return set({ alocacao: [...a.alocacao, { docente: novoDoc.id, ch: chNovo }] })
    const b = structuredClone(a), q = b.partes!.find(x => x.id === p.id)!
    const livre = Array.from({ length: nGrupos(q) }, (_, g) => g + 1).find(g => !q.alocacao.some(x => x.grupo === g))
    q.alocacao.push({ docente: novoDoc.id, ch: chNovo, ...(nGrupos(q) > 1 ? { grupo: livre ?? 1 } : {}) })
    setA(sincronizar(b))
  }
  const valido = a.nome.trim() && a.turmas.length > 0
  const novoAlocado = novoDoc && a.alocacao.some(x => x.docente === novoDoc.id) ? novoDoc : undefined
  const novoForm = novoDoc && !novoAlocado && (
          <div className="novo-doc">
            <b><Icone nome="docentes" />Cadastrar docente novo</b>
            <Campo rotulo="Nome completo"><input className="inp" autoFocus value={novoDoc.nome} onChange={e => setNovoDoc({ ...novoDoc, nome: e.target.value, curto: e.target.value.split(' ').slice(0, 2).join(' ') })} /></Campo>
            <div className="linha">
              <Campo rotulo="Tratamento" style={{ flex: '0 0 110px' }}>
                <select className="inp" value={novoDoc.tratamento} onChange={e => setNovoDoc({ ...novoDoc, tratamento: e.target.value })}><option>Prof.</option><option>Profa.</option></select>
              </Campo>
              <Campo rotulo="Vínculo">
                <select className="inp" value={novoDoc.vinculo} onChange={e => setNovoDoc({ ...novoDoc, vinculo: e.target.value as Docente['vinculo'] })}><option value="curso">Docente do curso</option><option value="externo">Externo (outro colegiado)</option></select>
              </Campo>
              <Campo rotulo="CH aqui" style={{ flex: '0 0 90px' }}><input className="inp num" type="number" min={0} step={15} value={chNovo} onChange={e => setChNovo(+e.target.value)} /></Campo>
            </div>
            <div className="novo-doc-pe">
              <span className="muted">Entra também na aba Docentes ao salvar</span>
              <span><button className="btn sm ghost" onClick={() => setNovoDoc(null)}>Cancelar</button><button className="btn sm pri" disabled={!novoDoc.nome.trim()} onClick={alocarNovo}>Cadastrar e alocar</button></span>
            </div>
          </div>
  )
  const esperadas = aulasEsperadas(c, a)
  const marcadas = a.horarios.length
  const somaCh = a.alocacao.reduce((t, x) => t + (+x.ch || 0), 0)
  const t0 = sem.turmas.find(t => t.id === a.turmas[0])
  const subtitulo = [a.codigo, a.turmas.map(x => turmaCurta(c, x)).join(' + '), t0 ? `${periodoDaTurma(sem, t0)}º período` : ''].filter(Boolean).join(' · ')

  return (
    <Modal titulo={aula ? 'Editar componente' : 'Incluir componente'} onClose={onFechar} extra={subtitulo ? <span className="muted modal-sub">{subtitulo}</span> : undefined} rodape={confirmar ? (
      <div className="barra-excluir" role="alert">
        <span><Icone nome="lixo" />Excluir {a.codigo || a.nome} desta oferta?{marcadas ? ` Os ${marcadas} horários marcados também saem.` : ''}</span>
        <span><button className="btn sm" onClick={() => setConfirmar(false)}>Não</button><button className="btn sm danger-cheio" onClick={() => onExcluir(a.id)}>Sim, excluir</button></span>
      </div>
    ) : (
      <>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {aula && <button className="btn ghost danger" onClick={() => setConfirmar(true)}><Icone nome="lixo" />Excluir</button>}
          {aula && <button className="btn ghost" onClick={() => onSalvar({ ...a, id: uid('a'), horarios: [], ...(a.partes ? { partes: a.partes.map(p => ({ ...p, id: uid('p'), horarios: [] })) } : {}) })}>Duplicar sem horário</button>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={onFechar}>Cancelar</button>
          <button className="btn pri" disabled={!valido} onClick={() => onSalvar(a, novoAlocado)}>Salvar</button>
        </div>
      </>
    )}>
      <Campo rotulo="Buscar na matriz (código ou nome)">
        <input className="inp" id="busca-matriz" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Código ou parte do nome" autoFocus={!aula} />
      </Campo>
      {habs.size > 0 && (
        <label className="check" style={{ marginTop: -6 }}>
          <input type="checkbox" checked={outrasHab} onChange={e => setOutrasHab(e.target.checked)} />
          Buscar também nas matrizes de outra habilitação
          <span className="muted">(hoje: só {[...habs].map(h => c.habilitacoes.find(x => x.id === h)?.nome ?? h).join(' e ')})</span>
        </label>
      )}
      {(busca || !aula) && sugestoes.length > 0 && (
        <div className="sug">
          {sugestoes.map(s => (
            <button key={s.m + s.codigo} onClick={() => { set({ codigo: s.codigo, nome: s.nome, ch: s.ch, ...(aula ? {} : { moduloLivre: sugereModuloLivre(s.nome), ...(modular(c) ? { modulo: sugereModulo(proj, s.codigo) ? a.modulo ?? { inicio: '', fim: '' } : undefined } : {}) }) }); setBusca('') }}>
              <span className="mono">{s.codigo}</span><span>{s.nome}</span><span className="nv">{s.ch}h · {s.nivel ? `${s.nivel}º nível` : 'optativa'}</span>
            </button>
          ))}
        </div>
      )}
      <div className="linha">
        <Campo rotulo="Código" style={{ flex: '0 1 130px' }}><input className="inp mono" id="ed-codigo" value={a.codigo} onChange={e => set({ codigo: e.target.value.toUpperCase().trim() })} /></Campo>
        <Campo rotulo="Nome do componente" style={{ flex: '1 1 260px' }}><input className="inp" id="ed-nome" value={a.nome} onChange={e => set({ nome: e.target.value })} /></Campo>
        <Campo rotulo="CH (h)" style={{ flex: '0 0 90px' }}><input className="inp num" id="ed-ch" type="number" min={0} step={15} value={a.ch} onChange={e => set({ ch: +e.target.value })} /></Campo>
      </div>

      <Campo rotulo="Turmas (marque mais de uma para turma conjunta)">
        <div className="chips">
          {turmasOrd.filter(t => podeJuntar(t.id)).map(t => (
            <button key={t.id} type="button" className="chip" aria-pressed={a.turmas.includes(t.id)}
              onClick={() => set({ turmas: a.turmas.includes(t.id) ? a.turmas.filter(x => x !== t.id) : [...a.turmas, t.id] })}>
              {rotuloTurma(c, sem, t, true)}
            </button>
          ))}
          {ocultas > 0 && <button type="button" className="btn sm ghost" onClick={() => setTodasTurmas(true)}>+ {ocultas} turma(s) de outra habilitação</button>}
        </div>
        {ocultas > 0 && <small className="muted">Turmas de outra habilitação só aparecem quando o código existe também na matriz delas (componentes compartilhados).</small>}
      </Campo>

      <CamposPartes proj={proj} aula={a} docentes={docentes} mudar={setA}
        onMarcar={onMarcarNaGrade && valido ? parteId => onMarcarNaGrade(a, novoAlocado, parteId) : undefined}
        onCadastrar={parteId => {
          setNovoParte(parteId)
          setNovoDoc({ id: uid('d'), nome: '', curto: '', tratamento: 'Prof.', vinculo: a.externo ? 'externo' : 'curso', situacao: 'ativo', obs: '' })
          setChNovo(a.partes?.find(x => x.id === parteId)?.ch ?? a.ch)
        }} />
      {temPartes(a) && novoForm}
      {!temPartes(a) && <div className="campo">
        <span>Docentes e CH de cada um (divida a CH quando o componente é compartilhado)</span>
        {a.alocacao.map((al, i) => (
          <div className="aloc" key={i}>
            <select className="inp" value={al.docente} aria-label="Docente" onChange={e => { const l = [...a.alocacao]; l[i] = { ...al, docente: e.target.value }; set({ alocacao: l }) }}>
              {docentes.map(d => <option key={d.id} value={d.id}>{d.nome}{d.vinculo === 'externo' ? ' (externo)' : ''}{d.situacao !== 'ativo' ? ` — ${d.situacao}` : ''}</option>)}
            </select>
            <input className="inp num" type="number" min={0} step={15} value={al.ch} aria-label="CH do docente" onChange={e => { const l = [...a.alocacao]; l[i] = { ...al, ch: +e.target.value }; set({ alocacao: l }) }} />
            <button className="btn ghost sm" onClick={() => set({ alocacao: a.alocacao.filter((_, j) => j !== i) })} aria-label="Remover docente">✕</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => set({ alocacao: [...a.alocacao, { docente: docentes.find(d => d.situacao === 'ativo')?.id ?? docentes[0]?.id ?? '', ch: a.ch }] })}>+ Docente</button>
          {(!novoDoc || novoAlocado) && <button className="btn sm ghost" onClick={() => {
            const d: Docente = { id: uid('d'), nome: '', curto: '', tratamento: 'Prof.', vinculo: a.externo ? 'externo' : 'curso', situacao: 'ativo', obs: '' }
            setNovoParte(null); setNovoDoc(d); setChNovo(Math.max(0, a.ch - somaCh) || a.ch)
          }} disabled={!!novoAlocado} title={novoAlocado ? 'Salve para cadastrar outro' : undefined}>Cadastrar docente novo</button>}
        </div>
        {novoForm}
        {a.alocacao.length > 0 && <small className={somaCh === a.ch ? 'ok' : 'warn'}>{a.alocacao.length > 1 ? `CH dividida: ${a.alocacao.map(x => `${+x.ch || 0}h`).join(' + ')} = ${somaCh}h` : `CH do docente: ${somaCh}h`}{somaCh === a.ch ? ` do componente ✓` : ` · o componente tem ${a.ch}h`}</small>}
        {a.alocacao.length === 0 && <small className="muted">Sem docente, o componente fica “A definir”{a.externo ? ' e entra no memorando de pedido de docente' : ''}.</small>}
      </div>}

      <label className={`chave-card ${a.externo ? 'on' : ''}`}>
        <input type="checkbox" role="switch" checked={a.externo} onChange={e => set({ externo: e.target.checked })} />
        <i className="chave" aria-hidden="true" />
        <span><b>Docente de outro colegiado</b><small>{a.externo ? 'Enquanto ninguém for indicado, o componente fica “A definir” e entra no memorando.' : 'Ligue quando outro colegiado indica o docente (ex.: Matemática, Letras).'}</small></span>
      </label>
      {a.externo && <Campo rotulo="Colegiado responsável"><input className="inp" id="ed-colegiado" value={a.colegiado} onChange={e => set({ colegiado: e.target.value })} placeholder="Ex.: Colegiado de Matemática" /></Campo>}
      {(modular(c) || a.coordenador) && (
        <Campo rotulo="Coordenação do componente (não conta na CH)">
          <select className="inp" id="ed-coord" value={a.coordenador ?? ''} onChange={e => set({ coordenador: e.target.value || undefined })}>
            <option value="">Sem coordenação registrada</option>
            {docentes.filter(d => d.situacao === 'ativo' || d.id === a.coordenador).map(d => <option key={d.id} value={d.id}>{d.nome || 'Docente novo'}{d.vinculo === 'externo' ? ' (externo)' : ''}</option>)}
          </select>
        </Campo>
      )}
      {modular(c) && <CamposModulo proj={proj} aula={a} mudar={modulo => set({ modulo })} />}
      {!a.moduloLivre && !temPartes(a) && (
        <div className="horario-card">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
          <div><b>{resumoHorarios(c, a.horarios) || 'Sem horário'}</b><small className={!esperadas && a.modulo ? 'muted' : marcadas === esperadas ? 'ok' : 'warn'}>{!esperadas && a.modulo ? `${marcadas} aulas marcadas · informe início e fim para conferir` : <>{marcadas} de {esperadas} aula{esperadas === 1 ? '' : 's'} marcada{esperadas === 1 ? '' : 's'}{marcadas < esperadas ? ` · falta${esperadas - marcadas > 1 ? 'm' : ''} ${esperadas - marcadas}` : marcadas > esperadas ? ` · ${marcadas - esperadas} a mais` : ''}</>}</small></div>
          {onMarcarNaGrade && <button className="btn sm" disabled={!valido} onClick={() => onMarcarNaGrade(a, novoAlocado)}>Marcar na grade</button>}
          {a.horarios.length > 0 && <button className="lnk err" onClick={() => set({ horarios: [] })}>Limpar horário</button>}
        </div>
      )}
      <div className="linha">
        <label className="check"><input type="checkbox" checked={a.moduloLivre} onChange={e => set({ moduloLivre: e.target.checked })} /> Módulo livre (sem horário fixo){!a.moduloLivre && sugereModuloLivre(a.nome) && <span className="tag info">sugerido</span>}</label>
        <label className="check"><input type="checkbox" checked={a.optativa} onChange={e => set({ optativa: e.target.checked })} /> Optativa (pode coincidir com outra)</label>
      </div>
      <Campo rotulo="Observação (aparece só aqui e na aba Pendências)"><input className="inp" id="ed-obs" value={a.obs} onChange={e => set({ obs: e.target.value })} /></Campo>
    </Modal>
  )
}
