# tools/

## build.py

Gera as superfícies de IDE a partir da fonte única em `kit/`.

```bash
python3 tools/build.py           # escreve os adapters
python3 tools/build.py --check   # sai com 1 se algum adapter divergiu (para CI)
```

| Fonte | Gera |
|---|---|
| `kit/workflow/*.md` | `.claude/commands/*.md`, `.github/prompts/*.prompt.md`, `.codex/skills/*/SKILL.md` |
| `kit/rules/*.md` | `.cursor/rules/*.mdc`, `.github/instructions/*.instructions.md` |
| `kit/agents/*.md` | `.claude/agents/*.md` (subagentes — só Claude Code) |
| `kit/models.json` | o campo `model:` dos prompts do Copilot e dos subagentes |

Os IDEs exigem esses caminhos, então esses diretórios são **artefatos gerados** —
cada arquivo carrega um banner dizendo isso. Editar um deles à mão faz o `--check` falhar.

Codex CLI não tem um mecanismo de regra por path (`globs`/`applyTo`) — só `AGENTS.md` (global,
estático, igual ao `CLAUDE.md`) e skills. Por isso `kit/rules/*.md` não gera nada para Codex;
o que viria de lá fica só no `AGENTS.md` da raiz.

### Frontmatter da fonte

`kit/workflow/` — `name`, `title`, `role`, `description`, `model` (`strategy`|`execution`,
resolvido por `models.json`), `agent`, `argument-hint`, `instructions` (regras a referenciar,
linkadas em `.github/prompts/` e, com outro prefixo relativo, no `SKILL.md` do Codex),
`targets` (default: claude + copilot + codex).

`kit/agents/` — `name`, `title`, `role`, `description` (é o que o Claude usa para delegar),
`tools` (**obrigatório** — allowlist; omitir herdaria todas as ferramentas), `model`
(`strategy`|`execution`|`fast`), `readonly` (`true` proíbe `Write`/`Edit`/`NotebookEdit` —
o build falha), `isolation` (ex.: `worktree`), `targets` (default: claude). O corpo vira o
system prompt. `role`, `title` e `readonly` não vão para o arquivo gerado.

`kit/rules/` — `name`, `title`, `description`, `applies` (vira `globs` no Cursor e `applyTo`
no Copilot), `always`, `targets` (default: cursor + copilot).

### Codex — skills em vez de prompts

Custom prompts do Codex (`~/.codex/prompts/*.md`) são globais e estão deprecados a favor de
**skills** — por isso `render()` gera `.codex/skills/{nome}/SKILL.md` (escopo de projeto,
mecanismo atual). O frontmatter de skill só aceita `name`/`description`; `argument-hint` não
tem campo equivalente, então vira uma nota (`> Argumento esperado: ...`) no corpo. Invocação:
`$nome` explícito, ou seleção automática pelo Codex a partir da `description`.

### `models.json` — modelo por target

Cada chave aceita uma string (vale para todos os targets) ou um mapa por target:

```json
{ "strategy": { "claude": "opus", "copilot": "Claude Opus 4.7" } }
```

No Claude Code use o alias (`opus`/`sonnet`/`haiku`): ele aponta sempre para a versão mais
recente, então não envelhece.

### Blocos condicionais por target

Um recurso que só existe numa IDE (ex.: subagentes no Claude Code) não exige fonte duplicada:

```markdown
<!-- if:claude -->
Delegue ao subagente `isabel-reviewer`.
<!-- else -->
Revise em modo somente leitura.
<!-- endif -->
```

`if:` aceita lista (`if:claude,codex`); `else` é opcional; sem aninhamento. Bloco mal formado
faz o build falhar apontando o arquivo. Vale em `kit/workflow/`, `kit/rules/` e `kit/agents/`.

### Testes

```bash
python3 -m unittest discover -s tools/tests
```

Spec: `specs/ISABEL-001/spec.bdd.md`. O teste `test_repo_sem_drift` também garante que o
repositório real está em sincronia com `kit/`.
