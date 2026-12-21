import { useState } from 'react'
import type { Aula, Projeto, Semestre } from '../lib/types'
import { aulasEsperadas, corTurma, nomeDocente, periodoDaTurma, rotuloTurma } from '../lib/model'
import { coincidem, datasCompletas, datasValidas, emOrdemDeInicio, proximaSegunda, semanasDe, textoDatas, turmasComMesmaSequencia, type Datas } from '../lib/modular'
import { Modal } from './ui'
import { Icone } from './Icones'

type MudarSem = (fn: (s: Semestre, p: Projeto) => void) => void
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
/** Os módulos dividem algum horário? Só então a sobreposição de datas é choque. */
const dividemHorario = (a: Aula, b: Aula) => !a.moduloLivre && !b.moduloLivre && a.horarios.some(h => b.horarios.includes(h))

/** Faixa no topo da Grade: os módulos da turma em ordem, com as datas. Clicar num módulo mostra o quadro da época dele. */
export function FaixaModulos({ proj, sem, modulos, atual, onEscolher, onDatas }: { proj: Projeto; sem: Semestre; modulos: Aula[]; atual?: string; onEscolher: (id: string) => void; onDatas: () => void }) {
  const c = proj.config
  const docs = new Map(proj.docentes.map(d => [d.id, d]))
  const semDatas = modulos.filter(a => !datasValidas(a.modulo!)).length
  return (
    <section className="bloco faixa-mod" aria-label="Módulos do semestre">
      <header>
        <div><h3>Módulos de {sem.rotulo}</h3><span className="muted">{modulos.length ? 'Clique num módulo para ver o quadro da época dele.' : 'Nenhum componente desta turma tem início e fim.'}</span></div>
        <button className={`btn sm ${semDatas || !modulos.length ? 'pri' : ''}`} onClick={onDatas}><Icone nome="versoes" />Datas dos módulos</button>
      </header>
      {modulos.length > 0 && (
        <div className="fm-cards" role="group" aria-label="Módulo exibido">
          {modulos.map(a => {
            const m = a.modulo!, w = semanasDe(m)
            const choque = modulos.some(b => b !== a && coincidem(c, a, b) && dividemHorario(a, b))
            return (
              <button key={a.id} className={`fm-card ${choque ? 'choque' : ''} ${w ? '' : 'sem'}`} aria-pressed={a.id === atual} onClick={() => onEscolher(a.id)}>
                <span className="mono">{a.codigo} · {a.ch}h</span>
                <b>{a.nome}</b>
                <span className="fm-datas">{w ? <>{textoDatas(m)} <small>{plural(w, 'semana', 'semanas')}</small></> : datasCompletas(m) ? 'Fim antes do início' : 'Datas a definir'}</span>
                <small className="fm-doc">{choque ? 'Sobrepõe outro módulo no mesmo horário' : (a.coordenador ? `Coord. ${nomeDocente(docs.get(a.coordenador))} · ` : '') + (a.alocacao.length ? a.alocacao.slice(0, 3).map(x => nomeDocente(docs.get(x.docente))).join(', ') + (a.alocacao.length > 3 ? ` e mais ${a.alocacao.length - 3}` : '') : 'Docente a definir')}</small>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

/** Datas de todos os módulos de uma turma numa tela só, com a opção de repetir nas turmas de mesma sequência. */
export function DatasModal({ proj, sem, turmaId, mudarSem, onFechar, onSalvo }: { proj: Projeto; sem: Semestre; turmaId: string; mudarSem: MudarSem; onFechar: () => void; onSalvo: (msg: string) => void }) {
  const c = proj.config
  const turma = sem.turmas.find(t => t.id === turmaId)!
  const daTurma = sem.aulas.filter(a => a.turmas.includes(turmaId))
  const [datas, setDatas] = useState<Record<string, Datas | undefined>>(() => Object.fromEntries(daTurma.map(a => [a.id, a.modulo ? { ...a.modulo } : undefined])))
  const [copiar, setCopiar] = useState<string[]>([])
  // a ordem da tabela não muda enquanto a pessoa digita
  const [ordem] = useState(() => [...daTurma].sort((a, b) => emOrdemDeInicio(c)(a, b)).map(a => a.id))
  const comDatas = ordem.map(id => daTurma.find(a => a.id === id)!).filter(a => datas[a.id]).map(a => ({ ...a, modulo: datas[a.id] }))
  const inteiros = ordem.map(id => daTurma.find(a => a.id === id)!).filter(a => !datas[a.id])
  const mudar = (id: string, k: keyof Datas, v: string) => setDatas(d => {
    const n = { ...d, [id]: { ...d[id]!, [k]: v } }
    // ao fechar um módulo, sugere a segunda-feira seguinte para o próximo que ainda não tem início
    if (k === 'fim' && v && datasValidas(n[id]!)) {
      const prox = comDatas[comDatas.findIndex(a => a.id === id) + 1]
      if (prox && !n[prox.id]!.inicio) n[prox.id] = { ...n[prox.id]!, inicio: proximaSegunda(v) }
    }
    return n
  })
  const choques = comDatas.flatMap((a, i) => comDatas.slice(i + 1).filter(b => coincidem(c, a, b) && dividemHorario(a, b)).map(b => `${a.codigo} e ${b.codigo}`))
  // turmas de mesma sequência, considerando o que foi marcado agora nesta janela
  const semAgora: Semestre = { ...sem, aulas: sem.aulas.map(a => (a.id in datas ? { ...a, modulo: datas[a.id] } : a)) }
  const iguais = turmasComMesmaSequencia(c, semAgora, turmaId)
  const seq = (s: Semestre, id: string) => s.aulas.filter(a => a.turmas.includes(id) && a.modulo).sort((a, b) => a.codigo.localeCompare(b.codigo))
  const invertidas = comDatas.some(a => datasCompletas(a.modulo!) && !datasValidas(a.modulo!))
  const copiarOk = copiar.filter(id => iguais.some(t => t.id === id))

  const salvar = () => {
    mudarSem(s => {
      for (const a of s.aulas) if (a.id in datas) { const m = datas[a.id]; if (m) a.modulo = { ...m }; else delete a.modulo }
      const base = seq(s, turmaId).map(a => a.modulo!)
      for (const id of copiarOk) seq(s, id).forEach((a, i) => { a.modulo = { ...base[i] } })
    })
    onSalvo(`Datas de ${rotuloTurma(c, sem, turma, true)} salvas${copiarOk.length ? ` e repetidas em ${plural(copiarOk.length, 'turma', 'turmas')}` : ''}`)
  }
  return (
    <Modal titulo="Datas dos módulos" onClose={onFechar} largura={940} extra={<span className="muted modal-sub"><i className="ponto-cor" style={{ background: corTurma(c, turma).forte }} />{rotuloTurma(c, sem, turma, true)} · {periodoDaTurma(sem, turma)}º semestre · {sem.rotulo}</span>}
      rodape={<><button className="btn ghost" disabled={!comDatas.some(a => a.modulo!.inicio || a.modulo!.fim)} onClick={() => setDatas(d => Object.fromEntries(Object.entries(d).map(([k, m]) => [k, m && { inicio: '', fim: '' }])))}>Limpar datas</button>
        <div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={onFechar}>Cancelar</button><button className="btn pri" disabled={invertidas} onClick={salvar}>Salvar datas</button></div></>}>
      {comDatas.length > 0 ? (
        <div className="scroll-x"><table className="tab dm-tab">
          <thead><tr><th>Módulo</th><th>Início</th><th>Fim</th><th>Duração</th><th>Aulas por semana</th><th><span className="so-leitor">Ações</span></th></tr></thead>
          <tbody>{comDatas.map(a => {
            const m = a.modulo!, w = semanasDe(m), esp = aulasEsperadas(c, a), n = a.horarios.length
            const inv = datasCompletas(m) && !w
            return (
              <tr key={a.id}>
                <td><span className="mono muted">{a.codigo} · {a.ch}h</span><b>{a.nome}</b></td>
                <td><input className="inp" type="date" aria-label={`Início de ${a.nome}`} value={m.inicio} onChange={e => mudar(a.id, 'inicio', e.target.value)} /></td>
                <td><input className={`inp ${inv ? 'warn' : ''}`} type="date" aria-label={`Fim de ${a.nome}`} min={m.inicio || undefined} value={m.fim} onChange={e => mudar(a.id, 'fim', e.target.value)} /></td>
                <td>{inv ? <span className="err">fim antes do início</span> : w ? plural(w, 'semana', 'semanas') : <span className="muted">—</span>}</td>
                <td>{!w ? <span className="muted">—</span> : a.moduloLivre ? <span className="muted">módulo livre</span> : <span className={n === esp ? 'ok' : 'warn'}>{n} de {esp}{n === esp ? ' ✓' : n < esp ? ` · falta${esp - n > 1 ? 'm' : ''} ${esp - n}` : ` · sobra${n - esp > 1 ? 'm' : ''} ${n - esp}`}</span>}</td>
                <td><button className="lnk" title="Este componente dura o semestre todo" onClick={() => setDatas(d => ({ ...d, [a.id]: undefined }))}>Semestre todo</button></td>
              </tr>
            )
          })}</tbody>
        </table></div>
      ) : <p className="muted" style={{ margin: 0 }}>{daTurma.length ? 'Escolha abaixo quais componentes são módulos, com início e fim.' : 'Esta turma ainda não tem componentes. Inclua-os na Grade e volte aqui.'}</p>}
      {choques.length > 0 && <div className="aviso-box err-box">Choque: {choques.join('; ')} se sobrepõem e usam os mesmos horários.</div>}
      {comDatas.length > 0 && <small className="muted">A CH do módulo dividida pelas semanas dá as aulas por semana, contando cada aula como 1h. Feriados e recessos não são descontados.</small>}
      {inteiros.length > 0 && (
        <div className="campo"><span>Duram o semestre todo (clique para transformar em módulo)</span>
          <div className="chips">{inteiros.map(a => <button key={a.id} type="button" className="chip" onClick={() => setDatas(d => ({ ...d, [a.id]: { inicio: '', fim: '' } }))}>+ {a.codigo} {a.nome}</button>)}</div>
        </div>
      )}
      {iguais.length > 0 && (
        <div className="campo"><span>Repetir estas datas nas turmas com a mesma sequência de módulos</span>
          <div className="chips">
            {iguais.map(t => { const on = copiar.includes(t.id); return <button key={t.id} type="button" className="chip" aria-pressed={on} onClick={() => setCopiar(on ? copiar.filter(x => x !== t.id) : [...copiar, t.id])}>{on ? '✓ ' : ''}{rotuloTurma(c, sem, t, true)} · {periodoDaTurma(sem, t)}º</button> })}
            {iguais.length > 1 && <button type="button" className="lnk" onClick={() => setCopiar(copiarOk.length === iguais.length ? [] : iguais.map(t => t.id))}>{copiarOk.length === iguais.length ? 'Desmarcar todas' : 'Marcar todas'}</button>}
          </div>
        </div>
      )}
    </Modal>
  )
}

/** Início e fim no editor de componente */
export function CamposModulo({ proj, aula: a, mudar }: { proj: Projeto; aula: Aula; mudar: (m: Datas | undefined) => void }) {
  const c = proj.config
  const m = a.modulo
  const w = m ? semanasDe(m) : 0
  const inv = m && datasCompletas(m) && !w
  return <>
    <label className={`chave-card ${m ? 'on' : ''}`}>
      <input type="checkbox" role="switch" checked={!!m} onChange={e => mudar(e.target.checked ? { inicio: '', fim: '' } : undefined)} />
      <i className="chave" aria-hidden="true" />
      <span><b>Módulo com início e fim</b><small>{m ? 'Ocupa só parte do semestre. Choque só é apontado com o que acontece na mesma época.' : 'Desligado: o componente dura o semestre todo.'}</small></span>
    </label>
    {m && (
      <div className="linha cm-datas">
        <label className="campo" style={{ flex: '0 1 170px' }}><span>Início</span><input className="inp" id="ed-inicio" type="date" value={m.inicio} onChange={e => mudar({ ...m, inicio: e.target.value })} /></label>
        <label className="campo" style={{ flex: '0 1 170px' }}><span>Fim</span><input className={`inp ${inv ? 'warn' : ''}`} id="ed-fim" type="date" min={m.inicio || undefined} value={m.fim} onChange={e => mudar({ ...m, fim: e.target.value })} /></label>
        <small className={inv ? 'err' : w ? '' : 'muted'}>{inv ? 'O fim vem antes do início.' : w ? `${plural(w, 'semana', 'semanas')} · ${a.ch}h pedem ${plural(aulasEsperadas(c, a), 'aula', 'aulas')} por semana` : 'Pode deixar em branco e definir depois.'}</small>
      </div>
    )}
  </>
}
