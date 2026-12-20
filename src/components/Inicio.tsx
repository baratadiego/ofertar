import type { Problema, Projeto, Semestre } from '../lib/types'
import { chAlocada, corTurma, nomeDocente, periodoDaTurma, rotuloTurma, sugereModuloLivre, turmaCurta } from '../lib/model'

type AbaDestino = 'grade' | 'docentes' | 'matriz' | 'pendencias' | 'versoes' | 'exportar' | 'config'
interface Props {
  proj: Projeto
  sem: Semestre
  mudarSem: (fn: (s: Semestre, p: Projeto) => void) => void
  problemas: Problema[]
  irTurma: (turmaId: string, aulaId?: string) => void
  irAba: (aba: AbaDestino) => void
}

const minusc = (t: string) => (/^[A-Z]{2}/.test(t) ? t : t[0].toLowerCase() + t.slice(1))
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Um grupo do quadro "Precisa de atenção": vários problemas do mesmo tipo viram uma linha com o essencial. */
interface Grupo { chave: string; nivel: 'erro' | 'aviso'; titulo: string; n: number; linhas: string[]; codigos?: string; acao: { rotulo: string; ir: () => void } }

export function Inicio({ proj, sem, mudarSem, problemas, irTurma, irAba }: Props) {
  const c = proj.config
  const aulas = sem.aulas
  const docMap = new Map(proj.docentes.map(d => [d.id, d]))
  const semDoc = aulas.filter(a => a.alocacao.length === 0)
  const comHorario = aulas.filter(a => a.moduloLivre || a.horarios.length > 0).length
  const erros = problemas.filter(p => p.nivel === 'erro')
  const avisos = problemas.filter(p => p.nivel === 'aviso')
  const docentesCurso = proj.docentes.filter(d => d.vinculo === 'curso' && d.situacao === 'ativo')
  const chTotal = docentesCurso.reduce((x, d) => x + chAlocada(sem, d.id), 0)
  const abaixoMin = avisos.filter(p => p.tipo.startsWith('CH de ensino abaixo')).length
  const turmas = [...sem.turmas].sort((a, b) => b.ingresso - a.ingresso || a.habilitacao.localeCompare(b.habilitacao))
  const turmasSemConflito = turmas.filter(t => !erros.some(p => p.turmaId === t.id)).length
  const ultimaVersao = sem.versoes[sem.versoes.length - 1]
  const livres = aulas.filter(a => a.moduloLivre)
  const candidatos = aulas.filter(a => !a.moduloLivre && sugereModuloLivre(a.nome))

  // agrupa por tipo; docente afastado vira uma linha por docente, com os componentes em que está alocado
  const grupos: Grupo[] = []
  const porTipo = new Map<string, Problema[]>()
  for (const p of [...erros, ...avisos]) porTipo.set(p.tipo, [...(porTipo.get(p.tipo) ?? []), p])
  for (const [tipo, ps] of porTipo) {
    const nivel = ps[0].nivel as 'erro' | 'aviso'
    const primeiro = ps.find(p => p.turmaId) ?? ps[0]
    const verGrade = { rotulo: 'Ver na grade', ir: () => primeiro.turmaId ? irTurma(primeiro.turmaId, primeiro.aulaIds?.[0]) : irAba('pendencias') }
    if (tipo === 'Docente afastado ou dispensado') {
      const porDoc = new Map<string, Problema[]>()
      for (const p of ps) porDoc.set(p.docenteId ?? '', [...(porDoc.get(p.docenteId ?? '') ?? []), p])
      const linhas = [...porDoc].map(([did, qs]) => {
        const d = docMap.get(did)
        return `${nomeDocente(d)} (${d?.situacao ?? 'indisponível'}${d?.obs ? ' · ' + d.obs : ''}) está em ${plural(qs.length, 'componente', 'componentes')}`
      })
      const codigos = ps.flatMap(p => p.aulaIds ?? []).map(id => aulas.find(a => a.id === id)).filter(Boolean).map(a => `${a!.codigo} ${a!.nome}`)
      grupos.push({ chave: tipo, nivel, titulo: 'Docente afastado com aulas', n: ps.length, linhas, codigos: [...new Set(codigos)].slice(0, 4).join(' · '), acao: { rotulo: 'Trocar docente', ir: () => irAba('docentes') } })
    } else if (tipo === 'Docente a definir') {
      const nomes = semDoc.map(a => a.nome)
      const linha = nomes.slice(0, 3).join(', ') + (nomes.length > 3 ? ` e mais ${nomes.length - 3}` : '')
      grupos.push({ chave: tipo, nivel, titulo: 'Componentes sem docente', n: ps.length, linhas: [linha], acao: { rotulo: 'Gerar memorando', ir: () => irAba('exportar') } })
    } else {
      grupos.push({ chave: tipo, nivel, titulo: tipo, n: ps.length, linhas: ps.slice(0, 2).map(p => p.detalhe ? `${p.texto.split(':')[0]}: ${p.detalhe}` : p.texto), acao: tipo.startsWith('CH') ? { rotulo: 'Ver docentes', ir: () => irAba('docentes') } : verGrade })
    }
  }
  const visiveis = grupos.slice(0, 4)
  const resto = grupos.slice(4)

  // próximos passos: o primeiro que ainda não está feito é o "agora"
  const passos = [
    { rotulo: `Montar a grade das ${plural(turmas.length, 'turma', 'turmas')}`, feito: aulas.length > 0 && comHorario === aulas.length, ir: () => irAba('grade') },
    { rotulo: erros.length ? `Resolver ${plural(erros.length, 'conflito', 'conflitos')}` : 'Resolver os conflitos', feito: erros.length === 0, ir: () => irAba('pendencias') },
    { rotulo: semDoc.length ? `Indicar docentes para ${plural(semDoc.length, 'componente', 'componentes')}` : 'Indicar os docentes', feito: semDoc.length === 0, ir: () => irAba('exportar') },
    { rotulo: 'Guardar versão e gerar documentos', feito: !!ultimaVersao && ultimaVersao.criadaEm >= sem.atualizadoEm, ir: () => irAba('versoes') },
  ]
  const agora = passos.findIndex(p => !p.feito)

  return (
    <div className="inicio">
      <div className="inicio-topo">
        <section className="bloco atencao">
          <header>
            <div><small>Antes de enviar a oferta</small><h3>Precisa de atenção</h3></div>
            <div className="contas">
              <div className={erros.length ? 'err' : ''}><b className="num">{erros.length}</b><span>{erros.length === 1 ? 'conflito ou impedimento' : 'conflitos e impedimentos'}</span></div>
              <div className={avisos.length ? 'warn' : ''}><b className="num">{avisos.length}</b><span>{avisos.length === 1 ? 'aviso para conferir' : 'avisos para conferir'}</span></div>
            </div>
          </header>
          {grupos.length === 0 && <p className="muted vazio-atencao">Nenhuma pendência. A oferta está consistente.</p>}
          {visiveis.map(g => (
            <div key={g.chave} className={`grupo-atencao ${g.nivel}`}>
              <span className="ico" aria-hidden="true">{g.nivel === 'erro' ? '!' : '•'}</span>
              <div className="tx">
                <b>{g.titulo} <span className={`badge ${g.nivel === 'erro' ? 'err' : 'warn'}`}>{g.n}</span></b>
                {g.linhas.map((l, i) => <span key={i}>{l}</span>)}
                {g.codigos && <small className="mono">{g.codigos}</small>}
              </div>
              <button className="btn sm" onClick={g.acao.ir}>{g.acao.rotulo}</button>
            </div>
          ))}
          {(resto.length > 0 || grupos.length > 0) && (
            <footer>
              <span>{resto.length ? `Mais ${resto.reduce((n, g) => n + g.n, 0)}: ${resto.map(g => `${minusc(g.titulo)} (${g.n})`).join(', ')}` : 'Corrija na grade ou marque como “ciente” na aba Pendências o que for intencional.'}</span>
              <button className="vermais" onClick={() => irAba('pendencias')}>Abrir pendências ›</button>
            </footer>
          )}
        </section>

        <div className="inicio-lado">
          <section className="bloco andamento">
            <header><h3>Andamento da oferta</h3></header>
            <div className="metricas">
              {[
                { rot: 'Componentes com horário', v: comHorario, max: aulas.length, cor: comHorario === aulas.length ? 'var(--ok)' : 'var(--accent)' },
                { rot: 'Componentes com docente', v: aulas.length - semDoc.length, max: aulas.length, cor: semDoc.length ? 'var(--warn)' : 'var(--ok)' },
                { rot: 'Turmas sem conflito', v: turmasSemConflito, max: turmas.length, cor: turmasSemConflito < turmas.length ? 'var(--err)' : 'var(--ok)' },
              ].map(m => (
                <div key={m.rot} className="metrica">
                  <span>{m.rot}<b className="num">{m.v} de {m.max}</b></span>
                  <i><em style={{ width: `${m.max ? (m.v / m.max) * 100 : 0}%`, background: m.cor }} /></i>
                </div>
              ))}
            </div>
            <button className="ch-resumo" onClick={() => irAba('docentes')}>
              <b className="num">{chTotal}h</b>
              <span>alocadas a {plural(docentesCurso.length, 'docente ativo', 'docentes ativos')}{abaixoMin ? ` · ${abaixoMin} abaixo do mínimo` : ''}</span>
            </button>
          </section>

          <section className="bloco passos">
            <header><h3>Próximos passos</h3></header>
            <ol>
              {passos.map((p, i) => (
                <li key={p.rotulo} className={p.feito ? 'feito' : i === agora ? 'agora' : ''}>
                  <button onClick={p.ir}><i aria-hidden="true">{p.feito ? '✓' : ''}</i><span>{p.rotulo}</span>{i === agora && <small>agora</small>}</button>
                </li>
              ))}
            </ol>
          </section>

          {(livres.length > 0 || candidatos.length > 0) && (
            <section className="bloco">
              <header><h3>Módulo livre em {sem.rotulo}</h3><span className="badge">{livres.length}</span></header>
              <table className="lt"><tbody>
                {livres.slice(0, 4).map(a => (
                  <tr key={a.id} className="click" onClick={() => irTurma(a.turmas[0], a.id)}>
                    <td><span className="mono muted" style={{ fontSize: 12 }}>{a.codigo}</span> {a.nome}<div className="muted" style={{ fontSize: 12 }}>{a.turmas.map(x => turmaCurta(c, x)).join(' + ')} · {a.alocacao.map(x => nomeDocente(docMap.get(x.docente))).join(', ') || 'docente a definir'}</div></td>
                    <td className="r num muted">{a.ch}h</td>
                  </tr>
                ))}
                {candidatos.map(a => (
                  <tr key={a.id}>
                    <td><span className="mono muted" style={{ fontSize: 12 }}>{a.codigo}</span> {a.nome}<div className="muted" style={{ fontSize: 12 }}>{a.turmas.map(x => turmaCurta(c, x)).join(' + ')} · hoje com horário fixo</div></td>
                    <td className="r"><button className="btn sm" onClick={() => mudarSem(s => { s.aulas.find(x => x.id === a.id)!.moduloLivre = true })}>Módulo livre</button></td>
                  </tr>
                ))}
              </tbody></table>
            </section>
          )}
        </div>
      </div>

      <section className="bloco turmas-cartoes">
        <header><h3>Turmas do semestre</h3><button className="vermais" onClick={() => irAba('grade')}>Abrir a grade ›</button></header>
        <div className="cartoes">
          {turmas.map(t => {
            const as = aulas.filter(a => a.turmas.includes(t.id))
            const comDoc = as.filter(a => a.alocacao.length > 0).length
            const ps = problemas.filter(p => p.turmaId === t.id && p.nivel !== 'info')
            const e = ps.filter(p => p.nivel === 'erro')
            const w = ps.filter(p => p.nivel === 'aviso')
            const cor = corTurma(c, t).forte
            const conflitos = new Set(e.flatMap(p => p.celulas ?? []))
            const ocupadas = new Set(as.filter(a => !a.moduloLivre).flatMap(a => a.horarios))
            const turnos = c.turnos.filter(tn => tn.slots.some(sl => [...ocupadas].some(h => h.endsWith('-' + sl.id))))
            const tns = turnos.length ? turnos : c.turnos.slice(0, 1)
            return (
              <button key={t.id} className="turma-cartao" style={{ borderLeftColor: cor }} onClick={() => irTurma(t.id)}>
                <span className="cab">
                  <b>{rotuloTurma(c, sem, t, true)}</b><small>{periodoDaTurma(sem, t)}º semestre</small>
                  {e.length ? <span className="status err">{plural(e.length, 'conflito', 'conflitos')}</span>
                    : w.length ? <span className="status warn">{plural(w.length, 'aviso', 'avisos')}</span>
                      : <span className="status ok">pronta</span>}
                </span>
                <span className="det">{comDoc}/{as.length} com docente{e[0] ? ` · ${minusc(e[0].tipo)}` : w[0] ? ` · ${minusc(w[0].tipo)}` : ''}</span>
                <span className="semana">
                  <span className="mini" style={{ gridTemplateColumns: `repeat(${c.dias.length}, 1fr)` }} aria-hidden="true">
                    {tns.flatMap(tn => tn.slots).map(sl => c.dias.map((_, d) => {
                      const cel = `${d}-${sl.id}`
                      return <i key={cel} style={conflitos.has(cel) ? { background: 'var(--err)' } : ocupadas.has(cel) ? { background: cor } : undefined} />
                    }))}
                  </span>
                  <small>{plural(ocupadas.size, 'horário ocupado', 'horários ocupados')}{turnos.length ? ` · ${turnos.map(x => x.nome.toLowerCase()).join(' e ')}` : ''}</small>
                </span>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
