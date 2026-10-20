/**
 * js/auth-pages.js
 * login.html ve register.html için ortak betik.
 * Sayfa türü, <body data-page="login | register"> değerinden belirlenir.
 *
 * Bağımlılıklar: LibApp.Utils, Auth, App
 * (yükleme sırası: utils → storage → auth → books → app → auth-pages)
 *
 * Doğrulama kuralları LibApp.Auth içindedir; bu dosya yalnızca formu okur,
 * sonucu gösterir ve yönlendirir.
 */
(function (ns) {
  'use strict';

  if (!ns.App || !ns.Auth || !ns.Utils) {
    console.error('LibApp: auth-pages.js için gerekli betikler yüklenmemiş. Script sırasını kontrol et.');
    return;
  }

  const { Utils, Auth, App } = ns;

  const PAGE = document.body.dataset.page;
  const IS_REGISTER = PAGE === 'register';
  const FORM_ID = IS_REGISTER ? 'registerForm' : 'loginForm';

  // Yalnızca bu projedeki bir .html sayfası olabilir; aksi halde boş döner.
  const nextPage = Utils.safePage(Utils.getQueryParam('next'), '');

  let busy = false;

  /* ------------------------------------------------------------------ */
  /* Yardımcılar                                                         */
  /* ------------------------------------------------------------------ */

  /** "Giriş yap / Kayıt ol" bağlantılarına next parametresini taşır. */
  function carryNextToLinks() {
    if (!nextPage) return;
    document.querySelectorAll('a[data-carry-next]').forEach((link) => {
      const base = (link.getAttribute('href') || '').split('?')[0];
      link.setAttribute('href', `${base}?next=${encodeURIComponent(nextPage)}`);
    });
  }

  /** Kullanıcı bir alana yazmaya başlayınca yalnızca o alanın hatasını kaldırır. */
  function clearFieldError(form, control) {
    if (!control || !control.name || control.getAttribute('aria-invalid') !== 'true') return;

    const errorNode = form.querySelector(`[data-error-for="${CSS.escape(control.name)}"]`);
    control.removeAttribute('aria-invalid');
    if (!errorNode) return;

    errorNode.textContent = '';
    errorNode.hidden = true;
    const remaining = (control.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((token) => token && token !== errorNode.id);
    if (remaining.length > 0) control.setAttribute('aria-describedby', remaining.join(' '));
    else control.removeAttribute('aria-describedby');
  }

  function hasKeys(object) {
    return Boolean(object) && Object.keys(object).length > 0;
  }

  /** Sonuçtaki alan hatalarını ve genel mesajı forma yansıtır. */
  function showFailure(form, result) {
    const hasFieldErrors = hasKeys(result.errors);
    if (hasFieldErrors) App.applyFormErrors(form, result.errors);
    if (result.message) App.setFormMessage(form, result.message, 'error');
    return hasFieldErrors;
  }

  /* ------------------------------------------------------------------ */
  /* Giriş                                                               */
  /* ------------------------------------------------------------------ */

  async function handleLogin(event) {
    event.preventDefault();
    if (busy) return;
    busy = true;

    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');

    App.clearFormErrors(form);
    App.setFormMessage(form, '');
    App.setButtonLoading(button, true);

    let result;
    try {
      result = await Auth.login(form.elements.identifier.value, form.elements.password.value);
    } catch (error) {
      console.error('Giriş sırasında beklenmeyen hata:', error);
      result = { ok: false, errors: {}, message: 'Giriş sırasında beklenmeyen bir hata oluştu. Lütfen tekrar dene.' };
    }

    if (result.ok) {
      // Başarılı: düğme yükleniyor durumunda kalır, böylece çift tıklama olmaz.
      App.setFlash(`Giriş başarılı. Hoş geldin, ${result.user.fullName}!`, 'success');
      App.redirect(nextPage || 'index.html');
      return;
    }

    App.setButtonLoading(button, false);
    busy = false;

    const hasFieldErrors = showFailure(form, result);
    if (!hasFieldErrors) {
      // Hatalı kimlik bilgisi: parolayı temizle ve tekrar yazmaya odakla.
      form.elements.password.value = '';
      form.elements.password.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Kayıt                                                               */
  /* ------------------------------------------------------------------ */

  async function handleRegister(event) {
    event.preventDefault();
    if (busy) return;
    busy = true;

    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');

    App.clearFormErrors(form);
    App.setFormMessage(form, '');
    App.setButtonLoading(button, true);

    let result;
    try {
      result = await Auth.register({
        fullName: form.elements.fullName.value,
        email: form.elements.email.value,
        username: form.elements.username.value,
        password: form.elements.password.value,
        passwordConfirm: form.elements.passwordConfirm.value
      });
    } catch (error) {
      console.error('Kayıt sırasında beklenmeyen hata:', error);
      result = { ok: false, errors: {}, message: 'Kayıt sırasında beklenmeyen bir hata oluştu. Lütfen tekrar dene.' };
    }

    if (result.ok) {
      App.setFlash(`${result.message} Şimdi giriş yapabilirsin.`, 'success');
      App.redirect(App.loginUrl(nextPage));
      return;
    }

    App.setButtonLoading(button, false);
    busy = false;
    showFailure(form, result);
  }

  /* ------------------------------------------------------------------ */
  /* Başlatma                                                            */
  /* ------------------------------------------------------------------ */

  function start(context) {
    if (!context.ok) return; // Sayfa yönlendiriliyor (ör. zaten giriş yapılmış); devam etme.

    const form = document.getElementById(FORM_ID);
    if (!form) {
      console.error(`auth-pages.js: "#${FORM_ID}" formu HTML'de bulunamadı.`);
      return;
    }

    carryNextToLinks();

    form.addEventListener('submit', IS_REGISTER ? handleRegister : handleLogin);
    form.addEventListener('input', (event) => clearFieldError(form, event.target));

    // Dokunmatik cihazlarda klavyenin kendiliğinden açılmaması için yalnızca fareli cihazlarda odakla.
    if (window.matchMedia('(hover: hover)').matches && form.elements[0]) {
      form.elements[0].focus();
    }
  }

  // Giriş yapılmış durumdayken geri tuşuyla önbellekten dönülürse ana sayfaya yönlendir.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && Auth.isLoggedIn()) App.redirect('index.html');
  });

  App.init({ page: PAGE, guestOnly: true }).then(start);
})((window.LibApp = window.LibApp || {}));