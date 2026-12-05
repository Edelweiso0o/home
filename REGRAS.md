# Regras dos projetos

> Leia antes de escrever qualquer código que toque em planilha, deploy ou arquivos.

## 1. Cada projeto tem a SUA planilha Google — e a SUA variável de ambiente

Nunca usar, gravar, criar aba ou apagar nada na planilha de outro projeto.

| Projeto | Planilha | Abas | Variável de ambiente |
|---|---|---|---|
| limpeza | Limpeza diária | Missões, Progresso Diário, Registro de Ponto, Métricas e Resumo, Configurações, Conquistas | `SPREADSHEET_ID` |
| stardew-valley | Stardew Valley - Desafio de Presentes | SDV_Presentes, SDV_Config | `SDV_SPREADSHEET_ID` |
| assistidos | Assistidos — Diário | obras, episodios | `SPREADSHEET_ID_ASSISTIDOS` |

**O nome das variáveis já está configurado no Vercel pelo dono do projeto. NÃO renomeie, NÃO invente outro nome, NÃO adicione fallback para `SPREADSHEET_ID`.**

- `api/limpeza.js` → `SPREADSHEET_ID`
- `api/stardew.js` → `SDV_SPREADSHEET_ID` (tem fallback hoje; não espalhar esse padrão)
- `api/assistidos.js` → **`SPREADSHEET_ID_ASSISTIDOS`**, e nada mais. Sem fallback: se faltar, a API falha com erro claro em vez de escrever na planilha de outro projeto.

### Erro real que já aconteceu (não repetir)

Em **05/12/2026** a API do Assistidos foi reescrita e a variável passou a ser lida como `ASSISTIDOS_SPREADSHEET_ID` (nome inventado). A variável real (`SPREADSHEET_ID_ASSISTIDOS`, que já existia e estava certa desde 17/11/2026) deixou de ser lida, a API caiu no fallback `SPREADSHEET_ID` e **criou as abas vazias `Obras` e `Episodios` dentro da planilha do limpeza**. As abas foram apagadas e o nome da variável foi restaurado.

Antes de qualquer código que escreva em planilha:
1. Conferir a qual projeto a aba pertence.
2. Conferir o nome EXATO da variável de ambiente no Vercel — não renomear, não criar apelido.
3. Nunca criar aba nova numa planilha existente sem pedir ao dono do projeto.

## 2. Cada arquivo mora na pasta do projeto

Nada de arquivo solto na Área de Trabalho ou em pastas "clean". Alterações sobrescrevem o arquivo original no próprio projeto. Backup vem do GitHub.

## 3. Commits descritivos

Formato: `projeto: o que mudou (caminho/arquivo)`.
Exemplo: `limpeza: barra de progresso, ajuste de tempo e ciclo de folga mensal (limpeza/index.html)`.
