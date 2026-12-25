/* ============================================================================
   Rey Midas / Metal Music Hub — Paywall MVP
   ----------------------------------------------------------------------------
   Archivo nuevo: paywall.js  (se carga con <script src="paywall.js"></script>
   justo antes de </body>, DESPUÉS del script del Abismal Engine).

   Regla de producto: 5 escuchas gratis de muestra. A partir de la 6ª,
   se bloquea la escucha y se muestra la pantalla Pro:
   Abismal Hellfire Pro — $100 MXN al mes (Stripe Payment Link existente).

   Qué cuenta como "una escucha" (definición MVP, ver INFORME.md):
     - 1 clic en "Escuchar en Spotify" o "Escuchar en YouTube Music"
       (botones generados por showGenre() en el detalle de cada subgénero).
     - 1 pulsación de PLAY en el Abismal Engine (barra fija inferior).

   Cómo funciona: contador en localStorage del navegador (sin login y sin
   servidor). Es un paywall BLANDO: cualquiera puede saltárselo borrando
   los datos del navegador o usando incógnito. El bloqueo real (cuentas +
   backend + webhook de Stripe) es Fase 2 y requiere Cloudflare Workers.
   Esto se dice así, sin disimular: no es un bloqueo duro.

   Desbloqueo Pro (blando): el Payment Link de Stripe debe redirigir tras
   el pago a https://rey-midas.pages.dev/?pro=success — este script lee
   ese parámetro y marca Pro en localStorage. Sin esa redirección
   configurada en Stripe, el usuario paga pero el sitio no se entera.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- Configuración (único lugar a editar) ---------------- */
  var FREE_LIMIT = 5; // escuchas gratis de muestra, decisión de producto
  var STRIPE_PRO_URL = 'https://buy.stripe.com/14AcN628G3dca8Dbtm7bW02'; // Link ya existente en index.html
  var KEY_PLAYS = 'reyMidasFreePlays'; // nº de escuchas gratis ya usadas
  var KEY_PRO = 'reyMidasPro';         // '1' = suscriptor Pro (blando)
  var SITE_URL = 'https://rey-midas.pages.dev/';

  /* ---------------- Estado ---------------- */
  function getPlays() {
    try { return Math.max(0, parseInt(localStorage.getItem(KEY_PLAYS) || '0', 10) || 0); }
    catch (e) { return 0; }
  }
  function setPlays(n) {
    try { localStorage.setItem(KEY_PLAYS, String(n)); } catch (e) { /* modo privado */ }
  }
  function isPro() {
    try { return localStorage.getItem(KEY_PRO) === '1'; } catch (e) { return false; }
  }
  function setPro() {
    try { localStorage.setItem(KEY_PRO, '1'); } catch (e) { /* modo privado */ }
  }
  function remaining() { return Math.max(0, FREE_LIMIT - getPlays()); }

  /* ---------------- Contador visible ---------------- */
  function updateCounter() {
    var el = document.getElementById('freeCounter');
    if (!el) return;
    if (isPro()) {
      el.textContent = 'PRO ACTIVO — escuchas ilimitadas';
      el.classList.add('is-pro');
    } else {
      el.textContent = 'Gratis: ' + remaining() + ' de ' + FREE_LIMIT + ' escuchas';
      el.classList.toggle('is-last', remaining() === 1);
    }
  }

  /* ---------------- Modal del paywall ---------------- */
  function showPaywall() {
    var m = document.getElementById('paywallModal');
    if (!m) return;
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    var cta = document.getElementById('paywallCta');
    if (cta) cta.focus();
    document.body.style.overflow = 'hidden';
  }
  function hidePaywall() {
    var m = document.getElementById('paywallModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  /* ---------------- Regla central ----------------
     Devuelve true si la escucha puede continuar (y la descuenta del
     saldo gratis), false si hay que bloquear y mostrar el paywall. */
  function tryListen(label) {
    if (isPro()) return true;
    var used = getPlays();
    if (used >= FREE_LIMIT) { showPaywall(); return false; }
    setPlays(used + 1);
    updateCounter();
    if (used + 1 >= FREE_LIMIT) {
      // Se acaba de gastar la 5ª escucha: avisar en el próximo intento.
      // No se bloquea ESTA escucha: la 5ª sí suena completa.
      var toast = document.getElementById('toast');
      if (toast) {
        toast.textContent = 'Esa fue tu 5ª escucha gratis. Para seguir, activa Abismal Hellfire Pro — $100 MXN/mes.';
      }
    }
    return true;
  }

  /* ---------------- Regreso desde Stripe ---------------- */
  function handleReturnFromStripe() {
    var params = new URLSearchParams(window.location.search);
    if (params.get('pro') === 'success') {
      setPro();
      updateCounter();
      var toast = document.getElementById('toast');
      if (toast) toast.textContent = '¡Bienvenido a Abismal Hellfire Pro! Escuchas ilimitadas activadas en este navegador.';
      // Limpiar el parámetro de la URL sin recargar.
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname + window.location.hash);
      }
    } else if (params.get('pro') === 'cancelled') {
      var toast2 = document.getElementById('toast');
      if (toast2) toast2.textContent = 'Pago cancelado. Tus escuchas gratis siguen disponibles.';
    }
  }

  /* ---------------- Intercepción de clics ----------------
     Se usa fase de captura en document porque:
     a) los botones "Escuchar en Spotify / YouTube Music" se regeneran
        con cada cambio de subgénero (innerHTML en showGenre()), así que
        no se les puede atar el listener una sola vez;
     b) el botón PLAY del Abismal Engine ya tiene su propio listener:
        en captura, este handler corre ANTES que el del botón, y con
        stopPropagation() + preventDefault() evita que el riff arranque
        cuando el paywall debe bloquear. */
  function onClickCapture(e) {
    var t = e.target && e.target.closest ? e.target.closest('a, button') : null;
    if (!t) return;

    // 1) Botones de escucha del detalle de subgénero.
    if (t.classList.contains('listen-btn')) {
      var label = t.getAttribute('data-listen') || 'escucha';
      if (!tryListen(label)) { e.preventDefault(); e.stopPropagation(); }
      return;
    }

    // 2) Botón PLAY del Abismal Engine (barra fija). STOP no consume.
    if (t.id === 'aePlay') {
      var btn = document.getElementById('aePlay');
      var isPlaying = btn && btn.textContent.indexOf('PAUSA') !== -1;
      if (isPlaying) return; // pulsar PAUSA no es una escucha nueva
      if (!tryListen('abismal-engine')) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
  }

  /* ---------------- Arranque ---------------- */
  function init() {
    // El CSS del modal y del contador se inyecta desde aquí para que el
    // único cambio en index.html sea añadir el modal + este script.
    var css = [
      '#freeCounter{font-weight:700;color:#ffb347;white-space:nowrap}',
      '#freeCounter.is-last{color:#ff7a18}',
      '#freeCounter.is-pro{color:#7CFC9A}',
      '#paywallModal{position:fixed;inset:0;z-index:10000;display:none;align-items:center;justify-content:center;background:rgba(5,2,2,.88);padding:20px}',
      '#paywallModal.open{display:flex}',
      '#paywallModal .paywall-card{max-width:520px;width:100%;background:#1a0f0d;border:2px solid #a31608;border-radius:14px;padding:28px 24px;text-align:center;box-shadow:0 12px 48px rgba(232,50,30,.35)}',
      '#paywallModal h2{font-family:"Bebas Neue","Oswald",sans-serif;font-size:2.2rem;letter-spacing:.03em;margin:0 0 8px;color:#fff}',
      '#paywallModal p{color:#cdb4a8;margin:0 0 12px}',
      '#paywallModal .paywall-price{font-size:1.6rem;font-weight:700;color:#ffb347;margin:6px 0 16px}',
      '#paywallModal .paywall-cta{display:inline-block;background:#e8321e;color:#fff;font-weight:800;text-decoration:none;padding:14px 26px;border-radius:8px;margin:4px}',
      '#paywallModal .paywall-ghost{display:inline-block;background:transparent;color:#cdb4a8;border:1px solid #46251f;text-decoration:none;padding:14px 20px;border-radius:8px;margin:4px;cursor:pointer}',
      '#paywallModal .paywall-note{font-size:.85rem;color:#9d857a;margin-top:14px}'
    ].join('\n');
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    handleReturnFromStripe();
    updateCounter();
    document.addEventListener('click', onClickCapture, true);

    var modal = document.getElementById('paywallModal');
    if (modal) {
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) hidePaywall();
      });
      var close = document.getElementById('paywallClose');
      if (close) close.addEventListener('click', hidePaywall);
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') hidePaywall();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
