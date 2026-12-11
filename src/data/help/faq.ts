export const faq = `# Perguntas frequentes

### Quanto custa cada mensagem?

A Meta cobra por mensagem entregue, pelo preço da categoria e do país do contato. No Brasil, pela tabela de outubro de 2026: **marketing R$ 0,32**, **utilidade R$ 0,035** e **autenticação R$ 0,035** por mensagem (utilidade e autenticação ficam mais baratas com volume).

Desde 1º de outubro de 2026, a Meta também cobra as mensagens de utilidade enviadas dentro da janela de 24 h e as respostas fora de template depois das 1.000 grátis por número a cada mês. Quem chega por anúncio de clique para o WhatsApp abre uma janela grátis de até 7 dias. A plataforma não cobra nada além disso.

Os preços mudam de tempos em tempos: confira a [tabela oficial da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) e atualize os valores em **Dashboard › Custos**, onde aparece quanto cada campanha custou.

### Por que preciso de template aprovado?

Fora da janela de 24 h desde a última mensagem do contato, a Meta só deixa iniciar conversa com template aprovado. Crie em **Templates** e acompanhe o status. A aprovação costuma levar de minutos a 24 h, mas pode levar mais ou ser rejeitada. Na campanha e nos fluxos, só os templates aprovados podem ser escolhidos.

### Onde pego o WABA ID, o Phone Number ID e o token?

No Gerenciador de Negócios da Meta: crie um usuário do sistema administrador, atribua a ele o app e a conta do WhatsApp e gere o token **permanente** com as permissões \`whatsapp_business_messaging\` e \`whatsapp_business_management\`. O passo a passo está no guia **"Conectar a API Oficial da Meta"**. O token de teste de 24 h para de funcionar no dia seguinte.

### O canal aparece conectado, mas não chega resposta. O que fazer?

Confira o webhook em **Canais › ⋮ › Configurações**: o App Secret precisa estar salvo, a Callback URL e o Verify Token no Meta App Dashboard precisam ser os mesmos do modal, o campo \`messages\` precisa estar assinado e o app precisa estar publicado (em modo de desenvolvimento, só números de teste recebem). Depois mande "oi" do seu celular para conferir.

### Posso usar o mesmo número no celular (WhatsApp Business app) e aqui?

Não pela API Oficial direta. Para a API oficial, o número precisa ser removido do aplicativo antes do cadastro. A coexistência exige um provedor homologado pela Meta.

### Posso disparar para grupos?

Não. A API oficial envia só para contatos individuais.

### Como evito bloqueio do número?

- Envie só para quem autorizou o contato.
- Use template com botão de saída e clique em **Marcar opt-out** no contato que pedir para sair: ele fica fora das campanhas.
- Comece com listas pequenas e use os perfis do **Motor de disparo**.

### O que acontece quando alguém pede para sair?

Hoje o descadastro é manual: em **Contatos**, abra o contato e clique em **Marcar opt-out**. A partir daí ele é removido de toda campanha, e o resumo da campanha mostra quantos foram removidos. O descadastro automático pelo botão do template ainda não existe: confira as respostas e marque quem pediu para sair.

### Como convido alguém da equipe?

Em **Configurações**, informe o e-mail e o papel e clique em **Copiar link** no convite. Mande o link para a pessoa: ele abre o cadastro com o e-mail já preenchido. O convite vale 7 dias e pode ser renovado. Sem convite, a conta é criada, mas não vê nenhuma tela.

### Posso usar o mesmo número na Nina e no Disparo?

Não ao mesmo tempo. Cada número entrega as mensagens recebidas em uma URL só: a Meta usa a URL configurada no número, se houver; senão, a da conta do WhatsApp (WABA); senão, a do app. Se você colar a Callback URL do Disparo no app que a Nina já usa, a Nina deixa de receber.

O caminho simples é um número para cada solução. Se as duas usam o mesmo app da Meta, cada número precisa da sua própria URL, o [webhook por número](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/override) da Meta.

### Por que a mensagem do fluxo não chegou?

O card de Mensagem do fluxo envia um template aprovado, então chega mesmo fora da janela de 24 h. Se não chegou, confira se o template ainda está aprovado, se as variáveis estão preenchidas no card e se o canal está conectado. Intervalos e esperas continuam sozinhos pelo agendador.
`;
