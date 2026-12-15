# Publicação conjunta APK34 — experimental

O proprietário precisa autorizar a operação no terminal administrativo **já existente da Oracle** (inclusive pelo celular). Nenhuma instalação no PC. O código e APK foram aprovados em testes isolados; o procedimento abaixo não foi executado no servidor e não substitui homologação física.

Use o checkout confiável do repositório frontend na revisão que contém este documento e owner-apk34.py. Não use curl | sh. Execute da raiz:

```bash
sudo python3 deploy/android/owner-apk34.py --prepare
sudo python3 deploy/android/owner-apk34.py --publish
```

--prepare é opcional: valida artefatos fixos e assina temporariamente sem publicar. --publish repete as verificações, exige digitar PUBLICAR-APK34-EXPERIMENTAL, conserva a chave e canal stable e aplica somente quatro fontes backend à instalação confirmada. Exige GitHub CLI já autenticado como proprietário, certificado e passphrase existentes, manifesto experimental APK33, serviço e baseline conhecidos. Se faltar requisito ou houver divergência, pare; não substitua credenciais nem faça deploy genérico.

Antes de confirmar: feche o aplicativo e aguarde a fila recente. A atualização reinicia apenas ai-video-creator; tarefas antigas running/cancel_requested podem ser recuperadas pelo startup como interrompidas/canceladas. Não há migração. Backup criptografado e journal ficam em /var/backups/ai-video-creator/apk34-joint; nunca copie chaves ou dumps para chat. No caso de falha depois da troca, o script tenta restaurar fontes anteriores e manifesto APK33; não restaura banco por cima de dados recentes. Se faltar confirmação de rollback, pare e preserve o journal. Não apague o backup nem force uma segunda execução. 

A validação autenticada usa a conta AVC existente no terminal e encerra somente a sessão temporária; não envie senha no chat. Após publicação confirmada, abra a atualização no APK33, instale o APK34 sem desinstalar e verifique suas contas/projetos. O executável permanece unsigned no CI; somente o host autorizado pode assiná-lo. A publicação não comprova renderização original.
