// ==UserScript==
// @name         WhatsApp copiar mensagens
// @namespace    sique.whatsapp.copiar
// @icon         data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2064%2064%27%3E%3Crect%20width%3D%2764%27%20height%3D%2764%27%20rx%3D%2714%27%20fill%3D%27%2300a884%27%2F%3E%3Crect%20x%3D%2718%27%20y%3D%2714%27%20width%3D%2728%27%20height%3D%2738%27%20rx%3D%274%27%20fill%3D%27none%27%20stroke%3D%27%23fff%27%20stroke-width%3D%274%27%2F%3E%3Crect%20x%3D%2725%27%20y%3D%279%27%20width%3D%2714%27%20height%3D%279%27%20rx%3D%273%27%20fill%3D%27%23fff%27%2F%3E%3Cpath%20d%3D%27M25%2029h14M25%2037h14M25%2045h8%27%20stroke%3D%27%23fff%27%20stroke-width%3D%274%27%20stroke-linecap%3D%27round%27%2F%3E%3C%2Fsvg%3E
// @version      1.3.1.2026.12.26
// @description  Casca: carrega o núcleo "WhatsApp-Copiar-Mensagens.user.js" do GitHub (Edelweiso0o/home, pasta tampermonkey/whatsapp/) pelo @require. É este arquivo que é importado no Tampermonkey.
// @match        https://web.whatsapp.com/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @grant        GM_setValue
// @grant        GM_getValue
// @require      https://raw.githubusercontent.com/Edelweiso0o/home/main/tampermonkey/whatsapp/WhatsApp-Copiar-Mensagens.user.js?v=1.3.1.2026.12.26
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
