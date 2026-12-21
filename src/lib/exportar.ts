import {
  AlignmentType, Footer, Header, PageNumber, BorderStyle, Document, Packer, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableRow,
  TextRun, VerticalAlign, VerticalMergeType, WidthType,
} from 'docx'
import type { Aula, Projeto, Semestre } from './types'
import { aulasNaSemana, emOrdemDeInicio, gruposSimultaneos, modular, moduloDe, modulosDaTurma, ordemTurmas, periodoDaAula, rotuloIngresso, semanasDe } from './modular'
import { alocacaoNaCelula, chaveNaCelula, horariosDoDocente, letraGrupo, nGrupos, partesDoDocente, partesNaCelula, rotuloParte, temPartes, vistaDoDocente } from './partes'
import { version as VERSAO } from '../../package.json'

/** Rodapé comum: identifica o app, a data e hora da geração e a página. */
function rodape(s: Semestre) {
  const agora = new Date()
  const data = agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const r = (text: string) => new TextRun({ text, size: 14, color: '888888', font: FONT })
  return { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
    r(`Gerado pelo Ofertar ${VERSAO} em ${data} · Oferta ${s.rotulo} · Página `),
    new TextRun({ children: [PageNumber.CURRENT], size: 14, color: '888888', font: FONT }),
    r(' de '),
    new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, color: '888888', font: FONT }),
  ] })] }) }
}
import { chAlocada, componentesDeOutrosColegiados, corTurma, distribuicaoCH, habilitacaoDoComponente, horarioSigaaPorDia, norm, minimoEnsino, habil, nomeDocente, periodoDaTurma, resumoHorarios, rotuloStatus, turmaCurta, type StatusCH } from './model'

const FONT = 'Arial'
const t = (text: string, o: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}) =>
  new TextRun({ text, font: FONT, size: o.size ?? 16, bold: o.bold, color: o.color, italics: o.italics })
const p = (runs: TextRun[] | string, o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; before?: number } = {}) =>
  new Paragraph({ children: typeof runs === 'string' ? [t(runs)] : runs, alignment: o.align, spacing: { after: o.after ?? 0, before: o.before ?? 0 } })
const borda = { style: BorderStyle.SINGLE, size: 4, color: '808080' }
const bordas = { top: borda, bottom: borda, left: borda, right: borda }

function cel(children: Paragraph[], o: { span?: number; fill?: string; vmerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType]; width?: number } = {}) {
  return new TableCell({
    children, columnSpan: o.span, verticalMerge: o.vmerge, borders: bordas, verticalAlign: VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
    width: o.width ? { size: o.width, type: WidthType.PERCENTAGE } : undefined,
    margins: { top: 30, bottom: 30, left: 60, right: 60 },
  })
}

export function textoAula(proj: Projeto, a: Aula) {
  const docs = a.alocacao.map(x => nomeDocente(proj.docentes.find(d => d.id === x.docente))).join(' + ')
  return `${a.codigo} ${a.nome.toUpperCase()} ${a.ch}h – ${docs || 'A definir'}${comPeriodo(proj, a)}`
}
/** " · 01/03 a 02/04" nos módulos de curso modular; vazio em todo o resto */
export function comPeriodo(proj: Projeto, a: Aula, comAno = false) {
  const t = periodoDaAula(proj.config, a, comAno)
  return t && ` · ${t}`
}
/** Texto da célula da grade. No módulo, só código, nome e período: CH e docentes vão na tabela de módulos logo abaixo. */
export function textoCelula(proj: Projeto, a: Aula, cel?: string) {
  const mod = moduloDe(proj.config, a)
  if (!temPartes(a) || !cel) return mod ? `${a.codigo} ${a.nome.toUpperCase()} (${periodoDaAula(proj.config, a)})` : textoAula(proj, a)
  // com partes, a célula diz qual parte tem aula ali e, fora dos módulos, quem dá
  const pts = partesNaCelula(a, cel).map(rotuloParte).join(' + ')
  if (mod) return `${a.codigo} ${a.nome.toUpperCase()} · ${pts} (${periodoDaAula(proj.config, a)})`
  const docs = [...new Set(alocacaoNaCelula(a, cel).map(x => nomeDocente(proj.docentes.find(d => d.id === x.docente))))].join(' + ')
  return `${a.codigo} ${a.nome.toUpperCase()} ${a.ch}h · ${pts} – ${docs || 'A definir'}`
}
/** Docentes do componente para as tabelas: com partes, agrupados por parte (e grupo) */
export function docentesPorParte(proj: Projeto, a: Aula): string {
  const nome = (id: string) => nomeDocente(proj.docentes.find(d => d.id === id))
  if (a.coordenador) return `Coordenação: ${nome(a.coordenador)} · ${docentesPorParte(proj, { ...a, coordenador: undefined })}`
  if (!temPartes(a)) return a.alocacao.map(x => `${nome(x.docente)} (${x.ch}h)`).join(', ') || 'A definir'
  return a.partes.map(p => `${p.nome}: ${p.alocacao.map(x => `${nome(x.docente)} (${x.ch}h${nGrupos(p) > 1 && x.grupo ? `, ${letraGrupo(x.grupo)}` : ''})`).join(', ') || 'a definir'}`).join(' · ')
}
/** Componente visto por um docente, com a parte dele junto do nome */
export function doDocente(a: Aula, docente: string): Aula {
  const parte = partesDoDocente(a, docente)
  return parte ? { ...vistaDoDocente(a, docente), nome: `${a.nome} · ${parte}` } : a
}
/** Aulas na ordem em que acontecem; sem efeito em curso semestral */
export const naOrdem = (proj: Projeto, aulas: Aula[]) => (modular(proj.config) ? [...aulas].sort(emOrdemDeInicio(proj.config)) : aulas)
/** Mais de um componente na mesma célula é choque só quando acontecem na mesma época */
export const celulaEmChoque = (proj: Projeto, as: Aula[]) => as.length > 1 && gruposSimultaneos(proj.config, as).length > 0

export const CAB_MODULOS = ['MÓDULO', 'CH', 'PERÍODO', 'DURAÇÃO', 'DOCENTES']
/** Tabela "Módulos do semestre" que acompanha a grade da turma */
export function linhasModulos(proj: Projeto, s: Semestre, turmaId: string): string[][] {
  if (!modular(proj.config)) return []
  return modulosDaTurma(proj.config, s, turmaId).map(a => {
    const w = semanasDe(a.modulo!)
    return [`${a.codigo} ${a.nome}`, `${a.ch}h`, periodoDaAula(proj.config, a, true), w ? `${w} semana${w > 1 ? 's' : ''}` : '—',
      docentesPorParte(proj, a)]
  })
}

function gradeTurma(proj: Projeto, s: Semestre, turmaId: string): Table | null {
  const c = proj.config
  const turma = s.turmas.find(x => x.id === turmaId)!
  const aulas = naOrdem(proj, s.aulas.filter(a => a.turmas.includes(turmaId) && !a.moduloLivre))
  if (!aulas.length) return null
  const usados = c.turnos.filter(tn => aulas.some(a => a.horarios.some(h => tn.slots.some(sl => h.endsWith('-' + sl.id)))))
  const h = habil(c, turma.habilitacao)
  const cr = corTurma(c, turma)
  const cor = { forte: cr.forte.replace('#', ''), clara: cr.clara.replace('#', '') }
  const titulo = `${c.curso.toUpperCase()}   TURMA ${rotuloIngresso(c, turma)} ${h.nome.toUpperCase()}   ${periodoDaTurma(s, turma)}º SEM. ${s.rotulo}`
  const rows: TableRow[] = [
    new TableRow({ children: [cel([p([t(titulo, { bold: true, size: 20 })], { align: AlignmentType.CENTER })], { span: c.dias.length + 1, fill: cor.clara })] }),
    new TableRow({ tableHeader: true, children: [cel([p([t('HORÁRIO', { bold: true, color: 'FFFFFF' })], { align: AlignmentType.CENTER })], { fill: cor.forte, width: 9 }),
      ...c.dias.map(d => cel([p([t(d.toUpperCase(), { bold: true, color: 'FFFFFF' })], { align: AlignmentType.CENTER })], { fill: cor.forte, width: 91 / c.dias.length }))] }),
  ]
  for (const tn of usados) {
    if (usados.length > 1 || tn.id === 'N') rows.push(new TableRow({ children: [cel([p([t(`TURNO DA ${tn.nome.toUpperCase()}`, { bold: true, size: 14 })], { align: AlignmentType.CENTER })], { span: c.dias.length + 1, fill: cor.clara })] }))
    const grade = tn.slots.map(sl => c.dias.map((_, d) => aulas.filter(a => a.horarios.includes(`${d}-${sl.id}`))))
    tn.slots.forEach((sl, i) => {
      rows.push(new TableRow({ children: [
        cel([p([t(sl.inicio, { bold: true })], { align: AlignmentType.CENTER }), p([t(sl.fim, { bold: true })], { align: AlignmentType.CENTER })], { fill: cor.clara }),
        ...c.dias.map((_, d) => {
          const as = grade[i][d]
          const k = (j: number) => grade[j][d].map(a => chaveNaCelula(a, `${d}-${tn.slots[j].id}`)).join('+')
          const key = k(i)
          const prev = i > 0 ? k(i - 1) : null
          const next = i < tn.slots.length - 1 ? k(i + 1) : null
          const vmerge = key && key === prev ? VerticalMergeType.CONTINUE : key && key === next ? VerticalMergeType.RESTART : undefined
          if (vmerge === VerticalMergeType.CONTINUE) return cel([p('')], { vmerge })
          return cel(as.length ? as.map(a => p([t(textoCelula(proj, a, `${d}-${sl.id}`), { color: celulaEmChoque(proj, as) ? 'B42318' : undefined })], { align: AlignmentType.CENTER, after: modular(c) && as.length > 1 ? 40 : 0 })) : [p('')], { vmerge })
        }),
      ] }))
    })
  }
  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } })
}

function tabela(cab: string[], linhas: string[][], larguras: number[], fixa = false) {
  return new Table({
    ...(fixa ? { columnWidths: larguras.map(l => Math.round(l * 153.98)) } : {}),
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: cab.map((x, i) => cel([p([t(x, { bold: true })])], { fill: 'DCE6F4', width: larguras[i] })) }),
      ...linhas.map(l => new TableRow({ children: l.map((x, i) => cel(x.split('\n').map(y => p(y)), { width: larguras[i] })) })),
    ],
  })
}

export async function gerarDocx(proj: Projeto, s: Semestre, tipo: 'discente' | 'docente'): Promise<Blob> {
  const c = proj.config
  const blocos: (Paragraph | Table)[] = [
    p([t(`Colegiado de ${c.curso} · Oferta de componentes curriculares ${s.rotulo}`, { size: 18 })], { align: AlignmentType.CENTER, after: 80 }),
    p([t(tipo === 'discente' ? 'Versão para discentes' : 'Versão para docentes', { italics: true, size: 16, color: '555555' }), t(`   ·   gerado em ${new Date().toLocaleDateString('pt-BR')}`, { size: 16, color: '555555' })], { align: AlignmentType.CENTER, after: 200 }),
  ]
  const turmas = [...s.turmas].sort(ordemTurmas)
  for (const tu of turmas) {
    const g = gradeTurma(proj, s, tu.id)
    const livres = s.aulas.filter(a => a.moduloLivre && a.turmas.includes(tu.id))
    if (!g && !livres.length && !tu.nota) continue
    // com a tabela de módulos, cada turma ocupa uma página: assim a grade não se separa das datas
    if (g && blocos.length > 2 && linhasModulos(proj, s, tu.id).length) blocos.push(new Paragraph({ pageBreakBefore: true, spacing: { line: 20 }, children: [] }))
    if (g) blocos.push(g)
    else blocos.push(p([t(`TURMA ${rotuloIngresso(c, tu)} ${habil(c, tu.habilitacao).nome.toUpperCase()} – ${periodoDaTurma(s, tu)}º SEM.`, { bold: true })], { before: 120 }))
    const mods = linhasModulos(proj, s, tu.id)
    if (mods.length) blocos.push(p([t('MÓDULOS DO SEMESTRE', { bold: true })], { before: 100, after: 40 }), tabela(CAB_MODULOS, mods, [32, 6, 19, 10, 33], true))
    for (const a of livres) blocos.push(p([t('Módulo livre: ', { bold: true }), t(textoAula(proj, a))], { before: 60 }))
    if (tu.nota) blocos.push(p([t(tu.nota, { italics: true })], { before: 60 }))
    blocos.push(p('', { after: 240 }))
  }

  if (tipo === 'docente') {
    blocos.push(...tabelaCH(proj, s))

    const indef = s.aulas.filter(a => a.alocacao.length === 0)
    blocos.push(p([t('COMPONENTES CURRICULARES COM DOCENTE A DEFINIR', { bold: true, size: 18 })], { before: 240, after: 80 }))
    blocos.push(indef.length ? tabela(['TURMA', 'COMPONENTE CURRICULAR', 'COLEGIADO RESPONSÁVEL'], indef.map(a => [a.turmas.map(x => turmaCurta(c, x)).join(' + '), `${a.codigo} ${a.nome} ${a.ch}h${comPeriodo(proj, a, true)}`, a.colegiado]), [22, 50, 28]) : p('Nenhum.'))

    const ext = componentesDeOutrosColegiados(proj, s)
    blocos.push(p([t('DOCENTES EXTERNOS', { bold: true, size: 18 })], { before: 240, after: 80 }))
    blocos.push(ext.length ? tabela(['COMPONENTE / TURMA', 'DOCENTE', 'COLEGIADO'], ext.map(a => [`${a.codigo} ${a.nome} ${a.ch}h – ${a.turmas.map(x => turmaCurta(c, x)).join(' + ')}${comPeriodo(proj, a, true)}`, a.alocacao.map(x => nomeDocente(proj.docentes.find(d => d.id === x.docente))).join(', ') || 'A definir', a.colegiado]), [50, 25, 25]) : p('Nenhum.'))
  }

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 16 } } } },
    sections: [{
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720, header: 360, footer: 360 } } },
      footers: rodape(s),
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        t(c.instituicao.toUpperCase(), { bold: true, size: 17, color: '777777' }),
        ...(c.unidade ? [t('   |   ', { size: 17, color: 'AAAAAA' }), t(c.unidade.toUpperCase(), { size: 17, color: '777777' })] : []),
        t('   |   ', { size: 17, color: 'AAAAAA' }), t(`OFERTA DE DISCIPLINAS ${s.rotulo}`, { bold: true, size: 17, color: '777777' }),
      ] })] }) },
      children: blocos,
    }],
  })
  return Packer.toBlob(doc)
}

/** Rascunho de memorando pedindo a indicação de docente para os componentes "A definir",
 *  agrupados pelo colegiado responsável (quando informado no componente). */
export function memorandoADefinir(proj: Projeto, s: Semestre, excluir: ReadonlySet<string> = new Set()) {
  const c = proj.config
  const aulas = s.aulas.filter(a => a.alocacao.length === 0 && !excluir.has(a.id))
  const grupos = new Map<string, { rotulo: string; aulas: Aula[] }>()
  for (const a of aulas) {
    const rot = a.colegiado.trim() || '[colegiado ou curso responsável]'
    const k = norm(rot)
    const g = grupos.get(k) ?? { rotulo: rot, aulas: [] }
    g.aulas.push(a)
    grupos.set(k, g)
  }
  const ano = s.rotulo.split('.')[0]
  const coords = [...new Set(c.habilitacoes.map(h => h.coordenador?.trim()).filter(Boolean))]
  const linha = (a: Aula) => `• ${a.codigo} ${a.nome} (${a.ch}h) – turma ${a.turmas.map(x => turmaCurta(c, x)).join(' + ')} – ${a.moduloLivre ? 'módulo livre' : resumoHorarios(c, a.horarios) || 'horário a definir'}${moduloDe(c, a) ? ` – ${periodoDaAula(c, a, true)}` : ''}`
  const partes: string[] = []
  for (const { rotulo, aulas } of grupos.values()) {
    const varios = aulas.length > 1
    partes.push([
      `Memorando nº ____/${ano} – Coordenação do Curso de ${c.curso}`,
      '',
      `De: Coordenação do Curso de ${c.curso}${c.instituicao ? ` – ${c.instituicao}` : ''}`,
      `Para: ${rotulo}`,
      `Assunto: Solicitação de docente para ${varios ? 'componentes curriculares' : 'componente curricular'} – ${s.rotulo}`,
      '',
      'Prezados(as),',
      '',
      `Solicitamos a indicação de docente para ${varios ? 'os componentes curriculares abaixo, ofertados' : 'o componente curricular abaixo, ofertado'} ao Curso de ${c.curso} no semestre letivo ${s.rotulo}, ${varios ? 'que ainda estão' : 'que ainda está'} sem docente definido:`,
      '',
      ...aulas.map(linha),
      '',
      'Pedimos que a indicação seja informada até ____/____/______, para a inclusão no quadro de ofertas do semestre.',
      '',
      'Atenciosamente,',
      '',
      coords.length === 1 ? `${coords[0]}\nCoordenador(a) do Curso de ${c.curso}` : `Coordenação do Curso de ${c.curso}`,
    ].join('\n'))
  }
  return partes.join('\n\n────────────────────────\n\n')
}

// ---------- quadro de ofertas para o Departamento (uma linha por componente × docente, horário no padrão Sigaa) ----------
export async function gerarQuadroDepartamento(proj: Projeto, s: Semestre): Promise<Blob> {
  const c = proj.config
  const qd = c.quadroDepartamento ?? { cabecalho: `${c.instituicao.toUpperCase()}${c.unidade ? '\n' + c.unidade.toUpperCase() : ''}`, orientacoes: '' }
  const b = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
  const W = [4300, 2900, 1700, 1080, 1080, 1080, 1080, 1080, 1080] // 15380 twips (A4 paisagem, margens 0,5")
  const tc = (txt: string, i: number, o: { bold?: boolean; span?: number; vm?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType]; fill?: string; center?: boolean; size?: number } = {}) => new TableCell({
    columnSpan: o.span, verticalMerge: o.vm, verticalAlign: VerticalAlign.CENTER,
    width: { size: o.span ? W.slice(i, i + o.span).reduce((x, y) => x + y, 0) : W[i], type: WidthType.DXA },
    borders: { top: b, bottom: b, left: b, right: b },
    shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
    margins: { top: 30, bottom: 30, left: 60, right: 60 },
    children: [new Paragraph({ alignment: o.center ? AlignmentType.CENTER : undefined, children: [t(txt, { bold: o.bold, size: o.size ?? 17 })] })],
  })
  const blocos: (Paragraph | Table)[] = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [t(`QUADRO DE OFERTAS DE COMPONENTES CURRICULARES DO CURSO – SEMESTRE LETIVO ${s.rotulo}`, { bold: true, size: 20 })] }),
  ]
  const dias = c.dias.map(d => d.replace(/ª feira/i, '').trim())
  const NOMES = ['SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO', 'DOMINGO']
  // habilitações em ordem alfabética decrescente (ex.: Licenciatura antes de Bacharelado)
  for (const h of [...c.habilitacoes].sort((x, y) => y.nome.localeCompare(x.nome))) {
    const aulas = s.aulas.filter(a => habilitacaoDoComponente(c, s, a) === h.id)
    if (!aulas.length) continue
    const ordem = (a: Aula) => {
      const ing = Math.max(...a.turmas.map(x => +x.split('-')[0] || 0))
      return [-ing, a.moduloLivre ? 1 : 0, a.horarios.slice().sort()[0] ?? 'z'] as const
    }
    aulas.sort((x, y) => { const a = ordem(x), bb = ordem(y); return a[0] - bb[0] || a[1] - bb[1] || String(a[2]).localeCompare(String(bb[2])) || (modular(c) ? emOrdemDeInicio(c)(x, y) : 0) })
    const nDias = c.dias.length
    const rows: TableRow[] = [
      new TableRow({ tableHeader: true, children: [tc(`ANO-PERÍODO: ${s.rotulo}   |   CURSO: ${h.nome} em ${c.curso}   |   COORDENADOR(A): ${h.coordenador ?? ''}`, 0, { span: 3 + nDias, bold: true, fill: 'E7E6E6' })] }),
      new TableRow({ tableHeader: true, children: [
        tc('CÓDIGO / CARGA HORÁRIA / NOME DA DISCIPLINA', 0, { bold: true, vm: VerticalMergeType.RESTART, center: true, fill: 'F2F2F2' }),
        tc('NOME DO(S) PROFESSOR(ES)', 1, { bold: true, vm: VerticalMergeType.RESTART, center: true, fill: 'F2F2F2' }),
        tc('CARGA HORÁRIA DO(S) DOCENTE(S) NO COMPONENTE CURRICULAR', 2, { bold: true, vm: VerticalMergeType.RESTART, center: true, fill: 'F2F2F2', size: 15 }),
        tc('HORÁRIO DAS AULAS DO(S) DOCENTE(S) NO PERÍODO', 3, { bold: true, span: nDias, center: true, fill: 'F2F2F2' }),
      ] }),
      new TableRow({ tableHeader: true, children: [
        tc('', 0, { vm: VerticalMergeType.CONTINUE, fill: 'F2F2F2' }), tc('', 1, { vm: VerticalMergeType.CONTINUE, fill: 'F2F2F2' }), tc('', 2, { vm: VerticalMergeType.CONTINUE, fill: 'F2F2F2' }),
        ...dias.map((_, i) => tc(NOMES[i] ?? dias[i].toUpperCase(), 3 + i, { bold: true, center: true, fill: 'F2F2F2' })),
      ] }),
    ]
    for (const a of aulas) {
      const nome = `${a.codigo} ${a.nome.toUpperCase()} – ${a.ch}h${comPeriodo(proj, a, true)}`
      const docs = a.alocacao.length ? a.alocacao : [{ docente: '', ch: a.ch }]
      for (const al of docs) {
        const d = proj.docentes.find(x => x.id === al.docente)
        // com partes, cada docente vai com o horário das partes dele
        const hor = horarioSigaaPorDia(c, a, al.docente ? horariosDoDocente(a, al.docente) : a.horarios)
        const parte = al.docente ? partesDoDocente(a, al.docente) : ''
        const prof = (d ? `${d.tratamento} ${d.nome}`.trim() : 'A definir') + (parte ? ` (${parte})` : '')
        const cels = [tc(nome, 0), tc(prof, 1), tc(`${al.ch}h`, 2, { center: true })]
        if (a.moduloLivre) cels.push(tc('MÓDULO LIVRE', 3, { span: nDias, center: true, bold: true }))
        else for (let i = 0; i < nDias; i++) cels.push(tc(hor[i] ?? '', 3 + i, { center: true }))
        rows.push(new TableRow({ cantSplit: true, children: cels }))
      }
    }
    blocos.push(new Table({ rows, columnWidths: W.slice(0, 3 + nDias), width: { size: W.slice(0, 3 + nDias).reduce((x, y) => x + y, 0), type: WidthType.DXA } }))
    blocos.push(new Paragraph({ spacing: { after: 280 }, children: [] }))
  }
  const ori = qd.orientacoes.split('\n').map(x => x.trim()).filter(Boolean)
  if (ori.length) {
    blocos.push(new Paragraph({ spacing: { before: 120, after: 60 }, keepNext: true, children: [t('ORIENTAÇÕES:', { bold: true, size: 18 })] }))
    ori.forEach((o, i) => blocos.push(new Paragraph({ spacing: { after: 40 }, children: [t(`${i + 1}. ${o}`, { size: 17 })] })))
  }
  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 17 } } } },
    sections: [{
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720, header: 300, footer: 360 } } },
      footers: rodape(s),
      headers: { default: new Header({ children: qd.cabecalho.split('\n').map(l => new Paragraph({ alignment: AlignmentType.CENTER, children: [t(l.trim(), { bold: true, size: 18 })] })) }) },
      children: blocos,
    }],
  })
  return Packer.toBlob(doc)
}

export function csvCargaHoraria(proj: Projeto, s: Semestre) {
  const c = proj.config
  const esc = (x: string | number) => `"${String(x).replace(/"/g, '""')}"`
  const linhas = [['Docente', 'Vínculo', 'Situação', 'CH prevista', 'CH alocada', 'Componentes'].map(esc).join(';')]
  for (const d of proj.docentes) {
    const as = s.aulas.filter(a => a.alocacao.some(x => x.docente === d.id))
    if (!as.length && d.vinculo === 'externo') continue
    linhas.push([d.nome, d.vinculo, d.situacao, s.chPrevista?.[d.id] ?? '', chAlocada(s, d.id),
      as.map(a => `${a.codigo} ${a.nome} (${a.turmas.map(x => turmaCurta(c, x)).join('+')})${comPeriodo(proj, a, true)}`).join(' | ')].map(esc).join(';'))
  }
  return '﻿' + linhas.join('\n')
}

// ---------- distribuição da CH docente: uma linha por componente, docente mesclado ----------
const COR_STATUS: Record<StatusCH, string> = { confere: 'D7EDE0', diverge: 'FBE8C4', 'sem-prevista': 'EEEEEE', 'funcao-sem-componente': 'FBE8C4', indisponivel: 'F8D7D3' }

function tabelaCH(proj: Projeto, s: Semestre): (Paragraph | Table)[] {
  const c = proj.config
  const dist = distribuicaoCH(proj, s)
  // largura útil A4 paisagem com margens de 0,5" = 15398 twips
  const W = [2650, 3900, 1850, 650, 750, 1250, 1500, 850, 1998]
  const cab = ['Docente', 'Componente (graduação)', 'Turma', 'CH', 'Pós', 'Total ensino', 'Função', 'Prevista', 'Situação']
  const centro = [false, false, false, true, true, true, false, true, true]
  type Borda = { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string }
  const nada: Borda = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const linha: Borda = { style: BorderStyle.SINGLE, size: 4, color: '9E9E9E' }
  const fina: Borda = { style: BorderStyle.SINGLE, size: 2, color: 'D0D0D0' }
  const cx = (txt: string, i: number, o: { bold?: boolean; fill?: string; top?: Borda; bottom?: Borda; keep?: boolean } = {}) => new TableCell({
    width: { size: W[i], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
    borders: { left: linha, right: linha, top: o.top ?? linha, bottom: o.bottom ?? linha },
    margins: { top: 30, bottom: 30, left: 70, right: 70 },
    children: [new Paragraph({ keepNext: o.keep, alignment: centro[i] ? AlignmentType.CENTER : undefined, children: [t(txt, { bold: o.bold, size: 15 })] })],
  })
  const rows: TableRow[] = [new TableRow({ tableHeader: true, cantSplit: true, children: cab.map((x, i) => cx(x, i, { bold: true, fill: 'DCE6F4' })) })]
  // colunas do docente (0, 4..7) aparecem só na primeira linha do grupo; as demais ficam vazias e sem borda interna
  const doGrupo = new Set([0, 4, 5, 6, 7, 8])
  for (const l of dist.comAulas) {
    const n = l.itens.length
    const cor = COR_STATUS[l.status]
    l.itens.forEach((it, i) => {
      const prim = i === 0, ult = i === n - 1
      const vals = [`${l.docente.tratamento} ${l.docente.nome}`.trim(), `${it.aula.codigo} ${it.aula.nome}${comPeriodo(proj, it.aula)}${partesDoDocente(it.aula, l.docente.id) ? ` · ${partesDoDocente(it.aula, l.docente.id)}` : ''}`, it.aula.turmas.map(x => turmaCurta(c, x)).join(' + '), `${it.ch}h`,
        l.pos ? `${l.pos}h` : '—', `${l.total}h (${l.semanais} h/a sem.)`, l.funcao || '—', l.prevista ? `${l.prevista}h` : '—',
        rotuloStatus(l) + (l.abaixoMinimo ? ` · abaixo de ${minimoEnsino(c)}h` : '') + (l.reducao ? ' · Res. PAID art. 50 §1' : '')]
      rows.push(new TableRow({ cantSplit: true, children: vals.map((v, k) => {
        if (doGrupo.has(k)) return cx(prim ? v : '', k, { bold: k === 0 || k === 5 || (k === 8 && l.status !== 'sem-prevista'), fill: k === 8 ? (l.abaixoMinimo && l.status !== 'indisponivel' ? COR_STATUS.diverge : cor) : undefined, top: prim ? linha : nada, bottom: ult ? linha : nada, keep: !ult })
        return cx(v, k, { top: prim ? linha : fina, bottom: ult ? linha : fina, keep: !ult })
      }) }))
    })
  }
  const tot = (txt: string, i: number, bold = false) => cx(txt, i, { bold, fill: 'F2F2F2' })
  rows.push(new TableRow({ cantSplit: true, children: [tot('Total do curso', 0, true), tot('', 1), tot('', 2), tot(`${dist.totalGrad}h`, 3, true), tot(dist.totalPos ? `${dist.totalPos}h` : '—', 4),
    tot(`${dist.total}h`, 5, true), tot(`${dist.comAulas.length} docentes`, 6), tot('', 7), tot(`${dist.confere} conferem · ${dist.diverge} divergem${dist.abaixoMinimo ? ` · ${dist.abaixoMinimo} abaixo do mínimo` : ''}`, 8)] }))

  const out: (Paragraph | Table)[] = [
    new Paragraph({ children: [t('DISTRIBUIÇÃO DA CARGA HORÁRIA DOCENTE', { bold: true, size: 18 })], spacing: { before: 240, after: 80 }, keepNext: true, pageBreakBefore: true }),
    new Table({ rows, columnWidths: W, width: { size: W.reduce((a, b) => a + b, 0), type: WidthType.DXA } }),
  ]
  if (dist.semAlocacao.length) {
    out.push(new Paragraph({ spacing: { before: 160 }, children: [t(`Sem ensino em ${s.rotulo}: `, { bold: true }),
      t(dist.semAlocacao.map(l => `${l.docente.nome}${l.funcao ? ` (${l.funcao} – função sem componente)` : ''}`).join('; ') + '.')] }))
  }
  if (dist.indisponiveis.length) {
    out.push(new Paragraph({ spacing: { before: 120 }, children: [t('Afastados e dispensados: ', { bold: true }),
      t(dist.indisponiveis.map(l => `${l.docente.nome} – ${l.docente.situacao === 'afastado' ? 'afastamento' : 'dispensado'}${l.docente.obs ? ` (${l.docente.obs})` : ''}${l.itens.length ? ` – ATENÇÃO: alocado(a) em ${l.itens.map(i => i.aula.codigo).join(', ')}` : ''}`).join('; ') + '.')] }))
  }
  return out
}


/** Horário de um docente (do curso ou de outro colegiado) no semestre, para enviar a ele. */
export async function gerarHorarioDocente(proj: Projeto, s: Semestre, docenteId: string): Promise<Blob> {
  const c = proj.config
  const d = proj.docentes.find(x => x.id === docenteId)!
  const nome = `${d.tratamento} ${d.nome}`.trim()
  const LARG = 16838 - 1440 // A4 paisagem, menos as margens (dxa)
  const itens = s.aulas.filter(a => a.alocacao.some(x => x.docente === d.id))
    .map(a => ({ aula: doDocente(a, d.id), ch: a.alocacao.filter(x => x.docente === d.id).reduce((t2, x) => t2 + (+x.ch || 0), 0) }))
    .sort((a, b) => (modular(c) ? emOrdemDeInicio(c)(a.aula, b.aula) : a.aula.codigo.localeCompare(b.aula.codigo)))
  const naGrade = itens.map(i => i.aula).filter(a => !a.moduloLivre && a.horarios.length)
  const graduacao = itens.reduce((t2, i) => t2 + i.ch, 0)
  const externo = d.vinculo === 'externo'
  const pos = s.chPos?.[d.id] ?? 0
  const prevista = s.chPrevista?.[d.id] ?? 0
  const dxa = (w: number) => ({ size: w, type: WidthType.DXA })
  const celD = (children: Paragraph[], w: number, fill?: string, span?: number, vmerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType]) => new TableCell({
    children, width: dxa(w), columnSpan: span, verticalMerge: vmerge, borders: bordas, verticalAlign: VerticalAlign.CENTER,
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined, margins: { top: 30, bottom: 30, left: 60, right: 60 },
  })

  const blocos: (Paragraph | Table)[] = [
    p([t(`HORÁRIO DO DOCENTE · ${s.rotulo}`, { bold: true, size: 22 })], { align: AlignmentType.CENTER, after: 60 }),
    p([t(nome, { bold: true, size: 20 })], { align: AlignmentType.CENTER, after: 40 }),
    p([t(`${externo ? 'Docente de outro colegiado' : 'Docente do curso'} · Colegiado de ${c.curso}`, { size: 16, color: '555555' })], { align: AlignmentType.CENTER, after: 160 }),
  ]

  // resumo de carga horária
  const resumo: [string, string][] = externo
    ? [['CH neste curso', `${graduacao}h`], ['Aulas na grade', `${aulasNaSemana(c, naGrade)} h/a por semana`]]
    : [['Graduação', `${graduacao}h`], ['Pós-graduação', pos ? `${pos}h` : '—'], ['Total de ensino', `${graduacao + pos}h`], ['Prevista (PAID)', prevista ? `${prevista}h` : '—'], ['Aulas na grade', `${aulasNaSemana(c, naGrade)} h/a por semana`]]
  const wR = Math.floor(LARG / resumo.length)
  blocos.push(new Table({ width: dxa(wR * resumo.length), columnWidths: resumo.map(() => wR), rows: [
    new TableRow({ children: resumo.map(([k]) => celD([p([t(k, { bold: true, size: 15 })], { align: AlignmentType.CENTER })], wR, 'E3EEF9')) }),
    new TableRow({ children: resumo.map(([, v]) => celD([p([t(v, { size: 18 })], { align: AlignmentType.CENTER })], wR)) }),
  ] }), p('', { after: 160 }))

  // componentes
  const colsC = [1700, 5200, 3000, 900, LARG - 1700 - 5200 - 3000 - 900]
  blocos.push(p([t('COMPONENTES CURRICULARES', { bold: true, size: 18 })], { after: 60 }))
  blocos.push(new Table({ width: dxa(LARG), columnWidths: colsC, rows: [
    new TableRow({ tableHeader: true, children: ['CÓDIGO', 'COMPONENTE', 'TURMAS', 'CH', 'HORÁRIO'].map((x, i) => celD([p([t(x, { bold: true })])], colsC[i], 'E3EEF9')) }),
    ...itens.map(({ aula: a, ch }) => new TableRow({ cantSplit: true, children: [
      a.codigo, a.nome + (a.alocacao.length > 1 ? ` (com ${a.alocacao.filter(x => x.docente !== d.id).map(x => nomeDocente(proj.docentes.find(y => y.id === x.docente))).join(', ')})` : ''),
      a.turmas.map(x => turmaCurta(c, x)).join(' + '), `${ch}h`, a.moduloLivre ? 'Módulo livre' : (resumoHorarios(c, a.horarios) || 'Sem horário') + comPeriodo(proj, a, true),
    ].map((x, i) => celD([p(x)], colsC[i])) })),
  ] }), p('', { after: 160 }))

  // quadro da semana
  const usados = c.turnos.filter(tn => naGrade.some(a => a.horarios.some(h => tn.slots.some(sl => h.endsWith('-' + sl.id)))))
  if (usados.length) {
    const wH = 1100
    const wD = Math.floor((LARG - wH) / c.dias.length)
    const cols = [wH, ...c.dias.map(() => wD)]
    const rows: TableRow[] = [new TableRow({ tableHeader: true, children: [celD([p([t('HORÁRIO', { bold: true, color: 'FFFFFF' })], { align: AlignmentType.CENTER })], wH, '0B3D84'),
      ...c.dias.map(x => celD([p([t(x.toUpperCase(), { bold: true, color: 'FFFFFF' })], { align: AlignmentType.CENTER })], wD, '0B3D84'))] })]
    for (const tn of usados) {
      if (usados.length > 1 || tn.id === 'N') rows.push(new TableRow({ children: [celD([p([t(`TURNO DA ${tn.nome.toUpperCase()}`, { bold: true, size: 14 })], { align: AlignmentType.CENTER })], wH + wD * c.dias.length, 'E3EEF9', c.dias.length + 1)] }))
      const grade = tn.slots.map(sl => c.dias.map((_, di) => naGrade.filter(a => a.horarios.includes(`${di}-${sl.id}`))))
      tn.slots.forEach((sl, i) => rows.push(new TableRow({ cantSplit: true, children: [
        celD([p([t(`${sl.inicio}–${sl.fim}`, { bold: true, size: 14 })], { align: AlignmentType.CENTER })], wH, 'F2F6FB'),
        ...c.dias.map((_, di) => {
          const as = grade[i][di]
          const key = as.map(a => a.id).join('+')
          const prev = i > 0 ? grade[i - 1][di].map(a => a.id).join('+') : null
          const next = i < tn.slots.length - 1 ? grade[i + 1][di].map(a => a.id).join('+') : null
          const vm = key && key === prev ? VerticalMergeType.CONTINUE : key && key === next ? VerticalMergeType.RESTART : undefined
          if (vm === VerticalMergeType.CONTINUE) return celD([p('')], wD, celulaEmChoque(proj, as) ? 'FBE3E0' : 'EAF3FC', undefined, vm)
          return celD(as.length ? as.map(a => p([t(`${a.codigo} ${a.nome}`, { bold: true, size: 15, color: celulaEmChoque(proj, as) ? 'B42318' : undefined }), t(` · ${a.turmas.map(x => turmaCurta(c, x)).join(' + ')}${comPeriodo(proj, a)}`, { size: 14, color: '555555' })], { align: AlignmentType.CENTER })) : [p('')],
            wD, celulaEmChoque(proj, as) ? 'FBE3E0' : as.length ? 'EAF3FC' : undefined, undefined, vm)
        }),
      ] })))
    }
    blocos.push(p([t('QUADRO DA SEMANA', { bold: true, size: 18 })], { after: 60 }))
    blocos.push(new Table({ width: dxa(LARG), columnWidths: cols, rows }))
  }

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 16 } } } },
    sections: [{
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720, header: 360, footer: 360 } } },
      footers: rodape(s),
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        t(c.instituicao.toUpperCase(), { bold: true, size: 17, color: '777777' }),
        ...(c.unidade ? [t('   |   ', { size: 17, color: 'AAAAAA' }), t(c.unidade.toUpperCase(), { size: 17, color: '777777' })] : []),
      ] })] }) },
      children: blocos,
    }],
  })
  return Packer.toBlob(doc)
}
