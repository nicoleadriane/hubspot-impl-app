# Roadmap: multiportal, seguranca agentic e providers de IA

Criado em: 2026-05-28
Atualizado em: 2026-05-29

Este roadmap define a ordem recomendada para evoluir o app de um workspace com um portal HubSpot principal para um SaaS multiportal, depois endurecer a seguranca do agente e, por fim, adicionar providers como AWS Bedrock e Vertex AI. A premissa e simples: antes de proteger e trocar providers, o modelo de tenancy precisa refletir o produto real. Trocar o provedor do modelo melhora governanca de infraestrutura e residencia de dados, mas nao reduz sozinho os riscos agentic do app. O app ainda precisa controlar tool use, memoria, contexto, auditoria e acoes de alto impacto no HubSpot.

## Objetivos

- Reduzir blast radius das tools do agente.
- Suportar multiplos portais HubSpot dentro de um workspace.
- Separar claramente o cliente SaaS, o workspace, o portal HubSpot do cliente final, as iniciativas e as tasks.
- Separar acoes automaticas de acoes que exigem aprovacao humana.
- Melhorar rastreabilidade de tool calls, arquivos, contexto e mudancas no HubSpot.
- Preparar a arquitetura para adicionar Bedrock e Vertex AI sem substituir Anthropic direto de uma vez.
- Permitir escolha explicita de provider, modelo, regiao e politica de dados por workspace, com heranca para portais, iniciativas e tasks.

## Principios

- Least agency: cada tool deve fazer o minimo necessario.
- Dados externos sao nao confiaveis ate serem tratados como contexto, nao instrucao.
- Aprovacao humana deve existir para acoes de alto impacto, nao para operacoes locais de baixo risco.
- Memoria permanente do cliente precisa de origem, versao e possibilidade de rollback.
- Toda acao do agente deve ser explicavel depois: quem pediu, qual modelo decidiu, qual tool executou e qual foi o resultado.
- Configuracoes de provider/modelo devem ser politicas do workspace do cliente SaaS, nao uma decisao global unica do app.
- Inicialmente, Bedrock e Vertex AI rodam nas contas cloud gerenciadas pelo SaaS. Contas cloud proprias do cliente ficam fora do escopo ate existir uma exigencia enterprise forte.
- Clerk deve cuidar de identidade, organizacoes e papeis basicos; entitlements, quotas e enforcement de plano ficam no banco e no backend do app.

## Fase 0: modelo SaaS multiportal

Objetivo: alinhar o modelo do produto antes das mudancas de seguranca e providers.

Modelo alvo:

- O cliente SaaS compra acesso ao app.
- Cada cliente SaaS possui um workspace.
- Cada workspace pode conectar varios portais HubSpot.
- Cada portal HubSpot representa um cliente final do cliente SaaS.
- Cada portal HubSpot possui iniciativas.
- Cada iniciativa possui tasks/chats, arquivos, discovery, outputs, dados de teste e entregaveis.

Entregas:

- Remover a premissa de uma unica `hubspot_connection` por workspace.
- Introduzir uma entidade explicita para portal HubSpot conectado ao workspace.
- Mover iniciativas para baixo do portal HubSpot, mantendo `workspace_id` como campo denormalizado quando necessario para RLS e queries.
- Ajustar OAuth para conectar, listar, trocar e remover portais dentro de um workspace.
- Atualizar navegacao: workspace -> portais HubSpot -> iniciativas -> chats/files.
- Ajustar contexto do cliente para existir no nivel correto:
  - contexto do workspace: informacoes do cliente SaaS e preferencias globais;
  - contexto do portal: informacoes do cliente final e do portal HubSpot;
  - contexto da iniciativa: discovery, decisoes e entregaveis da implementacao.
- Atualizar auditoria e usage para incluir o portal HubSpot afetado.
- Criar migracao cuidadosa para dados existentes, tratando o portal atual como portal padrao do workspace.

Prioridade: maxima. Esta fase vem antes da seguranca agentic porque as politicas de seguranca, contexto, auditoria e providers precisam saber qual portal HubSpot esta sendo afetado.

## Fase 1: mapa de risco das tools

Objetivo: saber exatamente o que o agente pode fazer hoje e qual politica se aplica a cada tool.

Entregas:

- Classificar cada tool como baixo, medio ou alto risco.
- Separar tools por tipo: leitura, criacao local, alteracao HubSpot, delecao, envio externo e bulk action.
- Definir politica padrao:
  - leitura: sem aprovacao;
  - criar arquivo no workspace: sem aprovacao;
  - atualizar contexto do cliente: revisao com diff;
  - alterar HubSpot: aprovacao obrigatoria;
  - deletar, enviar ou executar bulk action: aprovacao forte.
- Registrar essa classificacao em codigo ou configuracao, nao apenas no prompt.

Prioridade: alta.

## Fase 2: approval gates melhores

Objetivo: aprovar somente onde existe risco real.

Entregas:

- Manter criacao de arquivos no workspace como acao direta.
- Exigir aprovacao para mudancas no HubSpot.
- Mostrar preview claro antes de acoes de alto risco:
  - portal afetado;
  - objeto afetado;
  - quantidade de registros;
  - acao exata;
  - risco;
  - possibilidade de rollback quando existir.
- Bloquear acoes destrutivas sem confirmacao explicita.

Prioridade: alta.

## Fase 3: auditoria de acoes do agente

Objetivo: conseguir responder "o que o agente fez, por que e usando qual dado".

Entregas:

- Logar cada tool call com:
  - usuario;
  - workspace;
  - iniciativa;
  - chat/task;
  - provider;
  - modelo;
  - tool;
  - input resumido;
  - output resumido;
  - status;
  - custo;
  - timestamp.
- Registrar aprovacoes e rejeicoes humanas.
- Criar uma tela simples de "Atividade do agente".
- Permitir filtrar por workspace, iniciativa, tool, status e periodo.

Prioridade: alta.

## Fase 4: seguranca do contexto do cliente

Objetivo: impedir que a memoria permanente vire uma fonte contaminada.

Entregas:

- Versionar o contexto do cliente.
- Salvar cada fato duravel com origem:
  - conversa;
  - arquivo;
  - usuario;
  - data;
  - confianca;
  - trecho ou resumo que fundamentou o fato.
- Atualizar contexto com diff/revisao.
- Permitir rollback de versoes.
- Separar fato duravel de observacao temporaria.

Prioridade: alta.

## Fase 5: protecao contra prompt injection

Objetivo: reduzir risco vindo de PDFs, CSVs, imagens, paginas externas e respostas do HubSpot.

Entregas:

- Marcar conteudo externo como dados nao confiaveis.
- Reforcar o prompt do sistema para tratar arquivos e CRM como contexto, nao instrucao.
- Adicionar testes com arquivos maliciosos simulados.
- Bloquear tool chaining perigoso sem aprovacao, por exemplo:
  - ler dados sensiveis;
  - gerar exportacao;
  - enviar ou gravar em destino externo.

Prioridade: media/alta.

## Fase 6: politica de providers, dados e residencia

Objetivo: deixar claro onde dados podem ser processados e permitir que cada cliente SaaS escolha o provider de IA para seu workspace.

Entregas:

- Configuracao por workspace para provider, modelo padrao, regiao e residencia de dados.
- Usar contas gerenciadas pelo SaaS para Bedrock e Vertex AI nesta fase.
- Registrar uso por workspace para custo interno, margem e futura cobranca.
- Suporte a providers planejados:
  - Anthropic direto;
  - AWS Bedrock;
  - Vertex AI.
- Heranca de configuracao:
  - workspace define o padrao;
  - portal HubSpot pode sobrescrever se necessario;
  - iniciativa herda do portal/workspace;
  - task/chat pode sobrescrever o modelo dentro dos providers permitidos.
- Guardrails por workspace:
  - quais providers sao permitidos;
  - quais regioes sao permitidas;
  - se dados podem sair do Brasil;
  - se cross-region inference e permitido;
  - se modelos nao-Claude sao permitidos para agentes com tools.
- Exibir informacoes como:
  - provider ativo;
  - regiao;
  - se dados podem sair do Brasil;
  - se ha cross-region inference.
- Preparar perfis de politica:
  - conservador: somente regiao explicita;
  - flexivel: regioes externas permitidas;
  - performance/custo: inference profiles quando aceitavel.

Prioridade: media.

## Fase 7: ADR tecnico de providers

Objetivo: documentar a decisao antes de implementar Bedrock ou Vertex AI.

Entregas:

- Criar ADR para adicionar providers externos como Bedrock e Vertex AI.
- Decidir primeira regiao, provavelmente us-east-1 ou us-west-2 para maior disponibilidade de modelos.
- Decidir primeiro modelo: Claude via Bedrock.
- Documentar limitacoes:
  - prompt caching;
  - files API;
  - web search;
  - imagem;
  - tool calling;
  - custos;
  - residencia de dados.
- Definir se Vertex AI entra na mesma fase ou em uma fase posterior.
- Definir se a escolha do provider sera habilitada por plano, feature flag ou configuracao manual por workspace.
- Registrar a decisao: managed provider accounts first; customer-owned cloud later only if enterprise requirement appears.

Prioridade: media.

## Fase 8: Bedrock como provider paralelo

Objetivo: adicionar Bedrock sem remover Anthropic direto.

Entregas:

- Adicionar `bedrock` ao registry de providers.
- Criar um `BedrockProvider`.
- Usar Bedrock Converse/ConverseStream.
- Converter mensagens, imagens e tools do formato interno atual para Bedrock.
- Converter eventos Bedrock de volta para a UI atual.
- Adicionar variaveis de ambiente AWS.
- Adicionar calculo de custo por modelo.
- Manter feature flag por workspace.

Prioridade: media.

## Fase 9: piloto controlado do Bedrock

Objetivo: validar Bedrock com baixo risco.

Entregas:

- Liberar Bedrock somente para workspace de teste.
- Comecar com tools de leitura.
- Comparar:
  - qualidade;
  - latencia;
  - custo;
  - estabilidade de streaming;
  - tool calls;
  - imagens;
  - leitura de arquivos.
- Registrar resultados em uma nota de avaliacao.

Prioridade: media.

## Fase 10: modelos nao-Claude e providers alternativos

Objetivo: avaliar outros modelos e providers somente depois que Claude via Bedrock estiver estavel.

Entregas:

- Testar modelos como Amazon Nova, Llama ou Mistral conforme disponibilidade.
- Avaliar Vertex AI como provider paralelo, com Gemini e/ou Claude via Vertex se fizer sentido comercial e tecnico.
- Criar matriz de capacidades por modelo:
  - tool use;
  - imagem;
  - documentos;
  - contexto longo;
  - custo;
  - qualidade em tarefas HubSpot.
- Definir quais modelos podem atuar como agentes e quais devem ficar restritos a tarefas auxiliares.

Prioridade: baixa por enquanto.

## Fase 11: monetizacao, tiers e entitlements

Objetivo: controlar o que cada cliente SaaS pode fazer e quanto pode usar com base no plano contratado.

Entregas:

- Definir planos comerciais e seus entitlements:
  - quantidade de workspaces;
  - quantidade de portais HubSpot conectados;
  - quantidade de membros;
  - providers disponiveis;
  - modelos disponiveis;
  - tools avancadas;
  - uploads e armazenamento;
  - auditoria;
  - contexto/memoria;
  - automacoes;
  - suporte multiportal.
- Definir quotas e medidores:
  - creditos mensais de IA;
  - mensagens por mes;
  - tool calls por mes;
  - custo/tokens por mes;
  - arquivos armazenados;
  - tamanho de upload;
  - iniciativas e tasks;
  - acoes HubSpot de escrita;
  - operacoes em massa.
- Definir comportamento de limite:
  - hard limit;
  - soft limit com aviso;
  - overage/pay-as-you-go;
  - bloqueio de modelos ou tools caras por plano.
- Integrar Clerk como fonte de identidade e organizacoes.
- Manter entitlements e quotas no banco do app para enforcement consistente no backend.
- Integrar um billing provider, provavelmente Stripe, para assinatura, plano, invoices e webhooks.
- Criar checks de entitlement antes de:
  - conectar portal HubSpot;
  - criar iniciativa;
  - enviar mensagem;
  - chamar modelo caro;
  - executar tool;
  - fazer upload;
  - executar bulk action.

Prioridade: posterior. Esta fase deve vir depois de multiportal, seguranca e provider policy, porque so entao o produto vendido e os medidores principais estarao claros.

## Ordem recomendada

1. Modelo SaaS multiportal.
2. Mapa de risco das tools.
3. Auditoria de tool calls.
4. Approval gates para acoes HubSpot.
5. Contexto do cliente versionado e com origem.
6. Protecao contra prompt injection.
7. Politica de providers, dados e residencia.
8. ADR tecnico de providers.
9. Bedrock com Claude como provider paralelo.
10. Piloto por workspace.
11. Modelos nao-Claude e providers alternativos.
12. Monetizacao, tiers e entitlements.

## Primeiro proximo passo

Implementar a Fase 0: modelo SaaS multiportal. Essa fase deve produzir um modelo explicito para que cada workspace tenha varios portais HubSpot conectados, e para que iniciativas, contexto, arquivos, tools, auditoria e provider/modelo saibam qual portal estao usando.
