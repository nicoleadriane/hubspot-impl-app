import type { PromptTemplate } from "./types";

export const auditDuplicateContacts: PromptTemplate = {
  id: "audit-duplicate-contacts",
  name: "Auditar contatos duplicados",
  description:
    "Busca contatos via `search_hubspot_objects`, agrupa candidatos a duplicata por email/telefone/nome e gera um plano de merge.",
  category: "auditoria",
  body: `Quero auditar contatos duplicados no portal **{{hub_domain}}**.

Passos:
1. Use \`search_hubspot_objects\` em \`contacts\` retornando ao menos: \`email\`, \`firstname\`, \`lastname\`, \`phone\`, \`createdate\`, \`lastmodifieddate\`. Pagine se necessário (lembrando do cap de 100 KB por tool_result).
2. Agrupe candidatos a duplicata por:
   - email idêntico (case-insensitive)
   - telefone idêntico (normalizado, sem máscara)
   - nome completo idêntico (firstname + lastname normalizados)
3. Para cada grupo, mostre uma tabela markdown com: contact_id, email, nome, telefone, data de criação, última modificação. Marque qual é o "registro principal" sugerido (mais recente atividade ou mais propriedades preenchidas).
4. Não execute merge — só apresente o plano. Aguarde minha decisão grupo a grupo.

Data da auditoria: {{today}}.`,
};
