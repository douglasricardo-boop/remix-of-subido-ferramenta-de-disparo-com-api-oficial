export const flowsGuide = `# Guia do Usuário: Construtor de Fluxos

O Construtor de Fluxos é uma ferramenta visual para criar automações de conversas no WhatsApp. Pense nele como um mapa: você desenha o caminho que a conversa com o cliente vai seguir, passo a passo.

---

## 1. Criando um Fluxo

Na tela **Fluxos**, clique em **"Novo Fluxo"**. Você preenche:

- **Nome** — Ex: "Follow-up pós-venda"
- **Descrição** (opcional) — Para lembrar o objetivo
- **Gatilho de ativação** — O que inicia o fluxo:
  - **Manual** — Você ativa manualmente
  - **Pós-disparo** — Ativa quando um lead responde a uma campanha
  - **Resposta recebida** — Ativa ao receber qualquer mensagem
  - **Palavra-chave** — Ativa quando a mensagem contém uma palavra específica

Após criar, você é levado ao editor visual.

---

## 2. O Editor Visual (Canvas)

O editor é uma área ampla onde você monta o fluxo arrastando e conectando "cards" (blocos). Já vem com um card **"Início"** que não pode ser removido. Na primeira vez, um tour rápido mostra o básico; o **?** ao lado do "Ativar" tem as dicas e reabre o tour.

**Controles do canvas:**

- Segure \`Espaço\`, \`Ctrl\` ou \`Cmd\` e arraste o fundo para navegar (ou use o botão do meio do mouse)
- Arrastar o fundo sem tecla seleciona vários cards
- Scroll para dar zoom
- Controles de zoom no canto (botões +, -, tela cheia, cadeado)
- MiniMapa no canto mostra uma visão geral

---

## 3. O Gatilho (card Início)

Clique no **Início** para escolher o que coloca o contato no fluxo:

- **Mensagem recebida** — qualquer mensagem (com filtro opcional)
- **Palavra-chave** — a mensagem contém, é igual ou começa com uma palavra
- **Resposta de campanha** — o contato respondeu a uma campanha vinculada
- **Webhook** — um formulário, CRM ou n8n chama a URL do fluxo. Use **"Ouvir teste"** para ver os campos que chegam e escolher qual é o telefone, o nome e cada campo personalizado; os campos mapeados são gravados no contato

---

## 4. Os Tipos de Cards (Blocos)

Adicione pelo painel da direita (clique para pôr no meio da tela ou arraste até o lugar), ou segure a bolinha embaixo de um card, arraste e solte num espaço vazio: a lista **"Próximo passo"** cria o card já ligado. O botão no topo do painel recolhe os cards para sobrar espaço.

### Mensagem

- **Template aprovado:** chega a qualquer hora. Preencha cada \`{{1}}\`, \`{{2}}\`… com variáveis do contato
- **Texto, imagem, documento ou áudio:** só chega se o contato falou com o número nas últimas 24 h
- **Áudio pela ElevenLabs:** em vez de subir um arquivo, escreva o texto (com variáveis) e a ElevenLabs fala com a voz de **Configurações › APIs**. Ou escreva o que quer dizer e a IA escreve o texto antes. O áudio é gerado para cada contato
- **Esperar resposta:** o card ganha as saídas **"Respondeu"** e **"Sem resposta"** (prazo em horas). Com template de botões, ligue **"Um caminho por botão"** para cada botão ter sua saída

### Intervalo

Espera um tempo fixo, ou a resposta do contato com prazo (saídas **"Respondeu"** e **"Sem resposta"**).

### Condição

Segue por **"Sim"** ou **"Não"** conforme a última resposta, um campo do contato ou uma tag. Ignora maiúsculas e acentos; separe alternativas por vírgula ("sim, quero, s").

### Multicondição

Como a Condição, mas com quantas regras quiser, cada uma com sua saída (ex.: "1", "2", "3" de um menu). Testa de cima para baixo e segue pela primeira que bater; se nenhuma bater, segue por **"Nenhuma"**.

### Randomizador

Divide os contatos entre caminhos por porcentagem (ex.: A 50%, B 50%). Serve para teste A/B de mensagens ou para dividir os leads entre vendedores.

### Salvar em campo

Grava a última resposta do contato num campo dele (ex.: pergunte "Qual seu e-mail?" com Esperar resposta e salve em \`email\`). Depois use \`{{email}}\` nas mensagens.

### Gerar com IA

Escreva o que a IA deve produzir, com variáveis (ex.: "Responda {{primeiro_nome}}, que disse: {{ultima_resposta}}"), e escolha o campo onde guardar. Depois use \`{{campo}}\` numa Mensagem. O modelo é o de **Configurações › APIs** (OpenAI ou Anthropic com sua chave; sem chave, a IA do Lovable). Se a IA falhar, o fluxo segue.

### Enviar dados

Faz um POST para um CRM, n8n ou Zapier. Monte o corpo em JSON com as variáveis, ou deixe vazio para mandar tudo. Se o envio falhar, o fluxo segue.

### Fim

Encerra o fluxo, ou passa o contato para outro fluxo.

### Variáveis

Nos campos de texto, o botão **"Variável"** lista o que pode entrar: \`{{nome}}\`, \`{{primeiro_nome}}\`, \`{{telefone}}\`, \`{{empresa}}\`, \`{{cidade}}\`, \`{{ultima_resposta}}\`, os campos personalizados dos contatos e os campos salvos no próprio fluxo. Clique para inserir onde está o cursor.

---

## 5. Conectando Cards

Arraste do **ponto de saída** (bolinha na parte inferior) até o **ponto de entrada** (bolinha na parte superior) de outro card.

- O sistema **bloqueia conexões que criariam loops** (ciclos)
- Você pode **inserir um card no meio** de uma conexão existente clicando na linha entre dois cards
- **Clique direito** em uma conexão para excluí-la
- **Clique direito** em um card para copiar, duplicar ou renomear

---

## 6. Configurando um Card

Clique em qualquer card para abrir o **painel de configuração à direita**. Ali você ajusta todas as opções específicas daquele tipo de card. O painel também tem um botão para excluir o card (exceto o de Início).

---

## 7. Salvando e Ativando

- **Salvar:** Clique no botão "Salvar" no topo. Isso grava todo o layout e configurações.
- **Ativar/Desativar:** Use o botão "Ativar" para colocar o fluxo em produção. Quando ativo, ele responde automaticamente conforme o gatilho configurado.
- **Resetar:** O botão "Resetar" limpa todas as execuções anteriores, útil para fazer testes novamente do zero.

---

## 8. Atalhos de Teclado

| Atalho | Ação |
|--------|------|
| \`Ctrl+Z\` | Desfazer |
| \`Ctrl+Y\` | Refazer |
| \`Ctrl+C\` | Copiar card(s) selecionado(s) |
| \`Ctrl+V\` | Colar card(s) copiado(s) |
| \`Delete\` / \`Backspace\` | Excluir card selecionado |
| \`Espaço\`/\`Ctrl\`/\`Cmd\` + arrastar | Mover a tela |

---

## 9. Modo de Teste (Gatilho)

No card de Início, se o gatilho for **"Mensagem recebida"**, **"Palavra-chave"** ou **"Webhook"**, você pode ativar o **Modo de teste**. Isso faz com que o fluxo só responda a um número de telefone específico, perfeito para testar sem afetar clientes reais.

---

## Exemplo Prático

Imagine que você quer responder automaticamente quando alguém envia "preço":

1. No card **Início**, defina gatilho = "Palavra-chave", keyword = "preço"
2. Adicione um card **Mensagem** com um template aprovado que apresenta o preço (ex: "Olá {{1}}! Nosso plano custa R$ 99/mês.") e preencha a variável com \`{{nome}}\`
3. Ligue **Esperar resposta** nessa Mensagem, com prazo de 24 horas
4. Conecte a saída **"Respondeu"** a outro card **Mensagem** de acompanhamento
5. Conecte a saída **"Sem resposta"** a um card **Mensagem** com um template de follow-up
6. **Salve** e **Ative** o fluxo

Pronto! O sistema agora responde automaticamente.
`;
