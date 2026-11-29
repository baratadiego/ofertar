import { describe, expect, test } from 'vitest'
import { lerMatrizSigaaTexto, nomeLegivel } from './sigaa'

// texto no formato em que o pdf.js extrai a "Estrutura Curricular" do Sigaa (dados fictícios)
const TEXTO = `Portal do Coordenador UNIVERSIDADE EXEMPLO Dados da Estrutura Curricular
Código: CNL2024 Matriz Curricular: CIENCIAS NATURAIS - L - Cidade - LICENCIATURA - Presencial - MT
Unidade de Vinculação: DEPARTAMENTO DE CIÊNCIAS EXATAS E NATURAIS Período Letivo de Entrada em Vigor: 2024 . 1
Carga Horária Mínima: 3200h Componentes Optativos Componente Curricular CH Detalhada Tipo Natureza
EXL0901 EDUCAÇÃO E SAÚDE - 60h 60h Aula DISCIPLINA OPTATIVO
EXL0902 INTRODUÇÃO À ASTRONOMIA PARA O ENSINO DE
CIÊNCIAS - 60h 60h Aula DISCIPLINA OPTATIVO CH Total: 120h
Componentes Complementares Componente Curricular CH Detalhada Tipo Natureza CH Total: 0h
1º Nível Componente Curricular CH Detalhada Tipo Natureza
EXL0101 BIOLOGIA CELULAR - 60h 60h Aula DISCIPLINA OBRIGATORIO
EXL0102 LINGUA PORTUGUESA E COMUNICAÇÃO - LPC - 30h 30h Aula DISCIPLINA OBRIGATORIO
EXL0108 ESTÁGIO CURRICULAR SUPERVISIONADO - ECS I -
60h 60h Orientação
Acadêmica/Profissional ESTÁGIO OBRIGATORIO CH Total: 150h
2º Nível Componente Curricular CH Detalhada Tipo Natureza
EXL0201 FÍSICO-QUÍMICA - 60h 60h Aula DISCIPLINA OBRIGATORIO
EXL0214 TRABALHO DE CONCLUSÃO DE CURSO II - 30h 30h Orientação Acadêmica/Profissional TRABALHO DE CONCLUSÃO DE CURSO OBRIGATORIO
CH Total: 90h ATENÇÃO Para verificar a autenticidade deste documento`

describe('importação do PDF do Sigaa', () => {
  const r = lerMatrizSigaaTexto(TEXTO)
  test('dados da matriz', () => {
    expect(r.codigo).toBe('CNL2024')
    expect(r.habilitacao).toBe('Licenciatura')
    expect(r.vigor).toEqual({ ano: 2024, periodo: 1 })
  })
  test('componentes, níveis e optativos', () => {
    expect(r.componentes.map(c => c.codigo)).toEqual(['EXL0101', 'EXL0102', 'EXL0108', 'EXL0201', 'EXL0214', 'EXL0901', 'EXL0902'])
    expect(r.componentes.find(c => c.codigo === 'EXL0108')).toMatchObject({ nivel: 1, ch: 60, natureza: 'obrigatoria', nome: 'Estágio Curricular Supervisionado – ECS I' })
    expect(r.componentes.find(c => c.codigo === 'EXL0902')).toMatchObject({ nivel: 0, natureza: 'optativa', nome: 'Introdução à Astronomia para o Ensino de Ciências' })
    expect(r.componentes.find(c => c.codigo === 'EXL0214')?.ch).toBe(30)
  })
  test('a soma da CH confere com os totais do documento', () => {
    expect(r.componentes.reduce((a, c) => a + c.ch, 0)).toBe(r.chTotal)
  })
  test('nomes legíveis', () => {
    expect(nomeLegivel('LINGUA PORTUGUESA E COMUNICAÇÃO - LPC')).toBe('Lingua Portuguesa e Comunicação – LPC')
    expect(nomeLegivel('ZOOLOGIA DE CORDADOS II')).toBe('Zoologia de Cordados II')
  })
})
