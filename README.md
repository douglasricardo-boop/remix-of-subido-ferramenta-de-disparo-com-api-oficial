# subido AI · Disparo WhatsApp pela API Oficial da Meta

Campanhas de WhatsApp pela API Oficial da Meta, com templates aprovados, listas de contatos, ritmo de envio configurável e fluxos que respondem a quem reage à campanha. Solução da Viver de IA, feita no Lovable.

## O que a solução faz

| Área | O que tem | Onde no app |
|---|---|---|
| Canais | Conexão com a API Oficial da Meta (WABA ID, Phone Number ID, token permanente do usuário do sistema e App ID), testada na Meta antes de ficar "Conectado". Também aceita canal pela Zernio. O token fica no Vault e nunca volta para a tela. | Canais |
| Webhook | Recebe respostas e status de entrega da Meta. Só aceita eventos assinados com o App Secret (`X-Hub-Signature-256`). A Callback URL e o Verify Token aparecem em Canais › ⋮ › Configurações. | Canais |
| Templates | Criar, enviar para aprovação, sincronizar com a conta da Meta e acompanhar o status (sincronização automática a cada 15 minutos). Cabeçalho com imagem, vídeo ou documento. | Templates |
| Contatos | Listas, tags, importação de CSV (com sugestão de colunas por IA) e bloqueio (opt-out). | Contatos |
| Campanhas | Disparo de template aprovado para listas, contatos ou CSV, com variações de texto (spintax e IA), lotes, intervalos e pausas. Contatos bloqueados ficam de fora. | Campanhas |
| Motor de disparo | Perfis de velocidade (intervalo, lotes, pausas). | Motor de disparo |
| Fluxos | Resposta automática para quem responde à campanha ou manda palavra-chave: mensagem (template aprovado) e intervalo. Depende do webhook. | Fluxos |
| Equipe | Primeiro usuário vira administrador; os demais entram por convite (link válido por 7 dias). | Configurações |
| Ajuda | Guias por tela, guia de conexão com a Meta e perguntas frequentes. | Ajuda |

**Opcionais:** canal pela Zernio, IA de texto (créditos do Lovable AI) e fluxos (precisam do webhook configurado).

**Não faz:** disparo para grupos (a API Oficial não permite), coexistência do número com o app do celular, agendamento de campanha, relatório de leitura por campanha, descadastro automático por botão ou palavra-chave.

## Primeiros passos

1. Abra o app e crie a conta: o primeiro usuário vira administrador.
2. Em **Canais › Nova conexão**, cole WABA ID, Phone Number ID, token permanente e App ID. O app testa na Meta antes de salvar.
3. Em **Canais › ⋮ › Configurações**, salve o App Secret e copie a Callback URL e o Verify Token para o Meta App Dashboard (WhatsApp › Configuração), assinando o campo `messages`. Sem o App Secret o webhook recusa todos os eventos.
4. Crie um template em **Templates** e espere a aprovação da Meta.
5. Importe os contatos e crie a primeira campanha.

O passo a passo completo está na tela **Ajuda**.

## Manutenção

- **Edge functions:** o push no GitHub não publica as functions. Depois de mudar algo em `supabase/functions/`, peça ao agente do Lovable: "Faça apenas o deploy das edge functions alteradas. NÃO altere nenhum arquivo."
- **Banco:** o push também não roda SQL. As mudanças de banco ficam versionadas em `supabase/migrations/` e precisam ser aplicadas no projeto.
- **Chaves:** nunca peça chave pelo chat do Lovable. Token e App Secret entram pela tela de Canais e vão para o Vault.

## Desenvolvimento local

Precisa de Node.js e npm.

```sh
npm ci
npm run dev
```

Testes: `npm test` (front) e `deno test supabase/functions` (edge functions).

Editor do Lovable: https://lovable.dev/projects/110e5c49-5d28-44ae-b396-3225f258a411
