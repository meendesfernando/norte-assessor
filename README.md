# Norte

Norte é um sistema web de assessoria pessoal e profissional: um centro de comando com painel do dia, assessor por conversa, tarefas, agenda, metas, notas, análises, modo foco, histórico, notificações, pesquisa global e perfil.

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
- `js/ui.js`: componentes reutilizáveis (janelas, formulários, listas, gráficos).
- `js/assistant.js`: o assessor, com comandos em português e IA quando disponível.
- `js/pages/`: uma página por ferramenta.

## Dados

Tudo fica salvo no armazenamento local do navegador. Em Perfil e configurações dá para copiar um backup, importar, restaurar a demonstração ou começar do zero.

## Assessor

Fora do claude.ai, o assessor funciona no modo local: entende comandos como "Criar tarefa enviar proposta amanhã urgente", "Agendar reunião sexta às 15h", "Como está meu dia?" e "O que devo priorizar?".
