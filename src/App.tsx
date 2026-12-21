import marca from './assets/marca.svg'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Aula, Docente, OpcoesAviso, Projeto, Semestre } from './lib/types'
import { validar } from './lib/model'
import { abrirArquivo, arquivoAtual, carregarLocal, limparLocal, salvarArquivo, salvarLocal } from './lib/storage'
import { GradeView, type Preset } from './components/Grade'
import { Editor } from './components/Editor'
import { DocentesView, ExportarView, MatrizView, PendenciasView, VersoesView } from './components/Views'
import { ConfigView } from './components/Config'
import { Assistente } from './components/Assistente'
import exemplo from './data/exemplo.json'
import { Inicio } from './components/Inicio'
import { BoasVindas, type ResumoAbertura } from './components/Abertura'
import { Icone } from './components/Icones'
import { migrar, periodoDaTurma, rotuloTurma } from './lib/model'
import { ordemTurmas } from './lib/modular'
import { sincronizar } from './lib/partes'
import exemploMedicina from './data/exemplo-medicina.json'

type Aba = 'inicio' | 'grade' | 'docentes' | 'matriz' | 'pendencias' | 'versoes' | 'exportar' | 'config'
const ABAS: { id: Aba; nome: string; curto: string; grupo: 'oferta' | 'conferencia' | 'projeto'; desc: string; principal?: boolean }[] = [
  { id: 'inicio', nome: 'Início', curto: 'Início', principal: true, grupo: 'oferta', desc: 'Resumo do semestre e o que precisa de atenção.' },
  { id: 'grade', nome: 'Grade', curto: 'Grade', principal: true, grupo: 'oferta', desc: 'Escolha um componente à direita e clique nas células para marcar os horários.' },
  { id: 'docentes', nome: 'Docentes', curto: 'Docentes', principal: true, grupo: 'oferta', desc: 'CH somada automaticamente a partir da grade. Informe a CH prevista (PAID) para conferir.' },
  { id: 'matriz', nome: 'Matriz', curto: 'Matriz', grupo: 'conferencia', desc: 'Obrigatórias de cada período segundo a matriz do ano de ingresso da turma.' },
  { id: 'pendencias', nome: 'Pendências', curto: 'Pendências', principal: true, grupo: 'conferencia', desc: 'Conferência automática: choques, docentes, CH e matriz.' },
  { id: 'versoes', nome: 'Versões', curto: 'Versões', grupo: 'conferencia', desc: 'Guarde cada versão enviada e compare o que mudou.' },
  { id: 'exportar', nome: 'Documentos', curto: 'Documentos', grupo: 'projeto', desc: 'Word ou PDF para discentes e docentes, CSV de CH e memorando.' },
  { id: 'config', nome: 'Configurações', curto: 'Config.', grupo: 'projeto', desc: 'Curso, horários, habilitações, matrizes e turmas do semestre.' },
]
const GRUPOS = { oferta: 'Oferta', conferencia: 'Conferência', projeto: 'Projeto' }
type Tema = 'light' | 'dark' | 'system'

function pref(k: string, v?: string) {
  try { if (v === undefined) return localStorage.getItem('ofertas-curso:' + k); localStorage.setItem('ofertas-curso:' + k, v) } catch { /* ignore */ }
  return null
}

function projetoEmBranco(): Projeto {
  const base = exemplo as unknown as Projeto
  const ano = new Date().getFullYear()
  const per = new Date().getMonth() < 6 ? 2 : 1
  const anoS = per === 1 ? ano + 1 : ano
  return {
    formato: 'ofertas-curso/1',
    config: { ...structuredClone(base.config), instituicao: 'Nome da instituição', curso: 'Nome do curso', sigla: 'CURSO', matrizes: [], habilitacoes: [{ id: 'UNICA', nome: 'Habilitação única', abrev: '' }] },
    docentes: [],
    semestres: [{ id: `${anoS}-${per}`, rotulo: `${anoS}.${per}`, ano: anoS, periodo: per, status: 'Em elaboração', turmas: [], aulas: [], chPrevista: {}, funcoes: {}, pendencias: [], ignorados: [], versoes: [], atualizadoEm: new Date().toISOString() }],
  }
}

export default function App() {
  const [proj, setProj] = useState<Projeto | null>(() => { const p = carregarLocal(); return p ? migrar(p) : null })
  const hist = useRef<{ antes: Projeto[]; depois: Projeto[] }>({ antes: [], depois: [] })
  const [, forcar] = useState(0)
  const [aba, setAba] = useState<Aba>(() => (location.hash.slice(1) as Aba) || 'inicio')
  const [semId, setSemIdRaw] = useState<string>(() => pref('semestre') ?? '')
  const [turmaSel, setTurmaSel] = useState('')
  const [aulaSel, setAulaSel] = useState<string | null>(null)
  const [parteSel, setParteSel] = useState<string | null>(null)
  const [editor, setEditor] = useState<{ id: string | null; preset?: Preset } | null>(null)
  const [toast, setToast] = useState<{ texto: string; erro: boolean; acao?: OpcoesAviso['acao'] } | null>(null)
  const toastT = useRef(0)
  const [sujo, setSujoRaw] = useState(false)
  // lembrete de salvar o arquivo: conta alterações e o tempo desde a primeira alteração não salva
  const pendencia = useRef({ desde: 0, alteracoes: 0, proximo: 0 })
  const [lembrete, setLembrete] = useState(false)
  const setSujo = useCallback((v: boolean) => {
    setSujoRaw(v)
    const pd = pendencia.current
    if (!v) { pendencia.current = { desde: 0, alteracoes: 0, proximo: 0 }; setLembrete(false) }
    else { if (!pd.desde) pd.desde = Date.now(); pd.alteracoes++ }
  }, [])
  const [nomeArq, setNomeArq] = useState<string | null>(null)
  const [abertura, setAbertura] = useState(false)
  const [recolhido, setRecolhido] = useState(() => pref('menu') === 'recolhido')
  // instalação como app (PWA): o navegador oferece o evento quando o app pode ser instalado
  const [instalar, setInstalar] = useState<{ prompt: () => Promise<void> } | null>(null)
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstalar(e as unknown as { prompt: () => Promise<void> }) }
    const ok = () => setInstalar(null)
    window.addEventListener('beforeinstallprompt', h)
    window.addEventListener('appinstalled', ok)
    return () => { window.removeEventListener('beforeinstallprompt', h); window.removeEventListener('appinstalled', ok) }
  }, [])
  const alternarMenu = () => setRecolhido(r => { pref('menu', r ? 'aberto' : 'recolhido'); return !r })
  const [tema, setTemaRaw] = useState<Tema>(() => (pref('tema') as Tema) || 'light')
  const setTema = (t: Tema) => { setTemaRaw(t); pref('tema', t) }
  useEffect(() => {
    const r = document.documentElement
    if (tema === 'system') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', tema)
  }, [tema])

  const avisar = useCallback((m: string, o?: OpcoesAviso) => {
    const erro = o?.erro ?? /^(Erro|Não foi possível|Não consegui)/.test(m)
    setToast({ texto: m, erro, acao: o?.acao })
    window.clearTimeout(toastT.current)
    if (!erro) toastT.current = window.setTimeout(() => setToast(null), o?.acao ? 6500 : 3200)
  }, [])
  const escuro = tema === 'dark' || (tema === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches)
  const setSemId = (id: string) => { setSemIdRaw(id); pref('semestre', id); setAulaSel(null) }

  // autosave no navegador
  useEffect(() => {
    if (!proj) return
    const t = setTimeout(() => salvarLocal(proj), 300)
    return () => clearTimeout(t)
  }, [proj])

  useEffect(() => { try { history.replaceState(null, '', '#' + aba) } catch { /* ignore */ } }, [aba])

  // a cada minuto: sugere salvar o arquivo depois de 20 minutos ou 30 alterações sem salvar
  useEffect(() => {
    const verificar = () => {
      const pd = pendencia.current
      if (!pd.desde || Date.now() < pd.proximo) return
      if (Date.now() - pd.desde > 20 * 60_000 || pd.alteracoes >= 30) setLembrete(true)
    }
    const t = window.setInterval(verificar, 60_000)
    verificar()
    return () => window.clearInterval(t)
  }, [sujo])
  const [, tique] = useState(0)
  useEffect(() => { const t = window.setInterval(() => tique(x => x + 1), 60_000); return () => window.clearInterval(t) }, [])
  const [maisAberto, setMaisAberto] = useState(false)
  const adiarLembrete = () => { const pd = pendencia.current; pd.proximo = Date.now() + 20 * 60_000; pd.desde = Date.now(); pd.alteracoes = 0; setLembrete(false) }

  const mudar = useCallback((fn: (p: Projeto) => void) => {
    setProj(prev => {
      if (!prev) return prev
      const n = structuredClone(prev)
      fn(n)
      hist.current.antes.push(prev)
      if (hist.current.antes.length > 80) hist.current.antes.shift()
      hist.current.depois = []
      return n
    })
    setSujo(true)
    forcar(x => x + 1)
  }, [])

  const sem: Semestre | undefined = useMemo(() => {
    if (!proj) return undefined
    return proj.semestres.find(s => s.id === semId) ?? [...proj.semestres].sort((a, b) => b.ano - a.ano || b.periodo - a.periodo)[0]
  }, [proj, semId])

  const mudarSem = useCallback((fn: (s: Semestre, p: Projeto) => void) => {
    const id = sem?.id
    mudar(p => { const s = p.semestres.find(x => x.id === id); if (s) { fn(s, p); s.atualizadoEm = new Date().toISOString() } })
  }, [mudar, sem?.id])

  const desfazer = useCallback(() => {
    const h = hist.current
    const prev = h.antes.pop()
    if (!prev) return
    setProj(cur => { if (cur) h.depois.push(cur); return prev })
    forcar(x => x + 1)
  }, [])
  const refazer = useCallback(() => {
    const h = hist.current
    const nx = h.depois.pop()
    if (!nx) return
    setProj(cur => { if (cur) h.antes.push(cur); return nx })
    forcar(x => x + 1)
  }, [])

  const salvar = useCallback(async (comoNovo = false) => {
    if (!proj) return
    try { const n = await salvarArquivo(proj, comoNovo); setNomeArq(n); setSujo(false); avisar(`Salvo em ${n}`) }
    catch (e) { if ((e as Error).name !== 'AbortError') avisar('Não foi possível salvar: ' + (e as Error).message, { erro: true, acao: { rotulo: 'Tentar de novo', fn: () => salvar(comoNovo) } }) }
  }, [proj, avisar])

  const abrir = useCallback(async () => {
    try {
      const p = await abrirArquivo()
      if (!p) return
      hist.current = { antes: [], depois: [] }
      setProj(migrar(p)); setNomeArq(arquivoAtual()); setSujo(false); setSemIdRaw(''); setAulaSel(null)
      avisar('Projeto aberto')
    } catch (e) { if ((e as Error).name !== 'AbortError') avisar((e as Error).message, { erro: true }) }
  }, [avisar])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      const editando = alvo && ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar() }
      else if (!editando && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) refazer(); else desfazer() }
      else if (!editando && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); refazer() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [salvar, desfazer, refazer])

  const problemas = useMemo(() => (proj && sem ? validar(proj, sem) : []), [proj, sem])

  const novoExemplo = (qual: unknown = exemplo) => { hist.current = { antes: [], depois: [] }; setProj(migrar(structuredClone(qual as Projeto))); setSujo(true); setNomeArq(null); setSemIdRaw(''); setAbertura(false); setAba('inicio') }
  const [assistente, setAssistente] = useState(false)
  const novoBranco = () => { hist.current = { antes: [], depois: [] }; setProj(projetoEmBranco()); setAba('config'); setSujo(true); setNomeArq(null); setSemIdRaw(''); setAbertura(false); setAssistente(false) }
  const concluirAssistente = (p: Projeto) => { hist.current = { antes: [], depois: [] }; setProj(migrar(p)); setSujo(true); setNomeArq(null); setSemIdRaw(''); setAbertura(false); setAssistente(false); setAba(p.semestres[0].turmas.length ? 'grade' : 'config'); avisar('Curso criado. Salve o arquivo do projeto na pasta da coordenação.') }
  if (!proj || abertura) {
    const pdA = pendencia.current
    const quando = sem ? Math.floor((Date.now() - new Date(sem.atualizadoEm).getTime()) / 60_000) : 0
    const resumo: ResumoAbertura | null = proj && sem ? {
      titulo: `${proj.config.curso} · Oferta ${sem.rotulo}`,
      sub: `${sem.status} · alterado ${quando < 1 ? 'agora há pouco' : quando < 60 ? `há ${quando} min` : quando < 1440 ? `há ${Math.floor(quando / 60)} h` : `em ${new Date(sem.atualizadoEm).toLocaleDateString('pt-BR')}`} neste navegador`,
      turmas: sem.turmas.length, componentes: sem.aulas.length, conflitos: problemas.filter(p => p.nivel === 'erro').length, fora: sujo ? (pdA.alteracoes || 1) : 0,
    } : null
    return <>
    <BoasVindas resumo={resumo} onContinuar={() => setAbertura(false)}
      onAbrir={async () => { await abrir(); setAbertura(false) }} onExemplo={() => novoExemplo()} onExemploModular={() => novoExemplo(exemploMedicina)} onBranco={() => setAssistente(true)}
      escuro={escuro} alternarTema={() => setTema(escuro ? 'light' : 'dark')} instalar={instalar ? () => { instalar.prompt().catch(() => {}); setInstalar(null) } : undefined} />
    {assistente && <Assistente base={projetoEmBranco()} onConcluir={concluirAssistente} onPular={novoBranco} onFechar={() => setAssistente(false)} />}
    {toast && <div className={`toast ${toast.erro ? 'erro' : ''}`} role={toast.erro ? 'alert' : 'status'}>
        {toast.erro && <b className="t-ico" aria-hidden="true">!</b>}<span>{toast.texto}</span>
        {toast.acao && <button className="t-acao" onClick={() => { toast.acao!.fn(); setToast(null) }}>{toast.acao.rotulo}</button>}
        {(toast.erro || toast.acao) && <button className="t-fechar" onClick={() => setToast(null)} aria-label="Fechar aviso">✕</button>}
      </div>}
  </>
  }
  if (!sem) return <div className="vazio">Projeto sem semestres.</div>

  const turmaAtual = sem.turmas.some(t => t.id === turmaSel) ? turmaSel : ([...sem.turmas].sort(ordemTurmas)[0]?.id ?? '')
  const irPara = (turmaId: string, aulaId?: string) => { setTurmaSel(turmaId); setAulaSel(aulaId ?? null); setAba('grade') }
  const nErros = problemas.filter(p => p.nivel === 'erro').length
  const nAvisos = problemas.filter(p => p.nivel === 'aviso').length
  const aulaEd = editor?.id ? sem.aulas.find(a => a.id === editor.id) ?? null : null
  const abaInfo = ABAS.find(a => a.id === aba) ?? ABAS[0]
  const turmaObj = sem.turmas.find(t => t.id === turmaAtual)
  const titulo = (aba === 'grade' || aba === 'matriz') && turmaObj ? rotuloTurma(proj.config, sem, turmaObj).replace(/ · \d+º sem\.$/, '') : aba === 'inicio' ? `Oferta ${sem.rotulo}` : aba === 'docentes' ? `Carga docente ${sem.rotulo}` : aba === 'pendencias' ? `Pendências ${sem.rotulo}` : aba === 'versoes' ? `Versões ${sem.rotulo}` : aba === 'exportar' ? `Documentos ${sem.rotulo}` : abaInfo.nome
  const compacto = recolhido || aba === 'grade'
  const pd = pendencia.current
  const minutos = pd.desde ? Math.floor((Date.now() - pd.desde) / 60_000) : 0
  const textoSalvo = sujo
    ? `${pd.alteracoes || 1} alteraç${(pd.alteracoes || 1) > 1 ? 'ões' : 'ão'} fora do arquivo${minutos >= 1 ? ` · há ${minutos} min` : ''}`
    : nomeArq ? `Salvo em ${nomeArq}` : 'Guardado no navegador'
  const irAba = (a: Aba) => { setAba(a); setMaisAberto(false) }

  return (
    <div className={`shell ${compacto ? 'recolhido' : ''} ${maisAberto ? 'mais-aberto' : ''}`}>
      <aside className="lateral" aria-label="Menu">
        <button className="fechar-mais" onClick={() => setMaisAberto(false)} aria-label="Fechar menu">✕</button>
        <div className="logo">
          <img className="sel" src={marca} alt="" title={proj.config.curso} />
          <div className="txt"><b>Ofertar</b><span>{proj.config.curso}</span></div>
          <button className="recolher" onClick={alternarMenu} aria-label={compacto ? 'Expandir menu' : 'Recolher menu'} title={compacto ? 'Expandir menu' : 'Recolher menu'} aria-expanded={!compacto} disabled={aba === 'grade'}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />{compacto ? <path d="M13 10l2 2-2 2" /> : <path d="M15 10l-2 2 2 2" />}</svg>
          </button>
        </div>
        {compacto
          ? <select className="sem-mini" value={sem.id} onChange={e => setSemId(e.target.value)} title={`Semestre ${sem.rotulo} — escolha para trocar`} aria-label="Semestre">
              {[...proj.semestres].sort((a, b) => b.ano - a.ano || b.periodo - a.periodo).map(s => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
            </select>
          : (
            <div className="semcard">
              <label htmlFor="sem-sel">Semestre</label>
              <select id="sem-sel" value={sem.id} onChange={e => setSemId(e.target.value)}>
                {[...proj.semestres].sort((a, b) => b.ano - a.ano || b.periodo - a.periodo).map(s => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
              </select>
              <small>{sem.status}</small>
            </div>
          )}
        {(Object.keys(GRUPOS) as (keyof typeof GRUPOS)[]).map(g => [
          <div className="rot" key={g}>{GRUPOS[g]}</div>,
          ...ABAS.filter(a => a.grupo === g).map(a => (
            <button key={a.id} className="nav-item" title={compacto ? a.nome : undefined} aria-label={a.nome} aria-current={aba === a.id ? 'page' : undefined} data-principal={a.principal ? '' : undefined} onClick={() => irAba(a.id)}>
              <Icone nome={a.id} /><span className="txt">{a.nome}</span><span className="curto">{a.curto}</span>
              {a.id === 'pendencias' && (nErros + nAvisos > 0) && <span className={`badge ${nErros ? 'err' : 'warn'}`} title={`${nErros} conflito${nErros === 1 ? '' : 's'} · ${nAvisos} aviso${nAvisos === 1 ? '' : 's'}`}>{nErros || nAvisos}</span>}
            </button>
          )),
        ])}
        <div className="rodape">
          {instalar && (compacto
            ? <button className="nav-item" title="Instalar no computador" aria-label="Instalar no computador" onClick={() => { instalar.prompt().catch(() => {}); setInstalar(null) }}><Icone nome="instalar" /></button>
            : <div className="instalar-card">
                <b>Instalar o Ofertar</b>
                <span>Abre numa janela própria e funciona sem internet.</span>
                <button className="btn sm" onClick={() => { instalar.prompt().catch(() => {}); setInstalar(null) }}><Icone nome="instalar" />Instalar no computador</button>
              </div>)}
          <button className="nav-item" title={compacto ? 'Salvar arquivo' : undefined} aria-label="Salvar arquivo" onClick={() => salvar()}><Icone nome="salvar" /><span className="txt">Salvar arquivo</span></button>
          <button className="nav-item" title={compacto ? 'Tela inicial' : undefined} aria-label="Tela inicial" onClick={() => { setMaisAberto(false); setAbertura(true) }}><Icone nome="sair" /><span className="txt">Tela inicial</span></button>
          <div className="tema" role="group" aria-label="Aparência">
            {(['light', 'dark', 'system'] as Tema[]).map(t => <button key={t} aria-pressed={tema === t} onClick={() => setTema(t)}>{t === 'light' ? 'Claro' : t === 'dark' ? 'Escuro' : 'Sistema'}</button>)}
          </div>
        </div>
      </aside>
      <nav className="barra-celular" aria-label="Navegação">
        {ABAS.filter(a => a.principal).map(a => (
          <button key={a.id} aria-current={aba === a.id ? 'page' : undefined} onClick={() => irAba(a.id)}>
            <Icone nome={a.id} /><span>{a.curto}</span>
            {a.id === 'pendencias' && nErros > 0 && <b className="badge err">{nErros}</b>}
          </button>
        ))}
        <button aria-expanded={maisAberto} onClick={() => setMaisAberto(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg><span>Mais</span></button>
      </nav>

      <div className="principal">
        <header className="cabeca">
          <div>
            <div className="trilha">
              <button onClick={() => setAba('inicio')}>{sem.rotulo}</button><span>›</span>
              {aba === 'grade' && turmaObj ? <><button onClick={() => setAulaSel(null)}>Grade</button><span>›</span><b>{periodoDaTurma(sem, turmaObj)}º semestre</b></> : <b>{abaInfo.nome}</b>}
            </div>
            <h1>{titulo}</h1>
            {!['grade', 'inicio', 'pendencias', 'docentes', 'matriz', 'versoes', 'exportar', 'config'].includes(aba) && <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{abaInfo.desc}</div>}
          </div>
          <div className="acoes">
            <button className="btn ico tema-btn" onClick={() => setTema(escuro ? 'light' : 'dark')} title={escuro ? 'Usar tema claro' : 'Usar tema escuro'} aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'}>
              {escuro
                ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
                : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}
            </button>
            <button className="btn ico" onClick={desfazer} disabled={!hist.current.antes.length} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button>
            <button className="btn ico" onClick={refazer} disabled={!hist.current.depois.length} title="Refazer (Ctrl+Y)" aria-label="Refazer">↷</button>
            <span className={`salvo ${sujo ? 'pendente' : ''}`} title={sujo ? `As alterações ficam guardadas neste navegador, mas ainda não estão no arquivo${nomeArq ? ' ' + nomeArq : ''}.` : 'As alterações ficam guardadas neste navegador automaticamente'}>
              <i />{textoSalvo}
            </span>
            <button className="btn pri" onClick={() => salvar()} title="Salvar no arquivo .json (Ctrl+S)">Salvar<kbd>Ctrl+S</kbd></button>
          </div>
        </header>
        <main className="conteudo">
          {aba === 'inicio' && <Inicio proj={proj} sem={sem} mudarSem={mudarSem} problemas={problemas} irTurma={irPara} irAba={a => irAba(a)} />}
          {aba === 'grade' && <GradeView proj={proj} sem={sem} mudarSem={mudarSem} problemas={problemas} turmaSel={turmaAtual} setTurmaSel={setTurmaSel} aulaSel={aulaSel} setAulaSel={setAulaSel} parteSel={parteSel} setParteSel={setParteSel}
            alternarHorario={(id, cel, parteId) => mudarSem(s => { const a = s.aulas.find(x => x.id === id)!; const alvo = a.partes?.find(p => p.id === parteId) ?? a; alvo.horarios = alvo.horarios.includes(cel) ? alvo.horarios.filter(h => h !== cel) : [...alvo.horarios, cel]; sincronizar(a) })}
            abrirEditor={(id, preset) => setEditor({ id, preset })} />}
          {aba === 'docentes' && <DocentesView proj={proj} sem={sem} mudar={mudar} mudarSem={mudarSem} irPara={irPara} />}
          {aba === 'matriz' && <MatrizView proj={proj} sem={sem} turmaSel={turmaAtual} setTurmaSel={setTurmaSel} abrirEditor={(id, preset) => setEditor({ id, preset })} />}
          {aba === 'pendencias' && <PendenciasView proj={proj} sem={sem} problemas={problemas} mudarSem={mudarSem} irPara={irPara} irDocentes={() => setAba('docentes')} abrirEditor={(id, preset) => setEditor({ id, preset })} />}
          {aba === 'versoes' && <VersoesView proj={proj} sem={sem} mudarSem={mudarSem} avisar={avisar} />}
          {aba === 'exportar' && <ExportarView proj={proj} sem={sem} avisar={avisar} salvarArquivo={() => salvar()} arquivo={{ nome: nomeArq, texto: textoSalvo, pendente: sujo || !nomeArq }} />}
          {aba === 'config' && <ConfigView proj={proj} sem={sem} mudar={mudar} mudarSem={mudarSem} setSemId={setSemId} avisar={avisar} abrir={abrir} salvarComo={() => salvar(true)} salvarArquivo={() => salvar()}
            sair={() => { limparLocal(); hist.current = { antes: [], depois: [] }; setProj(null); setNomeArq(null) }} />}
        </main>
      </div>
      {editor && <Editor proj={proj} sem={sem} aula={aulaEd} preset={editor.preset} onFechar={() => setEditor(null)}
        onSalvar={(a: Aula, novo?: Docente) => {
          mudar(p => {
            if (novo) p.docentes.push(novo)
            const s = p.semestres.find(x => x.id === sem.id)!
            const i = s.aulas.findIndex(x => x.id === a.id)
            if (i >= 0) s.aulas[i] = a; else s.aulas.push(a)
          })
          setEditor(null)
          if (!a.moduloLivre && a.horarios.length === 0 && a.turmas.length) { setTurmaSel(a.turmas.includes(turmaAtual) ? turmaAtual : a.turmas[0]); setAulaSel(a.id); setAba('grade') }
        }}
        onMarcarNaGrade={(a: Aula, novo?: Docente, parteId?: string) => {
          setParteSel(parteId ?? null)
          mudar(p => {
            if (novo) p.docentes.push(novo)
            const s = p.semestres.find(x => x.id === sem.id)!
            const i = s.aulas.findIndex(x => x.id === a.id)
            if (i >= 0) s.aulas[i] = a; else s.aulas.push(a)
          })
          setEditor(null); setTurmaSel(a.turmas.includes(turmaAtual) ? turmaAtual : a.turmas[0]); setAulaSel(a.id); setAba('grade')
        }}
        onExcluir={id => { const nome = sem.aulas.find(x => x.id === id)?.nome ?? 'Componente'; mudarSem(s => { s.aulas = s.aulas.filter(x => x.id !== id) }); setEditor(null); setAulaSel(null); avisar(`${nome} excluído`, { acao: { rotulo: 'Desfazer', fn: desfazer } }) }} />}
      {toast && <div className={`toast ${toast.erro ? 'erro' : ''}`} role={toast.erro ? 'alert' : 'status'}>
        {toast.erro && <b className="t-ico" aria-hidden="true">!</b>}<span>{toast.texto}</span>
        {toast.acao && <button className="t-acao" onClick={() => { toast.acao!.fn(); setToast(null) }}>{toast.acao.rotulo}</button>}
        {(toast.erro || toast.acao) && <button className="t-fechar" onClick={() => setToast(null)} aria-label="Fechar aviso">✕</button>}
      </div>}
      {lembrete && sujo && !abertura && (
        <div className="lembrete" role="alert">
          <span>Há alterações que ainda não estão no arquivo do projeto{nomeArq ? ` (${nomeArq})` : ''}. Elas ficam neste navegador, mas o arquivo é a sua cópia de segurança.</span>
          <span className="acoes"><button className="btn sm pri" onClick={() => salvar()}>Salvar arquivo</button><button className="btn sm ghost" onClick={adiarLembrete}>Lembrar depois</button></span>
        </div>
      )}
    </div>
  )
}
