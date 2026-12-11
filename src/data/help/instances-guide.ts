export const instancesGuide = `# Canais de WhatsApp

A tela de Canais de WhatsApp conecta e gerencia os números usados nos disparos. Há dois caminhos: a API Oficial da Meta, com as suas credenciais, ou a Zernio, com o login da Meta numa janela deles.

---

## 1. Visão Geral

Cada canal aparece num card com:

- **Nome** do canal
- **Número de telefone**, confirmado pela Meta no cadastro
- **Provedor** (API Oficial (Meta) ou Zernio)
- **Status** (Conectado / Desconectado)
- **Estrela** no canal padrão, usado quando nada indica outro

---

## 2. Adicionando um Canal pela API Oficial

Clique em **"Nova Conexão"**, escolha **"Credenciais da Meta"** e preencha:

| Campo | Obrigatório | Descrição |
|---|---|---|
| **Nome da Conexão** | Sim | Nome identificador (ex: "WhatsApp Vendas") |
| **WABA ID** | Sim | ID da conta do WhatsApp Business |
| **Phone Number ID** | Sim | ID do número na API da Meta (não é o telefone) |
| **Access Token** | Sim | Token **permanente** do usuário do sistema |

Antes de salvar, a plataforma testa o token e o número na Meta. Se algo estiver errado, aparece a causa (token expirado, número de outra conta etc.) e nada é criado. O token vai para o Vault e não volta para a tela.

O **App ID** é opcional e entra na etapa seguinte, junto com o App Secret: ele só é preciso para enviar template com mídia.

O passo a passo de onde pegar cada dado está no guia **"Conectar a API Oficial da Meta"**.

---

## 3. Status do Canal

| Status | Significado |
|---|---|
| **Conectado** | A Meta aceitou o token e o número no último teste |
| **Desconectado** | O último teste falhou (token expirado, sem permissão ou número de outra conta) |

Use **⋮ › Testar conexão** para refazer o teste a qualquer momento.

---

## 4. Configuração do Webhook (Receber Mensagens)

Para o sistema **receber mensagens** (respostas, status de entrega e gatilhos de fluxo), configure o webhook no painel da Meta. Os dados aparecem no fim do cadastro e em **⋮ › Configurações** do canal.

### Passo a passo

1. Abra **⋮ › Configurações** do canal
2. Salve o **App Secret** do app da Meta (Meta App Dashboard → Configurações do app → Básico). Sem ele o webhook recusa todos os eventos
3. Copie a **Callback URL** e o **Verify Token**
4. No Meta App Dashboard:
   - Acesse **WhatsApp** → **Configuração**
   - Cole a **Callback URL** e o **Verify Token**
   - Clique em **Verificar e salvar**
5. Em **Campos do webhook**, assine o campo **messages**
6. Mande "oi" do seu celular para o número e confira se a mensagem chegou

> **Importante:** Sem o webhook, o sistema não recebe respostas dos contatos e os fluxos de "Pós-disparo" ou "Palavra-chave" não funcionam. Canais da Zernio configuram o webhook sozinhos.

---

## 5. Configurações do Canal

Em **⋮ › Configurações**:

- **Dados da conexão** — WABA ID e Phone Number ID (com botão de copiar) e o App ID, que dá para corrigir aqui
- **Access Token** — só confirma que está guardado no Vault; para trocar, cadastre o canal de novo
- **Webhook** — Callback URL, Verify Token e App Secret
- **Webhook ativo** — Desligado, as mensagens recebidas por este canal são ignoradas

---

## 6. Ações

| Ação | Descrição |
|---|---|
| **Configurações** | Abrir o painel de configurações |
| **Testar conexão** | Refazer o teste do token e do número na Meta (API Oficial) |
| **Definir como Padrão** | Canal usado automaticamente nos envios |
| **Remover** | Desativa o canal e apaga o token do Vault |

---

## Dicas

- Configure o webhook logo depois do cadastro: sem ele nenhuma resposta chega
- Use nomes descritivos para identificar facilmente cada canal
- Se um canal aparece como "Desconectado", rode **Testar conexão** para ver o motivo
- Use sempre o token permanente do usuário do sistema: o token de teste expira em 24 horas
`;
