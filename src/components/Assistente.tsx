import { useEffect, useState } from 'react'
import type { ComponenteMatriz, Docente, Habilitacao, Matriz, Projeto, Turma } from '../lib/types'
import { corTurma, novaTurma, uid } from '../lib/model'
import { idTurma, ingressosDoSemestre, ordemTurmas, periodoNoSemestre, rotuloIngresso } from '../lib/modular'
import { aplicarFormato, CamposFormato, formatoDe, resumoFormato, type EscolhaFormato } from './Formato'
import { baixarModelo, lerArquivoMatriz, resumoImportacao } from './Config'
import { Campo } from './ui'
import { Icone } from './Icones'

type Hab = Habilitacao & { matriz?: { nome: string; ingressoDe: number; componentes: ComponenteMatriz[]; arquivo: string; resumo?: string } }

const PASSOS = ['Curso', 'Formato e horários', 'Matrizes', 'Semestre e turmas', 'Docentes', 'Conferir'] as const

/**
 * Assistente de primeiro uso: monta um projeto novo em seis passos, a partir do projeto em branco.
 * Tudo pode ser ajustado depois em Configurações.
 */
export function Assistente({ base, onConcluir, onPular, onFechar }: { base: Projeto; onConcluir: (p: Projeto) => void; onPular: () => void; onFechar: () => void }) {
  const sem0 = base.semestres[0]
  const [passo, setPasso] = useState(0)
  const [curso, setCurso] = useState({ instituicao: '', unidade: '', curso: '', sigla: '' })
  const [habs, setHabs] = useState<Hab[]>([])
  const [sabado, setSabado] = useState(false)
  const [turnosUsados, setTurnosUsados] = useState<string[]>(['M', 'T'])
  const [chAula, setChAula] = useState(base.config.chPorAulaSemanal || 15)
  const [chMin, setChMin] = useState(base.config.chMinimaEnsino ?? 120)
  const [niveis, setNiveis] = useState(base.config.niveis || 8)
  const [ano, setAno] = useState(sem0.ano)
  const [periodo, setPeriodo] = useState(sem0.periodo)
  const [ingressos, setIngressos] = useState<Record<string, string[]>>({})
  const [formato, setFormato] = useState<EscolhaFormato>(() => formatoDe(base.config))
  const [docentesTxt, setDocentesTxt] = useState('')
  const [erroCsv, setErroCsv] = useState('')

  const PADRAO: Hab[] = [{ id: 'LIC', nome: 'Licenciatura', abrev: 'Lic.', coordenador: '' }, { id: 'BACH', nome: 'Bacharelado', abrev: 'Bach.', coordenador: '' }]
  const fixa = (id: string) => id === 'LIC' || id === 'BACH'
  const alternarPadrao = (id: string) => setHabs(h => h.some(x => x.id === id)
    ? h.filter(x => x.id !== id)
    : [...h, PADRAO.find(x => x.id === id)!].sort((a, b) => Number(!fixa(a.id)) - Number(!fixa(b.id)) || PADRAO.findIndex(x => x.id === a.id) - PADRAO.findIndex(x => x.id === b.id)))
  const novaOutra = () => setHabs(h => { let n = 1; while (h.some(x => x.id === `H${n}`)) n++; return [...h, { id: `H${n}`, nome: '', abrev: '', coordenador: '' }] })
  const idDoNome = (nome: string, atual: string) => {
    const base = nome.normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase()
    return base && !fixa(base) && !habs.some(x => x.id === base && x.id !== atual) ? base : atual
  }
  const setHab = (i: number, mud: Partial<Hab>) => setHabs(h => h.map((x, j) => (j === i ? { ...x, ...mud } : x)))

  // entradas que cabem no curso neste semestre (uma ou duas por ano), com um período de folga para turmas atrasadas
  const entradasPossiveis = ingressosDoSemestre(formato, ano, periodo, niveis + 1).map(x => ({ ...x, k: idTurma(x.ingresso, '', x.entrada) }))
  const ingressosDe = (h: string) => (ingressos[h] ?? entradasPossiveis.filter(x => x.periodo <= niveis).map(x => x.k)).filter(k => entradasPossiveis.some(x => x.k === k))
  const alternarIngresso = (h: string, k: string) => setIngressos(m => { const atual = ingressosDe(h); return { ...m, [h]: atual.includes(k) ? atual.filter(x => x !== k) : [...atual, k] } })

  const importar = async (i: number, f: File | undefined) => {
    if (!f) return
    setErroCsv('')
    let r: Awaited<ReturnType<typeof lerArquivoMatriz>>
    try { r = await lerArquivoMatriz(f) } catch (e) { setErroCsv(`Não consegui ler ${f.name}: ${(e as Error).message}`); return }
    if (!r.componentes.length) { setErroCsv(`Não encontrei componentes em ${f.name}. Use o modelo .csv ou o PDF da estrutura curricular do Sigaa.`); return }
    const sg = r.sigaa
    setHab(i, { matriz: {
      nome: habs[i].matriz?.nome || (sg?.codigo ? `${habs[i].nome} – ${sg.codigo}` : `Matriz ${habs[i].nome}`.trim()),
      ingressoDe: sg?.vigor?.ano ?? habs[i].matriz?.ingressoDe ?? ano - 4, componentes: r.componentes, arquivo: f.name, resumo: resumoImportacao(r),
    } })
  }

  const docentes: Docente[] = docentesTxt.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const externo = /\((externo|outro colegiado)\)\s*$/i.test(l)
    const nome = l.replace(/\((externo|outro colegiado)\)\s*$/i, '').trim()
    return { id: uid('d'), nome, curto: nome.split(/\s+/).slice(0, 2).join(' '), tratamento: '', vinculo: externo ? 'externo' : 'curso', situacao: 'ativo', obs: '' }
  })
  const turmas: Turma[] = habs.flatMap(h => entradasPossiveis.filter(x => ingressosDe(h.id).includes(x.k)).map(x => novaTurma(x.ingresso, h.id, x.entrada)))
  const cfgFormato = { ...base.config, entradas: formato.entradas }
  const habsOk = habs.length > 0 && habs.every(h => h.nome.trim() && h.id.trim())
  const podeAvancar = passo === 0 ? !!curso.curso.trim() && !!curso.instituicao.trim() && habsOk : passo === 1 ? turnosUsados.length > 0 : true

  const montar = (): Projeto => {
    const c = structuredClone(base.config)
    const dias = sabado ? c.dias : c.dias.filter(d => !/s[áa]bado/i.test(d))
    aplicarFormato(c, formato)
    const matrizes: Matriz[] = habs.filter(h => h.matriz).map(h => ({ id: uid('m'), habilitacao: h.id, nome: h.matriz!.nome, ingressoDe: h.matriz!.ingressoDe, ingressoAte: 9999, componentes: h.matriz!.componentes }))
    return {
      ...base,
      config: {
        ...c, instituicao: curso.instituicao.trim(), unidade: curso.unidade.trim() || undefined, curso: curso.curso.trim(), sigla: (curso.sigla.trim() || curso.curso.trim().slice(0, 4)).toUpperCase(),
        habilitacoes: habs.map(({ matriz: _m, ...h }) => ({ ...h, id: h.id.trim().toUpperCase(), coordenador: h.coordenador?.trim() || undefined })),
        dias, turnos: c.turnos.filter(t => turnosUsados.includes(t.id)), chPorAulaSemanal: chAula, chMinimaEnsino: chMin, niveis, matrizes,
        quadroDepartamento: { cabecalho: [curso.instituicao, curso.unidade].filter(Boolean).map(x => x.toUpperCase()).join('\n'), orientacoes: c.quadroDepartamento?.orientacoes ?? '' },
      },
      docentes,
      semestres: [{ ...structuredClone(sem0), id: `${ano}-${periodo}`, rotulo: `${ano}.${periodo}`, ano, periodo, turmas, atualizadoEm: new Date().toISOString() }],
    }
  }

  const sub = [
    curso.curso.trim() ? `${curso.curso.trim()}${curso.sigla.trim() ? ' · ' + curso.sigla.trim().toUpperCase() : ''}` : 'Instituição, curso, habilitações',
    passo > 1 ? `${formato.formato === 'modular' ? 'Modular · ' : ''}${base.config.turnos.filter(t => turnosUsados.includes(t.id)).map(t => t.nome).join(', ')} · ${niveis} períodos` : 'Semestral ou modular, turnos, CH mínima',
    passo > 2 ? `${habs.filter(h => h.matriz).length} de ${habs.length} importada${habs.length === 1 ? '' : 's'}` : 'PDF do Sigaa ou .csv',
    passo > 3 ? `${ano}.${periodo} · ${turmas.length} turma${turmas.length === 1 ? '' : 's'}` : 'Quais ingressos têm aula',
    passo > 4 ? `${docentes.length} docente${docentes.length === 1 ? '' : 's'}` : 'Cole a lista de nomes',
    'Resumo antes de criar',
  ]
  const norm2 = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
  const contagem = docentes.reduce((m, d) => m.set(norm2(d.nome), (m.get(norm2(d.nome)) ?? 0) + 1), new Map<string, number>())
  const duplicados = [...contagem].filter(([, n]) => n > 1).map(([k]) => docentes.find(d => norm2(d.nome) === k)!.nome)
  const diasUsados = (sabado ? base.config.dias : base.config.dias.filter(d => !/s[áa]bado/i.test(d)))
  const porAula = formato.formato === 'modular' ? formato.semanasLetivas : chAula || 15
  const ex = Math.round(60 / porAula), exMin = Math.round(chMin / porAula)
  const [arrastando, setArrastando] = useState<number | null>(null)
  const turnosSel = base.config.turnos.filter(t => turnosUsados.includes(t.id))
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onFechar])

  return (
    <div className="veu" onMouseDown={e => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="assist" role="dialog" aria-modal="true" aria-label={`Curso novo · passo ${passo + 1} de ${PASSOS.length}: ${PASSOS[passo]}`}>
        <aside className="assist-lado">
          <h2>Curso novo</h2>
          <p className="muted">6 passos · uns 10 minutos. Tudo pode ser ajustado depois em Configurações.</p>
          <ol className="assist-passos">
            {PASSOS.map((p, i) => (
              <li key={p}>
                <button className={i === passo ? 'agora' : i < passo ? 'feito' : ''} aria-current={i === passo ? 'step' : undefined} disabled={i > passo && !(i === passo + 1 && podeAvancar)} onClick={() => setPasso(i)}>
                  <i>{i < passo ? '✓' : i + 1}</i><span><b>{p}</b><small>{sub[i]}</small></span>
                </button>
              </li>
            ))}
          </ol>
          <button className="lnk assist-pular" onClick={onPular} title="Abre as Configurações com um projeto em branco">Pular o assistente</button>
        </aside>
        <div className="assist-main">
          <header>
            <div><small>Passo {passo + 1} de {PASSOS.length}</small><h3>{PASSOS[passo]}</h3></div>
            <button className="btn ghost sm" onClick={onFechar} aria-label="Fechar">✕</button>
          </header>
          <div className="assist-corpo">
            {passo === 0 && <>
              <div className="linha">
                <Campo rotulo="Instituição"><input className="inp" autoFocus value={curso.instituicao} placeholder="Ex.: Universidade Federal do Amapá" onChange={e => setCurso({ ...curso, instituicao: e.target.value })} /></Campo>
                <Campo rotulo="Departamento ou unidade (opcional)"><input className="inp" value={curso.unidade} onChange={e => setCurso({ ...curso, unidade: e.target.value })} /></Campo>
              </div>
              <div className="linha">
                <Campo rotulo="Curso"><input className="inp" value={curso.curso} placeholder="Ex.: Licenciatura em Química" onChange={e => setCurso({ ...curso, curso: e.target.value })} /></Campo>
                <Campo rotulo="Sigla" style={{ flex: '0 0 120px' }}><input className="inp" value={curso.sigla} placeholder="Ex.: QUIM" onChange={e => setCurso({ ...curso, sigla: e.target.value })} /></Campo>
              </div>
              <div className="assist-rot">Habilitações do curso</div>
              <div className="assist-chips">
                {PADRAO.map(x => <button key={x.id} type="button" className="chip" aria-pressed={habs.some(h => h.id === x.id)} onClick={() => alternarPadrao(x.id)}>{habs.some(h => h.id === x.id) ? '✓ ' : ''}{x.nome}</button>)}
                <button className="chip" type="button" onClick={novaOutra}>+ Outra habilitação</button>
              </div>
              {habs.length === 0 && <p className="muted assist-nota">Marque as habilitações que o curso oferece. Se o curso não tem habilitações, use “+ Outra habilitação” e dê o nome do curso.</p>}
              {habs.map((h, i) => (
                <div key={i} className="assist-hab">
                  <span className="hab-letra">{(h.abrev || h.nome || '?')[0]}</span>
                  {fixa(h.id)
                    ? <Campo rotulo="Habilitação"><input className="inp" value={h.nome} disabled /></Campo>
                    : <Campo rotulo="Nome da habilitação"><input className="inp" autoFocus={!h.nome} value={h.nome} placeholder="Ex.: Tecnólogo, Habilitação única" onChange={e => setHab(i, { nome: e.target.value, id: idDoNome(e.target.value, h.id), abrev: e.target.value.slice(0, 4) + (e.target.value.length > 4 ? '.' : '') })} /></Campo>}
                  <Campo rotulo="Coordenador(a) (opcional)"><input className="inp" value={h.coordenador ?? ''} placeholder="Pode preencher depois" onChange={e => setHab(i, { coordenador: e.target.value })} /></Campo>
                  <button className="btn ghost sm" type="button" aria-label={`Remover ${h.nome || 'habilitação'}`} onClick={() => setHabs(habs.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
              <div className="assist-previa">
                <div className="papel-cab">
                  <b>{(curso.instituicao || 'Nome da instituição').toUpperCase()}</b>
                  {curso.unidade && <span>{curso.unidade}</span>}
                  <span>Curso de {curso.curso || '…'}{curso.sigla ? ` (${curso.sigla.toUpperCase()})` : ''}</span>
                  <b>OFERTA DE COMPONENTES · {ano}.{periodo}</b>
                </div>
                <div><b>Assim o curso aparece nos documentos</b><p className="muted">Cabeçalho da oferta para discentes, do quadro do Departamento e dos memorandos. O coordenador de cada habilitação assina o quadro.</p></div>
              </div>
            </>}

            {passo === 1 && <>
              <div className="assist-rot">Como o curso se organiza</div>
              <CamposFormato valor={formato} mudar={setFormato} />
              <div className="assist-rot">Turnos em que o curso tem aula</div>
              <div className="assist-turnos">
                {base.config.turnos.map(t => {
                  const on = turnosUsados.includes(t.id)
                  return (
                    <label key={t.id} className={`chave-card ${on ? 'on' : ''}`}>
                      <input type="checkbox" role="switch" checked={on} onChange={e => setTurnosUsados(e.target.checked ? [...turnosUsados, t.id] : turnosUsados.filter(x => x !== t.id))} />
                      <span><b>{t.nome}</b><small>{t.slots[0].inicio}–{t.slots[t.slots.length - 1].fim} · {t.slots.length} aulas</small></span><i className="chave" aria-hidden="true" />
                    </label>
                  )
                })}
                <label className={`chave-card ${sabado ? 'on' : ''}`}>
                  <input type="checkbox" role="switch" checked={sabado} onChange={e => setSabado(e.target.checked)} />
                  <span><b>Sábado</b><small>Aulas aos sábados</small></span><i className="chave" aria-hidden="true" />
                </label>
              </div>
              <div className="assist-semana">
                <div className="assist-semana-cab"><b>Como a grade vai ficar</b><span className="muted">{diasUsados.length} dias × {turnosSel.reduce((t, x) => t + x.slots.length, 0)} aulas · horários ajustáveis depois</span></div>
                <div className="sem-grade" style={{ gridTemplateColumns: `60px repeat(${diasUsados.length}, minmax(0, 1fr))` }}>
                  <span />{diasUsados.map(d => <span key={d} className="sem-dia">{d.replace(' feira', '')}</span>)}
                  {base.config.turnos.map(t => [<span key={t.id} className="sem-turno">{t.nome}</span>, ...diasUsados.map(d => <span key={d} className={`sem-cel ${turnosUsados.includes(t.id) ? 'on' : ''}`}>{t.slots.map(s => <i key={s.id} />)}</span>)])}
                </div>
              </div>
              <div className="assist-rot">Regras de carga horária</div>
              <div className="linha">
                <Campo rotulo="Períodos do curso"><input className="inp num" type="number" min={1} max={14} value={niveis} onChange={e => setNiveis(+e.target.value || 8)} /></Campo>
                {formato.formato !== 'modular' && <Campo rotulo="Horas por aula semanal"><input className="inp num" type="number" min={1} value={chAula} onChange={e => setChAula(+e.target.value || 15)} /></Campo>}
                <Campo rotulo="CH mínima de ensino do docente"><input className="inp num" type="number" min={0} value={chMin} onChange={e => setChMin(+e.target.value || 0)} /></Campo>
              </div>
              <div className="assist-exemplo">
                <span><b>60h</b>{Array.from({ length: Math.min(ex, 12) }, (_, i) => <i key={i} />)}<small>{ex} aulas por semana</small></span>
                <span className="min"><b>{chMin}h</b>{Array.from({ length: Math.min(exMin, 16) }, (_, i) => <i key={i} />)}<small>mínimo do docente: {exMin} aulas</small></span>
              </div>
              <p className="muted assist-nota">O mínimo de ensino considera graduação e pós-graduação juntas.</p>
            </>}

            {passo === 2 && <>
              <p className="assist-p">Importe a matriz de cada habilitação: o PDF da estrutura curricular do Sigaa (Portal do Coordenador → Estrutura curricular → Imprimir → Salvar como PDF) ou um .csv com período, código, nome, CH e natureza. <button className="lnk" onClick={baixarModelo}>Baixar modelo .csv</button></p>
              {habs.map((h, i) => {
                const nvs = h.matriz ? [...new Set(h.matriz.componentes.map(x => x.nivel).filter(Boolean))].sort((a, b) => a - b) : []
                const chN = (n: number) => h.matriz!.componentes.filter(x => x.nivel === n).reduce((t, x) => t + x.ch, 0)
                const mx = Math.max(1, ...nvs.map(chN))
                return h.matriz ? (
                  <div key={h.id + i} className="assist-matriz">
                    <div className="assist-matriz-cab">
                      <div><b>{h.nome}</b><span className="ok">✓ {h.matriz.resumo ?? `${h.matriz.componentes.length} componentes`}</span><small className="muted">{h.matriz.arquivo}</small></div>
                      <label className="btn sm">Trocar arquivo<input type="file" hidden accept=".pdf,application/pdf,.csv,.txt,text/csv" onChange={e => importar(i, e.target.files?.[0])} /></label>
                    </div>
                    <div className="assist-barras">{nvs.map(n => <div key={n} title={`${n}º período · ${chN(n)}h`}><i style={{ height: `${(chN(n) / mx) * 100}%` }} /><span>{n}º</span></div>)}</div>
                    <Campo rotulo="Vale para turmas com ingresso a partir de" style={{ maxWidth: 260 }}><input className="inp num" type="number" value={h.matriz.ingressoDe} onChange={e => setHab(i, { matriz: { ...h.matriz!, ingressoDe: +e.target.value } })} /></Campo>
                  </div>
                ) : (
                  <label key={h.id + i} className={`assist-drop ${arrastando === i ? 'sobre' : ''}`}
                    onDragOver={e => { e.preventDefault(); setArrastando(i) }} onDragLeave={() => setArrastando(null)}
                    onDrop={e => { e.preventDefault(); setArrastando(null); importar(i, e.dataTransfer.files?.[0]) }}>
                    <input type="file" hidden accept=".pdf,application/pdf,.csv,.txt,text/csv" onChange={e => importar(i, e.target.files?.[0])} />
                    <Icone nome="exportar" /><b>{h.nome || 'Habilitação'}: solte aqui o PDF do Sigaa ou o .csv</b><span className="muted">ou clique para escolher o arquivo. É lido no próprio navegador.</span>
                  </label>
                )
              })}
              {erroCsv && <div className="aviso-box err-box">{erroCsv}</div>}
              <p className="muted assist-nota">Pode pular e importar depois. Sem matriz, o app não confere códigos nem obrigatórias do período. Se houver matriz antiga e nova, importe a mais recente aqui e a outra em Configurações.</p>
            </>}

            {passo === 3 && <>
              <div className="linha">
                <Campo rotulo="Ano do semestre" style={{ flex: '0 0 140px' }}><input className="inp num" type="number" value={ano} onChange={e => setAno(+e.target.value)} /></Campo>
                <Campo rotulo="Período" style={{ flex: '0 0 110px' }}><select className="inp" value={periodo} onChange={e => setPeriodo(+e.target.value)}><option value={1}>1</option><option value={2}>2</option></select></Campo>
                <p className="muted assist-nota" style={{ alignSelf: 'end' }}>Vai montar a oferta de {ano}.{periodo}.</p>
              </div>
              <p className="assist-p">Marque as turmas que terão aula, pelo ano de ingresso. O período de cada turma é calculado sozinho.</p>
              {habs.map(h => (
                <div key={h.id}>
                  <div className="assist-rot">{h.nome}</div>
                  <div className="assist-ingressos">
                    {entradasPossiveis.map(x => {
                      const on = ingressosDe(h.id).includes(x.k); const p = x.periodo
                      return <button key={x.k} type="button" className={`ingresso ${on ? 'on' : ''} ${p > niveis ? 'fora' : ''}`} aria-pressed={on} onClick={() => alternarIngresso(h.id, x.k)}><b>Ingresso {rotuloIngresso(cfgFormato, x)}</b><small>{p > niveis ? 'além do último período' : `${p}º período`}</small>{on && <i>✓</i>}</button>
                    })}
                  </div>
                </div>
              ))}
              <div className="assist-gerado">
                <div><b>Turmas que vão aparecer na grade</b><span className="muted">{turmas.length}</span></div>
                <div className="assist-chips">{[...turmas].sort(ordemTurmas).map(t => <span key={t.id} className="turma-chip"><i style={{ background: corTurma(cfgFormato, t).forte }} />T{rotuloIngresso(cfgFormato, t)} {habs.find(h => h.id === t.habilitacao)?.abrev || habs.find(h => h.id === t.habilitacao)?.nome} · {periodoNoSemestre(ano, periodo, t.ingresso, t.entrada)}º</span>)}</div>
                {turmas.length === 0 && <span className="muted">Nenhuma turma marcada.</span>}
              </div>
            </>}

            {passo === 4 && <>
              <p className="assist-p">Cole a lista de docentes, um nome completo por linha. Para docente de outro colegiado, termine a linha com <code>(externo)</code>. Tratamento, nome na grade e disponibilidade ficam para a aba Docentes.</p>
              <div className="assist-docs">
                <textarea className="inp" rows={14} value={docentesTxt} placeholder={'Ana Paula Moreira\nCarlos Eduardo Lima\nJoana Ribeiro (externo)'} onChange={e => setDocentesTxt(e.target.value)} aria-label="Lista de docentes" />
                <div className="assist-docs-lista">
                  <div className="assist-docs-cab"><b>Como o app entendeu</b><span className="muted">{docentes.length} docente{docentes.length === 1 ? '' : 's'}{docentes.some(d => d.vinculo === 'externo') ? ` · ${docentes.filter(d => d.vinculo === 'externo').length} de outro colegiado` : ''}</span></div>
                  {docentes.length === 0 && <p className="muted assist-nota">A lista aparece aqui enquanto você cola.</p>}
                  {docentes.map((d, i) => {
                    const dup = (contagem.get(norm2(d.nome)) ?? 0) > 1
                    return <div key={i} className={`assist-doc ${dup ? 'dup' : ''}`}><b>{d.curto}</b><span>{d.nome}</span><em className={d.vinculo === 'externo' ? 'ext' : ''}>{dup ? 'repetido' : d.vinculo === 'externo' ? 'outro colegiado' : 'do curso'}</em></div>
                  })}
                </div>
              </div>
              {duplicados.length > 0 && <div className="aviso-box">{duplicados.join(', ')} aparece{duplicados.length > 1 ? 'm' : ''} mais de uma vez. Apague a linha repetida para não criar dois cadastros.</div>}
            </>}

            {passo === 5 && <>
              <div className="assist-resumo">
                {([
                  ['Curso', `${curso.curso}${curso.sigla ? ` (${curso.sigla.toUpperCase()})` : ''} · ${curso.instituicao}${curso.unidade ? ` · ${curso.unidade}` : ''}`, 0],
                  ['Habilitações', habs.map(h => h.nome + (h.coordenador ? ` (coord. ${h.coordenador})` : '')).join(' · ') || '—', 0],
                  ['Formato', resumoFormato(formato), 1],
                  ['Turnos e regras', `${turnosSel.map(t => t.nome).join(', ')}${sabado ? ', com sábado' : ''} · ${niveis} períodos · ${formato.formato === 'modular' ? '' : `${chAula}h por aula semanal · `}mínimo de ${chMin}h`, 1],
                  ['Matrizes', habs.filter(h => h.matriz).map(h => `${h.nome}: ${h.matriz!.componentes.length} componentes`).join(' · ') || 'nenhuma (importe depois em Configurações)', 2],
                  ['Semestre', `${ano}.${periodo} com ${turmas.length} turma${turmas.length === 1 ? '' : 's'}`, 3],
                  ['Docentes', docentes.length ? `${docentes.length}${duplicados.length ? ` · ${duplicados.length} repetido${duplicados.length > 1 ? 's' : ''}` : ''}` : 'nenhum (cadastre depois na aba Docentes)', 4],
                ] as [string, string, number][]).map(([k, v, p]) => (
                  <div key={k} className="assist-res-lin"><span>{k}</span><b>{v}</b><button className="lnk" onClick={() => setPasso(p)}>Editar</button></div>
                ))}
              </div>
              <div className="assist-depois">
                <b>O que acontece depois</b>
                <ol>
                  <li>A grade de cada turma abre vazia, pronta para incluir os componentes{habs.some(h => h.matriz) ? ' (a busca usa a matriz importada)' : ''}.</li>
                  <li>Salve o arquivo .json na pasta da coordenação: é a cópia de segurança.</li>
                  <li>As pendências apontam o que falta: obrigatórias sem oferta, docentes a definir, choques.</li>
                </ol>
              </div>
            </>}
          </div>
          <footer>
            <span className="muted">{passo === 5 ? 'Nada é enviado para servidores' : 'Tudo pode ser ajustado depois'}</span>
            <span style={{ display: 'flex', gap: 8 }}>
              {passo > 0 && <button className="btn" onClick={() => setPasso(passo - 1)}>Voltar</button>}
              {passo < PASSOS.length - 1
                ? <button className="btn pri" disabled={!podeAvancar} onClick={() => setPasso(passo + 1)}>Continuar: {PASSOS[passo + 1]} →</button>
                : <button className="btn pri" onClick={() => onConcluir(montar())}>Criar o curso</button>}
            </span>
          </footer>
        </div>
      </div>
    </div>
  )
}
