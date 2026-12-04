---
name: check
title: Code review contra spec + OWASP
role: Engineer & QA
description: Valida código contra spec BDD + checklist OWASP Top 10.
model: execution
agent: agent
argument-hint: story-id
---

Valida código contra a spec BDD. Use o checklist do `.sdd/PLAYBOOK.md` como referência.

> **Auto-disparado pelo `/build`** quando todos os cenários ficam verdes — no fluxo padrão, você não precisa chamar manualmente.
>
> **Uso manual cai em três casos:**
> 1. **Re-validar pós-refactor ou pós-merge** — código já entregue mudou e quer revalidar contra a spec + OWASP.
> 2. **Pré-release** — checagem final antes de subir pra prod.
> 3. **Fluxo Jira/Azure depois do `/reflect`** — quando `/build` rodou sem spec, o `/check` automático é pulado; depois que `/reflect` gera a spec BDD, rode `/check` manualmente.

## Pré-condições

### Process guard: bloqueio se `/reflect` pendente

**Primeiro**, verifique se o arquivo `.sdd/.pending-sync` existe.

- Se existir: **RECUSE** a execução. Apresente esta mensagem e pare:

  > ⛔ **BLOQUEIO**: `/check` não pode ser executado agora.
  >
  > Motivo: `/build` foi executado sem spec BDD para a story `{conteúdo de .sdd/.pending-sync}`. O `/reflect` ainda não foi executado.
  >
  > Execute agora:
  > - `/reflect` → gera a spec BDD a partir do código implementado
  >
  > Somente após o `/reflect` o fluxo pode continuar.

- Se não existir: prossiga.

### Leituras obrigatórias

Antes de qualquer ação, leia (silenciosamente, só comente se ausente):

- `specs/{story-id}/spec.bdd.md`
- `.sdd/PLAYBOOK.md` — anti-patterns, error handling, segurança
- `.sdd/PROJECT-CONSTITUTION.md` — mandatos de qualidade do projeto
- `docs/documenta-ai/debts/` — débito já catalogado na área tocada (se existir)
- Código em `src/` e testes em `tests/`

---

## Execução — revisão em contexto independente

O review **não** é feito por quem implementou. Revisar no mesmo contexto do `/build` é
autoavaliação: o revisor lembra o que *quis* testar e aprova o que o teste não verifica.

<!-- if:claude -->
**Delegue ao subagente `isabel-reviewer`** (`.claude/agents/isabel-reviewer.md`). Ele roda em
contexto novo, sem Write/Edit, e aplica os checklists abaixo — você **não** os aplica aqui.

### 1. Monte o pacote de revisão

Base da story: o SHA em `.sdd/.build-base` (formato `{story-id} {sha}`) se for a mesma story;
senão, `git merge-base HEAD main`. Antes de delegar, guarde `git status --short` para comparar depois.

**Comando de teste.** Vem do `.sdd/STACK.md`. Se ele não existe (projeto que ainda não rodou
`/init`/`/onboard`), descubra pelos manifestos, nesta ordem: `package.json` → `scripts.test`;
`pyproject.toml` / `pytest.ini` / `setup.cfg` → `pytest`; `pom.xml` → `mvn test`;
`build.gradle*` → `./gradlew test`; `go.mod` → `go test ./...`; `Cargo.toml` → `cargo test`;
`*.csproj`/`*.sln` → `dotnet test`; `Makefile` com alvo `test` → `make test`.
Nada encontrado → **pergunte ao usuário antes de delegar**. Nunca envie `Testes:` vazio.

**Fundação.** Marque no pacote quais destes faltam: `.sdd/STACK.md`, `.sdd/PROJECT-CONSTITUTION.md`.
Fundação ausente não bloqueia a revisão — vira 🟡 no relatório.

**Diff.** Story em andamento (fechamento do `/build`): `git diff {base}` + `git diff`, que inclui o
não commitado. Story **já entregue** (re-validação pós-merge, pré-release): intervalo fechado
`git diff {base} {sha-final}` — a árvore pode ter trabalho de outras frentes que não pertence à story.

**Contexto da área.** Para cada arquivo do diff, procure a linha em `docs/documenta-ai/INDEX.md`
(coluna *Source*) e liste DevDocs, Rules e Debts. Liste as ADRs citadas nesses documentos, na spec
e as ligadas à story em `.sdd/memory/DECISIONS.md`, além do `blueprint.mermaid` da story, se existir.
São **ponteiros para artefatos do repositório**, não narrativa — o revisor precisa da arquitetura
e das regras do projeto para não pedir correção que contradiz uma decisão aceita. Sem `INDEX.md`,
escreva "sem índice" e o revisor localiza pelos nomes dos arquivos.

Prompt para o `isabel-reviewer` — **só isto, sem narrar a implementação**:

```
Story: {story-id}
Spec: specs/{story-id}/spec.bdd.md
Base: {sha}
Diff: {`git diff {sha}` + `git diff` | `git diff {sha} {sha-final}` para story já entregue}
Contexto da área:
  DevDocs: {docs/documenta-ai/dev/…-DevDocs.md, um por área tocada | sem índice}
  Rules:   {docs/documenta-ai/business/…-Rules.md}
  ADRs:    {ADR-NNN — de onde veio a referência}
  Blueprint: {specs/{story-id}/blueprint.mermaid | não há}
Testes: {comando} (origem: STACK.md | {manifesto} | informado pelo usuário)
Débitos da área: {docs/documenta-ai/debts/{Area}-Debts.md ou "nenhum catalogado"}
Fundação ausente: {STACK.md, PROJECT-CONSTITUTION.md | nenhuma}
Rodada: {1 | 2}
```

Não inclua "implementei assim porque…": justificativa que o revisor precisa deve estar no
código, nos commits ou numa ADR. Se não está, isso é um achado.

### 2. Processe o relatório

O relatório segue o contrato de saída do agente. A sessão principal:

1. Confere a seção **Árvore** contra o `git status --short` guardado — se o revisor alterou
   algo, descarte a revisão e avise o usuário.
2. Salva o relatório em `specs/{story-id}/review/check-{AAAA-MM-DD}-r{rodada}.md`.
3. Aplica o **Delta de débitos** (ver "Débito técnico" abaixo) — o revisor não escreve.
4. Leva **Perguntas abertas** ao usuário (Three Amigos); não as resolve no código.

### 3. Decida pelo veredito

- **APROVADO / APROVADO COM RESSALVAS** → entrega segue. Os 🟡 ficam no relatório.
- **REPROVADO** → corrija cada 🔴 via TDD (teste que expõe o problema → correção) e delegue
  uma nova revisão com `Rodada: 2`, em **outro** `isabel-reviewer` (contexto novo de novo).
- **REPROVADO na rodada 2** → **PARE**. Apresente os 🔴 restantes ao usuário e peça decisão.
  Não faça uma terceira rodada sozinho.
<!-- else -->
Sua IDE não isola o review em outro agente, então isole por disciplina:

- **Não edite nenhum arquivo de código ou teste durante o `/check`.** Aponte; não corrija.
- Julgue só o que está no repositório (spec, diff, testes, commits, ADRs) — ignore o que você
  lembra da implementação. Justificativa que não está escrita em nenhum deles é um achado.
- Leia o contexto da área antes de julgar: `.sdd/memory/DECISIONS.md` e as ADRs citadas, e
  DevDocs/Rules dos arquivos do diff (via `docs/documenta-ai/INDEX.md`).
- Hierarquia de critério: ADR aceita / PROJECT-CONSTITUTION > convenção do projeto (DevDocs,
  código existente) > PLAYBOOK genérico > preferência. Todo 🔴/🟡 cita a fonte (`Base: …`);
  sem fonte, no máximo 🔵. Discordar de ADR aceita vira pergunta aberta, nunca pedido de correção.
- Para cada `Scenario:` da spec, localize o teste e diga se ele *representa* o cenário.
- Classifique por severidade: 🔴 bloqueante (cenário sem teste fiel, teste falhando, OWASP,
  violação da PROJECT-CONSTITUTION) · 🟡 importante · 🔵 sugestão.
- Salve o relatório em `specs/{story-id}/review/check-{AAAA-MM-DD}.md`.
- Sem `.sdd/STACK.md`, descubra o comando de teste pelos manifestos do projeto (ou pergunte);
  sem `.sdd/PROJECT-CONSTITUTION.md`, use só a `.sdd/CONSTITUTION.md`. Em ambos os casos,
  registre 🟡 *Processo*: "fundação ausente — rode `/onboard` (projeto existente) ou `/init` (projeto novo)".
<!-- endif -->

---

## Checklist — Código

- [ ] KISS — solução mais simples possível?
- [ ] SOLID — cada módulo faz uma coisa?
- [ ] DRY — sem duplicação (3+ vezes)?
- [ ] Nenhum anti-pattern? (God class, shotgun surgery, primitive obsession, over-engineering)

## Checklist — Testes

- [ ] Todo cenário BDD tem teste?
- [ ] Testes descrevem comportamento, não implementação?
- [ ] Fixtures com `_meta` rastreando spec?
- [ ] Fronteiras testadas?

## Checklist — Error Handling

- [ ] Inputs validados no ponto de entrada?
- [ ] Erros tipados e tratáveis?
- [ ] Mensagens de erro úteis?
- [ ] Logs estruturados sem dados sensíveis?

## Checklist — Segurança (OWASP Top 10)

> Engineer & QA é responsável pela segurança da implementação.
> Consulte `.sdd/PLAYBOOK.md` seção 6 para padrões detalhados e exemplos.

**A01 — Broken Access Control**
- [ ] Toda query filtra por `userId`/`tenantId` no banco (não filtra depois de buscar)?
- [ ] Endpoints verificam ownership do recurso, não apenas autenticação?
- [ ] Respostas de "não encontrado" não revelam existência do recurso?

**A02 — Cryptographic Failures**
- [ ] Nenhum secret, token ou senha hardcoded no código?
- [ ] Secrets lidos de variáveis de ambiente ou secret manager?
- [ ] Senhas com bcrypt/argon2 (custo ≥ 12)? Nunca MD5/SHA sem salt?
- [ ] Tokens JWT em httpOnly cookie? Nunca em localStorage?

**A03 — Injection**
- [ ] Queries SQL com parameterized statements? Nunca concatenação de string?
- [ ] Output HTML escapado ou via `textContent`? Nunca `innerHTML` com input direto?
- [ ] Comandos shell sem `shell=True` / sem concatenação de input?
- [ ] LDAP/XPath queries parametrizadas (se aplicável)?

**A04 — Insecure Design**
- [ ] Endpoints sensíveis (login, reset, OTP) têm rate limiting?
- [ ] Mensagens de erro genéricas para o usuário (não revelam estado interno)?
- [ ] Fluxos críticos têm tokens de uso único com expiração?
- [ ] Ações destrutivas têm confirmação e audit log?

**A05 — Security Misconfiguration**
- [ ] `.env` no `.gitignore`? Nenhum arquivo de ambiente sendo commitado?
- [ ] CORS restrito a origens conhecidas? Nunca `origin: '*'` em produção?
- [ ] Headers de segurança configurados (CSP, HSTS, X-Frame-Options)?
- [ ] Modo debug desativado em produção?

**A06 — Vulnerable Components**
- [ ] Novas dependências têm manutenção ativa e sem CVEs críticos?
- [ ] `npm audit` / `pip-audit` sem vulnerabilidades críticas ou altas?

**A07 — Auth Failures**
- [ ] Rate limit em tentativas de login (máx 5, depois lockout progressivo)?
- [ ] Tokens com expiração curta (access ≤ 15min, refresh ≤ 7d)?
- [ ] Logout invalida token no servidor, não apenas no cliente?
- [ ] Refresh tokens revogáveis e rotacionados a cada uso?

**A09 — Logging & Monitoring**
- [ ] Logs estruturados sem dados sensíveis (senhas, tokens, PII)?
- [ ] Falhas de autenticação logadas com contexto (IP, user_id, attempt)?
- [ ] Ações sensíveis têm audit log (mudança de senha, deleção, export)?

**A10 — SSRF**
- [ ] URLs fornecidas pelo usuário validadas contra allowlist?
- [ ] Redirects usam identificador mapeado, não URL direta?

## Checklist — Processo

- [ ] ADRs criados quando necessário?
- [ ] Blueprint atualizado se fluxo mudou?
- [ ] Conventional Commits?
- [ ] DevDocs da área ainda bate com o código? (`commit:` do doc vs `git log -1 --format=%H -- {source}`)

---

## Débito técnico — entrada e saída

O review consome e alimenta `docs/documenta-ai/debts/`. Sem isso o catálogo de débito nasce e morre no dia em que foi gerado.

**Entrada.** Leia o arquivo de débitos da área antes de revisar. Débito já catalogado **não vira achado novo**: cite a linha do documento e siga. Repetir o que já está registrado infla o relatório e ensina o time a ignorá-lo. Item marcado com `**Categoria**: OWASP A0N` já foi classificado — só reporte de novo se esta story piorou o quadro.

**Saída.** Achado que não é regressão desta story, mas dívida preexistente da área, é **anexado** ao arquivo de débitos na criticidade certa, com a data. Se não existe arquivo para a área, sugira `/documenta-ai {Controller}` ao fim do relatório.
<!-- if:claude -->

> Quem escreve no arquivo de débitos é a **sessão principal**, a partir do *Delta de débitos*
> do relatório (`ADICIONAR …` / `RESOLVER … linha N`). O `isabel-reviewer` só propõe.
<!-- endif -->

**Resolvido.** Débito que esta story eliminou é marcado como `✅ resolvido em {sha}`, não apagado — o histórico é o que mostra a área melhorando.
