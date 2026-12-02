import { describe, expect, test } from 'vitest'
import exemplo from '../data/exemplo.json'
import type { Projeto } from './types'
import { memorandoADefinir } from './exportar'
import { migrar } from './model'

const novo = () => structuredClone(exemplo) as unknown as Projeto

describe('memorando de solicitação de docente', () => {
  const p = novo()
  const s = p.semestres[p.semestres.length - 1]
  const aDefinir = s.aulas.filter(a => a.alocacao.length === 0)

  test('traz todos os componentes A definir e só eles', () => {
    expect(aDefinir.length).toBeGreaterThan(0)
    const memo = memorandoADefinir(p, s)
    for (const a of aDefinir) expect(memo).toContain(`${a.codigo} ${a.nome}`)
    for (const a of s.aulas.filter(x => x.alocacao.length > 0)) expect(memo).not.toContain(`• ${a.codigo} `)
  })
  test('usa o nome do curso e o semestre do projeto', () => {
    const memo = memorandoADefinir(p, s)
    expect(memo).toContain(`Coordenação do Curso de ${p.config.curso}`)
    expect(memo).toContain(s.rotulo)
    expect(memo).not.toMatch(/Biol[oó]gic/i)
  })
  test('componentes desmarcados ficam de fora', () => {
    const fora = new Set(aDefinir.map(a => a.id))
    expect(memorandoADefinir(p, s, fora)).toBe('')
  })
})

describe('dados de Ciências Biológicas não vão para outros cursos', () => {
  test('outro curso da UNIFAP não recebe o cabeçalho do DCBS', () => {
    const p = novo()
    p.config.instituicao = 'Universidade Federal do Amapá'
    p.config.curso = 'Licenciatura em Química'
    delete p.config.quadroDepartamento
    delete p.config.unidade
    const m = migrar(p)
    expect(m.config.quadroDepartamento).toBeUndefined()
    expect(m.config.unidade).toBeUndefined()
  })
})
