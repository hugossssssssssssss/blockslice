# BlockSlice — Documento de Design

## 1. Intenção e Motivação

Hugo joga Minecraft e quer um **web app mobile instalável (PWA)** para deixar ao lado enquanto constrói no jogo. O fluxo central começa aqui no chat do Antigravity: Hugo manda uma ou mais imagens de uma construção do Minecraft, o assistente analisa e reconstrói a estrutura completa em blocos e publica direto no aplicativo. No celular, Hugo consulta a **lista de materiais** e **fatia a construção camada por camada (`Y = 1..N`)** para ir montando sem errar posição nem contagem.

Como reconstruir uma estrutura 3D a partir de fotos externas pode envolver suposições (verso oculto, leve diferença de madeira/pedra ou adaptação ao bioma), o app no celular inclui um **editor leve opcional** para corrigir blocos pontuais ou trocar materiais na construção inteira direto pelo celular.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos (v1)
- **PWA mobile offline-first** instalável no iOS Safari e Android Chrome, hospedado gratuitamente no **GitHub Pages** (`hugossssssssssssss/blockslice`).
- **Visualizador Híbrido (3D + Planta 2D):**
  - **3D interativo:** rotação, pinça de zoom, pan, corte por altura `Y`, modo **Acumulado** (`0..Y`), modo **Só camada (+ fantasma `Y-1` translúcido)** e atalho **Inteira** para admirar a build completa.
  - **Planta 2D de cima:** grade `X × Z` da camada ativa `Y`, réguas fixas de coordenadas (`1..W`, `1..D`), texturas pixel-art 16×16, fantasma opcional da camada `Y-1` abaixo e marcadores claros de direção/forma (setas em escadas, barra alta/baixa em lajes, eixo em troncos horizontais).
- **Catálogo Rico de Blocos com Formas Reais e Nomes Bilíngues:**
  - Formas reais do Minecraft: cubo inteiro, escadas (`facing` N/S/E/W + `half` normal/invertida), lajes (`bottom`/`top`/`double`), troncos/pilares rotacionados (`axis` x/y/z), cercas, portões de cerca, muros, vidraças (com auto-conexão a vizinhos), portas (2 blocos de altura), alçapões, lanternas/tochas, tapetes, camas e folhagens/plantas (`cross`).
  - Rótulos em **PT-BR como principal** + **Inglês (EN) discreto abaixo**, com busca nos dois idiomas.
  - **Texturas pixel-art 16×16 procedurais** geradas no próprio app (`NearestFilter`, faces topo/lateral/base distintas quando aplicável), sem depender de arquivos proprietários da Mojang.
- **Materiais & Progresso Práticos:**
  - Quantidades em **packs de 64** (`2×64 + 14`, exibindo o total `142` discretamente; respeitando `stackSize` de 16 ou 1 quando aplicável).
  - Filtro **Camada atual (`Y`)** vs **Construção inteira** + toggle **Ocultar coletados**.
  - Checkbox de itens já coletados, botão de marcar camada concluída e **toque num material para destacar onde ele vai na camada atual** (sincronizado no 3D e no 2D).
- **Fotos de Referência no App:** todas as fotos enviadas por Hugo ficam anexadas à construção (`.webp` otimizadas) — a primeira vira capa na biblioteca e todas podem ser abertas num visualizador com zoom para comparar lado a lado.
- **Editor Leve no Celular (atrás de um modo `Editar` explícito):**
  - Grade 2D: colocar, trocar bloco, girar/inverter orientação, conta-gotas e apagar.
  - 3D: tocar num bloco existente para trocar, girar/inverter ou apagar.
  - **Troca global de material:** substituir todas as ocorrências de um bloco na construção inteira em 1 toque (ex: todo Carvalho → Pinheiro).
  - Histórico `Desfazer` (até 50 ações), recálculo imediato da lista de materiais, salvamento local automático e botão `Restaurar original`.
- **Manter Tela Acesa:** botão rápido usando Screen Wake Lock API para o celular não apagar durante a construção.
- **Pipeline Direto Mac → Celular (sem pausa):**
  - Script validador e publicador no repositório (`scripts/publish-build.mjs`).
  - Skill dedicada no Antigravity (`~/.gemini/config/skills/minecraft-blueprint-publisher/SKILL.md`) que analisa as imagens enviadas, reconstrói a estrutura completa (fechando o verso de forma coerente/simétrica, sem inventar mobília interna salvo se visível ou pedido), valida tudo contra o catálogo canônico e faz `git push` automático para o GitHub Pages (~30s).
- **Construção de Exemplo na v1:** uma **Casa Medieval de Sobrevivência** (`~11×10×11`) pronta de fábrica para testar todos os recursos no celular imediatamente.

### Não-Objetivos (v1)
- Sem contas de usuário, login, backend ou banco na nuvem / sincronização entre dispositivos.
- Sem importador de arquivos `.litematic`, `.schem` ou `.nbt` no celular.
- Sem marcação individual "bloco já colocado" célula por célula na grade 2D (o progresso é por camada + checklist de materiais).
- Sem invenção automática de mobília interna quando a foto mostra apenas o exterior.
- Sem modo colaborativo/multiplayer em tempo real.

### Anti-Objetivos (o que seria fracasso)
- **Conflito de gestos ou engasgos no celular:** arrastar o bottom sheet ou o slider de camadas nunca pode girar a câmera 3D; trocar camadas precisa ser fluido (~60fps).
- **Edições acidentais ao navegar:** tocar num bloco fora do modo `Editar` apenas inspeciona — nunca altera a construção.
- **Blocos ambíguos:** escadas/lajes sem indicação clara de direção, ou madeiras/pedras parecidas difíceis de distinguir entre si.
- **Cache preso do PWA:** publicar uma construção nova daqui e o app instalado no celular insistir em mostrar a lista antiga mesmo com internet.
- **Layout quebrado em iPhone/Android:** controles encobertos pelo notch/barra inferior (`env(safe-area-inset-*)`) ou pulos de altura do Safari (`100dvh`).

---

## 3. Restrições

- **Hospedagem e Subcaminho:** GitHub Pages em `https://hugossssssssssssss.github.io/blockslice/` (repositório **público** na conta autenticada `hugossssssssssssss` — requisito do GitHub Pages no plano gratuito). Todos os caminhos de assets, manifest, ícones, service worker e JSONs respeitam `base: '/blockslice/'`.
- **Alvo Mobile:** Mobile-first em retrato (`360px–430px`) no iOS Safari (PWA instalado) e Android Chrome, responsivo em tablet/desktop.
- **Funcionamento Offline:** Após carregado, o shell do app e todas as construções/imagens abertas funcionam 100% offline.
- **Workspace Local:** `/Users/hugosilva/.gemini/antigravity/scratch/blockslice`.
- **Segurança de Edições Locais:** Progresso e edições do celular ficam salvos em armazenamento local (`IndexedDB`/`localStorage`) indexados por `build.id` e `baseVersion`. Se uma construção publicada for atualizada remotamente enquanto existem edições locais, o app avisa e permite escolher entre manter as edições locais ou carregar a nova versão publicada.

---

## 4. Abordagens Consideradas

| Abordagem | Resumo | Trade-offs | Decisão |
| :--- | :--- | :--- | :--- |
| **A. React + TypeScript + Vite PWA + Three.js direto + Canvas 2D** | React + Tailwind cuidam da UI mobile (biblioteca, bottom sheet, busca bilíngue, checklists, editor e Undo). Three.js imperativo renderiza geometria por camada com atlas 16×16; HTML5 Canvas 2D desenha a planta interativa. | Máxima fluidez (60fps) no celular com milhares de blocos e arraste rápido de camadas; controle fino de gestos touch iOS/Android; bundle leve. Pede fronteira limpa entre estado React e renderizadores imperativos. | **Escolhida** (aprovada por Hugo) |
| **B. React + React Three Fiber (`R3F`/`drei`) + Grade 2D DOM/SVG** | Mesma base Vite PWA, mas cena 3D em JSX e grade 2D em nós DOM/SVG. | 3D mais declarativo, porém bundle bem maior e perda de fluidez no Safari iOS em camadas maiores (30×30+ células DOM). | Descartada |
| **C. Vanilla TypeScript puro + Three.js + Canvas 2D** | Sem framework de UI. | Menor download inicial, mas alto custo de manutenção para bottom sheets, busca bilíngue, Undo e troca global de paleta. | Descartada |

---

## 5. Desenho Técnico

### 5.1 Estrutura do Projeto e Publicação

```text
/Users/hugosilva/.gemini/antigravity/scratch/blockslice/
├── shared/
│   └── block-catalog.json          # Fonte única de verdade (~240+ blocos) usada pelo app, CLI e Skill
├── public/
│   └── builds/
│       ├── index.json              # Catálogo das construções publicadas
│       ├── <slug>.json             # Blueprint compacto em voxels
│       └── images/
│           └── <slug>-1.webp       # Fotos de referência otimizadas (max 1024px)
├── scripts/
│   ├── generate-catalog.mjs        # Gera shared/block-catalog.json a partir das famílias de blocos
│   ├── generate-starter-build.mjs  # Gera a Casa Medieval de exemplo determinística
│   └── publish-build.mjs           # Valida blueprint, converte imagens para .webp, atualiza index.json e faz git push
├── src/                            # App React + Three.js + Canvas 2D + PWA
├── .github/workflows/deploy.yml    # Build e deploy automático no GitHub Pages
└── docs/superpowers/specs/2026-12-25-blockslice-design.md

~/.gemini/config/skills/minecraft-blueprint-publisher/
└── SKILL.md                        # Skill dedicada para análise de fotos e publicação direta no BlockSlice
```

### 5.2 Formato Compacto dos Blueprints

- **`public/builds/index.json`:** lista ordenada da mais recente para a mais antiga, contendo `{ id, slug, title, version, createdAt, updatedAt, dimensions: { x, y, z }, totalBlocks, layerCount, referenceImages: string[], summary }`. A primeira imagem (`referenceImages[0]`) é usada como capa do card na biblioteca.
- **`public/builds/<slug>.json`:**
  - Metadados: `schemaVersion`, `id`, `slug`, `title`, `version`, `createdAt`, `dimensions`, `referenceImages: string[]`, `reconstructionNotes` (nota breve em PT-BR explicando o que foi fechado por simetria).
  - `palette: string[]`: IDs oficiais do catálogo canônico (ex: `minecraft:cobblestone`, `minecraft:spruce_stairs`, `minecraft:stone_brick_wall`).
  - `voxels`: tuplas compactas `[x, y, z, paletteIndex]` ou `[x, y, z, paletteIndex, state]`.
- **Sistema de coordenadas:**
  - Internamente `0`-indexado (`0 <= x < W`, `0 <= y < H`, `0 <= z < D`); na tela do celular exibido como `1`-indexado (**Camada `1..H`**, **`X: 1..W`**, **`Z: 1..D`**).
  - `+X` = Leste (`e`, direita na planta 2D), `+Z` = Sul (`s`, baixo na planta 2D), `+Y` = Cima (altura). `n` = `-Z`, `w` = `-X`.
- **Propriedades opcionais de `state`:**
  - `facing?: "n" | "s" | "e" | "w"` (escadas, portas, alçapões, portões, fornalha, baú, escada de mão, cama)
  - `half?: "bottom" | "top" | "double"` (lajes; `"bottom" | "top"` para escadas e alçapões)
  - `axis?: "x" | "y" | "z"` (troncos, troncos descascados, basalto, pilares, fardo de feno)
  - `hanging?: boolean` (lanternas)
  - `part?: "lower" | "upper"` (portas de 2 blocos) ou `"head" | "foot"` (camas de 2 blocos)
- **Unicidade:** proibidas duas entradas na mesma coordenada `(x, y, z)`.

### 5.3 Catálogo Canônico Unificado (~240+ blocos) e Texturas 16×16

Para evitar que publicações automáticas quebrem ou virem blocos `?` no celular, o catálogo é mantido em **`shared/block-catalog.json`** (gerado deterministicamente por famílias) e consumido simultaneamente pelo **app React**, pelo **validador `publish-build.mjs`** e referenciado na **Skill**:

- **Famílias completas:**
  - **Madeiras (9 tipos: Carvalho, Pinheiro, Bétula, Carvalho Escuro, Selva, Acácia, Mangue, Cerejeira, Bambu):** tábuas, tronco, tronco descascado, escada, laje, cerca, portão de cerca, porta, alçapão.
  - **Pedras & Alvenaria (Pedregulho, Pedregulho Musgoso, Pedra, Pedra Lisa, Tijolos de Pedra, Tijolos de Pedra Musgosos/Rachados, Ardósia Profunda, Ardósia Pedregosa, Tijolos de Ardósia, Ladrilhos de Ardósia, Andesito, Andesito Polido, Diorito, Granito, Tijolos, Tijolos de Barro, Arenito, Quartzo, Pedra Negra, Pedra Negra Polida, Tijolos de Pedra Negra, Tufo, Calcita, Basalto, Basalto Polido, Cobre e Cobre Oxidado):** blocos inteiros + escadas, lajes e muros aplicáveis.
  - **Vidros & Vidraças:** transparente + cores principais.
  - **Lãs, Concretos, Terracotas e Tapetes:** cores principais.
  - **Natureza & Terreno:** bloco de grama, terra, terra infértil, areia, cascalho, neve, folhas (carvalho, pinheiro, bétula, azaleia, cerejeira), musgo, fardo de feno, flores/arbustos (`cross`).
  - **Iluminação & Utilitários:** lanterna, lanterna das almas, tocha, pedra luminosa, lâmpada do mar, fogueira, corrente, barras de ferro, escada de mão, barril, baú, bancada de trabalho, fornalha, estante de livros, vaso de flor, cama (cores principais).
- **Validação & Fallback:**
  - `publish-build.mjs` valida **estritamente** os IDs contra `shared/block-catalog.json` por padrão (bloqueando typos antes do push; possui flag `--allow-unknown` como escape controlado).
  - No frontend, ainda existe um fallback defensivo (`?` estilizado com o ID legível) para nunca travar mesmo diante de arquivos antigos ou futuros.
- **Regras de contagem de materiais:**
  - Lajes duplas (`half: "double"`) contam como **2 lajes**.
  - Portas de 2 blocos (`lower` + `upper`) e camas (`foot` + `head`) contam como **1 item** (evitando duplicidade).
  - Formatação em packs (`stackSize = 64`): `< 64` mostra o número direto (`38`); `>= 64` mostra `2×64 + 14` com total `142` discreto.
- **Texturas procedurais 16×16:** geradas uma vez no carregamento em canvas offscreen (padrões reconhecíveis de tábuas, casca e anéis de tronco, argamassa de pedregulho, fiadas de tijolo, ladrilhos de ardósia, reflexo de vidro, folhas, núcleo luminoso de lanterna) e reutilizadas no **3D (`CanvasTexture` + `NearestFilter`)**, na **Planta 2D** e nos **ícones da lista de materiais**.

### 5.4 Motor Híbrido (3D + Planta 2D)

- **3D (Three.js direto):**
  - Geometrias próprias para cada forma (incluindo degrau L de escadas rotacionadas/invertidas, auto-conexão de cercas/muros/vidraças na mesma camada, lajes altas/baixas, portas, lanternas e plantas cruzadas).
  - Iluminação balanceada (`HemisphereLight` + 2 `DirectionalLight`) para dar contraste claro nas 6 faces sem escurecer demais ardósia ou carvalho escuro + grade discreta no chão com indicadores `N / S / L / O`.
  - **Modos de corte `Y`:** `Acumulado` (camadas `0..Y-1` suavizadas + `Y` em destaque), `Só camada` (`Y` sólido + `Y-1` fantasma a ~22% de opacidade) e `Inteira` (sem corte).
  - **Destaque por material:** ao tocar num item na lista de materiais, todos os blocos desse tipo na camada `Y` acendem com contorno/brilho de destaque enquanto os outros da camada suavizam.
  - **Performance:** reconstrução incremental apenas da camada `Y` alterada durante edições, `devicePixelRatio` limitado a `2`, e limpeza correta de geometrias/texturas ao desmontar.
  - **Controles:** `OrbitControls` com damping (1 dedo gira, 2 dedos pinça/pan), toque curto (`< 8px`) seleciona bloco, pílulas rápidas de câmera (`Iso`, `Frente`, `Topo`, `Reset`).

- **Planta 2D (HTML5 Canvas):**
  - Renderiza a fatia `y = currentY` em 60fps com pan e pinch-to-zoom suaves e duplo toque para encaixar na tela.
  - Réguas fixas nas bordas (`X: 1..W` no topo, `Z: 1..D` na esquerda) que acompanham o zoom/pan sem sair da tela.
  - Subcamada fantasma (`Y-1`) ativável para orientar beirais, telhados e alinhamento de paredes.
  - Símbolos vetoriais limpos sobre as texturas: setas em escadas + `⌃` quando invertida, barra baixa/alta (`▄`/`▀`) em lajes, eixo `↔`/`↕` em troncos horizontais, e traços finos em portas/vidraças/cercas.
  - Sincronização instantânea do destaque de material com o 3D.

### 5.5 Interface Mobile, Materiais e Editor Leve

- **Estética Dark Tática:** fundo `#0B0E14`, superfícies `#131822` e `#1F2736`, verde esmeralda (`#10B981`) para progresso/camadas concluídas, azul celeste (`#38BDF8`) para material destacado e âmbar (`#F59E0B`) exclusivo para sinalizar modo `Editar` ativo. Altura `100dvh`, padding `env(safe-area-inset-*)`, alvos táteis >= `44×44px` e `touch-action: none` nos viewports.
- **Tela 1 — Biblioteca:**
  - Cabeçalho `BlockSlice`, botão `Atualizar` (rebusca `index.json` + checa update do PWA), indicador discreto offline e banner de instalação PWA quando elegível.
  - Cards com capa (`referenceImages[0]`), título, dimensões (`L×A×P`), total de blocos, barra de progresso (`X/Y camadas`) e selo `Editado` quando houver alterações locais.
- **Tela 2 — Visualizador da Construção:**
  - **Topo:** Voltar, Título, `[📷]` modal de fotos de referência (com pinch-zoom e miniaturas clicáveis embaixo quando houver 2+ ângulos, evitando conflito entre swipe e pan), `[☀️]` Wake Lock e `[✎ Editar]`.
  - **Sub-barra flutuante:** `[ 3D | 2D ]` + modo de corte (`Acumulado` / `Só camada` / `Inteira` no 3D; `Fantasma Y-1` no 2D).
  - **Barra lateral direita (alcance do polegar):** número da camada (`7/10`), botões `+`/`−`, slider vertical de `Y` e botão `✓` para marcar/desmarcar camada concluída.
  - **Toast de inspeção (modo visualização):** ao tocar num bloco (3D ou 2D), mostra pílula discreta com ícone, **Nome PT-BR** · `English`, coordenada `(X, Y, Z)` e estado (`Escada · Norte · Invertida`).
  - **Bottom Sheet de Materiais (3 alturas: recolhido, médio ~45%, expandido ~82%):**
    - Abas `Camada atual` | `Construção inteira`, busca bilíngue e toggle `Ocultar coletados`.
    - Linhas ordenadas por maior quantidade: checkbox de coletado, ícone 16×16, nome PT-BR + EN, contagem em packs (`2×64 + 14`). Tocar na linha destaca esse bloco na camada atual (recolhendo o sheet se estiver expandido para você ver imediatamente no mapa).
- **Modo `Editar` (opt-in):**
  - Topo muda para destaque âmbar com botões `Desfazer` (pilha de 50 passos) e `Restaurar original` (com confirmação).
  - **Na Planta 2D:** barra inferior de ferramentas com seletor de bloco ativo (modal pesquisável PT-BR/EN por categoria) + `Colocar` (tocar novamente no mesmo bloco rotacionável gira a orientação), `Girar`, `Conta-gotas` e `Apagar`.
  - **No 3D:** tocar em bloco existente abre popover compacto (`Trocar bloco`, `Girar/Inverter`, `Apagar`).
  - **Troca global de material:** no Bottom Sheet de Materiais, cada linha ganha botão `[⇄ Trocar]` para substituir aquele bloco em toda a construção de uma vez (preservando `facing`/`half`/`axis` compatíveis entre blocos da mesma forma), gravado como uma única ação desfazível.

### 5.6 PWA e Atualização Automática

- `vite-plugin-pwa` com `registerType: 'autoUpdate'` + checagem automática ao voltar pro app (`visibilitychange`) e no botão `Atualizar`.
- Shell estático (JS/CSS/ícones) em **Precache** (abre instantaneamente offline).
- `builds/index.json` e `builds/*.json` em **NetworkFirst** (timeout de 3s com fallback pro cache) → garante que novas construções publicadas via `git push` apareçam na hora quando houver internet, mas continuem acessíveis offline.
- `builds/images/*` em **CacheFirst** com cache-busting via `?v=<version>`.
- Manifest completo (`display: standalone`, ícones 192/512/maskable PNG + `apple-touch-icon` + meta tags iOS).

### 5.7 Pipeline de Publicação e Skill do Antigravity

- **`scripts/publish-build.mjs`:**
  - Uso: `node scripts/publish-build.mjs --blueprint <arquivo.json> --image <foto1> [--image <foto2> ...] [--push]`.
  - Valida schema, limites `dimensions`, unicidade `(x,y,z)`, IDs contra `shared/block-catalog.json` (com `--allow-unknown` opcional) e estados válidos.
  - Converte e otimiza todas as imagens passadas via `--image` para `.webp` (máx. `1024px`, usando `ffmpeg`/`sips`/`sharp`) em `public/builds/images/<slug>-1.webp`, `<slug>-2.webp`, etc.
  - Grava `public/builds/<slug>.json`, atualiza `public/builds/index.json` (incrementando `version` se o slug já existir) e, com `--push`, faz `git add`, `git commit` e `git push origin main`.
- **Skill `~/.gemini/config/skills/minecraft-blueprint-publisher/SKILL.md`:**
  - Ativa automaticamente quando Hugo envia imagens de construções de Minecraft para colocar no BlockSlice.
  - Guia o fluxo sem pausa: analisar imagem(ns) → estimar proporções e paleta usando os IDs canônicos de `shared/block-catalog.json` → reconstruir todas as camadas (`y = 0..H-1`) com fechamento simétrico/coerente do verso e pisos/telhados estruturais (sem inventar mobília interna salvo se visível ou pedido) → rodar `scripts/publish-build.mjs --push` → confirmar o push e responder com dimensões, total de blocos, top materiais em packs e link do app.

### 5.8 Construção de Exemplo (v1)

- **Casa Medieval de Sobrevivência (`medieval-cottage`, `11×10×11`):** gerada por script determinístico com fundação de pedregulho, pilares de tronco de carvalho, paredes de calcita/tábuas, janelas de vidraça, porta de pinheiro, alpendre com laje + lanterna pendurada, telhado inclinado em escadas de pinheiro (incluindo beirais com escadas invertidas e cumeeira em lajes) e chaminé de tijolos de pedra com fogueira no topo — acompanhada de imagem de referência gerada para a capa.

---

## 6. Decisões Técnicas que Fechei (para você conferir)

1. **Nome, pasta local e repositório:** app chamado **BlockSlice**, criado em `/Users/hugosilva/.gemini/antigravity/scratch/blockslice` e publicado no repositório público `hugossssssssssssss/blockslice` (GitHub Pages grátis exige repo público; se você tiver GitHub Pro e preferir privado, me avisa).
2. **Catálogo unificado (~240+ blocos) + validação estrita:** uma única fonte (`shared/block-catalog.json`) alimenta o app, o script de publicação e a Skill — inclui escadas/lajes/muros de pedra e ardósia, todas as 9 madeiras, cobre, camas, basalto e plantas, bloqueando typos antes do push (mas o app mantém fallback defensivo `?` por segurança).
3. **Suporte a múltiplas fotos de referência:** quando você mandar 2+ ângulos de uma construção, todas as fotos ficam salvas no app (`referenceImages[]`), com miniaturas clicáveis abaixo do visualizador de zoom (sem conflitar com pinça/pan).
4. **Formas reais dos blocos + contagem inteligente:** portas de 2 blocos contam como `1` porta; lajes duplas contam como `2` lajes.
5. **Tela sempre acesa (Wake Lock) + construção de exemplo:** já inclusos na v1 para você testar tudo no celular imediatamente.
6. **Conflito de versão remota com edições locais:** se eu atualizar uma construção que você já editou no celular, o app pergunta se quer manter sua versão editada ou carregar a atualizada.

---

## 7. Fica a Critério da Implementação

- Escolha interna de gerenciamento de estado no React (ex: Zustand vs Context + reducers) e organização de pastas em `src/`.
- Estratégia exata de batching/merging no Three.js por camada (desde que garanta 60fps suaves e rebuild rápido ao editar um bloco).
- Algoritmos procedurais exatos de cada textura 16×16 (desde que cada família de madeira/pedra/vidro seja nitidamente distinguível).
- Estrutura da suíte de testes unitários (Vitest) cobrindo validação de blueprint, contagem de materiais/packs (incluindo portas e lajes duplas), Undo/troca global do editor e o script `publish-build.mjs`.
