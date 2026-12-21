import { describe, expect, it } from 'vitest'
import semestral from '../data/exemplo.json'
import medicina from '../data/exemplo-medicina.json'
import type { Aula, Projeto } from './types'
import { aulasEsperadas, criarSemestre, migrar, periodoDaTurma, podeReaproveitar, rotuloTurma, turmaCurta, validar } from './model'
import { aulasNaSemana, coincidem, gruposSimultaneos, idTurma, ingressosDoSemestre, lerIdTurma, modulosDaTurma, periodoNoSemestre, proximaSegunda, semanasDe, textoDatas, turmasComMesmaSequencia } from './modular'
import { csvCargaHoraria, linhasModulos, memorandoADefinir, textoCelula } from './exportar'

const med = () => migrar(structuredClone(medicina as unknown as Projeto))
const bio = () => migrar(structuredClone(semestral as unknown as Projeto))
const choques = (p: Projeto) => validar(p, p.semestres[0]).filter(x => x.nivel === 'erro')

describe('entradas semestrais', () => {
  it('período conta a partir do semestre de entrada', () => {
    expect(periodoNoSemestre(2027, 1, 2027, 1)).toBe(1)
    expect(periodoNoSemestre(2027, 1, 2026, 2)).toBe(2)
    expect(periodoNoSemestre(2027, 2, 2027, 2)).toBe(1)
    expect(periodoNoSemestre(2027, 2, 2027, 1)).toBe(2)
    expect(periodoNoSemestre(2027, 1, 2027, 2)).toBeLessThan(1)
  })
  it('com duas entradas todos os períodos têm turma, nos dois semestres', () => {
    for (const per of [1, 2] as const) expect(ingressosDoSemestre({ entradas: 2 } as never, 2027, per, 8).map(x => x.periodo).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(ingressosDoSemestre({} as never, 2027, 1, 8).map(x => x.periodo).sort()).toEqual([1, 3, 5, 7])
    expect(ingressosDoSemestre({} as never, 2027, 2, 8).map(x => x.periodo).sort()).toEqual([2, 4, 6, 8])
  })
  it('id da 1ª entrada é o mesmo de antes', () => {
    expect(idTurma(2027, 'BACH')).toBe('2027-BACH')
    expect(idTurma(2027, 'BACH', 2)).toBe('2027.2-BACH')
    expect(lerIdTurma('2027.2-BACH')).toMatchObject({ ingresso: 2027, entrada: 2, habilitacao: 'BACH' })
  })
})

describe('datas dos módulos', () => {
  it('semanas, próxima segunda e texto', () => {
    expect(semanasDe({ inicio: '2027-03-01', fim: '2027-04-02' })).toBe(5)
    expect(semanasDe({ inicio: '2027-03-01', fim: '2027-04-16' })).toBe(7)
    expect(semanasDe({ inicio: '2027-04-02', fim: '2027-03-01' })).toBe(0)
    expect(semanasDe({ inicio: '', fim: '2027-03-01' })).toBe(0)
    expect(proximaSegunda('2027-04-02')).toBe('2027-04-05')
    expect(textoDatas({ inicio: '2027-03-01', fim: '2027-04-02' }, true)).toBe('01/03 a 02/04/2027')
    expect(textoDatas({ inicio: '', fim: '' })).toBe('datas a definir')
  })
  it('um dia em comum já é sobreposição', () => {
    const c = med().config
    const a = (inicio: string, fim: string) => ({ modulo: { inicio, fim } }) as Aula
    expect(coincidem(c, a('2027-03-01', '2027-04-05'), a('2027-04-05', '2027-05-01'))).toBe(true)
    expect(coincidem(c, a('2027-03-01', '2027-04-02'), a('2027-04-05', '2027-05-01'))).toBe(false)
    expect(coincidem(c, a('2027-03-01', '2027-04-02'), {} as Aula)).toBe(true)
  })
})

describe('curso modular de exemplo', () => {
  it('não tem choque nem turma repetida e cobre do 1º ao 12º período', () => {
    const p = med(), s = p.semestres[0]
    expect(choques(p)).toEqual([])
    expect(new Set(s.turmas.map(t => t.id)).size).toBe(12)
    expect(s.turmas.map(t => periodoDaTurma(s, t)).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(turmaCurta(p.config, '2026.2-MED')).toBe('T2026.2')
    expect(rotuloTurma(p.config, s, s.turmas[0], true)).toContain('2027.1')
  })
  it('a carga semanal sai das semanas do módulo', () => {
    const p = med(), s = p.semestres[0]
    const por = (cod: string) => s.aulas.find(a => a.codigo === cod)!
    expect(aulasEsperadas(p.config, por('MED101'))).toBe(18) // 90h em 5 semanas
    expect(aulasEsperadas(p.config, por('IESC101'))).toBe(8) // 135h em 18 semanas letivas
    expect(aulasNaSemana(p.config, s.aulas.filter(a => a.turmas.includes('2027-MED')))).toBe(34)
  })
  it('aponta choque quando as datas se sobrepõem e avisa quando faltam', () => {
    const p = med(), s = p.semestres[0]
    const [m1, m2] = modulosDaTurma(p.config, s, '2027-MED')
    m2.modulo!.inicio = '2027-03-29'
    expect(choques(p).length).toBeGreaterThan(0)
    expect(gruposSimultaneos(p.config, [m1, m2])).toHaveLength(1)
    m2.modulo = { inicio: '', fim: '' }
    expect(choques(p)).toEqual([])
    expect(validar(p, s).some(x => x.tipo === 'Módulo sem datas' && x.aulaIds?.includes(m2.id))).toBe(true)
  })
  it('a mesma sequência de CH identifica as turmas que podem repetir as datas', () => {
    const p = med(), s = p.semestres[0]
    expect(turmasComMesmaSequencia(p.config, s, '2027-MED').map(t => periodoDaTurma(s, t)).sort()).toEqual([3, 5, 7])
  })
  it('voltar ao semestral ignora as datas sem apagá-las', () => {
    const p = med()
    delete p.config.formato
    expect(choques(p).length).toBeGreaterThan(0)
    expect(p.semestres[0].aulas[0].modulo).toEqual({ inicio: '2027-03-01', fim: '2027-04-02' })
    p.config.formato = 'modular'
    expect(choques(p)).toEqual([])
  })
})

describe('semestre novo', () => {
  it('modular: reaproveita o semestre anterior, avança as turmas e deixa as datas em branco', () => {
    const p = med(), base = p.semestres[0]
    expect(podeReaproveitar(p.config, base, { periodo: 2 })).toBe(true)
    const n = criarSemestre(p, '2027.2', base.id)
    expect(n.turmas.map(t => periodoDaTurma(n, t)).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    const m101 = n.aulas.find(a => a.codigo === 'MED101')!
    expect(m101.turmas).toEqual(['2027.2-MED'])
    expect(m101.modulo).toEqual({ inicio: '', fim: '' })
    expect(n.aulas.find(a => a.codigo === 'IESC101')!.modulo).toBeUndefined()
    expect(base.aulas[0].modulo!.inicio).toBe('2027-03-01')
  })
})

describe('documentos', () => {
  it('trazem o período do módulo', () => {
    const p = med(), s = p.semestres[0]
    const a = s.aulas.find(x => x.codigo === 'MED101')!
    expect(textoCelula(p, a)).toBe('MED101 INTRODUÇÃO AO ESTUDO DA MEDICINA (01/03 a 02/04)')
    expect(linhasModulos(p, s, '2027-MED')[0].slice(0, 4)).toEqual(['MED101 Introdução ao Estudo da Medicina', '90h', '01/03 a 02/04/2027', '5 semanas'])
    expect(memorandoADefinir(p, s)).toContain('01/03 a 02/04/2027')
    expect(csvCargaHoraria(p, s)).toContain('01/03 a 02/04/2027')
  })
  it('curso semestral continua sem período nem tabela de módulos', () => {
    const p = bio(), s = p.semestres[0]
    expect(s.turmas.flatMap(t => linhasModulos(p, s, t.id))).toEqual([])
    expect(csvCargaHoraria(p, s)).not.toMatch(/\d\d\/\d\d a/)
  })
})
