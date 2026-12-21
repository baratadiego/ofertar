// Documentos em PDF, gerados no navegador com o mesmo conteúdo dos documentos Word (exportar.ts).
import { jsPDF } from 'jspdf'
import { autoTable, type CellDef, type RowInput } from 'jspdf-autotable'
import type { Aula, Projeto, Semestre } from './types'
import {
  componentesDeOutrosColegiados, corTurma, distribuicaoCH, habil, habilitacaoDoComponente, horarioSigaaPorDia,
  minimoEnsino, nomeDocente, periodoDaTurma, resumoHorarios, rotuloStatus, turmaCurta, type StatusCH,
} from './model'
import { CAB_MODULOS, celulaEmChoque, comPeriodo, doDocente, linhasModulos, naOrdem, textoAula, textoCelula } from './exportar'
import { chaveNaCelula, horariosDoDocente, partesDoDocente } from './partes'
import { aulasNaSemana, emOrdemDeInicio, modular, ordemTurmas, rotuloIngresso } from './modular'
import { version as VERSAO } from '../../package.json'

type Doc = jsPDF & { lastAutoTable?: { finalY: number } }
const MARGEM = 12.7 // 0,5" como nos documentos Word
const AZUL = '#0B3D84'
const CINZA = '#F2F2F2'
const CAB_TABELA = '#DCE6F4'

function novo(): Doc {
  const d = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as Doc
  d.setFont('helvetica', 'normal')
  return d
}
const largura = (d: Doc) => d.internal.pageSize.getWidth() - 2 * MARGEM
const yFinal = (d: Doc) => d.lastAutoTable?.finalY ?? MARGEM

/** Cabeçalho e rodapé em todas as páginas, desenhados ao final (para saber o total de páginas). */
function cabecalhoERodape(d: Doc, s: Semestre, cabecalho: string[], negritoTodas = false) {
  const n = d.getNumberOfPages()
  const agora = new Date()
  const data = agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const w = d.internal.pageSize.getWidth(), h = d.internal.pageSize.getHeight()
  for (let i = 1; i <= n; i++) {
    d.setPage(i)
    d.setTextColor(negritoTodas ? 0 : 120)
    cabecalho.forEach((l, k) => {
      d.setFont('helvetica', negritoTodas || k === 0 ? 'bold' : 'normal'); d.setFontSize(negritoTodas ? 8.5 : 8)
      d.text(l, w / 2, 7 + k * 3.6, { align: 'center' })
    })
    d.setFont('helvetica', 'normal'); d.setFontSize(7); d.setTextColor(140)
    d.text(`Gerado pelo Ofertar ${VERSAO} em ${data} · Oferta ${s.rotulo} · Página ${i} de ${n}`, w / 2, h - 5, { align: 'center' })
  }
  d.setTextColor(0)
}
const topo = (linhasCab: number) => 8 + linhasCab * 3.6 + 2

function titulo(d: Doc, texto: string, y: number, o: { tam?: number; centro?: boolean; cor?: number } = {}) {
  d.setFont('helvetica', 'bold'); d.setFontSize(o.tam ?? 10); d.setTextColor(o.cor ?? 0)
  d.text(texto, o.centro ? d.internal.pageSize.getWidth() / 2 : MARGEM, y, o.centro ? { align: 'center' } : undefined)
  d.setFont('helvetica', 'normal'); d.setTextColor(0)
  return y + (o.tam ?? 10) * 0.45
}
/** Garante espaço antes de um bloco; se não couber, começa nova página. */
function espaco(d: Doc, y: number, precisa: number, inicio: number) {
  if (y + precisa > d.internal.pageSize.getHeight() - 14) { d.addPage(); return inicio }
  return y
}

const estiloBase = { font: 'helvetica', fontSize: 7.5, cellPadding: 1.2, lineColor: [128, 128, 128] as [number, number, number], lineWidth: 0.15, textColor: 20, valign: 'middle' as const, overflow: 'linebreak' as const }

// ---------------------------------------------------------------- grade de uma turma ou de um docente
function linhasDaGrade(proj: Projeto, aulas: Aula[], texto: (a: Aula, cel: string) => string, corHora: string, separador: string) {
  const c = proj.config
  const usados = c.turnos.filter(tn => aulas.some(a => a.horarios.some(h => tn.slots.some(sl => h.endsWith('-' + sl.id)))))
  const corpo: RowInput[] = []
  for (const tn of usados) {
    if (usados.length > 1 || tn.id === 'N') corpo.push([{ content: `TURNO DA ${tn.nome.toUpperCase()}`, colSpan: c.dias.length + 1, styles: { halign: 'center', fontStyle: 'bold', fillColor: separador, fontSize: 6.5 } }])
    const grade = tn.slots.map(sl => c.dias.map((_, d) => aulas.filter(a => a.horarios.includes(`${d}-${sl.id}`))))
    const coberto = tn.slots.map(() => c.dias.map(() => false))
    tn.slots.forEach((sl, i) => {
      const linha: CellDef[] = [{ content: `${sl.inicio}\n${sl.fim}`, styles: { halign: 'center', fontStyle: 'bold', fillColor: corHora, fontSize: 7 } }]
      c.dias.forEach((_, d) => {
        if (coberto[i][d]) return
        const as = grade[i][d]
        const ch = (j: number) => grade[j][d].map(a => chaveNaCelula(a, `${d}-${tn.slots[j].id}`)).join('+')
        const chave = ch(i)
        let n = 1
        while (chave && i + n < tn.slots.length && ch(i + n) === chave) { coberto[i + n][d] = true; n++ }
        linha.push({ content: as.map(a => texto(a, `${d}-${sl.id}`)).join('\n'), rowSpan: n, styles: { halign: 'center', textColor: celulaEmChoque(proj, as) ? [180, 35, 24] : 20, fillColor: celulaEmChoque(proj, as) ? '#FBE3E0' : as.length ? '#FFFFFF' : false } })
      })
      corpo.push(linha)
    })
  }
  return corpo
}

function tabelaGrade(d: Doc, proj: Projeto, y: number, titulo: CellDef | null, aulas: Aula[], texto: (a: Aula, cel: string) => string, cor: { forte: string; clara: string }) {
  const c = proj.config
  const wHora = 16
  const wDia = (largura(d) - wHora) / c.dias.length
  const head: RowInput[] = []
  if (titulo) head.push([{ ...titulo, colSpan: c.dias.length + 1 }])
  head.push([{ content: 'HORÁRIO', styles: { fillColor: cor.forte, textColor: 255 } }, ...c.dias.map(x => ({ content: x.toUpperCase(), styles: { fillColor: cor.forte, textColor: 255 } }))])
  autoTable(d, {
    startY: y, margin: { left: MARGEM, right: MARGEM, top: topo(1) }, theme: 'grid',
    styles: estiloBase, headStyles: { fontStyle: 'bold', halign: 'center', lineColor: [128, 128, 128], lineWidth: 0.15 },
    columnStyles: Object.fromEntries([[0, { cellWidth: wHora }], ...c.dias.map((_, i) => [i + 1, { cellWidth: wDia }])]),
    head, body: linhasDaGrade(proj, aulas, texto, cor.clara, cor.clara), rowPageBreak: 'avoid',
  })
  return yFinal(d)
}

// ---------------------------------------------------------------- oferta para discentes / docentes
export function gerarPdf(proj: Projeto, s: Semestre, tipo: 'discente' | 'docente'): Blob {
  const c = proj.config
  const d = novo()
  const cab = [[c.instituicao, c.unidade, `OFERTA DE DISCIPLINAS ${s.rotulo}`].filter(Boolean).map(x => x!.toUpperCase()).join('   |   ')]
  let y = topo(cab.length) + 2
  d.setFontSize(9); d.text(`Colegiado de ${c.curso} · Oferta de componentes curriculares ${s.rotulo}`, d.internal.pageSize.getWidth() / 2, y, { align: 'center' })
  d.setFontSize(8); d.setTextColor(85); d.text(`${tipo === 'discente' ? 'Versão para discentes' : 'Versão para docentes'}   ·   gerado em ${new Date().toLocaleDateString('pt-BR')}`, d.internal.pageSize.getWidth() / 2, y + 4, { align: 'center' })
  d.setTextColor(0)
  y += 9
  const turmas = [...s.turmas].sort(ordemTurmas)
  for (const tu of turmas) {
    const aulas = naOrdem(proj, s.aulas.filter(a => a.turmas.includes(tu.id) && !a.moduloLivre))
    const livres = s.aulas.filter(a => a.moduloLivre && a.turmas.includes(tu.id))
    if (!aulas.length && !livres.length && !tu.nota) continue
    const h = habil(c, tu.habilitacao)
    const cor = corTurma(c, tu)
    const tit = `${c.curso.toUpperCase()}   TURMA ${rotuloIngresso(c, tu)} ${h.nome.toUpperCase()}   ${periodoDaTurma(s, tu)}º SEM. ${s.rotulo}`
    const mods = linhasModulos(proj, s, tu.id)
    // com a tabela de módulos, cada turma ocupa uma página: assim a grade não se separa das datas
    if (mods.length && tu !== turmas[0]) { d.addPage(); y = topo(1) } else y = espaco(d, y, 40, topo(1))
    if (aulas.length) y = tabelaGrade(d, proj, y, { content: tit, styles: { fillColor: cor.clara, fontStyle: 'bold', fontSize: 9, halign: 'center', textColor: 20 } }, aulas, (a, cel) => textoCelula(proj, a, cel), cor)
    else y = titulo(d, tit, y + 4, { tam: 9 })
    if (mods.length) {
      y = espaco(d, y + 5, 10 + mods.length * 6, topo(1))
      y = tabelaSimples(d, titulo(d, 'MÓDULOS DO SEMESTRE', y, { tam: 8 }) - 2, CAB_MODULOS, mods, [0.32, 0.06, 0.19, 0.1, 0.33])
    }
    d.setFontSize(8)
    for (const a of livres) { y = espaco(d, y + 4, 5, topo(1)); d.setFont('helvetica', 'bold'); d.text('Módulo livre: ', MARGEM, y); d.setFont('helvetica', 'normal'); d.text(textoAula(proj, a), MARGEM + 20, y) }
    if (tu.nota) { y = espaco(d, y + 4, 5, topo(1)); d.setFont('helvetica', 'italic'); d.text(d.splitTextToSize(tu.nota, largura(d)), MARGEM, y); d.setFont('helvetica', 'normal') }
    y += 7
  }

  if (tipo === 'docente') {
    d.addPage(); y = topo(1)
    y = tabelaCHPdf(d, proj, s, y)
    const indef = s.aulas.filter(a => a.alocacao.length === 0)
    y = espaco(d, y + 6, 20, topo(1))
    y = titulo(d, 'COMPONENTES CURRICULARES COM DOCENTE A DEFINIR', y, { tam: 9 })
    y = tabelaSimples(d, y, ['TURMA', 'COMPONENTE CURRICULAR', 'COLEGIADO RESPONSÁVEL'], indef.map(a => [a.turmas.map(x => turmaCurta(c, x)).join(' + '), `${a.codigo} ${a.nome} ${a.ch}h${comPeriodo(proj, a, true)}`, a.colegiado]), [0.22, 0.5, 0.28])
    const ext = componentesDeOutrosColegiados(proj, s)
    y = espaco(d, y + 6, 20, topo(1))
    y = titulo(d, 'DOCENTES EXTERNOS', y, { tam: 9 })
    tabelaSimples(d, y, ['COMPONENTE / TURMA', 'DOCENTE', 'COLEGIADO'], ext.map(a => [`${a.codigo} ${a.nome} ${a.ch}h – ${a.turmas.map(x => turmaCurta(c, x)).join(' + ')}${comPeriodo(proj, a, true)}`, a.alocacao.map(x => nomeDocente(proj.docentes.find(dd => dd.id === x.docente))).join(', ') || 'A definir', a.colegiado]), [0.5, 0.25, 0.25])
  }
  cabecalhoERodape(d, s, cab)
  return d.output('blob')
}

function tabelaSimples(d: Doc, y: number, cab: string[], linhas: string[][], prop: number[]) {
  if (!linhas.length) { d.setFontSize(8); d.text('Nenhum.', MARGEM, y + 3); return y + 5 }
  autoTable(d, {
    startY: y, margin: { left: MARGEM, right: MARGEM, top: topo(1) }, theme: 'grid', styles: estiloBase,
    headStyles: { fillColor: CAB_TABELA, textColor: 20, fontStyle: 'bold' },
    columnStyles: Object.fromEntries(prop.map((p, i) => [i, { cellWidth: p * largura(d) }])),
    head: [cab], body: linhas,
  })
  return yFinal(d)
}

const COR_STATUS: Record<StatusCH, string> = { confere: '#D7EDE0', diverge: '#FBE8C4', 'sem-prevista': '#EEEEEE', 'funcao-sem-componente': '#FBE8C4', indisponivel: '#F8D7D3' }

function tabelaCHPdf(d: Doc, proj: Projeto, s: Semestre, y: number) {
  const c = proj.config
  const dist = distribuicaoCH(proj, s)
  y = titulo(d, 'DISTRIBUIÇÃO DA CARGA HORÁRIA DOCENTE', y + 2, { tam: 9 })
  const prop = [0.17, 0.25, 0.12, 0.045, 0.05, 0.085, 0.095, 0.055, 0.13]
  const corpo: RowInput[] = []
  for (const l of dist.comAulas) {
    const n = l.itens.length
    const status = rotuloStatus(l) + (l.abaixoMinimo ? ` · abaixo de ${minimoEnsino(c)}h` : '') + (l.reducao ? ' · Res. PAID art. 50 §1' : '')
    const fill = l.abaixoMinimo && l.status !== 'indisponivel' ? COR_STATUS.diverge : COR_STATUS[l.status]
    l.itens.forEach((it, i) => {
      const linha: CellDef[] = []
      if (i === 0) linha.push({ content: `${l.docente.tratamento} ${l.docente.nome}`.trim(), rowSpan: n, styles: { fontStyle: 'bold' } })
      linha.push({ content: `${it.aula.codigo} ${it.aula.nome}${comPeriodo(proj, it.aula)}${partesDoDocente(it.aula, l.docente.id) ? ` · ${partesDoDocente(it.aula, l.docente.id)}` : ''}` }, { content: it.aula.turmas.map(x => turmaCurta(c, x)).join(' + ') }, { content: `${it.ch}h`, styles: { halign: 'center' } })
      if (i === 0) linha.push(
        { content: l.pos ? `${l.pos}h` : '—', rowSpan: n, styles: { halign: 'center' } },
        { content: `${l.total}h (${l.semanais} h/a sem.)`, rowSpan: n, styles: { halign: 'center', fontStyle: 'bold' } },
        { content: l.funcao || '—', rowSpan: n },
        { content: l.prevista ? `${l.prevista}h` : '—', rowSpan: n, styles: { halign: 'center' } },
        { content: status, rowSpan: n, styles: { halign: 'center', fillColor: fill, fontStyle: l.status !== 'sem-prevista' ? 'bold' : 'normal' } },
      )
      corpo.push(linha)
    })
  }
  const tot = (content: string, bold = false): CellDef => ({ content, styles: { fillColor: CINZA, fontStyle: bold ? 'bold' : 'normal', halign: 'center' } })
  corpo.push([{ ...tot('Total do curso', true), styles: { fillColor: CINZA, fontStyle: 'bold' } }, tot(''), tot(''), tot(`${dist.totalGrad}h`, true), tot(dist.totalPos ? `${dist.totalPos}h` : '—'), tot(`${dist.total}h`, true), tot(`${dist.comAulas.length} docentes`), tot(''),
    tot(`${dist.confere} conferem · ${dist.diverge} divergem${dist.abaixoMinimo ? ` · ${dist.abaixoMinimo} abaixo do mínimo` : ''}`)])
  autoTable(d, {
    startY: y, margin: { left: MARGEM, right: MARGEM, top: topo(1) }, theme: 'grid', styles: estiloBase, rowPageBreak: 'avoid',
    headStyles: { fillColor: CAB_TABELA, textColor: 20, fontStyle: 'bold' },
    columnStyles: Object.fromEntries(prop.map((p, i) => [i, { cellWidth: p * largura(d) }])),
    head: [['Docente', 'Componente (graduação)', 'Turma', 'CH', 'Pós', 'Total ensino', 'Função', 'Prevista', 'Situação']], body: corpo,
  })
  y = yFinal(d)
  d.setFontSize(8)
  const nota = (rot: string, txt: string) => {
    y = espaco(d, y + 5, 8, topo(1))
    d.setFont('helvetica', 'bold'); d.text(rot, MARGEM, y)
    const recuo = d.getTextWidth(rot)
    d.setFont('helvetica', 'normal')
    // primeira linha começa depois do rótulo; as demais ocupam a largura toda
    const [primeira, ...resto] = d.splitTextToSize(txt, largura(d) - recuo) as string[]
    d.text(primeira ?? '', MARGEM + recuo, y)
    const demais = resto.length ? d.splitTextToSize(resto.join(' '), largura(d)) as string[] : []
    if (demais.length) d.text(demais, MARGEM, y + 3.4)
    y += demais.length * 3.4
  }
  if (dist.semAlocacao.length) nota(`Sem ensino em ${s.rotulo}: `, dist.semAlocacao.map(l => `${l.docente.nome}${l.funcao ? ` (${l.funcao} – função sem componente)` : ''}`).join('; ') + '.')
  if (dist.indisponiveis.length) nota('Afastados e dispensados: ', dist.indisponiveis.map(l => `${l.docente.nome} – ${l.docente.situacao === 'afastado' ? 'afastamento' : 'dispensado'}${l.docente.obs ? ` (${l.docente.obs})` : ''}${l.itens.length ? ` – ATENÇÃO: alocado(a) em ${l.itens.map(i => i.aula.codigo).join(', ')}` : ''}`).join('; ') + '.')
  return y
}

// ---------------------------------------------------------------- quadro do Departamento
export function gerarQuadroDepartamentoPdf(proj: Projeto, s: Semestre): Blob {
  const c = proj.config
  const qd = c.quadroDepartamento ?? { cabecalho: `${c.instituicao.toUpperCase()}${c.unidade ? '\n' + c.unidade.toUpperCase() : ''}`, orientacoes: '' }
  const cab = qd.cabecalho.split('\n').map(x => x.trim()).filter(Boolean)
  const d = novo()
  const inicio = topo(cab.length)
  let y = titulo(d, `QUADRO DE OFERTAS DE COMPONENTES CURRICULARES DO CURSO – SEMESTRE LETIVO ${s.rotulo}`, inicio + 3, { tam: 10, centro: true }) + 2
  const NOMES = ['SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO', 'DOMINGO']
  const nDias = c.dias.length
  const W = largura(d)
  const fixas = [0.28 * W, 0.19 * W, 0.11 * W]
  const wDia = (W - fixas.reduce((a, b) => a + b, 0)) / nDias
  for (const h of [...c.habilitacoes].sort((x, z) => z.nome.localeCompare(x.nome))) {
    const aulas = s.aulas.filter(a => habilitacaoDoComponente(c, s, a) === h.id)
    if (!aulas.length) continue
    const ordem = (a: Aula) => [-Math.max(...a.turmas.map(x => +x.split('-')[0] || 0)), a.moduloLivre ? 1 : 0, a.horarios.slice().sort()[0] ?? 'z'] as const
    aulas.sort((x, z) => { const a = ordem(x), b = ordem(z); return a[0] - b[0] || a[1] - b[1] || String(a[2]).localeCompare(String(b[2])) || (modular(c) ? emOrdemDeInicio(c)(x, z) : 0) })
    const corpo: RowInput[] = []
    for (const a of aulas) {
      const docs = a.alocacao.length ? a.alocacao : [{ docente: '', ch: a.ch }]
      for (const al of docs) {
        const dc = proj.docentes.find(x => x.id === al.docente)
        const hor = horarioSigaaPorDia(c, a, al.docente ? horariosDoDocente(a, al.docente) : a.horarios)
        const parte = al.docente ? partesDoDocente(a, al.docente) : ''
        const linha: CellDef[] = [{ content: `${a.codigo} ${a.nome.toUpperCase()} – ${a.ch}h${comPeriodo(proj, a, true)}` }, { content: (dc ? `${dc.tratamento} ${dc.nome}`.trim() : 'A definir') + (parte ? ` (${parte})` : '') }, { content: `${al.ch}h`, styles: { halign: 'center' } }]
        if (a.moduloLivre) linha.push({ content: 'MÓDULO LIVRE', colSpan: nDias, styles: { halign: 'center', fontStyle: 'bold' } })
        else for (let i = 0; i < nDias; i++) linha.push({ content: hor[i] ?? '', styles: { halign: 'center' } })
        corpo.push(linha)
      }
    }
    const cinza = { fillColor: CINZA, textColor: 0, fontStyle: 'bold' as const, halign: 'center' as const }
    y = espaco(d, y, 30, inicio)
    autoTable(d, {
      startY: y, margin: { left: MARGEM, right: MARGEM, top: inicio }, theme: 'grid', rowPageBreak: 'avoid',
      styles: { ...estiloBase, lineColor: 0, fontSize: 7.5 },
      columnStyles: Object.fromEntries([...fixas.map((w, i) => [i, { cellWidth: w }]), ...Array.from({ length: nDias }, (_, i) => [3 + i, { cellWidth: wDia }])]),
      head: [
        [{ content: `ANO-PERÍODO: ${s.rotulo}   |   CURSO: ${h.nome} em ${c.curso}   |   COORDENADOR(A): ${h.coordenador ?? ''}`, colSpan: 3 + nDias, styles: { fillColor: '#E7E6E6', textColor: 0, fontStyle: 'bold', halign: 'left' } }],
        [{ content: 'CÓDIGO / CARGA HORÁRIA / NOME DA DISCIPLINA', rowSpan: 2, styles: cinza }, { content: 'NOME DO(S) PROFESSOR(ES)', rowSpan: 2, styles: cinza },
          { content: 'CARGA HORÁRIA DO(S) DOCENTE(S) NO COMPONENTE CURRICULAR', rowSpan: 2, styles: { ...cinza, fontSize: 6.5 } }, { content: 'HORÁRIO DAS AULAS DO(S) DOCENTE(S) NO PERÍODO', colSpan: nDias, styles: cinza }],
        c.dias.map((x, i) => ({ content: NOMES[i] ?? x.toUpperCase(), styles: cinza })),
      ],
      body: corpo,
    })
    y = yFinal(d) + 6
  }
  const ori = qd.orientacoes.split('\n').map(x => x.trim()).filter(Boolean)
  if (ori.length) {
    y = espaco(d, y, 10 + ori.length * 4, inicio)
    y = titulo(d, 'ORIENTAÇÕES:', y, { tam: 9 })
    d.setFontSize(8)
    ori.forEach((o, i) => { const l = d.splitTextToSize(`${i + 1}. ${o}`, largura(d)); y = espaco(d, y + 1, l.length * 3.5, inicio); d.text(l, MARGEM, y + 2); y += l.length * 3.5 })
  }
  cabecalhoERodape(d, s, cab, true)
  return d.output('blob')
}

// ---------------------------------------------------------------- horário do docente
export function gerarHorarioDocentePdf(proj: Projeto, s: Semestre, docenteId: string): Blob {
  const c = proj.config
  const dc = proj.docentes.find(x => x.id === docenteId)!
  const nome = `${dc.tratamento} ${dc.nome}`.trim()
  const itens = s.aulas.filter(a => a.alocacao.some(x => x.docente === dc.id))
    .map(a => ({ aula: doDocente(a, dc.id), ch: a.alocacao.filter(x => x.docente === dc.id).reduce((t, x) => t + (+x.ch || 0), 0) }))
    .sort((a, b) => (modular(c) ? emOrdemDeInicio(c)(a.aula, b.aula) : a.aula.codigo.localeCompare(b.aula.codigo)))
  const naGrade = itens.map(i => i.aula).filter(a => !a.moduloLivre && a.horarios.length)
  const graduacao = itens.reduce((t, i) => t + i.ch, 0)
  const externo = dc.vinculo === 'externo'
  const pos = s.chPos?.[dc.id] ?? 0
  const prevista = s.chPrevista?.[dc.id] ?? 0
  const semanais = aulasNaSemana(c, naGrade)
  const d = novo()
  const cab = [[c.instituicao, c.unidade].filter(Boolean).map(x => x!.toUpperCase()).join('   |   ')]
  let y = topo(1) + 3
  y = titulo(d, `HORÁRIO DO DOCENTE · ${s.rotulo}`, y, { tam: 11, centro: true })
  y = titulo(d, nome, y + 1, { tam: 10, centro: true })
  d.setFontSize(8); d.setTextColor(85); d.text(`${externo ? 'Docente de outro colegiado' : 'Docente do curso'} · Colegiado de ${c.curso}`, d.internal.pageSize.getWidth() / 2, y + 1, { align: 'center' }); d.setTextColor(0)
  y += 5
  const resumo: [string, string][] = externo
    ? [['CH neste curso', `${graduacao}h`], ['Aulas na grade', `${semanais} h/a por semana`]]
    : [['Graduação', `${graduacao}h`], ['Pós-graduação', pos ? `${pos}h` : '—'], ['Total de ensino', `${graduacao + pos}h`], ['Prevista (PAID)', prevista ? `${prevista}h` : '—'], ['Aulas na grade', `${semanais} h/a por semana`]]
  autoTable(d, {
    startY: y, margin: { left: MARGEM, right: MARGEM, top: topo(1) }, theme: 'grid', styles: { ...estiloBase, halign: 'center', fontSize: 8.5 },
    headStyles: { fillColor: '#E3EEF9', textColor: 20, fontStyle: 'bold', fontSize: 7.5 }, head: [resumo.map(r => r[0])], body: [resumo.map(r => r[1])],
  })
  y = titulo(d, 'COMPONENTES CURRICULARES', yFinal(d) + 7, { tam: 9 })
  y = tabelaSimples(d, y, ['CÓDIGO', 'COMPONENTE', 'TURMAS', 'CH', 'HORÁRIO'], itens.map(({ aula: a, ch }) => [
    a.codigo, a.nome + (a.alocacao.length > 1 ? ` (com ${a.alocacao.filter(x => x.docente !== dc.id).map(x => nomeDocente(proj.docentes.find(z => z.id === x.docente))).join(', ')})` : ''),
    a.turmas.map(x => turmaCurta(c, x)).join(' + '), `${ch}h`, a.moduloLivre ? 'Módulo livre' : (resumoHorarios(c, a.horarios) || 'Sem horário') + comPeriodo(proj, a, true),
  ]), [0.11, 0.34, 0.2, 0.06, 0.29])
  if (naGrade.length) {
    y = espaco(d, y + 7, 45, topo(1))
    y = titulo(d, 'QUADRO DA SEMANA', y, { tam: 9 })
    tabelaGrade(d, proj, y, null, naGrade, a => `${a.codigo} ${a.nome} · ${a.turmas.map(x => turmaCurta(c, x)).join(' + ')}${comPeriodo(proj, a)}`, { forte: AZUL, clara: '#F2F6FB' })
  }
  cabecalhoERodape(d, s, cab)
  return d.output('blob')
}
