# Histórico de versões

## 1.5.0 — dezembro de 2026

- **Cursos em módulos** (como Medicina): em Configurações → **Formato do curso**, ou no assistente de curso novo, escolha **Modular**. Cada módulo tem início e fim, e os demais componentes continuam durando o semestre todo. Cursos semestrais não mudam.
- **Grade por módulo**: uma faixa com os módulos da turma em ordem; clicar num módulo mostra o quadro da época dele. Choque, de turma ou de docente, só é apontado quando as datas se sobrepõem.
- **Datas dos módulos**: todos os módulos da turma numa tela só, com duração, aulas por semana, aviso de choque e opção de repetir as datas nas turmas com a mesma sequência. Ao criar um semestre novo, as datas vêm em branco.
- **Duas entradas por ano**: turmas identificadas por ano e semestre (T2027.1 e T2027.2), com o período contado a partir da entrada.
- **Documentos de curso modular**: a grade traz o período de cada módulo e, abaixo dela, a tabela **Módulos do semestre**; o quadro do Departamento, a carga docente, o memorando, a planilha e o horário do docente também informam o período.
- **Partes do componente**: no editor, **Dividir em partes** (ex.: tutorial e morfofuncional, teórica e prática), cada parte com CH, docentes e horários próprios. Uma parte pode ter grupos com aula ao mesmo tempo, um docente em cada (cada um recebe a CH da parte). Na Grade, os horários são marcados parte por parte. Choque e horário do docente consideram só as partes em que ele está. No quadro do Departamento, a turma continua inteira no componente, e cada docente aparece com o horário e a parte dele.
- **Coordenação do componente** (ex.: coordenação de módulo ou de internato): no editor, sem contar na CH. Aparece no cartão do módulo, na tabela de módulos e na coluna Função da carga docente.
- **Internato**: entra como componente da turma em módulo livre, sem horário fixo, com a turma inteira. Nomes com "Internato" já sugerem módulo livre.
- Exemplo fictício de curso modular (12 períodos, com internato) na tela de abertura e em `exemplos/curso-modular-exemplo.json`.

## 1.4.0 — dezembro de 2026

- **Telas redesenhadas**: Grade, Início, menu lateral com a logo do projeto, tela de abertura e assistente de curso novo ganharam um visual novo. Botão de tema claro/escuro no cabeçalho de todas as telas.
- **Docentes**: carga de cada docente numa régua comum, com o mínimo e a CH prevista marcados, filtros (abaixo do mínimo, divergem da prevista, prevista em branco, conferem) e cartões de afastados, sem ensino e de outros colegiados. O horário do docente mostra a régua de CH, os componentes e os choques.
- **Matriz**: percurso da turma período a período, com as obrigatórias do período atual em destaque e o botão **Ofertar nesta turma** nas que faltam.
- **Pendências**: filtro por tipo, busca, ações em cada item (trocar docente, ofertar, ver na grade) e arquivo dos itens marcados como ciente, com **Desfazer ciente**.
- **Versões**: linha do tempo dos envios, lista do que mudou com os choques criados, mapa semanal das mudanças por turma e **Copiar lista para o e-mail**.
- **Documentos** (antes Exportar): prévia de cada documento, memorando por colegiado com abas e estado do arquivo do projeto.
- **Configurações**: régua de horários em que as bordas de cada aula podem ser arrastadas; **Novo semestre** com opções de trazer turmas, componentes e docentes, e horários.
- **Editor de componente**: chave para docente de outro colegiado, cadastro de docente novo sem sair do editor, **Marcar na grade** e **Limpar horário**.
- Avisos com ação (**Desfazer** ao excluir um componente, **Tentar de novo** quando o arquivo não salva) e telas vazias que explicam o próximo passo.

## 1.3.1 — dezembro de 2026

- **Memorando de solicitação de docente**: o rascunho agora pede a indicação de docente para todos os componentes **A definir**, um texto por colegiado responsável, com número, remetente, assunto, prazo e assinatura do(a) coordenador(a). Uma lista permite desmarcar os componentes que o próprio curso vai assumir. Componentes que já têm docente externo não entram mais.
- **Sem informações de Ciências Biológicas em outros cursos**: o cabeçalho e as orientações do quadro do DCBS só são preenchidos para Ciências Biológicas da UNIFAP (antes iam para qualquer curso da UNIFAP); o modelo de matriz (.csv) e os exemplos da tela usam códigos genéricos.

## 1.3.0 — novembro de 2026

- **Documentos em PDF**: a oferta para discentes, a oferta para docentes e colegiado, o quadro do Departamento e o horário do docente agora também saem em PDF (botões **Baixar .pdf** e **Baixar em PDF**), com o mesmo conteúdo dos documentos Word, cabeçalho e rodapé com versão, data e páginas. O PDF é gerado no próprio navegador, sem enviar dados a nenhum servidor.
- **Matriz a partir do Sigaa**: importe o PDF da estrutura curricular (Portal do Coordenador → imprimir → salvar como PDF). O app lê códigos, nomes, CH, níveis e optativos, preenche nome, habilitação e ano de vigor da matriz e confere a soma da CH com os totais do documento. Funciona em Configurações → Matrizes e no assistente de curso novo; o PDF é lido no navegador.
- Manual atualizado.

## 1.2.0 — novembro de 2026

- **Assistente de curso novo**: monta o curso em seis passos (curso e habilitações, horários e regras, matrizes, semestre e turmas, docentes, conferir). As habilitações são marcadas uma a uma (Licenciatura, Bacharelado ou outras com nome próprio).
- **Disponibilidade do docente** por dia e turno, no cadastro. A grade mostra os períodos indisponíveis e as Pendências avisam quando um horário cai neles.
- **Horários livres em verde**: ao marcar os horários de um componente (ou arrastar), o quadro destaca onde a turma e os docentes estão livres.
- **Arrastar do painel para o quadro**: as aulas que faltam entram seguidas a partir da célula onde o componente é solto.
- **Tablet**: arrastar blocos com toque (toque e segure, depois arraste).
- **Teclado**: setas navegam pelo quadro, Enter marca ou desmarca, Alt + setas movem o bloco.
- **Horário do docente em Word**, a partir da janela de horário.
- **Lembrete de salvar** o arquivo do projeto depois de 20 minutos ou 30 alterações.
- Cores do app alinhadas ao azul do logo, inclusive nos documentos.
- **Testes automatizados** das regras (`pnpm test`), rodados no GitHub a cada envio.
- Manual e telas atualizados.

## 1.1.0 — novembro de 2026

- Docentes: o botão **Horário** abre uma janela com os dados do docente (vínculo, situação, CH na graduação e na pós, total, prevista, aulas por semana e dias), a lista de componentes com turmas, CH e horário, e o quadro da semana com choques destacados.
- O horário também está disponível para docentes de outros colegiados e para afastados que ainda têm componentes alocados.
- **Ver na grade** leva ao componente; **Copiar resumo** copia a lista de componentes e horários para enviar ao docente.
- Grade: arraste um bloco de aulas para mudar o dia ou o horário. O bloco de aulas seguidas se move junto; se não couber no turno, aparece um aviso; Desfazer volta à posição anterior.
- Manual atualizado.

## 1.0.1 — outubro de 2026

- DOI do Zenodo no README (selo), no `CITATION.cff`, no manual e na tela de abertura do app.
- Manual e citações atualizados.
- Documentação da arquitetura em camadas, do modelo de dados e do fluxo de trabalho, com diagramas (`docs/arquitetura.md`).

## 1.0.0 — outubro de 2026

Primeira versão pública.

- Grade semanal por turma (manhã, tarde e noite), com marcação de horários por clique, turmas conjuntas, vários docentes por componente, módulo livre e optativas.
- Conferência automática: choques de horário (docente e turma), docente afastado alocado, CH do docente maior que a do componente, aulas por semana × CH, componentes sem docente, CH alocada × prevista (PAID) e mínimo de ensino, obrigatórias fora da oferta, códigos fora da matriz.
- Aba Docentes com CH de graduação e pós-graduação, função e redução PAID.
- Matrizes por habilitação e ano de ingresso, com importação por CSV e modelo para baixar.
- Versões da oferta com comparação.
- Documentos: Word para discentes e docentes, quadro de ofertas para o Departamento (horário no padrão Sigaa), CSV de carga horária e rascunho de memorando por colegiado. Os documentos em Word trazem rodapé com a versão do app, a data e a hora da geração e a numeração de páginas.
- Novo semestre reaproveitando o mesmo período do ano anterior.
- Cores dos quadros por ano de ingresso; tema claro e escuro; menu e painéis recolhíveis.
- App instalável (PWA) e de uso offline; também funciona como arquivo único aberto do computador.
- Script para importar ofertas antigas em `.docx`.
- Segurança: cabeçalhos HTTP restritivos (CSP, anti-iframe), conferência da estrutura do arquivo `.json` ao abrir e política de segurança (`SECURITY.md`).
