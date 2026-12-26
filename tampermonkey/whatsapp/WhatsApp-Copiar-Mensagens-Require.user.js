// ==UserScript==
// @name         WhatsApp copiar mensagens
// @namespace    sique.whatsapp.copiar
// @version      1.1.3.2026.12.25
// @description  Casca: carrega o núcleo "WhatsApp-Copiar-Mensagens.user.js" do GitHub (Edelweiso0o/home, pasta tampermonkey/whatsapp/) pelo @require. É este arquivo que é importado no Tampermonkey.
// @match        https://web.whatsapp.com/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @require      https://raw.githubusercontent.com/Edelweiso0o/home/main/tampermonkey/whatsapp/WhatsApp-Copiar-Mensagens.user.js?v=1.1.3.2026.12.25
// @updateURL    https://raw.githubusercontent.com/Edelweiso0o/home/main/tampermonkey/whatsapp/WhatsApp-Copiar-Mensagens-Require.user.js
// @downloadURL  https://raw.githubusercontent.com/Edelweiso0o/home/main/tampermonkey/whatsapp/WhatsApp-Copiar-Mensagens-Require.user.js
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // Este arquivo é só a CASCA do Tampermonkey. Todo o código vive no
  // núcleo "WhatsApp-Copiar-Mensagens.user.js", no GitHub
  // (Edelweiso0o/home, pasta tampermonkey/whatsapp/), carregado pelo @require
  // acima. Não há informação sensível no projeto, por isso o núcleo
  // fica público no repositório home.
  //
  // Atualização: núcleo novo sobe no GitHub junto com a casca de
  // versão nova — o ?v=<versão> no @require faz o Tampermonkey
  // buscar o núcleo novo em vez de usar o cache do externo, e o
  // @updateURL/@downloadURL deixam ele enxergar a casca nova.
  // Pra pegar núcleo novo na hora, sem esperar a checagem de
  // atualização: Tampermonkey → Configurações → Externos →
  // intervalo de atualização em "Sempre", e dar F5 no WhatsApp Web.
})();
