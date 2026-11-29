// Importação da matriz curricular a partir do PDF da "Estrutura Curricular" do Sigaa
// (Portal do Coordenador → Estrutura curricular → imprimir/salvar como PDF).
import type { ComponenteMatriz } from './types'

export interface MatrizSigaa {
  codigo?: string // ex.: CBL2023
  nome?: string // ex.: CIENCIAS BIOLOGICAS - L - Macapá - LICENCIATURA - Presencial - MT
  habilitacao?: string // 'Licenciatura', 'Bacharelado'… quando aparece no nome
  vigor?: { ano: number; periodo: number }
  componentes: ComponenteMatriz[]
  chTotal?: number // soma declarada dos níveis, para conferência
}

const MINUSC = new Set(['a', 'à', 'ao', 'aos', 'as', 'às', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'na', 'nas', 'no', 'nos', 'o', 'os', 'ou', 'para', 'pela', 'pelo', 'por', 'sem'])
const ROMANO = /^(?=[IVXLC]+$)M{0,3}(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/

/** "ESTÁGIO CURRICULAR SUPERVISIONADO - ECS I" → "Estágio Curricular Supervisionado – ECS I" */
export function nomeLegivel(nome: string): string {
  const partes = nome.split(/\s+-\s+/)
  return partes.map((parte, k) => {
    const palavras = parte.split(/\s+/)
    // sigla depois de um travessão (LPC, ECS, LIBRAS…) fica em maiúsculas
    if (k > 0 && palavras.length <= 2 && palavras[0].length <= 6) return parte
    return palavras.map((w, i) => {
      if (ROMANO.test(w.replace(/[:.,;]$/, ''))) return w
      const l = w.toLocaleLowerCase('pt-BR')
      if (i > 0 && MINUSC.has(l.replace(/[:.,;]$/, ''))) return l
      return l.replace(/^(\p{L})/u, c => c.toLocaleUpperCase('pt-BR'))
    }).join(' ')
  }).join(' – ')
}

/** Lê o texto (já extraído do PDF, na ordem do documento) e devolve os componentes por nível. */
export function lerMatrizSigaaTexto(bruto: string): MatrizSigaa {
  const t = bruto.replace(/\s+/g, ' ')
  const out: MatrizSigaa = { componentes: [] }
  const cod = t.match(/C[óo]digo:\s*([A-Z0-9]+)\b/)
  if (cod) out.codigo = cod[1]
  const nm = t.match(/Matriz Curricular:\s*(.+?)\s+Unidade de Vincula/)
  if (nm) out.nome = nm[1].trim()
  const hab = out.nome?.match(/\b(LICENCIATURA|BACHARELADO|TECN[OÓ]LOGO|FORMA[CÇ][AÃ]O PEDAG[OÓ]GICA)\b/i)
  if (hab) out.habilitacao = nomeLegivel(hab[1])
  const vig = t.match(/Entrada em Vigor:\s*(\d{4})\s*\.\s*(\d)/)
  if (vig) out.vigor = { ano: +vig[1], periodo: +vig[2] }

  // seções na ordem em que aparecem: optativos (sem nível), complementares, eletivos e "Nº Nível"
  const secoes = [...t.matchAll(/(\d+)\s*º\s*N[íi]vel|Componentes (Optativos|Complementares|Eletivos)/g)]
    .map(m => ({ pos: m.index!, nivel: m[1] ? +m[1] : 0, tipo: m[2]?.toLowerCase() ?? 'nivel' }))
  const secaoEm = (pos: number) => { let s = secoes[0]; for (const x of secoes) { if (x.pos > pos) break; s = x } return s }

  const re = /\b([A-Z]{2,}\d{3,}[A-Z0-9]*)\s+((?:(?!\b[A-Z]{2,}\d{3,})[^]){1,200}?)\s+-\s+(\d+)\s*h\s+\d+\s*h\s+(?:Aula|Orienta)[\s\S]*?\b(OBRIGAT[OÓ]RIO|OPTATIVO|ELETIVO|COMPLEMENTAR)\b/g
  const vistos = new Set<string>()
  for (const m of t.matchAll(re)) {
    const [, codigo, nome, ch, natureza] = m
    const s = secaoEm(m.index!)
    if (!s || m.index! < s.pos) continue // antes da primeira seção (cabeçalho do documento)
    if (s.tipo === 'complementares' || s.tipo === 'eletivos') continue
    if (vistos.has(codigo)) continue
    vistos.add(codigo)
    const opt = /OPTATIVO|ELETIVO/.test(natureza) || s.tipo === 'optativos'
    out.componentes.push({ codigo, nome: nomeLegivel(nome.trim()), ch: +ch, nivel: opt ? 0 : s.nivel, natureza: opt ? 'optativa' : 'obrigatoria' })
  }
  // obrigatórios por nível primeiro, optativos no fim (como no modelo .csv)
  out.componentes.sort((x, y) => (x.nivel || 99) - (y.nivel || 99))
  const totais = [...t.matchAll(/CH Total:\s*(\d+)\s*h/g)].map(m => +m[1])
  if (totais.length) out.chTotal = totais.reduce((a, b) => a + b, 0)
  return out
}

/** Extrai o texto de um PDF no próprio navegador (pdf.js, sem enviar o arquivo a lugar nenhum). */
export async function textoDoPdf(f: File | ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  // o "worker" roda na própria página: o app é um único arquivo e funciona offline
  const g = globalThis as unknown as { pdfjsWorker?: unknown }
  if (!g.pdfjsWorker) g.pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  const data = new Uint8Array(f instanceof ArrayBuffer ? f : await f.arrayBuffer())
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise
  let txt = ''
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent()
    txt += c.items.map(it => ('str' in it ? it.str : '')).join(' ') + '\n'
  }
  await doc.destroy()
  return txt
}

export async function lerMatrizSigaaPdf(f: File): Promise<MatrizSigaa> {
  return lerMatrizSigaaTexto(await textoDoPdf(f))
}

export const ehPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
