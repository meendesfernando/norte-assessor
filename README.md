# Norte

Norte é um sistema web de assessoria pessoal e profissional: um centro de comando com finanças (gastos, recebimentos, cartões, parcelas, contas mensais, saldos e meta de economia), painel do dia, assessor por conversa, tarefas, agenda, metas, notas, análises, modo foco, histórico, notificações, pesquisa global e perfil.

Feito em HTML, CSS e JavaScript puro, sem dependências nem etapa de build.

## Como abrir

O código usa módulos JavaScript, que o navegador só carrega por um servidor local (abrir o `index.html` com dois cliques não funciona).

Na pasta do projeto, rode um destes comandos e abra o endereço que aparecer:

```
python3 -m http.server 8000
```

```
npx serve .
```

Depois acesse http://localhost:8000 no navegador.

## Estrutura

- `index.html`: a casca da aplicação (menu lateral, barra superior, área das páginas).
- `css/app.css`: todo o visual, com tema claro e escuro e versões para celular.
- `js/app.js`: navegação entre páginas, pesquisa, notificações e cronômetro de foco.
- `js/store.js`: dados, salvamento no navegador (localStorage) e dados de demonstração.
- `js/finance.js`: regras de finanças (faturas, parcelas, meta) e o intérprete de frases.
- `js/supa.js`: login e salvamento no Supabase. `js/sync.js`: nuvem do artifact do claude.ai.
- `js/ui.js`: componentes reutilizáveis (janelas, formulários, listas, gráficos).
- `js/assistant.js`: o assessor, com comandos em português e IA quando disponível.
- `js/pages/`: uma página por ferramenta.

## Dados

Com login (e-mail e senha), tudo fica salvo no Supabase, numa linha da tabela `norte_state` que só o dono da conta lê e escreve (RLS), e aparece em qualquer aparelho. O navegador guarda uma cópia para abrir rápido e funcionar sem internet. Sem login, os dados ficam só no navegador.

Em Perfil e configurações dá para entrar ou sair da conta, copiar um backup, importar, restaurar a demonstração ou começar do zero.

Quando roda como artifact do claude.ai, o Norte usa a nuvem do próprio artifact no lugar do Supabase.

## Finanças

Escreva do jeito que fala, no topo da página de Finanças ou no assessor: “mercado 45 pix”, “fone 300 em 3x cartão da mãe”, “recebi 500 do cliente por transferência”, “quanto devo nos cartões?”. Compras no cartão entram na fatura certa pelo dia de fechamento (7 dias antes do vencimento, se não for informado) e as parcelas seguem sozinhas para as próximas faturas.

## Assessor

Fora do claude.ai, o assessor funciona no modo local: entende comandos como "Criar tarefa enviar proposta amanhã urgente", "Agendar reunião sexta às 15h", "Como está meu dia?" e "O que devo priorizar?".
