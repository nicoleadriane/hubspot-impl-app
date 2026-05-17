import type { PromptTemplate } from "./types";

export const analyzeCsvForImport: PromptTemplate = {
  id: "analyze-csv-for-import",
  name: "Analisar CSV para importação",
  description:
    "Analisa um arquivo CSV/XLSX do workspace, propõe mapeamento coluna → propriedade HubSpot, sinaliza incertezas e duplicatas.",
  category: "migracao",
  parameters: [
    {
      name: "context_file_id",
      label: "Arquivo (CSV/XLSX)",
      type: "context_file_id",
      required: true,
      helperText: "Selecione o arquivo de contexto a analisar.",
    },
    {
      name: "object_type",
      label: "Tipo de objeto HubSpot",
      type: "object_type",
      required: true,
      helperText: "Para qual objeto os registros serão importados.",
    },
  ],
  body: `Vou importar dados de um arquivo para o HubSpot. Antes de qualquer write:

1. Leia o arquivo \`{{context_file_id}}\` com \`read_workspace_context_file\`.
2. Liste as propriedades atuais de **{{object_type}}** com \`list_hubspot_properties\`.
3. Proponha um mapeamento **coluna do arquivo → propriedade HubSpot**, com confiança (alta/média/baixa) para cada linha.
4. Identifique:
   - Colunas sem mapeamento claro (sugira criar propriedade nova ou ignorar).
   - Valores que caem fora de dropdowns existentes.
   - Possíveis duplicatas (dentro do próprio arquivo).
5. Devolva tudo em uma tabela markdown e **aguarde minha aprovação do mapeamento** antes de qualquer dry-run de criação.

Cliente: {{client_name}}. Portal: {{hub_domain}}. Data: {{today}}.`,
};
