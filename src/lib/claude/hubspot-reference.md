# Referência rápida — HubSpot API

Este bloco é injetado no system prompt para reduzir buscas em padrões estáveis.
Atualização trimestral manual (ver CONTEXT.md). Conteúdo cobre os pontos de
maior recorrência em consultoria; detalhes específicos use `web_search` em
developers.hubspot.com/docs.

## CRM v3 Objects API

**Base path:** `https://api.hubapi.com/crm/v3/objects/{objectType}`

**Object types suportados nas tools:** `contacts`, `companies`, `deals`, `tickets`.

**Endpoints principais:**
- `GET /crm/v3/objects/{type}/{id}` — busca por ID. Aceita `?properties=` e `?associations=` (CSV).
- `GET /crm/v3/objects/{type}` — listagem paginada. `?limit=` (max 100), `?after=` (cursor).
- `POST /crm/v3/objects/{type}/search` — busca filtrada. Body com `filterGroups`, `sorts`, `properties`, `limit`, `after`.
- `POST /crm/v3/objects/{type}` — cria. Body com `properties` e opcional `associations`.
- `PATCH /crm/v3/objects/{type}/{id}` — atualiza. Body com `properties`.
- `POST /crm/v3/objects/{type}/batch/create` — batch create. Body com `inputs[]` (max 100).
- `POST /crm/v3/objects/{type}/batch/update` — batch update.
- `POST /crm/v3/objects/{type}/batch/upsert` — batch upsert por `idProperty`.

**Default properties retornadas se `?properties=` não for passado:**
- contacts: `email`, `firstname`, `lastname`, `createdate`, `lastmodifieddate`
- companies: `name`, `domain`, `createdate`, `hs_lastmodifieddate`
- deals: `dealname`, `dealstage`, `amount`, `closedate`, `createdate`
- tickets: `subject`, `hs_pipeline_stage`, `createdate`

Sempre que precisar de propriedades além das default, peça explicitamente em `?properties=`.

**Paginação:** resposta inclui `paging.next.after` quando há próxima página. Passe esse valor como `?after=` na próxima chamada. Sem `paging.next` significa fim da lista.

**Filtros em search:**
- `filterGroups[].filters[]` — array de array. Filters dentro de um grupo são AND; grupos são OR.
- `operator`: `EQ`, `NEQ`, `LT`, `LTE`, `GT`, `GTE`, `BETWEEN`, `IN`, `NOT_IN`, `HAS_PROPERTY`, `NOT_HAS_PROPERTY`, `CONTAINS_TOKEN`, `NOT_CONTAINS_TOKEN`.
- Search retorna max 200 resultados por página, paginação via `after` cursor (até 10.000 total; após isso requer filtro mais restritivo).

## Properties API

**Base path:** `https://api.hubapi.com/crm/v3/properties/{objectType}`

- `GET /crm/v3/properties/{type}` — lista todas propriedades. Cada uma tem `name`, `label`, `type`, `fieldType`, `groupName`, `options[]` (para enums), `hidden`, `calculated`, `hubspotDefined`.
- `type` possíveis: `string`, `number`, `date`, `datetime`, `enumeration`, `bool`.
- `fieldType` possíveis: `text`, `textarea`, `number`, `date`, `select`, `radio`, `checkbox`, `booleancheckbox`, `phonenumber`, `file`.
- Propriedades `hubspotDefined: true` são nativas (não-removíveis). `false` = customizadas pelo portal.

**Valores válidos para enum:** ler `options[].value` (não `label`). Passar valor inválido em create/update gera erro 400 com mensagem específica.

## OAuth v3

**Token endpoint:** `https://api.hubapi.com/oauth/v3/token`

**Refresh:** body `grant_type=refresh_token&client_id=…&client_secret=…&refresh_token=…`. Resposta inclui novo `access_token`, `refresh_token` (pode rotacionar), `expires_in` (segundos, geralmente 1800 = 30min).

**Token introspection:** `https://api.hubapi.com/oauth/v1/access-tokens/{token}` (v1 — não migrado para v3 ainda). Retorna `hub_id`, `hub_domain`, `scopes[]`, `expires_in`.

**Erros comuns:**
- `invalid_grant` (HTTP 400): refresh token expirado, revogado pelo usuário ou inválido. Não retentar — exige re-autorização do usuário.
- `EXPIRED_AUTHENTICATION` (HTTP 401): access token expirou. Refrescar e retentar.
- `RATE_LIMIT` (HTTP 429): backoff. Header `X-HubSpot-RateLimit-Remaining` indica quota restante.

## Rate limits oficiais

**Burst:** 100 requests por 10 segundos por portal (token).
**Daily:** 250.000 requests por dia em apps de marketplace (free tier). Apps pagos com cota maior.
**Search API:** 4 requests/segundo por portal (mais restrito que outros endpoints).

Headers de resposta para monitoring:
- `X-HubSpot-RateLimit-Daily`, `X-HubSpot-RateLimit-Daily-Remaining`
- `X-HubSpot-RateLimit-Interval-Milliseconds`, `X-HubSpot-RateLimit-Max`, `X-HubSpot-RateLimit-Remaining`
- `X-HubSpot-RateLimit-Secondly-Remaining`

Quando bater limite, a tool retorna `is_error: true` com tempo até reset.

## Associations

- `GET /crm/v3/objects/{type}/{id}/associations/{toType}` — lista associações.
- `POST /crm/v3/objects/{type}/{id}/associations/{toType}/{toId}` — cria associação default.
- Tipos comuns: contact↔company, contact↔deal, company↔deal, deal↔line_item.
