import type { PromptTemplate } from "./types";

export const summarizePortal: PromptTemplate = {
  id: "summarize-portal",
  name: "Resumo executivo do portal",
  description:
    "Resumo do estado atual do portal HubSpot do cliente: volume de objetos, propriedades customizadas relevantes, sinais de saúde.",
  category: "analise",
  body: `Quero um resumo executivo do portal **{{hub_domain}}** ({{client_name}}).

Cubra:
1. **Volume por objeto**: use \`search_hubspot_objects\` (com \`limit: 1\`, observando \`total\`) para contatos, empresas, deals e tickets.
2. **Propriedades customizadas**: para cada objeto principal, conte propriedades customizadas via \`list_hubspot_properties\` (filtrando \`hubspot_defined !== true\`).
3. **Lifecycle stages em uso** (em contatos): faça uma busca agrupando por \`lifecyclestage\`. Indique a distribuição grosseira.
4. **Sinais de saúde**:
   - Contatos sem email.
   - Deals em pipelines diferentes do default.
   - Tickets abertos há mais de 30 dias.

Devolva como relatório markdown com seções e tabelas. Foco em fatos do portal — não invente. Se algo precisar de propriedade não-padrão, descubra antes via \`list_hubspot_properties\`.

Data: {{today}}.`,
};
