// Partes de um componente (ex.: tutorial e morfofuncional, teórica e prática), cada uma com CH, docentes e horários
// próprios, e grupos que têm aula ao mesmo tempo (ex.: 3 grupos de tutorial, um tutor em cada).
// O componente continua com horarios e alocacao: são a soma das partes, para o resto do app e para o Sigaa,
// onde a turma inteira fica matriculada no componente.
import type { Alocacao, Aula, Config, Parte } from './types'

export const temPartes = (a: Aula): a is Aula & { partes: Parte[] } => !!a.partes?.length
export const letraGrupo = (g: number) => String.fromCharCode(64 + g)
export const nGrupos = (p: Parte) => Math.max(1, p.grupos ?? 1)

/** Refaz horarios e alocacao do componente a partir das partes (chamar depois de mudar uma parte) */
export function sincronizar(a: Aula) {
  if (!temPartes(a)) return a
  a.horarios = [...new Set(a.partes.flatMap(p => p.horarios))]
  const porDoc = new Map<string, number>()
  for (const p of a.partes) for (const al of p.alocacao) if (al.docente) porDoc.set(al.docente, (porDoc.get(al.docente) ?? 0) + (+al.ch || 0))
  a.alocacao = [...porDoc].map(([docente, ch]) => ({ docente, ch }))
  return a
}

/** Divide um componente em partes. O que já existe (horários e docentes) vai para a 1ª parte. */
export function dividir(a: Aula, c: Config, uid: (p: string) => string): Aula {
  const nomes = nomesSugeridos(c)
  // modular: tutorial com 40% (ex.: 36h de 90h); semestral: metade, em múltiplos da CH de uma aula semanal
  const passo = c.formato === 'modular' ? 3 : c.chPorAulaSemanal || 15
  const ch1 = Math.round(a.ch * (c.formato === 'modular' ? 0.4 : 0.5) / passo) * passo || Math.round(a.ch / 2)
  const partes: Parte[] = [
    { id: uid('p'), nome: nomes[0], ch: ch1, alocacao: a.alocacao.map(x => ({ docente: x.docente, ch: ch1 })), horarios: [...a.horarios] },
    { id: uid('p'), nome: nomes[1], ch: a.ch - ch1, alocacao: [], horarios: [] },
  ]
  return sincronizar({ ...a, partes })
}
/** Volta a um componente sem partes, juntando horários e docentes */
export function juntar(a: Aula): Aula {
  const b = sincronizar(structuredClone(a))
  delete b.partes
  return b
}

/** Horários em que o docente tem aula no componente: com partes, só os das partes em que ele está */
export function horariosDoDocente(a: Aula, docente: string) {
  if (!temPartes(a)) return a.horarios
  return [...new Set(a.partes.filter(p => p.alocacao.some(x => x.docente === docente)).flatMap(p => p.horarios))]
}
/** O componente visto por um docente: só os horários dele (para o horário do docente e os choques) */
export const vistaDoDocente = (a: Aula, docente: string): Aula => (temPartes(a) ? { ...a, horarios: horariosDoDocente(a, docente) } : a)
/** Partes que têm aula nesta célula */
export const partesNaCelula = (a: Aula, cel: string) => (temPartes(a) ? a.partes.filter(p => p.horarios.includes(cel)) : [])
/** Chave para juntar células seguidas num bloco: o componente e as partes que têm aula ali */
export const chaveNaCelula = (a: Aula, cel: string) => a.id + (temPartes(a) ? ':' + partesNaCelula(a, cel).map(p => p.id).join(',') : '')
/** Docentes do componente que têm aula nesta célula */
export const alocacaoNaCelula = (a: Aula, cel: string): Alocacao[] => (temPartes(a) ? partesNaCelula(a, cel).flatMap(p => p.alocacao) : a.alocacao)

/** "Tutorial (3 grupos)" */
export const rotuloParte = (p: Parte) => `${p.nome || 'Parte'}${nGrupos(p) > 1 ? ` (${nGrupos(p)} grupos)` : ''}`
/** Partes em que o docente está, para pôr junto do nome do componente: "Tutorial, grupo A" */
export function partesDoDocente(a: Aula, docente: string) {
  if (!temPartes(a)) return ''
  return a.partes.flatMap(p => p.alocacao.filter(x => x.docente === docente).map(x => `${p.nome || 'Parte'}${nGrupos(p) > 1 && x.grupo ? `, grupo ${letraGrupo(x.grupo)}` : ''}`))
    .filter((x, i, l) => l.indexOf(x) === i).join('; ')
}

/** CH que os docentes da parte devem somar: a da parte em cada grupo, porque os grupos têm aula ao mesmo tempo */
export const chParaDistribuir = (p: Parte) => p.ch * nGrupos(p)
/** Grupos da parte que ainda não têm docente */
export const gruposSemDocente = (p: Parte) => nGrupos(p) > 1
  ? Array.from({ length: nGrupos(p) }, (_, i) => i + 1).filter(g => !p.alocacao.some(x => x.docente && x.grupo === g))
  : p.alocacao.some(x => x.docente) ? [] : [1]

/** Pares de partes que caem no mesmo horário (a turma não pode estar nas duas) */
export function partesSobrepostas(a: Aula) {
  if (!temPartes(a)) return []
  const out: { a: Parte; b: Parte; cels: string[] }[] = []
  a.partes.forEach((p, i) => a.partes!.slice(i + 1).forEach(q => {
    const cels = p.horarios.filter(h => q.horarios.includes(h))
    if (cels.length) out.push({ a: p, b: q, cels })
  }))
  return out
}
/** Nomes sugeridos ao dividir */
export const nomesSugeridos = (c: Config): [string, string] => (c.formato === 'modular' ? ['Tutorial', 'Morfofuncional'] : ['Teórica', 'Prática'])
