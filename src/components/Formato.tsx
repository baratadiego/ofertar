import { useState } from 'react'
import type { Config, Projeto, Semestre } from '../lib/types'
import { duasEntradas, ingressosDoSemestre, modular, rotuloIngresso } from '../lib/modular'
import { novaTurma } from '../lib/model'
import { Campo, Modal } from './ui'

export interface EscolhaFormato { formato: 'semestral' | 'modular'; entradas: 1 | 2; semanasLetivas: number }
export const formatoDe = (c: Config): EscolhaFormato => ({ formato: c.formato ?? 'semestral', entradas: c.entradas ?? 1, semanasLetivas: c.semanasLetivas ?? 18 })
/** Grava só o que foge do padrão, para o arquivo dos cursos semestrais continuar igual */
export function aplicarFormato(c: Config, e: EscolhaFormato) {
  if (e.formato === 'modular') { c.formato = 'modular'; c.semanasLetivas = e.semanasLetivas } else { delete c.formato; delete c.semanasLetivas }
  if (e.entradas === 2) c.entradas = 2; else delete c.entradas
}
export const resumoFormato = (e: EscolhaFormato) => `${e.formato === 'modular' ? `Modular, ${e.semanasLetivas} semanas letivas` : 'Semestral'} · ${e.entradas === 2 ? 'duas entradas por ano' : 'uma entrada por ano'}`

/** Os campos do formato, usados no assistente de curso novo e em Configurações */
export function CamposFormato({ valor: v, mudar, travaEntrada }: { valor: EscolhaFormato; mudar: (e: EscolhaFormato) => void; travaEntrada?: string }) {
  const opcao = (id: EscolhaFormato['formato'], tit: string, desc: string, ex: string) => (
    <label className={`ns-op fmt-op ${v.formato === id ? 'on' : ''}`}>
      <input type="radio" name="formato" checked={v.formato === id} onChange={() => mudar({ ...v, formato: id })} />
      <span><b>{tit}</b><small>{desc}</small><em>{ex}</em></span>
      <span className={`fmt-fig ${id}`} aria-hidden="true">{id === 'semestral' ? <><i /><i /><i /></> : <><u><i /><i /><i /></u><i /><i /></>}</span>
    </label>
  )
  return <>
    <div className="fmt-ops" role="radiogroup" aria-label="Formato do curso">
      {opcao('semestral', 'Semestral', 'Cada componente dura o semestre todo, sempre na mesma semana.', 'Ex.: Ciências Biológicas')}
      {opcao('modular', 'Modular', 'Módulos em sequência, cada um com início e fim, ao lado de componentes do semestre todo.', 'Ex.: Medicina')}
    </div>
    {v.formato === 'modular' && (
      <div className="linha fmt-sem">
        <Campo rotulo="Semanas letivas" style={{ flex: '0 0 130px' }}><input className="inp num" type="number" min={1} max={30} value={v.semanasLetivas} onChange={e => mudar({ ...v, semanasLetivas: Math.max(1, +e.target.value || 18) })} /></Campo>
        <small className="muted">Usadas nos componentes que duram o semestre todo: 135h em {v.semanasLetivas} semanas = {Math.round(135 / v.semanasLetivas)} aulas por semana. Nos módulos, valem as semanas de cada um.</small>
      </div>
    )}
    <label className={`chave-card ${v.entradas === 2 ? 'on' : ''}`} style={travaEntrada ? { cursor: 'default' } : undefined}>
      <input type="checkbox" role="switch" checked={v.entradas === 2} disabled={!!travaEntrada} onChange={e => mudar({ ...v, entradas: e.target.checked ? 2 : 1 })} />
      <i className="chave" aria-hidden="true" />
      <span><b>Duas entradas por ano</b><small>{travaEntrada ?? (v.entradas === 2 ? 'As turmas são identificadas por ano e semestre (T2027.1 e T2027.2) e todos os períodos têm aula em todo semestre.' : 'Ligue se o curso recebe turmas no 1º e no 2º semestre.')}</small></span>
    </label>
  </>
}

/** Modal de Configurações: troca o formato sem apagar nada do que já foi montado */
export function FormatoModal({ proj, sem, onSalvar, onFechar }: { proj: Projeto; sem: Semestre; onSalvar: (e: EscolhaFormato, incluirTurmas: boolean) => void; onFechar: () => void }) {
  const c = proj.config
  const atual = formatoDe(c)
  const [v, setV] = useState(atual)
  const [incluir, setIncluir] = useState(true)
  const comSegunda = proj.semestres.filter(s => s.turmas.some(t => t.entrada === 2))
  const datados = proj.semestres.reduce((n, s) => n + s.aulas.filter(a => a.modulo).length, 0)
  const novoC = { ...c, entradas: v.entradas }
  const faltam = v.entradas === 2 && !duasEntradas(c) ? turmasQueFaltam(novoC, sem) : []
  const mudou = JSON.stringify(v) !== JSON.stringify(atual)
  const efeitos = [
    v.formato === 'modular' && !modular(c) && 'A Grade ganha a faixa de módulos, com as datas de cada turma.',
    v.formato === 'modular' && !modular(c) && 'Choque só é apontado quando os períodos se sobrepõem, para a turma e para o docente.',
    v.formato === 'modular' && !modular(c) && (datados ? `As datas guardadas em ${datados} componente${datados > 1 ? 's voltam' : ' volta'} a valer.` : 'Os componentes atuais continuam durando o semestre todo até você marcá-los como módulo.'),
    v.formato === 'modular' && !modular(c) && 'A conferência de aulas por semana passa a contar cada aula como 1h.',
    v.formato === 'semestral' && modular(c) && 'As datas dos módulos deixam de valer: componentes no mesmo horário voltam a ser choque.',
    v.formato === 'semestral' && modular(c) && datados > 0 && `Nada é apagado: as datas de ${datados} componente${datados > 1 ? 's ficam guardadas' : ' ficam guardadas'} e voltam se você escolher Modular de novo.`,
    v.entradas === 2 && !duasEntradas(c) && 'As turmas atuais passam a aparecer como entrada de 1º semestre (T2027 vira T2027.1), sem perder nada.',
    v.entradas === 1 && duasEntradas(c) && 'As turmas voltam a ser identificadas só pelo ano de ingresso.',
  ].filter(Boolean) as string[]
  return (
    <Modal titulo="Formato do curso" onClose={onFechar} largura={720} extra={<span className="muted modal-sub">{c.curso} · vale para todos os semestres</span>}
      rodape={<><span className="muted" style={{ fontSize: 13 }}>{mudou ? resumoFormato(v) : 'Nenhuma mudança'}</span><div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={onFechar}>Cancelar</button><button className="btn pri" disabled={!mudou} onClick={() => onSalvar(v, incluir && faltam.length > 0)}>Aplicar formato</button></div></>}>
      <CamposFormato valor={v} mudar={setV} travaEntrada={comSegunda.length && v.entradas === 2 ? `Há turmas de 2º semestre em ${comSegunda.map(s => s.rotulo).join(', ')}. Remova-as para voltar a uma entrada por ano.` : undefined} />
      {faltam.length > 0 && (
        <label className={`ns-op ${incluir ? 'on' : ''}`}>
          <input type="checkbox" checked={incluir} onChange={e => setIncluir(e.target.checked)} />
          <span><b>Incluir em {sem.rotulo} as {faltam.length} turmas que faltam</b><small>{faltam.map(t => `T${rotuloIngresso(novoC, t)}`).filter((x, i, l) => l.indexOf(x) === i).join(', ')}</small></span>
        </label>
      )}
      {efeitos.length > 0 && <div className="fmt-efeitos"><b>O que muda</b><ul>{efeitos.map(x => <li key={x}>{x}</li>)}</ul></div>}
    </Modal>
  )
}

/** Turmas de 2ª entrada que o semestre deveria ter e ainda não tem */
export function turmasQueFaltam(c: Config, sem: Semestre) {
  return c.habilitacoes.flatMap(h => ingressosDoSemestre(c, sem.ano, sem.periodo, c.niveis).filter(x => x.entrada === 2).map(x => novaTurma(x.ingresso, h.id, x.entrada))).filter(t => !sem.turmas.some(x => x.id === t.id))
}
