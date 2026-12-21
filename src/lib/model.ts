import type { Aula, Config, Docente, Matriz, Parte, Problema, Projeto, Semestre, Turma, ComponenteMatriz } from './types'
import { coincidem, datasCompletas, datasValidas, duasEntradas, gruposSimultaneos, idTurma, ingressosDoSemestre, lerIdTurma, modular, moduloDe, ordemTurmas, periodoDaAula, periodoNoSemestre, rotuloIngresso, semanasDe } from './modular'
import { chParaDistribuir, gruposSemDocente, horariosDoDocente, letraGrupo, nGrupos, partesSobrepostas, temPartes } from './partes'

export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 9)

export function norm(s: string) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export const periodoDaTurma = (s: Semestre, t: Turma) => periodoNoSemestre(s.ano, s.periodo, t.ingresso, t.entrada)

export function matrizDaTurma(c: Config, t: Turma): Matriz | undefined {
  return c.matrizes.find(m => m.habilitacao === t.habilitacao && m.ingressoDe <= t.ingresso && t.ingresso <= m.ingressoAte)
}

export function habil(c: Config, id: string) {
  return c.habilitacoes.find(h => h.id === id) ?? { id, nome: id, abrev: id }
}

export function rotuloTurma(c: Config, s: Semestre, t: Turma, curto = false) {
  const h = habil(c, t.habilitacao)
  const p = periodoDaTurma(s, t)
  return curto ? `T${rotuloIngresso(c, t)} ${h.abrev}`.trim() : `Turma ${rotuloIngresso(c, t)} · ${h.nome} · ${p}º sem.`
}

export function turmaCurta(c: Config, id: string) {
  const t = lerIdTurma(id)
  return `T${rotuloIngresso(c, t)} ${habil(c, t.habilitacao).abrev}`.trim()
}

export function nomeDocente(d?: Docente) {
  if (!d) return 'A definir'
  return `${d.tratamento} ${d.curto}`.trim()
}

export function todosSlots(c: Config) {
  return c.turnos.flatMap(t => t.slots.map(s => ({ ...s, turno: t.id })))
}

/**
 * Move o bloco de aulas contínuas de um componente: o bloco que contém a célula `de`
 * (mesmo dia, mesmo turno, horários seguidos) é deslocado para que `de` caia em `para`.
 * Devolve os novos horários, ou uma mensagem quando o bloco não cabe no destino.
 */
export function moverBloco(c: Config, horarios: string[], de: string, para: string): { horarios: string[] } | { erro: string } {
  const slots = todosSlots(c)
  const idx = (id: string) => slots.findIndex(s => s.id === id)
  const [d0, s0] = de.split('-'); const [d1, s1] = para.split('-')
  const i0 = idx(s0), i1 = idx(s1)
  if (i0 < 0 || i1 < 0 || !horarios.includes(de)) return { erro: 'Horário de origem inválido.' }
  const turno0 = slots[i0].turno
  const doDia = new Set(horarios.filter(h => h.startsWith(d0 + '-')).map(h => idx(h.split('-')[1])))
  let ini = i0, fim = i0
  while (doDia.has(ini - 1) && slots[ini - 1].turno === turno0) ini--
  while (doDia.has(fim + 1) && slots[fim + 1].turno === turno0) fim++
  const delta = i1 - i0
  const novos: string[] = []
  for (let i = ini; i <= fim; i++) {
    const j = i + delta
    if (j < 0 || j >= slots.length || slots[j].turno !== slots[i1].turno) return { erro: `O bloco tem ${fim - ini + 1} aulas e não cabe nesse turno a partir desse horário.` }
    novos.push(`${d1}-${slots[j].id}`)
  }
  const antigos = new Set(Array.from({ length: fim - ini + 1 }, (_, k) => `${d0}-${slots[ini + k].id}`))
  return { horarios: [...new Set([...horarios.filter(h => !antigos.has(h)), ...novos])] }
}

/**
 * Coloca um bloco de `n` aulas seguidas a partir da célula `cel`, dentro do mesmo turno.
 * Se o turno acabar antes, coloca as que couberem. Devolve os novos horários e quantas entraram.
 */
export function inserirBloco(c: Config, horarios: string[], cel: string, n: number): { horarios: string[]; inseridas: number } {
  const slots = todosSlots(c)
  const [d, sl] = cel.split('-')
  const i0 = slots.findIndex(s => s.id === sl)
  if (i0 < 0 || n < 1) return { horarios, inseridas: 0 }
  const novos: string[] = []
  for (let i = i0; i < slots.length && novos.length < n && slots[i].turno === slots[i0].turno; i++) novos.push(`${d}-${slots[i].id}`)
  const r = [...new Set([...horarios, ...novos])]
  return { horarios: r, inseridas: r.length - horarios.length }
}

/** Célula vizinha para navegação e para mover pelo teclado: dia ± 1 ou horário ± 1 (no mesmo turno). */
export function celulaVizinha(c: Config, cel: string, dir: 'esq' | 'dir' | 'cima' | 'baixo'): string | null {
  const slots = todosSlots(c)
  const [d, sl] = cel.split('-')
  const i = slots.findIndex(s => s.id === sl)
  if (i < 0) return null
  if (dir === 'esq') return +d > 0 ? `${+d - 1}-${sl}` : null
  if (dir === 'dir') return +d < c.dias.length - 1 ? `${+d + 1}-${sl}` : null
  const j = dir === 'cima' ? i - 1 : i + 1
  return j >= 0 && j < slots.length ? `${d}-${slots[j].id}` : null
}

export function rotuloCelula(c: Config, cel: string) {
  const [d, sl] = cel.split('-')
  const s = todosSlots(c).find(x => x.id === sl)
  const dia = c.dias[+d] ?? d
  return `${dia.replace(' feira', '')} ${s ? s.inicio : sl}`
}

/** Resume horários em blocos legíveis: "2ª 07:30–11:10; 4ª 13:30–15:10" */
export function resumoHorarios(c: Config, horarios: string[]) {
  const slots = todosSlots(c)
  const idx = (id: string) => slots.findIndex(s => s.id === id)
  const porDia = new Map<number, number[]>()
  for (const h of horarios) {
    const [d, sl] = h.split('-')
    const i = idx(sl)
    if (i < 0) continue
    porDia.set(+d, [...(porDia.get(+d) ?? []), i])
  }
  const partes: string[] = []
  ;[...porDia.keys()].sort().forEach(d => {
    const is = porDia.get(d)!.sort((a, b) => a - b)
    let ini = is[0], ant = is[0]
    const blocos: string[] = []
    for (let k = 1; k <= is.length; k++) {
      const cur = is[k]
      if (cur === ant + 1 && slots[cur]?.turno === slots[ant]?.turno) { ant = cur; continue }
      blocos.push(`${slots[ini].inicio}–${slots[ant].fim}`)
      ini = ant = cur
    }
    partes.push(`${(c.dias[d] ?? '').replace(' feira', '')} ${blocos.join(', ')}`)
  })
  return partes.join(' · ')
}

/** Aulas por semana que a CH pede. Num módulo, a CH é dada dentro das semanas dele (0 enquanto não houver datas). */
/** Aulas por semana que a CH pede. Com partes, a soma das partes (cada uma pela sua CH). */
export function aulasEsperadas(c: Config, a: Aula): number {
  if (temPartes(a)) return a.partes.reduce((t, p) => t + aulasEsperadasParte(c, a, p), 0)
  const m = moduloDe(c, a)
  if (m) { const w = semanasDe(m); return w ? Math.round(a.ch / w) : 0 }
  if (modular(c)) return Math.round(a.ch / (c.semanasLetivas || 18))
  return Math.round((a.ch / (c.chPorAulaSemanal || 15)) * 10) / 10
}

export const aulasEsperadasParte = (c: Config, a: Aula, p: Parte) => aulasEsperadas(c, { ...a, ch: p.ch, partes: undefined })

export function chAlocada(s: Semestre, docenteId: string) {
  return s.aulas.reduce((acc, a) => acc + a.alocacao.filter(x => x.docente === docenteId).reduce((x, y) => x + (+y.ch || 0), 0), 0)
}

export function buscarNaMatriz(c: Config, t: Turma | undefined, codigo: string): ComponenteMatriz | undefined {
  const m = t ? matrizDaTurma(c, t) : undefined
  return m?.componentes.find(x => x.codigo === codigo)
}

export function buscarEmTodas(c: Config, codigo: string) {
  for (const m of c.matrizes) {
    const x = m.componentes.find(k => k.codigo === codigo)
    if (x) return { matriz: m, comp: x }
  }
  return undefined
}

// ---------------- validação ----------------
/** Turno ("M", "T", "N") de uma célula "dia-slot". */
export function turnoDaCelula(c: Config, cel: string) {
  const sl = cel.split('-')[1]
  return c.turnos.find(t => t.slots.some(x => x.id === sl))?.id
}

/** O docente marcou esse dia e turno como indisponível? */
export function docenteIndisponivelEm(c: Config, d: Docente | undefined, cel: string) {
  if (!d?.indisponivel?.length) return false
  return d.indisponivel.includes(`${cel.split('-')[0]}-${turnoDaCelula(c, cel)}`)
}

/**
 * Situação de cada célula para um componente: "livre" quando a turma e todos os docentes
 * estão livres, "ocupada" quando a turma ou algum docente já tem outra aula, e
 * "indisponivel" quando algum docente marcou o dia e o turno como indisponível.
 */
export function situacaoCelulas(p: Projeto, s: Semestre, aula: Aula, parteId?: string): Map<string, 'livre' | 'ocupada' | 'indisponivel'> {
  const c = p.config
  const doc = new Map(p.docentes.map(d => [d.id, d]))
  const parte = aula.partes?.find(x => x.id === parteId)
  const docentes = (parte ?? aula).alocacao.map(x => x.docente)
  const ocupadas = new Set<string>()
  // marcando uma parte: as outras partes do componente ocupam a turma
  if (parte) for (const q of aula.partes!) if (q !== parte) q.horarios.forEach(h => ocupadas.add(h))
  for (const a of s.aulas) {
    if (a.id === aula.id || a.moduloLivre || !coincidem(c, a, aula)) continue
    const mesmaTurma = !aula.optativa && !a.optativa && a.turmas.some(t => aula.turmas.includes(t))
    if (mesmaTurma) a.horarios.forEach(h => ocupadas.add(h))
    else for (const d of docentes) horariosDoDocente(a, d).forEach(h => ocupadas.add(h))
  }
  const r = new Map<string, 'livre' | 'ocupada' | 'indisponivel'>()
  c.dias.forEach((_, d) => {
    for (const sl of todosSlots(c)) {
      const cel = `${d}-${sl.id}`
      r.set(cel, docentes.some(id => docenteIndisponivelEm(c, doc.get(id), cel)) ? 'indisponivel' : ocupadas.has(cel) ? 'ocupada' : 'livre')
    }
  })
  return r
}

export function validar(p: Projeto, s: Semestre): Problema[] {
  const c = p.config
  const probs: Problema[] = []
  const doc = new Map(p.docentes.map(d => [d.id, d]))
  const nomeA = (a: Aula) => `${a.codigo} ${a.nome}`.trim()
  const turmaIds = new Set(s.turmas.map(t => t.id))

  // conflitos de docente
  const porDocente = new Map<string, Map<string, Aula[]>>()
  for (const a of s.aulas) {
    if (a.moduloLivre) continue
    for (const al of a.alocacao) {
      const m = porDocente.get(al.docente) ?? new Map<string, Aula[]>()
      for (const h of horariosDoDocente(a, al.docente)) m.set(h, [...(m.get(h) ?? []), a])
      porDocente.set(al.docente, m)
    }
  }
  for (const [did, m] of porDocente) {
    const grupos = new Map<string, { aulas: Aula[]; cels: string[] }>()
    for (const [cel, todas] of m) for (const as of gruposSimultaneos(c, todas)) {
      const k = as.map(a => a.id).sort().join('+')
      const g = grupos.get(k) ?? { aulas: as, cels: [] }
      g.cels.push(cel)
      grupos.set(k, g)
    }
    for (const [k, g] of grupos) {
      probs.push({
        id: `conf-doc:${did}:${k}`, nivel: 'erro', tipo: 'Choque de horário do docente',
        texto: `${nomeDocente(doc.get(did))} está em ${g.aulas.length} componentes ao mesmo tempo`,
        detalhe: `${g.aulas.map(nomeA).join(' × ')} — ${g.cels.map(x => rotuloCelula(c, x)).join(', ')}`,
        aulaIds: g.aulas.map(a => a.id), docenteId: did, celulas: g.cels, turmaId: g.aulas[0].turmas[0],
      })
    }
  }

  // conflitos na turma
  for (const t of s.turmas) {
    const m = new Map<string, Aula[]>()
    for (const a of s.aulas) {
      if (a.moduloLivre || !a.turmas.includes(t.id)) continue
      for (const h of a.horarios) m.set(h, [...(m.get(h) ?? []), a])
    }
    const grupos = new Map<string, { aulas: Aula[]; cels: string[] }>()
    // optativas podem coincidir entre si e com uma obrigatória: o choque nasce de duas obrigatórias
    for (const [cel, todas] of m) for (const obr of gruposSimultaneos(c, todas.filter(a => !a.optativa))) {
      const as = todas.filter(a => obr.includes(a) || (a.optativa && obr.some(o => coincidem(c, a, o))))
      const k = as.map(a => a.id).sort().join('+')
      const g = grupos.get(k) ?? { aulas: as, cels: [] }
      g.cels.push(cel)
      grupos.set(k, g)
    }
    for (const [k, g] of grupos) {
      probs.push({
        id: `conf-turma:${t.id}:${k}`, nivel: 'erro', tipo: 'Choque de horário na turma',
        texto: `${rotuloTurma(c, s, t, true)}: ${g.aulas.length} componentes no mesmo horário`,
        detalhe: `${g.aulas.map(nomeA).join(' × ')} — ${g.cels.map(x => rotuloCelula(c, x)).join(', ')}`,
        aulaIds: g.aulas.map(a => a.id), turmaId: t.id, celulas: g.cels,
      })
    }
  }

  // docente fora da disponibilidade informada
  for (const a of s.aulas) {
    if (a.moduloLivre) continue
    for (const al of a.alocacao) {
      const d = doc.get(al.docente)
      const cels = horariosDoDocente(a, al.docente).filter(h => docenteIndisponivelEm(c, d, h))
      if (!cels.length) continue
      probs.push({
        id: `indisp-turno:${a.id}:${al.docente}`, nivel: 'aviso', tipo: 'Fora da disponibilidade do docente',
        texto: `${nomeDocente(d)} marcou como indisponível um horário de ${nomeA(a)}`,
        detalhe: cels.map(x => rotuloCelula(c, x)).join(', '),
        aulaIds: [a.id], docenteId: al.docente, celulas: cels, turmaId: a.turmas[0],
      })
    }
  }

  for (const a of s.aulas) {
    const t0 = a.turmas[0]
    // datas do módulo
    const mod = moduloDe(c, a)
    if (mod && !datasValidas(mod)) {
      const invertidas = datasCompletas(mod)
      probs.push({
        id: `${invertidas ? 'datas-invertidas' : 'sem-datas'}:${a.id}`, nivel: invertidas ? 'erro' : 'aviso', tipo: invertidas ? 'Fim do módulo antes do início' : 'Módulo sem datas',
        texto: invertidas ? `${nomeA(a)}: o fim vem antes do início` : `${nomeA(a)} ainda não tem início e fim`,
        detalhe: invertidas ? undefined : 'Sem as datas, o app não confere choque nem aulas por semana deste módulo', aulaIds: [a.id], turmaId: t0,
      })
    }
    // carga semanal
    if (temPartes(a)) {
      const soma = a.partes.reduce((t, p) => t + (+p.ch || 0), 0)
      if (soma !== a.ch) probs.push({ id: `partes-ch:${a.id}:${soma}`, nivel: 'aviso', tipo: 'Partes ≠ CH do componente', texto: `${nomeA(a)}: as partes somam ${soma}h e o componente tem ${a.ch}h`, aulaIds: [a.id], turmaId: t0 })
      for (const x of partesSobrepostas(a)) probs.push({ id: `partes-juntas:${a.id}:${x.a.id}:${x.b.id}`, nivel: 'aviso', tipo: 'Partes no mesmo horário',
        texto: `${nomeA(a)}: ${x.a.nome} e ${x.b.nome} estão no mesmo horário`, detalhe: `${x.cels.map(h => rotuloCelula(c, h)).join(', ')} · a turma não pode estar nas duas, a menos que cada grupo faça uma parte`, aulaIds: [a.id], turmaId: t0, celulas: x.cels })
      for (const p of a.moduloLivre ? [] : a.partes) {
        const esp = aulasEsperadasParte(c, a, p), w = mod ? semanasDe(mod) : 0
        if (!p.ch) continue
        if (!p.horarios.length) probs.push({ id: `sem-horario:${a.id}:${p.id}`, nivel: 'aviso', tipo: 'Sem horário', texto: `${nomeA(a)} · ${p.nome} ainda não tem horário`, aulaIds: [a.id], turmaId: t0 })
        else if ((!mod || w) && p.horarios.length !== esp) probs.push({ id: `carga:${a.id}:${p.id}:${p.horarios.length}${w ? `:${w}` : ''}`, nivel: 'aviso', tipo: 'Aulas por semana ≠ CH',
          texto: `${nomeA(a)} · ${p.nome}: ${p.horarios.length} aulas/semana para ${p.ch}h${w ? ` em ${w} semana${w > 1 ? 's' : ''}` : ''} (esperado ${esp})`, aulaIds: [a.id], turmaId: t0 })
      }
    } else if (!a.moduloLivre && a.ch > 0) {
      const esp = aulasEsperadas(c, a)
      const w = mod ? semanasDe(mod) : 0
      if (a.horarios.length === 0) {
        probs.push({ id: `sem-horario:${a.id}`, nivel: 'aviso', tipo: 'Sem horário', texto: `${nomeA(a)} ainda não tem horário`, aulaIds: [a.id], turmaId: t0 })
      } else if ((!mod || w) && Math.abs(a.horarios.length - esp) > 0.01) {
        probs.push({
          id: `carga:${a.id}:${a.horarios.length}${w ? `:${w}` : ''}`, nivel: 'aviso', tipo: 'Aulas por semana ≠ CH',
          texto: `${nomeA(a)}: ${a.horarios.length} aulas/semana para ${a.ch}h${w ? ` em ${w} semana${w > 1 ? 's' : ''}` : ''} (esperado ${esp})`,
          aulaIds: [a.id], turmaId: t0,
        })
      }
    }
    // partes e grupos sem docente, ou com CH que não fecha (o componente inteiro sem docente cai na regra de baixo)
    if (temPartes(a) && a.alocacao.length) for (const p of a.partes) {
      const faltam = gruposSemDocente(p)
      if (faltam.length) probs.push({ id: `sem-docente:${a.id}:${p.id}:${faltam.join('')}`, nivel: 'aviso', tipo: 'Docente a definir',
        texto: `${nomeA(a)} · ${p.nome}${nGrupos(p) > 1 ? `, grupo${faltam.length > 1 ? 's' : ''} ${faltam.map(letraGrupo).join(', ')}` : ''} (${a.turmas.map(x => turmaCurta(c, x)).join(' + ')})`, aulaIds: [a.id], turmaId: t0 })
      const soma = p.alocacao.reduce((t, x) => t + (+x.ch || 0), 0)
      if (!faltam.length && soma !== chParaDistribuir(p)) probs.push({ id: `parte-ch:${a.id}:${p.id}:${soma}`, nivel: 'aviso', tipo: 'CH dos docentes ≠ CH da parte',
        texto: `${nomeA(a)} · ${p.nome}: docentes somam ${soma}h; esperado ${chParaDistribuir(p)}h${nGrupos(p) > 1 ? ` (${p.ch}h em cada um dos ${nGrupos(p)} grupos)` : ''}`, aulaIds: [a.id], turmaId: t0 })
    }
    // sem docente
    if (a.alocacao.length === 0) {
      probs.push({
        id: `sem-docente:${a.id}`, nivel: 'aviso', tipo: 'Docente a definir',
        texto: `${nomeA(a)} (${a.turmas.map(x => turmaCurta(c, x)).join(' + ')})`,
        detalhe: a.externo ? `Docente externo${a.colegiado ? ' · ' + a.colegiado : ' · colegiado não informado'}` : undefined,
        aulaIds: [a.id], turmaId: t0,
      })
    }
    // regra do Departamento/Sigaa: CH do docente não pode passar a CH do componente
    for (const al of a.alocacao) {
      if ((+al.ch || 0) > a.ch) {
        const d = doc.get(al.docente)
        probs.push({ id: `ch-maior:${a.id}:${al.docente}:${al.ch}`, nivel: 'erro', tipo: 'CH do docente maior que a do componente',
          texto: `${nomeDocente(d)}: ${al.ch}h em ${nomeA(a)}, que tem ${a.ch}h`, detalhe: 'O Sigaa não aceita vincular ao docente mais horas do que a CH do componente', aulaIds: [a.id], turmaId: t0, docenteId: al.docente })
      }
    }
    // docente indisponível
    for (const al of a.alocacao) {
      const d = doc.get(al.docente)
      if (!d) {
        probs.push({ id: `doc-inexistente:${a.id}:${al.docente}`, nivel: 'erro', tipo: 'Docente não cadastrado', texto: `${nomeA(a)} aponta para um docente que não está no cadastro (${al.docente})`, aulaIds: [a.id], turmaId: t0 })
      } else if (d.situacao !== 'ativo') {
        probs.push({
          id: `indisp:${a.id}:${d.id}`, nivel: 'erro', tipo: 'Docente afastado ou dispensado',
          texto: `${nomeDocente(d)} (${d.situacao}) está alocado em ${nomeA(a)}`, detalhe: d.obs || undefined,
          aulaIds: [a.id], docenteId: d.id, turmaId: t0,
        })
      }
    }
    // matriz
    for (const tid of a.turmas) {
      const t = s.turmas.find(x => x.id === tid)
      if (!t) {
        if (!turmaIds.has(tid)) probs.push({ id: `turma-inexistente:${a.id}:${tid}`, nivel: 'erro', tipo: 'Turma inexistente', texto: `${nomeA(a)} aponta para a turma ${tid}, que não está neste semestre`, aulaIds: [a.id] })
        continue
      }
      const m = matrizDaTurma(c, t)
      if (!m || !a.codigo) continue
      if (!m.componentes.some(x => x.codigo === a.codigo)) {
        const outra = buscarEmTodas(c, a.codigo)
        probs.push({
          id: `fora-matriz:${a.id}:${tid}`, nivel: 'info', tipo: 'Código fora da matriz da turma',
          texto: `${nomeA(a)} não consta em ${m.nome} (${rotuloTurma(c, s, t, true)})`,
          detalhe: outra ? `O código existe em ${outra.matriz.nome}` : 'Código não encontrado em nenhuma matriz cadastrada — confira se há erro de digitação',
          aulaIds: [a.id], turmaId: tid,
        })
      }
    }
  }

  // CH docente
  for (const d of p.docentes) {
    const prev = s.chPrevista?.[d.id]
    const aloc = chAlocada(s, d.id) + (s.chPos?.[d.id] ?? 0)
    const min = minimoEnsino(c)
    if (d.vinculo === 'curso' && d.situacao === 'ativo' && !s.reducaoPaid?.[d.id] && aloc < min) {
      probs.push({
        id: `minimo:${d.id}:${aloc}`, nivel: 'aviso', tipo: `CH de ensino abaixo do mínimo (${min}h)`,
        texto: `${nomeDocente(d)}: ${aloc}h de ensino no semestre (graduação + pós) — faltam ${min - aloc}h`,
        detalhe: 'Informe a CH na pós-graduação na aba Docentes, ou marque a redução da Res. PAID art. 50 §1, se o docente tiver', docenteId: d.id,
      })
    }
    if (prev && prev > 0 && prev !== aloc) {
      probs.push({
        id: `ch:${d.id}:${prev}:${aloc}`, nivel: 'aviso', tipo: 'CH do docente diverge da prevista',
        texto: `${nomeDocente(d)}: ${aloc}h alocadas, ${prev}h previstas (${aloc > prev ? '+' : ''}${aloc - prev}h)`, docenteId: d.id,
      })
    }
  }

  // coordenação de componente com docente fora do cadastro ou afastado
  for (const a of s.aulas) {
    if (!a.coordenador) continue
    const d = doc.get(a.coordenador)
    if (!d || d.situacao !== 'ativo') probs.push({ id: `coord:${a.id}:${a.coordenador}`, nivel: 'aviso', tipo: 'Coordenação indisponível',
      texto: `${nomeA(a)}: ${d ? `${nomeDocente(d)} (${d.situacao}) coordena o componente` : 'a coordenação aponta para um docente que não está no cadastro'}`, aulaIds: [a.id], turmaId: a.turmas[0] })
  }

  // função registrada para docente sem componente (ex.: função copiada de outro semestre)
  for (const d of p.docentes) {
    const f = s.funcoes?.[d.id]
    if (f && d.situacao === 'ativo' && chAlocada(s, d.id) === 0) {
      probs.push({ id: `funcao-sem-comp:${d.id}:${f}`, nivel: 'info', tipo: 'Função sem componente', texto: `${nomeDocente(d)} tem função “${f}” mas nenhum componente em ${s.rotulo}`, detalhe: 'Pode ter sido copiada de outro semestre — confira na aba Docentes', docenteId: d.id })
    }
  }

  // obrigatórias do nível não ofertadas
  for (const t of s.turmas) {
    const m = matrizDaTurma(c, t)
    if (!m) continue
    const per = periodoDaTurma(s, t)
    const ofertados = new Set(s.aulas.filter(a => a.turmas.includes(t.id)).map(a => a.codigo))
    for (const comp of m.componentes) {
      if (comp.nivel !== per || comp.natureza !== 'obrigatoria') continue
      if (ofertados.has(comp.codigo)) continue
      probs.push({
        id: `nao-ofertado:${t.id}:${comp.codigo}`, nivel: 'aviso', tipo: 'Obrigatória do período não ofertada',
        texto: `${comp.codigo} ${comp.nome} (${comp.ch}h) — ${rotuloTurma(c, s, t, true)}, ${per}º período`, turmaId: t.id,
      })
    }
  }

  const ign = new Set(s.ignorados ?? [])
  return probs.filter(x => !ign.has(x.id))
}

// ---------------- diferença entre versões ----------------
export function diferencas(p: Projeto, antes: { aulas: Aula[] }, depois: { aulas: Aula[] }) {
  const c = p.config
  const doc = new Map(p.docentes.map(d => [d.id, d]))
  const docs = (a: Aula) => a.alocacao.map(x => nomeDocente(doc.get(x.docente))).join(', ') || 'A definir'
  const A = new Map(antes.aulas.map(a => [a.id, a]))
  const B = new Map(depois.aulas.map(a => [a.id, a]))
  const out: { id: string; tipo: 'incluido' | 'removido' | 'alterado'; aula: string; mudancas: string[] }[] = []
  for (const [id, b] of B) {
    const a = A.get(id)
    const nome = `${b.codigo} ${b.nome} (${b.turmas.map(x => turmaCurta(c, x)).join(' + ')})`
    if (!a) { out.push({ id, tipo: 'incluido', aula: nome, mudancas: [resumoHorarios(c, b.horarios) || 'sem horário', docs(b)] }); continue }
    const m: string[] = []
    const hA = [...a.horarios].sort().join(), hB = [...b.horarios].sort().join()
    if (hA !== hB) m.push(`Horário: ${resumoHorarios(c, a.horarios) || '—'} → ${resumoHorarios(c, b.horarios) || '—'}`)
    const pA = periodoDaAula(c, a), pB = periodoDaAula(c, b)
    if (pA !== pB) m.push(`Período: ${pA || 'semestre todo'} → ${pB || 'semestre todo'}`)
    if (docs(a) !== docs(b)) m.push(`Docente: ${docs(a)} → ${docs(b)}`)
    if (a.ch !== b.ch) m.push(`CH: ${a.ch}h → ${b.ch}h`)
    if (a.nome !== b.nome || a.codigo !== b.codigo) m.push(`Componente: ${a.codigo} ${a.nome} → ${b.codigo} ${b.nome}`)
    if ([...a.turmas].sort().join() !== [...b.turmas].sort().join()) m.push(`Turmas: ${a.turmas.map(x => turmaCurta(c, x)).join(' + ')} → ${b.turmas.map(x => turmaCurta(c, x)).join(' + ')}`)
    if (m.length) out.push({ id, tipo: 'alterado', aula: nome, mudancas: m })
  }
  for (const [id, a] of A) if (!B.has(id)) out.push({ id, tipo: 'removido', aula: `${a.codigo} ${a.nome} (${a.turmas.map(x => turmaCurta(c, x)).join(' + ')})`, mudancas: [] })
  return out
}

// ---------------- novo semestre ----------------
export function rotuloParaAnoPeriodo(rotulo: string) {
  const m = rotulo.trim().match(/^(\d{4})[.\-/ ]?([12])$/)
  if (!m) return null
  return { ano: +m[1], periodo: +m[2] }
}

export const novaTurma = (ingresso: number, habilitacao: string, entrada: 1 | 2 = 1): Turma =>
  ({ id: idTurma(ingresso, habilitacao, entrada), ingresso, ...(entrada === 2 ? { entrada } : {}), habilitacao, nota: '' })
/** Com uma entrada por ano, só semestres de mesmo período têm as mesmas turmas; com duas, qualquer semestre serve de base. */
export const podeReaproveitar = (c: Config, base: { periodo: number }, alvo: { periodo: number }) => duasEntradas(c) || base.periodo === alvo.periodo

/** opções ao reaproveitar um semestre: observações e cores das turmas, componentes com docentes e horários marcados */
export interface OpcoesNovoSemestre { turmas?: boolean; componentes?: boolean; horarios?: boolean }
export function criarSemestre(p: Projeto, rotulo: string, baseId: string | null, op: OpcoesNovoSemestre = {}): Semestre {
  const { turmas: levarTurmas = true, componentes: levarComps = true, horarios: levarHorarios = true } = op
  const ap = rotuloParaAnoPeriodo(rotulo)!
  const c = p.config
  const id = `${ap.ano}-${ap.periodo}`
  const turmas: Turma[] = []
  for (const h of c.habilitacoes) {
    for (const { ingresso, entrada } of ingressosDoSemestre(c, ap.ano, ap.periodo, c.niveis)) turmas.push(novaTurma(ingresso, h.id, entrada))
  }
  turmas.sort(ordemTurmas)
  const novo: Semestre = {
    id, rotulo: `${ap.ano}.${ap.periodo}`, ano: ap.ano, periodo: ap.periodo, status: 'Em elaboração',
    turmas, aulas: [], chPrevista: {}, funcoes: {}, pendencias: [], ignorados: [], versoes: [], atualizadoEm: new Date().toISOString(),
  }
  const base = p.semestres.find(s => s.id === baseId)
  if (base) {
    novo.funcoes = { ...base.funcoes }
    if (podeReaproveitar(c, base, ap)) {
      // cada componente vai para a turma que estará no mesmo período, na mesma habilitação
      const ids = new Set(turmas.map(t => t.id))
      const destino = (id: string) => {
        const { ingresso, entrada, habilitacao } = lerIdTurma(id)
        const passos = (ap.ano - base.ano) * 2 + (ap.periodo - base.periodo) + (entrada - 1) // semestres de ingresso adiante
        return idTurma(ingresso + Math.floor(passos / 2), habilitacao, passos % 2 ? 2 : 1)
      }
      for (const t of base.turmas) {
        const nid = destino(t.id)
        const nt = turmas.find(x => x.id === nid)
        if (nt && levarTurmas) { nt.nota = t.nota; if (t.cor) nt.cor = t.cor }
      }
      for (const a of levarComps ? base.aulas : []) {
        const nts = a.turmas.map(destino).filter(x => ids.has(x))
        if (!nts.length) continue
        novo.aulas.push({ ...structuredClone(a), id: uid('a'), turmas: nts, ...(levarHorarios ? {} : { horarios: [], ...(a.partes ? { partes: a.partes.map(p => ({ ...structuredClone(p), horarios: [] })) } : {}) }), ...(a.modulo ? { modulo: { inicio: '', fim: '' } } : {}) })
      }
      novo.chPrevista = {}
    }
  }
  return novo
}

export function corDocente(id: string) {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360
  return (h * 137) % 360
}

// ---------------- distribuição de CH (mesma regra para o app e o Word) ----------------
export type StatusCH = 'confere' | 'diverge' | 'sem-prevista' | 'funcao-sem-componente' | 'indisponivel'
export const minimoEnsino = (c: Config) => c.chMinimaEnsino ?? 120
export interface LinhaCH {
  docente: Docente
  itens: { aula: Aula; ch: number }[]
  graduacao: number
  pos: number
  total: number // graduação + pós
  semanais: number // h/a por semana
  abaixoMinimo: boolean
  reducao: boolean
  prevista: number
  funcao: string
  status: StatusCH
}
/** Função registrada na aba Docentes e as coordenações de componente, que não contam na CH */
export function funcoesDoDocente(s: Semestre, docente: string) {
  const coords = s.aulas.filter(a => a.coordenador === docente).map(a => a.codigo || a.nome)
  return [s.funcoes?.[docente] ?? '', coords.length ? `Coord. ${coords.join(', ')}` : ''].filter(x => x.trim()).join('; ')
}
export function distribuicaoCH(p: Projeto, s: Semestre) {
  const linhas: LinhaCH[] = p.docentes.filter(d => d.vinculo === 'curso').map(d => {
    const itens = s.aulas.filter(a => a.alocacao.some(x => x.docente === d.id))
      .map(a => ({ aula: a, ch: a.alocacao.filter(x => x.docente === d.id).reduce((t, x) => t + (+x.ch || 0), 0) }))
      .sort((a, b) => a.aula.codigo.localeCompare(b.aula.codigo))
    const graduacao = itens.reduce((t, i) => t + i.ch, 0)
    const pos = s.chPos?.[d.id] ?? 0
    const total = graduacao + pos
    const semanais = Math.round((total / (modular(p.config) ? p.config.semanasLetivas || 18 : p.config.chPorAulaSemanal || 15)) * 10) / 10
    const prevista = s.chPrevista?.[d.id] ?? 0
    const funcao = funcoesDoDocente(s, d.id)
    const reducao = !!s.reducaoPaid?.[d.id]
    const abaixoMinimo = d.situacao === 'ativo' && !reducao && total < minimoEnsino(p.config)
    let status: StatusCH = prevista > 0 ? (prevista === total ? 'confere' : 'diverge') : 'sem-prevista'
    if (d.situacao !== 'ativo') status = 'indisponivel'
    else if (!itens.length && funcao) status = 'funcao-sem-componente'
    return { docente: d, itens, graduacao, pos, total, semanais, abaixoMinimo, reducao, prevista, funcao, status }
  }).sort((a, b) => a.docente.nome.localeCompare(b.docente.nome))
  const comAulas = linhas.filter(l => l.docente.situacao === 'ativo' && (l.itens.length || l.pos > 0))
  const semAlocacao = linhas.filter(l => l.docente.situacao === 'ativo' && !l.itens.length && !l.pos)
  const indisponiveis = linhas.filter(l => l.docente.situacao !== 'ativo')
  const total = comAulas.reduce((t, l) => t + l.total, 0)
  return {
    comAulas, semAlocacao, indisponiveis, total,
    confere: comAulas.filter(l => l.status === 'confere').length,
    diverge: comAulas.filter(l => l.status === 'diverge').length,
    semPrevista: comAulas.filter(l => l.status === 'sem-prevista').length,
    abaixoMinimo: linhas.filter(l => l.abaixoMinimo).length,
    totalGrad: comAulas.reduce((t, l) => t + l.graduacao, 0),
    totalPos: comAulas.reduce((t, l) => t + l.pos, 0),
  }
}
export function rotuloStatus(l: LinhaCH) {
  const dif = l.total - l.prevista
  switch (l.status) {
    case 'confere': return 'Confere'
    case 'diverge': return `${dif > 0 ? '+' : ''}${dif}h`
    case 'sem-prevista': return 'Prevista em branco'
    case 'funcao-sem-componente': return 'Função sem componente'
    case 'indisponivel': return l.itens.length ? 'Alocado, mas indisponível' : l.docente.situacao === 'afastado' ? 'Afastado' : 'Dispensado'
  }
}

// ---------------- módulo livre ----------------
const RE_MODULO_LIVRE = /(est[aá]gio|internato|pr[aá]tica de ensino|atividade (acad[eê]mica|curricular) de extens|trabalho de conclus|\btcc\b|atividades complementares|\bacc\b)/i
export const sugereModuloLivre = (nome: string) => RE_MODULO_LIVRE.test(nome || '')

/** Ajustes em projetos salvos por versões anteriores do app */
export function migrar(p: Projeto): Projeto {
  if (!p.config.quadroDepartamento && /amap/i.test(p.config.instituicao) && /biol/i.test(p.config.curso)) {
    p.config.quadroDepartamento = {
      cabecalho: 'MINISTÉRIO DA EDUCAÇÃO\nFUNDAÇÃO UNIVERSIDADE FEDERAL DO AMAPÁ\nPRÓ-REITORIA DE ENSINO DE GRADUAÇÃO\nDEPARTAMENTO DE CIÊNCIAS BIOLÓGICAS E DA SAÚDE\nCOMISSÃO TÉCNICA PEDAGÓGICA DO DCBS',
      orientacoes: ORIENTACOES_DCBS,
    }
  }
  if (p.config.unidade === undefined && /amap/i.test(p.config.instituicao) && /biol/i.test(p.config.curso)) p.config.unidade = 'Departamento de Ciências Biológicas e da Saúde'
  for (const s of p.semestres) {
    if (!s.reducaoPaid) {
      // antes, a função registrada dispensava o mínimo; parte-se dela e o usuário corrige
      s.reducaoPaid = Object.fromEntries(Object.entries(s.funcoes ?? {}).filter(([, v]) => v && v.trim()).map(([k]) => [k, true]))
    }
  }
  return p
}

// ---------------- cores das turmas ----------------
// pares (forte, clara): texto branco sobre a forte tem contraste ≥ 4,5:1
export const PALETA_TURMAS: [string, string][] = [
  ['#1E7F4C', '#D6F2E1'], ['#1F5FA8', '#DCE8F7'], ['#6B3FA0', '#EAE0F5'], ['#A0480F', '#FBE5D3'],
  ['#0F6E78', '#D4EEF0'], ['#B42339', '#F8DCE1'], ['#5E6B12', '#ECF0D2'], ['#3E4C63', '#E2E6EE'],
]
function clarear(hex: string, f = 0.84) {
  const n = parseInt(hex.replace('#', ''), 16)
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  const mix = (v: number) => Math.round(v + (255 - v) * f).toString(16).padStart(2, '0')
  return `#${mix(r)}${mix(g)}${mix(b)}`.toUpperCase()
}
/** Cor da turma: a escolhida pelo usuário ou uma da paleta, estável pelo ano de ingresso */
export function corTurma(c: Config, t: Turma): { forte: string; clara: string } {
  if (t.cor) {
    const par = PALETA_TURMAS.find(x => x[0].toLowerCase() === t.cor!.toLowerCase())
    return { forte: t.cor, clara: par ? par[1] : clarear(t.cor) }
  }
  // uma cor por ano de ingresso: Lic. e Bach. da mesma entrada ficam iguais e a cor acompanha a turma nos semestres
  // com duas entradas por ano, cada entrada tem a sua cor
  const k = duasEntradas(c) ? t.ingresso * 2 + (t.entrada ?? 1) - 1 : t.ingresso
  const [forte, clara] = PALETA_TURMAS[((k % PALETA_TURMAS.length) + PALETA_TURMAS.length) % PALETA_TURMAS.length]
  return { forte, clara }
}

// ---------------- docentes de outros colegiados (memorando e Word usam a mesma regra) ----------------
export function componentesDeOutrosColegiados(p: Projeto, s: Semestre) {
  const ext = new Set(p.docentes.filter(d => d.vinculo === 'externo').map(d => d.id))
  return s.aulas.filter(a => a.externo || a.alocacao.some(x => ext.has(x.docente)))
}

// ---------------- quadro de ofertas para o Departamento ----------------
/** Código de horário no padrão SIGAA por dia: { 1: 'M1234', 3: 'T12 N12' } (índice do dia como em config.dias) */
export function horarioSigaaPorDia(c: Config, a: Aula, horarios = a.horarios): Record<number, string> {
  const porDia: Record<number, string[]> = {}
  for (const tn of c.turnos) {
    for (let d = 0; d < c.dias.length; d++) {
      const nums = tn.slots.map((sl, i) => (horarios.includes(`${d}-${sl.id}`) ? String(i + 1) : '')).filter(Boolean)
      if (nums.length) (porDia[d] ??= []).push(tn.id + nums.join(''))
    }
  }
  return Object.fromEntries(Object.entries(porDia).map(([d, v]) => [d, v.join(' ')]))
}
/** Em qual habilitação o componente entra no quadro: a da 1ª turma cuja matriz tem o código; senão, a da 1ª turma */
export function habilitacaoDoComponente(c: Config, s: Semestre, a: Aula) {
  const ts = a.turmas.map(id => s.turmas.find(t => t.id === id)).filter(Boolean) as Turma[]
  const comMatriz = ts.find(t => matrizDaTurma(c, t)?.componentes.some(k => k.codigo === a.codigo))
  return (comMatriz ?? ts[0])?.habilitacao ?? (a.turmas[0] ? lerIdTurma(a.turmas[0]).habilitacao : undefined)
}
export const ORIENTACOES_DCBS = [
  'Exemplificamos que o Horário 5T2345, significa: 5 (quinta-feira), T (Tarde) 2,3,4,5 (2º ao 5º horário) e 5N23: 5 (quinta-feira) N (Noite) 2,3 (2º ao 3º horário).',
  'Exemplificamos que o Horário 3M123456, significa: 3 (terça-feira), M (Manhã) 1,2,3,4,5,6 (1º ao 6º horário) e 6N23: 6 (sexta-feira), N (Noite) 2,3 (2º ao 3º horário).',
  'A carga horária do professor não pode ser maior que a carga horária do componente curricular cadastrado no Sigaa.',
  'A vinculação da carga horária total do componente curricular para mais de um/a docente deve ocorrer quando há um trabalho concomitante naquele componente curricular.',
  'Informar somente os códigos, nomes dos componentes curriculares que possam ser localizados na matriz curricular cadastrada no Sigaa, a fim de evitar divergências na homologação da oferta do curso.',
  'Após a homologação da oferta dos componentes curriculares, a comissão pedagógica do DCBS fará a retirada do sistema o quadro dos componentes curriculares homologados e encaminhará à coordenação de curso para a conferência dos dados como: horários, nome dos docentes, carga horária docente, dentro do período hábil para ajustes.',
  'Caso a comissão pedagógica do DCBS não consiga realizar a homologação e/ou a vinculação dos docentes, por conta de divergências de horários/nomes de disciplinas, cargas horárias no Sigaa, iremos informar para que a Coordenação do curso, após confirmação dos dados, solicite diretamente a DICA/DERCA, se for período após a homologação das ofertas.',
  'Atenção: observar cuidadosamente o cadastro dos horários dos componentes curriculares para evitar erros e consequentemente possíveis choques de horários.',
].join('\n')
