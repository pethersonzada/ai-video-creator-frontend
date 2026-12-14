# Contratos da API — existente e evolução

Origem HTTPS fixa: https://137-131-243-114.sslip.io. Fonte de verdade: backend feat/cinema-voice-v2 @35da7a5ee73ea2ecf2f3510361cc76678d4d562a; Pydantic em app.py, accounts.py, google_oidc.py, production.py, cinema_direction.py, ai_multi.py. Bearer opaco em Authorization. Sem redirects; corpo POST JSON até 512 KiB; CORS para origens autorizadas; dados privados no-store. Erros atuais HTTP + detail, nem todos são códigos estáveis. A UI não deve parsear texto como estado. O schema pode ser exportado offline por packages/contracts/export_openapi.py após importação.

## Implementado no backend atual
| Método / rota | Corpo / resposta |
|---|---|
| GET /api/auth/capabilities | emailRegistration, passwordRecovery |
| POST /api/auth/login | username, password → token, username, admin |
| GET /api/auth/status | accountId, username, email, displayName, admin |
| POST /api/auth/logout | {} → ok; revoga sessão atual |
| POST /api/auth/register | username, display_name, password, invite |
| GET /api/auth/google/status | enabled |
| POST /api/auth/google/start | browser (segredo aleatório 43–128 caracteres) → state, url |
| POST /api/auth/google/finish | browser, state, code → sessão ou convite necessário |
| POST /api/auth/google/enroll | browser, ticket, username, display_name, password, invite |
| GET /api/auth/google/profile; POST /link, /unlink | vinculação com confirmação de senha; leia schema exato |
| GET /api/ai/providers | catálogo, configured, models, enabled, free_attested, limites, uso; nunca key |
| POST /api/ai/providers/{provider} | key vazio preserva, models, enabled, free_attested, rpm, rpd, trial_until |
| POST /api/ai/providers/{provider}/remove | {} → ok |
| GET /api/ai/usage | histórico de chamadas |
| GET /api/production/capabilities | contract cinema-production-v1, maxParts, targets, budgetUsd |
| POST /api/production/jobs | Request; operação idea/outline/episode/scene, category, theme, script, brief, parts 1..8, duration 15..90, target auto/groq/openrouter, narrator, world, genre; dependências outline/episode/board/scene conforme operação |
| GET /api/jobs; GET /api/jobs/{uuid} | id, provider, model, status, errorCode, createdAt, updatedAt; detalhe inclui result |
| POST /api/jobs/{uuid}/cancel | {} → snapshot atualizado |
| GET /api/projects; GET /api/projects/{id} | resumo / storyboard; POST /api/projects grava |
| GET/POST /api/production/series | manifest version 1, revisão otimista; GET/POST /{uuid} |
| GET/POST /api/production/ideas | ideias persistidas |

Estados remotos existentes: queued, running, cancel_requested, succeeded, failed, cancelled, interrupted. Resultado production é roteiro/ideia/board, nunca MP4. Jobs persistem no PG; após restart os running viram interrupted, sem replay automático. O servidor já limita fila global a 8, por conta 2, worker único, conexão PG max 2. Sessões expiram em 8h; não há refresh. Google usa OIDC server-side com state/PKCE/nonce, retorno HTTPS App Link; código e browser proof não devem aparecer em logs. App nativo precisa integrar exatamente esse retorno antes de habilitar Google. API não oferece notificações, checkpoints por segmento ou render remoto atualmente.

## Evolução V2 (proposta, não disponível)
Negociar capabilities antes de consumir. IDs opacos por conta. Idempotency-Key UUID por operação persistido pelo cliente; mesma chave/corpo retorna job existente, corpo diferente 409. Não repetir POST incerto sem chave. GET não causa cancelamento. Eventos com cursor monotônico por conta, job, stage, attempt, status, code, occurredAt; sem prompt/segredo. Checkpoint guarda entrada canônica e hash, versão do motor, saída validada e etapa; retomar explicitamente, reutilizar somente quando identidade/hash/versão correspondem. Limitar tentativas e orçamento por etapa; 401/403, 402, 429 e invalidação de configuração não acionam fallback pago. Cancelamento persiste pedido e confirma estado; ausência de observador não cancela. Sessão persistente com refresh rotativo/revogação é futura migração, não inventar endpoint. WorkManager pode sincronizar metadados periodicamente apenas com sessão válida persistida; Android pode atrasar execução/forçar parada; notificações locais têm permissão e deduplicação. Nenhuma notificação deve conter roteiro/segredo em lock screen.

## Compatibilidade
Backend antigo rejeita models=[] mesmo disabled; correção P0 #5 precisa ser homologada antes da UX de desativação. Sem chaves globais; Kaggle e ChatGPT executor indisponíveis, motivo explícito. Não apagar dados de WebView, prefs legadas ou chaves de Keystore durante atualização. Para cada mudança de wire format, atualizar schemas, testes Kotlin/Python e capabilities no mesmo commit de integração. O Work não precisa reconstruir backend.
