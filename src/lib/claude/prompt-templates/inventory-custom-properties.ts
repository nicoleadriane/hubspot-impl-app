import type { PromptTemplate } from "./types";

export const inventoryCustomProperties: PromptTemplate = {
  id: "inventory-custom-properties",
  name: "Inventariar propriedades customizadas",
  description:
    "Lista propriedades customizadas do objeto e classifica por uso/relevância. Útil antes de migrações ou consolidações.",
  category: "auditoria",
  parameters: [
    {
      name: "object_type",
      label: "Tipo de objeto",
      type: "object_type",
      required: true,
      helperText: "Qual objeto inventariar (contacts, companies, deals, tickets).",
    },
  ],
  body: `Quero inventariar as propriedades customizadas de **{{object_type}}** no portal {{hub_domain}}.

Passos:
1. Use \`list_hubspot_properties\` em \`{{object_type}}\`.
2. Filtre apenas as propriedades **customizadas** (\`hubspot_defined === false\` ou ausente).
3. Para cada uma, monte uma linha de tabela com: \`name\`, \`label\`, \`type\`, \`fieldType\`, \`groupName\`, \`createdAt\` (se disponível), e uma classificação sua:
   - **Essencial** — claramente em uso, nome descritivo, group conhecido.
   - **Suspeita** — nome genérico ("custom_property_1"), sem label clara, ou grupo "default".
   - **Provavelmente obsoleta** — label sugere campo antigo (ex: "OLD_", "TEMP_", "v1_"), ou duplicata de outra propriedade.
4. Resuma no final: total de customizadas, quantas em cada classe, e top 5 candidatas a remoção/consolidação.

Data: {{today}}. Cliente: {{client_name}}.`,
};
