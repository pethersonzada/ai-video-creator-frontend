# Worker
Atualmente jobs.Queue está em services/api/jobs.py após importação, thread única dentro do lifespan FastAPI. Separar para processo leve após prova de memória/DB e lock de instância; evitar dois workers e recuperação falsa. Não executar voz/render na Oracle. API permanece em serviço existente até homologação e backup.
