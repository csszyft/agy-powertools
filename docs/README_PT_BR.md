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
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.43%2B-0f172a" height="20" alt="Antigravity 2.33-2.43+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <strong>Português (BR)</strong> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a> | <a href="README_AR.md">العربية</a></p>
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
| Linha de versão | `v2.20.x` | `v2.21.0-beta.x` |
| Canal padrão | Ativo em novas instalações | Ativação manual nas Configurações |
| Ritmo de lançamentos | Mais constante, focado em correções validadas e compatibilidade do cliente | Mais frequente, introduzindo recursos novos durante sua estabilização |
| Recomendado para | Trabalho diário onde previsibilidade importa | Testar próximos recursos e compartilhar feedback |

### Como alternar de canal

1. Abra **Powertools -> Configurações** e role até a seção **Sobre** na parte inferior de qualquer aba de configurações (como **Sistema** ou **Contas e proxy**).
2. Altere **Canal de atualização** para **Beta** ou **Estável** e clique em **Verificar se há atualizações** para instalar.
3. Voltar do Beta para o Estável **não força um downgrade**. O plugin permanece na compilação atual até que uma versão Estável mais recente seja publicada. A troca de canal preserva configurações, contas salvas e histórico local de uso.

### Novidades do v2.21 Beta

- A **biblioteca de prompts** vem ativada por padrão. Insira prompts pelo menu `+` do campo de texto ou clique com o botão direito no texto selecionado para salvá-lo.
- **Ordenação de projetos e prévia da borda**: ordenação natural dos projetos da barra lateral por número inicial (alternância crescente/decrescente em um clique e posicionamento automático), além de prévia ao vivo da borda luminosa nas configurações.
- **Recursos extras para subagentes externos**: isolamento opcional em Git worktree com diff, mesclagem e limpeza, anexos de imagem locais e pastas locais de habilidades somente leitura para workers Direct-API e interrupção sob demanda.

### Novidades no v2.20.0 Estável

Os recursos abaixo de `v2.20.0-beta.x` agora fazem parte do `v2.20.0` Estável (novos recursos experimentais chegarão primeiro em `v2.21.0-beta.x`):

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

Na primeira inicialização após uma atualização, o Powertools migra o cache de uso das fontes ativadas para `db-events-cache.sqlite` e `usage-history-cache.sqlite`. Após cada migração bem-sucedida, o arquivo JSON original fica salvo como cópia de segurança com o sufixo `*.json.migrated.bak` para sistemas sem SQLite. Se a migração for interrompida ou a pasta for somente leitura, o Powertools tenta novamente ao iniciar ou atualizar os dados. Os bancos de dados originais das conversas permanecem intactos.

**Se o Antigravity não conseguir se conectar na primeira inicialização e o Powertools não aparecer** (sem TUN nem proxy do sistema): o Antigravity desativa os plugins quando está offline. No Windows, feche o Antigravity por completo e execute isto no PowerShell com a sua porta. Depois, ative o proxy integrado nas configurações de conta e rede do Powertools.

```powershell
$env:HTTP_PROXY = $env:HTTPS_PROXY = 'http://127.0.0.1:7890'
Start-Process "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" -ArgumentList '--proxy-server=http://127.0.0.1:7890'
```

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
| Unidade de token / Moeda | `K/M/B` / `USD` | Estimativas com as tarifas públicas padrão da API, unidades compactas ou chinesas e 16 moedas com câmbio atualizado |
| Biblioteca de prompts | Ativada | Escolha “Inserir prompt” no menu `+` da campo de texto. Clique com o botão direito no texto selecionado e escolha “Salvar como prompt” |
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
- **[agy-powertools-mods-windows-tray](https://github.com/Arcueid77/agy-powertools-mods-windows-tray)** (por [`@Arcueid77`](https://github.com/Arcueid77), [Releases](https://github.com/Arcueid77/agy-powertools-mods-windows-tray/releases)): Utilitário opcional de bandeja do sistema para Windows x64 que oculta janelas minimizadas do Antigravity e as restaura sob demanda.
- **[agy-powertools-mods-agent-commander](https://github.com/buguoshixc/agent-commander)** (por [`@buguoshixc`](https://github.com/buguoshixc), [Releases](https://github.com/buguoshixc/agent-commander/releases)): Conecta agentes de código ACP/CLI locais (DSH, Qoder Desktop/CLI, OpenCode, Gemini CLI) aos subagentes do Powertools e ao MCP oficial.

**Criar uma extensão complementar**: Consulte o [Guia de criação de plugins complementares](COMPANION_PLUGINS.md).

---

## Registro de alterações

### v2.21.0-beta.38

**Correções**
- **ai** Corrigidas a previsão de intenção e a melhoria de prompt que não retornavam nada quando o serviço de IA só aceita streaming, ou com alguns modelos que pensam primeiro (#952, PR #953)
- **privacy** Corrigidos os cookies e alguns tokens de login em solicitações coladas que não eram ocultados antes do envio ao serviço de IA (#955, PR #956)

### v2.21.0-beta.37

**Novidades**
- **accounts** A troca automática de conta agora pode acontecer sem esperar as tarefas terminarem. Desativada por padrão. Quando ativada, a troca ocorre assim que a cota atinge o limite, e as conversas e os subagentes em execução são interrompidos (#951)

**Correções**
- **quota** Corrigida a estimativa de 100% da cota que ficava em - após uso intenso logo no início de um ciclo (PR #942)
- **subagents** Corrigido o número de subtarefas abaixo do real na barra lateral enquanto membros do Swarm aguardam tarefas em segundo plano (PR #948)
- **subagents** Corrigido o painel do subagente Codex que mostrava o mesmo texto duas vezes após uma chamada de ferramenta (#945, PR #946)
- **sidebar** Corrigidas as conversas vistas pelo Remote Control na web que sumiam do grupo da barra lateral ou continuavam como não lidas (PR #949)
- **requests** Corrigida a tabela de solicitações que exigia rolagem horizontal em janelas estreitas (#950)
- **files** Corrigida a prévia de CSV que colocava o restante do arquivo em uma única célula quando uma célula contém aspas (PR #944)

### v2.21.0-beta.36

**Novidades**
- **accounts** A troca automática de conta tem um novo limite para trocar antes, com 2% a 20% restantes. Por padrão, ela ainda espera a cota acabar. Com um limite definido, a cota real é consultada quando uma conversa termina
- **plugins** Mobile Web (usar o Antigravity do computador pelo navegador do celular) e ZMemory (memória do projeto em Markdown) adicionados ao diretório de plugins complementares (PR #863, PR #931)

**Correções**
- **ssh** Corrigidos a visão geral e as solicitações que carregavam sem parar ou expiravam em conexões SSH lentas com histórico longo (PR #941)
- **context** Corrigidas as categorias de contexto ausentes e a velocidade que podia ficar em uma solicitação antiga ao ver uma conversa de outro computador (#936)
- **sidebar** Corrigido o cartão do próprio Antigravity que aparecia por um instante atrás do cartão da barra lateral (#938)
- **requests** Corrigidos os textos sobrepostos na tabela de solicitações em alguns idiomas (#939, PR #940)
- **files** Corrigida a prévia de CSV que separava colunas incorretamente quando uma célula tinha quebras de linha (PR #935)

<details>
<summary>v2.21.0-beta.35 / v2.20.0</summary>

### v2.21.0-beta.35

**Novidades**
- **ai** O aprimoramento de prompts também funciona ao editar uma mensagem enviada ou enquanto uma conversa está em execução. Se você trocar de conversa durante a reescrita, o resultado será inserido quando voltar
- **subagents** Você pode enviar orientações a um subagente do Codex durante a execução, sem esperar que ele termine (PR #916)
- **conversation** A expansão automática dos blocos de raciocínio e o recolhimento dos cartões MCP também valem para os painéis de subagentes e perguntas paralelas (PR #917)
- **quota** A redefinição da cota mostra a contagem regressiva e o horário exato (PR #920)
- **sidebar** No grupo de conversas em andamento da barra lateral, as lidas ficam abaixo das que estão em execução (#933)
- **plugins** Family Usage adicionado ao diretório de plugins complementares. Ele reúne o uso dos dispositivos de um grupo familiar (PR #925)

**Correções**
- **accounts** Corrigida a troca automática de conta que não acontecia após a contagem, sem explicação, quando outras conversas estavam em execução. Agora ela informa que está aguardando e troca quando elas terminam
- **accounts** A troca automática considera a cota de 5 horas, a semanal e o plano, em vez de escolher uma conta com pouca cota semanal só porque a de 5 horas é um pouco maior
- **pricing** Os custos nas conversas e na visão geral usam os preços definidos na página de preços. O Carbon é calculado por padrão a 3 vezes o preço oficial da API, e isso pode ser alterado
- **subagents** Corrigido o desaparecimento do painel de subagente encaixado à direita após trocar de conversa (#919, PR #926)
- **overview** Corrigidos os cartões de progresso e cota que às vezes apareciam acima das seções do próprio Antigravity (PR #921)
- **quota** Corrigido o horário de redefinição que não aparecia quando a cota voltava a 100% no meio do ciclo (PR #920)
- **composer** Corrigidos os nomes longos de subagentes ao lado da caixa de entrada que eram cortados sem reticências (PR #913)
- **files** Corrigida a janela do editor que às vezes ficava oculta no Windows ao abrir um arquivo no VS Code ou em outro editor (#927, PR #932)
- **wsl** Corrigida a opção de abrir a pasta de um arquivo, que no WSL sempre abria Documentos (#929)
- **macos** Corrigidas as reinicializações automáticas no macOS e no Linux que às vezes fechavam uma janela recém-aberta (#934)

### v2.21.0-beta.34

**Novidades**
- **ai** O aprimoramento de prompts pode ajustar a ordem e a redação ao modelo selecionado. Desativado por padrão (PR #904)
- **ai** Mais formatos de chaves são ocultados no conteúdo enviado a serviços de IA (PR #905)

**Correções**
- **update** Corrigidas as atualizações no aplicativo que falhavam no Windows e voltavam à versão antiga quando outro programa usa a pasta do plugin. Se a atualização para esta versão também falhar, instale-a manualmente uma vez (#910)
- **accounts** Corrigida a troca automática de conta que às vezes não ocorria quando a mensagem de cota esgotada não está em inglês
- **subagents** Corrigido o tamanho de contexto pequeno demais do Kimi K3, GLM-5.4, MiniMax M4 e Qwen4, que também podia compactar a conversa cedo demais (#912)
- **subagents** Corrigida a lista de modelos de subagentes de um plugin complementar que não carregava quando ele demora a iniciar (#909)

### v2.21.0-beta.33

**Novidades**
- **composer** Ao colar vários arquivos, todos são anexados, não apenas o primeiro. Acima de 5 anexos, os demais arquivos locais são inseridos como referências (PR #899)
- **composer** Pastas podem ser coladas na caixa de entrada e são inseridas como referências de pasta (PR #899)

**Correções**
- **quota** Corrigidas a data e a ordem incorretas do ciclo anterior no gráfico de histórico da cota após uma redefinição antecipada

### v2.21.0-beta.32

**Novidades**
- **plugins** Adicionado o Token Stats, que detalha o uso de tokens, à lista de plugins complementares (PR #895)
- **pricing** Custos muito pequenos aparecem como `< $0.0001` em vez de zero (PR #893)

**Correções**
- **overview** Corrigida uma área invisível, mas clicável, que ficava à direita após recolher a visão geral fixada com o atalho ou o botão (PR #889)
- **overview** Corrigida a troca constante de posição dos cartões ao usar um plugin complementar que também adiciona cartões à visão geral (PR #887)
- **quota** Corrigido o uso anterior a uma redefinição da cota que às vezes ainda era contado na semana atual (PR #898)
- **quota** Corrigida a estimativa da cota semanal que podia permanecer em `-` após o uso em outro dispositivo (#896)
- **wsl** Corrigido o desaparecimento repetido do contexto e da velocidade na janela do Windows quando outro computador se conecta ao WSL por SSH, ou quando a versão Linux do Antigravity é executada no WSL (#897)
- **files** O motivo é informado quando um arquivo do Office fora da pasta do projeto atual não pode ser pré-visualizado (#829)
- **perf** A visão geral rápida da barra de título não é mais atualizada enquanto a janela está oculta (PR #892)

### v2.21.0-beta.31

**Novidades**
- **subagents** O painel de subagentes mostra ao vivo o raciocínio, as respostas e as ações em andamento do Claude Code e do Codex (PR #875)
- **subagents** É possível enviar orientações a um subagente do Claude Code durante a execução. Para os que não aceitam, como o Codex, "Na fila" envia a mensagem quando a tarefa atual terminar (PR #877)
- **providers** Provedores Magpie importados com um clique mantêm a lista de modelos sincronizada, e provedores locais já configurados podem ser atualizados com um clique. Os que têm modelos escolhidos manualmente não são alterados automaticamente (#867, PR #868)

**Correções**
- **subagents** Correção dos subagentes concluídos que continuavam esperando, ou esgotavam o tempo e perdiam o resultado, porque um programa iniciado por eles ainda estava em execução
- **sidebar** Correção da alteração do número de conversas por projeto na barra lateral, que não tinha efeito no Antigravity 2.43 e posteriores (PR #880)
- **subagents** Correção do texto não enviado que aparecia em outra sessão ao alternar entre sessões de subagentes (PR #875)

### v2.21.0-beta.30

**Novidades**
- **subagents** Os detalhes do contexto indicam quando a compactação automática começa e quantas vezes o contexto foi compactado (PR #873)
- **subagents** Um subagente de provedor personalizado que repete a mesma ação sem mudança no resultado recebe primeiro um aviso e para se nada mudar
- **subagents** Nova configuração "Limite de tempo por etapa", que para um subagente de provedor personalizado quando uma etapa demora demais; sem limite por padrão

**Correções**
- **startup** Inicialização do plugin mais curta e menos casos de recursos não carregados em computadores mais lentos (#858, PR #883)
- **sidebar** Correção de toda a interface falhar com erro ao usar um plugin complementar que também altera a barra lateral (#872, PR #878)
- **subagents** Correção dos modelos do Claude Code com contexto de 1M exibidos como 200k (PR #873)
- **subagents** Correção dos subagentes de plugins complementares que não mostravam uma pergunta aguardando resposta e usavam um tempo de espera incorreto (PR #873)
- **quota** Correção das estimativas de cota que ainda podiam ficar muito altas após o início de um novo ciclo ou a restauração da cota no meio do ciclo (#885)
- **updates** Correção do download de atualizações por proxy em algumas versões do Node.js. Se a atualização para esta versão ainda falhar, desative o proxy e tente novamente, ou instale manualmente (#886)
- **proxy** Correção da conexão por proxy com endereços HTTPS informados como endereço IP (#874, PR #876)
- **subagents** Correção dos subagentes do Codex que exibiam o uso total de uma execução como uso do contexto, podendo mostrar 100% por engano (#871)

### v2.21.0-beta.29

**Novidades**
- **language** Quando o Antigravity já usa o mesmo idioma, a tradução oficial é mantida e o plugin só completa o texto que falta (#859)
- **subagents** É possível definir o tamanho do contexto de cada modelo de provedor personalizado usado pelos subagentes externos
- **files** Segure Option / Alt e clique em um arquivo para abri-lo com o aplicativo padrão (PR #869)
- **mods** A página de plugins complementares pode verificar atualizações dos plugins selecionados instalados. Novas versões são apenas avisadas, nunca instaladas automaticamente (#856, PR #866)
- **remote-control** Novo botão para o uso de conversas em outros dispositivos, que pode ser desativado se elas carregarem devagar; ativado por padrão (#845)

**Correções**
- **quota** Correção das estimativas de cota muito altas ou exibidas como `-` depois que a cota é restaurada no meio do ciclo, como na redefinição de Natal (#862, #865)
- **quota** Correção das estimativas altas demais quando a cota é descontada com alguns minutos de atraso e era confundida com uso em outro dispositivo (#857)
- **compatibility** Correção do plugin que não aparecia e informava uma incompatibilidade falsa ao iniciar em computadores mais lentos (#858)
- **fonts** Correção de um possível travamento ao arrastar a barra de rolagem da lista de fontes (#838)
- **remote-control** Redução dos travamentos ao carregar mensagens antigas em conversas de outros dispositivos (#845)
- **progress** Correção da lista de tarefas antiga e inacabada que continuava visível após o fim das respostas seguintes (#864)
- **sync** Redução do tráfego da pasta de sincronização; históricos grandes são sincronizados com menos frequência (#850)

### v2.21.0-beta.28

**Novidades**
- **quota** A curva de consumo semanal agora mantém a semana inteira, mostra escala e datas e exibe a cota restante de cada ponto ao passar o cursor (#854, PR #855)

**Correções**
- **fonts** Correção do travamento do aplicativo ao abrir a lista de fontes quando há muitas fontes instaladas (#838, PR #848)
- **remote-control** Correção das conversas de outros dispositivos que ficavam carregando e das mensagens antigas que muitas vezes não carregavam (#845, PR #849)

### v2.21.0-beta.27

**Novidades**
- **sidebar** Novo seletor de dispositivos na barra lateral para filtrar por dispositivo projetos, conversas e chats fixados e em andamento; desativado por padrão (#805, PR #846)
- **quota** Os registros locais de cota offline podem ser removidos um a um. Apenas o registro local é excluído, e ele reaparece ao entrar novamente nessa conta (#842)
- **subagents** Nova opção “Sempre usar a permissão acima”, que mantém os subagentes na permissão escolhida nas configurações sem que o chat principal possa reduzi-la; desativada por padrão (#836)

### v2.21.0-beta.26

**Correções**
- **accounts** Corrige a troca automática de conta que não era acionada quando a cota acabava, mas um pequeno saldo ainda era exibido. Agora são encontradas contas candidatas para Orchestrator (Neon / Carbon) e modelos de provedores personalizados, e contas sem o modelo atual são ignoradas (#833)
- **auto-allow** Corrige a permissão automática de solicitações que não funcionava quando o Antigravity usa a própria interface em outro idioma que não o inglês (#840)
- **providers** Corrige a rejeição de solicitações ao CommandCode por falta do identificador de sessão (#839)
- **updates** Adia as atualizações automáticas enquanto houver subagentes externos em execução, para não interromper o trabalho deles (PR #844)
- **install** Corrige falhas de instalação e atualização quando `.gemini` está em uma unidade exFAT (#843)
- **git** Corrige branches com o mesmo nome de uma tag, que apareciam de forma errada na lista da caixa de entrada e não podiam ser selecionados (PR #834)

### v2.21.0-beta.25

**Correções**
- **prompt-enhance** O aprimoramento de prompts não remove mais referências `@arquivo` nem comandos de barra. Perguntas continuam sendo perguntas e não viram pedidos de alteração de código
- **overview** Correção do painel de visão geral que sumia ao mover a janela entre telas com escalas diferentes (PR #832)
- **proxy** Correção de proxies somente com senha, que perdiam a senha e não conectavam após reiniciar pelo aplicativo (PR #827)
- **subagents** Correção da reativação da conversa original quando outra conversa já havia assumido a espera por um subagente externo (#828)
- **drafts** Correção de um aviso falso de envio não confirmado após enviar mensagens com listas, títulos ou citações (PR #831)

### v2.21.0-beta.24

**Novidades**
- **intent** Previsão de intenção no campo de perguntas paralelas (`/btw`). Segue a opção de previsão de intenção existente, e `Tab` aceita a sugestão (#793, PR #811)
- **docs** Adição de um guia em árabe (#566, PR #809)

**Correções**
- **translate** Correção da retradução completa dos blocos de raciocínio após o término. Os parágrafos já traduzidos são mantidos e apenas os que faltam são traduzidos (#822)
- **remote-control** Correção da ausência de contexto, velocidade e uso em conversas longas do Remote Control. Em conversas extremamente longas, eles ainda podem não aparecer (PR #810)
- **quota** Correção da interferência entre registros de cota semanal de contas diferentes quando o modo de várias contas está desativado e o e-mail da conta não está disponível (#814)

### v2.21.0-beta.23

**Correções**
- **compat** Adaptação à nova estrutura de linhas de configuração do Antigravity 2.43.0, corrigindo o bloqueio de compatibilidade que impedia o carregamento do plugin após a atualização (#817, #819, PR #812)
- **i18n** Suporte à interface multilíngue oficial do Antigravity 2.42+ / 2.43.0 para estilos de grupos na barra lateral, menu de contexto, cópia apenas da resposta final, detecção de estado em tempo real e rótulos de duração em turco (PR #821)
- **subagents** Correção da validação de caminhos relativos de imagens no macOS quando o workspace está dentro de um diretório com link simbólico

### v2.21.0-beta.22

**Novidades**
- **subagents** Suporte a anexos de imagem nos motores de subagentes externos (Native Codex, Claude Code, provedores de IA personalizados com visão e adaptadores complementares compatíveis), com detecção automática de suporte visual e mensagens claras para modelos apenas texto
- **subagents** Adicionados seleção de imagens, colagem de capturas de tela e envio por arrastar e soltar no painel lateral e em tela cheia dos subagentes (até 4 imagens de 5 MB cada), com miniaturas nas mensagens enviadas e visualização ampliada ao clicar

### v2.21.0-beta.21

**Correções**
- **overview** Mantém estável a janela semanal ativa durante a atualização de cota para evitar que a página Visão geral pisque entre o uso de hoje e o da semana inteira
- **quota** Repara automaticamente registros de cota semanal fixados no meio do ciclo por saltos breves anteriores a 100%, restaurando os totais da semana inteira sem perder o histórico de consumo

### v2.21.0-beta.20

**Novidades**
- **cloud-sync** Adicionado backend de armazenamento de objetos compatível com S3 (Cloudflare R2, AWS S3, MinIO, Backblaze B2) na sincronização em nuvem, alternável entre WebDAV e S3 nas Configurações com credenciais no cofre do sistema (#383, PR #787, PR #788)
- **providers** Suporte a cabeçalhos HTTP personalizados por provedor de IA (`Name: value` por linha ou objeto JSON) em listagem de modelos, teste de conexão, tradução, previsão de entrada, melhoria de prompts e subagentes externos, com remoção entre origens e ocultação em erros (PR #798)
- **plugins** Adicionados Project Style (gradientes, ícones e selos por projeto, PR #791) e Command Hang Guard (limita o tempo de notificação de comandos em segundo plano, PR #808) ao diretório de extensões da comunidade

**Correções**
- **settings** Idioma de destino unificado no topo da seção Tradução junto ao mecanismo de tradução, removendo seletores duplicados e ocultando o painel vazio de títulos fora do modo IA (#807)
- **quota** Corrigido o cálculo do início do ciclo semanal de cota após leves oscilações de reinício, saltos breves a 100% ou períodos ociosos após o reinício
- **sidebar** Suprimidos estados de execução residuais de conversas encerradas e subagentes parados para evitar animações e selos presos na barra lateral (PR #792)
- **sidebar** Reaplicação automática do limite de conversas visíveis por projeto quando a barra lateral monta após a inicialização (#800, PR #804)
- **drafts** Menus de comandos de barra e comandos de barra simples ignorados no rastreamento temporário de envio, evitando alertas falsos de não enviado (#797, PR #803)
- **providers** Aumentado o limite da chave de API de provedores personalizados de 512 para 8192 caracteres, com aviso ao ignorar registros inválidos (#801, PR #802)
- **intent** Aumentado o orçamento de tokens de saída para modelos de raciocínio Gemini na previsão de entrada, evitando sugestões vazias (#795, PR #796)
- **companion** Atualização automática das cotas de adaptadores complementares ao alterar configurações, retornar o foco à janela ou concluir um worker (PR #790)
- **macos** Detecção de pacotes Antigravity.app renomeados ou reempacotados pelo identificador do aplicativo em vez de apenas pelo nome do arquivo (PR #786)

### v2.21.0-beta.19

**Correções**
- **codex** Corrigida a exibição de `(+0 -0)` nas edições de arquivos do subagente Codex recuperando a contagem real de linhas e o diff dos registros locais da sessão, exibindo o tipo de operação quando a contagem não estiver disponível

### v2.21.0-beta.18

**Novidades**
- **remote-control** Telemetria em tempo real para conversas Remote Control (`rc~`) em janela única sem configurar SSH: anel de contexto, velocidade, TTFT, detalhes de turno, progresso e estatísticas de subagentes (#777)
- **subagents** Exibir subagentes externos ativos ou aguardando resposta na barra superior de linha única do campo de entrada, com clique direto para a saída ao vivo e integração ao feixe luminoso (#772, #778)
- **context** Adicionada a opção 400K na configuração Alvo de contexto e no seletor por conversa (#780)

**Correções**
- **remote-control** Corrigido o comportamento do feixe lateral, feixe do campo de entrada, prévia ao passar o cursor, pré-carregamento, ramificação e rascunhos em IDs Remote Control (`rc~`) com til (PR #776)
- **sidebar** Otimizado o custo de renderização e o cache de estado do feixe lateral e do grupo de monitoramento para reduzir significativamente o uso de CPU e GPU (#785)
- **install** Permitir instalação e atualização no Windows quando o perfil do usuário é uma junção de diretório apontando para uma pasta real não ASCII (#779)
- **wsl** Corrigida a detecção da porta de depuração no WSL2 quando o nome de usuário do Windows contém caracteres não ASCII (PR #781)
- **i18n** Corrigidas as traduções estáticas de "Message from parent agent" em todos os 13 idiomas (#784)

### v2.21.0-beta.17

**Novidades**
- **subagents** Adicionadas opções (desativadas por padrão) para liberar todos os modelos ativos do seletor da conta para subagentes nativos e fluxos de trabalho e personalizar os níveis `flash_lite`, `flash` e `pro` usando sua cota integrada

**Correções**
- **models** Unificados os nomes antigos "Gemini 4 X" e atuais "Gemini X" em um único modelo no Resumo, Solicitações, Preços e filtros (#771, PR #775)

### v2.21.0-beta.16

**Novidades**
- **layout** Centraliza automaticamente a conversa e o campo de entrada na largura restante quando o painel Resumo à direita abre em janelas largas (ativado por padrão, ajustável nas Configurações) (PR #760)
- **sidebar** Adicionada opção de diálogo de confirmação antes de arquivar conversas ou projetos (desativada por padrão, com foco inicial em Cancelar) (PR #768)
- **motion** Liberada a configuração de limite de FPS das animações no Windows e Linux (padrão 0 segue a taxa de atualização da tela) (PR #766)
- **plugins** Adicionado Delete Guard (proteção em duas camadas contra exclusão acidental no modo Turbo, atualmente Windows x64) ao diretório de extensões da comunidade (PR #773)

**Correções**
- **pricing** Aprimorada a leitura da página de preços do Google AI Studio filtrando modelos fora de chat e removendo preços de armazenamento em linha (PR #765)
- **webdav** Corrigido o salvamento de senhas WebDAV no WSL para usar corretamente o Gerenciador de Credenciais do Windows (#767, PR #769)

### v2.21.0-beta.15

**Correções**
- **pricing** Suporte a nomes de exibição Gemini sem "4" do Antigravity 2.42.0 e preço-base oficial integrado para Gemini Helium mais o multiplicador de cota 3x do Carbon, corrigindo custos vazios e cálculos de cota travados (#763, PR #762)
- **routing** Reconhecimento dos nomes Gemini sem "4" junto aos modelos de resposta correspondentes sem falsos alertas de família cruzada (#761, PR #762)
- **accounts** Aplicação da mesma correspondência às travas de contas gratuitas e verificação de modelos suportados (PR #762)
- **hooks** Desativação automática do hook de despertar quando os subagentes externos estão desativados, evitando abrir processos Node extras em chamadas MCP comuns (#757)
- **i18n** Compatibilidade com os rótulos oficiais multilíngues de tempo de trabalho e ocultação do subtítulo do computador local na barra lateral do Antigravity 2.42.0

### v2.21.0-beta.14

**Novidades**
- **sidebar** Selos de status para subagentes externos em segundo plano ou aguardando resposta nas linhas da barra lateral, no grupo Em andamento e nos cartões ao passar o mouse (#627, PR #746)
- **sidebar** Opção (desativada por padrão) para ocultar o sufixo "This computer" nos projetos e conversas locais da barra lateral esquerda (PR #755)
- **quota** Painel lateral de cota somente leitura independente (sem ativar troca de contas), desbloqueio de seletores de modelo vazios e detecção em um clique de provedores de IA locais (PR #738)
- **webdav** Sincronização de histórico de uso e ciclos de cota via WebDAV, sincronização automática ao iniciar ou diariamente, limite de retenção de snapshots e confirmação de exclusão em duas etapas (PR #719)
- **subagents** Extensão opcional de adaptadores parceiros com direção ao vivo, perguntas bidirecionais, limpeza de sessões externas e pílulas de cota no Resumo; agrupamento de pensamentos contínuos e blocos recolhíveis na gaveta (PR #718, PR #742, PR #749)
- **ai** Previsão de intenção com filtragem de múltiplos candidatos e deduplicação de atualizações (PR #745)
- **i18n** Tradução em 13 idiomas dos novos textos do Antigravity 2.42.0 e dos controles de revisão de comandos (#739, #748, PR #750)
- **plugins** Inclusão do Auto Skill no diretório comunitário e substituição do Pi descontinuado pelo Agent Direct (PR #727, PR #744)

**Correções**
- **linux** Suporte à renomeação do executável e atalho no Linux para `antigravity-app` no Antigravity 2.42.0 (#747, PR #754)
- **pricing** Suporte ao novo formato de tabela oficial de preços do Google AI Studio (#715, PR #717)
- **ssh** Evita anexar a depuração de desktop no modo SSH remoto e impede alertas falsos de atualização em andamento ao salvar configurações (PR #753)
- **subagents** Correção de travamentos e resultados antigos em falhas de inicialização, corridas de despertar, caches substituídos, linhas muito longas e travas worktree obsoletas (#721, #722, #723, #726, PR #729, PR #731, PR #732, PR #733, PR #756)
- **ai** Aumento do limite de saída do aprimorador de prompts e rejeição de respostas em fluxo truncadas para proteger o cache de tradução (#725, PR #720, PR #735)
- **proxy** Mantém o tratamento de erros após o handshake seguro, reverifica cancelamentos e valida tamanhos de autenticação SOCKS5 (#724, PR #734)
- **preview** Correção de falha na pré-visualização Office quando atributos contêm `>` sem escape (PR #730)
- **wsl** Correção da leitura de montagens WSL quando não há delimitador após a raiz da unidade (PR #737)
- **update** Correção da comparação de versões para não aceitar strings inválidas (PR #736)

### v2.21.0-beta.13

**Novos recursos**
- **ai** Expandir a extração de contexto da conversa para previsão de intenção e melhoria de prompts, com número de turnos, limite de caracteres e atividade de ferramentas configuráveis (PR #714)
- **sidebar** Adicionar opção (desativada por padrão) para exibir o nome do projeto no subtítulo de conversas fixadas (PR #712)
- **i18n** Aumentar o limite do dicionário de tradução personalizado para 5000 entradas e registrar aviso quando houver truncamento (#708, PR #711)
- **plugins** Adicionar Chat Images (mural de imagens e arquivos da conversa com visualização e salto para a mensagem) ao diretório de extensões da comunidade (PR #703)

**Correções**
- **compat** Exibir um cartão de aviso flutuante no canto inferior direito da janela principal quando uma atualização quebrar a compatibilidade, com verificação, instalação em um clique e diagnóstico recolhível (#704, PR #710)
- **update** Delegar a recuperação de falhas do serviço gerenciado pelo host para um processo separado com espera progressiva e limite de tentativas, evitando reinícios repetidos ou estados antigos de reversão (#693, PR #695)
- **windows** Suportar elevação de administrador sob demanda ao reiniciar um cliente Antigravity em execução elevada (#706, PR #707)
- **native** Usar sempre leitura em partes quando a leitura local de recursos falhar, expor a acessibilidade da porta de depuração no diagnóstico e ignorar proxies de ambiente vazados em chamadas locais (#649)
- **accounts** Recorrer à leitura de bytes brutos no chaveiro do Linux quando a decodificação UTF-8 falhar ao ler credenciais (#701, PR #705)
- **accounts** Informar os grupos de cota da conta ao verificar suporte a modelos para evitar erros de elegibilidade entre grupos (PR #700)
- **ui** Detectar painéis de extensões complementares na barra auxiliar direita e excluí-los da alternância entre abas vizinhas para evitar sobreposição (#691, PR #696)
- **composer** Permitir anexar automaticamente texto colado de até 1 MB como arquivo `.txt` em janelas SSH remotas (#713, PR #716)
- **proxy** Suportar padrões com múltiplos curingas `*.` e domínios com ponto inicial nas regras de exceção de proxy (PR #699)
- **plugins** Separar o uso de contexto do último turno do total acumulado da sessão para extensões complementares (#697, PR #698)

### v2.21.0-beta.12

**Novos recursos**
- **ssh** Suporte completo para implantar e executar subagentes externos em servidores SSH remotos com confirmação explícita, permissão padrão somente leitura, sincronização e remoção com um clique (PR #644)
- **ssh** Adiciona opção local de caminho do cliente SSH exibida apenas em ambientes SSH e WSL, mantendo a detecção automática por padrão e fora da sincronização entre dispositivos (#672, PR #688)
- **plugins** Adiciona o Overview Memo (bloco de notas local no painel de Visão geral) ao diretório de extensões da comunidade (PR #643)

**Correções**
- **update** Permite que o processo em segundo plano verifique e instale automaticamente atualizações compatíveis da mesma versão principal quando um upgrade do cliente quebra a interface, com espera contra limite de taxa e proteção persistente contra loops de reversão (PR #667)
- **accounts** Suporta importação e exportação do formato unificado de credenciais do Antigravity 2.40+ e permite adotar explicitamente a conta ativa do sistema após uma troca feita por ferramenta externa (#668, PR #669)
- **accounts** Sincroniza a conta Antigravity selecionada no Orca após trocar de conta para evitar que a inicialização do Orca restaure credenciais antigas (#675, PR #676)
- **ssh** Carrega recursos de interface em blocos nas janelas SSH e WSL2 preservando o erro inicial, corrigindo falhas de montagem por limite de tamanho (#672, PR #686)
- **sidebar** Corrige alterações no limite padrão de conversas por projeto que não surtiam efeito e falhas ao localizar a barra lateral traduzida, recolhendo grupos expandidos ao mudar o limite (#671, PR #674)
- **composer** Tenta ler novamente transcrições atrasadas ao concluir um turno para acionar a previsão de intenção sem bloquear o foco nem prever sobre turnos antigos (#677, PR #687)
- **subagents** Restaura a tentativa alternativa do campo de tokens OpenAI, preserva erros de limite e autenticação em requisições com imagem e corrige a resolução de proxy do Claude (#680, PR #683)
- **translation** Cancela imediatamente as demais tarefas paralelas quando uma tradução de resumo IA em lote falha e contabiliza corretamente todas as letras Unicode em títulos (#681, PR #684)
- **sync** Corrige filtragem de diretórios extras na sincronização, reinício indevido do tempo de espera, corrida no encerramento e limpeza de pastas não vazias em atualizações no Windows (#682, PR #685)
- **windows** Inclui área de trabalho redirecionada, pastas públicas e de inicialização na busca de atalhos do Windows, removendo na restauração apenas parâmetros adicionados pelo Powertools (#547, PR #690)
- **perf** Reaproveita o resultado inalterado do painel de uso ao expirar o cache, evitando reconstruções em cascata (#679)
- **perf** Libera rótulos de tempo desconectados, reduz o alcance das varreduras do menu de prompts e do recolhimento automático e lê os dois turnos mais recentes de trás para frente na previsão (#678)

### v2.21.0-beta.11

**Novos recursos**
- **ui** Exibe estatísticas por turno (modelo, tokens, taxa de cache e custo estimado) no rodapé das respostas em conversas secundárias (#657, PR #628)

**Correções**
- **perf** Armazena os caches de uso e eventos de forma incremental em banco de dados local em vez de reescrever arquivos inteiros a cada nova requisição, com migração automática e backup dos arquivos antigos (#658, PR #659)
- **accounts** Oferece suporte ao formato unificado de credenciais do Antigravity 2.40+ em ambientes locais, SSH e WSL2 (PR #655)
- **accounts** Detecta trocas locais de conta sem depender de consultas de cota, evitando mistura de estatísticas entre contas (#632, PR #633)
- **ui** Deixa de abrir automaticamente a sobreposição de Visão geral sobre o chat ao alternar conversas em janelas estreitas ou divididas (#654, PR #664)
- **ui** Mantém estáveis a altura das linhas e o estilo do grupo de conversas em execução e não lidas na barra lateral ao rolar listas longas (PR #630)
- **composer** Reaproveita a previsão de intenção já pronta ao clicar novamente no campo de entrada em vez de recalculá-la (#652)
- **subagents** Preserva o tamanho real do contexto ao retomar sessões longas de subagentes externos para evitar compactações desnecessárias e acelera grandes compactações com resumo paralelo limitado (#634)
- **subagents** Mantém o aviso ao atingir o limite de etapas em subagentes externos e exibe a duração da execução atual ao retomar em vez do tempo acumulado da sessão (#635, PR #639)
- **update** Melhora a atualização interna no Windows preservando o ambiente de reserva, respeitando variáveis de proxy e ampliando tempos limite de download em redes lentas (#626, PR #631)
- **windows** Corrige falhas nos ganchos de ativação em segundo plano no Windows e repara ganchos antigos automaticamente ao iniciar (PR #629)
- **wsl** Abre o diretório correspondente no Explorador de Arquivos do Windows ao revelar pastas a partir do WSL (#650)
- **ssh** Estende o tempo limite para atualizar estatísticas remotas via SSH e combina requisições simultâneas duplicadas para reduzir erros falsos (#636)
- **macos** Evita tratar janelas locais do macOS como sessões SSH remotas quando variáveis SSH do terminal são herdadas (PR #663)
- **i18n** Refina rótulos em chinês e inglês para diferenciar ações de worktree e conversa, e corrige traduções de reserva e formas no plural (PR #641, PR #642)

### v2.21.0-beta.10

**Correções**
- **native** Compatibilidade com Antigravity 2.41.0 e 2.41.1, corrigindo falhas nas dicas flutuantes e na lista de conversas da barra lateral que impediam a interface do plugin de carregar (#648, #660, PR #651, PR #653)
- **stability** Interrompe a reinjeção repetida do script de interface após um erro de compatibilidade, evitando crescimento contínuo de memória e travamentos do cliente (#661, PR #662)

### v2.21.0-beta.9

**Novos recursos**
- **quota** Adiciona um gráfico de barras recolhível de histórico de cota na página Contas e cota, exibindo a estimativa do ciclo anterior quando recolhido e comparações semanais ou de 5 horas em custo e tokens quando expandido (#620)

**Correções**
- **macos** Preserva os argumentos de depuração e proxy ao reiniciar automaticamente ou trocar de conta no macOS para evitar reinicializações repetidas (#623)
- **perf** Pausa a animação luminosa do campo de entrada quando a aba está oculta, fora da tela ou sem foco e respeita o limite de quadros por segundo para reduzir o uso de GPU (#625)

### v2.21.0-beta.8

**Novos recursos**
- **usage** Descobre automaticamente sessões do Antigravity hospedadas pelo Kettu e atribui o uso por conta (#612)
- **update** Permite atualizar o plugin por variável de ambiente quando `~/.gemini` é um repositório Git de dotfiles (#607, #616)

**Correções**
- **ui** Evita que tis simples nas respostas (como faixas numéricas) apareçam riscados, mantendo o tachado padrão com til duplo (#618)
- **perf** Evita reescritas completas repetidas do cache de uso e das amostras de cota durante a inatividade (#617)
- **usage** Agrupa vários diretórios de sessão do Orca mais recente em uma única fonte e atribui o histórico de sessões às suas contas (#608, #609)
- **composer** Converte arquivos locais de texto, código e log colados em referências de caminho como no arrastar e soltar nativo (#597)
- **drafts** Flexibiliza a confirmação de envio e evita preencher novamente mensagens já enviadas, reduzindo avisos falsos e rascunhos duplicados (#606)
- **translation** Isola o texto original na tradução do raciocínio e descarta saídas desviadas para evitar poluir o cache (#604, #610)
- **subagents** Permite escolher o nível de raciocínio persistent no GPT-6.3 Astra e o reconhece na detecção leve automática (#605, #613)
- **i18n** Aplica o dicionário personalizado (`custom-i18n.json`) às saudações e sugestões da tela inicial (#614)
- **windows** Corrige a detecção de processos quando o nome de usuário do Windows contém caracteres não ASCII ou parênteses (#606, #615)
- **privacy** Mascara cabeçalhos de autenticação Basic e chaves secretas de acesso (#570, #571)

### v2.21.0-beta.7

**Novos recursos**
- **translation** Escolha Google, Microsoft ou um modelo de IA personalizado. Apenas a tradução gratuita automática alterna entre Google e Microsoft (#444)
- **subagents** Desative a pesquisa integrada na web para cada provedor personalizado (#595)
- **plugins** Adicionado o complemento Pi CLI à lista da comunidade (#493)

**Correções**
- **accounts** Contas e notas são preservadas se a lista de contas não puder ser lida (#581, #600)
- **native** Corrigidas reconexões contínuas em janelas abertas por muito tempo (#572)
- **macOS / Linux** Corrigidas falhas de ativação em segundo plano e janelas inesperadas após atualizações no macOS e Linux (#584)
- **update** Desativar as verificações cancela instalações automáticas pendentes. As preferências são sincronizadas entre janelas e há menos avisos falsos de falha (#582)
- **composer** A edição de mensagens anteriores mantém referências a arquivos e quebras de linha sem sobrescrever rascunhos se o reenvio falhar (#579)
- **progress** Ferramentas paralelas em execução continuam visíveis e os erros e tarefas do turno anterior são removidos (#576)
- **usage** Incluídas sessões das novas versões do Orca e corrigidos nomes de modelos e detalhes de uso anteriores (#583, #598, #599)
- **translation** Traduções pendentes não voltam a preencher o cache depois da limpeza (#578)
- **ui** Os números do rodapé ficam estáveis, a barra lateral segue a cor do tema e as estatísticas usam o tamanho de texto do menu nativo (#569, #596, #601)
- **drafts** Rascunhos antigos não substituem os novos nem reaparecem após a exclusão. Textos longos mantêm a última cópia salva e permitem recuperação manual quando o envio é incerto (#580)
- **prompts** Proteção de bibliotecas de prompts ilegíveis, prevenção de confirmações acidentais ao digitar e exibição da contagem real de importações (#577)

### v2.21.0-beta.6

**Correções**
- **native** Compatibilidade com o Antigravity 2.40.0. Depois de atualizar, a interface do plugin volta a aparecer em vez de ficar esperando a janela do Antigravity (#573, PR #591)

### v2.21.0-beta.5

**Novos recursos**
- **accounts** Ao adicionar uma conta, se o navegador não concluir o login sozinho, cole o link de retorno localhost da barra de endereço para continuar
- **accounts** Exporte as contas deste computador para um arquivo e importe-as em outro, escolhendo quais contas incluir nos dois sentidos. As contas importadas são verificadas na primeira troca e, se forem inválidas, a conta anterior é restaurada (Windows)
- **accounts** O diálogo de adicionar conta foi redesenhado e agora mostra as contas encontradas no arquivo escolhido
- **subagents** Envie instruções extras a um subagente externo em execução sem pará-lo, e os subagentes podem perguntar à conversa principal quando precisarem de uma decisão (PR #555)
- **ui** Novo botão para reiniciar o Antigravity no painel rápido e na página completa (PR #558)
- **plugins** Agent Team e Follow-up Suggestion Cards foram adicionados à lista de plugins da comunidade (PR #557, PR #563)

**Correções**
- **composer** Mensagens já enviadas não voltam mais para o campo de entrada quando você retorna a uma conversa (#516, #564, #565, PR #550)
- **codex** O Codex da Microsoft Store não aparece mais como não instalado quando a detecção demora demais (#568)
- **update** As atualizações pelo app não falham mais sempre com o aviso de que já há uma atualização em andamento (#475)
- **accounts** A confirmação ao ativar a troca entre várias contas agora informa que alternar contas para contornar os limites de uso pode violar os Termos de Serviço do Google (#567)
- **macos** As chamadas de ferramentas MCP não são mais todas bloqueadas após instalar no macOS (#554, PR #562)
- **ui** O botão do modo de voz não continua mais visível quando a opção para ocultá-lo está ativada (#559, PR #560)
- **subagents** Removida a borda azul quadrada ao focar o campo de entrada da barra lateral de subagentes (#553)
- **launcher** O aviso de inicialização agora mostra o motivo real, que o Powertools não foi carregado com o Antigravity desta vez, em vez de falar em atualização (#547)
- **ssh** No SSH, um Node remoto com suporte às estatísticas é preferido e, se for antigo demais, as estatísticas da sessão pedem Node.js 22.13 ou mais recente (#539)
- **outline** Os pontos de navegação da Visão geral e da barra lateral não ficam mais fora do lugar em conversas com edições inline ou reversões (#561)
- **quota** A estimativa de 100% da cota semanal não sai mais baixa demais quando há muitas amostras (#548)
- **subagents** Subagentes externos limitam as novas tentativas em compactação de contexto e chamadas de ferramenta malformadas, e a conversa principal continua sendo avisada se o host MCP fechar inesperadamente (PR #543, PR #556)

### v2.21.0-beta.4

**Novos recursos**
- **composer** Com a previsão de intenção ativada, cada conversa em primeiro ou segundo plano gera e guarda uma sugestão ao terminar uma resposta, exibida ao voltar sem precisar clicar (#536)

**Correções**
- **subagents** Corrigida a falta de aviso na conversa principal quando a primeira tentativa falha após um subagente externo terminar; o erro real é mantido (#540)
- **sidebar** O nome do projeto não se repete mais nos títulos com data de criação quando o Antigravity 2.39 agrupa por projeto (#537)
- **edit** Enter e Esc voltam a funcionar ao editar mensagens no lugar, e a caixa de entrada não fica mais presa em uma mensagem antiga (PR #538)

### v2.21.0-beta.3

**Novos recursos**
- **usage** As solicitações das sessões do Antigravity Cloud que você abre entram nas estatísticas de uso com a origem Cloud, podem ser filtradas e contam na estimativa de cota da conta atual (#517)
- **pricing** Edite o preço ou o multiplicador de cada modelo na página de preços; as edições continuam após buscar os preços de novo e reiniciar, e podem ser restauradas por linha. O Carbon usa por padrão 3 vezes o preço oficial da API para estimar a cota (#520, PR #529)
- **ui** Nova configuração de fonte para código; em branco, segue a fonte da interface (PR #519)
- **files** Atalho opcional de tecla modificadora + clique para mostrar arquivos na pasta a partir dos links do chat e da árvore de arquivos, desativado por padrão (PR #526)
- **composer** Clique na indicação `[Tab]` das previsões da caixa de entrada para inserir a sugestão (PR #535)
- **composer** Os rascunhos da caixa de entrada são salvos continuamente, então o texto não enviado sobrevive a reinícios, atualizações e falhas (#516)
- **providers** As solicitações ao OpenCode Go como provedor personalizado ficam na mesma sessão automaticamente, sem configuração extra (#527)
- **plugins** O plugin complementar NOOA Context foi adicionado ao diretório selecionado (PR #532)

**Correções**
- **settings** As configurações salvas não voltam mais ao padrão quando o arquivo de configurações não pode ser lido na inicialização (#534)
- **stats** A velocidade média não aparece mais maior que a velocidade máxima (#534)
- **translate** A tradução por IA personalizada não responde mais a resumos de etapas e comandos como se fossem instruções, não registra mais traduções vazias do raciocínio como bem-sucedidas e também traduz blocos de raciocínio carregados depois (#523, #524, #525)
- **ui** Corrigidas as dicas desalinhadas dos pontos do sumário quando o sumário da conversa fica sempre visível (#530, PR #533)
- **wsl** Corrigido o aviso repetido de reinício no WSL2 quando appendWindowsPath está como false (#518)

### v2.21.0-beta.2

**Novos recursos**
- **sidebar** Ordenação natural dos projetos da barra lateral por nome (prefixos numéricos em ordem numérica e projetos de plugins sempre no final), com alternância crescente/decrescente em um clique no menu da barra lateral e nas configurações, e posicionamento automático ao criar ou renomear projetos (#490)
- **subagents** Isolamento opcional em Git worktree com ferramentas de diff, mesclagem e limpeza para que subagentes externos editem código em paralelo sem sobrescrever a cópia principal (#465, PR #498)
- **subagents** Suporte a imagens locais e diretórios locais de habilidades somente leitura em workers Direct-API, além de uma ferramenta para interromper workers em execução sob demanda (PR #501, PR #509, PR #510)
- **ui** Prévia ao vivo da borda luminosa de atividade nas configurações com atualização imediata de paleta, velocidade e espessura (PR #489)
- **quota** Detecção automática do e-mail da conta externa Orca, chave individual de atribuição de cota por fonte externa e ajuste de ciclos redefinidos em 100% (PR #503)

**Correções**
- **perf** Encerra o loop de alto uso de CPU em segundo plano ao ativar a tradução automática de novos títulos (#491, PR #506) e acelera o engate inicial e o arranque a frio no Antigravity 2.39 (PR #505)
- **subagents** Reconcilia workers presos em andamento após queda do host para permitir pará-los ou limpá-los (#496, #515, PR #504), remove o limite padrão de etapas em Direct-API com corte após falhas repetidas (#499), preserva limites de contexto e saída dos modelos carregados e eleva o limite padrão de saída da Anthropic para 16.384 (#512, #514)
- **progress** Corrige a contagem de tempo de ferramentas paralelas, o rastreamento ativo e os emblemas duplicados na visão geral (PR #513)
- **proxy** Aumenta o tempo limite do aperto de mão TLS do proxy e repete tentativas após quedas passageiras de conexão (PR #500)
- **i18n** Traduz o raciocínio e os resumos de etapas nas perguntas paralelas (`/btw`) (#508, PR #511) e conclui os rótulos pendentes em chinês tradicional na tela inicial (#497)
- **ui** Evita resíduos do anel do compositor, da fixação da visão geral e de alterações de título quando os controles de interface estão desativados (PR #502) e corrige a cópia de arquivos no macOS para caminhos com espaços ou caracteres não ASCII (#507)

### v2.21.0-beta.1

**Novos recursos**
- **prompts** O menu nativo `+` da campo de texto oferece “Inserir prompt”, com um painel compacto de duas colunas para buscar, agrupar, visualizar, adicionar, editar e excluir prompts no próprio painel e importar ou exportar em JSON. Também é possível clicar com o botão direito em qualquer texto selecionado para salvá-lo como prompt (com base no PR #460)
- **sidebar** O grupo de monitoramento da barra lateral pode exibir cada item em uma linha. O tom do título, o espaçamento e o comportamento ao expandir e recolher seguem a barra lateral nativa do Antigravity 2.39 (#480)
- **proxy** Uma opção do proxy independente permite que subagentes externos se conectem sem passar pelo proxy do plugin (#481)

**Correções**
- **quota** A estimativa de custo da cota semanal continua visível quando algumas solicitações não têm tarifa e volta a ser atualizada após atrasos no registro de uso. Foram adicionadas as tarifas públicas padrão do Gemini 3.5 / 3.7 Flash e retirada a opção da oferta de lançamento expirada
- **i18n** Os menus de contexto nativos do sistema no Antigravity 2.39 foram traduzidos para os 13 idiomas (PR #486). Foram corrigidos cliques sem resposta e rótulos em idiomas misturados no submenu de monitoramento da barra lateral (PR #484)
- **subagents** Alterações de permissão em perguntas de acompanhamento valem para a sessão ativa do subagente externo. A reativação automática nativa foi restaurada (#479). A janela de contexto de um milhão de tokens do DeepSeek V4 é reconhecida, e uma falha na compactação antecipada do contexto deixou de travar a sessão (PR #483)
- **ui** O indicador de carregamento da previsão de intenção aparece na campo de texto sem adicionar uma linha (#480)
- **update** Foi melhorada a recuperação após atualizações interrompidas e a verificação do estado do aplicativo (#477). Também foram melhoradas a recuperação após falhas na inicialização do Antigravity 2.39 e a proteção dos dados de cota em cache (#478). O aviso mostra o motivo quando a troca de conta falha (PR #482)
- **sidecar** As consultas em segundo plano são pausadas quando a janela está oculta. Se a porta estiver inacessível, o intervalo entre as tentativas aumenta (PR #485)

### v2.20.0

**Novidades**
- **stable** Consolida `v2.20.0-beta.1` a `beta.23` no canal Estável: compatibilidade e cotas do Antigravity 2.39.0, backend local Claude Code CLI com despertar automático nativo (#437), detecção externa de ACP com atribuição por conta, barra de branches Git, prévias offline de Office e HTML local, gerenciador CSS multi-tema, sincronização WebDAV, aprimorador de prompts, linha de ritmo semanal de 7 dias, comparação de variantes de roteamento, ocultação de privacidade (PR #433) e catálogo de extensões com Agent Commander ACP Bridge (PR #466)
- **i18n** Alternador independente para localizar a interface nativa do Antigravity e mantê-la em inglês quando desejado (#470, PR #471)
- **ui** Ajuste de espessura do feixe luminoso na borda do editor durante a execução (PR #445)
- **subagents** Resultados de subagentes externos agora incluem o uso de contexto em tempo real (PR #426)

**Correções**
- **perf** Reduz a sobrecarga de tradução durante respostas em streaming e pausa a observação em segundo plano quando a interface nativa está em inglês (#452)
- **update** Corrige falhas de atualização no Windows em caminhos de usuário não ASCII (#454, PR #456) e tenta novamente em bloqueios temporários de backup (#461)
- **subagents** Recuperação automática quando modelos de raciocínio atingem o limite de tamanho na compactação de contexto (#472, PR #473)
- **sidebar** Preserva a ordem do grupo em execução e corrige itens perdidos ao manter lidos (PR #450)
- **ui** Alinha o selo `[Tab]` e o botão de atualizar (PR #451), uniformiza a fonte de Modelo real e melhora a correspondência de Markdown na previsão de intenção (#458)
- **sidecar** Adiciona carimbos de data/hora aos registros de status (#453), evita alterar atalhos quando desativado e inclui aviso da FAQ na troca automática de conta (#444)
- **ssh** Aumenta o intervalo após falha de autenticação SSH para 5 minutos com orientação mais clara para chaves sem senha (#463)

</details>

<details>
<summary>Histórico Beta do v2.20.0 (v2.20.0-beta.1 - v2.20.0-beta.23)</summary>

- **v2.20.0-beta.22 - beta.23**: Compatibilidade e cotas do Antigravity 2.39.0, tela inicial em 13 idiomas (#443), opção de ocultar o botão de voz (#447) e tradução de novos chats fixados (#420, #449).
- **v2.20.0-beta.20 - beta.21**: Despertar nativo de subagentes (#437), bloqueio de modelo (#422), detecção unificada de ACP externo, privacidade de contas (PR #433), fallback de atualizações (#430) e melhorias de desempenho, explorador e reinício no macOS (#427, #432, #442).
- **v2.20.0-beta.16 - beta.19**: Limite de contexto por sessão (#417), protocolo de adaptadores (#406), uso do Orca ACP (PR #413), comparativo de variantes (#392, PR #402), atualização inline de sugestões (PR #404) e melhorias no atualizador Windows, proxy, barra lateral e SSH (#398, #399, #416, PR #418).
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
