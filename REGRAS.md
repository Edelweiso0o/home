# Regras dos projetos

## 1. Cada projeto tem a SUA planilha Google

Nunca usar, gravar, criar aba ou apagar nada na planilha de outro projeto.

| Projeto | Planilha | Abas |
|---|---|---|
| limpeza | Limpeza diária | Missões, Progresso Diário, Registro de Ponto, Métricas e Resumo, Configurações, Conquistas |
| stardew-valley | Stardew Valley - Desafio de Presentes | SDV_Presentes, SDV_Config |
| assistidos | Assistidos — Diário | obras, episodios |

- O módulo `limpeza` usa a variável `SPREADSHEET_ID`. O `stardew` usa `SDV_SPREADSHEET_ID`. O `assistidos` usa `SPREADSHEET_ID_ASSISTIDOS` e **não tem fallback** para nenhuma outra variável: se ela faltar, a API falha com erro claro em vez de cair na planilha de outro projeto.
- Antes de qualquer código que escreva em planilha, conferir a qual projeto a aba pertence.
- Nunca criar aba nova numa planilha existente sem pedir ao dono do projeto.

## 2. Cada arquivo mora na pasta do projeto

Nada de arquivo solto na Área de Trabalho ou em pastas "clean". Alterações sobrescrevem o arquivo original no próprio projeto. Backup vem do GitHub.

## 3. Commits descritivos

Formato: `projeto: o que mudou (caminho/arquivo)`.
Exemplo: `limpeza: barra de progresso, ajuste de tempo e ciclo de folga mensal (limpeza/index.html)`.
