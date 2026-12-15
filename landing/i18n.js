/* OLYMPUS landing i18n — v0.1.42. Eight languages, no dependency, no tracking. */
(function () {
  'use strict';
  var EN = {
    title: 'OLYMPUS — ten gods, one living machine',
    desc: 'OLYMPUS turns human intent into verified execution — inside a budget. Install on Linux, Windows via WSL2, or a Linux VM on macOS. Open source, AGPL-3.0.',
    skip: 'Skip to content', loading: 'Loading the pantheon', language: 'Language',
    nav_install: 'Install', nav_walk: 'The walk', nav_pantheon: 'Pantheon', nav_receipts: 'Receipts', nav_download: 'Download',
    hero_a: 'Declare the intent.', hero_b: 'The machine verifies.',
    hero_lead: 'OLYMPUS turns human intent into verified execution. Ten gods plan, dispatch and prove the work — with deterministic gates first, expensive judgment only on what survived them, and a budget that never leaves the room.',
    hero_download: 'Download the latest release', hero_guide: 'Read the living guide',
    hero_battery: 'suites green', hero_hygiene: 'release gates', hero_langs: 'languages', orbit_alt: 'The OLYMPUS orbit mark',
    install_eyebrow: '00 — install', install_title: 'From zero to the pantheon.',
    install_sub: 'The app ships as a Linux x86_64 AppImage. Windows runs it through WSL2; macOS runs it inside a Linux VM. No account, no telemetry.',
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · Linux VM',
    linux_1t: 'Download the AppImage', linux_1p: 'Open the latest release and take the Linux x86_64 AppImage. No Node.js, no package manager.',
    linux_2t: 'Make it executable', linux_3t: 'Run it',
    linux_note: 'On first run, connect a provider inside OpenCode. The zero-cost path is a local model (Ollama, LM Studio, vLLM or llama.cpp).',
    win_1t: 'Install WSL2', win_1p: 'Windows 10/11 with virtualization. WSLg provides the display; no X server is needed.',
    win_2t: 'Prepare Ubuntu', win_3t: 'Run the Linux build',
    win_3p: 'Download the AppImage inside Ubuntu, then chmod +x and run it. Windows itself is not a shipping target yet — WSL2 is the supported door.',
    win_note: 'WSL is Windows-only. On macOS, use a Linux VM instead.',
    mac_1t: 'Create a Linux VM', mac_1p: 'Install UTM or OrbStack and create an Ubuntu 24.04 arm64/x86_64 machine. WSL does not exist on macOS.',
    mac_2t: 'Install the runtime', mac_3t: 'Run the AppImage',
    mac_3p: 'Download the Linux x86_64 AppImage inside the VM, chmod +x and run it. A native macOS build is not shipped yet.',
    mac_note: 'Apple Silicon needs an emulated x86_64 Linux VM for the current AppImage.',
    src_title: 'Or run from source', src_body: "Node.js 22 LTS. The first command seeds node-gyp's header cache once; it is a no-op afterwards.",
    rel_latest: 'Latest release', rel_download: 'Download AppImage', rel_notes: 'Release notes', rel_patch: 'Patch notes in the guide',
    walk_eyebrow: '01 — the walk', walk_title: 'Intent in. Verified artifacts out.', walk_sub: 'A deterministic spine walks planner-sized hops. No per-hop approval; verification decides.',
    walk_1t: 'Declare the intent', walk_1p: 'A contract, not a prompt: four questions, explicit mode, acceptance criteria and hard constraints before any code.',
    walk_2t: 'The spine walks', walk_2p: 'Small hops on the right lane, artifacts on disk, one writer per surface. The walk resumes from disk, never from a narrated claim.',
    walk_3t: 'Verification decides', walk_3p: 'Deterministic gates first (~$0). Expensive judgment only on what survived them. A green gate is the only success claim.',
    pan_eyebrow: '02 — the pantheon', pan_title: 'Ten gods, one directive.', pan_sub: 'Apollo plans. Atlas dispatches. The other eight own their domains — and the gates still decide.',
    god_apollo: 'Planning & architecture', god_atlas: 'Orchestration & execution', god_artemis: 'Security & auditing', god_athena: 'Frontend & design', god_dionysus: 'QA & testing',
    god_hephaestus: 'Backend code', god_hermes: 'Integrations & MCPs', god_persephone: 'Data & persistence', god_prometheus: 'DevOps & CI/CD', god_callimachus: 'Vault curation',
    mission_title: 'A private workspace to plan, benchmark and curate.', mission_sub: 'Public Mission carries curated knowledge. Your projects, contexts and automatic benchmarks stay encrypted on your machine until you approve publication.',
    mission_1t: 'Guide kit for humans and agents', mission_1p: 'Optional MCP with twelve safe tools: read/validate/patch the public guide data, queue benchmarks and daily rows, seal categories, compose encrypted capsules and write version plans into the private workspace. Install with npm run guide:install; disable any time.',
    mission_2t: 'Encrypted benchmarks, explicit approval', mission_2p: 'Per-project and global session snapshots are written automatically to the local vault with AES-256-GCM and a local key. Nothing is published to Mission without your button; capsules use PBKDF2-SHA256 150k and never store the passphrase.',
    mission_3t: 'You decide what the AI can touch', mission_3p: 'Optional recommended isolation profiles inspired by ai-jail are planned for v0.1.61: user-defined permission policies for desktop and VPS, default-deny sensitive paths and commands, a visible kill switch and documented limits — automatic safe defaults first.',
    rec_eyebrow: '04 — the receipts', rec_title: 'Numbers carry a tag.', rec_sub: 'Measured on the release host, not narrated. The guide carries the full ledger.',
    rec_1: 'hermetic battery suites green', rec_2: 'deterministic release gates', rec_3: 'menu items declare a pillar or port', rec_4: 'assigned lanes outside the catalogue', rec_tag: 'MEASURED',
    fin_eyebrow: 'the living machine', fin_title: 'Declare the intent.', fin_body: 'One HTML file carries the guide, the costs, the roadmap and the community exchange. The machine is already running.', fin_cta: 'Enter the mission',
    foot_mission: 'Mission', foot_privacy: 'Privacy',
    priv_title: 'Privacy, plainly.', priv_body: 'No analytics, no tracking cookies, no account. Only your language and this consent live in localStorage; the app itself is local-first and AGPL-3.0.', priv_more: 'Read the policy', priv_accept: 'Got it',
    copy: 'Copy', copied: 'Copied'
  };
  var PT = {
    title: 'OLYMPUS — dez deuses, uma máquina viva', desc: 'O OLYMPUS transforma intenção humana em execução verificada — dentro de um orçamento. Instale no Linux, no Windows via WSL2 ou numa VM Linux no macOS. Código aberto, AGPL-3.0.',
    skip: 'Ir para o conteúdo', loading: 'Carregando o panteão', language: 'Idioma',
    nav_install: 'Instalar', nav_walk: 'O caminho', nav_pantheon: 'Panteão', nav_receipts: 'Evidências', nav_download: 'Baixar',
    hero_a: 'Declare a intenção.', hero_b: 'A máquina verifica.', hero_lead: 'O OLYMPUS transforma intenção humana em execução verificada. Dez deuses planejam, despacham e provam o trabalho — com gates determinísticos primeiro, julgamento caro só no que sobreviveu, e um orçamento que nunca estoura.',
    hero_download: 'Baixar a versão mais recente', hero_guide: 'Ler o guia vivo', hero_battery: 'suítes verdes', hero_hygiene: 'gates de release', hero_langs: 'idiomas', orbit_alt: 'A marca orbital do OLYMPUS',
    install_eyebrow: '00 — instalar', install_title: 'Do zero ao panteão.', install_sub: 'O app é um AppImage Linux x86_64. No Windows roda via WSL2; no macOS dentro de uma VM Linux. Sem conta, sem telemetria.',
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · VM Linux',
    linux_1t: 'Baixe o AppImage', linux_1p: 'Abra a versão mais recente e pegue o AppImage Linux x86_64. Sem Node.js, sem gerenciador de pacotes.', linux_2t: 'Torne executável', linux_3t: 'Execute',
    linux_note: 'Na primeira execução, conecte um provedor dentro do OpenCode. O caminho de custo zero é um modelo local (Ollama, LM Studio, vLLM ou llama.cpp).',
    win_1t: 'Instale o WSL2', win_1p: 'Windows 10/11 com virtualização. O WSLg fornece a tela; não precisa de servidor X.', win_2t: 'Prepare o Ubuntu', win_3t: 'Rode o build Linux',
    win_3p: 'Baixe o AppImage dentro do Ubuntu, dê chmod +x e execute. O Windows nativo ainda não é alvo — o WSL2 é a porta suportada.', win_note: 'WSL só existe no Windows. No macOS, use uma VM Linux.',
    mac_1t: 'Crie uma VM Linux', mac_1p: 'Instale UTM ou OrbStack e crie uma máquina Ubuntu 24.04 arm64/x86_64. WSL não existe no macOS.', mac_2t: 'Instale o runtime', mac_3t: 'Rode o AppImage',
    mac_3p: 'Baixe o AppImage Linux x86_64 dentro da VM, dê chmod +x e execute. Ainda não há build nativo para macOS.', mac_note: 'Apple Silicon precisa de uma VM Linux x86_64 emulada para o AppImage atual.',
    src_title: 'Ou rode do código-fonte', src_body: 'Node.js 22 LTS. O primeiro comando semeia o cache de headers do node-gyp uma vez; depois é no-op.',
    rel_latest: 'Versão mais recente', rel_download: 'Baixar AppImage', rel_notes: 'Notas da versão', rel_patch: 'Patch notes no guia',
    walk_eyebrow: '01 — o caminho', walk_title: 'Intenção entra. Artefatos verificados saem.', walk_sub: 'Uma espinha determinística percorre hops do tamanho do planejador. Sem aprovação por hop; a verificação decide.',
    walk_1t: 'Declare a intenção', walk_1p: 'Um contrato, não um prompt: quatro perguntas, modo explícito, critérios de aceite e restrições rígidas antes de qualquer código.',
    walk_2t: 'A espinha caminha', walk_2p: 'Hops pequenos na lane certa, artefatos em disco, um escritor por superfície. O caminho retoma do disco, nunca de uma alegação narrada.',
    walk_3t: 'A verificação decide', walk_3p: 'Gates determinísticos primeiro (~$0). Julgamento caro só no que sobreviveu. Um gate verde é a única alegação de sucesso.',
    pan_eyebrow: '02 — o panteão', pan_title: 'Dez deuses, uma diretiva.', pan_sub: 'Apolo planeja. Atlas despacha. Os outros oito cuidam dos domínios — e os gates continuam decidindo.',
    god_apollo: 'Planejamento e arquitetura', god_atlas: 'Orquestração e execução', god_artemis: 'Segurança e auditoria', god_athena: 'Frontend e design', god_dionysus: 'QA e testes',
    god_hephaestus: 'Código backend', god_hermes: 'Integrações e MCPs', god_persephone: 'Dados e persistência', god_prometheus: 'DevOps e CI/CD', god_callimachus: 'Curadoria do cofre',
    mission_title: 'Um espaço privado para planejar, medir e curar.', mission_sub: 'A Mission pública carrega conhecimento curado. Seus projetos, contextos e benchmarks automáticos ficam criptografados na sua máquina até você aprovar a publicação.',
    mission_1t: 'Kit do guia para humanos e agentes', mission_1p: 'MCP opcional com doze ferramentas seguras: lê/valida/aplica dados públicos do guia, enfileira benchmarks e linhas diárias, sela categorias, compõe cápsulas criptografadas e grava planos de versão no espaço privado. Instale com npm run guide:install; desligue quando quiser.',
    mission_2t: 'Benchmarks cifrados, aprovação explícita', mission_2p: 'Snapshots por projeto e de sessão global são gravados automaticamente no cofre local com AES-256-GCM e chave local. Nada vai para a Mission sem o seu botão; cápsulas usam PBKDF2-SHA256 150k e nunca guardam a senha.',
    mission_3t: 'Você define o que a IA pode tocar', mission_3p: 'Perfis de isolamento opcionais e recomendados, inspirados no ai-jail, estão planejados para a v0.1.61: políticas de permissão para desktop e VPS definidas pelo usuário, negação padrão de caminhos e comandos sensíveis, kill switch visível e limites documentados — com padrões seguros automáticos primeiro.',
    rec_eyebrow: '04 — as evidências', rec_title: 'Números carregam uma etiqueta.', rec_sub: 'Medidos na máquina de release, não narrados. O guia carrega o ledger completo.',
    rec_1: 'suítes herméticas verdes', rec_2: 'gates determinísticos de release', rec_3: 'itens de menu declaram pilar ou porta', rec_4: 'lanes atribuídas fora do catálogo', rec_tag: 'MEDIDO',
    fin_eyebrow: 'a máquina viva', fin_title: 'Declare a intenção.', fin_body: 'Um arquivo HTML carrega o guia, os custos, o roadmap e o intercâmbio da comunidade. A máquina já está rodando.', fin_cta: 'Entrar na missão',
    foot_mission: 'Missão', foot_privacy: 'Privacidade',
    priv_title: 'Privacidade, sem rodeios.', priv_body: 'Sem analytics, sem cookies de rastreamento, sem conta. Só o idioma e este consentimento ficam no localStorage; o app é local-first e AGPL-3.0.', priv_more: 'Ler a política', priv_accept: 'Entendi',
    copy: 'Copiar', copied: 'Copiado'
  };
  var ES = {
    title: 'OLYMPUS — diez dioses, una máquina viva', desc: 'OLYMPUS convierte la intención humana en ejecución verificada, dentro de un presupuesto. Instala en Linux, Windows vía WSL2 o una VM Linux en macOS. Código abierto, AGPL-3.0.',
    skip: 'Ir al contenido', loading: 'Cargando el panteón', language: 'Idioma',
    nav_install: 'Instalar', nav_walk: 'El camino', nav_pantheon: 'Panteón', nav_receipts: 'Evidencias', nav_download: 'Descargar',
    hero_a: 'Declara la intención.', hero_b: 'La máquina verifica.', hero_lead: 'OLYMPUS convierte la intención humana en ejecución verificada. Diez dioses planifican, despachan y demuestran el trabajo: puertas deterministas primero, juicio caro solo sobre lo que sobrevivió, y un presupuesto que nunca se desborda.',
    hero_download: 'Descargar la última versión', hero_guide: 'Leer la guía viva', hero_battery: 'suites verdes', hero_hygiene: 'puertas de release', hero_langs: 'idiomas', orbit_alt: 'La marca orbital de OLYMPUS',
    install_eyebrow: '00 — instalar', install_title: 'De cero al panteón.', install_sub: 'La app es un AppImage Linux x86_64. Windows lo ejecuta con WSL2; macOS dentro de una VM Linux. Sin cuenta, sin telemetría.',
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · VM Linux',
    linux_1t: 'Descarga el AppImage', linux_1p: 'Abre la última versión y toma el AppImage Linux x86_64. Sin Node.js, sin gestor de paquetes.', linux_2t: 'Hazlo ejecutable', linux_3t: 'Ejecútalo',
    linux_note: 'En la primera ejecución, conecta un proveedor dentro de OpenCode. La ruta sin coste es un modelo local (Ollama, LM Studio, vLLM o llama.cpp).',
    win_1t: 'Instala WSL2', win_1p: 'Windows 10/11 con virtualización. WSLg proporciona la pantalla; no hace falta servidor X.', win_2t: 'Prepara Ubuntu', win_3t: 'Ejecuta el build Linux',
    win_3p: 'Descarga el AppImage dentro de Ubuntu, chmod +x y ejecútalo. Windows nativo aún no es un objetivo: WSL2 es la puerta soportada.', win_note: 'WSL solo existe en Windows. En macOS, usa una VM Linux.',
    mac_1t: 'Crea una VM Linux', mac_1p: 'Instala UTM u OrbStack y crea una máquina Ubuntu 24.04 arm64/x86_64. WSL no existe en macOS.', mac_2t: 'Instala el runtime', mac_3t: 'Ejecuta el AppImage',
    mac_3p: 'Descarga el AppImage Linux x86_64 dentro de la VM, chmod +x y ejecútalo. Aún no hay build nativo para macOS.', mac_note: 'Apple Silicon necesita una VM Linux x86_64 emulada para el AppImage actual.',
    src_title: 'O ejecuta desde el código', src_body: 'Node.js 22 LTS. El primer comando siembra una vez la caché de headers de node-gyp; después es no-op.',
    rel_latest: 'Última versión', rel_download: 'Descargar AppImage', rel_notes: 'Notas de la versión', rel_patch: 'Patch notes en la guía',
    walk_eyebrow: '01 — el camino', walk_title: 'Entra la intención. Salen artefactos verificados.', walk_sub: 'Una espina determinista recorre hops del tamaño del planificador. Sin aprobación por hop; la verificación decide.',
    walk_1t: 'Declara la intención', walk_1p: 'Un contrato, no un prompt: cuatro preguntas, modo explícito, criterios de aceptación y restricciones duras antes de cualquier código.',
    walk_2t: 'La espina camina', walk_2p: 'Hops pequeños en el carril correcto, artefactos en disco, un escritor por superficie. El camino se reanuda desde el disco, nunca desde una afirmación narrada.',
    walk_3t: 'La verificación decide', walk_3p: 'Puertas deterministas primero (~$0). Juicio caro solo sobre lo que sobrevivió. Una puerta verde es la única afirmación de éxito.',
    pan_eyebrow: '02 — el panteón', pan_title: 'Diez dioses, una directiva.', pan_sub: 'Apolo planifica. Atlas despacha. Los otros ocho poseen sus dominios, y las puertas siguen decidiendo.',
    god_apollo: 'Planificación y arquitectura', god_atlas: 'Orquestación y ejecución', god_artemis: 'Seguridad y auditoría', god_athena: 'Frontend y diseño', god_dionysus: 'QA y pruebas',
    god_hephaestus: 'Código backend', god_hermes: 'Integraciones y MCPs', god_persephone: 'Datos y persistencia', god_prometheus: 'DevOps y CI/CD', god_callimachus: 'Curaduría del cofre',
    rec_eyebrow: '03 — las evidencias', rec_title: 'Los números llevan una etiqueta.', rec_sub: 'Medidos en la máquina de release, no narrados. La guía lleva el ledger completo.',
    rec_1: 'suites herméticas verdes', rec_2: 'puertas deterministas de release', rec_3: 'elementos de menú declaran pilar o puerto', rec_4: 'carriles asignados fuera del catálogo', rec_tag: 'MEDIDO',
    fin_eyebrow: 'la máquina viva', fin_title: 'Declara la intención.', fin_body: 'Un archivo HTML lleva la guía, los costes, la hoja de ruta y el intercambio comunitario. La máquina ya está en marcha.', fin_cta: 'Entrar en la misión',
    foot_mission: 'Misión', foot_privacy: 'Privacidad',
    priv_title: 'Privacidad, sin rodeos.', priv_body: 'Sin analítica, sin cookies de seguimiento, sin cuenta. Solo el idioma y este consentimiento viven en localStorage; la app es local-first y AGPL-3.0.', priv_more: 'Leer la política', priv_accept: 'Entendido',
    copy: 'Copiar', copied: 'Copiado'
  };
  var FR = {
    title: 'OLYMPUS — dix dieux, une machine vivante', desc: "OLYMPUS transforme l'intention humaine en exécution vérifiée, dans un budget. Installez sur Linux, Windows via WSL2, ou une VM Linux sur macOS. Open source, AGPL-3.0.",
    skip: 'Aller au contenu', loading: 'Chargement du panthéon', language: 'Langue',
    nav_install: 'Installer', nav_walk: 'Le chemin', nav_pantheon: 'Panthéon', nav_receipts: 'Preuves', nav_download: 'Télécharger',
    hero_a: "Déclarez l'intention.", hero_b: 'La machine vérifie.', hero_lead: "OLYMPUS transforme l'intention humaine en exécution vérifiée. Dix dieux planifient, distribuent et prouvent le travail — portes déterministes d'abord, jugement coûteux seulement sur ce qui a survécu, et un budget qui ne déborde jamais.",
    hero_download: 'Télécharger la dernière version', hero_guide: 'Lire le guide vivant', hero_battery: 'suites vertes', hero_hygiene: 'portes de release', hero_langs: 'langues', orbit_alt: "La marque orbitale d'OLYMPUS",
    install_eyebrow: '00 — installer', install_title: 'De zéro au panthéon.', install_sub: "L'app est un AppImage Linux x86_64. Windows l'exécute via WSL2 ; macOS dans une VM Linux. Sans compte, sans télémétrie.",
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · VM Linux',
    linux_1t: "Téléchargez l'AppImage", linux_1p: "Ouvrez la dernière version et prenez l'AppImage Linux x86_64. Sans Node.js, sans gestionnaire de paquets.", linux_2t: 'Rendez-le exécutable', linux_3t: 'Exécutez-le',
    linux_note: 'Au premier lancement, connectez un fournisseur dans OpenCode. La voie gratuite est un modèle local (Ollama, LM Studio, vLLM ou llama.cpp).',
    win_1t: 'Installez WSL2', win_1p: 'Windows 10/11 avec virtualisation. WSLg fournit l’affichage ; aucun serveur X nécessaire.', win_2t: 'Préparez Ubuntu', win_3t: 'Lancez le build Linux',
    win_3p: "Téléchargez l'AppImage dans Ubuntu, chmod +x puis exécutez. Windows natif n'est pas encore une cible — WSL2 est la porte supportée.", win_note: "WSL n'existe que sur Windows. Sur macOS, utilisez une VM Linux.",
    mac_1t: 'Créez une VM Linux', mac_1p: 'Installez UTM ou OrbStack et créez une machine Ubuntu 24.04 arm64/x86_64. WSL n’existe pas sur macOS.', mac_2t: 'Installez le runtime', mac_3t: "Exécutez l'AppImage",
    mac_3p: "Téléchargez l'AppImage Linux x86_64 dans la VM, chmod +x puis exécutez. Aucun build macOS natif n'est encore livré.", mac_note: "Apple Silicon a besoin d'une VM Linux x86_64 émulée pour l'AppImage actuel.",
    src_title: 'Ou exécutez depuis les sources', src_body: 'Node.js 22 LTS. La première commande initialise une fois le cache d’en-têtes de node-gyp ; ensuite, no-op.',
    rel_latest: 'Dernière version', rel_download: "Télécharger l'AppImage", rel_notes: 'Notes de version', rel_patch: 'Patch notes dans le guide',
    walk_eyebrow: '01 — le chemin', walk_title: 'Entrée : intention. Sortie : artefacts vérifiés.', walk_sub: 'Une colonne déterministe parcourt des hops à taille de planificateur. Aucune approbation par hop ; la vérification décide.',
    walk_1t: "Déclarez l'intention", walk_1p: 'Un contrat, pas un prompt : quatre questions, mode explicite, critères d’acceptation et contraintes dures avant tout code.',
    walk_2t: 'La colonne marche', walk_2p: 'Petits hops sur la bonne voie, artefacts sur disque, un seul écrivain par surface. Le chemin reprend depuis le disque, jamais depuis une affirmation narrée.',
    walk_3t: 'La vérification décide', walk_3p: 'Portes déterministes d’abord (~0 $). Jugement coûteux seulement sur ce qui a survécu. Une porte verte est la seule affirmation de succès.',
    pan_eyebrow: '02 — le panthéon', pan_title: 'Dix dieux, une directive.', pan_sub: 'Apollon planifie. Atlas distribue. Les huit autres possèdent leurs domaines — et les portes décident encore.',
    god_apollo: 'Planification et architecture', god_atlas: 'Orchestration et exécution', god_artemis: 'Sécurité et audit', god_athena: 'Frontend et design', god_dionysus: 'QA et tests',
    god_hephaestus: 'Code backend', god_hermes: 'Intégrations et MCPs', god_persephone: 'Données et persistance', god_prometheus: 'DevOps et CI/CD', god_callimachus: 'Curation du coffre',
    rec_eyebrow: '03 — les preuves', rec_title: 'Les nombres portent une étiquette.', rec_sub: 'Mesurés sur la machine de release, pas narrés. Le guide porte le ledger complet.',
    rec_1: 'suites hermétiques vertes', rec_2: 'portes déterministes de release', rec_3: 'éléments de menu déclarent pilier ou port', rec_4: 'voies assignées hors catalogue', rec_tag: 'MESURÉ',
    fin_eyebrow: 'la machine vivante', fin_title: "Déclarez l'intention.", fin_body: 'Un fichier HTML porte le guide, les coûts, la feuille de route et l’échange communautaire. La machine tourne déjà.', fin_cta: 'Entrer dans la mission',
    foot_mission: 'Mission', foot_privacy: 'Confidentialité',
    priv_title: 'Confidentialité, simplement.', priv_body: 'Sans analytics, sans cookies de suivi, sans compte. Seules la langue et ce consentement vivent dans localStorage ; l’app est local-first et AGPL-3.0.', priv_more: 'Lire la politique', priv_accept: 'Compris',
    copy: 'Copier', copied: 'Copié'
  };
  var DE = {
    title: 'OLYMPUS — zehn Götter, eine lebende Maschine', desc: 'OLYMPUS verwandelt menschliche Absicht in verifizierte Ausführung — innerhalb eines Budgets. Installation auf Linux, Windows via WSL2 oder einer Linux-VM auf macOS. Open Source, AGPL-3.0.',
    skip: 'Zum Inhalt', loading: 'Das Pantheon lädt', language: 'Sprache',
    nav_install: 'Installieren', nav_walk: 'Der Weg', nav_pantheon: 'Pantheon', nav_receipts: 'Belege', nav_download: 'Herunterladen',
    hero_a: 'Absicht erklären.', hero_b: 'Die Maschine verifiziert.', hero_lead: 'OLYMPUS verwandelt menschliche Absicht in verifizierte Ausführung. Zehn Götter planen, verteilen und beweisen die Arbeit — deterministische Gates zuerst, teures Urteil nur für das, was sie überlebt hat, und ein Budget, das nie überschritten wird.',
    hero_download: 'Neueste Version herunterladen', hero_guide: 'Den lebenden Guide lesen', hero_battery: 'Suites grün', hero_hygiene: 'Release-Gates', hero_langs: 'Sprachen', orbit_alt: 'Die OLYMPUS-Orbit-Marke',
    install_eyebrow: '00 — installieren', install_title: 'Von null zum Pantheon.', install_sub: 'Die App ist ein Linux-x86_64-AppImage. Windows führt es über WSL2 aus; macOS in einer Linux-VM. Kein Konto, keine Telemetrie.',
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · Linux-VM',
    linux_1t: 'AppImage herunterladen', linux_1p: 'Öffne die neueste Version und nimm das Linux-x86_64-AppImage. Kein Node.js, kein Paketmanager.', linux_2t: 'Ausführbar machen', linux_3t: 'Starten',
    linux_note: 'Beim ersten Start einen Anbieter in OpenCode verbinden. Der kostenlose Weg ist ein lokales Modell (Ollama, LM Studio, vLLM oder llama.cpp).',
    win_1t: 'WSL2 installieren', win_1p: 'Windows 10/11 mit Virtualisierung. WSLg liefert die Anzeige; kein X-Server nötig.', win_2t: 'Ubuntu vorbereiten', win_3t: 'Linux-Build starten',
    win_3p: 'Lade das AppImage in Ubuntu, chmod +x und starte es. Natives Windows ist noch kein Ziel — WSL2 ist die unterstützte Tür.', win_note: 'WSL gibt es nur unter Windows. Unter macOS eine Linux-VM verwenden.',
    mac_1t: 'Linux-VM erstellen', mac_1p: 'Installiere UTM oder OrbStack und erstelle eine Ubuntu-24.04-Maschine (arm64/x86_64). WSL gibt es unter macOS nicht.', mac_2t: 'Runtime installieren', mac_3t: 'AppImage starten',
    mac_3p: 'Lade das Linux-x86_64-AppImage in der VM, chmod +x und starte es. Ein nativer macOS-Build wird noch nicht ausgeliefert.', mac_note: 'Apple Silicon braucht für das aktuelle AppImage eine emulierte x86_64-Linux-VM.',
    src_title: 'Oder aus dem Quellcode starten', src_body: 'Node.js 22 LTS. Der erste Befehl füllt einmal den node-gyp-Header-Cache; danach ist er ein No-op.',
    rel_latest: 'Neueste Version', rel_download: 'AppImage herunterladen', rel_notes: 'Release Notes', rel_patch: 'Patch Notes im Guide',
    walk_eyebrow: '01 — der Weg', walk_title: 'Absicht hinein. Verifizierte Artefakte hinaus.', walk_sub: 'Eine deterministische Wirbelsäule geht planergroße Hops. Keine Freigabe pro Hop; die Verifikation entscheidet.',
    walk_1t: 'Absicht erklären', walk_1p: 'Ein Vertrag, kein Prompt: vier Fragen, expliziter Modus, Abnahmekriterien und harte Randbedingungen vor jedem Code.',
    walk_2t: 'Die Wirbelsäule geht', walk_2p: 'Kleine Hops auf der richtigen Spur, Artefakte auf der Platte, ein Schreiber pro Oberfläche. Der Weg wird von der Platte fortgesetzt, nie von einer erzählten Behauptung.',
    walk_3t: 'Verifikation entscheidet', walk_3p: 'Deterministische Gates zuerst (~$0). Teures Urteil nur für das, was sie überlebt hat. Ein grünes Gate ist die einzige Erfolgsaussage.',
    pan_eyebrow: '02 — das Pantheon', pan_title: 'Zehn Götter, eine Direktive.', pan_sub: 'Apollo plant. Atlas verteilt. Die anderen acht besitzen ihre Domänen — und die Gates entscheiden weiterhin.',
    god_apollo: 'Planung & Architektur', god_atlas: 'Orchestrierung & Ausführung', god_artemis: 'Sicherheit & Audit', god_athena: 'Frontend & Design', god_dionysus: 'QA & Tests',
    god_hephaestus: 'Backend-Code', god_hermes: 'Integrationen & MCPs', god_persephone: 'Daten & Persistenz', god_prometheus: 'DevOps & CI/CD', god_callimachus: 'Vault-Kuration',
    rec_eyebrow: '03 — die Belege', rec_title: 'Zahlen tragen ein Etikett.', rec_sub: 'Gemessen auf dem Release-Host, nicht erzählt. Der Guide trägt das vollständige Ledger.',
    rec_1: 'hermetische Batterie-Suites grün', rec_2: 'deterministische Release-Gates', rec_3: 'Menüpunkte nennen Pfeiler oder Port', rec_4: 'zugewiesene Lanes außerhalb des Katalogs', rec_tag: 'GEMESSEN',
    fin_eyebrow: 'die lebende Maschine', fin_title: 'Absicht erklären.', fin_body: 'Eine HTML-Datei trägt den Guide, die Kosten, die Roadmap und den Community-Austausch. Die Maschine läuft bereits.', fin_cta: 'Mission betreten',
    foot_mission: 'Mission', foot_privacy: 'Datenschutz',
    priv_title: 'Datenschutz, klar gesagt.', priv_body: 'Keine Analytics, keine Tracking-Cookies, kein Konto. Nur Sprache und diese Zustimmung liegen im localStorage; die App ist local-first und AGPL-3.0.', priv_more: 'Richtlinie lesen', priv_accept: 'Verstanden',
    copy: 'Kopieren', copied: 'Kopiert'
  };
  var JA = {
    title: 'OLYMPUS — 十柱の神々、ひとつの生きた機械', desc: 'OLYMPUS は人間の意図を検証済みの実行に変えます。予算内で。Linux、WSL2 経由の Windows、macOS 上の Linux VM にインストール。オープンソース、AGPL-3.0。',
    skip: 'コンテンツへ', loading: 'パンテオンを読み込み中', language: '言語',
    nav_install: 'インストール', nav_walk: '歩み', nav_pantheon: 'パンテオン', nav_receipts: '証拠', nav_download: 'ダウンロード',
    hero_a: '意図を宣言する。', hero_b: '機械が検証する。', hero_lead: 'OLYMPUS は人間の意図を検証済みの実行に変えます。十柱の神々が計画・派遣・証明し、決定論的ゲートを最初に通し、高価な判断は生き残ったものだけに使い、予算は決して超えません。',
    hero_download: '最新リリースをダウンロード', hero_guide: '生きたガイドを読む', hero_battery: 'スイート成功', hero_hygiene: 'リリースゲート', hero_langs: '言語', orbit_alt: 'OLYMPUS のオービットマーク',
    install_eyebrow: '00 — インストール', install_title: 'ゼロからパンテオンへ。', install_sub: 'アプリは Linux x86_64 の AppImage です。Windows は WSL2、macOS は Linux VM で実行します。アカウントもテレメトリもありません。',
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · Linux VM',
    linux_1t: 'AppImage をダウンロード', linux_1p: '最新リリースから Linux x86_64 の AppImage を取得します。Node.js もパッケージマネージャも不要です。', linux_2t: '実行権限を付与', linux_3t: '実行',
    linux_note: '初回起動時に OpenCode 内でプロバイダーを接続します。ゼロコストの道はローカルモデル（Ollama、LM Studio、vLLM、llama.cpp）です。',
    win_1t: 'WSL2 をインストール', win_1p: '仮想化が有効な Windows 10/11。WSLg が画面を提供するため X サーバーは不要です。', win_2t: 'Ubuntu を準備', win_3t: 'Linux ビルドを実行',
    win_3p: 'Ubuntu 内で AppImage をダウンロードし、chmod +x して実行します。ネイティブ Windows はまだ対象外で、WSL2 がサポートされた入口です。', win_note: 'WSL は Windows 専用です。macOS では Linux VM を使ってください。',
    mac_1t: 'Linux VM を作成', mac_1p: 'UTM または OrbStack をインストールし、Ubuntu 24.04（arm64/x86_64）を作成します。WSL は macOS に存在しません。', mac_2t: 'ランタイムをインストール', mac_3t: 'AppImage を実行',
    mac_3p: 'VM 内で Linux x86_64 の AppImage をダウンロードし、chmod +x して実行します。ネイティブ macOS ビルドはまだ出荷されていません。', mac_note: 'Apple Silicon では現在の AppImage 用にエミュレートされた x86_64 Linux VM が必要です。',
    src_title: 'またはソースから実行', src_body: 'Node.js 22 LTS。最初のコマンドは node-gyp のヘッダーキャッシュを一度だけ初期化します。以降は no-op です。',
    rel_latest: '最新リリース', rel_download: 'AppImage をダウンロード', rel_notes: 'リリースノート', rel_patch: 'ガイドのパッチノート',
    walk_eyebrow: '01 — 歩み', walk_title: '意図を入れ、検証済みの成果物を出す。', walk_sub: '決定論的な背骨がプランナーサイズのホップを歩きます。ホップごとの承認はなく、検証が決めます。',
    walk_1t: '意図を宣言', walk_1p: 'プロンプトではなく契約：四つの質問、明示モード、受け入れ基準、厳格な制約をコードの前に。',
    walk_2t: '背骨が歩く', walk_2p: '正しいレーンで小さなホップ、成果物はディスクへ、書き込みは面ごとに一人。歩みは語られた主張ではなくディスクから再開します。',
    walk_3t: '検証が決める', walk_3p: '決定論的ゲートが先（約$0）。高価な判断は生き残ったものだけに。緑のゲートだけが成功の主張です。',
    pan_eyebrow: '02 — パンテオン', pan_title: '十柱の神々、ひとつの指令。', pan_sub: 'アポロンが計画し、アトラスが派遣します。他の八柱が領域を担い、ゲートが依然として決めます。',
    god_apollo: '計画とアーキテクチャ', god_atlas: 'オーケストレーションと実行', god_artemis: 'セキュリティと監査', god_athena: 'フロントエンドとデザイン', god_dionysus: 'QA とテスト',
    god_hephaestus: 'バックエンドコード', god_hermes: '統合と MCP', god_persephone: 'データと永続化', god_prometheus: 'DevOps と CI/CD', god_callimachus: 'ヴォールト管理',
    rec_eyebrow: '03 — 証拠', rec_title: '数字にはタグが付く。', rec_sub: 'リリースホストで測定され、語られません。完全な台帳はガイドにあります。',
    rec_1: 'hermetic バッテリースイート成功', rec_2: '決定論的リリースゲート', rec_3: 'メニュー項目が柱またはポートを宣言', rec_4: 'カタログ外の割り当てレーン', rec_tag: '測定済み',
    fin_eyebrow: '生きた機械', fin_title: '意図を宣言する。', fin_body: 'ひとつの HTML ファイルがガイド、コスト、ロードマップ、コミュニティ交換を運びます。機械はすでに動いています。', fin_cta: 'ミッションへ',
    foot_mission: 'ミッション', foot_privacy: 'プライバシー',
    priv_title: 'プライバシーを率直に。', priv_body: '分析も追跡 Cookie もアカウントもありません。言語とこの同意だけが localStorage に保存され、アプリは local-first で AGPL-3.0 です。', priv_more: 'ポリシーを読む', priv_accept: '了解',
    copy: 'コピー', copied: 'コピー済み'
  };
  var ZH = {
    title: 'OLYMPUS — 十位神祇，一台活的机器', desc: 'OLYMPUS 将人类意图转化为经过验证的执行——并在预算之内。可在 Linux、通过 WSL2 的 Windows，或 macOS 上的 Linux 虚拟机中安装。开源，AGPL-3.0。',
    skip: '跳到内容', loading: '正在加载万神殿', language: '语言',
    nav_install: '安装', nav_walk: '路径', nav_pantheon: '万神殿', nav_receipts: '证据', nav_download: '下载',
    hero_a: '声明意图。', hero_b: '机器验证。', hero_lead: 'OLYMPUS 将人类意图转化为经过验证的执行。十位神祇规划、调度并证明工作——先走确定性门禁，昂贵的判断只留给通过门禁的产物，预算永不越界。',
    hero_download: '下载最新版本', hero_guide: '阅读活的指南', hero_battery: '测试套件通过', hero_hygiene: '发布门禁', hero_langs: '种语言', orbit_alt: 'OLYMPUS 轨道标志',
    install_eyebrow: '00 — 安装', install_title: '从零到万神殿。', install_sub: '应用以 Linux x86_64 AppImage 形式发布。Windows 通过 WSL2 运行；macOS 在 Linux 虚拟机内运行。无账户，无遥测。',
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · Linux 虚拟机',
    linux_1t: '下载 AppImage', linux_1p: '打开最新版本并取得 Linux x86_64 AppImage。无需 Node.js，无需包管理器。', linux_2t: '赋予执行权限', linux_3t: '运行',
    linux_note: '首次运行时，在 OpenCode 内连接提供商。零成本路径是本地模型（Ollama、LM Studio、vLLM 或 llama.cpp）。',
    win_1t: '安装 WSL2', win_1p: 'Windows 10/11 并启用虚拟化。WSLg 提供显示，无需 X 服务器。', win_2t: '准备 Ubuntu', win_3t: '运行 Linux 构建',
    win_3p: '在 Ubuntu 内下载 AppImage，chmod +x 后运行。原生 Windows 尚不是发布目标——WSL2 是受支持的门。', win_note: 'WSL 仅限 Windows。macOS 请使用 Linux 虚拟机。',
    mac_1t: '创建 Linux 虚拟机', mac_1p: '安装 UTM 或 OrbStack，创建 Ubuntu 24.04（arm64/x86_64）机器。WSL 不存在于 macOS。', mac_2t: '安装运行时', mac_3t: '运行 AppImage',
    mac_3p: '在虚拟机内下载 Linux x86_64 AppImage，chmod +x 后运行。目前尚未发布原生 macOS 构建。', mac_note: 'Apple Silicon 需要模拟的 x86_64 Linux 虚拟机来运行当前 AppImage。',
    src_title: '或从源码运行', src_body: 'Node.js 22 LTS。第一条命令只初始化一次 node-gyp 头文件缓存；之后是空操作。',
    rel_latest: '最新版本', rel_download: '下载 AppImage', rel_notes: '发布说明', rel_patch: '指南中的补丁说明',
    walk_eyebrow: '01 — 路径', walk_title: '输入意图，输出经验证的产物。', walk_sub: '确定性脊柱走过规划器规模的跳跃。没有逐跳审批；验证决定一切。',
    walk_1t: '声明意图', walk_1p: '是契约而非提示：四个问题、明确模式、验收标准和硬约束，先于任何代码。',
    walk_2t: '脊柱行走', walk_2p: '在正确的通道上进行小跳跃，产物落盘，每个表面只有一个写入者。路径从磁盘恢复，绝不从叙述性声明恢复。',
    walk_3t: '验证决定', walk_3p: '先走确定性门禁（约 $0）。昂贵的判断只用于通过门禁的产物。只有绿色门禁才是成功声明。',
    pan_eyebrow: '02 — 万神殿', pan_title: '十位神祇，一条指令。', pan_sub: '阿波罗规划，阿特拉斯调度。其余八位掌管各自领域——门禁仍然决定。',
    god_apollo: '规划与架构', god_atlas: '编排与执行', god_artemis: '安全与审计', god_athena: '前端与设计', god_dionysus: 'QA 与测试',
    god_hephaestus: '后端代码', god_hermes: '集成与 MCP', god_persephone: '数据与持久化', god_prometheus: 'DevOps 与 CI/CD', god_callimachus: '宝库管理',
    rec_eyebrow: '03 — 证据', rec_title: '数字带有标签。', rec_sub: '在发布主机上测量，而非叙述。完整账本在指南中。',
    rec_1: '密封测试套件通过', rec_2: '确定性发布门禁', rec_3: '菜单项声明支柱或端口', rec_4: '目录外被分配的通道', rec_tag: '已测量',
    fin_eyebrow: '活的机器', fin_title: '声明意图。', fin_body: '一个 HTML 文件承载指南、成本、路线图和社区交换。机器已经在运行。', fin_cta: '进入任务',
    foot_mission: '任务', foot_privacy: '隐私',
    priv_title: '隐私，直说。', priv_body: '没有分析，没有跟踪 Cookie，没有账户。只有语言和此同意保存在 localStorage；应用是本地优先且采用 AGPL-3.0。', priv_more: '阅读政策', priv_accept: '明白',
    copy: '复制', copied: '已复制'
  };
  var AR = {
    title: 'OLYMPUS — عشرة آلهة، آلة حيّة', desc: 'يحوّل OLYMPUS الإرادة البشرية إلى تنفيذ مُتحقَّق منه — ضمن ميزانية. ثبّته على Linux، أو Windows عبر WSL2، أو جهاز Linux افتراضي على macOS. مفتوح المصدر، AGPL-3.0.',
    skip: 'إلى المحتوى', loading: 'جارٍ تحميل البانثيون', language: 'اللغة',
    nav_install: 'التثبيت', nav_walk: 'المسار', nav_pantheon: 'البانثيون', nav_receipts: 'الأدلة', nav_download: 'تنزيل',
    hero_a: 'أعلن النية.', hero_b: 'الآلة تتحقّق.', hero_lead: 'يحوّل OLYMPUS الإرادة البشرية إلى تنفيذ مُتحقَّق منه. عشرة آلهة يخطّطون ويرسلون ويثبتون العمل — بوابات حتمية أولًا، والحكم المكلف فقط لما نجا منها، وميزانية لا تتجاوز أبدًا.',
    hero_download: 'نزّل أحدث إصدار', hero_guide: 'اقرأ الدليل الحيّ', hero_battery: 'حزم ناجحة', hero_hygiene: 'بوابات الإصدار', hero_langs: 'لغات', orbit_alt: 'علامة OLYMPUS المدارية',
    install_eyebrow: '00 — التثبيت', install_title: 'من الصفر إلى البانثيون.', install_sub: 'التطبيق يأتي كـ AppImage لـ Linux x86_64. Windows يشغّله عبر WSL2؛ وmacOS داخل جهاز Linux افتراضي. بلا حساب، بلا تتبّع.',
    tab_linux: 'Linux', tab_windows: 'Windows · WSL2', tab_mac: 'macOS · جهاز Linux',
    linux_1t: 'نزّل AppImage', linux_1p: 'افتح أحدث إصدار وخُذ AppImage لـ Linux x86_64. بلا Node.js وبلا مدير حزم.', linux_2t: 'اجعله قابلًا للتنفيذ', linux_3t: 'شغّله',
    linux_note: 'عند أول تشغيل، صِل مزوّدًا داخل OpenCode. مسار التكلفة الصفرية هو نموذج محلي (Ollama أو LM Studio أو vLLM أو llama.cpp).',
    win_1t: 'ثبّت WSL2', win_1p: 'Windows 10/11 مع المحاكاة الافتراضية. يوفّر WSLg العرض؛ لا حاجة لخادم X.', win_2t: 'جهّز Ubuntu', win_3t: 'شغّل بناء Linux',
    win_3p: 'نزّل AppImage داخل Ubuntu ثم chmod +x وشغّله. Windows الأصلي ليس هدفًا بعد — WSL2 هو الباب المدعوم.', win_note: 'WSL خاص بـ Windows فقط. على macOS استخدم جهاز Linux افتراضيًا.',
    mac_1t: 'أنشئ جهاز Linux افتراضيًا', mac_1p: 'ثبّت UTM أو OrbStack وأنشئ جهاز Ubuntu 24.04 (arm64/x86_64). WSL غير موجود على macOS.', mac_2t: 'ثبّت وقت التشغيل', mac_3t: 'شغّل AppImage',
    mac_3p: 'نزّل AppImage لـ Linux x86_64 داخل الجهاز، ثم chmod +x وشغّله. لا يوجد بناء macOS أصلي بعد.', mac_note: 'يحتاج Apple Silicon إلى جهاز Linux x86_64 مُحاكى لتشغيل AppImage الحالي.',
    src_title: 'أو شغّله من المصدر', src_body: 'Node.js 22 LTS. الأمر الأول يهيّئ ذاكرة رؤوس node-gyp مرة واحدة؛ بعده لا يفعل شيئًا.',
    rel_latest: 'أحدث إصدار', rel_download: 'نزّل AppImage', rel_notes: 'ملاحظات الإصدار', rel_patch: 'ملاحظات التصحيح في الدليل',
    walk_eyebrow: '01 — المسار', walk_title: 'النية تدخل. المخرجات المتحقَّقة تخرج.', walk_sub: 'عمود فقري حتمي يسير خطوات بحجم المخطِّط. لا موافقة لكل خطوة؛ التحقّق يقرّر.',
    walk_1t: 'أعلن النية', walk_1p: 'عقد لا مطالبة: أربعة أسئلة، نمط صريح، معايير قبول وقيود صارمة قبل أي كود.',
    walk_2t: 'العمود الفقري يسير', walk_2p: 'خطوات صغيرة على المسار الصحيح، مخرجات على القرص، كاتب واحد لكل سطح. يستأنف المسار من القرص، لا من ادعاء مرويّ.',
    walk_3t: 'التحقّق يقرّر', walk_3p: 'بوابات حتمية أولًا (~$0). الحكم المكلف فقط لما نجا منها. البوابة الخضراء هي ادعاء النجاح الوحيد.',
    pan_eyebrow: '02 — البانثيون', pan_title: 'عشرة آلهة، توجيه واحد.', pan_sub: 'أبولو يخطّط. أطلس يرسل. الثمانية الآخرون يملكون مجالاتهم — والبوابات ما زالت تقرّر.',
    god_apollo: 'التخطيط والهندسة', god_atlas: 'التنسيق والتنفيذ', god_artemis: 'الأمن والتدقيق', god_athena: 'الواجهة والتصميم', god_dionysus: 'الجودة والاختبار',
    god_hephaestus: 'كود الخلفية', god_hermes: 'التكاملات وMCP', god_persephone: 'البيانات والاستمرارية', god_prometheus: 'DevOps وCI/CD', god_callimachus: 'أمانة الخزنة',
    rec_eyebrow: '03 — الأدلة', rec_title: 'الأرقام تحمل وسمًا.', rec_sub: 'مقيسة على مضيف الإصدار، لا مرويّة. الدليل يحمل السجل الكامل.',
    rec_1: 'حزم اختبار محكمة ناجحة', rec_2: 'بوابات إصدار حتمية', rec_3: 'عناصر القائمة تعلن ركنًا أو منفذًا', rec_4: 'مسارات مُسنَدة خارج الكتالوج', rec_tag: 'مقيس',
    fin_eyebrow: 'الآلة الحيّة', fin_title: 'أعلن النية.', fin_body: 'ملف HTML واحد يحمل الدليل والتكاليف وخارطة الطريق وتبادل المجتمع. الآلة تعمل بالفعل.', fin_cta: 'ادخل المهمة',
    foot_mission: 'المهمة', foot_privacy: 'الخصوصية',
    priv_title: 'الخصوصية بصراحة.', priv_body: 'لا تحليلات، لا كوكيز تتبّع، لا حساب. فقط اللغة وهذا الموافقة في localStorage؛ التطبيق محلي أولًا وAGPL-3.0.', priv_more: 'اقرأ السياسة', priv_accept: 'فهمت',
    copy: 'نسخ', copied: 'تم النسخ'
  };
  var W = {
    en: {
      wiz_platform: 'Platform', wiz_download: 'Download', wiz_install: 'Install', wiz_connect: 'Connect',
      dl_direct: 'Direct download', dl_button: 'Download AppImage', dl_version: 'Version', dl_sha: 'SHA-256', dl_all: 'All releases',
      dl_note: 'Pinned to the tagged release. Verify the SHA-256 before running; this static page never serves the binary itself.',
      auth_eyebrow: '04 — connect', auth_title: 'Connect a subscription.', auth_sub: 'Auth happens inside OpenCode, on your machine. This static page never asks for a key.',
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: 'Local',
      auth_go_p: "Run the app's OpenCode, choose /connect and pick OpenCode Go. Paste the key or finish the device login in your terminal.",
      auth_zen_p: 'Same flow with OpenCode Zen: pay-as-you-go credits, explicit caps in Settings.',
      auth_local_p: 'No subscription: point OLYMPUS at Ollama, LM Studio, vLLM or llama.cpp and apply the local strategy.',
      auth_safe_t: 'No key on this page',
      auth_safe: 'OLYMPUS never receives or stores your provider key. OpenCode keeps it locally in ~/.local/share/opencode/auth.json; model calls go directly to the provider.'
    },
    pt: {
      wiz_platform: 'Plataforma', wiz_download: 'Baixar', wiz_install: 'Instalar', wiz_connect: 'Conectar',
      dl_direct: 'Download direto', dl_button: 'Baixar AppImage', dl_version: 'Versão', dl_sha: 'SHA-256', dl_all: 'Todas as versões',
      dl_note: 'Fixado na versão tagueada. Verifique o SHA-256 antes de executar; esta página estática nunca serve o binário.',
      auth_eyebrow: '04 — conectar', auth_title: 'Conecte uma assinatura.', auth_sub: 'A autenticação acontece dentro do OpenCode, na sua máquina. Esta página estática nunca pede uma chave.',
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: 'Local',
      auth_go_p: 'Abra o OpenCode do app, escolha /connect e selecione OpenCode Go. Cole a chave ou conclua o login no seu terminal.',
      auth_zen_p: 'Mesmo fluxo com OpenCode Zen: créditos pay-as-you-go, tetos explícitos em Settings.',
      auth_local_p: 'Sem assinatura: aponte o OLYMPUS para Ollama, LM Studio, vLLM ou llama.cpp e aplique a estratégia local.',
      auth_safe_t: 'Nenhuma chave nesta página',
      auth_safe: 'O OLYMPUS nunca recebe nem guarda sua chave de provedor. O OpenCode a mantém localmente em ~/.local/share/opencode/auth.json; as chamadas vão direto ao provedor.'
    },
    es: {
      wiz_platform: 'Plataforma', wiz_download: 'Descargar', wiz_install: 'Instalar', wiz_connect: 'Conectar',
      dl_direct: 'Descarga directa', dl_button: 'Descargar AppImage', dl_version: 'Versión', dl_sha: 'SHA-256', dl_all: 'Todas las versiones',
      dl_note: 'Fijado a la versión etiquetada. Verifica el SHA-256 antes de ejecutar; esta página estática nunca sirve el binario.',
      auth_eyebrow: '04 — conectar', auth_title: 'Conecta una suscripción.', auth_sub: 'La autenticación ocurre dentro de OpenCode, en tu máquina. Esta página estática nunca pide una clave.',
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: 'Local',
      auth_go_p: 'Abre el OpenCode de la app, elige /connect y selecciona OpenCode Go. Pega la clave o completa el login en tu terminal.',
      auth_zen_p: 'Mismo flujo con OpenCode Zen: créditos pay-as-you-go, límites explícitos en Settings.',
      auth_local_p: 'Sin suscripción: apunta OLYMPUS a Ollama, LM Studio, vLLM o llama.cpp y aplica la estrategia local.',
      auth_safe_t: 'Ninguna clave en esta página',
      auth_safe: 'OLYMPUS nunca recibe ni guarda tu clave de proveedor. OpenCode la mantiene localmente en ~/.local/share/opencode/auth.json; las llamadas van directas al proveedor.'
    },
    fr: {
      wiz_platform: 'Plateforme', wiz_download: 'Télécharger', wiz_install: 'Installer', wiz_connect: 'Connecter',
      dl_direct: 'Téléchargement direct', dl_button: "Télécharger l'AppImage", dl_version: 'Version', dl_sha: 'SHA-256', dl_all: 'Toutes les versions',
      dl_note: 'Épinglé à la version taguée. Vérifiez le SHA-256 avant exécution ; cette page statique ne sert jamais le binaire.',
      auth_eyebrow: '04 — connecter', auth_title: 'Connectez un abonnement.', auth_sub: "L'authentification se fait dans OpenCode, sur votre machine. Cette page statique ne demande jamais de clé.",
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: 'Local',
      auth_go_p: "Ouvrez l'OpenCode de l'app, choisissez /connect et sélectionnez OpenCode Go. Collez la clé ou terminez le login dans votre terminal.",
      auth_zen_p: 'Même flux avec OpenCode Zen : crédits pay-as-you-go, plafonds explicites dans Settings.',
      auth_local_p: 'Sans abonnement : pointez OLYMPUS vers Ollama, LM Studio, vLLM ou llama.cpp et appliquez la stratégie locale.',
      auth_safe_t: 'Aucune clé sur cette page',
      auth_safe: "OLYMPUS ne reçoit ni ne stocke votre clé de fournisseur. OpenCode la garde localement dans ~/.local/share/opencode/auth.json ; les appels vont directement au fournisseur."
    },
    de: {
      wiz_platform: 'Plattform', wiz_download: 'Herunterladen', wiz_install: 'Installieren', wiz_connect: 'Verbinden',
      dl_direct: 'Direkter Download', dl_button: 'AppImage herunterladen', dl_version: 'Version', dl_sha: 'SHA-256', dl_all: 'Alle Versionen',
      dl_note: 'An die getaggte Version gebunden. Prüfe die SHA-256 vor dem Start; diese statische Seite liefert nie die Binärdatei aus.',
      auth_eyebrow: '04 — verbinden', auth_title: 'Ein Abo verbinden.', auth_sub: 'Die Anmeldung passiert in OpenCode, auf deiner Maschine. Diese statische Seite fragt nie nach einem Schlüssel.',
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: 'Lokal',
      auth_go_p: 'Öffne das OpenCode der App, wähle /connect und OpenCode Go. Füge den Schlüssel ein oder schließe den Login im Terminal ab.',
      auth_zen_p: 'Gleicher Ablauf mit OpenCode Zen: Pay-as-you-go-Guthaben, explizite Limits in Settings.',
      auth_local_p: 'Kein Abo: richte OLYMPUS auf Ollama, LM Studio, vLLM oder llama.cpp und wende die lokale Strategie an.',
      auth_safe_t: 'Kein Schlüssel auf dieser Seite',
      auth_safe: 'OLYMPUS empfängt oder speichert deinen Provider-Schlüssel nie. OpenCode hält ihn lokal in ~/.local/share/opencode/auth.json; Modellaufrufe gehen direkt an den Anbieter.'
    },
    ja: {
      wiz_platform: 'プラットフォーム', wiz_download: 'ダウンロード', wiz_install: 'インストール', wiz_connect: '接続',
      dl_direct: '直接ダウンロード', dl_button: 'AppImage をダウンロード', dl_version: 'バージョン', dl_sha: 'SHA-256', dl_all: 'すべてのリリース',
      dl_note: 'タグ付きリリースに固定。実行前に SHA-256 を確認してください。この静的ページはバイナリを配信しません。',
      auth_eyebrow: '04 — 接続', auth_title: 'サブスクリプションを接続。', auth_sub: '認証はあなたのマシン上の OpenCode 内で行われます。この静的ページはキーを求めません。',
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: 'ローカル',
      auth_go_p: 'アプリの OpenCode を開き、/connect から OpenCode Go を選択。ターミナルでキーを貼り付けるかログインを完了します。',
      auth_zen_p: 'OpenCode Zen も同じ流れ：pay-as-you-go クレジット、Settings で明示的な上限。',
      auth_local_p: 'サブスクなし：OLYMPUS を Ollama、LM Studio、vLLM、llama.cpp に向け、ローカル戦略を適用します。',
      auth_safe_t: 'このページにキーはありません',
      auth_safe: 'OLYMPUS がプロバイダーキーを受け取ったり保存したりすることはありません。OpenCode が ~/.local/share/opencode/auth.json にローカル保存し、モデル呼び出しは直接プロバイダーへ送られます。'
    },
    zh: {
      wiz_platform: '平台', wiz_download: '下载', wiz_install: '安装', wiz_connect: '连接',
      dl_direct: '直接下载', dl_button: '下载 AppImage', dl_version: '版本', dl_sha: 'SHA-256', dl_all: '所有版本',
      dl_note: '固定到带标签的版本。运行前请校验 SHA-256；此静态页面从不托管二进制文件。',
      auth_eyebrow: '04 — 连接', auth_title: '连接订阅。', auth_sub: '认证在你机器上的 OpenCode 内完成。此静态页面从不索取密钥。',
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: '本地',
      auth_go_p: '打开应用的 OpenCode，选择 /connect，然后选 OpenCode Go。在终端粘贴密钥或完成登录。',
      auth_zen_p: 'OpenCode Zen 流程相同：按量付费额度，Settings 中有明确上限。',
      auth_local_p: '无订阅：将 OLYMPUS 指向 Ollama、LM Studio、vLLM 或 llama.cpp，并应用本地策略。',
      auth_safe_t: '此页面没有密钥',
      auth_safe: 'OLYMPUS 从不接收或存储你的提供商密钥。OpenCode 将其保存在本机 ~/.local/share/opencode/auth.json；模型调用直接发往提供商。'
    },
    ar: {
      wiz_platform: 'المنصة', wiz_download: 'تنزيل', wiz_install: 'تثبيت', wiz_connect: 'اتصال',
      dl_direct: 'تنزيل مباشر', dl_button: 'تنزيل AppImage', dl_version: 'الإصدار', dl_sha: 'SHA-256', dl_all: 'كل الإصدارات',
      dl_note: 'مثبّت على الإصدار الموسوم. تحقّق من SHA-256 قبل التشغيل؛ هذه الصفحة الثابتة لا تقدّم الملف الثنائي أبدًا.',
      auth_eyebrow: '04 — اتصال', auth_title: 'صِل اشتراكًا.', auth_sub: 'تحدث المصادقة داخل OpenCode على جهازك. هذه الصفحة الثابتة لا تطلب مفتاحًا أبدًا.',
      auth_go: 'OpenCode Go', auth_zen: 'OpenCode Zen', auth_local: 'محلي',
      auth_go_p: 'افتح OpenCode في التطبيق، اختر /connect ثم OpenCode Go. الصق المفتاح أو أكمل تسجيل الدخول في الطرفية.',
      auth_zen_p: 'نفس المسار مع OpenCode Zen: رصيد حسب الاستخدام وحدود صريحة في Settings.',
      auth_local_p: 'بلا اشتراك: وجّه OLYMPUS إلى Ollama أو LM Studio أو vLLM أو llama.cpp وطبّق الاستراتيجية المحلية.',
      auth_safe_t: 'لا مفتاح في هذه الصفحة',
      auth_safe: 'لا يستلم OLYMPUS مفتاح المزوّد أو يخزّنه أبدًا. يحتفظ به OpenCode محليًا في ~/.local/share/opencode/auth.json؛ ونداءات النماذج تذهب مباشرة إلى المزوّد.'
    }
  };
  W.en.foot_data='Data'; W.pt.foot_data='Dados'; W.es.foot_data='Datos'; W.fr.foot_data='Données'; W.de.foot_data='Daten'; W.ja.foot_data='データ'; W.zh.foot_data='数据'; W.ar.foot_data='البيانات';
  var FLOW = {
    en: { auth_step1: 'Run olympus opencode', auth_step2: 'Connect with /connect', auth_step3: 'Close OpenCode', auth_step4: 'Open OLYMPUS',
      auth_go_p: 'In OpenCode, run /connect and connect OpenCode Go. Close OpenCode, then open OLYMPUS.',
      auth_zen_p: 'In OpenCode, run /connect and connect OpenCode Zen. Close OpenCode, then open OLYMPUS.',
      auth_local_p: 'No subscription: install Ollama, LM Studio, vLLM or llama.cpp and choose Local in OLYMPUS. There is no account to connect.' },
    pt: { auth_step1: 'Execute olympus opencode', auth_step2: 'Conecte com /connect', auth_step3: 'Feche o OpenCode', auth_step4: 'Abra o OLYMPUS',
      auth_go_p: 'No OpenCode, rode /connect e conecte o OpenCode Go. Feche o OpenCode e abra o OLYMPUS.',
      auth_zen_p: 'No OpenCode, rode /connect e conecte o OpenCode Zen. Feche o OpenCode e abra o OLYMPUS.',
      auth_local_p: 'Sem assinatura: instale Ollama, LM Studio, vLLM ou llama.cpp e escolha Local no OLYMPUS. Não há conta para conectar.' },
    es: { auth_step1: 'Ejecuta olympus opencode', auth_step2: 'Conecta con /connect', auth_step3: 'Cierra OpenCode', auth_step4: 'Abre OLYMPUS',
      auth_go_p: 'En OpenCode, ejecuta /connect y conecta OpenCode Go. Cierra OpenCode y abre OLYMPUS.',
      auth_zen_p: 'En OpenCode, ejecuta /connect y conecta OpenCode Zen. Cierra OpenCode y abre OLYMPUS.',
      auth_local_p: 'Sin suscripción: instala Ollama, LM Studio, vLLM o llama.cpp y elige Local en OLYMPUS. No hay cuenta que conectar.' },
    fr: { auth_step1: 'Lancez olympus opencode', auth_step2: 'Connectez avec /connect', auth_step3: 'Fermez OpenCode', auth_step4: 'Ouvrez OLYMPUS',
      auth_go_p: 'Dans OpenCode, lancez /connect et connectez OpenCode Go. Fermez OpenCode, puis ouvrez OLYMPUS.',
      auth_zen_p: 'Dans OpenCode, lancez /connect et connectez OpenCode Zen. Fermez OpenCode, puis ouvrez OLYMPUS.',
      auth_local_p: "Sans abonnement : installez Ollama, LM Studio, vLLM ou llama.cpp et choisissez Local dans OLYMPUS. Aucun compte à connecter." },
    de: { auth_step1: 'olympus opencode starten', auth_step2: 'Mit /connect verbinden', auth_step3: 'OpenCode schließen', auth_step4: 'OLYMPUS öffnen',
      auth_go_p: 'Führe in OpenCode /connect aus und verbinde OpenCode Go. Schließe OpenCode und öffne OLYMPUS.',
      auth_zen_p: 'Führe in OpenCode /connect aus und verbinde OpenCode Zen. Schließe OpenCode und öffne OLYMPUS.',
      auth_local_p: 'Kein Abo: installiere Ollama, LM Studio, vLLM oder llama.cpp und wähle Lokal in OLYMPUS. Es gibt kein Konto zu verbinden.' },
    ja: { auth_step1: 'olympus opencode を実行', auth_step2: '/connect で接続', auth_step3: 'OpenCode を閉じる', auth_step4: 'OLYMPUS を開く',
      auth_go_p: 'OpenCode で /connect を実行し、OpenCode Go を接続します。OpenCode を閉じて OLYMPUS を開きます。',
      auth_zen_p: 'OpenCode で /connect を実行し、OpenCode Zen を接続します。OpenCode を閉じて OLYMPUS を開きます。',
      auth_local_p: 'サブスクなし：Ollama、LM Studio、vLLM、llama.cpp をインストールし、OLYMPUS で Local を選択します。接続するアカウントはありません。' },
    zh: { auth_step1: '运行 olympus opencode', auth_step2: '用 /connect 连接', auth_step3: '关闭 OpenCode', auth_step4: '打开 OLYMPUS',
      auth_go_p: '在 OpenCode 中运行 /connect 并连接 OpenCode Go。关闭 OpenCode，然后打开 OLYMPUS。',
      auth_zen_p: '在 OpenCode 中运行 /connect 并连接 OpenCode Zen。关闭 OpenCode，然后打开 OLYMPUS。',
      auth_local_p: '无订阅：安装 Ollama、LM Studio、vLLM 或 llama.cpp，并在 OLYMPUS 中选择 Local。无需连接账户。' },
    ar: { auth_step1: 'شغّل olympus opencode', auth_step2: 'اتصل عبر /connect', auth_step3: 'أغلق OpenCode', auth_step4: 'افتح OLYMPUS',
      auth_go_p: 'داخل OpenCode، شغّل /connect واربط OpenCode Go. أغلق OpenCode ثم افتح OLYMPUS.',
      auth_zen_p: 'داخل OpenCode، شغّل /connect واربط OpenCode Zen. أغلق OpenCode ثم افتح OLYMPUS.',
      auth_local_p: 'بلا اشتراك: ثبّت Ollama أو LM Studio أو vLLM أو llama.cpp واختر Local في OLYMPUS. لا يوجد حساب لربطه.' }
  };
  var I = { en: EN, pt: PT, es: ES, fr: FR, de: DE, ja: JA, zh: ZH, ar: AR };

  var BRAIN = {
    en: { nav_brain:'Brain', brain_eyebrow:'the brain', brain_title:'A brain that learns — and forgets on purpose.', brain_sub:'Four states, one maintenance rule: a brain without curation becomes noise. Compact Brain keeps the proven links and archives the rest.', brain_pure:'Pure', brain_medium:'Medium', brain_wise:'Wise', brain_addicted:'Addicted', brain_note_pure:'Few instincts, slow growth. The brain is quiet.', brain_note_medium:'The walk is learning. Proven links start to cluster.', brain_note_wise:'Curated: the proven links stay, the noise is archived. This is the Compact Brain target.', brain_note_addicted:'Too many instincts, no curation. The brain is loud; gates slow down. Compact it.', brain_compact:'Compact brain', brain_note_compact:'Compaction keeps the round-trip proof and archives the noise.' },
    pt: { nav_brain:'Cérebro', brain_eyebrow:'o cérebro', brain_title:'Um cérebro que aprende — e esquece de propósito.', brain_sub:'Quatro estados, uma regra de manutenção: um cérebro sem curadoria vira ruído. O Compact Brain mantém os vínculos provados e arquiva o resto.', brain_pure:'Puro', brain_medium:'Médio', brain_wise:'Sábio', brain_addicted:'Viciado', brain_note_pure:'Poucos instintos, crescimento lento. O cérebro está quieto.', brain_note_medium:'O caminho está aprendendo. Os vínculos provados começam a se agrupar.', brain_note_wise:'Curado: os vínculos provados ficam, o ruído vai para o arquivo. Este é o alvo do Compact Brain.', brain_note_addicted:'Instintos demais, nenhuma curadoria. O cérebro faz barulho; os gates desaceleram. Compacte.', brain_compact:'Compactar cérebro', brain_note_compact:'A compactação mantém a prova de ida e volta e arquiva o ruído.' },
    es: { nav_brain:'Cerebro', brain_eyebrow:'el cerebro', brain_title:'Un cerebro que aprende — y olvida a propósito.', brain_sub:'Cuatro estados, una regla de mantenimiento: un cerebro sin curaduría se vuelve ruido. Compact Brain conserva los vínculos probados y archiva el resto.', brain_pure:'Puro', brain_medium:'Medio', brain_wise:'Sabio', brain_addicted:'Adicto', brain_note_pure:'Pocos instintos, crecimiento lento. El cerebro está en calma.', brain_note_medium:'El camino está aprendiendo. Los vínculos probados empiezan a agruparse.', brain_note_wise:'Curado: los vínculos probados se quedan, el ruido se archiva. Este es el objetivo de Compact Brain.', brain_note_addicted:'Demasiados instintos, sin curaduría. El cerebro hace ruido; las puertas se ralentizan. Compacta.', brain_compact:'Compactar cerebro', brain_note_compact:'La compactación conserva la prueba de ida y vuelta y archiva el ruido.' },
    fr: { nav_brain:'Cerveau', brain_eyebrow:'le cerveau', brain_title:'Un cerveau qui apprend — et oublie exprès.', brain_sub:'Quatre états, une règle de maintenance : un cerveau sans curation devient du bruit. Compact Brain garde les liens prouvés et archive le reste.', brain_pure:'Pur', brain_medium:'Moyen', brain_wise:'Sage', brain_addicted:'Accro', brain_note_pure:'Peu d’instincts, croissance lente. Le cerveau est calme.', brain_note_medium:'Le chemin apprend. Les liens prouvés commencent à se regrouper.', brain_note_wise:'Curé : les liens prouvés restent, le bruit est archivé. C’est la cible de Compact Brain.', brain_note_addicted:'Trop d’instincts, aucune curation. Le cerveau fait du bruit ; les portes ralentissent. Compactez.', brain_compact:'Compacter le cerveau', brain_note_compact:'La compaction garde la preuve aller-retour et archive le bruit.' },
    de: { nav_brain:'Gehirn', brain_eyebrow:'das Gehirn', brain_title:'Ein Gehirn, das lernt — und absichtlich vergisst.', brain_sub:'Vier Zustände, eine Wartungsregel: ein Gehirn ohne Kuration wird Rauschen. Compact Brain behält die bewiesenen Verbindungen und archiviert den Rest.', brain_pure:'Rein', brain_medium:'Mittel', brain_wise:'Weise', brain_addicted:'Süchtig', brain_note_pure:'Wenige Instinkte, langsames Wachstum. Das Gehirn ist ruhig.', brain_note_medium:'Der Weg lernt. Bewiesene Verbindungen beginnen zu clustern.', brain_note_wise:'Kuratiert: die bewiesenen Verbindungen bleiben, das Rauschen wird archiviert. Das ist das Ziel von Compact Brain.', brain_note_addicted:'Zu viele Instinkte, keine Kuration. Das Gehirn ist laut; die Gates werden langsam. Kompaktieren.', brain_compact:'Gehirn kompaktieren', brain_note_compact:'Die Kompaktierung behält den Round-Trip-Beweis und archiviert das Rauschen.' },
    ja: { nav_brain:'脳', brain_eyebrow:'脳', brain_title:'学び、意図的に忘れる脳。', brain_sub:'4 つの状態、1 つのメンテナンス規則：キュレーションのない脳はノイズになる。Compact Brain は証明されたリンクを残し、残りをアーカイブする。', brain_pure:'純粋', brain_medium:'中程度', brain_wise:'賢明', brain_addicted:'依存', brain_note_pure:'インスティンクトは少なく、成長はゆっくり。脳は静か。', brain_note_medium:'ウォークが学んでいる。証明されたリンクが集まり始める。', brain_note_wise:'キュレーション済み：証明されたリンクが残り、ノイズはアーカイブされる。これが Compact Brain の目標。', brain_note_addicted:'インスティンクトが多すぎてキュレーションがない。脳は騒がしく、ゲートは遅くなる。圧縮しよう。', brain_compact:'脳を圧縮', brain_note_compact:'圧縮はラウンドトリップの証明を保ち、ノイズをアーカイブする。' },
    zh: { nav_brain:'大脑', brain_eyebrow:'大脑', brain_title:'一个会学习、也会刻意遗忘的大脑。', brain_sub:'四种状态，一条维护规则：没有策展的大脑会变成噪音。Compact Brain 保留被证明的连接，归档其余部分。', brain_pure:'纯粹', brain_medium:'中等', brain_wise:'睿智', brain_addicted:'上瘾', brain_note_pure:'本能很少，增长缓慢。大脑很安静。', brain_note_medium:'行走正在学习。被证明的连接开始聚集。', brain_note_wise:'已策展：被证明的连接保留，噪音被归档。这就是 Compact Brain 的目标。', brain_note_addicted:'本能太多，没有策展。大脑很吵；门禁变慢。压缩它。', brain_compact:'压缩大脑', brain_note_compact:'压缩保留往返证明并归档噪音。' },
    ar: { nav_brain:'الدماغ', brain_eyebrow:'الدماغ', brain_title:'دماغ يتعلم — وينسى عن قصد.', brain_sub:'أربع حالات وقاعدة صيانة واحدة: دماغ بلا تنسيق يصبح ضجيجًا. يحتفظ Compact Brain بالروابط المثبتة ويؤرشف الباقي.', brain_pure:'نقي', brain_medium:'متوسط', brain_wise:'حكيم', brain_addicted:'مدمن', brain_note_pure:'غرائز قليلة ونمو بطيء. الدماغ هادئ.', brain_note_medium:'المسار يتعلم. الروابط المثبتة تبدأ بالتجمع.', brain_note_wise:'منسق: تبقى الروابط المثبتة ويُؤرشف الضجيج. هذا هدف Compact Brain.', brain_note_addicted:'غرائز كثيرة بلا تنسيق. الدماغ صاخب والبوابات تتباطأ. اضغطه.', brain_compact:'ضغط الدماغ', brain_note_compact:'يحتفظ الضغط بإثبات الذهاب والعودة ويؤرشف الضجيج.' }
  };
  Object.keys(BRAIN).forEach(function(l){ if(I[l]) Object.keys(BRAIN[l]).forEach(function(k){ I[l][k]=BRAIN[l][k]; }); });
  [W,FLOW].forEach(function(obj){ Object.keys(obj).forEach(function(l){ if(I[l]) Object.keys(obj[l]).forEach(function(k){ I[l][k]=obj[l][k]; }); }); });
  var current = 'en';
  function detect() {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q && I[q]) return q;
      var s = localStorage.getItem('oly_lang');
      if (s && I[s]) return s;
    } catch (e) {}
    var n = (navigator.language || 'en').toLowerCase();
    if (n.indexOf('pt') === 0) return 'pt';
    if (n.indexOf('es') === 0) return 'es';
    if (n.indexOf('fr') === 0) return 'fr';
    if (n.indexOf('de') === 0) return 'de';
    if (n.indexOf('ja') === 0) return 'ja';
    if (n.indexOf('zh') === 0) return 'zh';
    if (n.indexOf('ar') === 0) return 'ar';
    return 'en';
  }
  function t(key) { return (I[current] && I[current][key]) || EN[key] || ''; }
  function apply(lang) {
    current = I[lang] ? lang : 'en';
    var d = I[current];
    document.documentElement.lang = current === 'pt' ? 'pt-BR' : current;
    document.documentElement.dir = current === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (d[k]) el.textContent = d[k];
    });
    document.querySelectorAll('[data-i18n-alt]').forEach(function (el) {
      var k = el.getAttribute('data-i18n-alt');
      if (d[k]) el.setAttribute('alt', d[k]);
    });
    document.title = d.title || EN.title;
    var meta = document.querySelector('meta[name="description"]');
    if (meta && d.desc) meta.setAttribute('content', d.desc);
    var sel = document.getElementById('lang');
    if (sel) sel.value = current;
    try { localStorage.setItem('oly_lang', current); } catch (e) {}
  }
  function init() {
    apply(detect());
    var sel = document.getElementById('lang');
    if (sel) sel.addEventListener('change', function () { apply(sel.value); });
  }
  window.OLY_I18N = { init: init, apply: apply, t: t, get lang() { return current; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
