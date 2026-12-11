export const campaignsGuide = `# Campanhas

A tela de Campanhas é o centro de controle para disparos em massa via WhatsApp. Aqui você cria, gerencia e monitora todas as suas campanhas.

---

## 1. Visão Geral

A tela exibe uma tabela com todas as campanhas, mostrando:

- **Nome** da campanha
- **Tipo** (API Oficial WhatsApp)
- **Data de criação** e **Data de início**
- **Status** (Executando, Pausada, Finalizado, Rascunho, Cancelado, Em Espera, Agendado)

---

## 2. Filtros por Status

Use as abas na parte superior para filtrar campanhas:

| Aba | Mostra |
|---|---|
| **Todos** | Todas as campanhas |
| **Executando** | Campanhas em andamento |
| **Pausadas** | Temporariamente suspensas |
| **Cancelado** | Campanhas com falha |
| **Finalizadas** | Envio completo |
| **Em Espera** | Aguardando próximo lote |
| **Agendado** | Reservado para agendamento (hoje a campanha sai ao enviar) |
| **Rascunho** | Ainda não enviadas |

Cada aba mostra a contagem entre parênteses. Há também uma barra de busca por nome.

---

## 3. Criando uma Campanha (Wizard)

Clique em **"Nova Campanha"** para abrir o assistente de criação. O processo tem os seguintes passos:

### Passo 1 — Origem

Escolha a origem dos destinatários:

- **Contatos existentes** — Selecione listas ou contatos individuais da sua base
- **Arquivo CSV** — Faça upload de um CSV com os números e variáveis (e depois mapeie as colunas)

### Passo 2 — Mensagem

Escolha um **template**. Só os aprovados pela Meta podem ser escolhidos; os pendentes e rejeitados aparecem desabilitados, com o motivo. Ao abrir este passo, a plataforma confere o status dos templates na Meta.

- **Vincular variáveis** — Relacione cada \`{{1}}\`, \`{{2}}\`… do template com um campo do contato ou uma coluna do CSV
- **Mídia do cabeçalho** — Se o template tem imagem, vídeo ou documento no cabeçalho, dá para trocar a mídia só nesta campanha

### Passo 3 — Configurar e enviar

- **Nome da campanha** e **instância** (número de WhatsApp conectado)
- **Perfil de velocidade** — Perfis criados no **Motor de disparo**; ajustam o delay entre mensagens, o tamanho do lote e a pausa entre lotes
- **Fluxo** (opcional) — Fluxo que responde a quem reagir à campanha

Contatos marcados como **opt-out** são removidos automaticamente, e o resumo mostra quantos saíram. Antes de confirmar, você pode:

- **Enviar agora** — Inicia imediatamente
- **Salvar como rascunho** — Salva para enviar depois

---

## 4. Ações da Campanha

No menu de cada campanha (ícone ⋮), você pode:

| Ação | Descrição |
|---|---|
| **Visualizar** | Ver detalhes e progresso |
| **Estatísticas** | Acompanhar métricas de envio |
| **Duplicar** | Criar uma cópia da campanha |
| **Continuar edição** | Retomar um rascunho (apenas rascunhos) |
| **Remover** | Excluir permanentemente a campanha |

---

## 5. Detalhes da Campanha

Ao clicar em uma campanha, você vê:

- Progresso em tempo real (enviadas / total)
- Lista de destinatários com status individual (enviado, falha, pendente)
- Mensagem de erro para falhas individuais
- Horário de envio de cada mensagem

---

## Dicas

- Configure delays mais longos para evitar bloqueios do WhatsApp
- Marque como opt-out quem pedir para sair: ele não recebe as próximas campanhas
- Salve como rascunho se precisar revisar antes de enviar
- A paginação mostra 10 campanhas por página
`;
