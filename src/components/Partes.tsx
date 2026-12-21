import type { Alocacao, Aula, Docente, Parte, Projeto } from '../lib/types'
import { aulasEsperadasParte, resumoHorarios, uid } from '../lib/model'
import { chParaDistribuir, dividir, gruposSemDocente, juntar, letraGrupo, nGrupos, nomesSugeridos, sincronizar } from '../lib/partes'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Chave e cartões das partes no editor de componente */
export function CamposPartes({ proj, aula: a, docentes, mudar, onMarcar, onCadastrar }: {
  proj: Projeto; aula: Aula; docentes: Docente[]; mudar: (a: Aula) => void
  /** salva e abre a grade para marcar os horários desta parte */
  onMarcar?: (parteId: string) => void
  /** abre o cadastro de docente novo, que entra nesta parte */
  onCadastrar: (parteId: string) => void
}) {
  const c = proj.config
  const partes = a.partes ?? []
  const alterar = (fn: (ps: Parte[]) => void) => { const b = structuredClone(a); fn(b.partes!); mudar(sincronizar(b)) }
  const soma = partes.reduce((t, p) => t + (+p.ch || 0), 0)
  const primeiroAtivo = docentes.find(d => d.situacao === 'ativo')?.id ?? docentes[0]?.id ?? ''
  return <>
    <label className={`chave-card ${partes.length ? 'on' : ''}`}>
      <input type="checkbox" role="switch" checked={partes.length > 0} onChange={e => mudar(e.target.checked ? dividir(a, c, uid) : juntar(a))} />
      <i className="chave" aria-hidden="true" />
      <span><b>Dividir em partes</b><small>{partes.length
        ? 'Cada parte tem CH, docentes e horários próprios. No Sigaa e no quadro do Departamento, a turma continua inteira no componente.'
        : `Ex.: ${nomesSugeridos(c).join(' e ')}, cada uma com seus docentes e horários. Grupos que têm aula ao mesmo tempo também entram aqui.`}</small></span>
    </label>
    {partes.length > 0 && <div className="partes">
      {partes.map((p, i) => {
        const n = nGrupos(p), esp = aulasEsperadasParte(c, a, p), marc = p.horarios.length
        const somaDoc = p.alocacao.reduce((t, x) => t + (+x.ch || 0), 0)
        const faltam = gruposSemDocente(p)
        const mudarAloc = (j: number, patch: Partial<Alocacao>) => alterar(ps => { ps[i].alocacao[j] = { ...ps[i].alocacao[j], ...patch } })
        return (
          <section key={p.id} className="parte-card" aria-label={`Parte ${p.nome}`}>
            <div className="linha">
              <label className="campo" style={{ flex: '1 1 160px' }}><span>Parte</span><input className="inp" value={p.nome} onChange={e => alterar(ps => { ps[i].nome = e.target.value })} /></label>
              <label className="campo" style={{ flex: '0 0 84px' }}><span>CH (h)</span><input className="inp num" type="number" min={0} value={p.ch} onChange={e => alterar(ps => { ps[i].ch = +e.target.value })} /></label>
              <label className="campo" style={{ flex: '0 0 136px' }}><span>Grupos</span>
                <select className="inp" value={n} onChange={e => alterar(ps => {
                  const g = +e.target.value
                  ps[i].grupos = g > 1 ? g : undefined
                  ps[i].alocacao = ps[i].alocacao.map((x, k) => (g > 1 ? { ...x, grupo: Math.min(x.grupo ?? k + 1, g) } : { docente: x.docente, ch: x.ch }))
                })}>
                  <option value={1}>Turma inteira</option>
                  {[2, 3, 4, 5, 6, 8, 10].map(g => <option key={g} value={g}>{g} grupos</option>)}
                </select>
              </label>
              {partes.length > 2 && <button className="btn ghost sm" style={{ alignSelf: 'end' }} onClick={() => alterar(ps => { ps.splice(i, 1) })} aria-label={`Remover ${p.nome}`}>✕</button>}
            </div>
            {n > 1 && <small className="muted">Os {n} grupos têm aula ao mesmo tempo, cada um com seu docente: cada um recebe as {p.ch}h da parte.</small>}
            {p.alocacao.map((al, j) => (
              <div className={`aloc ${n > 1 ? 'com-grupo' : ''}`} key={j}>
                {n > 1 && <select className="inp" value={al.grupo ?? 1} aria-label="Grupo" onChange={e => mudarAloc(j, { grupo: +e.target.value })}>
                  {Array.from({ length: n }, (_, g) => <option key={g} value={g + 1}>Grupo {letraGrupo(g + 1)}</option>)}
                </select>}
                <select className="inp" value={al.docente} aria-label="Docente" onChange={e => mudarAloc(j, { docente: e.target.value })}>
                  {docentes.map(d => <option key={d.id} value={d.id}>{d.nome || 'Docente novo'}{d.vinculo === 'externo' ? ' (externo)' : ''}{d.situacao !== 'ativo' ? ` — ${d.situacao}` : ''}</option>)}
                </select>
                <input className="inp num" type="number" min={0} value={al.ch} aria-label="CH do docente" onChange={e => mudarAloc(j, { ch: +e.target.value })} />
                <button className="btn ghost sm" onClick={() => alterar(ps => { ps[i].alocacao.splice(j, 1) })} aria-label="Remover docente">✕</button>
              </div>
            ))}
            <div className="parte-pe">
              <button className="btn sm" onClick={() => alterar(ps => { ps[i].alocacao.push({ docente: primeiroAtivo, ch: p.ch, ...(n > 1 ? { grupo: faltam[0] ?? 1 } : {}) }) })}>+ Docente{n > 1 && faltam.length ? ` no grupo ${letraGrupo(faltam[0])}` : ''}</button>
              <button className="btn sm ghost" onClick={() => onCadastrar(p.id)}>Cadastrar docente novo</button>
              <small className={!p.alocacao.length ? 'muted' : faltam.length || somaDoc !== chParaDistribuir(p) ? 'warn' : 'ok'}>
                {!p.alocacao.length ? 'Docente a definir'
                  : faltam.length ? `Sem docente: grupo${faltam.length > 1 ? 's' : ''} ${faltam.map(letraGrupo).join(', ')}`
                  : somaDoc === chParaDistribuir(p) ? `${somaDoc}h distribuídas ✓` : `Docentes somam ${somaDoc}h; esperado ${chParaDistribuir(p)}h`}
              </small>
            </div>
            {!a.moduloLivre && <div className="parte-hor">
              <span><b>{resumoHorarios(c, p.horarios) || 'Sem horário'}</b>
                <small className={!esp ? 'muted' : marc === esp ? 'ok' : 'warn'}>{esp ? `${marc} de ${plural(esp, 'aula', 'aulas')} na semana` : `${plural(marc, 'aula marcada', 'aulas marcadas')}`}</small></span>
              {onMarcar && <button className="btn sm" onClick={() => onMarcar(p.id)}>Marcar na grade</button>}
              {marc > 0 && <button className="lnk err" onClick={() => alterar(ps => { ps[i].horarios = [] })}>Limpar</button>}
            </div>}
          </section>
        )
      })}
      <div className="parte-pe">
        <button className="btn sm ghost" onClick={() => alterar(ps => { ps.push({ id: uid('p'), nome: `Parte ${ps.length + 1}`, ch: Math.max(0, a.ch - soma), alocacao: [], horarios: [] }) })}>+ Parte</button>
        <small className={soma === a.ch ? 'ok' : 'warn'}>{partes.map(p => `${p.ch}h`).join(' + ')} = {soma}h{soma === a.ch ? ' do componente ✓' : ` · o componente tem ${a.ch}h`}</small>
      </div>
    </div>}
  </>
}
