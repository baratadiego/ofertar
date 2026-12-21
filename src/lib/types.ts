export type Situacao = 'ativo' | 'afastado' | 'dispensado'
export type Vinculo = 'curso' | 'externo'

export interface Slot { id: string; inicio: string; fim: string }
export interface Turno { id: string; nome: string; slots: Slot[] }
export interface Habilitacao { id: string; nome: string; abrev: string; coordenador?: string }

export interface ComponenteMatriz {
  codigo: string
  nome: string
  ch: number
  nivel: number // 0 = sem nível (optativa)
  natureza: 'obrigatoria' | 'optativa'
}

export interface Matriz {
  id: string
  habilitacao: string
  nome: string
  ingressoDe: number
  ingressoAte: number
  componentes: ComponenteMatriz[]
}

export interface Config {
  /** semestral (padrão): todo componente dura o semestre; modular: módulos com início e fim (ex.: Medicina) */
  formato?: 'semestral' | 'modular'
  /** entradas de turma por ano: 1 (padrão) ou 2 (1º e 2º semestre) */
  entradas?: 1 | 2
  /** semanas letivas do semestre, para os componentes de semestre todo num curso modular (padrão: 18) */
  semanasLetivas?: number
  instituicao: string
  unidade?: string // departamento/colegiado impresso no cabeçalho dos documentos
  quadroDepartamento?: { cabecalho: string; orientacoes: string } // quadro de ofertas enviado ao Departamento
  curso: string
  sigla: string
  habilitacoes: Habilitacao[]
  niveis: number
  chPorAulaSemanal: number // CH semestral ÷ este valor = aulas por semana
  chMinimaEnsino?: number // CH mínima de ensino por docente no semestre (graduação + pós), ex.: 120
  dias: string[]
  turnos: Turno[]
  matrizes: Matriz[]
}

export interface Docente {
  id: string
  nome: string
  curto: string
  tratamento: string
  vinculo: Vinculo
  situacao: Situacao
  obs: string
  /** dias e turnos em que o docente não pode dar aula: "dia-turno", ex.: "2-T" (quarta à tarde) */
  indisponivel?: string[]
}

export interface Turma {
  id: string
  ingresso: number
  /** 2 = entrada de 2º semestre; ausente ou 1 = entrada única ou de 1º semestre */
  entrada?: 1 | 2
  habilitacao: string
  nota: string
  cor?: string // cor do quadro da turma (hex, ex.: #1E7F4C)
}

/** grupo: em parte com grupos, o grupo do docente (1 = A, 2 = B…) */
export interface Alocacao { docente: string; ch: number; grupo?: number }

/** Parte de um componente (ex.: tutorial, morfofuncional). Os grupos de uma parte têm aula ao mesmo tempo, cada um com seu docente. */
export interface Parte { id: string; nome: string; ch: number; grupos?: number; alocacao: Alocacao[]; horarios: string[] }

export interface Aula {
  id: string
  codigo: string
  nome: string
  ch: number
  turmas: string[]
  alocacao: Alocacao[]
  horarios: string[] // "dia-slot", ex.: "0-M1"
  moduloLivre: boolean
  externo: boolean
  colegiado: string
  optativa: boolean
  obs: string
  /** módulo com início e fim (AAAA-MM-DD, vazio = a definir); ausente = dura o semestre todo. Só vale em curso modular. */
  modulo?: { inicio: string; fim: string }
  /** docente que coordena o componente (ex.: coordenação de módulo ou de internato); não conta na CH */
  coordenador?: string
  /** partes do componente; com partes, horarios e alocacao do componente são a soma delas */
  partes?: Parte[]
}

export interface Pendencia { id: string; texto: string; feito: boolean }

export interface Versao {
  id: string
  nome: string
  nota: string
  criadaEm: string
  snapshot: { turmas: Turma[]; aulas: Aula[]; chPrevista: Record<string, number> }
}

export interface Semestre {
  id: string
  rotulo: string
  ano: number
  periodo: number // 1 ou 2
  status: string
  turmas: Turma[]
  aulas: Aula[]
  chPrevista: Record<string, number>
  chPos?: Record<string, number> // CH de ensino na pós-graduação, por docente
  funcoes: Record<string, string>
  reducaoPaid?: Record<string, boolean> // docente com redução da Res. PAID art. 50 §1 no semestre
  pendencias: Pendencia[]
  ignorados?: string[]
  versoes: Versao[]
  atualizadoEm: string
}

export interface Projeto {
  formato: string
  config: Config
  docentes: Docente[]
  semestres: Semestre[]
}

export type Nivel = 'erro' | 'aviso' | 'info'
export interface Problema {
  id: string
  nivel: Nivel
  tipo: string
  texto: string
  detalhe?: string
  turmaId?: string
  aulaIds?: string[]
  docenteId?: string
  celulas?: string[]
}

/** aviso rápido (toast). Erros ficam na tela até a pessoa fechar; a ação aparece como botão no aviso. */
export interface OpcoesAviso { erro?: boolean; acao?: { rotulo: string; fn: () => void } }
export type Avisar = (m: string, o?: OpcoesAviso) => void
