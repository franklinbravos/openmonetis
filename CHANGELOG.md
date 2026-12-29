# Changelog

Todas as mudanças notáveis deste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
e este projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Unreleased]

Esta versão traz o redesign visual **Índigo Cofre**: nova paleta de tokens, tipografia Instrument Sans + IBM Plex Mono, componente centralizado de valores monetários, marca Moeda (pilha de moedas), entrada somente por login e verificação de tokens na CI.

Ela também junta o OpenMonetis e o Companion num **app Android só**: o mesmo app abre a interface completa, já logado com e-mail ou Google, e captura as notificações dos bancos sem precisar colar token nem instalar um segundo app.

### Adicionado (app Android)
- **App Android único** em `android/` (pacote `br.com.openmonetis.app`, Android 12+): a tela principal é a interface completa do OpenMonetis num WebView, e as telas nativas do antigo Companion cuidam da captura de notificações (`NotificationListenerService`, fila offline em Room, envio em lote com reenvio pelo WorkManager). Upload de anexos com opção de câmera, downloads para a pasta Downloads (inclusive arquivos gerados no navegador), atalho **Captura** no ícone e deep link `openmonetis://capture`. A versão do app segue o `package.json`. Como compilar e instalar: `android/README.md`.
- **Login com Google dentro do app:** o Google bloqueia OAuth em WebView, então o app abre `/auth/native/google` numa Custom Tab. O callback `/auth/google/callback` reconhece o `state` do app, não cria sessão no Chrome e devolve um código curto (2 min), assinado com `APP_SECRET` e preso ao challenge PKCE do app, por `intent://` com o pacote explícito. O WebView troca código + verifier em `/auth/native/exchange` por uma sessão própria. Usa o mesmo cliente Web do Google já configurado.
- **Token da inbox sem colar:** `POST /api/auth/device/provision` cria o token `opm_` do aparelho a partir da sessão web (cookies do WebView), revoga o anterior do mesmo aparelho e exige o header `X-OpenMonetis-App` (bloqueia disparo por outro site). Limite de 10 req/min por usuário. Se o token for revogado, o app mantém as capturas na fila e cria outro na próxima abertura logada.
- Ajustes → Companion: passo a passo do app único e botão **Abrir captura de notificações**, visível só dentro do app.
- `pnpm run icons:generate` também gera os ícones do app Android (`ICONS_ONLY=android` para gerar só eles).

### Alterado (app Android)
- Login com Google: a troca do código e a criação da sessão foram separadas (`exchangeGoogleCodeForProfile`, `ensureAuthUser`, `establishSessionForEmail`), sem mudar o fluxo no navegador.
- Captura herdada do Companion: o app captura assim que há servidor configurado e só envia quando houver token; a chamada a `/api/auth/device/refresh` (rota inexistente) foi removida; as dependências de QR Code e CameraX, sem uso, saíram.

### Adicionado (redesign)
- Tokens **Índigo Cofre** em `globals.css` (`--positive`, `--negative`, `--primary-subtle`, `--chart-1`…`5`).
- Componente `Money` com variantes semânticas, sinal, seta e modo privacidade.
- `scripts/generate-brand-icons.mjs` e comando `pnpm run icons:generate` para ícones PWA.
- `DESIGN.md` v3 e `docs/PLANO-REDESIGN.md`.

### Alterado (redesign)
- Entrada `/` = login; landing institucional removida.
- Tipografia Instrument Sans + IBM Plex Mono.
- Marca **Moeda** (pilha de moedas); PWA `theme_color` `#3556B1`; ícones regenerados via `pnpm run icons:generate`.
- Botões, cards e gráficos (máx. 5 séries) alinhados ao design system.
- Classes Tailwind nomeadas migradas para tokens semânticos em ~35 arquivos.

### Adicionado
- **Trava de migrations no deploy:** o workflow `docker-coolify.yml` compara `supabase/migrations/` com o que está aplicado no banco (`scripts/check-pending-migrations.sh`, só leitura) e para antes de publicar a imagem se faltar alguma. Usa o secret `SUPABASE_DB_URL`; sem ele, só avisa.
- **Encerrar série recorrente** (MCP `end_recurring_series`): recebe o `seriesId` ou o id de qualquer lançamento da série e o último mês que ainda pertence a ela (`lastPeriod`; vazio = o mês atual já fica sem lançamento). Grava o fim da série, para que o gerador nunca mais crie lançamentos depois dele, exclui só os lançamentos **não pagos** posteriores e mantém os pagos como histórico. Devolve a série, o último mês e quantos lançamentos futuros foram removidos. Em séries com quantidade definida, a quantidade passa a bater com o novo fim.
- **MCP `list_recurring_series`**: lista as séries recorrentes com o modelo vigente (valor, conta, cartão, categoria, forma de pagamento e dia usados nos próximos meses), status (ativa/encerrada), primeiro e último mês, meses pulados e quantos lançamentos já foram pagos.
- Tabela `series_recorrentes` (migration `20261212120000_series_recorrentes.sql`): guarda, por série, o último mês, as exceções e o modelo vigente. A série continua sendo o conjunto de lançamentos com o mesmo `series_id`.

- **Tags de lançamentos** (`/tags`, no menu Organização): uma marcação que atravessa as categorias para agrupar gastos de um mesmo assunto — a viagem a Fortaleza tem mercado, restaurante, estacionamento e farmácia, e cada um continua na sua categoria. Cada lançamento aceita até 10 tags, escolhidas ou criadas na hora no formulário (campo **Tags**, em "Tags, anotações e anexos" na criação). A lista e o detalhe do lançamento mostram as tags, e o filtro **Tags** da lista de lançamentos usa o parâmetro `?tag=`. A página de tags mostra, para cada uma, quantos lançamentos, despesas, receitas e o período; o detalhe traz as despesas por categoria e por mês e a lista dos lançamentos. Tags podem ser renomeadas, recoloridas, arquivadas (somem das sugestões, os lançamentos continuam marcados) ou excluídas (os lançamentos ficam, só perdem a marcação). Tabelas `tags` e `lancamento_tags`, com nome único por família sem diferenciar maiúsculas. MCP: `list_tags`, `get_tag_summary`, `create_tag`, `update_tag`, `delete_tag`, `tag_transactions` e `untag_transactions` (por ID ou nome; nomes novos viram tags), `set_transaction_tags`; `list_transactions` filtra por `tagIds`/`tagNames` (qualquer uma ou todas), `get_transaction` e a listagem devolvem as tags, e `create_transaction`/`update_transaction` aceitam tags.
- **MCP: o Claude Chat envia a fatura sozinho.** O link de `create_invoice_upload_link` passa a aceitar envio direto por programa — multipart (campo `file`) ou o arquivo no corpo, com `?fileName=` — e responde em JSON com o `importBatchId`. A ferramenta devolve um `uploadCommand` (curl) para o Claude rodar no ambiente de código, onde fica o arquivo anexado na conversa. Requer liberar o domínio do OpenMonetis na rede da execução de código do Claude; sem isso, o link continua abrindo a página de envio no navegador.
- **Apelidos de extrato: o lançamento mantém o nome do app e a importação aprende o nome do banco.** O banco escreve a razão social ou o pagador ("RESTAURANTE E PANIFICADORA REAL ALIMENTOS LTDA", a transferência da Landor) e o app tem o nome que você usa ("Padaria Real", "Salário Kolivo"). A tabela `reconciliacao_aliases`, que já existia e estava vazia, passa a guardar esse par com a categoria: a importação traz a linha já com o nome do app, casa com o cadastro pelo nome e guarda o texto do banco na anotação ao vincular. O apelido é aprendido sozinho quando você renomeia uma linha na revisão da importação ou vincula a linha a um lançamento mantendo o nome dele; a chave ignora maiúsculas, espaços repetidos, `*`/`#` e números no fim. MCP: `list_statement_aliases`, `save_statement_aliases` e `delete_statement_aliases`.
- **Vínculo por ID entre lançamentos** (tabela `lancamento_vinculos`): um recebimento ou pagamento (origem) passa a apontar, por ID, para os lançamentos que ele quita (destinos), com o valor alocado em cada um e o tipo (reembolso, pagamento ou adiantamento). É N:N: o Pix de R$ 208 que a Rebeca mandou cobre o Discamp de R$ 155,15 e o saco adesivado de R$ 52,85, e uma despesa pode ser paga por vários Pix. O valor alocado nunca passa do valor de nenhum dos lados. Antes esse rastreio só existia em texto na anotação. O detalhe do lançamento ganhou a seção **Vínculos** ("Quita" / "Quitado por"); o estorno automático passa a gravar o vínculo (a anotação `AUTO_REEMBOLSO` continua para os filtros existentes) e a migração converte os estornos antigos. MCP: `link_transactions`, `unlink_transactions`, e `get_transaction` devolve os vínculos.
- **Empréstimos** (`/loans`, no menu Finanças): controle do dinheiro que a família pegou emprestado com pessoas. Cada empréstimo é um credor com entradas (o dinheiro que chegou) e baixas (os pagamentos de volta); o saldo devedor é entradas − baixas e o empréstimo vira "quitado" quando zera. As entradas vinculam os lançamentos que já existem na categoria "Empréstimo" — nada é duplicado — ou são registradas à mão quando o dinheiro não passou pelas contas. A baixa cria a saída na conta escolhida, na categoria "Pagamento de empréstimo" (criada se faltar), ou vincula um lançamento que já existe, como um Pix importado do extrato. Remover uma baixa pode apagar junto o lançamento criado. Tabelas `emprestimos` e `emprestimo_movimentos`. MCP: `list_loans`, `create_loan`, `update_loan`, `delete_loan`, `add_loan_entry`, `register_loan_payment` e `remove_loan_movement`.
- **Conciliação: aba "Acompanhamento".** A tela de Conciliação abre agora numa grade de cartões e contas por mês que mostra o que já está **conferido com o banco** — não só o que tem arquivo. Cartões se conferem sozinhos quando o arquivo da fatura traz o total impresso: se bate com a fatura no app, ficam conciliados; se não, aparecem "com diferença", com banco × app lado a lado. Contas (e casos especiais) são marcados como conciliados à mão, com anotação, numa sessão de conciliação de origem manual — sem tabela nova. O fluxo antigo de enviar extrato e comparar linha a linha virou a aba "Nova conciliação". A grade mostra o ano inteiro (janeiro a dezembro), com navegação por ano, para nenhum mês ficar sem acompanhamento. A antiga "Conferência de documentos" foi incorporada aqui (o endereço redireciona). MCP: `get_reconciliation_tracking` e `set_reconciliation_status`.
- **Card de Anexos com faturas e extratos.** Além dos comprovantes dos lançamentos, o card lista as faturas e extratos guardados no histórico de importações que cobrem o mês (o extrato aparece em todos os meses do seu intervalo), com download em um clique.
- **Compromisso contratado no card "Despesas parceladas".** O card passa a mostrar, no topo, quanto já está comprometido em parcelas para os meses seguintes ao período do painel: o total, quantas parcelas e até quando, e a fatia de cada um dos próximos 4 meses. As séries parceladas já geram todas as parcelas no banco, então o número é a soma do que vai cair de fato — cartões e boletos, só da pessoa admin, sem parcelas antecipadas nem lançamentos automáticos, os mesmos filtros da lista do card. Também chega ao resumo do mês via MCP.
- **Conferência de documentos** (`/transactions/import/coverage`, com atalho no Histórico de importações): uma grade com cada cartão e conta nas linhas e os meses nas colunas, mostrando se a fatura ou o extrato daquele mês está guardado — importado, só o arquivo, faltando, ainda em aberto ou sem movimento. Serve para saber, de relance, o que falta mandar para fechar as finanças. Cartões usam o mês do vencimento e a fatura só conta como "em aberto" até a data de fechamento do cartão; extratos cobrem os meses do intervalo no nome do arquivo (um extrato de 23/08 a 20/11 marca ago a nov, e um arquivo registrado no mês errado aparece no mês certo). Uma conta que teve movimento e depois "parou" num mês passado aparece como faltando, não como vazia — é o sinal de que ela está desatualizada. Clicar no mês abre os arquivos (com download), a fatura/extrato e a importação já com cartão/conta e mês preenchidos.
- **Conferência de fatura e extrato direto pelo Claude Chat.** O MCP ganhou o fluxo que antes dependia de ler o PDF à mão: `reconcile_invoice_file` abre no servidor o arquivo guardado — inclusive PDF protegido, pela regra de senha do cartão (`set_card_pdf_password`), coisa que o Claude Chat não faz — e confere item a item com o app. O casamento é por valor exato, parcela ("Parcela 9/12", "02/03"), data com tolerância e semelhança de nome, com uma etapa para recorrência cobrada em outro dia e outra para diferença de centavos; devolve o que falta (com categoria sugerida pela memória de importações), o que sobra, as diferenças e os totais (fatura do banco × fatura do app; em extrato, saldos). `import_invoice_file_lines` lança as linhas escolhidas — "Parcela k de n" vira série a partir da parcela k com o valor exato —, vincula tudo ao arquivo no histórico e memoriza as categorias; `update_transactions` corrige em lote; `link_transactions_to_invoice_file` vincula lançamentos existentes; `delete_invoice_file` desfaz uma importação; `read_invoice_file` e `suggest_categories` completam o conjunto. As instruções do servidor descrevem o roteiro e os prompts MCP `conferir_fatura`, `conferir_extrato` e `resumo_do_mes` o trazem pronto. Validado com os dados reais: a fatura de novembro do Inter fecha 61 de 61 itens e o extrato do Inter PJ, 86 de 86 movimentos.
- **Servidor MCP: converse com o Claude para consultar e atualizar suas finanças.** Novo endpoint `/api/mcp` (Streamable HTTP, sem sessão) com 66 ferramentas cobrindo resumo do mês, histórico, lançamentos (criar, editar com escopo em séries, pagar, estornar, converter em parcelado/recorrente, excluir), contas e transferências, cartões e faturas, categorias, orçamentos, pessoas, anotações e pré-lançamentos. As ferramentas chamam **as mesmas Server Actions da interface**: para isso, `getUser()` passa a reconhecer uma identidade de token por requisição (`runWithApiIdentity`, via `AsyncLocalStorage`) — então validação, permissões do ambiente familiar e revalidação de telas valem igual, sem regra duplicada. Edições aceitam só os campos que mudam e o logo de contas/cartões é escolhido pelo nome. A autenticação usa um token novo, `opm_mcp_…`, criado em **Ajustes → Claude (MCP)**: tokens do Companion não dão acesso ao MCP. Aceita o token no header `Authorization: Bearer` (Claude Code) ou no caminho `/api/mcp/<token>` (conector personalizado do claude.ai), com rate limit de 120 req/min. Senha, e-mail, exclusão da conta, tokens, chaves de IA e o fluxo de importação ficam de fora de propósito. Faturas e extratos podem ser guardados no histórico de importações por `attach_invoice_file` (arquivo em base64) ou por `create_invoice_upload_link`, que gera um link assinado de 30 minutos para uma página de upload — necessário no Claude Chat, onde o anexo da conversa não chega às ferramentas. Compras no cartão sem período informado usam a mesma regra de fechamento do diálogo de lançamento (antes caíam no mês da compra, isto é, na fatura errada depois do fechamento), e lotes com compras de faturas diferentes são divididos por fatura.
- **Extrato de conta do Mercado Pago em PDF.** Antes o arquivo caía no erro genérico "Ocorreu um erro inesperado" — não havia parser, e a mensagem útil do fallback nem chegava à tela. O documento traz o que os outros extratos não tinham juntos: sinal explícito por linha, **ID da operação** por lançamento (id de banco real, não sintético) e **saldo corrido** que fecha linha a linha. Verificado no extrato real de agosto/2026: 32 lançamentos, entradas R$ 942,20 e saídas R$ 947,32 batendo com o cabeçalho, cadeia de saldo com zero quebras e resíduo R$ 0,00. As linhas de `Rendimentos` já entram com categoria; o rendimento fica `yield: 0` de propósito — declarar yield faria o app inserir um lançamento fantasma que já existe nas linhas. A detecção do Inter foi endurecida para não reivindicar o Mercado Pago se o layout ganhar acento em "Período".
- Importação de extrato: o ajuste de saldo **recua sozinho** conforme os meses anteriores vão sendo importados. O ajuste é andaime, não lançamento — ele existe só para impor a abertura que o banco declara enquanto os meses de trás ainda não entraram —, e por isso mora sempre no último dia do mês anterior ao extrato. Importar agosto o deixa em 31/07; importar julho depois o encontra no próprio mês do extrato, empurra-o para 30/06 e recalcula o valor pela abertura de julho. Julho e agosto passam a ser movimento real e o andaime encolhe. Repetindo mês a mês para trás, ele some quando o primeiro extrato entrar. A regra virou `resolveBalanceAdjustmentPlacement`, com teste da cadeia (agosto → julho → junho → maio), da virada de ano e do fevereiro bissexto — inclusive do invariante que a sustenta: o ajuste que um mês cria cai exatamente no mês que a importação seguinte vai relocar, senão cada importação criaria um ajuste novo e eles se somariam.
- Importação de extrato: o bloco **Saldo da conta** passa a mostrar a conferência inteira, em três partes — *no extrato* (saldo inicial, entradas, saídas, saldo final), *abertura do mês* (o saldo que o cadastro tem na véspera e o ajuste que o extrato impõe) e *movimento do mês* (líquido do arquivo contra líquido do cadastro). Antes o ajuste aparecia sozinho: um "+R$ 42.575,19" sem o saldo de onde ele sai não é conferível, é um susto. E quando o saldo final não fecha, a diferença passa a ser **decomposta até fechar**, em duas parcelas que apontam para consertos diferentes: lançamentos arquivados no mês mas **datados em outro mês** (o período do arquivo carimbado em toda linha) e lançamentos do mês que **não estão no extrato** (tipicamente perna de transferência sintetizada ao importar a conta do outro lado, sem id do banco). No extrato real de agosto/2026 da conta Nubank as duas somam R$ 2.669,23 + R$ 1.100,00 = exatamente os R$ 3.769,23 de diferença. Só o que está **realizado** entra na conta, que é o critério do saldo — contar o não realizado fazia a explicação não fechar com a própria diferença.
- Importação de extrato: a linha **conferida** passa a dizer que é pagamento de fatura, de qual cartão e de qual mês. Antes ela mostrava só a descrição, o selo "Conferido" e o tipo "Despesa" — visualmente idêntica a uma despesa comum —, então não havia como saber se o pagamento estava vinculado à fatura certa, que é justamente o que se confere antes de confirmar. O selo lê o vínculo **do lançamento já cadastrado** (a anotação `AUTO_FATURA`), não o palpite da importação: numa linha conferida nada é gravado, e o que importa é o que está no banco. Cartão e mês vêm sempre em par — cartão registrado com mês adivinhado seria uma fatura que não existe. Quando o cadastro casado não aponta fatura nenhuma, o selo fica âmbar e diz isso: é uma despesa comum disfarçada de "conferido", e o tooltip informa qual fatura o valor e a data indicam. A coluna **Tipo** também deixa de mostrar "Despesa" nessas linhas, passando a mostrar "Pgto. fatura" ou "Transferência".
- Importação de extrato: reconhecimento do **débito automático da fatura**, como o Inter escreve. O extrato do Inter não diz "pagamento de fatura" em lugar nenhum — diz `Pagamento efetuado: "Debito Automatico Fatura Cartao Inter"` —, então nenhum dos padrões existentes o alcançava e o pagamento entrava como despesa comum, sem liquidar fatura.
- Importação de extrato: o **pagamento de fatura se vincula sozinho ao cartão, pelo valor**. O extrato do Nubank descreve a linha só como "Pagamento de fatura" — sem nome de cartão e sem período —, então o palpite por nome não tinha o que casar e o usuário preenchia os dois à mão em toda importação. O valor identifica a fatura: R$ 6.003,17 em 12/01 é exatamente o total da fatura Nubank de janeiro. A busca cobre o mês do pagamento e os vizinhos, para cobrir pagamento adiantado ou em atraso, e lê cada par (cartão, período) uma vez só. Só vincula quando não há dúvida: dois cartões com o mesmo total no mesmo mês devolve nada e o usuário escolhe, porque vínculo errado liquida a fatura errada. Empate entre períodos do mesmo cartão desempata pelo vencimento mais próximo do pagamento. Pagamento parcial não casa com nada, de propósito.
- Importação de extrato: **transferência entre contas próprias é reconhecida sozinha**. Antes só existia uma regra com o CNPJ da Bravos Inter PJ fixo no código, e só para entrada. Agora a regra é geral e não depende de cadastro nenhum: quando a contraparte do Pix é o próprio titular do extrato — mesmo documento **e** mesmo nome do cabeçalho —, é dinheiro mudando de bolso, não receita nem despesa. Vale nos dois sentidos e para qualquer banco. A conta do outro lado é achada pela instituição citada na descrição ("MERCADO PAGO IP LTDA" → conta "Mercado Pago"); quando não dá para identificar, ou quando duas contas casam, a linha ainda entra como transferência e o app pede a conta, em vez de deixar passar como receita. No extrato real de janeiro: os R$ 6.000 vindos do Mercado Pago em 12/01 são reconhecidos, e nenhum dos 27 Pix para terceiros vira falso positivo. Sem isso, um Pix entre contas próprias inflava o resultado do mês dos dois lados.
- **Extrato de conta do Nubank em PDF.** Antes o arquivo era recusado com "PDF não reconhecido" — havia parser para fatura do Nubank e para extrato do Inter, mas não para este. O documento tem uma estrutura própria: não imprime sinal por lançamento, agrupa por dia e, dentro do dia, por direção ("Total de entradas + X", "Total de saídas − Y"), e **cada grupo declara o próprio subtotal**. O sinal de uma linha vem do grupo em que ela está. No topo há um bloco de saldos que também fecha (`inicial + rendimento + entradas − saídas = final`), então o extrato passa a trazer de graça a conferência que o OFX nunca teve. Verificado no extrato real de janeiro/2026: 29 lançamentos, entradas R$ 8.629,88 e saídas R$ 8.596,15 batendo com os totais declarados, os 18 subtotais diários fechando e resíduo R$ 0,00 no bloco de saldos.
- Importação de fatura Nubank: o **resumo do banco passa a ser lido como um livro que se fecha**. Toda fatura traz uma conciliação completa — `Fatura anterior − Pagamento recebido − Créditos + Encargos de financiamento + Compras + Outros = Total a pagar` — e ela fecha ao centavo. O parser lia 3 das 9 linhas desse bloco, nenhuma como identidade a conferir; agora lê todas, soma, e compara com o total declarado. Quando fecha, o total da fatura vem dele (fonte `PDF (resumo conferido)`) em vez da heurística que comparava cabeçalho com soma das linhas por razão de 2× — regra criada para um bug do Inter e que erra sempre que a fatura tem crédito, rotativo ou parcelamento, porque aí o total legitimamente não é a soma das linhas. Conferido nos cinco PDFs reais de jan, mai, jul (dois) e ago de 2026: todos com resíduo R$ 0,00. Três correções vêm de graça: o bloco é **delimitado** (antes as buscas varriam o documento e o `Total a pagar` do boleto podia vencer o do resumo), `Pagamento recebido` soma **todas** as ocorrências (antes só a primeira, então mês com dois pagamentos perdia um), e `Saldo financiado` é tratado como informativo — ele é derivado de `anterior − pagamento`, e somá-lo erraria junho em R$ 3.025,23.
- Conferência do total da fatura: link **Abrir arquivo** ao lado do tipo, abrindo em outra aba o arquivo que está sendo conferido. Decidir uma divergência exigia sair da tela para achar o PDF; agora ele abre ali. Sai do próprio arquivo já carregado no navegador — o mesmo que montou a revisão, tanto no upload quanto no reprocessamento —, sem volta ao servidor.
- Limites do cartão lidos da fatura. O bloco "Limites disponíveis" traz o limite total e a sua composição, então a revisão passa a mostrar o que a fatura declara contra o que está cadastrado — total e a parcela lastreada por investimento ("Nu Limite Garantido"), que é a que muda conforme aporte e resgate. Atualiza ao confirmar, nunca em silêncio: o limite pode ter sido ajustado à mão. Requer a migration `20260821120000_cartoes_limite_garantido.sql`.
- Pagamento parcial de fatura de cartão. Em cartão de crédito é possível pagar parte da fatura: o resto entra na fatura seguinte como "valor pendente do mês anterior", com juros e IOF do rotativo. O registro ficava duplamente errado — a fatura constava paga por inteiro e a conta era debitada por um valor que nunca saiu dela. Agora a fatura admite o status **Pago parcialmente** com o valor efetivamente pago, e ao importar a fatura seguinte a revisão mostra um bloco de conferência da anterior: total, quanto foi pago, quanto rolou, a correção do débito na conta e quanto dos pagamentos amortiza a fatura atual. O bloco é uma **conferência visual**: uma tag por ponto checado — valor, situação e data do pagamento — verde quando confere, âmbar mostrando os dois lados quando não. Na maioria dos meses a fatura anterior já está correta e nada é gravado; a caixa de confirmação só aparece quando a importação mudaria algo de fato. O bloco aparece em toda importação de fatura de cartão. No PDF do Nubank os números vêm do próprio arquivo, sem inferência: o bloco "Resumo da fatura atual" declara **Fatura anterior** e **Pagamento recebido**, e o carrego é a diferença entre os dois. A data sai da linha de pagamento no fim da fatura ("13 ABR Pagamento em 13 ABR"). Quando o arquivo não traz linha de pagamento — hoje o caso dos PDFs, cujo parser não extrai essa linha — ele mostra o que o arquivo diz por omissão (não há saldo pendente do mês anterior, logo nada ficou rolando), avisa que valor e data não podem ser conferidos, e não altera nada. Não só quando houve rotativo: todo arquivo carrega o pagamento da fatura passada, e comparar esse valor com o total cadastrado dela é uma validação de graça — divergência aponta lançamento faltando ou valor errado no mês anterior. Sem pagamento e sem carrego o arquivo não afirma nada, e nada é escrito. A confirmação fica no diálogo final da importação, marcada por padrão e podendo ser recusada — nada é reescrito em mês fechado sem esse aval. Requer as migrations `20260820010000_faturas_pagamento_parcial.sql` e `20260820020000_rpc_apply_invoice_import_liquidacao_anterior.sql`.

  O quanto foi pago é **deduzido dos números do banco**, não de heurística de data: o arquivo não diz a qual fatura cada pagamento foi aplicado, mas diz quanto NÃO foi pago. Então `pago = total da fatura anterior − valor pendente`, e o que sobra dos pagamentos amortiza a atual. Tentar deduzir por data de vencimento erraria: junho tem um pagamento no vencimento e uma amortização posterior, e o banco trata os dois de formas diferentes.
- Importação de fatura (OFX/PDF/planilha): na revisão, todos os lançamentos já cadastrados no período aparecem na tabela; os ausentes do arquivo vêm marcados em vermelho como **Será removido** e são excluídos ao confirmar a importação (com opção de desmarcar).
- Importação de fatura (OFX/PDF): banner de reconciliação na revisão com total do arquivo, cadastrado, selecionado, projetado e diferença; listas de lançamentos extras e linhas não selecionadas.
- Importação de fatura: bloqueio da confirmação quando o total projetado ≠ total do arquivo; checkbox para importar mesmo com diferença.
- Importação: persistência de `total_fatura_origem` e tipo no lote (`import_batches`).
- Fatura do cartão: seção de conferência com total do arquivo vs cadastrado, diferença, extras e atalhos para retomar revisão ou ajustar fatura.
- Conferência de fatura na importação: edição de valor por linha, corrigindo lançamentos cadastrados do período para bater com o total do arquivo sem override (inclusive quando só há correções a aplicar).
- Histórico de importações: botão **Nova importação** que abre a tela de importação já com o cartão, a conta e o período da fatura filtrados na tela de histórico.
- Importação de fatura de cartão: fechamento automático do mês. A revisão passa a conciliar o arquivo com o que já está cadastrado — confere o que bate (mesmo com descrição humanizada diferente do nome da maquininha), propõe o ajuste de valor no próprio lançamento em vez de apagar e recadastrar, marca para remoção só o que sobra e deixa entrar só o que falta — de modo que o total projetado feche com o total do arquivo.
- Fechamento da fatura: além do valor, a conciliação corrige a numeração da parcela do lançamento já cadastrado quando ela diverge do arquivo (ex.: "10 de 10" gravado onde a fatura diz "5 de 10"). Só vale para lançamento que já é parcelado, e a revisão mostra quantas parcelas serão renumeradas antes de confirmar.
- Importação de fatura: ao processar o arquivo, o sistema pergunta se a fatura já foi paga. A data vem preenchida com o vencimento e é gravada como data do pagamento; escolhendo "ainda não foi paga", a fatura segue em aberto.
- Importação: breadcrumb no topo da tela, devolvendo o caminho de onde a importação foi aberta — **Cartões › cartão · mês › Importar fatura** para fatura de cartão, **Contas › conta › Importar extrato** para extrato, e **Lançamentos › Importar lançamentos** na entrada direta.
- Análise com IA: **modelo de reserva** em Ajustes → Inteligência artificial, recolhido atrás de um toggle. Quando o modelo principal falha por cota esgotada, indisponibilidade do provedor ou por não suportar a análise, o lote é repetido na reserva em vez de derrubar a análise inteira. A reserva aceita **chave própria** — inclusive uma segunda chave do mesmo provedor com o mesmo modelo, que é o que resolve cota semanal esgotada — guardada criptografada. Chave rejeitada não cai para a reserva, de propósito: erro de configuração precisa aparecer. Requer a migration `20260819130000_preferencias_ai_fallback.sql`; instância que ainda não migrou continua funcionando sem o recurso.
- Histórico de importações: **reprocessar** uma fatura já importada, sem tocar no lote original. O botão clona o lote no servidor (mesmo arquivo salvo, sem rascunho antigo) e abre uma revisão nova a partir dele — útil quando um erro manual posterior, ou uma correção como as desta versão, deixa a fatura desatualizada em relação ao arquivo.
- Detalhes do lançamento: parcelamento passa a listar **todas as parcelas da série** — número, mês da fatura e valor, com a parcela aberta destacada, check nas pagas, soma do que está cadastrado e aviso quando falta parcela. O valor fora do padrão da série aparece destacado; a referência é a moda dos valores, não a média, para que uma parcela errada não faça todas as outras parecerem divergentes. O botão **Alterar** de cada linha abre a edição daquela parcela sem sair do fluxo.
- Fatura do cartão: selo **Conferida com o arquivo** quando o cadastro fecha com o arquivo importado, e linha **Cobrado pelo banco no arquivo** com o valor efetivamente pago sempre que ele difere da soma dos lançamentos.

### Alterado
- **Entrada no app depois do login.** Em rede lenta o formulário ficava segundos parado com "Entrar" de novo disponível, embora o login já tivesse dado certo. Agora, confirmado o login, abre uma tela de entrada: o logo com um anel em movimento, as etapas sendo marcadas — login confirmado, verificando as contas (com os nomes reais de cada uma), conferindo cartões e faturas, montando o painel — e, embaixo, o esqueleto do painel já desenhado, para a troca de tela ser contínua. O painel é pré-carregado assim que a tela de login abre, e um link "Ir para o painel" aparece se a espera passar de 10 segundos. As animações respeitam a preferência de movimento reduzido do sistema.
- Cards de **Receitas** e **Despesas** passam a mostrar duas leituras: o valor em destaque é o que **foi efetivado** no período, e logo abaixo vem o **previsto** do mês inteiro, com o quanto falta efetivar. O total sozinho dizia "entradas do período" para dinheiro que ainda não entrou — em setembro/2026 o card exibia R$ 33.000,00 num mês em que nada tinha entrado, porque somava a recorrência lançada, a compra em fatura aberta e o boleto a vencer. A comparação com o mês anterior passa a ser efetivado contra efetivado. A separação vem da mesma fonte, agrupada por `realizado` no RPC — e enquanto a migration não é aplicada o card continua se comportando como antes, com um número só, em vez de zerar. Requer a migration `20260902100000_rpc_period_overview_realizado.sql`, que também tira o ajuste de saldo desses cards.
- **Ajuste de saldo não conta como receita nem despesa nos relatórios.** Ele é andaime de conciliação — existe para impor a abertura que o extrato declara enquanto os meses anteriores não foram importados, e some quando eles entram —, mas entrava nos totais como movimento de verdade: importar agosto da conta Nubank sem os meses de trás produz um ajuste de R$ 39.905,96 que nunca entrou na conta, e ele caía inteiro em "Outras receitas". Agora fica fora do painel (receitas e despesas do mês, categorias, maiores gastos, estabelecimentos, formas e condições de pagamento) e dos totais por categoria dos relatórios. Continua visível no extrato da conta e na lista de lançamentos, que é onde ele precisa ser visto — e continua contando no **saldo**, que é a razão de ele existir. Casa pelo nome, e não por anotação, para valer também nos ajustes já gravados. Requer a migration `20260901220000_rpc_category_totals_sem_ajuste_de_saldo.sql`.
- Carrossel de meses da fatura: o ponto do gráfico passa a representar **o que foi pago**, não o total, no mês pago em parte — a linha desenha o dinheiro que se moveu, e plotar o total fazia maio subir como se tudo tivesse sido pago, justo o mês em que não foi. Os cards também ficam todos da mesma altura: a segunda linha do mês pago em parte esticava só o card dele.
- Fatura paga em parte: o valor em destaque passa a ser **o que foi pago**, com o total da fatura ao lado — "R$ 1.000,01 pagos de R$ 6.525,24" — no card e no carrossel de meses. O total sozinho fazia maio parecer paga por inteiro. Vale só na fatura paga em parte: no mês quitado o pago é o próprio total, e num mês futuro seria R$ 0,00, que leria como fatura sem valor. Com o destaque carregando o total pago, o bloco de pagamentos para de repetir o número e mostra só o pendente e a lista.
- Fatura do cartão: bloco de pagamentos com **total pago** e **pendente**. O valor pago vinha solto na linha de status, sem o contraponto do que ficou faltando — em maio dava para ler R$ 1.000,01 e não saber que R$ 5.525,23 rolaram. Agora os dois números ficam lado a lado, e abaixo deles a lista dos pagamentos: data, conta debitada e valor, um por linha. **Clicar em um pagamento abre o lançamento** no mesmo diálogo da tela de lançamentos, então corrigir valor, data ou conta reflete no extrato da conta corrente sem uma segunda viagem até lá. Com um pagamento só e nada pendente a lista aparece sozinha, sem repetir o total.
- Conferência do mês anterior: o número em destaque é o **total pago no mês**, e não a parte que abateu a fatura anterior — ver R$ 1.000,01 quando saíram R$ 3.500 da conta parecia erro. A divisão fica na lista logo abaixo: quando o arquivo traz mais de um pagamento, cada um aparece com data, valor e o que fez — "abateu Maio de 2026", "amortizou esta fatura" ou a divisão entre as duas. Um número só escondia que o pagamento foi feito em partes.
- Fatura paga: o **valor do pagamento** aparece junto da data na linha de status ("Pago em 12 de abr. de 2026 · R$ 10.430,50"). Quando o mês teve mais de um pagamento — antecipação para liberar limite, ou uma parte na data e o resto depois — eles são listados um por linha, com o total, porque só assim dá para conferir que a soma fecha com a fatura. A leitura passou a ser de lista: buscar só o primeiro escondia os demais.
- Fatura do cartão: bloco de conferência com o arquivo mais enxuto. Quando fecha, os três números ficam em uma linha e a explicação do arredondamento do banco some — ela é ruído quando não há divergência. Divergindo, o detalhe volta inteiro.
- Tabela de lançamentos: **sem rolagem lateral**. As onze colunas pediam mais de 2.000px e não cabiam em monitor nenhum — a tabela rolava para o lado em qualquer largura. Cada lançamento passa a ocupar dois andares: em cima estabelecimento, valor e ações, alinhados em colunas; embaixo, em linha, transação, condição, forma de pagamento, categoria, pessoa e conta. A descrição não perdeu espaço, que era o ponto.
- Confirmação da importação: "Excluídos do arquivo" passa a ser **"Serão ignorados do arquivo"**, e o filtro "Excluídos" vira "Ignorados". O arquivo nunca é alterado — essas linhas apenas não entram —, então "excluir do arquivo" descrevia algo que não acontece. O vermelho e o sinal de menos saem dessa linha e ficam só em "serão removidos do cadastro", que é a única que apaga lançamento.
- Confirmação da importação: as caixas de seleção do diálogo viraram **toggles**, que se leem de longe e deixam claro o que está ligado. Bloco da fatura anterior mais compacto, com os pontos conferidos em linha e ícone de check ou alerta em cada um, no lugar dos sinais em texto. E o bloco "esta fatura já está paga" ganha **Corrigir a data ou desfazer o pagamento**: marcando, a pergunta de pagamento volta, permitindo trocar a data ou marcar a fatura como em aberto.
- Reprocessamento de fatura: o diálogo de confirmação deixa de perguntar "esta fatura já foi paga?" quando ela já está paga. No lugar, informa a data e o valor do pagamento registrado e avisa que ele não será registrado de novo — reprocessar existe para aplicar melhorias sobre um arquivo já processado, e repetir a pergunta ignorava o que já tinha sido feito. A baixa fica bloqueada nesse caso, mesmo com o toggle ligado.
- Confirmação da importação: o diálogo passa a repetir, ao lado do botão que aplica, tudo o que será alterado fora dos lançamentos — ajuste da fatura anterior e atualização dos limites do cartão, cada mudança em uma linha, com a sua própria caixa de confirmação. O bloco da revisão fica longe do botão, e clicar em confirmar sem saber que o limite também muda era fácil. Esses ajustes também passam a contar como trabalho a confirmar. Reprocessar uma fatura já conferida e paga não mexe em lançamento nenhum, mas pode corrigir esses dois — e o botão de confirmar ficava desabilitado com trabalho pendente na tela.
- Importação: **modal de progresso** ao subir arquivo e ao reprocessar. Recuperar o arquivo, ler os lançamentos e conferir com o cadastro são três etapas assíncronas que mexiam no mesmo estado da tela — o passo do fluxo avançava e voltava conforme o resultado ia chegando, e a tela piscava. O modal cobre a transição e nomeia a etapa em andamento, que antes era invisível. Fica no mínimo meio segundo em tela, para que preparo rápido não vire outro piscar.
- Conferência do total da fatura: quando fecha, o card **Total projetado** ganha um check e a frase de confirmação sai — o visual já diz. A tolerância passa a ser de R$ 0,02, o arredondamento de parcela do próprio banco, em vez de R$ 0,01.
- Conferência do mês anterior: botão **Ajustar** quando algo diverge. Abre um diálogo com cartão, mês e total da fatura anterior, a data hoje gravada e a nova data já preenchida com a que o arquivo declara. Não há o que digitar; o diálogo existe para mostrar em qual fatura a alteração vai cair, porque é mês fechado.
- Deploy: cada push na `main` passa a **disparar o deploy automático no Coolify** depois de publicar a imagem `latest`, sem Redeploy manual. Só dispara para a tag `latest` — rebuild pontual com outra tag publica a imagem e não promove nada. Depende dos secrets `COOLIFY_WEBHOOK` e `COOLIFY_TOKEN`; sem eles o passo é ignorado com aviso, então fork sem Coolify não quebra. Se o Coolify recusar o disparo o job falha, para que um deploy perdido não passe batido. GitHub Releases e imagens versionadas continuam saindo apenas de tags SemVer.
- Importação de fatura: cadastros a mais que batem com o arquivo (mesmo nome/parcela e valor) são rotulados como **duplicata**, não como item ausente; o total projetado desconta essas duplicatas marcadas para remoção.
- Fatura do cartão: a lista de extras compara o cadastro com o arquivo importado (FITID ou nome+valor), em vez de marcar lançamentos já conferidos.
- Parsers OFX/PDF passam a registrar a origem do total parseado (`ofx_ledger`, `pdf_header`, `pdf_lines_fallback`).
- Pagamento da fatura: a baixa na conta corrente passa a fechar pelo total declarado no arquivo quando ele difere da soma dos lançamentos em no máximo R$ 0,02 — arredondamento de parcela com fração de centavo, que é o valor que o banco realmente cobra. Diferença maior mantém a cota calculada pelos lançamentos, para não esconder linha faltando ou valor errado atrás de um arredondamento.
- Total da fatura: o valor exibido — no destaque da fatura e no carrossel de meses — passa a ser o total declarado no arquivo quando a soma dos lançamentos só diverge por arredondamento (até R$ 0,02). É o valor que o banco cobra e que sai da conta. Diferença maior continua mostrando a soma dos lançamentos, para não esconder lançamento faltando.
- Confirmação da importação: o seletor da conta de pagamento passa a mostrar o ícone do banco ao lado do nome, como já acontece na tela da fatura.
- Importação de fatura: o título da tela passa a nomear o cartão e o mês (**Importar fatura Nubank · Março de 2026**) com o logo do banco no lugar do ícone genérico, deixando claro qual fatura está sendo importada.

### Corrigido
- **Recorrência sem fim recriava o que foi excluído.** O gerador preenche todo mês sem lançamento entre o primeiro mês da série e o mês aberto, então excluir só um mês (ou "este e os próximos") era desfeito na próxima visita. Agora excluir só um mês registra uma exceção para aquele mês (ou só para a parte daquela pessoa, em séries divididas), e excluir "este e os próximos" encerra a série no mês anterior. Vale para o app e para o MCP.
- **Edição "daqui para frente" não chegava aos meses ainda não gerados.** O gerador copiava sempre o primeiro lançamento da série. Agora editar uma recorrência sem fim com escopo "este e os próximos" (ou "todos") grava o lançamento editado como modelo da série: valor, conta, cartão, categoria, nome, anotação e dia passam a valer para os meses gerados depois.
- **Importação de extrato duplicava o recorrente previsto.** O salário lançado como recorrente para 05/12 caiu em 03/12 com o nome do pagador no lugar do nome do cadastro; como só o valor batia (a regra pede 2 de 3 entre data, valor e nome), a linha entrava como receita nova e dezembro mostrava R$ 20 mil a mais. Agora um lançamento **em aberto** da conta, com o mesmo valor e tipo e até 7 dias de distância, vira sugestão de vínculo — inclusive quando a data prevista fica um pouco fora do intervalo do arquivo — e, ao vincular, ele passa a ter a data do banco e fica realizado.
- MCP: a URL do servidor e o link de upload usam o endereço pelo qual o app foi acessado, em vez do `APP_URL` — em produção a tela de Ajustes mostrava `http://localhost:3050/api/mcp`.
- MCP: o servidor informa o logo do OpenMonetis (`icons`, `websiteUrl` e `description` no `serverInfo`), que aparece na lista de conectores do Claude no lugar do ícone genérico.
- Conciliação: conta ou cartão inativo só aparece no painel se tiver arquivo guardado ou conferência — contas de passagem (ex.: "Empréstimos de terceiros") não ficam mais como "falta o arquivo".
- **MCP derrubava a sessão do navegador em uso intenso.** Cada chamada consultava a API de autenticação do Supabase para carregar o usuário do token; uma conciliação com centenas de chamadas estourava o rate limit do Auth (429) — e a sessão do app, que usa a mesma API, caía para o login. O usuário do token agora fica em cache por 5 minutos e a nova tentativa só acontece em falha de rede, nunca em 429.
- **Editar a saída de uma transferência a transformava em entrada.** A action de edição definia o sinal só pelo tipo (Despesa negativa, o resto positivo), então mudar a data da perna de saída deixava o valor positivo e a conta de origem ganhava o dinheiro em vez de perder. O sinal negativo da saída agora é mantido. Achado na conciliação do Nubank (Pix do Mercado Pago de set/26).
- **Lançamento em conta com data passada caía no mês atual.** Desde o ajuste do extrato por data de pagamento, o período de lançamentos em conta (Pix, débito, boleto) era calculado a partir de `formatDate`, que devolve o texto de exibição ("sex., 02 de out. de 2026") em vez de `2026-10-02`; a regra não reconhecia a data e usava o mês corrente. Quem lançava no mesmo dia não percebia; um lançamento retroativo (ou uma importação lançada dias depois) ia parar no mês em que foi digitado. O cálculo volta a usar a data ISO, com teste para lançamento retroativo e para recorrência em conta. Achado na conciliação da conta Nubank pelo MCP.
- **MCP: dar baixa num boleto sem informar a conta apagava a conta do lançamento.** A ferramenta `set_transaction_settled` mandava "conta de pagamento = vazia" quando nenhuma era informada, e a action de baixa troca a conta do boleto por esse valor. Agora o campo só vai quando informado.
- **Lançamentos com anotação sumiam das listagens.** A ponte Drizzle→PostgREST lia `or(a, b, c)` como `a OU (b E c)`: dividia só no primeiro `or` e o resto virava uma lista, que o parser trata como E. O filtro que esconde o saldo inicial das receitas tem quatro ramos (`anotação nula` OU `anotação ≠ saldo inicial` OU `conta sem a opção` OU `opção desligada`), então qualquer lançamento **com anotação** passava a exigir que a opção da conta fosse nula e falsa ao mesmo tempo — e era descartado. A contagem, que não passa por esse caminho, continuava certa, por isso a paginação dizia "2 itens" e mostrava 1. Afetava a tela de Lançamentos e tudo que usa `fetchTransactionsPage*`, inclusive reembolsos (que sempre levam anotação). Achado nos testes do servidor MCP; o parser agora divide em todos os separadores do mesmo nível, com teste para três ramos e para ramo composto.
- **Boleto em aberto repetia o vencimento embaixo do próprio dia.** A lista agrupa por data de compra, e boleto em aberto grava o vencimento nessa mesma data — então o selo "Venc. sex, 25 set." aparecia numa linha que já estava sob o cabeçalho "SEX, 25 SET 2026", dizendo duas vezes a mesma coisa. O selo passa a aparecer só quando as duas datas divergem, que é justamente o caso em que ele informa algo: boleto já pago vai para o dia do pagamento e o vencimento é outro. A regra virou uma função com teste, usada pelo desktop e pelo mobile.
- **A lista de lançamentos estava visualmente bagunçada no desktop.** A segunda linha do lançamento reaproveita as colunas que não cabem na tabela, e cada uma trazia o tamanho que teria numa coluna de verdade: avatar de 32px da pessoa e da conta ao lado de ícone de 16px da condição e do badge de categoria — a linha de metadados ficava serrilhada e **mais alta que o próprio título**, invertendo a hierarquia. Agora todos os elementos dessa linha têm a mesma altura (ícone e avatar de 16–20px). Além disso: os metadados passam a começar alinhados com a descrição em vez de com o logo, dando uma borda esquerda única ao bloco; cada lançamento ganhou um separador — a borda existia na `<tr>`, mas com `border-collapse` o `border-b-0` das células vencia e nada era pintado; os valores foram alinhados à direita, e como a fonte é monoespaçada as casas decimais casam; o cabeçalho de data virou um rótulo leve, sem a faixa cinza que listrava a tela; e os sinalizadores (anotação, anexo, parcela, dividido) subiram para a linha do título — sozinhos embaixo, um único ícone virava uma linha órfã.

  Em tela larga (a partir de `lg`) essa segunda linha deixou de ser uma fila que quebra onde couber e virou **colunas de largura fixa**: como toda linha usa as mesmas trilhas, condição, forma de pagamento, categoria, pessoa e conta ficam alinhadas verticalmente ao longo de toda a lista, e as duas mais uniformes vêm primeiro. As trilhas têm largura **máxima**, não fração — com `fr` elas esticavam junto com a tela e abriam vãos de 400px entre um dado e outro, alinhado porém esparso; com o teto, o bloco de metadados termina onde começam os valores. Abaixo de `lg` volta a quebrar em linha.

  O tipo (**Despesa/Receita/Transferência**) subiu para a linha do título, junto do que identifica o lançamento. Com isso ele saiu da lista de colunas reordenáveis em Ajustes — continuar lá seria um item que não muda nada —, e preferências já salvas que ainda o citam são limpas na leitura.
- Corrigido erro de tipo em `page-helpers.ts` que quebrava `tsc --noEmit` na CI: `paymentMethod` opcional passado para `resolveTransactionDueDate`, que exige `string` — a chamada vizinha, no mesmo mapeamento, já usava `?? ""`.
- **Lançar receita, despesa ou transferência pela home não mexia em número nenhum.** A página é renderizada no servidor e os diálogos gravam por rota de API — nada no cliente sabia que os valores tinham mudado, então o lançamento recém-criado só aparecia na próxima navegação, e quem ficava na home via saldo e resumo do mês parados. As três ações rápidas agora pedem uma nova renderização ao salvar, e com ela vêm todos os números da página de uma vez: cards de receitas, despesas, balanço e previsto, saldo das contas, carrossel de meses e widgets. Conferido no ambiente real com uma despesa de R$ 0,01: despesas do mês, balanço, previsto e saldo total mudaram sem recarregar, e voltaram ao valor original quando o lançamento foi removido.
- **"Forma de pagamento" e "Conta" saíam desalinhados no diálogo de lançamento.** O campo com botão de adicionar (Conta, Cartão, Categoria) tinha cabeçalho mais alto que o campo vizinho sem botão, e os dois selects da linha ficavam em alturas diferentes. O cabeçalho passou a ter altura fixa igual à do botão, e virou um componente só — antes era o mesmo trecho duplicado em dois arquivos, o que também desalinhava "Tipo de transação" e "Categoria".
- **Filtrar por "com anexo", ou buscar sem resultado, derrubava a página de Lançamentos.** A ponte traduzia `sql\`false\`` — que é como o app diz "nenhum resultado" — para `id = null`. No PostgREST isso vira `id=eq.null`, que manda converter o **texto** `null` para `uuid` e volta `22P02 invalid input syntax`, ou seja, HTTP 400. Como a contagem usa `head: true` e resposta `HEAD` não tem corpo, o erro chegava vazio: o log dizia `error: Object`, o overlay dizia `{}`, e a página caía inteira no error boundary sem deixar pista. A condição impossível agora é atômica (`id.is.null` **e** `id.not.is.null`) e não depende do tipo de nenhuma coluna — diferente do sentinela `00000000-…` que a ponte usava para `in` vazio, que só funcionava em `uuid`.
- Ponte PostgREST: **nulo em comparação virava literal**. `eq`, `neq`, `gt`, `gte`, `lt` e `lte` com valor nulo emitiam `col=eq.null` e quebravam a consulta em qualquer coluna tipada; um `null` no meio de um `in` quebrava a lista inteira. Agora comparação com nulo não casa nada (como em SQL, onde `col = NULL` é `UNKNOWN`), o `in` descarta os nulos, e um aviso nomeia tabela, coluna e operador — foi esse aviso que apontou o `id`/`eq` e fechou o caso.
- Ponte PostgREST: **um ramo de `or` com vírgula descartava o `or` inteiro**. A checagem de "todos os ramos traduziram" contava vírgulas na string montada, então um `in.(a,b)` chunkado — ou a nova condição impossível — fazia a conta não bater e o filtro sumia em silêncio, **alargando** o resultado. A verificação passa a ser por ramo, não por vírgula.
- Ponte PostgREST: **falha de contagem era invisível por construção**. A contagem usa `head: true`, que manda um `HEAD` — e resposta `HEAD` não tem corpo. Quando o PostgREST recusava a consulta, o supabase-js não tinha JSON de erro para parsear e devolvia um objeto vazio: o log dizia `error: Object`, o overlay dizia `{}` e a exceção dizia "Falha na consulta PostgREST", enquanto a página de Lançamentos caía inteira no error boundary. Agora, quando o erro chega vazio, a consulta é relida uma vez em `GET` **só para recuperar a explicação** que o `HEAD` engoliu, e essa explicação vai para o log e para a mensagem da exceção — que é o que o overlay mostra. O status HTTP também passa a ser registrado; foi ele que revelou que o caso real era um **400**, não queda de rede.
- Ponte PostgREST: **4xx deixou de ser retentado**. Como um 400 chegava sem corpo, ele era classificado como falha de transporte e repetido três vezes — sempre com o mesmo 400, só atrasando a página. Repetição fica para 5xx, 429 e erro sem status (aí sim, transporte).
- Ponte PostgREST: **rajada de consultas paralelas estourava o TLS**. Medido contra o Supabase real: até 10 conexões novas simultâneas passam sempre, a partir de 20 começam a falhar handshakes — e o `fetch` do Node devolve o mesmo erro sem corpo. O cliente agora enfileira em no máximo 8 requisições em voo, o que mantém o pico baixo e deixa o undici reaproveitar conexão em vez de refazer o handshake a cada consulta.
- Ponte PostgREST: **erro sem mensagem era reportado como falha de consulta**. O supabase-js devolve um objeto vazio quando o `fetch` falha ou a resposta não é o JSON de erro esperado — sem `message`, `details`, `hint` nem `code`. O log imprimia `error: Object` e a exceção dizia "Falha na consulta PostgREST", as duas mandando quem investiga procurar SQL errado quando o problema é rede. Aconteceu na página de Lançamentos, que caiu inteira no error boundary sem deixar pista. Agora o log achata os campos do erro (as chaves do PostgrestError não são enumeráveis, por isso apareciam como `Object`) e a mensagem diz que é falha de transporte.
- Importação de extrato: **lançamento de outra conta era dado como duplicata**. A busca de candidatos traz de propósito as pernas de transferência que vivem em outras contas — é delas que sai o mapa de conta-par —, mas elas também entravam na conferência de duplicata. No extrato Inter de 01/09 havia uma aplicação em CDB de −R$ 200,00 que casou com a perna de −R$ 200,00 do Mercado Pago, foi marcada como "Conferido" e nunca era importada; o saldo ainda assim fechava, porque a perna de entrada de R$ 200,00 acabava removida na conciliação e os dois erros se cancelavam. Agora só lançamento da conta que está sendo importada (ou sem conta) é candidato a duplicata.
- Importação de extrato: **a direção da transferência era ignorada ao casar duplicata**. Como "Transferência" não mapeia para receita/despesa, a comparação de valores desistia e aceitava qualquer sinal — então uma saída do arquivo casava com uma entrada do cadastro de mesmo dia e mesmo valor. O sinal do valor guardado passa a decidir a direção.
- Conferência de saldo: **perna de transferência sem par nenhum não era reconhecida como órfã**. A regra exigia par em outra conta, então a perna cujo outro lado foi apagado caía no balde genérico de "lançamentos que não estão no extrato" — que o app só sabe apontar, em vez de remover na confirmação como faz com as demais órfãs.
- Corrigido erro de tipo em `statement-balance-reconciliation.ts` que quebrava `tsc --noEmit` na CI (`Boolean(...)` não estreita `string | undefined`).
- Conferência de saldo do extrato: **pagamento de fatura não contava no líquido da conta**. O dinheiro sai da conta corrente como qualquer despesa e o extrato o registra como registra as demais, mas o cálculo o excluía — no extrato Inter de agosto/2026 o débito automático de R$ 78,00 sumia e o líquido do arquivo dava −R$ 938,99 contra os −R$ 1.016,99 que os próprios saldos declaram (1.017,81 − 1.016,99 = 0,82, o saldo final). Transferência tinha o mesmo problema do lado das linhas novas: os dois lados da conferência usavam filtros diferentes e mediam coisas diferentes. Agora ambos usam `isAccountStatementMovementImportRow`.
- Importação de extrato: **a perna de transferência já cadastrada não era reconhecida** e o mesmo dinheiro entrava duas vezes. Ao reconhecer uma transferência o app substitui a descrição do extrato por "Saída/Entrada - Transf. entre contas"; quando o extrato da conta do outro lado era importado depois, a mesma movimentação chegava com o nome do banco, não casava com nada e um par novo nascia — cada extrato criando o seu. No Inter de agosto isso duplicou R$ 1.410,00 em três transferências. A perna passa a casar por data e valor, que são os campos que o banco declara e o app não reescreve; divergir do nome genérico deixa de ser divergência, porque foi o próprio app que o escreveu.
- Importação de extrato de conta: o **período do arquivo era carimbado em toda linha**. Fatura de cartão tem um período — toda compra do arquivo pertence à fatura importada —, mas extrato de conta não: o recorte é arbitrário (uma semana, um mês, um ano) e cada lançamento pertence ao mês da sua própria data. Como a tela abre a importação com um período na URL e o caminho de conta nunca o recalculava, um extrato que atravessa meses caía inteiro num mês só, e o seletor de período fica escondido para conta, então nem dava para corrigir à mão. Na conta Nubank isso arquivou 65 lançamentos de julho no mês de agosto: o líquido de agosto no cadastro dava +R$ 2.563,11 contra os −R$ 1.206,12 que o extrato declara. Agora o período sai de `resolveImportRowPeriod` nos três pontos que o derivavam (linha comum, recorrência e transferência).
- Pagamento de fatura com o nome do extrato anexado à anotação deixava de contar como pago. A importação grava a anotação em duas linhas — `AUTO_FATURA:<cartão>:<período>` e, embaixo, `Extrato: <nome original>` —, e a leitura por `split(":")` fazia o período sair como `"2026-01\nExtrato"` e ser descartado. O pagamento existia no extrato da conta, mas a fatura o ignorava: o carrossel de meses contava R$ 0,00 de pago em janeiro/2026, apesar dos R$ 6.003,17 que saíram da conta, e o mesmo acontecia com os R$ 78,00 do cartão Inter em agosto. A leitura passa a ser por padrão ancorado no início, tolerante ao que venha depois — inclusive à marca de amortização.
- Importação de extrato: **pagamento de fatura do cartão entrava como despesa comum**. O detector não conhecia o texto que o Nubank usa — "Pagamento de fatura", com o "de" que os padrões antigos (`pgto fatura`, `pagamento fatura`) não previam —, então a linha não virava pagamento de fatura e não liquidava fatura nenhuma. No extrato de janeiro é o lançamento de R$ 6.003,17 em 12/01, exatamente o total da fatura Nubank do mês. O padrão é ancorado no início, para não casar com "Estorno de pagamento de fatura" nem com menção no meio da frase.
- Extrato Nubank em PDF: o **cabeçalho de página grudava na descrição** do lançamento seguinte. Nome do titular, CPF, agência e conta abrem cada página no meio das movimentações, e só parte disso era removida — sobrava "Franklin ... 472152010-3" como prefixo do lançamento.
- Revisão da importação: a **descrição deixa de ficar escondida**. A coluna era travada em 200px e o campo era um input de uma linha, enquanto os selects de categoria e tipo cresciam à vontade — num extrato do Nubank, onde a descrição passa de 130 caracteres, todas as linhas apareciam como "Transferência" e era impossível distinguir uma da outra. Agora a descrição tem a largura garantida, os selects respeitam o tamanho do cabeçalho, e o campo cresce com o texto em vez de cortar. Verificado no extrato real de janeiro: nenhuma das 29 descrições cortada.
- Leitura de valores: o **`+` explícito** era recusado. `parseBrazilianAmountOrNull` tratava `-`, parênteses e menos Unicode, mas não o mais que o extrato usa em "Total de entradas +8.629,88" — a string inteira era invalidada e o valor virava nulo. Apareceu ao ler o bloco de saldos do extrato Nubank, onde fazia o total de entradas sumir.
- Liquidação da fatura anterior: **diferença de cadastro deixava de virar pagamento fantasma**. O quanto foi pago sai de `pago = total da fatura anterior − carrego`, e o total usado era o **cadastrado** — então qualquer desvio de registro do mês passado saía dessa subtração como se fosse dinheiro pago. Julho/2026 é o caso: o arquivo de agosto declara carrego de R$ 2.109,50, exatamente o total que o banco declarou para julho, ou seja a fatura rolou inteira e ninguém pagou nada. Como o cadastro estava R$ 41,90 mais alto, apareceu um pagamento de R$ 41,90 que nunca existiu, julho virou "paga parcialmente" e o valor em destaque na tela passou a ser a própria diferença. Agora a conta usa o total que o **banco** declarou no arquivo daquela fatura, e a divergência entre declarado e cadastrado aparece como ponto de conferência em vez de desaparecer dentro de um pagamento.
- Importação: **data impossível e valor ilegível não passam mais em silêncio**. Os parsers montavam `YYYY-MM-DD` por concatenação, então `31/02/2026` virava `"2026-02-31"`, `parseLocalDateString` devolvia `Date(NaN)`, o período derivado saía `"NaN-NaN"` e a data inválida ia para uma coluna `date not null`. As cinco funções de data passam a validar o calendário pelo mesmo teste que o resto do app já usa. E o valor: `parseBrazilianAmount` devolvia `0` no ilegível, o que fazia a linha ser descartada pelos parsers (`if (amount === 0) continue`) — extrato com parênteses negativos `(1.234,56)`, menos à direita `1.234,56-` ou menos Unicode `−` perdia lançamento sem deixar rastro. Agora existe `parseBrazilianAmountOrNull`, que distingue "zero" de "não consegui ler", reconhece as três formas de negativo e escolhe o separador decimal pelo último `,` ou `.` — o que faz `1.234,56` e `1,234.56` lerem certo.
- Fatura entrando maior que o valor cobrado pelo banco. A linha "valor pendente do mês anterior" é apurada na data de vencimento da fatura passada; um pagamento que chega depois reduz o saldo financiado e o banco **não emite linha de crédito** por ele no extrato — apenas abate do total a pagar. O OpenMonetis gravava a linha vencida, e a fatura ficava maior. Em junho/2026 o OFX declara carrego de R$ 5.525,23 (apurado em 12/05) e total de R$ 7.978,14, enquanto suas próprias linhas somam R$ 10.478,14: os R$ 2.500,00 de diferença são o pagamento de 18/05, e o resumo do banco confirma o saldo financiado de R$ 3.025,23. Agora a importação corrige o valor da linha pelo total que o banco manda pagar — e refaz o id sintético junto, que embute o valor. A diferença só é atribuída ao carrego quando ele existe e a cobre; fora disso, sobra continua sendo sobra, porque mascarar isso esconderia lançamento faltando.
- Pagamento antecipado da fatura: **o dinheiro saía da conta e não havia lançamento nenhum**. Quem paga em vários dias para reduzir juros abate a fatura em formação antes de ela vencer, e só o arquivo do mês seguinte revela esse abate. A importação o deduzia e mostrava na revisão ("amortizou esta fatura") — e não gravava: o extrato dizia que R$ 10.478,14 saíram no vencimento de junho, quando R$ 2.500,00 saíram em 18/05 e R$ 7.978,14 em 12/06. Agora a importação registra cada abate como pagamento da fatura, na data em que o dinheiro saiu, com toggle próprio no diálogo de confirmação. A baixa da fatura passa a descontar o que já está registrado, senão os dois débitos somariam mais do que saiu da conta. O período do lançamento é o mês da saída, não o da fatura: o extrato agrupa por período, e no mês da fatura a saída de maio só apareceria em junho — que é o problema que o registro resolve.
- Distribuição dos pagamentos: o centavo de arredondamento do banco vazava para o pagamento seguinte. Em junho, `pago = 6.525,24 − 5.525,23` dá R$ 1.000,01 contra uma linha de R$ 1.000,00, e o centavo que faltava era buscado no pagamento de R$ 2.500,00 — que passava a valer R$ 2.499,99. Invisível enquanto era só exibição; com o valor sendo gravado, era um erro de um centavo no extrato.
- Fatura paga parcialmente na tela do cartão. A importação gravava o status `parcial`, o valor pago e a data — e a página da fatura ignorava os três: a leitura só reconhecia "pendente" e "pago", então maio aparecia **Em aberto**, sem valor e sem data, enquanto cada um dos 81 lançamentos dela exibia o check verde de "Fatura paga". A mesma tela afirmava as duas coisas. Agora a fatura mostra **Pago parcialmente**, o que foi pago e quando, e uma linha com o que rolou para a fatura seguinte. No carrossel de meses ela deixa de aparecer em vermelho como vencida — não está: parte foi paga e o resto virou cobrança do mês seguinte. E o check de cada lançamento vira âmbar, com "Fatura paga parcialmente": o lançamento continua liquidado (o que não foi pago não fica pendente, é recobrado no mês seguinte), mas dizer "Fatura paga" contradizia o cabeçalho logo acima.
- Conferência do mês anterior: a data era comparada com a do pagamento **mais recente** do arquivo. Quem paga em vários dias para reduzir juros tem, no mês seguinte, um pagamento que liquidou a fatura passada e outros que amortizam a atual — o mais recente é o segundo caso, e a conferência acusava divergência onde não havia. Agora os pagamentos são distribuídos em ordem cronológica e a data conferida é a do que de fato abateu a fatura anterior.
- Importação: reprocessar uma fatura já conferida devolvia "Selecione ao menos uma transação" quando não havia lançamento a importar. A validação do servidor não contava a liquidação da fatura anterior como trabalho, e o cliente nem chamava a ação quando só os limites mudavam — o botão habilitava e a importação recusava.
- Liquidação da fatura anterior: a **data do pagamento** passa a ser corrigida junto com status e valor. A conferência apontava a divergência de data, mas confirmar não a resolvia — o usuário via um problema sinalizado e sem saída dentro do fluxo. O diálogo agora lista cada mudança em uma linha ("o débito vai de X para Y", "a data vai de A para B"), em vez de uma frase só que falava apenas do valor.
- Importação de fatura: identificador que o arquivo repete em cobranças diferentes. O Nubank emite um FITID só para todo o bloco do rotativo — "valor pendente do mês anterior", juros e IOF chegam com o id idêntico, e o mesmo id volta na fatura seguinte. As três linhas casavam com o único lançamento que conseguira guardar esse id, saíam da conferência como "já cadastrado em outro período" e abriam um furo do tamanho delas (R$ 6.135,89 na fatura de junho); o índice único ainda deixava entrar só uma. Quando o mesmo id aparece em linhas de conteúdo diferente ele é mais grosseiro que a cobrança e passa a ser trocado por um id derivado da própria linha — único por cobrança e estável entre reimportações. Id repetido em linhas de conteúdo igual continua tratado como antes.
- Importação de fatura: fatura de rotativo não fechava. O total declarado pelo banco é o **saldo**, já líquido do que foi pago no ciclo, enquanto os lançamentos são as cobranças brutas — e quanto de cada pagamento o banco já embutiu no "valor pendente" não está no arquivo. Quando o arquivo declara pagamentos recebidos, a conferência passa a usar a soma das cobranças do próprio arquivo, que é também o total da fatura no OpenMonetis, e o banner explica o porquê em vez de mostrar uma diferença sem justificativa.
- Importação de fatura: duas cobranças idênticas no mesmo arquivo — dois pedágios no mesmo dia pelo mesmo valor, por exemplo — tinham a segunda colapsada como repetição, abrindo no total projetado um furo exatamente do valor dela. Em PDF/CSV o identificador é sintético (`data|descrição|valor`), então linhas idênticas colidem por natureza e ganham sufixo `#2`: é ele que distingue uma cobrança da outra, e a comparação passa a levá-lo em conta. Identificador vindo do arquivo (FITID) repetido continua tratado como repetição do parser, que é o que realmente é.
- Consultas via Supabase: a ponte do Drizzle **ignorava a ordenação** e, mesmo depois de aplicá-la, lia `desc()` como `asc()` — o `" desc"` fica em `value` como array de strings e o extrator só olhava strings simples. Todo `orderBy` do app vinha silenciosamente invertido ou fora de ordem; na prática, a página da fatura lia o lote de importação mais antigo em vez do mais recente e nunca mostrava a conferência.
- Consultas via Supabase: o erro do banco perdia o SQLSTATE ao ser reembrulhado, então violação de índice único (23505) caía na mensagem genérica em vez da mensagem específica. O código passa a ser preservado no objeto de erro.
- Importação de fatura: a parcela do mês corrente era descartada sempre que qualquer outra parcela da mesma compra já estivesse gravada. O Nubank repete o mesmo identificador (FITID) em toda a série — ele identifica a **compra**, não a cobrança do mês — e o filtro de inserção tratava isso como duplicata. A fatura ficava eternamente sem aquela linha e reprocessar não resolvia. Agora a ocorrência entra sem o identificador, que fica com a linha que já o possui, respeitando o índice único `(user_id, ofx_fit_id)`.
- Importação de fatura: reprocessar uma fatura recriava as parcelas futuras por cima das que já existiam, acumulando uma cópia por reprocessamento em faturas já fechadas.
- Importação de fatura: a parcela que faltava entrava numa série nova, solta das irmãs — cada metade da compra virava um parcelamento separado na tela. A importação passa a reaproveitar a série já gravada, identificada por estabelecimento, total de parcelas e mês da primeira parcela.
- Importação de fatura: data de compra das parcelas. O Nubank carimba em cada parcela a data de abertura do ciclo; outros cartões repetem a data original da compra. Importar primeiro uma fatura do meio da série fazia a série inteira herdar uma data **posterior à própria fatura** em que aparece. A data do ciclo passa a ser trazida de volta para o mês da primeira parcela, e a série adota sempre a data mais antiga entre as candidatas — a compra não acontece depois do ciclo que a cobra.
- Importação: a memória de categoria por descrição não funcionava. A consulta montava a chave com uma expressão SQL crua que o PostgREST não expressa: o filtro era descartado em silêncio e a coluna calculada não voltava, então o histórico de lançamentos nunca era consultado e toda linha caía para a IA, mesmo com a categoria já preenchida à mão antes. A normalização e o casamento por prefixo passam para a RPC `get_import_description_memory`. Requer a migration `20260819230000_rpc_import_description_memory.sql`; instância que ainda não migrou continua funcionando pelo caminho antigo.
- Importação de fatura de cartão: linhas de pagamento recebido (fatura do mês anterior) entram desmarcadas e não são tratadas como pagamento de fatura a cadastrar.
- Importação de fatura: o botão conclui o processamento do arquivo e não marca a fatura como paga; pagamento recebido no OFX/PDF não é mais tratado como fatura já quitada.
- Histórico de importações: a tabela de "Importações desta fatura" cabe na largura do container e não corta mais a coluna **Ações** — arquivos com nome longo quebram a linha em vez de forçar rolagem horizontal.
- Importação de fatura: "Mover para esta fatura" recusa parcelas e lançamentos recorrentes — reescrever o período dessas ocorrências duplicava a série no mês de destino e abria furo no mês de origem; a correção agora é feita na tela de lançamentos.
- Edição de lançamento: ao deixar de ser parcelado, a parcela atual (`parcela_atual`) é limpa junto com a quantidade de parcelas, em vez de ficar com o número antigo.
- Importação de fatura: uma parcela do arquivo não é mais conciliada com outra parcela da mesma série cadastrada em fatura de outro mês — parcelas repetem nome e valor, e o casamento por nome+valor passou a valer só dentro da fatura importada. Era essa a origem de lançamentos movidos para o mês errado.
- Importação de fatura: linhas conciliadas com parcelas ou recorrentes de outro período deixam de exibir o botão **Mover para esta fatura** e passam a orientar a correção na tela de lançamentos, em vez de só falhar depois do clique.
- Importação de fatura: ao remover a importação anterior de uma linha na revisão, o lançamento excluído deixa de somar no total projetado da conferência.
- Senha automática de PDF do cartão: passa a considerar os cartões do ambiente familiar, e não só os do próprio usuário — membros não administradores voltam a abrir faturas protegidas. Falha ao ler o segredo agora é registrada no servidor com o motivo.
- Sessão expirada: ações do servidor voltam a levar para a tela de login em vez de exibir "Ocorreu um erro inesperado" — o redirecionamento interno do Next deixou de ser engolido pelo tratamento de erros das Server Actions.
- Importação de fatura Nubank (PDF): a primeira compra depois de cada quebra de página deixa de ser descartada — o cabeçalho repetido no meio da lista era lido como data de lançamento e engolia a linha seguinte.
- Importação de fatura (PDF/planilha): duas compras iguais no mesmo dia e no mesmo estabelecimento deixam de ser tratadas como repetição do parser; ambas chegam à revisão.
- Conferência da fatura: o cadastro passa a ser comparado com a soma das linhas do arquivo, e não com o total declarado pelo banco. O Nubank fecha a fatura arredondando parcelas com fração de centavo, o que deixava uma diferença de R$ 0,01 impossível de resolver; a diferença entre o declarado e as linhas agora aparece como nota explicativa. Divergência grande continua sendo cobrada contra o total declarado, que é o que revela linha faltando no arquivo.
- Carrossel de meses (fatura, extrato, lançamentos e dashboard): as setas de navegação voltam a rolar em ambiente que ignora rolagem suave — com "reduzir movimento" ativo, o clique não saía do lugar. Agora, se a animação não acontecer, a rolagem é aplicada na hora.
- Importação de fatura: quando o arquivo já está todo conferido — nada a importar, remover ou corrigir — o botão de processar deixa de ficar travado. Ele abre a confirmação para registrar o pagamento e fechar o mês, explicando que não há lançamentos a alterar.
- Criar categoria ou conta a partir de um select: a tela não fica mais sem responder a cliques depois de fechar o diálogo. O travamento que o Radix aplica no `body` ficava órfão quando a lista mudava no fechamento, e nenhum elemento visível indicava o motivo.
- Revisão da importação: a caixa de divergências deixa de acusar diferença de data em parcela — a série guarda uma única data de compra em todas as ocorrências, e a comparação com a data da linha da fatura dava a impressão de que o casamento havia buscado outro mês. A caixa agora diz **com qual cadastro a linha casou** (nome, parcela e fatura de origem).
- Erro de IA: cota do provedor esgotada deixa de ser anunciada como "aguarde alguns minutos e tente novamente". Um 429 por cota semanal ou mensal só volta na virada do período, e a mensagem agora orienta a trocar de modelo ou configurar o modelo de reserva.
- Barra de navegação: em telas entre 768px e 1100px o menu horizontal aparecia sem caber e empurrava o avatar do usuário para fora da tela. O menu compacto passa a valer até 1100px, largura medida como o mínimo para todos os itens caberem.
- Importação de fatura: retomar um rascunho salvo não desfaz mais o fechamento automático. A restauração do rascunho passava por todas as linhas depois do fechamento decidir o que conferir, corrigir e importar, e sobrescrevia essa decisão com o estado salvo antes do fechamento existir — a fatura reabria como se nada tivesse sido resolvido. A restauração agora só toca nas linhas de excesso, que só existem depois do fechamento.
- Importação de fatura: FITID reaproveitado entre as parcelas de uma mesma compra parcelada (comum no Nubank) deixa de ser tratado como reimportação. Cada parcela do arquivo era comparada ao mesmo identificador, e a primeira parcela cadastrada com esse FITID em qualquer mês travava a importação das demais como "já cadastrado em outro período" — mesmo quando aquele mês nunca tinha sido importado.
- Importação de fatura: duas cobranças reais no mesmo dia, pelo mesmo valor e com a mesma descrição (recarga de pedágio, por exemplo) deixam de ser colapsadas em uma só. A verificação de repetição dentro do próprio arquivo comparava apenas data, valor e descrição; agora, quando cada linha tem seu próprio identificador do banco, duas linhas diferentes contam como duas cobranças.
- Conferência da fatura (tela do cartão): lançamento parcelado deixa de aparecer como "a mais no OpenMonetis" e "ausente do arquivo importado". A comparação usava o nome cru — "Fabio C Thomaziello" cadastrado nunca batia com "Fabio C Thomaziello - Parcela 6/10" do arquivo — e toda parcela cadastrada aparecia errada nessa conferência, mesmo estando corretamente importada.

### Removido
- Login: aviso técnico de configuração do Google OAuth em desenvolvimento.

## [2.8.0] - 2026-08-12

Esta versão fortalece a importação de dados — a entrada inicial do sistema — com análise de IA com progresso em tempo real, filtros de busca e status na revisão, e detecção de duplicatas mais precisa em faturas de cartão. Também endurece a segurança (erros acionáveis em vez de mensagens genéricas, whitelist de domínios de imagem, CSP, validação de ownership e 401 nas APIs) e traz ganhos de performance no caminho mais quente do app.

### Adicionado
- Importação: análise com IA dividida em preparação e lotes, exibindo progresso em tempo real (fase, lote atual/total, linhas analisadas, modelo usado e tempo decorrido) no banner de análise.
- Importação: busca por descrição, data e valor na tabela de revisão, com filtros por status (pendências, sem categoria, sem pessoa, prontos, selecionados, excluídos, duplicatas conferidas/divergentes, vínculos sugeridos, vinculados e sugestões da IA) e contadores por estado.
- Importação: lançamento anotado manualmente na mesma fatura com parcela divergente (N/M) é reconhecido como duplicata quando nome e valor coincidem.
- Server Actions: nova classe de erro `ActionError` que preserva mensagens acionáveis ao usuário (ex.: "Crie uma pessoa admin antes de definir um saldo inicial") em vez de genéricas.
- Lançamentos: quando o seletor de conta está vazio, um botão `Criar conta` abre o cadastro de nova conta sem sair do formulário — a conta criada é adicionada à lista e selecionada automaticamente no lançamento.
- Lançamentos: ao usar as formas de pagamento `Dinheiro` ou `Pré-Pago | VR/VA`, o cadastro inline pré-seleciona o tipo de conta correspondente.

### Corrigido
- Segurança: domínios de imagem do otimizador do Next restritos à whitelist (`lh3.googleusercontent.com`, `img.logo.dev`), eliminando SSRF via `/_next/image`.
- Segurança: CSP reforçada com `object-src 'none'`, `base-uri 'self'` e `form-action 'self'`.
- Segurança: `saveCategoryMappings` e `saveReconciliationAliasAction` agora validam que categorias/pessoas referenciadas pertencem ao usuário (evita referências cross-tenant).
- Segurança: rotas de API autenticadas (`/api/auth/device/tokens`, `/api/logo/mapping`) respondem `401` em vez de redirect.
- Segurança: `fetchCardData` não carrega mais o ciphertext da senha de PDF do cartão — apenas o booleano.
- Importação: `sendPayerSummaryAction` passa a registrar erros em produção (antes só em desenvolvimento).
- Mensagens de erro migradas para pt-BR ("Categoria" em vez de "Category").

### Alterado
- Performance: índice composto `user_id + role` em `pagadores`, acelerando `getAdminPayerId` no caminho mais quente do app.
- Importação: refatoração da análise com IA para permitir retry e progresso por lote.

## [2.7.12] - 2026-06-30

Esta versão corrige a seleção de faturas e períodos em popovers usados dentro de diálogos, alinhando esses componentes ao mesmo comportamento seguro aplicado recentemente aos seletores de data.

### Corrigido
- Lançamentos: o seletor inline de fatura volta a aceitar cliques no mês em diálogos de criação/edição e no modal de múltiplos lançamentos.
- Períodos: botões internos do seletor mensal agora são explicitamente `type="button"`, evitando submits acidentais quando o componente aparece dentro de formulários.
- Interface: popovers de período e escolha de logo de estabelecimento passam a usar modo modal quando podem aparecer sobre diálogos, preservando foco e clique.

## [2.7.11] - 2026-06-28

Esta atualização melhora a leitura diária dos lançamentos e deixa a nova visualização opcional, mantendo a possibilidade de voltar ao formato anterior quando a lista agrupada não for a melhor escolha para o usuário.

### Adicionado
- Preferências: nova opção `Agrupar por data` em Ajustes > Preferências > Lançamentos para alternar entre a lista agrupada por data e a visualização anterior.
- Lançamentos: a lista agora pode exibir uma barra de data por grupo no formato `TER, 26 JUN 2026`, reunindo os lançamentos daquele dia.

### Alterado
- Lançamentos: quando o agrupamento por data está ativo, os cards e linhas deixam de repetir a data em cada item, reduzindo ruído visual e mantendo vencimentos de boleto como informação do lançamento.
- Lançamentos: a preferência de agrupamento por data é aplicada nas listagens principais, extratos de conta, faturas de cartão, detalhes de pessoa e detalhes de categoria.
- Interface: checkboxes passam a usar um visual mais compacto.
- Documentação: o README agora cita o agrupamento por data entre as opções de personalização.

### Corrigido
- Lançamentos: o seletor de data em modais de criação e edição volta a aceitar a data selecionada no calendário.

## [2.7.10] - 2026-06-27

Esta versão ajusta a experiência de leitura dos lançamentos parcelados após antecipações, permitindo esconder parcelas já liquidadas por antecipação sem perder o histórico quando ele ainda for necessário.

### Adicionado
- Ajustes: nova preferência `Ocultar parcelas antecipadas` para remover da tabela lançamentos marcados como parcela antecipada.

### Alterado
- Lançamentos: a preferência passa a ser aplicada nas listagens principais, extratos de conta, faturas de cartão, detalhes de pessoa, detalhes de categoria e exportação de lançamentos, preservando paginação e contagens visíveis.

## [2.7.9] - 2026-06-21

Esta versão torna a publicação mais previsível ao separar a validação contínua da entrega de versões oficiais. Pull requests e a branch principal continuam sendo verificadas, enquanto imagens Docker e releases passam a ser produzidas somente a partir de uma tag SemVer validada.

### Alterado
- CI: pull requests e pushes na `main` agora executam geração de tipos, verificação TypeScript, lint e build sem publicar imagens.
- Releases: tags `vX.Y.Z` agora validam sua correspondência com o `package.json` e o `CHANGELOG.md` antes de publicar as imagens Docker e criar a GitHub Release.
- Docker: as tags versionadas e `latest` passam a ser publicadas exclusivamente por releases oficiais, depois das verificações de qualidade.

## [2.7.8] - 2026-06-21

Esta versão deixa documentos e comprovantes mais fáceis de guardar e encontrar sem tirar o foco da rotina financeira. Agora é possível manter arquivos junto às notas, consultar a galeria por pessoa com identificação visual e abrir uma categoria diretamente das tendências do dashboard, sempre preservando o contexto do período selecionado.

### Adicionado
- Anotações: itens do tipo `Nota` agora aceitam anexos PDF, JPEG, PNG e WebP na criação e na edição, com consulta e download nos detalhes e respeito ao limite configurado pelo usuário.
- Anexos: a galeria agora oferece filtro por pessoa, incluindo a pessoa principal, pessoas específicas e uma visão consolidada de todas as pessoas.

### Alterado
- Anexos: os cards da galeria agora identificam a pessoa vinculada ao lançamento e o filtro exibe os respectivos avatares, preservando o contexto quando vários responsáveis são exibidos.
- Dashboard: os nomes no widget `Tendências de categorias` agora levam aos detalhes da categoria mantendo o período selecionado.

## [2.7.7] - 2026-06-20

Esta versão faz ajustes pontuais de leitura nos resumos financeiros e no dashboard, reforçando a identidade visual de cartões e contas e deixando as listas dos widgets mais consistentes sem alterar a estrutura de navegação das páginas.

### Alterado
- Cartões e contas: os cabeçalhos dos resumos agora destacam melhor o logo, o nome da entidade e o período exibido.
- Dashboard: as listas dos widgets agora compartilham padrões de altura, espaçamento, alinhamento e truncamento para melhorar a leitura de valores, status e metadados.

## [2.7.6] - 2026-06-20

Esta versão melhora dois fluxos importantes: a importação de planilhas fica mais esperta ao reconhecer categorias já informadas no arquivo, e lançamentos avulsos podem ser reorganizados como parcelamentos ou recorrências sem precisar recriá-los manualmente.

As funcionalidades desta versão foram desenvolvidas originalmente por Yuri Argolo (`yurnasg`) e adaptadas para integração ao projeto principal.

### Adicionado
- Importação: planilhas XLS/XLSX agora aceitam a coluna `Categoria` no template e tentam mapear automaticamente o valor para uma categoria existente compatível com o tipo do lançamento.
- Lançamentos: lançamentos à vista agora podem ser convertidos em recorrentes diretamente pelo menu de ações.
- Lançamentos: lançamentos à vista de cartão de crédito agora podem ser convertidos em uma série parcelada informando o total de parcelas.

### Alterado
- Lançamentos: conversões para séries respeitam faturas pagas e limite disponível do cartão antes de criar novos movimentos.

## [2.7.5] - 2026-06-13

Esta versão faz um polimento pontual no dashboard, deixando os widgets mais explicativos, consistentes e confiáveis quando há listas maiores ou informações complementares para revisar.

### Alterado
- Dashboard: os indicadores percentuais de faturas por pessoa, despesas por categoria, receitas por categoria e tendências de categorias agora deixam explícito que a comparação é contra o mês anterior.
- Dashboard: pequenos ajustes visuais em widgets melhoram espaçamento, bordas e leitura de itens financeiros.

### Corrigido
- Dashboard: o widget `Lançamentos por categoria` agora recalcula corretamente o overflow quando a lista muda e volta a exibir o botão `Expandir` em listagens grandes.
- Relatórios: em `/reports/installment-analysis`, os cards de parcelamentos agora exibem o ícone de observação ao lado do nome do lançamento quando há anotação cadastrada.

## [2.7.4] - 2026-06-09

Esta versão corrige o fluxo de revisão de lançamentos compartilhados para que o acesso somente leitura proteja os dados originais sem impedir que a pessoa copie movimentos para a própria conta.

### Corrigido
- Pessoas: lançamentos de uma pessoa compartilhada em modo somente leitura agora podem ser selecionados e importados para a conta do usuário logado, tanto individualmente quanto em lote, mantendo edição e remoção bloqueadas no lançamento original.

## [2.7.3] - 2026-06-05

Esta versão melhora pequenos pontos de leitura e configuração para o uso diário e self-hosted. As faturas pagas ficam mais fáceis de identificar na lista de cartões, a configuração de origins confiáveis do Better Auth passa a ficar documentada para Docker e túneis, o dashboard corrige a leitura de tempo dos pré-lançamentos e as dependências seguem atualizadas sem quebrar o build da imagem.

### Adicionado
- Cartões: a lista de cartões agora exibe a etiqueta `Paga` ao lado do valor da fatura atual quando ela já foi quitada.
- Self-hosting: adicionada a variável `BETTER_AUTH_TRUSTED_ORIGINS` ao `.env.example`, ao `docker-compose.yml` e ao README para permitir origins adicionais confiáveis em cenários com Cloudflare Tunnel, reverse proxy ou URLs diferentes de `BETTER_AUTH_URL`.

### Alterado
- Dependências: atualizados Next.js, React, Better Auth, AI SDK, AWS SDK, pdf.js e ferramentas de desenvolvimento usadas no build.

### Corrigido
- Dashboard: o widget `Pré-lançamentos` agora calcula o rótulo `há X` a partir da chegada do item ao OpenMonetis, evitando deslocamentos causados por timestamps de notificação enviados com timezone incorreto.
- Anexos: o preview de PDFs foi ajustado para a API atual do `pdfjs-dist`, evitando falha de TypeScript durante o build da imagem Docker.

## [2.7.2] - 2026-05-31

Esta versão atualiza as imagens de apresentação do OpenMonetis na landing page e no compartilhamento em redes sociais.

### Alterado
- Landing page: atualizadas as imagens de preview do dashboard e da versão PWA.
- Compartilhamento: ajustada a imagem usada nos metadados sociais da landing page.

## [2.7.1] - 2026-05-30

Esta versão melhora a clareza dos fluxos de lançamento e a experiência do dashboard. Boletos de receita agora diferenciam pagamentos de recebimentos, a navegação mensal ficou mais direta e o painel ganhou atalhos mais úteis com personalização simplificada.

### Adicionado
- Preferências: nova opção para exibir ou ocultar o card `Resumo da operação` no modal de lançamento.
- Navegação mensal: ao passar o mouse, focar ou clicar no período selecionado, agora é possível abrir um seletor e ir diretamente para outro mês.

### Alterado
- Documentação: o guia visual foi reescrito com os tokens, temas, componentes e práticas de acessibilidade atuais; o README agora apresenta a identidade visual e as preferências disponíveis.
- Dashboard: os cards de receitas e despesas agora oferecem um atalho discreto para abrir os lançamentos da pessoa principal filtrados pelo tipo e período.
- Dashboard: a configuração e a reordenação de widgets agora partem de uma única ação `Personalizar`, com controle de visibilidade durante a edição.
- Dashboard: em telas pequenas, os atalhos para receita, despesa e anotação foram agrupados no menu `Adicionar`.
- Dashboard: os títulos dos widgets agora usam sentence case para reduzir ruído visual.
- Dashboard: os widgets receberam uma revisão ampla de UX, com hierarquia visual mais clara, listas compactas, textos mais diretos, estados acessíveis e navegação interna consistente.
- Dashboard: o widget `Comportamento de pagamento` foi renomeado para `Distribuição de despesas`.
- Dashboard: limites de orçamento agora aparecem apenas no widget de despesas por categoria.
- Dashboard: o widget `Panorama de gastos` agora exibe todos os lançamentos sem filtro adicional por cartão.
- Navegação: o menu de finanças agora oferece submenus para abrir diretamente as faturas dos cartões e os extratos das contas ativas.
- Lançamentos: ao passar o mouse sobre `Filtros`, os filtros ativos agora aparecem em um painel compacto com remoção individual e ação para limpar todos de uma vez.

### Corrigido
- Dashboard: o saldo consolidado do widget `Minhas contas` não inclui mais contas inativas.
- Boletos: lançamentos de receita agora exibem ações e status como `Receber`, `Recebido` e `Recebido em`, enquanto despesas continuam usando `Pagar`, `Pago` e `Pago em`.
- Dashboard: o modal de baixa de boleto agora usa textos de recebimento e conta de destino para receitas.
- Calendário e pessoas: os detalhes de boletos de receita agora preservam a nomenclatura de recebimento.

## [2.7.0] - 2026-05-28

Esta versão amplia o OpenMonetis para quem usa o app todos os dias e para quem prefere mais controle sobre os próprios dados. Os Insights ganham novas opções de IA, incluindo modelos locais via Ollama, enquanto a autenticação fica mais confortável em dispositivos pessoais. Também entram melhorias práticas em contas, lançamentos compartilhados, filtros, relatórios e dashboard, deixando os fluxos financeiros mais completos e fáceis de revisar.

### Adicionado
- Autenticação: a tela de login agora tem a opção "Manter conectado neste dispositivo", usando a persistência nativa do Better Auth para evitar novo login ao reabrir o navegador ou PWA.
- Autenticação: novas variáveis `AUTH_SESSION_EXPIRES_IN_DAYS` e `AUTH_SESSION_UPDATE_AGE_HOURS` para configurar, em ambientes self-hosted, a duração e a renovação de sessões persistentes.
- Contas: o extrato de uma conta agora tem um atalho "Adicionar rendimento" ao lado de "Ajustar saldo", abrindo um modal simples com valor e data para criar uma receita paga na conta atual, com categoria `Rendimentos`, forma de pagamento `Transferência bancária` e pessoa admin.
- Insights: adicionado suporte ao provider MiniMax via `vercel-minimax-ai-provider`, incluindo os modelos M2.7, M2.7 Highspeed, M2.5, M2.5 Highspeed, M2.1, M2.1 Highspeed e M2.
- Insights: adicionado suporte ao provider Ollama via endpoint OpenAI-compatible, com modelos sugeridos `llama3.2`, `llama3.1`, `qwen2.5` e `mistral`, além de input para qualquer modelo instalado localmente.
- Configuração: adicionadas as variáveis `MINIMAX_API_KEY`, `OLLAMA_BASE_URL` e `OLLAMA_API_KEY` aos exemplos de ambiente, ao assistente de setup e à documentação.
- Dependências: adicionada `@ai-sdk/openai-compatible` para integrar provedores compatíveis com a API da OpenAI, incluindo Ollama.
- Lançamentos: o campo "Dividir com" agora permite selecionar múltiplas pessoas e exibe um campo de valor para cada participante escolhido.
- Lançamentos: o modal de criação e edição agora exibe um card compacto de resumo da operação abaixo dos anexos, incluindo forma de pagamento, destino, categoria, pessoas, valores divididos e quantidade de lançamentos que serão criados.

### Alterado
- Contas: o modal "Adicionar rendimento" usa o mesmo seletor de data do modal de lançamentos e os botões de rendimento e ajuste de saldo agora exibem tooltip.
- Categorias: o header de `/categories/[categoryId]` agora usa três blocos de métrica alinhados para total do mês selecionado, total do mês anterior e variação.
- Dashboard: o botão expansível dos widgets passou de "Ver tudo" para "Expandir", com visual secundário e gradiente inferior mais compacto para diferenciar melhor a ação de abrir o modal dos links que navegam para páginas completas.
- Insights: a resolução de modelos foi centralizada em `model-provider.ts`, reduzindo ramificações na action de geração e preservando OpenAI, Anthropic, Google, MiniMax e OpenRouter.
- Insights: o aviso de privacidade agora diferencia providers externos de providers locais como Ollama.
- Lançamentos: o filtro de categorias agora separa as opções em grupos de `Despesas` e `Receitas`, preservando ícones e busca dentro do seletor.
- Lançamentos: a configuração de divisão foi movida para um modal dedicado e minimalista, com seleção direta de participantes, divisão igual e conferência do total distribuído.
- Lançamentos: a validação de divisão agora aceita uma lista de participações, exige pessoas distintas e confere se a soma dos valores bate com o total do lançamento.
- Lançamentos: os textos de edição de lançamentos divididos foram ajustados para tratar divisões com mais de duas pessoas.
- Lançamentos: o card "Dividir lançamento" agora mostra avatares discretos antes dos nomes das pessoas selecionadas e remove as vírgulas entre os nomes no resumo.
- Relatórios: em `/reports/category-trends`, o seletor de categorias não exibe mais a ação `Todas`; quando há seleção ativa, mostra apenas `Limpar seleção` e resume múltiplas escolhas pela contagem.
- Relatórios: em `/reports/category-trends`, as tabelas agora usam os cabeçalhos `Categoria Despesa` e `Categoria Receita` e não exibem mais o ponto colorido antes do nome da categoria.

### Corrigido
- Categorias: em `/categories/[categoryId]`, o percentual de variação do header agora aparece sem `+` quando já há uma etiqueta indicando aumento, queda ou estabilidade.
- Dashboard: os modais "Ver tudo" dos widgets agora reservam espaço para a barra de rolagem, evitando que ela fique sobreposta aos valores alinhados à direita.
- Insights: o seletor de modelo do OpenRouter mantém o provider selecionado enquanto o usuário digita um modelo customizado sem `/`, evitando voltar automaticamente para o provider padrão.
- Relatórios: em `/reports/category-trends`, a busca do seletor de categorias agora pesquisa pelo nome da categoria, e não apenas pelo ID interno, incluindo correspondência sem acentos.

## [2.6.4] - 2026-05-23

Esta versão reúne o polimento final antes da próxima publicação: melhora o fluxo de antecipação de parcelas, deixa os dialogs de lançamentos mais seguros e consistentes, e incorpora as contribuições vindas dos PRs abertos para nomes de logos e ajustes no cadastro de transações.

### Adicionado
- Logos: adicionado um dicionário de nomes de exibição para logos, com busca normalizada sem acentos e fallback para o comportamento anterior quando não houver mapeamento específico (PR #69).
- Lançamentos: o dialog de adicionar múltiplos lançamentos agora pede confirmação antes de descartar alterações não salvas ao fechar ou cancelar (PR #70).

### Alterado
- Lançamentos: o modal "Histórico de Antecipações" agora segue o padrão do modal de detalhes, com `Fechar` e `Desfazer Antecipação` no rodapé, contagem dentro do conteúdo e cards de antecipação reorganizados em blocos mais escaneáveis.
- Lançamentos: a antecipação de parcelas agora só permite selecionar parcelas futuras ao período escolhido, evitando antecipar a parcela do próprio mês sem bloquear parcelas seguintes da mesma compra.
- Lançamentos: ao criar uma antecipação, o cache do histórico da série agora é invalidado e o modal refaz a busca ao abrir.
- Lançamentos: ao adicionar uma nova linha no dialog de múltiplos lançamentos, a data passa a seguir a última transação informada em vez de voltar para a data atual (PR #72).

### Corrigido
- Lançamentos: ajustado o espaçamento horizontal da área rolável do dialog de adicionar transação para preservar o alinhamento dos campos e botões (PR #71).

## [2.6.3] - 2026-05-22

Esta versão concentra os ajustes feitos depois da `2.6.2` em um único ciclo público. O foco está em dar mais precisão aos filtros de lançamentos por período real de compra e em polir a análise de parcelas para priorizar parcelamentos mais próximos da quitação sem causar saltos visuais nos cards.

### Adicionado
- Lançamentos: o drawer de filtros agora permite informar data inicial e data final para filtrar a tabela por `data_compra`.

### Alterado
- Lançamentos: quando um intervalo de datas está ativo, a consulta server-side deixa de limitar os dados a um único mês e usa o intervalo real de compra, mantendo paginação e exportação alinhadas ao que aparece na tabela.
- Relatórios: os cards de `/reports/installment-analysis` agora são ordenados pelo percentual pago em ordem decrescente, mantendo a data da compra como critério de desempate.
- Relatórios: em `/reports/installment-analysis`, o contador de parcelas selecionadas agora aparece discretamente no botão "detalhes", sem criar uma área extra no corpo do card.

### Corrigido
- Relatórios: selecionar parcelas em um card de `/reports/installment-analysis` não força mais os outros cards da mesma linha a reservarem espaço vazio para o resumo de seleção.

## [2.6.2] - 2026-05-21

Esta versão corrige o build da imagem Docker depois da atualização para `pnpm@11.1.3`. A etapa de dependências dentro do Docker não recebia a configuração do workspace, então o install congelado falhava ao comparar os `overrides` e as políticas de build com o lockfile.

### Corrigido
- Docker: o `Dockerfile` agora usa `pnpm@11.1.3` em todos os estágios e copia `pnpm-workspace.yaml` antes do `pnpm install --frozen-lockfile`, garantindo que `overrides` e `allowBuilds` sejam aplicados também no build da imagem.

## [2.6.1] - 2026-05-21

Esta versão corrige o pipeline de publicação após o salto para a `2.6.0`. O build do GitHub Actions falhava antes mesmo de instalar as dependências porque o workflow ainda fixava uma versão antiga do `pnpm`, enquanto o projeto já declarava `pnpm@11.1.3` no `packageManager`.

### Corrigido
- CI: o workflow de build deixou de fixar uma versão diferente do `pnpm`, usando a versão declarada em `packageManager` para evitar conflito no `pnpm/action-setup`.
- CI: a política de builds do `pnpm` foi migrada para `allowBuilds`, permitindo explicitamente os scripts necessários de `core-js`, `esbuild`, `sharp` e `unrs-resolver` durante o install no GitHub Actions.

## [2.6.0] - 2026-05-21

Esta versão implementa melhorias pensadas para o uso real do dia a dia. O OpenMonetis passa a lidar melhor com parcelamentos que já começaram, recupera atalhos importantes no extrato, deixa a revisão de importações mais precisa e dá mais controle para quem mantém uma instância self-hosted. Também entram correções de consistência no dashboard, em cartões, no tratamento da categoria `Pagamentos` e nas datas vindas de planilhas.

### Adicionado
- Autenticação: nova variável `DISABLE_SIGNUP=true` para bloquear novos cadastros. Quando ativa, a tela de cadastro deixa de aparecer na navegação, `/signup` redireciona para login/dashboard e a API de signup responde `403`.
- Lançamentos: compras parceladas agora podem começar em uma parcela intermediária, como `5 de 10`. O sistema gera apenas as parcelas restantes e preserva o cálculo do valor unitário com base no total original.
- Logos: adicionado o logo da Bipa à biblioteca local de marcas.
- Relatórios: a análise de parcelas agora separa parcelas acompanhadas daquelas que ficaram fora do acompanhamento quando o parcelamento começa no meio da série.

### Alterado
- Contas: a página de extrato em `/accounts/[accountId]` voltou a exibir os botões "Nova Receita" e "Nova Despesa", alinhando o fluxo com as demais telas de lançamentos.
- Cartões: os cards de `/cards` agora mostram o valor da fatura do mês atual junto dos indicadores de limite. O limite utilizado passa a considerar faturas em aberto, não apenas o status interno do lançamento.
- Lançamentos: ao criar um lançamento a partir do extrato de uma conta, o diálogo já abre com essa conta selecionada como destino padrão.
- Importação: os controles globais da revisão de extrato foram realinhados à esquerda, com espaçamento mais compacto e larguras mais consistentes.

### Corrigido
- Dashboard: o widget "Status de Pagamento" voltou a mostrar corretamente os valores em "A Pagar", somando despesas pelo valor absoluto e mantendo reembolsos como abatimento.
- Importação: datas vindas de planilhas agora preservam o dia informado no Excel, evitando que `20/05/2026` apareça como `19/05/2026` em fusos como `America/Sao_Paulo`.
- Importação: o seletor de categoria por linha agora mostra apenas categorias compatíveis com o tipo detectado do lançamento, separando receitas e despesas durante a revisão do extrato.
- Importação: cada linha da revisão de extrato agora permite escolher uma pessoa específica, enquanto o campo global continua servindo como atalho para aplicar a pessoa nos lançamentos selecionados.
- Lançamentos: despesas comuns na categoria `Pagamentos` voltaram a poder ser editadas, removidas, copiadas e importadas. A proteção continua valendo apenas para pagamentos automáticos de fatura com nota técnica `AUTO_FATURA:`.

### Dependências
- Stack core: `pnpm` 10.33.0 → 11.1.3.
- Auth: `better-auth` e `@better-auth/passkey` 1.6.10 → 1.6.11.
- AI SDKs: `@ai-sdk/anthropic` 3.0.76 → 3.0.78, `@ai-sdk/google` 3.0.71 → 3.0.75, `@ai-sdk/openai` 3.0.63 → 3.0.64 e `ai` 6.0.177 → 6.0.185.
- AWS: `@aws-sdk/client-s3` e `@aws-sdk/s3-request-presigner` 3.1045.0 → 3.1050.0.
- UI e dados: `@tanstack/react-query` 5.100.9 → 5.100.11, `date-fns` 4.1.0 → 4.2.1, `jspdf-autotable` 5.0.7 → 5.0.8, `pg` 8.20.0 → 8.21.0 e `react-day-picker` 10.0.0 → 10.0.1.
- Dev tooling: `@types/node` 25.6.2 → 25.9.1, `@types/react` 19.2.14 → 19.2.15, `knip` 6.12.2 → 6.14.1, `tsx` 4.21.0 → 4.22.3 e novo `babel-plugin-react-compiler` 1.0.0.

## [2.5.7] - 2026-05-14

Esta versão faz um polimento visual no relatório de análise de parcelas, deixando o estabelecimento como referência principal do card e mantendo o cartão visível de forma mais discreta no contexto da compra.

### Alterado
- Relatórios: em `/reports/installment-analysis`, os cards de parcelas passam a usar o logo do estabelecimento como avatar principal; o logo do cartão agora aparece menor ao lado do nome do cartão, tanto no card quanto no modal de detalhes.
- Relatórios: a página de análise de parcelas pré-carrega os mapeamentos de logos de estabelecimentos para evitar troca visual após o primeiro render.
- Lançamentos: o campo de anexos no modal agora aceita arquivos colados com `Ctrl+V`, mantendo o botão para buscar arquivos normalmente.
- Lançamentos: o modal agora usa uma única área interna de rolagem, com cabeçalho e rodapé estáveis, reduzindo travadas ao rolar e ao abrir "Condições, anotações e anexos".
- Anotações: tarefas agora podem ser editadas inline no modal "Atualizar anotação"; clicar no texto abre o input e o botão de remover vira botão de salvar naquela linha.

### Corrigido
- Relatórios: o join com cartões na análise de parcelas agora também valida `cards.userId`, mantendo o filtro de ownership explícito na consulta.

## [2.5.6] - 2026-05-07

Esta versão entrega um conjunto de melhorias em torno do fluxo de lançamentos: filtros mais úteis, divisão por porcentagem, indicador de orçamento dentro do modal e correção de um bug em totais por pessoa que considerava contas excluídas do saldo. Também inclui ajustes de robustez no display da calculadora (sem mais overflow do modal com valores longos) e o fix do cache de RSC nos filtros multi-seleção.

### Adicionado
- Lançamentos: filtro por faixa de valor (mín/máx) com debounce e persistência via query string (`amountMin`/`amountMax`).
- Lançamentos: botão "Limpar" discreto ao lado do botão "Filtros", visível apenas quando há filtros ativos.
- Modal de lançamento: toggle compacto R$/% no card "Dividir lançamento", permitindo distribuir o valor por porcentagem entre as pessoas. Cada input em modo % exibe o valor convertido em R$ logo abaixo, no mesmo padrão visual do `InlinePeriodPicker`.
- Modal de lançamento: indicador de orçamento ao lado do nome da categoria selecionada, mostrando `R$ gasto de R$ orçado (%)` com cores semânticas (verde / âmbar / vermelho) conforme o consumo. Suprimido quando o input divide a linha com o tipo de transação (caso pré-lançamentos). Implementado via `getCategoryBudgetSummaryAction` e `fetchCategoryBudgetSummary` em `features/budgets`.

### Alterado
- Calculadora: display com tamanho de fonte adaptativo (de `text-3xl` a `text-sm`) conforme o comprimento da expressão, mais `truncate` funcional via `min-w-0` nos containers flex. Resolve o overflow do modal com valores muito longos (ex: `9.999.999.999 × 9.999.999.999`).

### Corrigido
- Pessoas: "Totais do mês" em `/payers/[id]` deixa de somar lançamentos vinculados a contas marcadas como `excludeFromBalance` (ex: "Ajuste de saldo"). Adicionado `excludeTransactionsFromExcludedAccounts()` em 6 queries de `src/shared/lib/payers/details.ts`.
- Orçamentos: `fetchBudgetsForUser` e `fetchCategoryBudgetSummary` agora respeitam o filtro de contas excluídas do saldo, alinhando o gasto exibido na tela de Orçamentos com o badge de orçamento dentro do modal de lançamento.
- Lançamentos: tabela de resultados agora reflete corretamente a remoção de um valor em filtros multi-seleção (Pessoa, Conta/Cartão, Categoria, Condição, Forma de Pagamento). Adicionado `router.refresh()` em `handleMultiFilterChange` para invalidar o cache de segmento do router (issue #54).

### Dependências
- Stack core: `next` 16.2.4 → 16.2.6, `react`/`react-dom` 19.2.5 → 19.2.6.
- UI: `react-day-picker` 9 → 10 (major), `tailwindcss` / `@tailwindcss/postcss` 4.2.4 → 4.3.0, `tailwind-merge` 3.5.0 → 3.6.0.
- Auth: `better-auth` 1.6.9 → 1.6.10 e `@better-auth/passkey` 1.6.9 → 1.6.10.
- AI SDKs: `@ai-sdk/anthropic` 3.0.74 → 3.0.76, `@ai-sdk/google` 3.0.67 → 3.0.71, `@ai-sdk/openai` 3.0.60 → 3.0.63, `ai` 6.0.175 → 6.0.177.
- AWS: `@aws-sdk/client-s3` e `@aws-sdk/s3-request-presigner` 3.1042.0 → 3.1045.0.
- E-mail: `resend` 6.12.2 → 6.12.3.
- Dev tooling: `@biomejs/biome` 2.4.14 → 2.4.15, `knip` 6.11.0 → 6.12.2, `@types/node` 25.6.0 → 25.6.2.

## [2.5.5] - 2026-05-06

Esta versão melhora a navegação por históricos e lançamentos. O changelog ganhou uma linha do tempo mais leve, colapsável e fácil de escanear; os filtros de lançamentos passam a aceitar múltiplas pessoas, categorias, formas de pagamento, condições e contas/cartões na mesma busca; e os diálogos adotam as animações compartilhadas do design system. Também há pequenos polimentos de texto e layout para deixar a interface mais consistente.

### Adicionado
- Lançamentos: filtros multi-seleção para condição, forma de pagamento, pessoa, categoria e conta/cartão, permitindo combinar vários valores no mesmo filtro (query string passa a aceitar múltiplos valores por chave).
- Changelog: parser passou a inferir o tipo de bump (major/minor/patch) a partir da numeração e a extrair o parágrafo de resumo abaixo do cabeçalho de versão; novo arquivo `src/features/settings/lib/changelog-types.ts` consolidando os tipos compartilhados.
- UI: dependência `tw-animate-css` para usar as mesmas animações utilitárias já presentes nos componentes shadcn/ui.

### Alterado
- Changelog: visual da página reformulado para linha do tempo com resumo sempre visível, detalhes colapsáveis por versão, agrupamento por mês e marcadores visuais por tipo de bump; componente migrado para `"use client"` com `Collapsible` e abertura via âncora (`#vX-Y-Z`).
- Lançamentos: botões "Nova Receita" e "Nova Despesa" agora usam os próprios triggers do `TransactionDialog` (via prop `createSlot`), reduzindo estado manual na página e eliminando o fluxo `setCreateOpen` + `transactionTypeForCreate`.
- Diálogos: animações customizadas em CSS (`@keyframes dialog-in/out` e `overlay-in/out`) substituídas pelas classes utilitárias compartilhadas em `Dialog`/`DialogOverlay` (`data-[state=open]:animate-in`, `zoom-in-95`, `fade-in-0`).
- BulkActionDialog: label do escopo "Todas as pessoas" passa a indicar a parcela atual (`Todas as pessoas desta parcela (N/Total)`) com descrição mais clara sobre o efeito da ação.
- Checkbox: `RiCheckLine`/`RiSubtractLine` agora herdam `text-current` para alinhar com a cor do indicator nativo.
- Landing page: remoção de fundos alternados (`bg-muted/40`) nas seções "Funcionalidades", "Stack" e "Para quem é" para uma leitura visual mais limpa.
- Navbar: aviso de atualização passa a usar o texto "Versão X disponível".

## [2.5.4] - 2026-05-06

Esta versão é uma faxina arquitetural de larga escala sem nenhuma mudança visível ao usuário. Removido código morto, padronizamos identificadores em inglês conforme a convenção do projeto, simplificamos o barrel de Server Actions e consolidamos os arquivos de helpers/queries soltos nas raízes das features dentro de pastas `lib/`. O resultado é uma estrutura previsível e consistente entre features (`actions.ts`, `queries.ts`, `actions/`, `components/`, `hooks/`, `lib/`) e um saldo líquido de −428 linhas de código com zero impacto em comportamento, performance ou banco de dados.

### Alterado
- Padronização da estrutura de `transactions/`: 14 helpers soltos na raiz movidos para `lib/`; barrel `actions.ts` reduzido de 76 linhas de wrappers redundantes para 14 linhas de re-exports puros; `anticipation-actions.ts` movido para `actions/anticipation.ts`.
- Reorganização de `dashboard/`: 8 helpers soltos consolidados em `dashboard/lib/`; orquestradores (`fetch-dashboard-data.ts`, `page-data-queries.ts`) permanecem na raiz como entry points.
- Reorganização de `reports/`: 5 query files na raiz consolidados em `reports/lib/`.
- Reorganização de `payers/`: god file `detail-actions.ts` (21KB) e `detail-queries.ts` movidos para `payers/lib/`.
- `shared/components/`: 9 dos 16 componentes soltos agrupados em 3 novas subpastas temáticas (`brand/`, `widgets/`, `feedback/`).
- `shared/lib/fetch-json.ts` movido para `shared/utils/fetch-json.ts` (categorização correta — utilitário genérico de transporte HTTP).
- Padronização EN dos identificadores remanescentes: 4 constantes globais (`LANCAMENTOS_*` → `TRANSACTIONS_*`), 12 tipos/interfaces (`Lancamento*`/`Pagador*`/`Estabelecimento*` → equivalentes em EN), 13 funções/components exportados (`fetchPagador*`, `EstabelecimentoInput`, `PagadorInfoCard`, etc.), 5 props cross-file (`preLancamentosCount` → `inboxPendingCount`, etc.).
- Server Actions de `insights/` simplificadas: barrel reduzido para re-exports puros.
- Mantidas intencionalmente em PT-BR conforme exceção do `CLAUDE.md`: variáveis locais (`pagador`, `categoria`, `lancamento`), accessor key `pagadorName` (persistida em preferências do usuário), strings de UI.

### Removido
- 14 funções/constantes mortas verificadas via `grep` em todo o repo: `validateCategoriaOwnership`, `getInstallmentAnticipationsAction`, `getAnticipationDetailsAction`, `formatDecimalForDb`, `currencyFormatterNoCents`, `optionalDecimalSchema`, `formatMonthLabel`, `getGoalProgressStatusColorClass`, `MONTH_PERIOD_PARAM`, `calculateRemainingInstallments`, e 5 funções `fetch*` não usadas em `inbox/queries.ts`.
- 1 tipo morto: `ImportRow` em `transactions/actions/import-action.ts`.
- 2 tipos órfãos consequentes: `InstallmentAnticipationWithRelations`, `GoalProgressStatus` (este último convertido em interno).
- ~30 `export` keywords desnecessários (símbolos usados apenas no próprio arquivo) — visibilidade reduzida sem mudar comportamento.
- Re-exports mortos em barrels: `EstablishmentLogoPicker` em `entity-avatar/index.ts`, `CategoryReportSkeleton` e `WidgetSkeleton` em `skeletons/index.ts`, `toNameKey` em `establishment-logo-queries.ts`.
- Arquivo `features/reports/types.ts` (barrel inteiro era órfão — todos os 5 tipos eram importados direto de `@/shared/lib/types/reports`).

## [2.5.3] - 2026-05-05

Esta versão foca em polimento do diálogo de detalhes do lançamento, refresh visual da linha do tempo de parcelas e limpeza terminológica em torno de contas/cartões inativos. O diálogo de detalhes ganhou logo da conta/cartão, ícone colorido por categoria e avatar do responsável; a barra de progresso de parcelas foi redesenhada num layout horizontal compacto; e o widget "Minhas Contas" do dashboard passou a ocultar automaticamente contas marcadas como inativas. Internamente, o termo "arquivadas" foi padronizado como "inativas" nas tabs de contas e cartões, surgiram constantes compartilhadas para formas de pagamento liquidáveis e um helper `isAccountInactive`, e o seed de mock data ganhou cobertura mais realista (novas pessoas, contas, cartões e assinaturas recorrentes).

### Adicionado
- Logo da conta/cartão, ícone colorido por categoria e avatar do responsável no diálogo de detalhes do lançamento.
- Constantes `SETTLEABLE_PAYMENT_METHODS` e `CREDIT_CARD_PAYMENT_METHOD` em `features/transactions/constants.ts`.
- Helper `isAccountInactive(status)` em `shared/lib/accounts/constants.ts`, reaproveitado em `account-card.tsx` e `my-accounts-widget.tsx`.

### Alterado
- Widget "Minhas Contas" do dashboard agora oculta contas inativas (filtra antes de aplicar a regra de "não consideradas") e ajusta o empty state quando o usuário só tem contas inativas.
- Linha do tempo de parcelas (`InstallmentTimeline`) redesenhada: layout horizontal com barra de progresso, datas de compra e quitação alinhadas nas pontas e contador "N restante(s)" / "Última parcela" abaixo.
- Diálogo de detalhes do lançamento: badge de status "Pendente" virou "Em aberto" com variante `info`, "Resumo" virou "Total" e ID do lançamento passou a exibir o UUID completo em fonte monoespaçada (sem truncar).
- Tabs em contas e cartões: "Arquivadas/Arquivados" renomeadas para "Inativas/Inativos".
- Legenda do calendário envolvida em `Card` para destacar visualmente do conteúdo da página.
- Páginas `cards`, `categories`, `inbox`, `notes`, `payers` perderam `items-start` no `<main>` (alinhamento natural à largura total); `calendar` ajustou gap de 3 para 4.
- Tabela de lançamentos: extraído IIFE de payment-method dos botões de liquidação com as novas constantes compartilhadas; bloco logo+label da coluna Conta/Cartão deduplicado via reuso de variável JSX; removido `capitalize` redundante do label "Venc.".
- Mock data renovado em `scripts/mock-data.ts`: novas pessoas (Mario), novas contas (Itaú Personnalité, Banco Inter), novo cartão Inter Black, e cobertura mais ampla de assinaturas recorrentes (Vivo, Sabesp, Disney+, HBO Max, Amazon Prime, OpenAI, Apple iCloud, Notion, YouTube Premium).

### Removido
- Comentário narrativo `{/* Opções de Antecipação */}` em `transactions-columns.tsx`.
- Helper local `shortTransactionId` em `transaction-details-dialog.tsx` (substituído pela exibição do UUID completo).

## [2.5.2] - 2026-05-04

Esta versão traz melhorias visuais e de usabilidade em contas, lançamentos, orçamentos, cartões e anotações: novos tipos de conta, ícones no seletor, feedback visual de limite excedido nas progress bars e refinamentos nos ícones de tarefas em anotações.

### Adicionado
- Novos tipos de conta `"Dinheiro"` e `"Outros"` na lista padrão do diálogo de contas (issue #50).
- Ícones por tipo de conta no seletor (Conta Corrente, Poupança, Carteira Digital, Investimento, Pré-Pago, Dinheiro, Outros).
- Filtro automático: ao selecionar `"Dinheiro"` como forma de pagamento em lançamentos, o select de conta exibe apenas contas do tipo `"Dinheiro"`.
- Sinal `+` no valor de transferências recebidas na tabela de lançamentos (mantém cor azul).

### Alterado
- Forma de pagamento de novas transferências entre contas alterada de `"Pix"` para `"Transferência bancária"`.
- Progress bar de orçamentos excedidos agora exibe indicador e fundo na cor `destructive`.
- Progress bar de cartões com 100% do limite utilizado agora exibe indicador e fundo na cor `destructive`.
- Ícone de tarefa não concluída no card e no modal de detalhes de anotações substituído por `RiSubtractLine` (locais sem interação de marcação).

## [2.5.1] - 2026-05-04

Versão de correção pontual focada na exibição do indicador de anexo nas tabelas de lançamentos da fatura do cartão. Em `/cards/[cardId]/invoice`, lançamentos com anexos não mostravam o ícone porque o fetcher dedicado da fatura não calculava o flag `hasAttachments`. A primeira tentativa de adicionar o EXISTS via `extras` na query relacional gerou SQL inválido (Drizzle re-aliasava `transactionAttachments.transactionId` para o alias da tabela externa). A correção definitiva troca o fetcher pela função compartilhada `fetchTransactionsWithRelations` de `features/transactions`, que já implementa o EXISTS corretamente via `select`.

### Corrigido
- Ícone de anexo voltou a aparecer na tabela de lançamentos da fatura do cartão (`/cards/[cardId]/invoice`). `fetchCardTransactions` em `features/invoices/queries.ts` agora delega para `fetchTransactionsWithRelations`, garantindo que o flag `hasAttachments` seja preenchido com a mesma EXISTS subquery usada no restante do app.

## [2.5.0] - 2026-05-01

Esta versão melhora o fechamento de faturas, a correção de lançamentos já registrados e a conferência de saldos contra o extrato do banco. O novo **ajuste de fatura** fecha a conta entre o total calculado pelo sistema e o valor real cobrado pelo banco, sem exigir que o usuário reabra lançamentos individuais. A mesma ideia foi estendida para **contas correntes**: na página do extrato, ao lado de "Saldo ao final do período", o usuário informa o saldo real e o sistema cria (ou atualiza) um lançamento de ajuste no período visualizado. Também entra o fluxo de **reembolso** para despesas à vista: pelo menu de ações do lançamento, o usuário informa a data do reembolso e o sistema cria uma receita espelhada no extrato ou na fatura correta. O widget de boletos do dashboard ganhou paridade com o widget de faturas — confirmação de pagamento agora pede conta de origem e data antes de quitar o boleto. Por fim, o **limite do cartão** passou a ser obrigatório e o sistema bloqueia despesas em cartão que ultrapassem o limite disponível, retornando uma mensagem com o valor exato disponível. As operações mantêm rastro no lançamento gerado e respeitam a proteção de faturas já pagas.

### Adicionado
- Nome do boleto no widget de Boletos agora é um link para `/transactions?q=<nome>`, incluindo `?periodo=<mes-ano>` automaticamente quando o período selecionado não é o atual. Ícone `RiExternalLinkLine` ao lado do nome, igual ao padrão do widget de Faturas.
- Botão "Ajustar fatura" ao lado do valor na página da fatura.
- Dialog `AdjustInvoiceDialog` com input de valor correto e preview da diferença.
- Action `adjustInvoiceAction` que faz upsert/delete idempotente do lançamento de ajuste.
- Botão "Ajustar saldo" ao lado do valor na página do extrato da conta.
- Dialog `AdjustBalanceDialog` com input do saldo correto e preview da diferença que será lançada (receita ou despesa).
- Action `adjustAccountBalanceAction` que faz upsert/delete idempotente do lançamento de ajuste por `(accountId, period)`.
- Opção "Reembolso" no dropdown de ações de despesas à vista, posicionada após "Copiar" e antes de "Remover".
- Dialog `RefundTransactionDialog` com seleção da data do reembolso e indicação do período de destino.
- Action `refundTransactionAction` que cria uma receita de reembolso vinculada ao lançamento original.
- Constantes compartilhadas `INVOICE_ADJUSTMENT_NAME`, `ACCOUNT_BALANCE_ADJUSTMENT_NAME`, `REFUND_NOTE_PREFIX` e `buildRefundNote()` em `shared/lib/accounts/constants.ts`.
- Validação de limite de cartão: `validateCardLimit()` em `transactions/actions/core.ts` calcula o uso atual do cartão (somando lançamentos não quitados, com a mesma regra usada em `cards/queries.ts` para recorrentes) e bloqueia criação ou edição de despesa em cartão que ultrapasse o disponível, retornando "Lançamento de R$ X excede o limite disponível do cartão (R$ Y)."
- Schema reutilizável `requiredDecimalSchema(fieldName)` em `shared/lib/schemas/common.ts` — número/string positiva (`> 0`) com mensagens parametrizáveis.

### Alterado
- **Limite do cartão é obrigatório**: campo `limite` em `cartoes` ganhou `NOT NULL DEFAULT 0` no schema, validação Zod com `requiredDecimalSchema("limite")`, atributo `required` no input do formulário e checagem client-side antes do submit. Tipos `Card.limit` e `Card.limitAvailable` deixam de ser nullable; branch "Ainda não há limite registrado" foi removido de `card-item.tsx` e a derivação defensiva em `cards/[cardId]/invoice` foi simplificada.
- Migration `0029_friendly_spitfire`: preenche com `0` registros legados antes do `SET NOT NULL` para não quebrar bancos com cartões sem limite.
- Métricas principais passam a tratar reembolsos como abatimento de despesa, não como receita comum.
- Cards de receitas/despesas, série histórica do dashboard e resumo do extrato agora preservam o efeito líquido do reembolso no balanço sem inflar entradas e saídas.
- Pagamento de fatura agora abre confirmação com conta de origem selecionável; por padrão vem a conta vinculada ao cartão, mas o usuário pode escolher outra conta antes de confirmar.
- Widget de faturas no dashboard ganhou a mesma confirmação: o modal "Confirmar pagamento" agora pede conta de origem e data antes de marcar a fatura como paga, alinhando o comportamento ao da página de fatura.
- Widget de boletos no dashboard ganhou a mesma paridade: o modal "Confirmar pagamento" passou a oferecer seleção de **conta de pagamento** e **data do pagamento**, com mesma estrutura de cards de detalhes, métricas, separator e formulário condicional do widget de faturas.
- `toggleTransactionSettlementAction` agora aceita `paymentAccountId` e `paymentDate` opcionais para boletos — quando informados, atualiza a `accountId` do lançamento e usa a data escolhida em `boletoPaymentDate` (em vez da data atual).
- `DashboardBill` passa a expor `accountId` para que o dialog inicialize a conta com o valor já vinculado ao boleto.
- Widget "Lançamentos por Categorias" agora ignora a categoria "Transferência interna" — transferências entre contas próprias deixam de poluir o ranking de categorias.

### Corrigido
- Erro de hidratação no widget de Anotações: `Intl.DateTimeFormat` sem `timeZone` usava o fuso do servidor (UTC) no SSR e o fuso do browser (BRT) no cliente, resultando em datas divergentes. Ambos os formatters passam a usar `timeZone: "America/Sao_Paulo"` explicitamente.
- Extrato da conta agora contabiliza transferências internas nos cards de **Entradas** e **Saídas**: transferência recebida soma em Entradas, transferência enviada soma em Saídas. Antes o saldo final refletia o movimento mas os cards permaneciam zerados, gerando inconsistência visível na tela (issue #47).

### Removido
- Seção "Veja o que você pode fazer" (galeria de screenshots com abas) da landing page, junto com o componente `ScreenshotTabs`, as 14 imagens `preview-*.webp`, o bloco `screenshots` em `images.ts`, o link `#telas` do nav e o export `pwaCompatList` sem uso.
- Exports mortos `dateFormatter` e `monthFormatter` de `features/transactions/formatting-helpers.ts`.

## [2.4.4] - 2026-04-27

Esta versão remove a dependência da extensão `pgcrypto` do PostgreSQL para a geração do `share_code` em pagadores. O default a nível de banco (`gen_random_bytes`) foi removido — agora a aplicação gera o código sempre via `crypto.randomBytes` do Node.js, num utilitário compartilhado. A consequência prática é que o setup inicial fica mais simples: não há mais script de habilitação de extensão, nem etapa extra no primeiro `db:push`, e bancos restaurados de dumps externos não precisam ter `pgcrypto` instalada. O script de backup também foi enxugado para gerar dumps focados nos schemas relevantes (`public` e `drizzle`), descartando os schemas internos do Supabase e eliminando os ~148 erros de restore em PostgreSQL padrão. Por fim, os logos da marca (ícone laranja e wordmark) foram vetorizados: as PNGs antigas foram substituídas por SVGs inline em componentes próprios e por arquivos `.svg` no `public/`, escalando perfeitamente em qualquer tamanho — inclusive nos PDFs exportados, que agora rasterizam o SVG em alta resolução.

### Alterado

- Schema: coluna `share_code` em `pagadores` perdeu o default `substr(encode(gen_random_bytes(24), 'base64'), 1, 24)` — campo continua `NOT NULL` e a aplicação passa a fornecer o valor explicitamente em todas as inserções
- Pagadores: nova função utilitária `generateShareCode()` em `src/shared/lib/payers/share-code.ts` (server-only) — usa `crypto.randomBytes(18).toString("base64url").slice(0, 24)`
- Pagadores: `createPayerAction`, `ensureDefaultPagadorForUser`, `resetUserAppData` (settings) e `mock-data.ts` agora chamam `generateShareCode()` ao inserir um pagador
- Backup: `scripts/backup.sh` agora dumpa apenas os schemas `public` e `drizzle` — schemas internos do Supabase (`auth`, `realtime`, `storage`, `vault`, `graphql`, `graphql_public`, `extensions`, `pgbouncer`) e suas extensions/roles deixam de poluir os dumps. Restaurações em PostgreSQL padrão passam a executar sem os ~148 erros de `role/extension does not exist`
- Logo: `Logo` foi quebrado em três arquivos — `src/shared/components/logo.tsx` (orquestrador), `logo-icon.tsx` (ícone laranja em SVG inline, viewBox `0 0 200 200`) e `logo-text.tsx` (wordmark em SVG inline, viewBox `0 0 574.201 89.6`). API pública (`variant`, `invertTextOnDark`, `colorIcon`, `iconClassName`, `textClassName`) preservada
- Assets: `public/images/logo_small.png` e `logo_text.png` substituídos por `logo_small.svg` e `logo_text.svg` (com `width`/`height` explícitos para compatibilidade com `<img>` em canvas)
- Exports: `loadExportLogoDataUrl` agora carrega SVG e rasteriza no canvas a 4× a resolução natural antes de gerar o data URL — mantém nitidez quando o PDF amplia a imagem

### Removido

- Pasta `scripts/postgres/` (continha `init.sql` e `enable-extensions.ts`)
- Script `pnpm db:extensions` no `package.json`
- Referências ao `pnpm db:extensions` no README
- `public/images/logo_small.png` e `public/images/logo_text.png` (substituídos pelos `.svg`)

### Corrigido

- Migrations: conflito de numeração resolvido — `0027_fancy_reaper` renomeado para `0028_fancy_reaper` (o número 0027 já estava ocupado pelo arquivo órfão `0027_glorious_mindworm`); journal e snapshot atualizados
- TS: removido `baseUrl` do `tsconfig.json` para evitar erro `TS5101` (deprecação no TS 7) — `moduleResolution: bundler` resolve os `paths` relativos ao próprio `tsconfig`, dispensando `baseUrl`

### Documentação

- README: seção Backup atualizada — arquivos gerados agora especificam que apenas os schemas `public` e `drizzle` são dumpados
- README: seção Restore reescrita com o fluxo correto para banco Docker (`DROP SCHEMA public CASCADE` + `pg_restore --clean --if-exists --disable-triggers`)
- README: comando rápido de Docker Compose de backup/restore substituído por `pnpm backup`
- README: header passa a apontar para `logo_small.svg`

## [2.4.3] - 2026-04-25

Esta versão amplia o trabalho com lançamentos divididos: anexos passam a ser visíveis para pessoas com acesso compartilhado, a importação para conta própria copia os arquivos de forma independente e a edição ganha a opção de aplicar a alteração nos dois lados do par. Três caminhos de deleção foram corrigidos para não deixar arquivos órfãos no storage. Também traz refresh visual nos badges de tipo e radio buttons, prefetch server-side de logos para reduzir chamadas de API no dashboard, e ajustes pontuais no healthcheck do container e em rótulos da UI.

### Adicionado

- Schema: coluna `split_group_id` (uuid, nullable) em `lancamentos` com índice `(user_id, split_group_id)` — liga as shares do mesmo evento de divisão
- Split: `buildLancamentoRecords` atribui um `splitGroupId` único por cycle (parcelado, recorrente ou único) para ambas as shares
- Split: edição cooperativa via `updateTransactionSplitPairAction` — ao editar um lançamento dividido, novo dialog `SplitPairDialog` permite escolher entre aplicar somente neste lado ou nos dois lados (nome, data, categoria e demais campos compartilhados; valor e payer permanecem por share)
- Importação: "Importar para Minha Conta" agora copia os anexos do lançamento-fonte para a conta de quem está importando (novo arquivo, novo `userId`, novo `fileKey` — cópia independente via S3 CopyObject). `createSchema` ganhou campo opcional `importFromTransactionId`; helper `copyAttachmentsForImport` valida acesso à fonte via ownership direto ou `payerShares`
- Importação: dialog "Importar para Minha Conta" exibe seção read-only "Anexos que serão copiados" listando os anexos do lançamento-fonte antes da confirmação
- Filtros: nova chave `isDivided` na tabela de lançamentos — toggle "Somente divididos" no drawer de filtros mantém o estado na URL
- Performance: prefetch server-side de mapeamentos Logo.dev no `/dashboard`, `/transactions` e `/payers/[payerId]` — uma única query SQL em batch (`fetchEstablishmentLogoMap`) semeia o cache do React Query antes do primeiro render, eliminando os N requests para `/api/logo/mapping`

### Alterado

- Anexos: `fetchTransactionAttachments` e `fetchTransactionAttachmentsAction` passam a autorizar leitura por acesso à transação (direto ou via `payerShares`), permitindo que pessoas com pagador compartilhado visualizem anexos de lançamentos divididos
- Anexos: upload (`confirmAttachmentUploadAction`) e detach em massa (`detachAttachmentBulkAction`) agora expandem `transactionIds` para incluir shares irmãs via `splitGroupId` — o vínculo em `transaction_attachments` é replicado para manter simetria
- Anexos: delete/detach continuam restritos ao criador (sem alteração de escrita); dashboard (`fetchAttachmentsForPeriod`) permanece listando apenas os anexos do próprio usuário
- Migração: lançamentos divididos criados antes desta versão ficam com `split_group_id` NULL e mantêm o comportamento antigo (anexos não visíveis para a contraparte); apenas splits novos são afetados
- Storage: `deleteS3Object` passa a ignorar `NoSuchKey` silenciosamente — providers S3-compatíveis (ex.: Cloudflare R2) lançam esse erro ao deletar objeto inexistente, ao contrário do comportamento idempotente do S3 padrão
- UI/Badges: `TransactionTypeBadge` redesenhado — substitui o `StatusDot` por ícones direcionais (`RiArrowRightDownLine` receita, `RiArrowRightUpLine` despesa, `RiArrowLeftRightLine` transferência), com borda visível, shadow sutil e variantes dark mode dessaturadas; rótulo "Transferência" abreviado para "Transf."
- UI/Forms: indicador do `RadioGroup` trocado de círculo (`RiCircleLine`) por check (`RiCheckLine`) com fundo sólido `primary` no estado selecionado
- UI/Antecipação: tabela de seleção de parcelas reduzida de quatro para três colunas (estabelecimento + fatura + valor) — informações de parcela e vencimento absorvidas pela coluna do estabelecimento
- Tipografia: fonte Inter agora carrega explicitamente os pesos 500, 600 e 700 (antes derivava de 400)
- Deps: better-auth 1.6.5 → 1.6.9, @aws-sdk/client-s3 3.1032 → 3.1037, @tanstack/react-query 5.99.2 → 5.100.3, @biomejs/biome 2.4.12 → 2.4.13, tailwindcss 4.2.2 → 4.2.4, resend 6.12.0 → 6.12.2

### Corrigido

- Anexos: deleção em massa por série (`deleteTransactionBulkAction`) não chamava cleanup de storage — arquivos ficavam órfãos no S3 após apagar "este e futuros" ou "todos" de uma série parcelada/recorrente com anexo
- Anexos: deleção múltipla por seleção (`deleteMultipleTransactionsAction`) não chamava cleanup de storage — mesmo problema ao selecionar vários lançamentos com anexo e deletar em lote
- Anexos: reset de conta em Ajustes (`resetUserAppData`) não limpava o storage — todos os arquivos do usuário ficavam órfãos no S3 após a operação de zeragem
- Página da pessoa (`/payers/[payerId]`): `fetchPagadorLancamentos` agora calcula `hasAttachments` via `EXISTS`, fazendo o ícone de clipe aparecer na tabela de lançamentos (antes só aparecia em `/transactions`)
- Categorias: mensagem de sucesso ao atualizar exibia "Category atualizada com sucesso." — corrigido para "Categoria atualizada com sucesso."
- Antecipação: rótulos "Category" e "Período" no dialog corrigidos para "Categoria" e "Fatura"
- Docker: healthcheck do container `app` agora usa `127.0.0.1:3000` em vez de `localhost:3000`, evitando connection timeout em hosts com IPv6 (resolvendo [#44](https://github.com/felipegcoutinho/openmonetis/issues/44))

## [2.4.2] - 2026-04-20

Esta versão é quase toda sobre organização e polimento. O código interno do Dashboard foi reestruturado — módulos espalhados pela raiz da feature foram agrupados em subdiretórios coesos e a arquitetura de widgets foi renovada com um novo `widget-registry`. A sidebar lateral foi aposentada em favor de uma navegação concentrada na navbar. A interface passou por um refinamento visual amplo: cards redesenhados, dark mode mais consistente e efeitos decorativos removidos para uma composição mais limpa. As imagens de preview da landing page foram atualizadas. Por fim, a integração com Logo.dev ganhou uma arquitetura mais segura — o token agora é lido apenas no servidor e nunca chega ao cliente. O conceito de "Pagador" foi renomeado para "Pessoa" em toda a interface.

### Adicionado

- Dashboard: nova arquitetura de widgets com `widget-registry` — módulos reorganizados em subdiretórios (`bills/`, `invoices/`, `notes/`, `notifications/`, `overview/`, `payments/`, `goals-progress/`, `categories/`)
- Dashboard: novos componentes `category-breakdown-chart`, `category-breakdown-list`, `goals-progress-item` e `percentage-change-indicator`
- Logo.dev: `server.ts` com `isLogoDevEnabled()` e `buildLogoDevUrl()` server-side; `LogoDevProvider` propaga flag `enabled` para Client Components
- Scripts: `mockup` adicionado ao `package.json` (`tsx scripts/mock-data.ts`)

### Alterado

- Nav: sidebar lateral removida — navegação unificada na navbar
- UI/Tema: raio de borda global 0.625rem → 0.7rem; ajustes finos em `--card` e `--border` (light e dark)
- UI: `DotPattern` removido do layout dashboard, tela de autenticação e landing page
- UI: account-card redesenhado com cores de saldo (success/destructive) e tooltip para flags de exclusão
- UI: budget-card, card-item e componentes do calendário (day-cell, event-modal) com layout revisado
- UI: auth-card-shell simplificado (removido glassmorphism e blob animado)
- Landing: imagens de preview atualizadas; `mainFeatures` + `extraFeatures` unificados em grid único; dark mode nos botões de CTA
- Navbar: dark mode corrigido no navbar-shell (`dark:bg-card`, `dark:border-b-border`)
- Logo.dev: `NEXT_PUBLIC_LOGO_DEV_TOKEN` renomeado para `LOGO_DEV_TOKEN` (agora lido em runtime server-side apenas)
- UI: conceito "Pagador/Pagadores" renomeado para **"Pessoa/Pessoas"** em toda a interface — labels, títulos, toasts, mensagens de erro, cabeçalhos de tabela e exportações. Código, rotas (`/payers`) e schema do banco (`pagadores`) permanecem inalterados; a divergência entre UI e código é intencional
- Deps: next 16.2.3 → 16.2.4, better-auth 1.6.2 → 1.6.5, ai 6.0.159 → 6.0.168 e outros patches menores
- Notas/Tarefas: ícone de tarefa concluída em visualização (card e detalhes) simplificado para `RiCheckLine` verde sem caixa; checkbox no modal de edição usa fundo e borda `success` com ícone `success-foreground` (claro no light, escuro no dark)
- Notas/Detalhes: botões do footer reordenados ("Cancelar" à esquerda, "Alterar" primário à direita)

### Removido

- Nav: componentes sidebar (`app-sidebar`, `nav-main`, `nav-secondary`, `nav-user`, `nav-link`), `sidebar.tsx` e `use-mobile.ts`
- Dashboard: ~25 widgets monolíticos obsoletos (`inbox-widget`, `bills-widget`, `notes-widget`, `payers-widget`, `my-accounts-widget` etc.)
- Dashboard: arquivos dispersos na raiz da feature movidos para subdiretórios (arquivos antigos removidos)
- CSS: variáveis `--data-7` a `--data-10` removidas do tema
- CI: build arg `NEXT_PUBLIC_LOGO_DEV_TOKEN` removido do `Dockerfile` e do workflow `docker-publish.yml` — basta configurar `LOGO_DEV_TOKEN` e `LOGO_DEV_SECRET_KEY` como variáveis de runtime no host (Coolify, Railway, etc.)

## [2.4.1] - 2026-04-16

Versão pequena com refresh visual nas telas de autenticação (efeito blob com três círculos coloridos em movimento e card com glassmorphism), capitalização dos labels da navbar para melhor legibilidade e otimização do banco com 17 índices novos em foreign keys — evitando sequential scans em deletes em tabelas grandes como `lancamentos`. Corrigida regressão no `postgres:18-alpine` que recusava iniciar em instalações existentes; adicionada variável `PGDATA` no compose para preservar dados de quem já tinha o volume populado.

### Adicionado

- UI/Auth: layout animado nas páginas de login e signup com efeito blob (3 círculos coloridos em movimento) e card com glassmorphism; layout compartilhado extraído para `app/(auth)/layout.tsx` eliminando duplicação (PR #42)
- DB: 17 índices em foreign keys — evita sequential scans em deletes nas tabelas pai. Impacto maior nas FKs de `lancamentos` (conta_id, categoria_id, antecipacao_id), onde deletes em `categorias` antes provocavam full scan na tabela de lançamentos

### Alterado

- UI/Navbar: labels capitalizados (Lançamentos, Categorias, Contas) em vez de caixa baixa — melhora legibilidade (PR #42)

### Removido

- DB: 7 índices sem uso — `tokens_api_user_id_idx`, `cartoes_user_id_status_idx`, `contas_user_id_status_idx`, `pagadores_user_id_status_idx`, `pagadores_user_id_role_idx`, `dashboard_notification_states_user_id_archived_idx`, `antecipacoes_parcelas_series_id_idx` (0 scans em 187 dias de estatísticas)
- UI/Settings: tab de Integrações órfã removida (não tinha `TabsContent` correspondente)

### Corrigido

- Docker: container do PostgreSQL falhava ao iniciar em instalações existentes após atualização da imagem `postgres:18-alpine` — entrypoint passou a recusar dados no caminho legado `/var/lib/postgresql/data`. Adicionada variável `PGDATA` no `docker-compose.yml` para fixar o caminho e preservar dados de quem já tinha o volume populado (resolve #41)

## [2.4.0] - 2026-04-13

Esta versão integra o serviço Logo.dev para exibir automaticamente logos de marcas na coluna de estabelecimentos dos lançamentos, com picker manual para fixar o domínio quando a sugestão automática não acerta. As consultas vão por novas rotas de API (`/api/logo/search` e `/api/logo/mapping`) que servem como proxy seguro — a secret key fica server-side. Inclui também tabela própria `establishment_logos` com PK composta `(user_id, name_key)` para persistir as preferências por usuário.

### Adicionado

- Estabelecimentos: integração com Logo.dev — logos automáticos de marcas exibidos na coluna de estabelecimentos nos lançamentos
- Estabelecimentos: picker de logo por estabelecimento — clique no avatar para buscar e fixar um domínio Logo.dev específico (salvo por usuário no banco)
- API: rotas `/api/logo/search` e `/api/logo/mapping` — proxy seguro para Logo.dev Brand Search API (secret key server-side) e consulta de mapeamentos salvos
- Schema: tabela `establishment_logos` com PK composta `(user_id, name_key)` para persistir preferências de logo por usuário

### Corrigido

- Dev: `.env.example` usava host `db` no `DATABASE_URL`, causando erro `EAI_AGAIN` ao rodar `pnpm dev` localmente — corrigido para `localhost`

### Documentação

- README: tabela comparativa entre Perfil 1 (Usar) e Perfil 2 (Desenvolver) com diferenças de setup, `DATABASE_URL` e instruções de atualização
- README: seção "Variáveis de Ambiente" esclarecida — distingue contexto Docker (Perfil 1) de desenvolvimento local (Perfil 2)
- Logo.dev: crie uma conta em logo.dev para obter as chaves `NEXT_PUBLIC_LOGO_DEV_TOKEN` e `LOGO_DEV_SECRET_KEY` — plano gratuito inclui 500.000 requisições/mês

## [2.3.8] - 2026-04-12

Refatoração do `docker-compose.yml` para virar standalone — agora basta um `curl` + `docker compose up -d`, sem dependências de arquivos externos ou profiles complexos. README reescrito em dois perfis claros (Usar com Docker e Desenvolver com hot-reload) e scripts npm reduzidos de 10 para 5.

### Alterado

- Docker: `docker-compose.yml` refatorado — removidos profiles, build e dependência de arquivo externo; compose agora é standalone (basta `curl` + `docker compose up -d`)
- Docker: `docker-entrypoint.sh` simplificado — extensão `pgcrypto` criada via Node.js antes das migrations; loop de retry reescrito; removido hack `@localhost → @db`
- Docker: scripts reduzidos de 10 para 5 — `docker:up`, `docker:db`, `docker:down`, `docker:logs`, `docker:update`
- Docs: README reestruturado em dois perfis claros — **Usar** (só Docker) e **Desenvolver** (hot-reload)

## [2.3.7] - 2026-04-11

Esta versão amplia significativamente o dashboard com três novos widgets configuráveis (Anexos, Inbox, Tendências de Categoria), adiciona filtros úteis na tabela de lançamentos (por status de pagamento e por presença de anexo) e moderniza a tipografia substituindo a fonte local por Inter (Google Fonts, self-hosted pelo Next.js) — eliminando arquivos `.woff2` do repositório. Pesos tipográficos foram padronizados para `font-semibold` em títulos, rótulos e valores monetários, e o card de grupo de parcelas foi redesenhado expandindo num dialog de detalhes com parcelas pagas/pendentes separadas. No backend, a CSP foi expandida para permitir preview de anexos PDF via S3, e o setup ganhou script `install-deps.sh` pra preparar servidores Ubuntu 24.04 limpos.

### Adicionado

- Dashboard: novos widgets configuráveis — Anexos (resumo de arquivos do período), Inbox (snapshot de pré-lançamentos pendentes) e Tendências de Categoria
- Lançamentos: filtro por status de pagamento (somente pagos / somente não pagos) e filtro por presença de anexo
- Lançamentos: indicador visual no status de liquidação para lançamentos de cartão de crédito com fatura paga — exibe ícone verde com tooltip explicativo
- Scripts: `scripts/install-deps.sh` — script de preparação para servidores Ubuntu 24.04 limpos (instala Docker, Node.js 22, pnpm via Homebrew)
- Docker: variáveis `PUBLIC_DOMAIN`, `UMAMI_URL`, `UMAMI_WEBSITE_ID` e `UMAMI_DOMAINS` passadas ao container da aplicação no `docker-compose.yml`

### Alterado

- Fonte: substituída fonte local `America` por `Inter` (Google Fonts, self-hosted pelo Next.js) — elimina arquivos `.woff2` do repositório
- Tipografia: peso tipográfico padronizado de `font-medium` para `font-semibold` em títulos, rótulos e valores monetários em toda a interface
- Parcelas: redesenho do card de grupo de parcelas — expandindo para dialog de detalhes com parcelas pagas/pendentes separadas
- Inbox: redesenho do card de pré-lançamento — logo maior, hierarquia tipográfica melhorada
- Lançamentos: filtros de tipo, condição e forma de pagamento agora usam slugs em URL (ex: `receita` em vez do valor literal com acentos)
- Estabelecimento: popover de autocomplete agora respeita a largura do input ao abrir
- CSP: adicionado `frame-src` para permitir preview de anexos PDF via S3

### Corrigido

- Docker: corrigido crash loop no container com mensagem `exec /app/docker-entrypoint.sh: no such file or directory` causado por CRLF no `docker-entrypoint.sh` em ambientes Windows/WSL2 — adicionado `sed -i 's/\r$//'` no Dockerfile e `.gitattributes` com `eol=lf` para scripts shell
- S3: corrigido `Error: Region is missing` ao usar o app sem S3 configurado — `S3_REGION` vazio (string vazia) não era tratado pelo operador `??`; substituído por `||` em todo o `s3-client.ts`
- i18n: corrigidas mensagens de erro que exibiam "Payer" em inglês em vez de "Pagador"
- Logos: corrigido modal seletor de logos de cartões e contas para renderizar miniaturas sem avisos de proporção
- Scripts: `install-deps.sh` — spinner travava o script por `wait` retornar código não-zero com `set -e` ativo; corrigido com `|| true`
- Scripts: `install-deps.sh` — prompt interativo do corepack suprimido com `COREPACK_ENABLE_DOWNLOAD_PROMPT=0`
- Scripts: `install-deps.sh` — PATH do Homebrew não estava configurado na seção de resumo

### Removido

- Scripts: removidos arquivos órfãos `scripts/dev.ts` e `scripts/setup-env.sh` (substituídos pelo `setup.mjs`)
- Docker: `docker-compose.yml` agora funciona sem arquivo `.env` — `DATABASE_URL` tem valor padrão com credenciais de desenvolvimento
- Docker: `docker-entrypoint.sh` converte automaticamente `@localhost:` para `@db:` na `DATABASE_URL` ao iniciar o container, eliminando a necessidade de usar hosts diferentes no `.env` para desenvolvimento local e Docker

## [2.3.6] - 2026-04-09

Correção pontual no Docker — adicionado `NODE_PATH=/app/migrate/node_modules` no entrypoint para o `drizzle-kit` resolver corretamente o `drizzle-orm` ao executar as migrations no container.

### Corrigido

- Docker: adicionado `NODE_PATH=/app/migrate/node_modules` no entrypoint para que o `drizzle-kit` consiga resolver `drizzle-orm` ao executar as migrations no container

## [2.3.5] - 2026-04-07

Correção crítica na CSP: regra movida do `next.config.ts` (build time) para `proxy.ts` (runtime), desbloqueando uploads de anexos quando o `S3_ENDPOINT` ainda não estava disponível durante o build da imagem Docker.

### Corrigido

- CSP: movido `Content-Security-Policy` do `next.config.ts` (build time) para `proxy.ts` (runtime), corrigindo bloqueio de upload de anexos quando `S3_ENDPOINT` não estava disponível durante o build do Docker

## [2.3.4] - 2026-04-05

Correção pontual no upload de anexos — a CSP `connect-src` bloqueava o fetch para o storage, gerando `NetworkError` na hora de subir o arquivo.

### Corrigido

- Anexos: corrigido upload que falhava com `NetworkError` — CSP `connect-src` bloqueava fetch para o Storage

## [2.3.3] - 2026-04-05

Correção do fluxo de tokens da API: `/api/auth/device/verify` voltou a aceitar tokens criados pela tela de Settings (revertido de JWT para hash lookup). O prefixo dos tokens também foi renomeado de `os_` para `opm_` (OpenMonetis) e rotas JWT não utilizadas foram removidas — usuários precisam recriar os tokens existentes.

### Corrigido

- Tokens: corrigido `/api/auth/device/verify` que rejeitava tokens criados via Settings (revertido de JWT para hash lookup)

### Alterado

- Tokens: prefixo renomeado de `os_` para `opm_` (OpenMonetis); tokens existentes precisam ser recriados
- Tokens: removidas rotas JWT não utilizadas (`/api/auth/device/token` e `/api/auth/device/refresh`)
- Tokens: `api-token.ts` simplificado para conter apenas `hashToken` e `extractBearerToken`

## [2.3.2] - 2026-04-04

Esta versão concentra hardening de segurança. Tokens da API ganharam expiração obrigatória de 1 ano (sem mais tokens eternos) e o refresh foi corrigido para validar JWT por assinatura. A CSP foi expandida com `default-src`, `script-src`, `style-src`, `img-src`, `font-src` e `connect-src` (no lugar de uma regra única ampla), e foi adicionada mitigação para CVE-2024-44294 desabilitando parsing de fórmulas em `xlsx`. Inclui ainda novos headers (`Referrer-Policy`, `X-Permitted-Cross-Domain-Policies`), respostas `401 JSON` em vez de redirect 302 em rotas autenticadas, `security.txt` (RFC 9116) e correção de URL com protocolo duplicado no sitemap.

### Segurança

- Tokens: removido aceite de tokens sem expiração (`expiresAt NULL`); tokens criados via settings agora expiram em 1 ano
- Tokens: corrigido refresh que sobrescrevia hash e invalidava access token anterior; verify agora valida JWT por assinatura
- xlsx: desabilitado parsing de fórmulas (`cellFormula: false`) para mitigar CVE-2024-44294
- CSP: expandida Content-Security-Policy com `default-src`, `script-src`, `style-src`, `img-src`, `font-src` e `connect-src`
- Headers: adicionados `Referrer-Policy` e `X-Permitted-Cross-Domain-Policies`
- API: rotas autenticadas agora retornam `401 JSON` em vez de redirect `302` para clientes não autenticados
- Health: removido campo `version` da resposta do `/api/health`
- robots.txt: simplificado para não expor mapa de rotas internas
- Sitemap: corrigida URL com protocolo duplicado (`https://https://`)
- Criado `security.txt` (RFC 9116)

## [2.3.1] - 2026-04-03

Correção pontual de infraestrutura — dependências do `drizzle-kit` passaram a ser instaladas em `/app/migrate/` separadamente do `node_modules` do build standalone, corrigindo o erro `Cannot find module 'next'` no startup do container.

### Corrigido

- Infraestrutura: deps do drizzle-kit agora são instaladas em `/app/migrate/` separado do `node_modules` do standalone, corrigindo erro `Cannot find module 'next'` no startup do container

## [2.3.0] - 2026-04-03

Esta versão introduz `@tanstack/react-query` no projeto, padronizando cache, deduplicação e invalidação de leituras client-side. Várias features (anexos, insights, antecipação de parcelas) passaram a usar React Query no lugar de `useEffect` manual sobre rotas GET dedicadas. O dashboard ganhou ajuda contextual em cada métrica e configuração persistida pra ocultar contas marcadas como não consideradas no saldo total; o menu do usuário na navbar passou a avisar quando há release nova publicada no GitHub; e o Docker passou a rodar migrations automaticamente no startup via `docker-entrypoint.sh`. Internamente, o `knip` foi adicionado pra auditar arquivos/exports/tipos sem uso, várias rotas e actions ganharam validações extras (filtros por `userId` em joins, rate limits explícitos no Better Auth, headers `Cache-Control: private, no-store` em rotas privadas) e o projeto foi atualizado para Next.js 16.2.2 e Biome 2.4.10.

### Adicionado

- Dependências: adiciona `@tanstack/react-query` e um provider global para padronizar cache, deduplicação e invalidação de leituras client-side
- Dashboard: widget "Minhas Contas" ganha preferência persistida para mostrar ou ocultar contas marcadas como não consideradas no saldo total
- Dashboard: cards de métricas ganham botão de ajuda com explicação do cálculo exibido no app
- Versionamento: menu do usuário na navbar passa a avisar quando existe release mais recente publicada no GitHub
- Qualidade: adiciona `knip` ao projeto com o script `pnpm run lint:deadcode` para auditar arquivos, exports e tipos sem uso
- Infraestrutura: imagem Docker passa a rodar migrations automaticamente via `docker-entrypoint.sh` antes de iniciar a aplicação

### Alterado

- Anexos: listagem no modal de edição/detalhes, URLs temporárias da galeria e preview deixam de depender de `useEffect` para data fetching direto no componente e passam a usar React Query sobre rotas GET dedicadas
- Insights: carregamento de análises salvas passa a usar React Query com cache por período, mantendo estado draft local apenas para análises recém-geradas ou removidas
- Parcelamentos: histórico de antecipações no diálogo passa a usar React Query com invalidação automática após cancelamento
- Dashboard, insights e relatórios passam a excluir movimentações de contas marcadas como não consideradas no saldo total; balanço e previsto também passam a considerar ajustes de transferências entre contas consideradas e não consideradas
- UX: boletos e faturas passam a exibir labels relativas como "vence hoje", "vence amanhã" e "pago ontem", com tooltip para a data completa
- Lançamentos: diálogo foi reorganizado em blocos mais claros; a criação passa a aceitar múltiplos anexos e a edição em lote preserva `purchaseDate` e `period` ao propagar alterações por série
- Inbox e tabela de lançamentos foram componentizados em partes menores, mantendo paginação e ações em lote mais simples de evoluir
- Infraestrutura: workflow de publish ganha etapa obrigatória de qualidade; `docker-compose` passa a suportar perfil local ou banco remoto; build fixa `pnpm@10.33.0`; projeto atualizado para `Next.js 16.2.2`, `Biome 2.4.10` e dependências correlatas
- Qualidade: `knip` ganha configuração inicial para reduzir falsos positivos, ignorando `src/shared/components/ui/**`, o worker público de PDF, `setup.mjs` e o falso positivo de `postcss`

### Corrigido

- Segurança: criação de antecipações agora valida se `payerId` e `categoryId` informados pertencem ao usuário autenticado antes de persistir referências cruzadas
- Segurança: histórico de antecipações endurece os joins de `transactions`, `payers` e `categories` com filtro por `userId`, evitando exposição de nomes relacionados caso exista referência inconsistente no banco
- Segurança: domínio público deixa de responder rotas `/api/*`, e o Better Auth passa a aplicar rate limits explícitos para login e cadastro por e-mail
- APIs privadas: rotas de anexos, insights salvos, histórico de antecipações e presign de download passam a responder com `Cache-Control: private, no-store`; a rota de antecipações também deixa de devolver mensagens internas de erro ao cliente
- Build: rotas web de tokens do Companion passam a ser explicitamente dinâmicas, removendo o warning de prerender no `next build`
- Lançamentos: edição em série de compras parceladas volta a persistir `purchaseDate` e `period`, permitindo mover parcelas para a fatura ou competência correta conforme o escopo escolhido
- Lançamentos: edições que tentam mover compras de cartão para faturas já pagas agora são bloqueadas com mensagem clara também no fluxo de atualização e propagação em lote
- Imagens: logos institucionais, avatares padrão e componentes com `next/image` em modo `fill` passam a usar containers fixos com `sizes`, removendo avisos de proporção e performance
- Gráficos: `ChartContainer` passa a definir `initialDimension` no `ResponsiveContainer` do Recharts, evitando avisos `width(-1)` e `height(-1)` durante a medição inicial em widgets e relatórios

## [2.2.1] - 2026-04-01

Correção pontual no build da imagem Docker — removido `chown -R /app` do stage final (que travava o build/push da GitHub Action por lentidão excessiva); permissões agora definidas via `COPY --chown` direto.

### Corrigido

- Docker: imagem de produção deixa de executar `chown -R /app` no stage final; as permissões passam a ser definidas nos `COPY --chown`, reduzindo o risco de travamento e lentidão excessiva no build/push da GitHub Action

## [2.2.0] - 2026-04-01

Esta versão entrega uma nova página dedicada de galeria de anexos em `/attachments` com miniaturas, visualização inline (incluindo PDF via `pdfjs-dist`), download direto e acesso a partir do lançamento. As páginas de login e cadastro foram redesenhadas com sidebar mockup de faturas, três blocos de funcionalidade e gradiente decorativo. O dashboard passou a notificar boletos e faturas com vencimento dentro de 5 dias, e o cache do dashboard migrou de `unstable_cache` para a diretiva `use cache` (com `cacheTag` e `cacheLife`), com `cacheComponents: true` no `next.config.ts` e `connection()` em todas as páginas para forçar render dinâmico. A tipografia ganhou peso 500 (Medium) padronizado em títulos, valores e rótulos.

### Adicionado

- Anexos: nova página de galeria em `/attachments` com miniaturas, visualização inline de imagem e PDF, download direto e acesso a partir do lançamento
- Anexos: suporte a visualização de PDF diretamente no app via `pdfjs-dist`
- Autenticação: sidebar redesenhado com mockup de faturas e três itens de funcionalidade; páginas de login e cadastro ganham gradiente decorativo e logo visível no mobile
- Notificações: alertas de vencimento para boletos e faturas do período seguinte exibidos quando o vencimento está dentro de 5 dias
- Documentação: novo arquivo público `public/llms.txt` com resumo do projeto e links curados para documentação, setup e arquitetura

### Alterado

- Performance: queries de cache do dashboard migradas de `unstable_cache` para a diretiva `use cache` com `cacheTag` e `cacheLife`; todas as páginas do dashboard passam a chamar `connection()` para renderização dinâmica; `next.config.ts` adota `cacheComponents: true`
- Tipografia: adicionada fonte America Medium (weight 500); pesos tipográficos padronizados para `font-medium` em títulos, valores e rótulos em todos os componentes
- Anexos: `AttachmentPreview` foi simplificado para exibir apenas nome da transação, nome do arquivo, navegação entre anexos e ações de download, abrir em nova aba e fechar com ícone `X`

### Corrigido

- Lançamentos: uploads e remoções de anexo agora funcionam para todos os lançamentos, não apenas os pertencentes a séries

## [2.1.2] - 2026-03-30

Pequena versão de polimento: novo escopo `"period"` na ação em lote de lançamentos (aplica alteração a todos os lançamentos do período sem sobrescrever o pagador individual de cada um), preferência de tamanho máximo por arquivo de anexo (5/10/25/50/100 MB) persistida no banco e respeitada em todos os pontos de upload, e redesign visual da página de Configurações com separadores entre seções e títulos maiores.

### Adicionado

- Preferências: nova configuração de tamanho máximo por arquivo de anexo (5, 10, 25, 50 ou 100 MB), persistida no banco e respeitada em todos os pontos de upload
- Lançamentos: novo escopo `"period"` na ação em lote, que aplica a alteração a todos os lançamentos do período sem sobrescrever o pagador individual de cada um
### Corrigido

- Lançamentos: ao editar um lançamento de série, uploads e remoções de anexo agora aguardam a escolha de escopo da ação em lote antes de serem executados, evitando que o anexo fosse aplicado no lançamento errado
- Lançamentos: ação em lote com escopo `"period"` não sobrescreve mais o `payerId` individual de cada lançamento ao alterar o pagador

### Alterado

- Configurações: redesign visual da página com separadores entre seções e títulos maiores
- Configurações: seção "Extrato e lançamentos" renomeada para "Lançamentos"

## [2.1.1] - 2026-03-29

Esta versão extrai a navbar pra um componente `NavbarShell` compartilhado entre app e landing page e cria uma variante `navbar` no Button pra centralizar os estilos antes duplicados em `nav-styles.ts`. A integração com `@vercel/analytics`/`@vercel/speed-insights` foi substituída por Umami self-hosted via script tag no layout raiz.

### Adicionado

- Navbar: novo componente `NavbarShell` que unifica a estrutura da barra de navegação entre o app e a landing page
- UI: nova variante `navbar` no componente `Button`, centralizando os estilos de botões usados dentro da navbar
- Analytics: integração com Umami self-hosted via script tag no layout raiz

### Alterado

- Navbar: `AnimatedThemeToggler` e `RefreshPageButton` passam a aceitar prop `variant` para adaptar estilos ao contexto (navbar ou sidebar)
- Navbar: estilos inline duplicados de `nav-styles.ts` migrados para a variante `navbar` do Button
- Logo: prop `showVersion` removida; prop `colorIcon` passa a aplicar filtro de cor também no variant `compact`
- Scripts: `mockup` renomeado para `db:seed`; `db:enableExtensions` renomeado para `db:extensions`; script `dev-env` removido
- Landing: `MobileNav` simplificado com a remoção da prop `triggerClassName`

### Removido

- Navbar: arquivo `nav-styles.ts` removido após migração dos estilos para a variante `navbar`
- Dependências: `@vercel/analytics` e `@vercel/speed-insights` removidos (substituídos pelo Umami self-hosted)

## [2.1.0] - 2026-03-28

Esta versão adiciona suporte a anexos em transações, com upload direto para storage compatível com S3, persistência em tabelas dedicadas (`anexos` e `lancamento_anexos`) e ações de visualizar/remover no detalhe do lançamento. O upload exige token assinado por arquivo, valida ownership da transação na leitura/remoção e confere tamanho/tipo do objeto no storage antes de persistir o vínculo no banco. Inclui também novo workflow `release.yml` que cria tag e GitHub Release automaticamente a partir da versão do `package.json` e da entrada correspondente no `CHANGELOG.md`.

### Adicionado

- Lançamentos: suporte a anexos em transações com upload direto para storage compatível com S3, persistência em tabelas dedicadas (`anexos` e `lancamento_anexos`) e ações de visualizar/remover no detalhe do lançamento
- Infraestrutura: novo workflow `.github/workflows/release.yml` para criar tag e GitHub Release automaticamente a partir da versão do `package.json` e da entrada correspondente no `CHANGELOG.md`

### Alterado

- Anexos: upload agora exige token assinado por arquivo, valida propriedade da transação também na leitura/remoção e confere tamanho/tipo do objeto no storage antes de persistir o vínculo no banco

### Corrigido

- Lançamentos: criação de transações no cartão de crédito agora bloqueia períodos cujas faturas já estão pagas, evitando divergência no relatório de análise de parcelas

## [2.0.3] - 2026-03-26

Correção pontual em `/transactions` — removida dependência de `crypto.randomUUID()` no carregamento inicial, que falhava em ambientes self-hosted sem HTTPS (a API só está disponível em contextos seguros).

### Corrigido

- Lançamentos: `/transactions` deixa de depender de `crypto.randomUUID()` no carregamento inicial, corrigindo a falha em ambientes self-hosted sem HTTPS ao abrir a página

## [2.0.2] - 2026-03-25

Versão focada nas notificações da navbar: novo estado persistido permite marcar alertas de fatura, boleto e orçamento como lidos ou arquivados por usuário; o snapshot global passa a usar o período corrente do negócio (não mais o `periodo` da URL), itens lidos saem do badge e arquivados somem da lista padrão do sino. O filtro foi refinado para um seletor explícito entre `Ativas` e `Arquivadas`. Inclui ajustes pontuais no detalhamento por categoria do dashboard (oculta categorias sem movimentação no período), na arte decorativa do cabeçalho de boas-vindas e na edição em lote de lançamentos em série (que agora propaga também o status de pagamento para transações fora do cartão).

### Adicionado

- Scripts: novo comando `mockup` no `package.json` para executar `scripts/mock-data.ts`
- Navbar: novo estado persistido para notificações do sino, permitindo marcar alertas de fatura, boleto e orçamento como lidos ou arquivados por usuário

### Alterado

- Navbar: o snapshot global de notificações deixa de depender do `periodo` da URL atual e passa a usar o período corrente do negócio; itens lidos saem do badge e itens arquivados somem da lista padrão do sino
- Navbar: dropdown de notificações agora permite mostrar itens arquivados e reverter ações de leitura e arquivamento diretamente em cada item
- Navbar: filtro da lista de notificações no sino foi refinado para um seletor explícito entre `Ativas` e `Arquivadas`, com destaque visual mais forte para a aba ativa
- Navbar: componente `notification-bell` foi desmembrado em hook e componentes locais menores, reduzindo acoplamento e facilitando manutenção
- Dashboard: detalhamento por categoria agora oculta categorias sem movimentação no período, reduzindo ruído visual no card
- UI: arte decorativa do topo da dashboard foi restrita à faixa do cabeçalho de boas-vindas, evitando que o `dot pattern` e o gradiente claro alterem a leitura visual do month picker
- Lançamentos em série: a edição em lote agora também permite propagar o status de pagamento (`isSettled`) para transações não feitas no cartão de crédito
- Seed de conta vazia: `scripts/mock-data.ts` agora processa `--help` antes de exigir `DATABASE_URL` e só cria categorias/pagador admin depois de validar que a conta está financeiramente vazia

### Corrigido

- Navbar: ao desarquivar a última notificação no modo de arquivadas, o dropdown volta automaticamente para a listagem padrão e o toggle deixa de ficar travado
- Filtros financeiros: transações de conta com observação nula, como compras parceladas no Pix, deixam de ser ocultadas indevidamente em `/transactions`, dashboard e relatórios quando a conta está configurada para desconsiderar o saldo inicial
- Backup: geração do arquivo `*.data.sql.gz` volta a usar a saída correta do `pg_restore`

### Removido

- DB: colunas `system_font` e `money_font` da tabela `preferencias_usuario`, que não são mais utilizadas no código

## [2.0.1] - 2026-03-21

Versão de correções na inbox de pré-lançamentos: filtro por app passa a montar a lista completa a partir de todos os itens do status atual (sem depender da página carregada), notificações de cartões/apps sem logo cadastrado passam a usar `default_icon.png` como fallback, e o select de apps exibe os logos. Inclui também correção de divergência entre a versão exibida no UI e a reportada pelo `/api/health` (que agora reporta a versão atual do `package.json`).

### Corrigido

- Inbox: filtro por app em `/inbox` agora monta a lista completa de apps da aba a partir de todos os itens do status atual, sem depender apenas da página carregada, e o SSR deixa de quebrar quando `sourceApps` vier inconsistente
- Inbox: notificações de cartões/apps sem logo cadastrado agora exibem `default_icon.png` como fallback visual nos cards
- Inbox: select de apps em `/inbox` agora exibe os logos dos apps/cartões, com fallback para `default_icon.png` quando não houver logo mapeado
- Inbox: cabeçalhos de data entre grupos de cards agora exibem ícone e tipografia um pouco maior para melhorar a leitura
- Versionamento: `/api/health` passa a reportar a versão atual do `package.json`, evitando divergência entre healthcheck, UI e release publicada

## [2.0.0] - 2026-03-21

Marco importante do projeto. Esta versão consolida ganhos de performance, segurança e organização interna. No backend, paginação server-side real foi implementada em transações, extrato e inbox; o dashboard reduziu de 19 fetchers para 7 blocos com agregações compartilhadas; exportações de PDF/Excel passaram a carregar libs sob demanda apenas no clique; e o cache de dashboard/insights ganhou invalidação segmentada por `userId` (sem fallback global). Internamente, identificadores foram migrados de PT-BR para inglês (`lancamento` → `transaction`, `pagador` → `payer`, `conta` → `account`, etc.) e helpers foram consolidados em módulos de domínio. Visualmente, a navbar e os cards de auth ganharam dot pattern + brilho em primary, faturas tiveram refinamento na hierarquia visual, e a tipografia foi unificada na família America. Inclui ainda script `scripts/backup.sh` para backup automático do PostgreSQL, importação de extratos OFX e XLS/XLSX com tela de revisão e dedup por FITID, e nova opção de zerar dados financeiros sem excluir o usuário.

### Adicionado

- Infraestrutura: script `scripts/backup.sh` para backup automático do banco PostgreSQL; configuração de destino (rclone, cron, retenção) feita separadamente; passa a gerar também `*.data.sql.gz` com dados puros de todas as tabelas públicas (`--data-only --schema=public`)
- Importação de extratos OFX e XLS/XLSX com tela de revisão, detecção automática de categoria por histórico de uso, deduplicação por FITID e acesso direto pela tabela de transações

### Alterado

- Ajustes: aba de exclusão da conta passa a oferecer opção de zerar dados financeiros (preferências, tokens do Companion, compartilhamentos) sem excluir o usuário; categorias e pagador admin são recriados em seguida.
- Performance: paginação server-side real com `count`, `limit` e `offset` em transações, extrato e inbox, com sincronização de `page`, `pageSize` e `status` na URL; `fetchInboxDialogData()` restrito ao fluxo de processamento.
- Performance: dashboard reduzido de 19 fetchers para 7 blocos com agregações compartilhadas; snapshots dedicados para navbar (avatar do pagador admin, notificações, inbox) e quick actions, ambos com cache por usuário.
- Performance: exportações de lançamentos e relatório por categoria carregam `xlsx`, `jspdf` e `jspdf-autotable` sob demanda, apenas no clique.
- Performance: agregação de insights busca o pagador admin uma vez por request, remove joins repetidos com `pagadores` e paraleliza consultas independentes do período.
- Cache: invalidação do dashboard segmentada por `userId` nas server actions; `revalidateForEntity()` agora exige `userId`, sem fallback global para dashboard.
- Cache: agregação de insights com cache por usuário e período, reaproveitando a invalidação financeira segmentada.
- Arquitetura: `getAdminPayerId` adotado em contas, orçamentos, calendário, detalhe de categoria, extrato e actions, eliminando JOINs repetidos com `payers.role`.
- Banco: unique constraints compostas em `faturas` e `orcamentos`, com migration que aborta em caso de duplicatas históricas; actions tratam conflitos de concorrência com `upsert` para status de fatura e `onConflictDoNothing` para orçamentos.
- Qualidade: `pnpm run lint` e `next build` passam sem erros de TypeScript; validação de tipos ativa no build.
- Refatoração: identificadores internos migrados de PT-BR para inglês (`lancamento` → `transaction`, `pagador` → `payer`, `conta` → `account`, `cartao` → `card`, `categoria` → `category`, `orcamento` → `budget`); strings de UI permanecem em português. Search params de lançamentos também migrados (`type`, `condition`, `payment`, `payer`, `category`, `accountCard`).
- Lançamentos recorrentes: criação de todos os meses diretamente no fluxo do lançamento, com seleção explícita da quantidade de meses no formulário.
- UI: `type-badge` renomeado para `transaction-type-badge` com mapeamento centralizado por tipo financeiro; visual unificado em tabela, detalhe de transação e cabeçalho de categoria.
- UI: navbar com `dot pattern` SVG sutil sobre a cor primária, máscara horizontal e camada de luz suave; cards de login/cadastro reaproveitam a mesma linguagem visual com `dot pattern` e brilho em `primary`.
- UI: login e cadastro reequilibrados com espaçamentos mais consistentes, largura útil fixa e cabeçalhos com descrição.
- UI: labels padronizados em formulários, tabelas, relatórios e estados vazios; skeletons com cantos menos arredondados; loading da home espelha estrutura atual (boas-vindas, navegação mensal, cards de métricas e toolbar de widgets).
- Faturas: card de resumo refinado com hierarquia clara para valor, vencimento e status; metadados em blocos discretos e faixa de ação contextual para pagamento e edição de data.
- Tipografia: aplicação carrega apenas a família `America` (`regular`, `medium` e `bold`) como fonte global, removendo personalização por usuário e distinção de fonte para valores monetários.
- Pagadores: a tela de detalhe agora mantém o card principal do pagador visível durante a navegação entre abas, sem repetir o bloco completo dentro de cada seção.
- Pagadores: detalhes sensíveis como envio automático, último envio e observações agora ficam ocultos quando o acesso ao pagador é somente leitura.
- Pagadores: o e-mail do pagador agora aparece apenas no cabeçalho fixo, evitando repetição dentro do card de detalhes.
- Relatório de tendências: a tabela e os cards mobile agora exibem a média mensal do período filtrado ao lado do total, com destaque visual em azul; a coluna de categoria também ficou mais compacta com truncamento para nomes longos.
- Dashboard: o welcome banner deixou de ser um bloco colorido para virar apenas texto destacado.
- UI base: o `Card` compartilhado agora mantém a borda neutra no estado padrão e aplica um gradiente entre `border` e `primary` no hover.
- Assets: imagens que estavam soltas na raiz de `public/` foram movidas para `public/imagens/`, com atualização dos caminhos usados por landing page, logos, exports e manifesto do app.
- Dashboard: `section-cards` foi renomeado para `dashboard-metrics-cards`; `boletos-widget` renomeado para `bill-widget`; widgets componentizados internamente por domínio (`invoices/`, `bills/`, `notes/`, `goals-progress/`, `payment-overview/`, `installment-expenses/`).
- Widgets: `widget-card` foi separado entre um card base e uma versão expansível, isolando a lógica de overflow sem alterar o visual atual dos widgets.
- Datas: helpers de `YYYY-MM-DD`, labels de vencimento/pagamento e o relógio de negócio foram centralizados em `lib/utils/date.ts`, reduzindo drift de timezone em dashboard, pagadores, calendário, exports e actions.
- Lançamentos: a tabela deixou de quebrar ao formatar datas inválidas ou serializadas como ISO completo, normalizando `purchaseDate` para `YYYY-MM-DD` com fallback seguro.
- Logos e cartões: resolução de logos e brand assets foi consolidada em `lib/logo/index.ts` e `lib/cartoes/brand-assets.ts`, com adoção em cartões, contas, notificações, inbox, relatórios e seletores.

### Corrigido

- Relatório de tendências: a coluna Média agora considera apenas os meses com gastos registrados (valores > 0), ignorando meses sem movimentação no cálculo
- Dashboard: ícones de seta nos cards de métricas (receita/despesa) estavam invertidos; cor do card de saldo ajustada para `cyan-600`
- Landing page: gradiente sobreposto removido da hero section
- Lançamentos: o schema compartilhado de observação voltou a aceitar `null`, corrigindo o erro `Invalid input: expected string, received null` ao salvar novos lançamentos sem anotação.
- Cartões/Faturas: o pagamento da fatura passou a usar o valor líquido do período no cartão, evitando que o extrato da conta registre o total bruto das despesas quando houver receitas como estornos ou créditos na mesma fatura.
- Hooks e sincronização: o provider de privacidade voltou a reagir corretamente às mudanças do modo privado, e o resumo de fatura agora reseta a data de pagamento quando a prop inicial deixa de existir.
- Compatibilidade da refatoração de hooks e relatórios: `useMobile`/`useIsMobile` voltaram a ter exports compatíveis, o shim de `components/ui/use-mobile.ts` foi restaurado para o sidebar e `lib/relatorios/types.ts` voltou a reexportar os tipos usados pelos fetchers legados.
- Widgets expansíveis: o shell compartilhado voltou a aplicar `relative` e `overflow-hidden`, mantendo o gradiente e o botão "Ver tudo" presos ao card.
- Dashboard: o widget "Lançamentos por categoria" deixou de ler a categoria salva no `sessionStorage` durante a renderização inicial, evitando mismatch de hidratação entre servidor e cliente.

### Removido

- Dashboard/Ajustes: toda a implementação legada de `magnet-lines` foi removida, incluindo componente órfão, preferência de usuário e a coluna `disable_magnetlines` do schema com migration dedicada.

## [1.7.7] - 2026-03-05

Versão de organização interna sem mudanças visíveis grandes. Períodos e navegação mensal passaram a usar os helpers centrais de período (`YYYY-MM`), hooks locais (calculadora, month-picker, logo picker) foram movidos pra perto das respectivas features e `components/navbar`/`sidebar` foram consolidados em `components/navigation/*`. Análise de parcelas migrou para `/relatorios/analise-parcelas`, exportações em PDF/CSV/Excel ganharam melhor branding e apresentação, e a calculadora teve ajustes de estabilidade no arrasto.

### Alterado

- Períodos e navegação mensal: `useMonthPeriod` passou a usar os helpers centrais de período (`YYYY-MM`), o month-picker foi simplificado e o rótulo visual agora segue o formato `Março 2026`.
- Hooks e organização: hooks locais de calculadora, month-picker, logo picker e sidebar foram movidos para perto das respectivas features, deixando `/hooks` focado nos hooks realmente compartilhados.
- Estado de formulários e responsividade: `useFormState` ganhou APIs explícitas de reset/substituição no lugar do setter cru, e `useIsMobile` foi atualizado para assinatura estável com `useSyncExternalStore`, reduzindo a troca estrutural inicial no sidebar entre mobile e desktop.
- Navegação e estrutura compartilhada: `components/navbar` e `components/sidebar` foram consolidados em `components/navigation/*`, componentes globais migraram para `components/shared/*` e os imports foram padronizados no projeto.
- Dashboard e relatórios: a análise de parcelas foi movida para `/relatorios/analise-parcelas`, ações rápidas e widgets do dashboard foram refinados, e os cards de relatórios ganharam ajustes para evitar overflow no mobile.
- Pré-lançamentos e lançamentos: tabs e cards da inbox ficaram mais consistentes no mobile, itens descartados podem voltar para `Pendente` e compras feitas no dia do fechamento do cartão agora entram na próxima fatura.
- Tipografia e exportações: suporte a `SF Pro` foi removido, a validação de fontes ficou centralizada em `public/fonts/font_index.ts` e as exportações em PDF/CSV/Excel receberam melhor branding e apresentação.
- Calculadora e diálogos: o arraste ficou mais estável, os bloqueios de fechamento externo foram reforçados e o display interno foi reorganizado para uso mais consistente.
- Também houve ajustes menores de responsividade, espaçamento e acabamento visual em telas mobile, modais e detalhes de interface.

## [1.7.6] - 2026-03-02

Esta versão adiciona suporte completo a Passkeys (WebAuthn) via `@better-auth/passkey`: nova aba em `/ajustes` permite listar, adicionar, renomear e remover credenciais, e a tela de login ganhou ação dedicada para passkey. O dashboard ganhou widget de Anotações e atalhos rápidos na toolbar de widgets pra criar Receita, Despesa ou Anotação direto. Top Estabelecimentos foi unificado num único widget com abas, e o widget "Lançamentos recentes" foi substituído por "Progresso de metas" com lista de orçamentos do período (gasto, limite e percentual de uso por categoria).

### Adicionado

- Suporte completo a Passkeys (WebAuthn) com plugin `@better-auth/passkey` no servidor e `passkeyClient` no cliente de autenticação
- Tabela `passkey` no banco de dados para persistência de credenciais WebAuthn vinculadas ao usuário
- Nova aba **Passkeys** em `/ajustes` com gerenciamento de credenciais: listar, adicionar, renomear e remover passkeys
- Ação de login com passkey na tela de autenticação (`/login`)
- Dashboard: botões rápidos na toolbar de widgets para `Nova receita`, `Nova despesa` e `Nova anotação` com abertura direta dos diálogos correspondentes
- Widget de **Anotações** no dashboard com listagem das anotações ativas, ações discretas de editar e ver detalhes, e atalho para `/anotacoes`

### Alterado

- `PasskeysForm` refatorado para melhor experiência com React 19/Next 16: detecção de suporte do navegador, bloqueio de ações simultâneas e atualização da lista sem loader global após operações
- Widget de pagadores no dashboard agora exibe variação percentual em relação ao mês anterior (seta + cor semântica), seguindo o padrão visual dos widgets de categorias
- Dashboard: widgets `Condições de Pagamentos` + `Formas de Pagamento` unificados em um único widget com abas; `Top Estabelecimentos` + `Maiores Gastos do Mês` também unificados em widget com abas
- Relatórios: rota de Top Estabelecimentos consolidada em `/relatorios/estabelecimentos`
- Dashboard: widget `Lançamentos recentes` removido e substituído por `Progresso de metas` com lista de orçamentos do período (gasto, limite configurado e percentual de uso por categoria)
- Dashboard: `fetchDashboardData` deixou de carregar `notificationsSnapshot` (notificações continuam sendo carregadas no layout), reduzindo uma query no carregamento da página inicial

### Corrigido

- Login com passkey na tela de autenticação agora fica disponível em navegadores com WebAuthn, mesmo sem suporte a Conditional UI
- Listagem de passkeys em Ajustes agora trata `createdAt` ausente sem gerar data inválida na interface
- Migração `0017_previous_warstar` tornou-se idempotente para colunas de `preferencias_usuario` com `IF NOT EXISTS`, evitando falha em bancos já migrados

### Removido

- Código legado não utilizado no dashboard: widget e fetcher de `Lançamentos Recentes`
- Componente legado `CategoryCard` em categorias (substituído pelo layout atual em tabela)
- Componente `AuthFooter` não utilizado na autenticação
- Barrel files sem consumo em `components/relatorios`, `components/lancamentos` e `components/lancamentos/shared`
- Rota legada `/top-estabelecimentos` e arquivos auxiliares (`layout.tsx` e `loading.tsx`) removidos

## [1.7.5] - 2026-02-28

Versão pequena de polimento: ações para excluir item individual (processado/descartado) e limpar itens em lote por status na inbox de pré-lançamentos, redesign dos cards e diálogos dos widgets de boletos e faturas com indicação "Atrasado / Pagar" quando vencidos e não pagos, e migração da página de categorias de cards pra layout em tabela com link direto para detalhe e ações inline.

### Adicionado

- Inbox de pré-lançamentos: ações para excluir item individual (processado/descartado) e limpar itens em lote por status

### Alterado

- Página de categorias: layout migrado de cards para tabela com link direto para detalhe, ícone da categoria e ações inline de editar/remover
- Widgets de boletos e faturas no dashboard: cards e diálogos redesenhados, com destaque visual para status e valores
- Estados de vencimento em boletos e faturas: quando vencidos e não pagos, exibem indicação "Atrasado / Pagar"
- Notificações de faturas: exibição de logo do cartão (quando disponível) e atualização dos ícones da listagem

### Corrigido

- `parseDueDate` no widget de faturas agora retorna também a data parseada com fallback seguro (`date: null`) para evitar comparações inválidas
- Formatação do `components/dashboard/invoices-widget.tsx` ajustada para passar no lint

## [1.7.4] - 2026-02-28

Versão de polimento de responsividade no mobile: 26 componentes ajustados (navbar, filtros, skeletons, widgets, dialogs), card de análise de parcelas empilhado verticalmente em telas pequenas e cards do top estabelecimentos reorganizados em coluna única no mobile. Inclui também regra mais inteligente em "Remover selecionados" — quando todos os itens pertencem à mesma série, abre dialog de escopo com 3 opções; e ajuste no consumo de limite por despesa recorrente no cartão (só consome quando a data já passou).

### Alterado

- Card de análise de parcelas (`/dashboard/analise-parcelas`): layout empilhado no mobile — nome/cartão e valores Total/Pendente em linhas separadas ao invés de lado-a-lado, evitando truncamento
- Página de top estabelecimentos (`/top-estabelecimentos`): cards "Top Estabelecimentos por Frequência" e "Principais Categorias" empilhados verticalmente no mobile (`grid-cols-1 lg:grid-cols-2`)
- Padding da lista de parcelas expandida reduzido no mobile (`px-2 sm:px-8`)
- Ajustes gerais de responsividade em navbar, filtros, skeletons, widgets e dialogs (26 componentes)
- Remover selecionados: quando todos os itens selecionados pertencem à mesma série (parcelado ou recorrente), abre dialog de escopo com 3 opções ao invés de confirmação simples (parcial da PR #18)
- Despesa recorrente no cartão de crédito: só consome o limite do cartão quando a data da ocorrência já passou; mesma regra no relatório de cartões (parcial da PR #18)

## [1.7.3] - 2026-02-27

Versão pequena com nova prop `compact` no DatePicker (formato abreviado "28 fev", sem "de" e sem ano) e modal de múltiplos lançamentos reformulado: selects de conta e cartão separados por forma de pagamento, InlinePeriodPicker ao escolher cartão de crédito e DatePicker compacto.

### Adicionado

- Prop `compact` no DatePicker para formato abreviado "28 fev" (sem "de" e sem ano)

### Alterado

- Modal de múltiplos lançamentos reformulado: selects de conta e cartão separados por forma de pagamento, InlinePeriodPicker ao selecionar cartão de crédito, grid full-width, DatePicker compacto
- Opção "Boleto" removida das formas de pagamento no modal de múltiplos lançamentos

## [1.7.2] - 2026-02-26

Versão de polimento dos diálogos: padding maior (p-10), largura padronizada em `max-w-xl` e botões do footer com largura igual; o lançamento dialog ganhou seção colapsável "Condições e anotações" e cálculo automático do período da fatura via `deriveCreditCardPeriod()`. Inclui também uma faxina de tipos (non-null assertions removidas, `any` substituído por tipos explícitos em 15+ arquivos) e remoção de 6 componentes e 20+ funções/tipos sem uso.

### Alterado

- Dialogs padronizados: padding maior (p-10), largura max-w-xl, botões do footer com largura igual (flex-1)
- Lançamento dialog simplificado: período da fatura calculado automaticamente a partir da data de compra + dia de fechamento do cartão via `deriveCreditCardPeriod()`
- Seção "Condições e anotações" colapsável no lançamento dialog
- Mass-add dialog: campo unificado conta/cartão com parsing por prefixo, period picker apenas para cartão de crédito
- PeriodPicker removido dos campos básicos; substituído por InlinePeriodPicker inline no cartão de crédito

### Corrigido

- Non-null assertions (!) substituídas por type assertions ou optional chaining com guards em 15+ arquivos
- `any` substituído por `unknown` ou tipos explícitos (use-form-state, pagadores/data, ajustes/actions, insights/actions)
- Hooks com dependências exaustivas: magnet-lines (useEffect antes de early return), lancamentos-filters (useCallback), inbox-page (useCallback + deps)
- `Error` component renomeado para `ErrorComponent` evitando shadowing do global

### Removido

- 6 componentes não utilizados: dashboard-grid, expenses/income-by-category widgets, installment analysis panels, fatura-warning-dialog
- 20+ funções/tipos não utilizados: successResult, generateApiToken, validateApiToken, getTodayUTC/Local, calculatePercentage, roundToDecimals, safeParseInt/Float, isPeriodValid, getLastPeriods, entre outros
- FaturaWarningDialog e checkFaturaStatusAction (substituídos por derivação automática de período)

## [1.7.1] - 2026-02-24

Esta versão substitui o header lateral por uma topbar de navegação com backdrop blur e links agrupados em 5 seções (Dashboard, Lançamentos, Cartões, Relatórios, Ferramentas), expande o sino de notificações pra exibir orçamentos estourados e pré-lançamentos pendentes em seções separadas, e cria página dedicada de changelog em `/changelog` (acessível pelo menu do usuário com a versão atual exibida ao lado).

### Adicionado

- Topbar de navegação substituindo o header fixo: backdrop blur, links agrupados em 5 seções (Dashboard, Lançamentos, Cartões, Relatórios, Ferramentas)
- Dropdown Ferramentas na topbar consolidando calculadora e modo privacidade
- Sino de notificações expandido: exibe orçamentos estourados e pré-lançamentos pendentes com seções separadas e contagem agregada
- Página dedicada de changelog em `/changelog`
- Link para o changelog no menu do usuário com versão exibida ao lado

### Alterado

- Logo refatorado com variante compacta para uso na topbar
- Menu do usuário incorpora o botão de logout e link para ajustes
- Links da topbar em lowercase; layout centralizado em max-w-8xl
- Data no changelog exibida no formato dd/mm/aaaa

### Removido

- Header lateral substituído pela topbar
- Aba Changelog removida de Ajustes (agora é página própria)
- Componentes separados de logout e modo privacidade (incorporados à topbar)

## [1.6.3] - 2026-02-19

Correção pontual: variável `RESEND_FROM_EMAIL` não era lida corretamente do `.env` quando o valor continha espaços (precisa estar entre aspas). Leitura centralizada em `lib/email/resend.ts` com `getResendFromEmail()` e carregamento explícito do `.env` no contexto de Server Actions.

### Corrigido

- E-mail Resend: variável `RESEND_FROM_EMAIL` não era lida do `.env` (valores com espaço precisam estar entre aspas). Leitura centralizada em `lib/email/resend.ts` com `getResendFromEmail()` e carregamento explícito do `.env` no contexto de Server Actions

### Alterado

- `.env.example`: `RESEND_FROM_EMAIL` com valor entre aspas e comentário para uso em Docker/produção
- `docker-compose.yml`: env do app passa `RESEND_FROM_EMAIL` (em vez de `EMAIL_FROM`) para o container, alinhado ao nome usado pela aplicação

## [1.6.2] - 2026-02-19

Correção pontual no mobile: ao selecionar um logo no diálogo de criação de conta/cartão, o diálogo principal fechava inesperadamente. Adicionado `stopPropagation` nos eventos de click/touch dos botões e delay com `requestAnimationFrame` antes de fechar o seletor.

### Corrigido

- Bug no mobile onde, ao selecionar um logo no diálogo de criação de conta/cartão, o diálogo principal fechava inesperadamente: adicionado `stopPropagation` nos eventos de click/touch dos botões de logo e delay com `requestAnimationFrame` antes de fechar o seletor de logo

## [1.6.1] - 2026-02-18

Versão pequena: nome do estabelecimento padronizado para transferências entre contas ("Saída - Transf. entre contas" e "Entrada - Transf. entre contas") com anotação no formato "de {origem} -> {destino}", e correção de avisos `width(-1) and height(-1)` do `ChartContainer` no console.

### Alterado

- Transferências entre contas: nome do estabelecimento passa a ser "Saída - Transf. entre contas" na saída e "Entrada - Transf. entre contas" na entrada e adicionando em anotação no formato "de {conta origem} -> {conta destino}"
- ChartContainer (Recharts): renderização do gráfico apenas após montagem no cliente e uso de `minWidth`/`minHeight` no ResponsiveContainer para evitar aviso "width(-1) and height(-1)" no console

## [1.6.0] - 2026-02-18

Versão de personalização da tabela de lançamentos. Duas novas preferências em Ajustes > Extrato e lançamentos: "Anotações em coluna" (controla se a anotação aparece como coluna ou tooltip no ícone) e "Ordem das colunas" (lista ordenável por arrasto pra reordenar Estabelecimento, Transação, Valor etc.). Inclui ajustes mobile no header do dashboard (fixo só no mobile) e na rolagem horizontal de tabs e botões de ação.

### Adicionado

- Preferência "Anotações em coluna" em Ajustes > Extrato e lançamentos: quando ativa, a anotação dos lançamentos aparece em coluna na tabela; quando inativa, permanece no balão (tooltip) no ícone
- Preferência "Ordem das colunas" em Ajustes > Extrato e lançamentos: lista ordenável por arraste para definir a ordem das colunas na tabela do extrato e dos lançamentos (Estabelecimento, Transação, Valor, etc.); a linha inteira é arrastável
- Coluna `extrato_note_as_column` e `lancamentos_column_order` na tabela `preferencias_usuario` (migrations 0017 e 0018)
- Constantes e labels das colunas reordenáveis em `lib/lancamentos/column-order.ts`

### Alterado

- Header do dashboard fixo apenas no mobile (`fixed top-0` com `md:static`); conteúdo com `pt-12 md:pt-0` para não ficar sob o header
- Abas da página Ajustes (Preferências, Companion, etc.): no mobile, rolagem horizontal com seta indicando mais opções à direita; scrollbar oculta
- Botões "Novo orçamento" e "Copiar orçamentos do último mês": no mobile, rolagem horizontal  (`h-8`, `text-xs`)
- Botões "Nova Receita", "Nova Despesa" e ícone de múltiplos lançamentos: no mobile, mesma rolagem horizontal + botões menores
- Tabela de lançamentos aplica a ordem de colunas salva nas preferências (extrato, lançamentos, categoria, fatura, pagador)
- Adicionado variavel no docker compose para manter o caminho do volume no compose up/down

**Contribuições:** [Guilherme Bano](https://github.com/Gbano1)

## [1.5.3] - 2026-02-21

Versão focada no painel do pagador (novo card "Status de Pagamento" com totais pagos/pendentes e listagem individual de boletos com data de vencimento, data de pagamento e status), além de SEO completo na landing page (Open Graph, Twitter Card, JSON-LD Schema.org, sitemap.xml e robots.txt) e layout específico com metadados ricos. Imagens da landing convertidas de PNG para WebP para melhor performance.

### Adicionado

- Painel do pagador: card "Status de Pagamento" com totais pagos/pendentes e listagem individual de boletos com data de vencimento, data de pagamento e status
- Funções `fetchPagadorBoletoItems` e `fetchPagadorPaymentStatus` em `lib/pagadores/details.ts`
- SEO completo na landing page: metadata Open Graph, Twitter Card, JSON-LD Schema.org, sitemap.xml (`/app/sitemap.ts`) e robots.txt (`/app/robots.ts`)
- Layout específico da landing page (`app/(landing-page)/layout.tsx`) com metadados ricos

### Corrigido

- Validação obrigatória de categoria, conta e cartão no dialog de lançamento — agora validada no cliente (antes do submit) e no servidor via Zod
- Atributo `lang` do HTML corrigido de `en` para `pt-BR`

### Alterado

- Painel do pagador reorganizado em grid de 3 colunas com cards de Faturas, Boletos e Status de Pagamento
- `PagadorBoletoCard` refatorado para exibir lista de boletos individuais em vez de resumo agregado
- Imagens da landing page convertidas de PNG para WebP (melhora de performance)
- Template de título dinâmico no layout raiz (`%s | OpenMonetis`)

## [1.5.2] - 2026-02-16

Reforma visual da landing page: hero com gradient sutil e tipografia responsiva, dashboard preview sem bordas pra visual mais limpo, seção "Funcionalidades" reorganizada em 6 cards principais + 6 extras compactos, seção "Como usar" com tabs Docker (Recomendado) vs Manual e footer simplificado em 3 colunas. Inclui menu hamburger mobile com Sheet drawer, animações fade-in via Intersection Observer e seção dedicada ao OpenMonetis Companion com screenshots e fluxo de captura.

### Alterado

- Landing page reformulada: visual modernizado, melhor experiência mobile e novas seções
- Hero section com gradient sutil e tipografia responsiva
- Dashboard preview sem bordas para visual mais limpo
- Seção "Funcionalidades" reorganizada em 2 blocos: 6 cards principais + 6 extras compactos
- Seção "Como usar" com tabs Docker (Recomendado) vs Manual
- Footer simplificado com 3 colunas (Projeto, Companion, descrição)
- Métricas de destaque (widgets, self-hosted, stars, forks) entre hero e dashboard preview
- Espaçamento e padding otimizados para mobile em todas as seções

### Adicionado

- Menu hamburger mobile com Sheet drawer (`components/landing/mobile-nav.tsx`)
- Animações de fade-in no scroll via Intersection Observer (`components/landing/animate-on-scroll.tsx`)
- Seção dedicada ao OpenMonetis Companion com screenshot do app, fluxo de captura e bancos suportados
- Galeria "Conheça as telas" com screenshots de Lançamentos, Calendário e Cartões
- Link "Conheça as telas" na navegação (desktop e mobile)
- Componente de tabs para setup (`components/landing/setup-tabs.tsx`)

## [1.5.1] - 2026-02-16

Esta versão renomeia o projeto de **OpenSheets** para **OpenMonetis** em todo o codebase (~40 arquivos: package.json, manifests, layouts, componentes, server actions, emails, Docker, docs e landing page). URLs do repositório atualizados de `opensheets-app` para `openmonetis`, image Docker renomeada para `felipegcoutinho/openmonetis` e logo textual atualizado. Inclui também suporte a multi-domínio via `PUBLIC_DOMAIN` (domínio público serve apenas a landing page, com middleware bloqueando rotas do app).

### Alterado

- Projeto renomeado de **OpenSheets** para **OpenMonetis** em todo o codebase (~40 arquivos): package.json, manifests, layouts, componentes, server actions, emails, Docker, docs e landing page
- URLs do repositório atualizados de `opensheets-app` para `openmonetis`
- Docker image renomeada para `felipegcoutinho/openmonetis`
- Logo textual atualizado (`logo_text.png`)

### Adicionado

- Suporte a multi-domínio via `PUBLIC_DOMAIN`: domínio público serve apenas a landing page (sem botões de login/cadastro, rotas do app bloqueadas pelo middleware)
- Variável de ambiente `PUBLIC_DOMAIN` no `.env.example` com documentação

## [1.5.0] - 2026-02-15

Versão de personalização tipográfica: 13 fontes disponíveis (incluindo SF Pro Display, SF Pro Rounded, Inter, Geist Sans, Roboto, Reddit Sans, JetBrains Mono e outras) configuráveis por usuário tanto pra interface quanto pros valores monetários, com FontProvider que aplica a troca instantaneamente via CSS variables sem necessidade de reload. Fontes Apple SF Pro carregadas localmente com 4 pesos (Regular, Medium, Semibold, Bold) e novas colunas `system_font` e `money_font` na tabela `preferencias_usuario`.

### Adicionado

- Customização de fontes nas preferências — fonte da interface e fonte de valores monetários configuráveis por usuário
- 13 fontes disponíveis: AI Sans, Anthropic Sans, SF Pro Display, SF Pro Rounded, Inter, Geist Sans, Roboto, Reddit Sans, Fira Sans, Ubuntu, JetBrains Mono, Fira Code, IBM Plex Mono
- FontProvider com preview ao vivo — troca de fonte aplica instantaneamente via CSS variables, sem necessidade de reload
- Fontes Apple SF Pro (Display e Rounded) carregadas localmente com 4 pesos (Regular, Medium, Semibold, Bold)
- Colunas `system_font` e `money_font` na tabela `preferencias_usuario`

### Corrigido

- Cores de variação invertidas na tabela de receitas em `/relatorios/tendencias` — aumento agora é verde (bom) e diminuição é vermelho (ruim), consistente com a semântica de receita

### Alterado

- Sistema de fontes migrado de className direto para CSS custom properties (`--font-app`, `--font-money`) via `@theme inline`
- MoneyValues usa `var(--font-money)` em vez de classe fixa, permitindo customização

## [1.4.1] - 2026-02-15

Versão focada na inbox de pré-lançamentos: novas abas "Pendentes", "Processados" e "Descartados" (antes só pendentes), logo do cartão/conta exibido automaticamente nos cards via matching por nome do app, pre-fill automático do cartão de crédito ao processar e badges de status com data nos itens já processados/descartados em modo readonly. Cor `--warning` ajustada para melhor contraste (mais alaranjada).

### Adicionado

- Abas "Pendentes", "Processados" e "Descartados" na página de pré-lançamentos (antes exibia apenas pendentes)
- Logo do cartão/conta exibido automaticamente nos cards de pré-lançamento via matching por nome do app
- Pre-fill automático do cartão de crédito ao processar pré-lançamento (match pelo nome do app)
- Badge de status e data nos cards de itens já processados/descartados (modo readonly)

### Corrigido

- `revalidateTag("dashboard", "max")` para invalidar todas as entradas de cache da tag (antes invalidava apenas a mais recente)
- Cor `--warning` ajustada para melhor contraste (mais alaranjada)
- `EstabelecimentoLogo` não precisava de `"use client"` — removido
- Fallback no cálculo de `fontSize` em `EstabelecimentoLogo`

### Alterado

- Nome do estabelecimento formatado em Title Case ao processar pré-lançamento
- Subtítulo da página de pré-lançamentos atualizado

## [1.4.0] - 2026-02-07

Reforma do design system: ~60+ componentes migrados de cores hardcoded do Tailwind (`green-500`, `red-600`, `amber-500`, `blue-500` etc.) pra tokens semânticos (`success`, `destructive`, `warning`, `info`); adicionados novos tokens `--success`, `--warning`, `--info` (com foregrounds) tanto em light quanto dark mode, novas variantes `success` e `info` no Badge, e cores de chart estendidas de 6 para 10. Inclui também correção do bug de invalidação de cache do dashboard que impedia widgets de boleto/fatura de atualizar após pagamento, e fix de scroll em listas Popover+Command (estabelecimento, categorias, filtros) com a prop `modal`.

### Corrigido

- Widgets de boleto/fatura não atualizavam após pagamento: actions de fatura (`updateInvoicePaymentStatusAction`, `updatePaymentDateAction`) e antecipação de parcelas não invalidavam o cache do dashboard
- Substituídos `revalidatePath()` manuais por `revalidateForEntity()` nas actions de fatura e antecipação
- Expandido `revalidateConfig.cartoes` para incluir `/contas` e `/lancamentos` (afetados por pagamento de fatura)
- Scroll não funcionava em listas Popover+Command (estabelecimento, categorias, filtros): adicionado `modal` ao Popover nos 4 componentes afetados

### Adicionado

- Link "detalhes" no card de orçamento para navegar diretamente à página da categoria
- Indicadores de tendência coloridos nos cards de métricas do dashboard (receitas, despesas, balanço, previsto) com cores semânticas sutis
- Tokens semânticos de estado no design system: `--success`, `--warning`, `--info` (com foregrounds) para light e dark mode
- Cores de chart estendidas de 6 para 10 (`--chart-7` a `--chart-10`: teal, violet, cyan, lime)
- Variantes `success` e `info` no componente Badge

### Alterado

- Migrados ~60+ componentes de cores hardcoded do Tailwind (`green-500`, `red-600`, `amber-500`, `blue-500`, etc.) para tokens semânticos (`success`, `destructive`, `warning`, `info`)
- Unificados 3 arrays duplicados de cores de categorias (em `category-report-chart.tsx`, `category-history.ts`, `category-history-widget.tsx`) para importação única de `category-colors.ts`
- Month picker migrado de tokens customizados (`--month-picker`) para tokens padrão (`--card`)
- Dark mode normalizado: hues consistentes (~70 warm family) em vez de valores dispersos
- Token `--accent` ajustado para ser visualmente distinto de `--background`
- Token `--card` corrigido para branco limpo (`oklch(100% 0 0)`)

### Removido

- Tokens não utilizados: `--dark`, `--dark-foreground`, `--month-picker`, `--month-picker-foreground`

## [1.3.1] - 2026-02-06

Versão pequena: calculadora arrastável via drag handle no header do dialog, callback `onSelectValue` pra inserir valor diretamente no campo de lançamento, e nova aba "Changelog" em Ajustes com histórico parseado do `CHANGELOG.md`. As páginas de itens ativos e arquivados em Cartões, Contas e Anotações foram unificadas com sistema de tabs (mesmo padrão de Categorias), eliminando rotas separadas e nomenclatura inconsistente.

### Adicionado

- Calculadora arrastável via drag handle no header do dialog
- Callback `onSelectValue` na calculadora para inserir valor diretamente no campo de lançamento
- Aba "Changelog" em Ajustes com histórico de versões parseado do CHANGELOG.md

### Alterado

- Unificadas páginas de itens ativos e arquivados em Cartões, Contas e Anotações com sistema de tabs (padrão Categorias)
- Removidas rotas separadas `/cartoes/inativos`, `/contas/inativos` e `/anotacoes/arquivadas`
- Removidos sub-links de inativos/arquivados da sidebar
- Padronizada nomenclatura para "Arquivados"/"Arquivadas" em todas as entidades

## [1.3.0] - 2026-02-06

Versão de performance no dashboard: indexes compostos em `lancamentos`, cache cross-request via `unstable_cache` com tag `"dashboard"` e TTL de 120s, e invalidação automática em mutations financeiras via `revalidateTag`. Eliminados ~20 JOINs com a tabela `pagadores` (substituídos por filtro direto via `pagadorId`) e queries consolidadas (income-expense-balance: 12→1 com GROUP BY; payment-status: 2→1; expenses/income por categoria: 4→2). Auth session deduplicada por request via `React.cache()` e scan de métricas limitado a 24 meses.

### Adicionado

- Indexes compostos em `lancamentos`: `(userId, period, transactionType)` e `(pagadorId, period)`
- Cache cross-request no dashboard via `unstable_cache` com tag `"dashboard"` e TTL de 120s
- Invalidação automática do cache do dashboard via `revalidateTag("dashboard")` em mutations financeiras
- Helper `getAdminPagadorId()` com `React.cache()` para lookup cacheado do admin pagador

### Alterado

- Eliminados ~20 JOINs com tabela `pagadores` nos fetchers do dashboard (substituídos por filtro direto com `pagadorId`)
- Consolidadas queries de income-expense-balance: 12 queries → 1 (GROUP BY period + transactionType)
- Consolidadas queries de payment-status: 2 queries → 1 (GROUP BY transactionType)
- Consolidadas queries de expenses/income-by-category: 4 queries → 2 (GROUP BY categoriaId + period)
- Scan de métricas limitado a 24 meses ao invés de histórico completo
- Auth session deduplicada por request via `React.cache()`
- Widgets de dashboard ajustados para aceitar `Date | string` (compatibilidade com serialização do `unstable_cache`)
- `CLAUDE.md` otimizado de ~1339 linhas para ~140 linhas

## [1.2.6] - 2025-02-04

Versão de adaptação ao React 19 compiler: removidos ~60 `useCallback`/`useMemo` desnecessários, wrappers `React.memo` redundantes e simplificação de padrões de hidratação com `useSyncExternalStore`. Sem mudanças visíveis ao usuário — só faxina interna alinhada às novas otimizações automáticas do compilador.

### Alterado

- Refatoração para otimização do React 19 compiler
- Removidos `useCallback` e `useMemo` desnecessários (~60 instâncias)
- Removidos `React.memo` wrappers desnecessários
- Simplificados padrões de hidratação com `useSyncExternalStore`

### Arquivos modificados

- `hooks/use-calculator-state.ts`
- `hooks/use-form-state.ts`
- `hooks/use-month-period.ts`
- `components/auth/signup-form.tsx`
- `components/contas/accounts-page.tsx`
- `components/contas/transfer-dialog.tsx`
- `components/lancamentos/table/lancamentos-filters.tsx`
- `components/sidebar/nav-main.tsx`
- `components/month-picker/nav-button.tsx`
- `components/month-picker/return-button.tsx`
- `components/privacy-provider.tsx`
- `components/dashboard/category-history-widget.tsx`
- `components/anotacoes/note-dialog.tsx`
- `components/categorias/category-dialog.tsx`
- `components/confirm-action-dialog.tsx`
- `components/orcamentos/budget-dialog.tsx`

## [1.2.5] - 2025-02-01

Versão pequena: novo widget de pagadores no dashboard com avatares atualizados.

### Adicionado

- Widget de pagadores no dashboard
- Avatares atualizados para pagadores

## [1.2.4] - 2025-01-22

Correção pontual: preservação de formatação nas anotações e ajuste no layout do card de anotações.

### Corrigido

- Preservar formatação nas anotações
- Layout do card de anotações

## [1.2.3] - 2025-01-22

Versão pequena: versão do app passa a aparecer na sidebar e atualização da documentação.

### Adicionado

- Versão exibida na sidebar
- Documentação atualizada

## [1.2.2] - 2025-01-22

Versão de manutenção: atualização de dependências e formatação aplicada em todo o código.

### Alterado

- Atualização de dependências
- Aplicada formatação no código
