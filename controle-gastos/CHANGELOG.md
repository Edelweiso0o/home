# Controle de Gastos — Histórico de versões

## v2.5.1 — 02/01/2027 13:10

**Botão salvar padrão**

- Ao salvar, o botão desabilita, mostra o ícone girando e o texto vira "Salvando..." até o modal fechar, no padrão dos outros projetos. Antes o modal só ficava parado, sem sinal nenhum.

## v2.5.0 — 02/01/2027 12:48

**Filtros na aba Despesas**

- A aba Despesas ganhou filtros por data de e até, categoria, forma de pagamento e texto da descrição. Ela abre no mês atual.
- O contador da aba mostra só a quantidade que o filtro retornou e some quando o filtro não retorna nada, igual ao cartão.
- As colunas da tabela e os filtros seguem a ordem forma de pagamento, categoria e descrição.

## v2.4.0 — 02/01/2027 12:23

**Cards do mês atual e histórico de versões**

- Os cards Total Rendas, Total Despesas e Dinheiro na Conta agora somam só os lançamentos do mês atual. Antes somavam tudo que estava cadastrado, de qualquer mês.
- Clicar no rótulo da versão, no canto do cabeçalho, abre o histórico de versões neste modal.
- O contador da aba Cartão de Crédito mostra só a quantidade que o filtro retornou, tipo "5 itens", e some quando o filtro não retorna nada.
- Os dados foram movidos para a base Dados - Meus Projetos, no layout padrão a partir do B2, com a formatação das outras planilhas aplicada nas quatro abas.

## v2.3.0 — 02/01/2027 12:07

**Site apontando para a API nova**

- O site deixou de usar o Apps Script antigo e passou a falar com a API nova do repositório, que lê e grava na base Dados - Meus Projetos pela conta de serviço.
- As ações continuam as mesmas: ler, inserir, editar e deletar rendas, despesas, compras do cartão e sub-itens.
