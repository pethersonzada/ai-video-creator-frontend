# Contratos compartilhados
A API existente é Pydantic/FastAPI. O cliente nativo está em apps/android/core/contracts, enquanto docs/API-CONTRACTS.md registra limites reais. Depois da migração, exporte o OpenAPI e schemas de forma offline e revisada; não habilitar documentação pública nem acessar banco.
    python packages/contracts/export_openapi.py
O script necessita das dependências de services/api/requirements.txt. V2 é proposta; não anunciar rotas futuras como implantadas.
