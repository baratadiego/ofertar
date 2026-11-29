import { describe, expect, it } from 'vitest'
import type { Aula, Projeto, Semestre } from './types'
import {
  aulasEsperadas, celulaVizinha, criarSemestre, distribuicaoCH, docenteIndisponivelEm, inserirBloco, matrizDaTurma,
  moverBloco, periodoDaTurma, resumoHorarios, situacaoCelulas, validar,
} from './model'
import exemplo from '../data/exemplo.json'

// ------------------------------------------------------------------ dados de teste
/** Projeto pequeno: 2 habilitações, turnos M e T, 2 docentes do curso e 1 externo. */
function projeto(): Projeto {
  const base = structuredClone(exemplo) as unknown as Projeto
  const c = base.config
  c.chPorAulaSemanal = 15
  c.chMinimaEnsino = 120
  c.matrizes = [
    { id: 'mL', habilitacao: 'LIC', nome: 'Lic 2020', ingressoDe: 2020, ingressoAte: 2024, componentes: [
      { codigo: 'L100', nome: 'Biologia Celular', ch: 60, nivel: 1, natureza: 'obrigatoria' },
      { codigo: 'L101', nome: 'Química Geral', ch: 60, nivel: 1, natureza: 'obrigatoria' },
    ] },
    { id: 'mL2', habilitacao: 'LIC', nome: 'Lic 2025', ingressoDe: 2025, ingressoAte: 9999, componentes: [
      { codigo: 'N100', nome: 'Biologia Celular', ch: 60, nivel: 1, natureza: 'obrigatoria' },
    ] },
  ]
  base.docentes = [
    { id: 'a', nome: 'Ana Souza', curto: 'Ana', tratamento: 'Profa.', vinculo: 'curso', situacao: 'ativo', obs: '' },
    { id: 'b', nome: 'Bruno Lima', curto: 'Bruno', tratamento: 'Prof.', vinculo: 'curso', situacao: 'afastado', obs: '' },
    { id: 'x', nome: 'Xavier Externo', curto: 'Xavier', tratamento: 'Prof.', vinculo: 'externo', situacao: 'ativo', obs: '' },
  ]
  base.semestres = [semestre()]
  return base
}
function semestre(): Semestre {
  return {
    id: '2027-1', rotulo: '2027.1', ano: 2027, periodo: 1, status: 'Em elaboração',
    turmas: [{ id: '2027-LIC', ingresso: 2027, habilitacao: 'LIC', nota: '' }, { id: '2026-LIC', ingresso: 2026, habilitacao: 'LIC', nota: '' }],
    aulas: [], chPrevista: {}, funcoes: {}, pendencias: [], ignorados: [], versoes: [], atualizadoEm: '',
  }
}
function aula(over: Partial<Aula>): Aula {
  return { id: 'a1', codigo: 'N100', nome: 'Biologia Celular', ch: 60, turmas: ['2027-LIC'], alocacao: [{ docente: 'a', ch: 60 }], horarios: [], moduloLivre: false, externo: false, colegiado: '', optativa: false, obs: '', ...over }
}
const tipos = (p: Projeto) => validar(p, p.semestres[0]).map(x => x.tipo)

// ------------------------------------------------------------------ turma e matriz
describe('período e matriz da turma', () => {
  it('calcula o período pelo ano de ingresso', () => {
    const s = semestre()
    expect(periodoDaTurma(s, s.turmas[0])).toBe(1)
    expect(periodoDaTurma(s, s.turmas[1])).toBe(3)
  })
  it('escolhe a matriz pela faixa de ingresso', () => {
    const p = projeto()
    expect(matrizDaTurma(p.config, { id: '2027-LIC', ingresso: 2027, habilitacao: 'LIC', nota: '' })?.id).toBe('mL2')
    expect(matrizDaTurma(p.config, { id: '2022-LIC', ingresso: 2022, habilitacao: 'LIC', nota: '' })?.id).toBe('mL')
  })
  it('converte CH em aulas por semana', () => {
    expect(aulasEsperadas(projeto().config, aula({ ch: 60 }))).toBe(4)
    expect(aulasEsperadas(projeto().config, aula({ ch: 30 }))).toBe(2)
  })
})

// ------------------------------------------------------------------ conferência
describe('validar', () => {
  it('aponta choque de horário do docente entre turmas diferentes', () => {
    const p = projeto()
    p.semestres[0].aulas = [
      aula({ id: 'a1', horarios: ['0-M1', '0-M2', '0-M3', '0-M4'] }),
      aula({ id: 'a2', codigo: 'X', turmas: ['2026-LIC'], horarios: ['0-M3', '0-M4', '1-M1', '1-M2'] }),
    ]
    const conf = validar(p, p.semestres[0]).find(x => x.tipo === 'Choque de horário do docente')
    expect(conf?.celulas?.sort()).toEqual(['0-M3', '0-M4'])
  })
  it('aponta choque na turma, mas ignora optativas sobrepostas', () => {
    const p = projeto()
    p.semestres[0].aulas = [
      aula({ id: 'a1', horarios: ['0-M1'], alocacao: [{ docente: 'a', ch: 60 }] }),
      aula({ id: 'a2', codigo: 'L101', horarios: ['0-M1'], alocacao: [{ docente: 'x', ch: 60 }] }),
    ]
    expect(tipos(p)).toContain('Choque de horário na turma')
    p.semestres[0].aulas[1].optativa = true
    expect(tipos(p)).not.toContain('Choque de horário na turma')
  })
  it('avisa quando as aulas da semana não batem com a CH', () => {
    const p = projeto()
    p.semestres[0].aulas = [aula({ horarios: ['0-M1', '0-M2'] })]
    expect(tipos(p)).toContain('Aulas por semana ≠ CH')
    p.semestres[0].aulas[0].horarios = ['0-M1', '0-M2', '0-M3', '0-M4']
    expect(tipos(p)).not.toContain('Aulas por semana ≠ CH')
  })
  it('aponta componente sem docente e docente afastado alocado', () => {
    const p = projeto()
    p.semestres[0].aulas = [aula({ id: 'a1', alocacao: [] }), aula({ id: 'a2', codigo: 'L101', alocacao: [{ docente: 'b', ch: 60 }] })]
    const t = tipos(p)
    expect(t).toContain('Docente a definir')
    expect(t).toContain('Docente afastado ou dispensado')
  })
  it('aponta código fora da matriz da turma', () => {
    const p = projeto()
    p.semestres[0].aulas = [aula({ codigo: 'L100' })] // código da matriz antiga numa turma da matriz nova
    expect(tipos(p)).toContain('Código fora da matriz da turma')
  })
  it('aponta horário fora da disponibilidade do docente', () => {
    const p = projeto()
    p.docentes[0].indisponivel = ['2-T']
    p.semestres[0].aulas = [aula({ horarios: ['2-T1', '2-T2', '0-M1', '0-M2'] })]
    const pr = validar(p, p.semestres[0]).find(x => x.tipo === 'Fora da disponibilidade do docente')
    expect(pr?.celulas).toEqual(['2-T1', '2-T2'])
  })
  it('não confere horários de componentes em módulo livre', () => {
    const p = projeto()
    p.semestres[0].aulas = [aula({ moduloLivre: true, horarios: [] })]
    expect(tipos(p)).not.toContain('Sem horário')
  })
})

// ------------------------------------------------------------------ carga horária docente
describe('distribuicaoCH', () => {
  it('soma graduação e pós e compara com a prevista e o mínimo', () => {
    const p = projeto()
    const s = p.semestres[0]
    s.aulas = [aula({ alocacao: [{ docente: 'a', ch: 60 }] })]
    s.chPos = { a: 30 }
    s.chPrevista = { a: 90 }
    const l = distribuicaoCH(p, s).comAulas.find(x => x.docente.id === 'a')!
    expect(l.graduacao).toBe(60)
    expect(l.total).toBe(90)
    expect(l.semanais).toBe(6)
    expect(l.status).toBe('confere')
    expect(l.abaixoMinimo).toBe(true)
  })
  it('a redução do PAID dispensa o mínimo de ensino', () => {
    const p = projeto()
    const s = p.semestres[0]
    s.aulas = [aula({})]
    s.reducaoPaid = { a: true }
    expect(distribuicaoCH(p, s).comAulas[0].abaixoMinimo).toBe(false)
  })
  it('divide a CH de um componente entre dois docentes', () => {
    const p = projeto()
    p.docentes[1].situacao = 'ativo'
    const s = p.semestres[0]
    s.aulas = [aula({ alocacao: [{ docente: 'a', ch: 30 }, { docente: 'b', ch: 30 }] })]
    const d = distribuicaoCH(p, s)
    expect(d.comAulas.map(l => l.graduacao)).toEqual([30, 30])
  })
  it('não inclui docentes de outros colegiados na distribuição do curso', () => {
    const p = projeto()
    p.semestres[0].aulas = [aula({ alocacao: [{ docente: 'x', ch: 60 }] })]
    expect(distribuicaoCH(p, p.semestres[0]).comAulas.some(l => l.docente.id === 'x')).toBe(false)
  })
})

// ------------------------------------------------------------------ mover, inserir e vizinhança
describe('moverBloco', () => {
  const c = projeto().config
  it('move o bloco inteiro de aulas seguidas para outro dia', () => {
    const r = moverBloco(c, ['0-M1', '0-M2', '0-M3', '0-M4'], '0-M2', '2-M2')
    expect('horarios' in r && r.horarios.sort()).toEqual(['2-M1', '2-M2', '2-M3', '2-M4'])
  })
  it('move só o bloco do dia pego e mantém os outros dias', () => {
    const r = moverBloco(c, ['0-M1', '0-M2', '3-T1', '3-T2'], '3-T1', '4-T3')
    expect('horarios' in r && r.horarios.sort()).toEqual(['0-M1', '0-M2', '4-T3', '4-T4'])
  })
  it('recusa quando o bloco não cabe no turno', () => {
    const ultimo = c.turnos[0].slots[c.turnos[0].slots.length - 1].id
    const r = moverBloco(c, ['0-M1', '0-M2', '0-M3'], '0-M1', `1-${ultimo}`)
    expect('erro' in r).toBe(true)
  })
})

describe('inserirBloco e celulaVizinha', () => {
  const c = projeto().config
  it('coloca as aulas seguidas a partir da célula, sem passar do turno', () => {
    expect(inserirBloco(c, [], '1-M1', 4)).toEqual({ horarios: ['1-M1', '1-M2', '1-M3', '1-M4'], inseridas: 4 })
    const ultimo = c.turnos[0].slots[c.turnos[0].slots.length - 1].id
    expect(inserirBloco(c, [], `1-${ultimo}`, 4).inseridas).toBe(1)
  })
  it('navega entre dias e horários', () => {
    expect(celulaVizinha(c, '0-M1', 'dir')).toBe('1-M1')
    expect(celulaVizinha(c, '0-M1', 'esq')).toBeNull()
    expect(celulaVizinha(c, '0-M1', 'baixo')).toBe('0-M2')
  })
})

// ------------------------------------------------------------------ disponibilidade e células livres
describe('disponibilidade e células livres', () => {
  it('marca indisponível pelo dia e turno', () => {
    const p = projeto()
    p.docentes[0].indisponivel = ['2-T']
    expect(docenteIndisponivelEm(p.config, p.docentes[0], '2-T3')).toBe(true)
    expect(docenteIndisponivelEm(p.config, p.docentes[0], '2-M3')).toBe(false)
  })
  it('separa células livres, ocupadas pela turma ou docente e indisponíveis', () => {
    const p = projeto()
    p.docentes[0].indisponivel = ['4-M']
    const s = p.semestres[0]
    const alvo = aula({ id: 'alvo' })
    s.aulas = [
      alvo,
      aula({ id: 'turma', codigo: 'L101', horarios: ['0-M1'], alocacao: [{ docente: 'x', ch: 60 }] }), // mesma turma
      aula({ id: 'docente', codigo: 'Y', turmas: ['2026-LIC'], horarios: ['1-M1'] }), // mesmo docente, outra turma
    ]
    const m = situacaoCelulas(p, s, alvo)
    expect(m.get('0-M1')).toBe('ocupada')
    expect(m.get('1-M1')).toBe('ocupada')
    expect(m.get('4-M2')).toBe('indisponivel')
    expect(m.get('2-M1')).toBe('livre')
  })
})

// ------------------------------------------------------------------ novo semestre e resumo
describe('criarSemestre e resumoHorarios', () => {
  it('reaproveita o mesmo período do ano anterior e avança as turmas', () => {
    const p = projeto()
    p.semestres[0].aulas = [aula({ turmas: ['2026-LIC'], horarios: ['0-M1'] })]
    const novo = criarSemestre(p, '2028.1', '2027-1')
    expect(novo.aulas).toHaveLength(1)
    expect(novo.aulas[0].turmas).toEqual(['2027-LIC'])
    expect(novo.aulas[0].horarios).toEqual(['0-M1'])
  })
  it('resume horários em blocos legíveis', () => {
    const c = projeto().config
    expect(resumoHorarios(c, ['0-M1', '0-M2'])).toMatch(/07:30/)
  })
})

// ------------------------------------------------------------------ curso de exemplo
describe('curso de exemplo distribuído com o app', () => {
  it('abre sem erros e tem turmas e componentes', () => {
    const p = structuredClone(exemplo) as unknown as Projeto
    const s = p.semestres[0]
    expect(s.turmas.length).toBeGreaterThan(0)
    expect(() => validar(p, s)).not.toThrow()
  })
})
