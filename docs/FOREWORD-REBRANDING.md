# Foreword
A marca comercial e o launcher usam Foreword. Motion mantém a paleta #1C111C, #FF9D66 e #F43F75.

## Compatibilidade
- `com.petherson.avc` identifica o aplicativo instalado e deve permanecer intacto.
- O namespace Kotlin e os caminhos internos permanecem por compatibilidade de código.
- `avc-google` e o domínio Vercel existente permanecem nos retornos OAuth até validar novos callbacks.
- Os caminhos de distribuição e nomes internos de artefatos permanecem compatíveis com clientes antigos.
- AVC/H.264 designa o codec quando usado nesse contexto.
- Repositórios, serviços, banco, arquivos de assinatura e históricos exigem migração específica com backup e rollback. Nenhum foi renomeado nesta etapa.

## Release 37
O build sem assinatura está no CI 50714563651. O teste de atualização com certificado descartável está no CI 50715283004. A assinatura original deve ser verificada na Oracle pelo proprietário antes da publicação experimental. O script owner-foreword37.py valida os pins e requer confirmação local. O canal stable permanece intacto.

## Pendências
Auditar backend, textos legais, metadados de exportação, workflows e referências restantes antes da migração integral. Validar callbacks e clientes antigos antes de remover aliases. Não alterar logs, backups ou histórico.
