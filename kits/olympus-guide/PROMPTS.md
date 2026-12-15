# OLYMPUS prompt pack — olympus-craft + olympus-guide

Use these prompts from OpenCode (or another CLI with the same MCPs configured).
Everything stays local: contexts and benchmarks are encrypted in the vault and
nothing is published to the public Mission without a human click in
OLYMPUS → Settings → Mission & privacidade.

## 1) Send any project context to OLYMPUS (run inside the project folder)

```text
Você está no projeto atual. Prepare um handoff privado para o OLYMPUS continuar
este projeto sem eu repetir contexto.

1. Leia rapidamente: README/project.md, package.json (scripts), git status e
   git branch, e a estrutura de pastas relevante. Não leia nem copie segredos
   (.env, chaves, tokens, cookies, credenciais).
2. Produza um conteúdo objetivo com: objetivo do projeto, stack, estado atual,
   últimas mudanças, arquivos-chave, comandos de teste/build/preview, riscos e
   próximos passos. Sem despejar arquivos inteiros nem dados pessoais.
3. Chame a ferramenta MCP `olympus_context` do servidor `olympus-craft` com:
   - slug: nome seguro do projeto (letras/números/._-, ex.: meu-projeto)
   - title: título curto
   - content: o handoff acima
   - files: lista curta de caminhos relativos importantes (opcional)
   - source: "external-cli"
4. Se `olympus_context` não estiver disponível, pare e me avise que o OLYMPUS
   precisa estar aberto (app local na porta configurada) — não invente outro
   caminho nem envie nada pela internet.
5. Opcionalmente use `olympus-guide` → `emit_benchmark` apenas para métricas
   anônimas (sem nomes, URLs, caminhos, prompts ou credenciais). Nunca chame
   `patch_data` nem publique nada sem a minha aprovação explícita.
6. Responda apenas: id do contexto, status "privado/criptografado", se o
   benchmark foi atualizado, e o próximo passo sugerido.
```

## 2) OLYMPUS self-development handoff (run in the OLYMPUS repo/worktree)

```text
Você está no repositório OLYMPUS. Envie um handoff privado do auto-desenvolvimento
para o próprio OLYMPUS continuar depois.

Regras: estratégia ECO (sem BURN/GO implícito), kernel congelado
(walker/gates/P1-2/cost-caps/budget intocáveis), nada de push/tag/deploy sem
aprovação humana, sem copiar segredos de auth/config/env.

1. Colete: VERSION, branch e git status, último commit, o que está em andamento,
   testes/bateria relevantes, decisões pendentes e próximos passos do roadmap.
   Não inclua chaves, tokens nem conteúdo de ~/.local/share/opencode/auth.json.
2. Chame `olympus-craft` → `olympus_context` com:
   slug: "olympus"
   title: "Auto-desenvolvimento OLYMPUS v<VERSION>"
   content: handoff objetivo (estado, decisões, riscos, próximos passos)
   files: ["VERSION","CHANGELOG.md","ROADMAP.md","AGENTS.md"]
   source: "olympus-selfdev"
3. Use `olympus-guide` somente em leitura/validação (`read_guide`,
   `validate_data`, `plan_version` para rascunho privado). Não publique no
   Mission público; a publicação só acontece pelo botão em Settings.
4. Responda com id do contexto privado, resumo de 5 linhas e a próxima ação
   recomendada em ECO.
```

## 3) Continue any project inside OLYMPUS (paste in Apollo for that project)

```text
Antes de agir, carregue o contexto privado mais recente deste projeto:
GET http://127.0.0.1:3737/api/olympus/mission/context?slug=<SLUG>
(local, somente leitura). Se não houver contexto, use project.md e o vault.

Continue em ECO. Confirme em 3 linhas o objetivo e o próximo passo; verifique
com comandos determinísticos antes de chamar modelo caro; preserve o kernel
congelado; não publique nada no Mission público nem faça push/tag/deploy sem
minha aprovação explícita. Ao terminar uma etapa, deixe o benchmark privado
atualizado e me diga o que ficou pendente.
```
