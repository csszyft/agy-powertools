<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Plugin local de aprimoramento para o Antigravity 2.0</strong></p>
  <p>13 idiomas de interface, estatísticas de contexto e uso, troca entre múltiplas contas, estimativa de cotas, proxy sem TUN, sincronização entre dispositivos, suporte a SSH e WSL2, subagentes com modelos de terceiros</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.38%2B-0f172a" height="20" alt="Antigravity 2.33-2.38+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <strong>Português (BR)</strong> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a></p>
  <p>
    <a href="#capturas-de-tela">Capturas de tela</a> |
    <a href="#recursos">Recursos</a> |
    <a href="#estável-vs-beta">Estável vs Beta</a> |
    <a href="#instalação">Instalação</a> |
    <a href="#configuração">Configuração</a> |
    <a href="#registro-de-alterações">Registro de alterações</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Espaço de trabalho do Agy Powertools" width="100%" />
</p>

> Conecta-se ao Antigravity 2.0 pela interface local de depuração e lê os bancos de dados locais de sessão e registros em modo somente leitura. Não modifica os arquivos de instalação do cliente nem abre páginas web externas.

---

## Capturas de tela

<table>
  <tr>
    <th width="50%">Indicadores do editor, cota em anel duplo e barra Git</th>
    <th width="50%">Progresso, cota e subagentes na Visão geral</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="Popovers de contexto, velocidade, cota e barra Git no editor" width="100%" />
      <p>Consulte o detalhamento de contexto, as curvas duplas de velocidade e acertos de cache e as cotas de 5 horas e semanal (com marcador de ritmo de 7 dias no Beta) ao lado do editor, com uma barra opcional de branches Git acima da entrada (Beta).</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="Progresso de tarefas, cota e subagentes na Visão geral" width="100%" />
      <p>Exibe barras de progresso de etapas em tempo real, listas de tarefas, contagem de chamadas de ferramentas, cotas da conta ativa e subagentes vinculados no painel direito Visão geral, com fixação em janelas estreitas.</p>
    </td>
  </tr>
  <tr>
    <th>Visão geral de uso (claro)</th>
    <th>Visão geral de uso (escuro)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="Visão geral de uso no tema claro" width="100%" />
      <p>Resume solicitações, tokens, taxa de acertos de cache, custo estimado, mapa de calor de atividade e saúde dos modelos no ciclo de cota semanal atual, com filtros por conta e origem.</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="Visão geral de uso no tema escuro" width="100%" />
      <p>Acompanha automaticamente os temas claro e escuro do cliente, comparando participação de tokens, participação de custos, taxa de acertos de cache e tempo até o primeiro token entre modelos.</p>
    </td>
  </tr>
  <tr>
    <th>Eventos de solicitação e filtros de origem</th>
    <th>Troca de contas, contagens regressivas e curvas de consumo (desativado por padrão)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="Eventos de solicitação e filtros de origem" width="100%" />
      <p>Filtre solicitações individuais por conta, origem, modelo, conversa e resultado, sinalizando quedas de cache em intervalos curtos, compactações e roteamento real do modelo de resposta (Beta).</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="Troca entre múltiplas contas e curvas de consumo de cota" width="100%" />
      <p>Armazene e alterne várias contas do Google localmente pelo chaveiro do sistema operacional, exibindo cotas de 5 horas e semanais, contagens regressivas de redefinição e curvas locais de consumo (Beta).</p>
    </td>
  </tr>
  <tr>
    <th>Configurações por categoria, 13 idiomas e temas personalizados</th>
    <th>Opções de conta, proxy sem TUN e controle de atualizações</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="Configurações por categoria e temas CSS personalizados" width="100%" />
      <p>Seis abas categorizadas com busca entre abas, 13 idiomas de interface, fontes e pesos locais, layout compacto, destaque de balões do usuário e CSS personalizado com vários temas.</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="Opções de conta e configurações de proxy sem TUN" width="100%" />
      <p>Direcione o Antigravity por um proxy HTTP ou SOCKS5 sem TUN em todo o sistema, com detecção automática de proxy local, teste de conectividade e atalhos de inicialização direta no Windows.</p>
    </td>
  </tr>
  <tr>
    <th>IA avançada e subagentes externos (Beta, desativado por padrão)</th>
    <th>Sincronização entre dispositivos, WebDAV e canais de atualização</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="Recursos avançados de IA e seletor de modelos em várias colunas" width="100%" />
      <p>Inclui tradução de pensamento, tradução automática de títulos, previsão de intenção no editor, aprimoramento de prompts e subagentes baseados em MCP com Codex local, Claude Code CLI ou modelos personalizados.</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="Sincronização do sistema e troca de canal de atualização" width="100%" />
      <p>Agrega o uso entre dispositivos por pasta compartilhada ou SSH, sincroniza configurações não sigilosas via WebDAV (Beta) e alterna entre os canais Estável e Beta em Sobre.</p>
    </td>
  </tr>
</table>

---

## Recursos

- **13 idiomas de interface**: Suporta chinês simplificado e tradicional, inglês, francês, japonês, coreano, alemão, espanhol, russo, vietnamita, português do Brasil, turco e tailandês em menus, caixas de diálogo, configurações e painéis Swarm sem alterar textos de conversas ou blocos de código; suporta recarregamento automático de `custom-i18n.json`.
- **Indicadores de contexto, velocidade e cota**: Exibe o detalhamento de contexto por categoria, reaproveitamento de cache e contagem de compactações ao lado do editor, junto com curvas duplas de vazão e acertos de cache, tempo até o primeiro token e anéis concêntricos opcionais de cota `5h + Semanal` e halo de contorno.
- **Painel local de uso e sincronização entre dispositivos**: Adiciona a página `Powertools` na barra lateral (e um resumo rápido opcional na barra de título) combinando o uso do cliente desktop e da CLI `agy`, com 16 moedas de exibição usando câmbio atualizado e agregação opcional entre dispositivos por pasta compartilhada ou SSH (corpos de conversas nunca são sincronizados).
- **Layout, pesquisa de texto completo e Visão geral**: Oferece espaçamento compacto, destaque de balões do usuário, controle de fontes locais e CSS personalizado; estende a busca nativa para mensagens, blocos de código e comandos de terminal; exibe progresso de tarefas, status de subagentes e cotas na Visão geral, além de contador de não lidas na barra de tarefas quando conversas em segundo plano terminam.
- **Ações de sessão e auxílios de entrada**: Ramifique uma nova conversa a partir de qualquer resposta, edite mensagens enviadas no próprio local, exporte conversas para Markdown, abra arquivos em editores externos com salto para linha por **Abrir com >**, arraste pastas para criar projetos, converta arquivos locais acima de 20 MB em menções nativas e transforme opcionalmente textos colados longos em anexos `.txt`.
- **Troca entre múltiplas contas e proxy sem TUN (desativado por padrão)**: Isola várias contas Google pelo Gerenciador de Credenciais do Windows, Acesso às Chaves do macOS ou Secret Service do Linux, com troca automática opcional ao esgotar a cota e exibição em janela dupla somente Gemini; roteia o Antigravity via HTTP ou SOCKS5 com detecção de proxy local, verificação de conectividade e Forçar HTTP/1.1.
- **Suporte a SSH remoto e WSL2**: Lê sessões remotas e telemetria de uso em janelas SSH do desktop sem instalar nada no servidor; cuida da ponte entre Windows + WSL2, isolamento de credenciais e reinicializações.
- **Recursos experimentais de IA (desativado por padrão)**: Oferece tradução de pensamento (mecanismo integrado sem login ou modelo de IA personalizado), tradução automática de títulos de novas conversas, previsão de intenção inline com `Tab`, provedores personalizados em 4 protocolos (OpenAI, OpenAI Responses, Anthropic, Gemini) e subagentes externos via MCP usando Codex local ou modelos personalizados.

---

## Estável vs Beta

O Powertools mantém dois canais de lançamento, **Estável** e **Beta**, compartilhando as mesmas configurações locais e os mesmos dados de uso.

| Item | Estável | Beta |
| --- | --- | --- |
| Linha de versão | `v2.19.x` | `v2.20.0-beta.x` |
| Canal padrão | Ativo em novas instalações | Ativação manual nas Configurações |
| Ritmo de lançamentos | Mais constante, focado em correções validadas e compatibilidade do cliente | Mais frequente, introduzindo recursos novos durante sua estabilização |
| Recomendado para | Trabalho diário onde previsibilidade importa | Testar próximos recursos e compartilhar feedback |

### Como alternar de canal

1. Abra **Powertools -> Configurações** e role até a seção **Sobre** na parte inferior de qualquer aba de configurações (como **Sistema** ou **Contas e proxy**).
2. Altere **Canal de atualização** para **Beta** ou **Estável** e clique em **Verificar se há atualizações** para instalar.
3. Voltar do Beta para o Estável **não força um downgrade**. O plugin permanece na compilação atual até que uma versão Estável mais recente seja publicada. A troca de canal preserva configurações, contas salvas e histórico local de uso.

### Recursos atualmente exclusivos do v2.20 Beta

Os recursos abaixo estão disponíveis atualmente em `v2.20.0-beta.x` e seguirão para o canal Estável após validação:

- **Espaço de trabalho e visualizações offline**: Barra de status Git e seletor de branches no editor (abrir pasta do espaço de trabalho, pesquisar e alternar branches locais, inspecionar worktrees ativos, desativado por padrão); visualização offline do Office para `.xlsx`, `.csv`, `.tsv` e `.docx` (desativado por padrão); visualização local de HTML no navegador integrado (desativado por padrão).
- **Assistentes de IA e subagentes externos**: Backend local **Claude Code CLI** para subagentes externos; seletor unificado em várias colunas de provedor, modelo e esforço de raciocínio; aprimorador de prompt no editor (`Alt+Shift+E` por padrão com gravação de atalho personalizado e restauração em um clique, desativado por padrão); idioma de destino separado para tradução e prompt personalizado para tradução de títulos da barra lateral.
- **Planejamento de cotas e fontes extras**: Linha local de ritmo de 7 dias para cota semanal e orientação de orçamento diário; instantâneos offline de cota, notas de conta e curvas de consumo acessíveis por clique; fontes extras de uso configuráveis (alternador para mesclar CLI `agy`, inclusão de sessões locais T3 Code Antigravity ACP e inclusão opcional de modelos de pré-verificação de segurança); observação do modelo real de resposta e da variante de roteamento nas estatísticas e nos eventos de solicitação.
- **Temas, sincronização e opções de interface**: Gerenciador de vários temas CSS personalizados (4 predefinições integradas incluindo `pixel-mascots`, arquivos `.css` por tema e redefinição de predefinição); sincronização WebDAV para configurações não sigilosas, temas CSS, dicionários personalizados e notas de conta; limite de taxa de quadros de animação no macOS (15 a 60 FPS); prefixos de data de criação na barra lateral, expansão automática de blocos principais de pensamento, recolhimento automático de cartões de ferramentas MCP; diretório selecionado de extensões complementares com detecção local.

---

## Recursos inúteis (mas legais)

<p align="center">
  <img src="./images/card-border-beam.webp" alt="Prévia do feixe de luz na borda do editor ao trabalhar" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="Prévia do feixe de luz nas conversas ativas da barra lateral" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="Prévia da esfera 3D de partículas de progresso da tarefa" width="100%" />
</p>

- **Feixe de luz na borda do editor ao trabalhar (desativado por padrão)**: Usa um shader WebGL leve para animar ao redor do editor enquanto o agente trabalha e interrompe a renderização ao ficar ocioso, com 6 paletas de cores e controle de velocidade de `0.25x - 2.0x`.
- **Feixe de luz nas conversas ativas da barra lateral (desativado por padrão)**: Destaca conversas em execução na barra lateral com os estilos **Varredura na borda inferior**, **Pulsação interna** ou **Pulsação externa**, mudando para âmbar quando aguarda aprovação.
- **Esfera 3D de progresso da tarefa (alternável individualmente)**: Renderiza uma esfera 3D de partículas no cartão Progresso da tarefa do painel direito Visão geral que alterna entre 5 estados ao vivo (Resolvendo, Pesquisando, Trabalhando, Redigindo e Conectando), pausando automaticamente quando a janela perde o foco ou fica oculta; pode ser desativada separadamente em **Configurações -> Estatísticas e chat** para manter apenas a lista de tarefas e a barra de pontos.

---

## Instalação

> Requisitos: ter o Antigravity instalado e iniciado ao menos uma vez. Usa o Node.js local `>= 22.13` ou recorre ao `agy-node` embutido no Antigravity. Não exige `npm install` nem privilégios de administrador.

### Opção 1: Deixar um agente instalar (recomendado)

Envie este prompt ao Antigravity ou a outro agente local de programação:

> Instale o Agy Powertools a partir de https://github.com/WhiteBr1ck/agy-powertools . Leia primeiro README_EN.md e docs/INSTALL_AGENT.md e execute o instalador unificado fornecido pelo projeto usando o Node.js local ou o runtime embutido do Antigravity. Mantenha todos os outros plugins, configurações de conta e histórico de conversas intactos, e não encerre à força o cliente em execução. Verifique a versão instalada ao final e avise se for necessário reiniciar o cliente.

Consulte o [Guia de instalação para agentes](INSTALL_AGENT.md) para detalhes.

### Opção 2: Linha de comando

Baixe e extraia o ZIP mais recente em [Releases](https://github.com/WhiteBr1ck/agy-powertools/releases) (ou clone este repositório) e execute:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

A reinstalação mantém as configurações salvas e não fecha o Antigravity à força. Reinicie o Antigravity ao concluir sua tarefa; **Powertools** aparecerá na barra lateral esquerda. No macOS, abrir o aplicativo original reinicia automaticamente uma vez com a flag de depuração quando necessário, ou você pode criar um aplicativo de inicialização direta em `~/Applications/Antigravity (Powertools).app` nas Configurações (se fixado no Dock, o app original assinado abre como um ícone separado no Dock devido à correspondência de bundle ID do macOS; remova o inicializador quando quiser em **Configurações -> Sistema** ou movendo-o para o Lixo).

### Atualizações e desinstalação

- **Atualizações no aplicativo**: Abra **Powertools -> Configurações -> Sobre -> Verificar se há atualizações** e clique em **Instalar atualização**. Os pacotes são verificados com SHA-256 e revertidos automaticamente se a inicialização falhar.
- **Desinstalação**: Execute `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` (Windows) ou `sh ./uninstall.sh` (macOS / Linux / WSL2). Adicione `--keep-settings` para manter suas preferências. O histórico nativo de conversas, as contas e os demais plugins não são afetados.

---

## Configuração

Todas as opções são aplicadas imediatamente nas 6 abas categorizadas de **Powertools -> Configurações**, com busca entre abas, redefinição por seção, exportação/importação em JSON e redefinição completa.

<details>
<summary><strong>Expandir todas as configurações, variáveis de ambiente e caminhos</strong></summary>

### Geral

| Configuração | Padrão | Descrição |
| --- | --- | --- |
| Ativar Powertools | Ativado | Interruptor principal; pausa as melhorias de interface mantendo as configurações salvas |
| Idioma | Idioma do sistema | Escolha entre 13 idiomas de interface |
| Fonte local e peso | Padrão do cliente | Pesquise fontes locais e defina fonte e peso para interface/código (o terminal mantém o padrão) |
| Layout compacto | Ativado | Ajusta altura de linha, espaçamento de blocos e linhas de ferramentas mantendo o tamanho de fonte do cliente |
| Destacar balões de mensagens do usuário | Desativado | Adiciona cor de fundo e borda às mensagens do usuário com predefinições, cor personalizada e intensidade |
| CSS personalizado | Desativado | `custom.css` local com recarregamento automático; o Beta adiciona gerenciador de temas com 4 predefinições integradas |
| Resumo rápido na barra de título | Desativado | Adiciona um botão no canto superior direito para abrir o painel flutuante do Powertools sobre o chat ativo |

### Movimento e barra lateral

| Configuração | Padrão | Descrição |
| --- | --- | --- |
| Taxa de quadros das animações (Beta) | Acompanhar tela | Limita a renderização de indicadores de status e da esfera 3D a 15, 24, 30, 45 ou 60 FPS no macOS |
| Feixe de luz na borda do editor ao trabalhar | Desativado | Feixe animado ao redor do editor durante a execução com 6 paletas e controle de velocidade |
| Halo de cota no editor | Desativado | Desenha a cota restante ao longo da borda do editor com opções de janela e tonalidade |
| Feixe de luz nas conversas ativas da barra lateral | Desativado | Efeito de varredura ou pulsação na borda de conversas ativas da barra lateral (âmbar ao aguardar aprovação) |
| Mostrar data de criação nos títulos da barra lateral (Beta) | Desativado | Adiciona um prefixo discreto `MM-DD` de data de criação sem alterar os títulos salvos |
| Grupo Em execução na barra lateral | Desativado | Fixa conversas ativas, subagentes e itens aguardando aprovação no topo da barra lateral |
| Conversas por projeto | `Padrão (6)` | Controla as conversas visíveis por projeto (`Padrão (6)`, `1-10` ou `Mostrar tudo`) |
| Contador de não lidas na barra de tarefas | Ativado | Exibe o contador `(N)` de não lidas no título da janela quando conversas em segundo plano terminam |
| Estrutura persistente / Manter Visão geral | Ativado | Mantém a navegação por turnos visível e preserva o estado do painel Visão geral entre conversas |
| Fixar Visão geral em janelas estreitas | Desativado | Mantém a Visão geral acoplada em janelas estreitas (também alternável pelo pino da Visão geral) |
| Barra de worktree e branches no editor (Beta) | Desativado | Exibe o caminho do espaço de trabalho e um seletor pesquisável de branches Git locais acima do editor |

### Estatísticas e chat

| Configuração | Padrão | Descrição |
| --- | --- | --- |
| Mesclar fontes externas de uso | CLI ativado / outros desativados | Mescla o uso da CLI `agy`; o Beta adiciona alternador independente da CLI, T3 Code ACP local e modelos de pré-verificação de segurança |
| Base de custo / Unidade de token / Moeda | Padrão / `K/M/B` / `USD` | Escolha tarifas padrão/promocionais, unidades compactas/chinesas e 16 moedas com câmbio atualizado |
| Anel de contexto / Velocidade e estatísticas | Ativado | Detalhamento de contexto e medidor de velocidade nos estilos semântico, discreto ou somente ícone |
| Indicador de cota no editor | Desativado | Exibe cota `Automático`, `5h`, `Semanal` ou anéis concêntricos `5h + Semanal` ao lado do anel de contexto |
| Progresso de tarefas / Cota na Visão geral | Ativado / Desativado | Esfera 3D (alternável individualmente), barra de progresso de 20 pontos, lista de etapas e cotas da conta/Codex |
| Estatísticas de subagentes / Duração do turno / Rodapé | Ativado / Ativado / Desativado | Uso por subagente, cabeçalhos de duração do turno (clique para ver ferramentas) e estatísticas no rodapé da resposta |
| Atualizações de etapa / Pesquisa e leitura em paralelo | Desativado / Desativado | Resumos breves de progresso recolhidos ao concluir; orientação opcional para agrupar leituras de arquivos |
| Expandir blocos de pensamento automaticamente (Beta) | Desativado | Mantém expandidos os blocos de pensamento da conversa principal respeitando o recolhimento manual |
| Recolher automaticamente cartões de ferramentas MCP (Beta) | Desativado | Recolhe cartões de ferramentas MCP finalizados (ou por padrão) sem ocultar cartões ativos, pendentes ou com falha |
| Pesquisa de texto completo no seletor nativo | Ativado | Pesquisa em corpos de mensagens, blocos de código e comandos de terminal dentro da busca nativa |
| Ramificação / Edição / Exportação / Menu de arquivos | Ativado | Ramificação de sessões, edição no local, exportação em Markdown, **Abrir com >** e análise de comandos `ssh` colados |
| Anexar automaticamente textos colados longos | Desativado | Converte texto simples acima do limite (`1K-8K` caracteres) em anexos `.txt` privados |
| Visualização do Office (Beta) | Desativado | Visualização offline de `.xlsx`, `.csv`, `.tsv` e `.docx` com busca, planilhas e estrutura |
| Visualização de HTML local (Beta) | Desativado | Abre arquivos `.html` / `.htm` locais no navegador integrado por meio de token aleatório de loopback |
| Arrastar pastas para a barra lateral | Ativado | Arraste pastas locais para a barra lateral para criar ou abrir projetos |

### Contas e proxy

| Configuração | Padrão | Descrição |
| --- | --- | --- |
| Ativar troca entre múltiplas contas | Desativado | Ativação manual com aviso de risco; seletor na barra lateral, opção para ocultar cota Claude/GPT e troca automática |
| Proxy de aplicativo (sem TUN) | Desativado | Proxy HTTP / SOCKS5 / HTTPS com detecção automática, verificação de conectividade, Forçar HTTP/1.1 e atalho direto |

### Sistema

| Configuração | Padrão | Descrição |
| --- | --- | --- |
| Reinício automático no macOS / App de inicialização direta | Ativado / Opcional | Reinicia automaticamente uma vez com flag de depuração na partida a frio ou cria um inicializador em `~/Applications` |
| Meta de contexto (Experimental) | `Padrão` | Escolha `Padrão`, `256K`, `500K` ou `1M` (`Padrão` mantém o comportamento do cliente inalterado) |
| Sincronização de uso entre dispositivos | Desativado | Agrega o uso via pasta compartilhada ou SSH (sem corpos de conversas) com exportação preservando privacidade |
| Sincronização WebDAV (Beta) | Desativado | Sincroniza configurações não sigilosas, temas CSS, dicionários personalizados e notas de conta sem enviar credenciais |
| Backup e redefinição de configurações | - | Exportar/importar configurações JSON portáteis (sem segredos) ou restaurar padrões |
| Canal de atualização | `Estável` | Alterne entre Estável e Beta em Sobre sem downgrade forçado |

### Avançado (Beta)

| Configuração | Padrão | Descrição |
| --- | --- | --- |
| Tradução de pensamento / atividade | Desativado | Traduz blocos de pensamento e resumos de etapas via mecanismo gratuito integrado ou modelo de IA personalizado; o Beta adiciona idioma de destino independente |
| Traduzir automaticamente títulos de novas conversas | Desativado | Traduz no local títulos gerados automaticamente em outros idiomas; o Beta adiciona prompt personalizado |
| Previsão de intenção no editor | Desativado | Sugestões inline de continuação com `Tab` em editores vazios e ociosos |
| Aprimorador de prompt no editor (Beta) | Desativado | Reescrita de rascunho no local com `Alt+Shift+E` (atalho personalizável) usando contexto do espaço de trabalho e restauração em um clique |
| Subagentes (Powertools) | Desativado | Delega tarefas do repositório local via MCP ao Codex local, Claude Code CLI (Beta) ou modelos personalizados |
| Provedores personalizados e seletor de modelos | - | Configure provedores OpenAI, OpenAI Responses, Anthropic e Gemini com seleção unificada em várias colunas |

### Variáveis de ambiente e caminhos

| Nome / Caminho | Descrição |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Diretório personalizado de dados de usuário do Antigravity para perfis isolados |
| `ANTIGRAVITY_CLI_DATA_DIR` | Diretório personalizado de dados da CLI `agy` (padrão `~/.gemini/antigravity-cli`) |
| `ANTIGRAVITY_CDP_PORT_FILE` | Caminho explícito para `DevToolsActivePort` (também respeita `AGY_BROWSER_ACTIVE_PORT_FILE`) |
| `~/.gemini/config/plugins/agy-powertools/` | Arquivos instalados do plugin e scripts de tempo de execução |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | Configurações salvas, metadados de contas, histórico de cotas e cache de preços |

</details>

---

## Extensões da comunidade

As extensões abaixo são mantidas e publicadas de forma independente por autores da comunidade e não acompanham os lançamentos oficiais do Powertools. Elas funcionam junto ao Powertools respeitando limites documentados; instalação, compatibilidade e relatos de problemas pertencem ao repositório de cada projeto. Revise o código de terceiros antes de instalar.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (por [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)): Reaproveita as configurações de provedores personalizados do Powertools para expor modelos de terceiros no seletor nativo de modelos para o chat principal e chamadas de ferramentas.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (por [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)): Exibe o saldo de CU do Google Colab e o uso de RAM/GPU dentro do Antigravity com suporte a keep-alive e fila automática.

**Criar uma extensão complementar**: Consulte o [Guia de criação de plugins complementares](COMPANION_PLUGINS.md). Novas extensões devem seguir a convenção de diretório e identificador `agy-powertools-mods-<slug>`, ser instaladas lado a lado em `~/.gemini/config/plugins/` sem modificar arquivos do Powertools, marcar raízes DOM injetadas com `data-agy-ext-root` e ler variáveis CSS de tema compartilhadas e metadados de provedores em modo somente leitura. Abra um pull request adicionando sua entrada em `plugins/registry.json` para aparecer no diretório das Configurações.

---

## Registro de alterações

### v2.20.0-beta.21.3

- **Account-Switch File-Lock & External Conflict Detector (`rt-login v1.3.0`)**: Added a real-time conflict check shield button next to the privacy toggle and automatic on-open diagnostics in both the account switcher popover and the Accounts & Quotas page. Uses Windows Restart Manager (`rstrtmgr.dll`) + non-destructive `FILE_SHARE_DELETE` handle probing (`lsof` fallback on macOS/Linux) to pinpoint locks on `app_storage.json`, `credential-user-scope`, `state.vscdb`, `accounts.json`, and `oauth_creds.json`, detects foreign `language_server` processes spawned by VS Code / Cursor / Windsurf extensions, active `agy` / `gemini` CLI writers, elevated orphan processes, and three-way vault/storage/window drift, and parses `relaunch-ack.json` failure forensics.

### v2.20.0-beta.21.2

- **2.39 Scope Hardening & Companion Upgrades**: Hardened `native-scope` against DevTools breakpoint resume interference and timeout races; strengthened `00`/`21` cross-version retirement guards; upgraded `rt-login v1.2.1` (`[...]` JSON array & batch RT import auto-recognition, privacy-mode badge retention), `custom-ui v1.2.1` (async click interception for independent popover quota filters), and `greeting v1.0.3` (clean greeting text restoration on dispose).

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 Compatibility**: Restored all 36 native bindings and 4 runtime closure hooks on Antigravity `2.39.0` via CDP closure scope bridge (`lib/native-scope.mjs`) and `cloudCodeService` quota fallback.

### v2.20.0-beta.21

**Novidades**
- **subagents** Despertar nativo automático sem polling integrado via mensageria oficial do Antigravity quando subagentes em segundo plano terminam, com vínculo de proprietário via `PreToolUse`, agregação em lote `external_wait_workers`, proteção contra duplicatas/encerramento e fallback automático (#437)
- **usage** Fontes externas do Antigravity ACP unificadas em um único interruptor com detecção automática de clientes locais (T3 Code, Orca, Zed, OpenCode etc., incluindo detecção de processos e pasta personalizada recolhível), seleção por fonte e leitura offline do e-mail local para atribuição na cota de cada conta Google

**Correções e melhorias**
- **ui** Grupo de fontes extras simplificado para 3 interruptores sem sobreposição com migração automática de configurações antigas de T3 Code / Orca, e remoção da busca `sessionSearch` redundante agora coberta nativamente pelo Antigravity 2.38.0

### v2.20.0-beta.20

**Novidades**
- **accounts** Adicionada opção de mascaramento de privacidade de contas (**Configurações -> Contas e cotas**) na barra lateral, seletor, avisos de troca automática e visão geral, além de detecção refinada de Google AI Ultra 5x / 20x (PR #433)
- **subagents** Modelos e níveis configurados de subagentes externos agora ficam travados por padrão, com opção de substituição em **Configurações -> Avançado -> Subagentes** e rótulos simplificados `Codex CLI` / `Claude Code` no seletor (#422)
- **updates** Adicionado fallback sem token para `releases.atom` quando a checagem Beta atinge limite `403 / 429` da API do GitHub (#430)

**Correções e melhorias**
- **perf** Payload de `/state` reduzido com carregamento sob demanda dos detalhes de ferramentas por turno (PR #425); varredura única de capabilities, proteção de cache ativo de BD e autorrecuperação do Boundary (PR #429); remoção de varredura i18n em portais, propriedades rápidas do V8 no compact decode e desmontagem de QuickPopover fechados (PR #423)
- **sidebar** Sublinhas `/btw` integradas à retenção de lidos, descarte individual e ação «Limpar lidos» (#442)
- **explorer** Abertura de arquivos no Windows, macOS e Linux migrada para o canal nativo `revealInFilePicker` do Electron, eliminando falsos positivos de PowerShell P/Invoke (#427)
- **macos** Corrigidas falhas de troca de conta e reinício no macOS 15.2 arm64 usando `ps -axww` BSD portável e relançamento com double-fork (#432)
- **ui** Corrigido React Error #310 por chamar `useId` após retorno antecipado em `GeminiSparkleIcon` (#436), banners flutuantes liberados da área de arraste em `/onboarding` (#441), âncora lateral endurecida para conviver com `antigravity-pulse` (#434) e botão de melhoria de prompt movido para fora do botão primário nativo (PR #424)
- **conversations** Corrigidos argumentos posicionais de RPC em `updateConversationAnnotations` e exclusão de conversas (#440), além de evitar retraduções repetidas em resumos provisórios (#438 / PR #439)
- **subagents** Corrigida medição de velocidade em streaming excluindo o tempo de ferramentas locais do Codex (PR #428) e preservadas quebras CRLF / LF no `edit_file` de API direta no Windows (#435)

### v2.20.0-beta.19

**Novidades**
- **context** Adicionada a opção **Limite de contexto por sessão** (**Configurações -> Sistema e atualizações -> Contexto (Experimental)**, desativada por padrão) que exibe um seletor `Global / 256K / 500K / 1M` no popover do anel de contexto, isolado por `cascadeId` sem afetar workers Swarm em segundo plano (#417)
- **subagents** Adicionado o Protocolo v1 de Adaptador Complementar de Subagente (`subagent-adapter.json` via NDJSON stdio) para conectar Cursor CLI, Aider, OpenCode e outros agentes locais aos Subagentes e ao MCP oficial; nenhuma execução automática até habilitar confiança explícita em **Plugins para Powertools** (veja `docs/COMPANION_PLUGINS.md`, #406)
- **usage** Adicionado suporte opcional somente leitura à fonte de uso Orca ACP (**Configurações -> Visão geral e uso**) com decodificação protobuf field-7 de workspaces e correção da atribuição de arquivos externos órfãos (PR #413)

**Correções e melhorias**
- **windows** Reforçado o atualizador no Windows para fechar imediatamente a janela `cmd.exe`, resistir ao `taskkill /T` do Antigravity 2.38+ via supervisão double-fork, validar Node >= 22.13 e seguir para candidatos alternativos em caso de falha (PR #418)
- **settings** Reservado espaço fixo para os botões de redefinição de seção, eliminando saltos de layout ao alternar opções nas Configurações

### v2.20.0-beta.18

**Correções**
- **overview** Corrigido erro de ordem dos React Hooks (erro `#310`, tela em branco) na inicialização a frio de Visão geral e Uso por projeto introduzido em `v2.20.0-beta.17` (#412, PR #410, PR #419)
- **subagents** Corrigido loop de remoção do cache de assinaturas com >400 subagentes e sobrecarga do cache do Sidecar em conversas Swarm longas (PR #411)
- **accounts** Quarentena automática de credenciais trocadas após alternância adiada, bloqueio de conflitos entre e-mail externo e JWT e texto ajustado para **Usar conta atual** (#405)
- **progress** Limpeza de estados `running` obsoletos após reinicialização e marcação em disco como concluídos dos turnos bloqueantes `notify_user` (#389)
- **i18n** Prioridade para `custom-i18n.json` sobre entradas chinesas internas e refinamento de termos Git (`Local Checkout`, `Worktree`, `Diff`) (#409)

**Melhorias de interface**
- **sidebar** Alinhamento de tipografia, cores, recuo horizontal, seta à direita e espaçamento sem bordas do grupo Não lidas / Em andamento com a barra lateral nativa (#416)
- **progress** Rastro de ferramentas recolhido por padrão no cartão de progresso mesmo sem lista de tarefas, expansível ao clicar (PR #415)
- **composer** Removidos limites fixos de largura da barra Git no compositor para seguir o layout nativo `flex-wrap` (PR #414)
- **events** Mantidos intactos os rótulos de origem `App`, `CLI` e `T3 Code` em Visão geral e Eventos de solicitação

### v2.20.0-beta.17

**Novidades**
- **overview** Sublinhas recolhíveis para comparar variantes de roteamento na tabela de modelos com filtro exato direto para Eventos de requisição (#392, PR #402)
- **composer** Botão inline de atualização na previsão de entrada ao lado de Tab quando há sugestão e discreto no canto quando o campo está vazio, ocultando-se ao digitar (PR #404)
- **plugins** Antigravity Windows Tray adicionado ao diretório de extensões complementares (PR #400)

**Correções e melhorias**
- **proxy** Corrigida a falha do proxy independente sem TUN no Windows após atualizar para o Antigravity v2.38 (#399)
- **ssh** Corrigido o tráfego SSH elevado contínuo durante streaming em conversas longas e a janela incompleta de consulta de cotas remotas (#398, PR #407)
- **dashboard** Reduzido o volume de transferência do painel de uso e acelerada a filtragem de Eventos de requisição em históricos grandes (#387, PR #401)
- **composer** Credenciais mascaradas antes de truncar o contexto da previsão e cache isolado por endpoint e chave de API (PR #404)

### v2.20.0-beta.16

**Localização e clareza dos menus**
- Traduzidos nos 13 idiomas de interface os itens nativos do submenu de ramificação do Antigravity v2.38 (`Fork in Current Folder`, `Fork in New Git Worktree` e dicas).
- Identificadas as ações próprias de ramificação do Powertools no menu de contexto da barra lateral e no rodapé das respostas como **Ramificar conversa (Powertools)** e **Ramificar em um novo chat (Powertools)** para distingui-las das opções nativas, e atualizada a descrição nas Configurações para mencionar compatibilidade com sessões de subagentes e numeração automática de títulos.

**Documentação e notas de versão no aplicativo**
- Adicionado suporte às notas de versão localizadas em tailandês (`docs/README_TH.md`) em **Configurações -> Sobre**, atualizadas as capturas de tela reais nos guias de todos os 13 idiomas e adicionadas orientações de Estável vs Beta junto ao link para o Guia de criação de plugins complementares.

<details>
<summary>Lançamentos Beta anteriores (v2.20.0-beta.1 - v2.20.0-beta.15)</summary>

- **v2.20.0-beta.15**: Lançador batch estático nas atualizações do Windows para reduzir falsos positivos de antivírus (#382, #396); correções de desinstalação com pasta bloqueada e **Abrir com** (#394); menos CPU ociosa na tradução de títulos (#388), transferências em blocos (#387), tooltips de contorno restauradas (#390), contagens regressivas rápidas, ocultação da cota Claude / GPT (#393) e rastreamento de variantes de roteamento em 13 idiomas (PR #391).
- **v2.20.0-beta.14**: Relatórios de etapa, busca paralela e limite de contexto desativados por padrão em novas instalações; adicionados Claude Code CLI local (PR #372), barra Git (PR #380), T3 Code ACP (PR #335), snapshots offline de cota (#375), diretório de complementos e exportação em Markdown (#336, PR #343, #367, #373).
- **v2.20.0-beta.13**: Adicionados Fase 1 da sincronização WebDAV para configurações não sigilosas, temas, dicionários e notas de conta (PR #331), seletor unificado em várias colunas de modelo e raciocínio, acompanhamento opcional de pré-verificação de segurança (#332), prompts personalizados de tradução de títulos (PR #329) e saudações iniciais nos 13 idiomas (PR #333); adaptação ao layout da barra lateral do Antigravity v2.38.0 e botão de recuperação do Sidecar (#338, #341, #351, #360).
- **v2.20.0-beta.12**: Melhorado o isolamento do processo de atualização a quente no Windows com reversão automática em interrupções (#319); sondagens de credenciais no Windows movidas para fora da thread principal (#318); reduzido o tráfego ocioso de sincronização SSH (#324); adicionados selos opcionais de cota local do Codex na Visão geral (#316); atualizado o monitoramento da barra lateral com tamanho nativo, opção de manter lidos e sublinhas `/btw` (#315, #317, #321); adicionada a predefinição de tema CSS `pixel-mascots` (#322).
- **v2.20.0-beta.11**: Reforçada a verificação da conta ativa e adiada a troca no macOS até o encerramento (PR #300); grupo de monitoramento da barra lateral conectado aos menus de contexto nativos (PR #302); adicionadas flags de imagem e modo efêmero para subagentes Codex (#307); melhoradas a previsão em conversas longas (#306) e a tradução de títulos (#304).
- **v2.20.0-beta.10**: Corrigidas divergências de estilo no modo escuro dos temas CSS integrados (#298); alinhadas as visualizações de múltiplas contas com o e-mail ativo de login com avisos de divergência (PR #296); adicionadas detecção somente leitura de travamento de stream e avisos de 90 segundos de silêncio (#297); corrigido recorte de popovers sem moldura no Linux X11 (PR #236).
- **v2.20.0-beta.9**: Adicionados marcadores locais de referência de ritmo de 7 dias para cota semanal (#285); adicionada exportação de sessão em Markdown em um clique (#282); adicionados atalhos personalizáveis para aprimoramento de prompt (#292); adicionadas camadas de velocidade do Codex (PR #295); preservada a estrutura nativa da conversa em janelas estreitas (#280).
- **v2.20.0-beta.8**: Expandidos os popovers de contexto e velocidade do editor com subcategorias recolhíveis, percentis de TTFT e resumos de tentativas (#264); adicionados filtragem cruzada na Visão geral, links de detalhamento e cartões de distribuição lado a lado (#275).
- **v2.20.0-beta.7**: Separada a tradução de resumos de atividade em uma opção própria (#271); reforçados o cache de tradução e a visualização do original ao passar o ponteiro (#266 - #270); melhorados o pool de proxy, o tratamento de colagem grande da área de transferência (1-32 MiB, PR #265), gravações de cache de análise e acompanhamento em segundo plano de `/btw`.
- **v2.20.0-beta.6**: Corrigida a detecção falsa de SSH remoto em janelas locais na Visualização do Office, Visualização de HTML e aprimoramento de prompt (PR #251); adicionado filtro de grupo de cota para troca automática (#250); adicionada trilha de perímetro completo ao halo de cota do editor (#254).
- **v2.20.0-beta.5**: Melhorado o desempenho da visualização do Office em planilhas e documentos grandes (#245); adicionados análise incremental de logs, percentis de TTFT e opção de pool compartilhado de cota na sincronização entre dispositivos (#234, #237, PR #239).
- **v2.20.0-beta.4**: Atualizada a seleção de modelos de subagentes para um seletor de raciocínio em 3 colunas (#228); adicionados visualização local de HTML no navegador integrado (#233), minigráficos de acertos de cache (PR #230), idioma de destino separado para tradução (PR #221) e limites de FPS de animação no macOS (PR #226).
- **v2.20.0-beta.3**: Arquivos locais colados acima de 20 MB convertidos em menções nativas (PR #211); adicionados expansão automática de blocos de pensamento, recolhimento automático de cartões de ferramentas MCP (#218) e prefixos de data de criação na barra lateral (PR #216).
- **v2.20.0-beta.2**: Rotuladas origens de uso `App` vs `CLI` (#208); adicionado fallback manual de código OAuth no login de conta (#195); adicionados aprimorador de prompt no editor (PR #196) e visualização offline do Office (PR #164).
- **v2.20.0-beta.1**: Introduzido o gerenciador de vários temas CSS personalizados com as predefinições Default, Warm paper e Morandi mineral, arquivos por tema e redefinição de predefinição.

</details>

<details>
<summary>Lançamentos Estáveis anteriores (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5**: Adicionado tailandês como 13º idioma de interface e expandida a exibição com câmbio atualizado para 16 moedas globais (PR #232); restringida a sondagem de cota em segundo plano (#231); corrigidas instalações no modo PowerShell ConstrainedLanguage e verificação de atualizações no Windows (#210, PR #213); melhorados inicializações assíncronas de subagentes e rastreamento de modelos sem preço (#182, #183).
- **v2.19.0 - v2.19.2**: Adicionados troca de canal Estável/Beta, editor de CSS personalizado (#184), tradução automática de títulos (PR #175), distribuição de uso por projeto, suporte a múltiplas contas em Linux SSH (#170), grupo de monitoramento de execução na barra lateral e atalhos de inicialização direta no Windows (#168).
- **v2.18.0**: Lançados subagentes externos (Powertools) delegando tarefas locais de repositório via MCP ao OpenAI Codex local ou provedores personalizados com painel acoplado e espaço de trabalho completo.
- **v2.17.0 - v2.17.3**: Adicionados tradução de pensamento, previsão de intenção no editor, provedores personalizados em 4 protocolos, sincronização de uso entre dispositivos, detecção automática de proxy local, anexo `.txt` para textos colados longos, indicador de cota em anel duplo, esfera de progresso 3D e contabilização de compactações.
- **v2.15.0 - v2.16.14**: Configurações reorganizadas em abas pesquisáveis; mesclado o uso da CLI `agy`; adicionados feixes de luz na borda do editor e da barra lateral, resumo rápido na barra de título, pesquisa de texto completo no seletor nativo, **Abrir com >** dinâmico e 9 idiomas de interface adicionais.
- **v2.10.0 - v2.14.3**: Adicionados compatibilidade com Antigravity 2.32 - 2.35, troca entre múltiplas contas, proxy sem TUN, estatísticas remotas via SSH, suporte a WSL2, atualizações verificadas no aplicativo, ramificação de sessões e edição de mensagens no local.

</details>

---

## Licença e links

- **Licença**: [MIT License](../LICENSE)
- **Problemas**: [GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues) (inclua seu sistema operacional, versão do Antigravity e versão do plugin)
- **Comunidade**: [LINUX DO](https://linux.do/)
