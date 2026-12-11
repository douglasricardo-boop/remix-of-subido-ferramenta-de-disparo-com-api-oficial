export const metaSetupGuide = `# Conectar a API Oficial da Meta

Este guia mostra onde pegar cada dado que a tela **Canais › Nova Conexão › Credenciais da Meta** pede. Faça na ordem: pular o usuário do sistema é o motivo mais comum de o token parar de funcionar.

---

## 1. Portfólio de negócios e app

1. Acesse o [Gerenciador de Negócios da Meta](https://business.facebook.com) e crie (ou escolha) o **portfólio de negócios** da empresa
2. Em [developers.facebook.com](https://developers.facebook.com), crie um **app** do tipo **Empresa** ligado a esse portfólio
3. No app, adicione o produto **WhatsApp**

---

## 2. Número de telefone

1. No app, em **WhatsApp › Configuração da API**, adicione o número que vai disparar
2. O número **não pode estar ativo no aplicativo do WhatsApp** (celular ou WhatsApp Business). Se estiver, apague a conta no aplicativo antes
3. Confirme o número pelo código que a Meta envia por SMS ou ligação

---

## 3. Usuário do sistema e ativos

1. No Gerenciador de Negócios, vá em **Configurações do negócio › Usuários › Usuários do sistema**
2. Crie um usuário do sistema com função **Administrador**
3. Clique em **Atribuir ativos** e dê a ele controle total do **app** e da **conta do WhatsApp**

---

## 4. Token permanente

1. Ainda no usuário do sistema, clique em **Gerar token**
2. Escolha o app e marque as permissões **whatsapp_business_messaging** e **whatsapp_business_management**
3. Em validade, escolha **Nunca**
4. Copie o token na hora: a Meta não mostra de novo

> O token temporário da tela "Configuração da API" expira em 24 horas. O canal até conecta, mas para de enviar no dia seguinte.

---

## 5. IDs e App Secret

| Dado | Onde fica |
|---|---|
| **WABA ID** | App › WhatsApp › Configuração da API, em "ID da conta do WhatsApp Business" |
| **Phone Number ID** | Mesma tela, em "Identificação do número de telefone" |
| **App ID** | App › Configurações do app › Básico, em "ID do aplicativo" |
| **App Secret** | Mesma tela, em "Chave secreta do aplicativo" (clique em Mostrar) |

---

## 6. Colar na plataforma

1. Em **Canais › Nova Conexão › Credenciais da Meta**, preencha nome, WABA ID, Phone Number ID e o token permanente
2. Clique em **Conectar**: a plataforma testa os dados na Meta. Se der erro, a mensagem diz o que conferir
3. No fim do cadastro, salve o **App Secret** e configure o webhook (guia **"Canais de WhatsApp"**, seção 4). O **App ID** é opcional: preencha se for enviar template com mídia
4. Mande "oi" do seu celular para o número para confirmar que as respostas chegam
`;
