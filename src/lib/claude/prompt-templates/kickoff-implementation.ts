import type { PromptTemplate } from "./types";

export const kickoffImplementation: PromptTemplate = {
  id: "kickoff-implementation",
  name: "Kickoff de implementação",
  description:
    "Entrevista estruturada para alinhar escopo da implementação e popular o context.md do cliente com fatos duráveis.",
  category: "kickoff",
  body: `Vamos abrir oficialmente a implementação do **{{client_name}}** (portal {{hub_domain}}).

Conduza uma entrevista de kickoff comigo, **uma pergunta por vez**, cobrindo:

1. **Sobre o cliente**: setor, tamanho, modelo de receita (B2B/B2C/misto), produto ou serviço principal.
2. **Stack atual**: o cliente vem de qual CRM (HubSpot novo? migração de Salesforce/Pipedrive/planilha?). Quais ferramentas conectam ao HubSpot hoje (e-mail marketing, billing, suporte, automação)?
3. **Objetivos da implementação**: 2-3 metas concretas para os próximos 90 dias.
4. **Restrições**: deadline, compliance (LGPD/GDPR?), times envolvidos, orçamento de mudanças no portal.
5. **Decisões iniciais**: lifecycle stages padronizados? Donos de objeto definidos? Workflow legado a preservar?
6. **Itens em aberto**: o que ainda não está claro e precisa de validação posterior.

Conforme eu responder, **atualize \`update_client_context\`** consolidando o que aprendeu até aquele momento (lembre do cap de 45 KB; seja seletiva). Só use \`update_client_context\` para fatos duráveis — não para detalhes operacionais do dia.

No final, resuma o que ficou registrado no context.md e o que ainda está pendente.

Data: {{today}}. Conduzido por: {{user_name}}.`,
};
