# Roadmap: seguranca agentic e AWS Bedrock

Criado em: 2026-05-28

Este roadmap define a ordem recomendada para endurecer a seguranca do agente antes de adicionar AWS Bedrock como provider paralelo. A premissa e simples: trocar o provedor do modelo melhora governanca de infraestrutura e residencia de dados, mas nao reduz sozinho os riscos agentic do app. O app ainda precisa controlar tool use, memoria, contexto, auditoria e acoes de alto impacto no HubSpot.

## Objetivos

- Reduzir blast radius das tools do agente.
- Separar acoes automaticas de acoes que exigem aprovacao humana.
- Melhorar rastreabilidade de tool calls, arquivos, contexto e mudancas no HubSpot.
- Preparar a arquitetura para adicionar Bedrock sem substituir Anthropic direto de uma vez.
- Permitir escolha explicita de provider, modelo, regiao e politica de dados por workspace/iniciativa.

## Principios

- Least agency: cada tool deve fazer o minimo necessario.
- Dados externos sao nao confiaveis ate serem tratados como contexto, nao instrucao.
- Aprovacao humana deve existir para acoes de alto impacto, nao para operacoes locais de baixo risco.
- Memoria permanente do cliente precisa de origem, versao e possibilidade de rollback.
- Toda acao do agente deve ser explicavel depois: quem pediu, qual modelo decidiu, qual tool executou e qual foi o resultado.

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

## Fase 6: politica de dados e residencia

Objetivo: deixar claro onde dados podem ser processados.

Entregas:

- Configuracao por workspace para provider, regiao e residencia de dados.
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

## Fase 7: ADR tecnico do Bedrock

Objetivo: documentar a decisao antes de implementar.

Entregas:

- Criar ADR para adicionar AWS Bedrock como provider.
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

## Fase 10: modelos nao-Claude

Objetivo: avaliar outros modelos somente depois que Claude via Bedrock estiver estavel.

Entregas:

- Testar modelos como Amazon Nova, Llama ou Mistral conforme disponibilidade.
- Criar matriz de capacidades por modelo:
  - tool use;
  - imagem;
  - documentos;
  - contexto longo;
  - custo;
  - qualidade em tarefas HubSpot.
- Definir quais modelos podem atuar como agentes e quais devem ficar restritos a tarefas auxiliares.

Prioridade: baixa por enquanto.

## Ordem recomendada

1. Mapa de risco das tools.
2. Auditoria de tool calls.
3. Approval gates para acoes HubSpot.
4. Contexto do cliente versionado e com origem.
5. Protecao contra prompt injection.
6. Politica de dados e residencia.
7. ADR do Bedrock.
8. Bedrock com Claude como provider paralelo.
9. Piloto por workspace.
10. Modelos nao-Claude.

## Primeiro proximo passo

Implementar a Fase 1: mapa de risco das tools. Essa fase deve produzir uma classificacao em codigo ou configuracao que as proximas fases possam usar para decidir quando uma tool roda direto, quando precisa de revisao e quando deve ser bloqueada.
