// Cursos modulares (ex.: Medicina) e cursos com duas entradas por ano.
// Tudo aqui depende do formato escolhido na configuração: num curso semestral as datas guardadas nos componentes são ignoradas.
import type { Aula, Config, Projeto, Semestre, Turma } from './types'

const DIA = 86_400_000

export const modular = (c: Config) => c.formato === 'modular'
export const duasEntradas = (c: Config) => c.entradas === 2

// ---------------- turma e entrada ----------------
/** "2027-BACH" na entrada única ou de 1º semestre; "2027.2-BACH" na entrada de 2º semestre */
export const idTurma = (ingresso: number, habilitacao: string, entrada: 1 | 2 = 1) => `${ingresso}${entrada === 2 ? '.2' : ''}-${habilitacao}`
export function lerIdTurma(id: string): { ingresso: number; entrada: 1 | 2; habilitacao: string } {
  const [ing, ...hab] = id.split('-')
  const [ano, ent] = ing.split('.')
  return { ingresso: +ano, entrada: ent === '2' ? 2 : 1, habilitacao: hab.join('-') }
}
/** "2027" ou, quando o curso tem duas entradas, "2027.1" / "2027.2" */
export const rotuloIngresso = (c: Config, t: Pick<Turma, 'ingresso' | 'entrada'>) =>
  duasEntradas(c) || t.entrada === 2 ? `${t.ingresso}.${t.entrada ?? 1}` : `${t.ingresso}`
/** Ingresso mais recente primeiro; depois a habilitação */
export const ordemTurmas = (a: Turma, b: Turma) =>
  b.ingresso - a.ingresso || (b.entrada ?? 1) - (a.entrada ?? 1) || a.habilitacao.localeCompare(b.habilitacao)
/** Período da turma num semestre letivo */
export const periodoNoSemestre = (ano: number, periodo: number, ingresso: number, entrada: 1 | 2 = 1) =>
  (ano - ingresso) * 2 + periodo - (entrada - 1)
/** Entradas que têm aula num semestre letivo, da mais recente para a mais antiga, até o último período do curso */
export function ingressosDoSemestre(c: Pick<Config, 'entradas'>, ano: number, periodo: number, niveis: number): { ingresso: number; entrada: 1 | 2; periodo: number }[] {
  const out: { ingresso: number; entrada: 1 | 2; periodo: number }[] = []
  const duas = c.entradas === 2
  for (let per = duas ? 1 : periodo; per <= niveis; per += duas ? 1 : 2) {
    const entrada: 1 | 2 = (per - periodo) % 2 === 0 ? 1 : 2
    out.push({ ingresso: ano - (per - periodo + entrada - 1) / 2, entrada, periodo: per })
  }
  return out
}

// ---------------- módulos com início e fim ----------------
export interface Datas { inicio: string; fim: string }
/** Datas do componente, só quando o curso é modular */
export const moduloDe = (c: Config, a: Aula): Datas | undefined => (modular(c) ? a.modulo : undefined)

const ms = (iso: string) => { const [a, m, d] = iso.split('-').map(Number); return Date.UTC(a, m - 1, d) }
const ehData = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(ms(iso))
export const datasCompletas = (m: Datas) => ehData(m.inicio) && ehData(m.fim)
export const datasValidas = (m: Datas) => datasCompletas(m) && m.fim >= m.inicio
/** Duração em semanas letivas: segunda 01/03 a sexta 02/04 = 5 semanas */
export const semanasDe = (m: Datas) => (datasValidas(m) ? Math.max(1, Math.round((ms(m.fim) - ms(m.inicio)) / DIA / 7 + 1 / 7)) : 0)
/** Segunda-feira seguinte a uma data */
export function proximaSegunda(iso: string) {
  if (!ehData(iso)) return ''
  const t = ms(iso); const dia = new Date(t).getUTCDay()
  return new Date(t + (((8 - dia) % 7) || 7) * DIA).toISOString().slice(0, 10)
}
export const dataCurta = (iso: string) => (ehData(iso) ? `${iso.slice(8)}/${iso.slice(5, 7)}` : '—')
/** "01/03 a 02/04" ou, com o ano, "01/03 a 02/04/2027" */
export function textoDatas(m: Datas, comAno = false) {
  if (!datasValidas(m)) return 'datas a definir'
  const [a, b] = [m.inicio.slice(0, 4), m.fim.slice(0, 4)]
  return `${dataCurta(m.inicio)}${a !== b ? '/' + a : ''} a ${dataCurta(m.fim)}${comAno || a !== b ? '/' + b : ''}`
}
/** Texto do período de um componente, para juntar ao nome ou ao horário; vazio quando ele dura o semestre todo */
export const periodoDaAula = (c: Config, a: Aula, comAno = false) => { const m = moduloDe(c, a); return m ? textoDatas(m, comAno) : '' }

/** Os dois componentes têm aula numa mesma época do semestre? Módulos ainda sem datas não contam entre si. */
export function coincidem(c: Config, a: Aula, b: Aula) {
  const x = moduloDe(c, a), y = moduloDe(c, b)
  if (!x || !y) return true
  if (!datasValidas(x) || !datasValidas(y)) return false
  return x.inicio <= y.fim && y.inicio <= x.fim
}
/** Entre componentes que ocupam a mesma célula, os grupos que realmente acontecem ao mesmo tempo (2 ou mais). */
export function gruposSimultaneos(c: Config, as: Aula[]): Aula[][] {
  if (as.length < 2) return []
  if (!as.some(a => moduloDe(c, a))) return [as]
  const resta = new Set(as)
  const out: Aula[][] = []
  while (resta.size) {
    const grupo = new Set<Aula>([resta.values().next().value!])
    for (const x of grupo) for (const y of resta) if (x !== y && coincidem(c, x, y)) grupo.add(y)
    grupo.forEach(x => resta.delete(x))
    if (grupo.size > 1) out.push(as.filter(a => grupo.has(a)))
  }
  return out
}
export const emOrdemDeInicio = (c: Config) => (a: Aula, b: Aula) => {
  const x = moduloDe(c, a), y = moduloDe(c, b)
  if (!x || !y) return Number(!!x) - Number(!!y)
  return (x.inicio || '9').localeCompare(y.inicio || '9') || a.codigo.localeCompare(b.codigo)
}
/** Aulas por semana na época mais cheia: módulos em sequência não se somam */
export function aulasNaSemana(c: Config, aulas: Aula[]) {
  const grade = aulas.filter(a => !a.moduloLivre && a.horarios.length)
  const total = (as: Aula[]) => new Set(as.flatMap(a => a.horarios)).size
  const mods = grade.filter(a => moduloDe(c, a))
  if (!mods.length) return total(grade)
  return Math.max(...mods.map(m => total(grade.filter(a => a === m || !moduloDe(c, a) || (datasValidas(m.modulo!) && datasValidas(a.modulo!) && a.modulo!.inicio <= m.modulo!.inicio && m.modulo!.inicio <= a.modulo!.fim)))))
}
/** Módulos de uma turma, em ordem de início (os sem datas por último) */
export const modulosDaTurma = (c: Config, s: Semestre, turmaId: string) =>
  s.aulas.filter(a => a.turmas.includes(turmaId) && moduloDe(c, a)).sort(emOrdemDeInicio(c))
/** Turmas com a mesma sequência de módulos (mesma quantidade e mesmas CHs, na ordem dos códigos): podem receber as mesmas datas */
export function turmasComMesmaSequencia(c: Config, s: Semestre, turmaId: string) {
  const seq = (id: string) => s.aulas.filter(a => a.turmas.includes(id) && moduloDe(c, a)).sort((a, b) => a.codigo.localeCompare(b.codigo))
  const base = seq(turmaId).map(a => a.ch).join()
  return base ? s.turmas.filter(t => t.id !== turmaId && seq(t.id).map(a => a.ch).join() === base) : []
}
/** Componente novo num curso modular: segue o que foi feito com o mesmo prefixo de código (ex.: IESC dura o semestre todo) */
export function sugereModulo(p: Projeto, codigo: string) {
  if (!modular(p.config)) return false
  const pre = (x: string) => x.match(/^[A-Z]+/)?.[0] ?? ''
  const iguais = pre(codigo) ? p.semestres.flatMap(s => s.aulas).filter(a => pre(a.codigo) === pre(codigo)) : []
  return iguais.length ? !!iguais[iguais.length - 1].modulo : true
}
