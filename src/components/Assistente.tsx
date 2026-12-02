import { useState } from 'react'
import type { ComponenteMatriz, Docente, Habilitacao, Matriz, Projeto, Turma } from '../lib/types'
import { uid } from '../lib/model'
import { baixarModelo, lerArquivoMatriz, resumoImportacao } from './Config'
import { Campo, Modal } from './ui'

type Hab = Habilitacao & { matriz?: { nome: string; ingressoDe: number; componentes: ComponenteMatriz[]; arquivo: string; resumo?: string } }

const PASSOS = ['Curso', 'Horários e regras', 'Matrizes', 'Semestre e turmas', 'Docentes', 'Conferir'] as const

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
  const [ingressos, setIngressos] = useState<Record<string, number[]>>({})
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

  // anos de ingresso que cabem no curso neste semestre: período = (ano − ingresso) × 2 + período
  const anosPossiveis = Array.from({ length: Math.ceil(niveis / 2) + 1 }, (_, k) => ano - k).filter(a => (ano - a) * 2 + periodo <= niveis + 1)
  const ingressosDe = (h: string) => ingressos[h] ?? anosPossiveis.filter(a => (ano - a) * 2 + periodo <= niveis)
  const alternarIngresso = (h: string, a: number) => setIngressos(m => { const atual = m[h] ?? ingressosDe(h); return { ...m, [h]: atual.includes(a) ? atual.filter(x => x !== a) : [...atual, a].sort((x, y) => y - x) } })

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
  const turmas: Turma[] = habs.flatMap(h => ingressosDe(h.id).map(a => ({ id: `${a}-${h.id}`, ingresso: a, habilitacao: h.id, nota: '' })))
  const habsOk = habs.length > 0 && habs.every(h => h.nome.trim() && h.id.trim())
  const podeAvancar = passo === 0 ? !!curso.curso.trim() && !!curso.instituicao.trim() && habsOk : passo === 1 ? turnosUsados.length > 0 : true

  const montar = (): Projeto => {
    const c = structuredClone(base.config)
    const dias = sabado ? c.dias : c.dias.filter(d => !/s[áa]bado/i.test(d))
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

  return (
    <Modal titulo={`Novo curso · passo ${passo + 1} de ${PASSOS.length}: ${PASSOS[passo]}`} onClose={onFechar} largura={760}
      rodape={<>
        <button className="btn ghost" onClick={onPular} title="Abre as Configurações com um projeto em branco">Pular o assistente</button>
        <span style={{ display: 'flex', gap: 8 }}>
          {passo > 0 && <button className="btn" onClick={() => setPasso(passo - 1)}>Voltar</button>}
          {passo < PASSOS.length - 1
            ? <button className="btn pri" disabled={!podeAvancar} onClick={() => setPasso(passo + 1)}>Continuar</button>
            : <button className="btn pri" onClick={() => onConcluir(montar())}>Criar o curso</button>}
        </span>
      </>}>
      <ol className="passos-assist" aria-label="Passos">
        {PASSOS.map((p, i) => <li key={p} className={i === passo ? 'atual' : i < passo ? 'feito' : ''}>{p}</li>)}
      </ol>

      {passo === 0 && <>
        <div className="linha">
          <Campo rotulo="Instituição"><input className="inp" autoFocus value={curso.instituicao} placeholder="Ex.: Universidade Federal do Amapá" onChange={e => setCurso({ ...curso, instituicao: e.target.value })} /></Campo>
          <Campo rotulo="Departamento ou unidade (opcional)"><input className="inp" value={curso.unidade} onChange={e => setCurso({ ...curso, unidade: e.target.value })} /></Campo>
        </div>
        <div className="linha">
          <Campo rotulo="Curso"><input className="inp" value={curso.curso} placeholder="Ex.: Licenciatura em Química" onChange={e => setCurso({ ...curso, curso: e.target.value })} /></Campo>
          <Campo rotulo="Sigla" style={{ flex: '0 0 140px' }}><input className="inp" value={curso.sigla} placeholder="Ex.: QUIM" onChange={e => setCurso({ ...curso, sigla: e.target.value })} /></Campo>
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Habilitações do curso</div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            {PADRAO.map(x => (
              <label key={x.id} className="check"><input type="checkbox" checked={habs.some(h => h.id === x.id)} onChange={() => alternarPadrao(x.id)} />{x.nome}</label>
            ))}
            <button className="btn sm" type="button" onClick={novaOutra}>+ Outra habilitação</button>
          </div>
          {habs.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Marque as habilitações que o curso oferece. Se o curso não tem habilitações, use “+ Outra habilitação” e dê o nome do curso.</p>}
          {habs.map((h, i) => (
            <div key={i} className="linha" style={{ alignItems: 'end' }}>
              {fixa(h.id)
                ? <Campo rotulo="Habilitação"><input className="inp" value={h.nome} disabled /></Campo>
                : <Campo rotulo="Nome da habilitação"><input className="inp" autoFocus={!h.nome} value={h.nome} placeholder="Ex.: Tecnólogo, Habilitação única" onChange={e => setHab(i, { nome: e.target.value, id: idDoNome(e.target.value, h.id), abrev: e.target.value.slice(0, 4) + (e.target.value.length > 4 ? '.' : '') })} /></Campo>}
              <Campo rotulo="Coordenador(a) (opcional)"><input className="inp" value={h.coordenador ?? ''} onChange={e => setHab(i, { coordenador: e.target.value })} /></Campo>
              <button className="btn ghost sm" type="button" aria-label={`Remover ${h.nome || 'habilitação'}`} onClick={() => setHabs(habs.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
      </>}

      {passo === 1 && <>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Turnos em que o curso tem aula</div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {base.config.turnos.map(t => (
              <label key={t.id} className="check"><input type="checkbox" checked={turnosUsados.includes(t.id)} onChange={e => setTurnosUsados(e.target.checked ? [...turnosUsados, t.id] : turnosUsados.filter(x => x !== t.id))} />
                {t.nome} <span className="muted">({t.slots[0].inicio}–{t.slots[t.slots.length - 1].fim}, {t.slots.length} aulas)</span></label>
            ))}
            <label className="check"><input type="checkbox" checked={sabado} onChange={e => setSabado(e.target.checked)} />Aulas no sábado</label>
          </div>
          <p className="muted" style={{ fontSize: 12.5, margin: '6px 0 0' }}>O horário de início e fim de cada aula pode ser ajustado depois em Configurações → Horários.</p>
        </div>
        <div className="linha">
          <Campo rotulo="Períodos do curso"><input className="inp num" type="number" min={1} max={14} value={niveis} onChange={e => setNiveis(+e.target.value || 8)} /></Campo>
          <Campo rotulo="Horas de um componente por aula semanal"><input className="inp num" type="number" min={1} value={chAula} onChange={e => setChAula(+e.target.value || 15)} /></Campo>
          <Campo rotulo="CH mínima de ensino do docente no semestre"><input className="inp num" type="number" min={0} value={chMin} onChange={e => setChMin(+e.target.value || 0)} /></Campo>
        </div>
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Exemplo: com 15, um componente de 60h tem 4 aulas por semana. O mínimo de ensino considera graduação e pós-graduação juntas.</p>
      </>}

      {passo === 2 && <>
        <p style={{ margin: 0 }}>Importe a matriz curricular de cada habilitação: o PDF da estrutura curricular baixado do Sigaa (Portal do Coordenador → Estrutura curricular → imprimir → salvar como PDF) ou uma planilha (.csv) com período, código, nome, carga horária e natureza. Se o curso tiver matriz antiga e nova, importe a mais recente aqui e a outra depois, em Configurações.</p>
        <div><button className="btn sm ghost" onClick={baixarModelo}>Baixar modelo .csv</button></div>
        {habs.map((h, i) => (
          <div key={h.id + i} className="cartao" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <b>{h.nome || 'Habilitação'}</b>
            <div className="linha" style={{ alignItems: 'end' }}>
              <Campo rotulo="PDF do Sigaa ou arquivo .csv"><input className="inp" type="file" accept=".pdf,application/pdf,.csv,.txt,text/csv" onChange={e => importar(i, e.target.files?.[0])} /></Campo>
              {h.matriz && <Campo rotulo="Vale para turmas com ingresso a partir de" style={{ flex: '0 0 240px' }}><input className="inp num" type="number" value={h.matriz.ingressoDe} onChange={e => setHab(i, { matriz: { ...h.matriz!, ingressoDe: +e.target.value } })} /></Campo>}
            </div>
            {h.matriz && <small style={{ color: 'var(--ok)', fontSize: 13 }}>✓ {h.matriz.resumo ?? `${h.matriz.componentes.length} componentes`}</small>}
          </div>
        ))}
        {erroCsv && <span className="status err">{erroCsv}</span>}
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Pode pular este passo e importar depois. Sem matriz, o app não confere códigos nem obrigatórias do período.</p>
      </>}

      {passo === 3 && <>
        <div className="linha">
          <Campo rotulo="Ano do semestre que vai montar" style={{ flex: '0 0 200px' }}><input className="inp num" type="number" value={ano} onChange={e => setAno(+e.target.value)} /></Campo>
          <Campo rotulo="Período" style={{ flex: '0 0 120px' }}><select className="inp" value={periodo} onChange={e => setPeriodo(+e.target.value)}><option value={1}>1</option><option value={2}>2</option></select></Campo>
        </div>
        <p style={{ margin: 0 }}>Marque as turmas que terão aula em {ano}.{periodo}, pelo ano de ingresso. O período de cada turma é calculado automaticamente.</p>
        {habs.map(h => (
          <div key={h.id}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{h.nome}</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {anosPossiveis.map(a => (
                <label key={a} className="check"><input type="checkbox" checked={ingressosDe(h.id).includes(a)} onChange={() => alternarIngresso(h.id, a)} />
                  Ingresso {a} <span className="muted">({(ano - a) * 2 + periodo}º período)</span></label>
              ))}
            </div>
          </div>
        ))}
      </>}

      {passo === 4 && <>
        <p style={{ margin: 0 }}>Cole a lista de docentes, um nome completo por linha. Para docente de outro colegiado, termine a linha com <code>(externo)</code>. Forma de tratamento, nome na grade e disponibilidade podem ser ajustados depois na aba Docentes.</p>
        <textarea className="inp" rows={10} value={docentesTxt} placeholder={'Ana Paula Moreira\nCarlos Eduardo Lima\nJoana Ribeiro (externo)'} onChange={e => setDocentesTxt(e.target.value)} />
        <span className="muted" style={{ fontSize: 12.5 }}>{docentes.length} docente(s){docentes.some(d => d.vinculo === 'externo') ? `, ${docentes.filter(d => d.vinculo === 'externo').length} de outro colegiado` : ''}.</span>
      </>}

      {passo === 5 && (
        <table className="lt">
          <tbody>
            <tr><th>Curso</th><td>{curso.curso} {curso.sigla && `(${curso.sigla.toUpperCase()})`} · {curso.instituicao}{curso.unidade && ` · ${curso.unidade}`}</td></tr>
            <tr><th>Habilitações</th><td>{habs.map(h => h.nome + (h.coordenador ? ` (coord. ${h.coordenador})` : '')).join(' · ')}</td></tr>
            <tr><th>Turnos</th><td>{base.config.turnos.filter(t => turnosUsados.includes(t.id)).map(t => t.nome).join(', ')}{sabado ? ', com sábado' : ''}</td></tr>
            <tr><th>Regras</th><td>{niveis} períodos · {chAula}h por aula semanal · mínimo de {chMin}h de ensino</td></tr>
            <tr><th>Matrizes</th><td>{habs.filter(h => h.matriz).map(h => `${h.nome}: ${h.matriz!.componentes.length} componentes`).join(' · ') || <span className="muted">nenhuma (importe depois em Configurações)</span>}</td></tr>
            <tr><th>Semestre</th><td>{ano}.{periodo} com {turmas.length} turma(s)</td></tr>
            <tr><th>Docentes</th><td>{docentes.length || <span className="muted">nenhum (cadastre depois na aba Docentes)</span>}</td></tr>
          </tbody>
        </table>
      )}
    </Modal>
  )
}
