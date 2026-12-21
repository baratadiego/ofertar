import { describe, expect, it } from 'vitest'
import medicina from '../data/exemplo-medicina.json'
import type { Projeto } from './types'
import { aulasEsperadas, criarSemestre, distribuicaoCH, migrar, situacaoCelulas, sugereModuloLivre, validar } from './model'
import { dividir, horariosDoDocente, juntar, partesDoDocente, sincronizar } from './partes'
import { docentesPorParte, textoCelula } from './exportar'

const med = () => migrar(structuredClone(medicina as unknown as Projeto))
let n = 0
const uid = (p: string) => `${p}${++n}`

describe('partes do componente', () => {
  it('o exemplo fecha: sem erros nem avisos de carga nos módulos do 1º e 2º semestre', () => {
    const p = med(), s = p.semestres[0]
    const probs = validar(p, s)
    expect(probs.filter(x => x.nivel === 'erro')).toEqual([])
    expect(probs.filter(x => /Aulas por semana|Partes|CH dos docentes/.test(x.tipo))).toEqual([])
  })
  it('cada docente só ocupa os horários da parte dele', () => {
    const p = med(), a = p.semestres[0].aulas.find(x => x.codigo === 'MED101')!
    expect(horariosDoDocente(a, 'd0')).toEqual(a.partes![0].horarios)
    expect(horariosDoDocente(a, 'd3')).toEqual(a.partes![1].horarios)
    expect(partesDoDocente(a, 'd1')).toBe('Tutorial, grupo B')
    expect(aulasEsperadas(p.config, a)).toBe(18)
  })
  it('choque de docente só onde ele tem aula', () => {
    const p = med(), s = p.semestres[0]
    // tutor do MED101 vira docente do morfo da turma 2: as tardes de 3ª e 6ª não chocam com o tutorial dele
    const m104 = s.aulas.find(x => x.codigo === 'MED104')!
    m104.partes![1].alocacao[0].docente = 'd0'; sincronizar(m104)
    expect(validar(p, s).filter(x => x.tipo === 'Choque de horário do docente')).toEqual([])
    // no tutorial da turma 2 (2ª e 5ª), choca
    m104.partes![0].alocacao[0].docente = 'd0'; sincronizar(m104)
    expect(validar(p, s).filter(x => x.tipo === 'Choque de horário do docente').length).toBe(1)
  })
  it('aponta grupo sem docente, CH que não fecha e partes no mesmo horário', () => {
    const p = med(), s = p.semestres[0], a = s.aulas.find(x => x.codigo === 'MED101')!
    a.partes![0].alocacao.pop(); sincronizar(a)
    a.partes![1].horarios.push(a.partes![0].horarios[0]); sincronizar(a)
    const tipos = validar(p, s).filter(x => x.aulaIds?.includes(a.id)).map(x => x.texto)
    expect(tipos.some(x => x.includes('grupo C'))).toBe(true)
    expect(tipos.some(x => x.includes('mesmo horário'))).toBe(true)
  })
  it('marcar uma parte mostra como ocupados os horários das outras', () => {
    const p = med(), s = p.semestres[0], a = s.aulas.find(x => x.codigo === 'MED101')!
    const sit = situacaoCelulas(p, s, a, a.partes![0].id)
    expect(sit.get(a.partes![1].horarios[0])).toBe('ocupada')
  })
  it('dividir e juntar não perdem horários nem docentes', () => {
    const p = med(), a = p.semestres[0].aulas.find(x => x.codigo === 'IESC101')!
    const b = dividir(a, p.config, uid)
    expect(b.horarios.sort()).toEqual([...a.horarios].sort())
    expect(b.partes!.map(x => x.ch).reduce((x, y) => x + y)).toBe(a.ch)
    const c = juntar(b)
    expect(c.partes).toBeUndefined()
    expect(c.horarios.sort()).toEqual([...a.horarios].sort())
  })
  it('coordenação de componente não conta na CH e aparece como função', () => {
    const p = med(), s = p.semestres[0]
    const ana = distribuicaoCH(p, s).comAulas.find(l => l.docente.id === 'd0')!
    expect(ana.total).toBe(126)
    expect(ana.funcao).toBe('Coord. MED101, MED102, MED103')
    expect(distribuicaoCH(p, s).comAulas.find(l => l.docente.id === 'd9')!.funcao).toBe('Coord. geral do internato; Coord. INT901')
  })
  it('internato entra como módulo livre, sem horário', () => {
    const s = med().semestres[0]
    const int = s.aulas.filter(a => a.codigo.startsWith('INT'))
    expect(int.length).toBe(14)
    expect(int.every(a => a.moduloLivre && !a.horarios.length)).toBe(true)
    expect(sugereModuloLivre('Internato em Pediatria I')).toBe(true)
  })
  it('semestre novo sem horários limpa também os das partes', () => {
    const p = med()
    const s = criarSemestre(p, '2027.2', p.semestres[0].id, { horarios: false })
    const a = s.aulas.find(x => x.codigo === 'MED101')!
    expect(a.partes!.every(x => x.horarios.length === 0)).toBe(true)
    expect(a.partes![0].alocacao.length).toBe(3)
  })
  it('documentos dizem a parte de cada célula e os docentes de cada parte', () => {
    const p = med(), a = p.semestres[0].aulas.find(x => x.codigo === 'MED101')!
    expect(textoCelula(p, a, a.partes![0].horarios[0])).toBe('MED101 INTRODUÇÃO AO ESTUDO DA MEDICINA · Tutorial (3 grupos) (01/03 a 02/04)')
    expect(docentesPorParte(p, a)).toMatch(/^Coordenação: Profa\. Ana Paula · Tutorial: Profa\. Ana Paula \(36h, A\), .* · Morfofuncional: .*\(18h\)/)
  })
})
