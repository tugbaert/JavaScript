/**
 * js/app.js
 * Ortak arayüz katmanı.
 * Bağımlılıklar: LibApp.Utils, Storage, Auth, Books (yükleme sırası: utils → storage → auth → books → app).
 *
 * Sayfa betikleri şöyle başlar:
 *   LibApp.App.init({ page: 'home' }).then((ctx) => { if (!ctx.ok) return; ... });
 *
 * UYARI: Buradaki rol ve oturum kontrolleri yalnızca arayüz davranışıdır;
 * tarayıcıda çalıştığı için gerçek bir güvenlik sınırı değildir.
 */
(function (ns) {
  'use strict';

  if (!ns.Utils || !ns.Storage || !ns.Auth || !ns.Books) {
    console.error('LibApp: betikler yanlış sırada yüklenmiş. Doğru sıra: utils → storage → auth → books → app.');
    return;
  }

  const { Utils, Storage, Auth, Books } = ns;
  const { el, clear, icon } = Utils;

  const APP_NAME = 'Sayfa';
  const APP_TAGLINE = 'Dijital Kütüphane';
  const FLASH_KEY = 'libapp_v1_flash';
  const ANIMATION_MS = 180;
  const TOAST_DEFAULT_MS = 4500;
  const MAX_TOASTS = 4;

  let currentPage = '';
  let initPromise = null;

  /* ------------------------------------------------------------------ */
  /* Yönlendirme ve "flash" mesajı (sayfa değişince gösterilen bildirim) */
  /* ------------------------------------------------------------------ */

  function setFlash(message, type = 'info') {
    try {
      window.sessionStorage.setItem(FLASH_KEY, JSON.stringify({ message, type }));
    } catch (error) {
      console.warn('Bildirim bir sonraki sayfaya aktarılamadı:', error);
    }
  }

  function consumeFlash() {
    try {
      const raw = window.sessionStorage.getItem(FLASH_KEY);
      if (!raw) return null;
      window.sessionStorage.removeItem(FLASH_KEY);
      const flash = JSON.parse(raw);
      return flash && typeof flash.message === 'string' ? flash : null;
    } catch (error) {
      return null;
    }
  }

  function redirect(url) {
    window.location.replace(url);
  }

  function currentPageFile() {
    const file = window.location.pathname.split('/').pop();
    return Utils.safePage(file, 'index.html');
  }

  function loginUrl(nextPage) {
    const next = Utils.safePage(nextPage, '');
    return next ? `login.html?next=${encodeURIComponent(next)}` : 'login.html';
  }

  function redirectToLogin(message, nextPage) {
    if (message) setFlash(message, 'info');
    redirect(loginUrl(nextPage || currentPageFile()));
  }

  /* ------------------------------------------------------------------ */
  /* Toast bildirimleri                                                  */
  /* ------------------------------------------------------------------ */

  const TOAST_ICONS = {
    success: 'circle-check',
    error: 'circle-alert',
    warning: 'triangle-alert',
    info: 'info'
  };

  let toastRegion = null;

  function getToastRegion() {
    if (toastRegion && document.body.contains(toastRegion)) return toastRegion;
    toastRegion = el('div', { class: 'toast-region', id: 'toastRegion', 'aria-live': 'polite' });
    document.body.append(toastRegion);
    return toastRegion;
  }

  /** type: 'success' | 'error' | 'warning' | 'info'. Kapatma fonksiyonunu döndürür. */
  function toast(message, type = 'success', duration = TOAST_DEFAULT_MS) {
    if (!message) return null;
    const region = getToastRegion();
    const kind = TOAST_ICONS[type] ? type : 'info';
    let timer = null;

    const dismiss = () => {
      window.clearTimeout(timer);
      if (!item.isConnected || item.classList.contains('is-leaving')) return;
      item.classList.add('is-leaving');
      window.setTimeout(() => item.remove(), ANIMATION_MS);
    };

    const startTimer = () => {
      if (duration > 0) timer = window.setTimeout(dismiss, duration);
    };

    const item = el(
      'div',
      { class: `toast toast--${kind}`, role: kind === 'error' ? 'alert' : 'status' },
      [
        icon(TOAST_ICONS[kind], 'toast__icon'),
        el('p', { class: 'toast__message', text: message }),
        el(
          'button',
          { type: 'button', class: 'icon-btn icon-btn--sm toast__close', 'aria-label': 'Bildirimi kapat', onClick: dismiss },
          icon('x')
        )
      ]
    );

    item.addEventListener('mouseenter', () => window.clearTimeout(timer));
    item.addEventListener('mouseleave', startTimer);

    while (region.children.length >= MAX_TOASTS) region.firstElementChild.remove();
    region.append(item);
    Utils.refreshIcons();
    startTimer();
    return dismiss;
  }

  /* ------------------------------------------------------------------ */
  /* Modal pencere (üst üste açılabilir, klavye erişilebilir)            */
  /* ------------------------------------------------------------------ */

  const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const modalStack = [];
  let modalCounter = 0;
  let modalKeysBound = false;

  function getFocusable(root) {
    return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter((node) => node.getClientRects().length > 0);
  }

  function bindModalKeys() {
    if (modalKeysBound) return;
    modalKeysBound = true;

    document.addEventListener('keydown', (event) => {
      const top = modalStack[modalStack.length - 1];
      if (!top) return;

      if (event.key === 'Escape' && top.dismissible) {
        event.preventDefault();
        top.close();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = getFocusable(top.element);
      if (focusable.length === 0) {
        event.preventDefault();
        top.element.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (!top.element.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (active === first || active === top.element)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  /**
   * Modal açar. options: { title, content, footer, size: 'sm'|'md'|'lg', className, dismissible, onClose }
   * Döndürür: { element, body, footer, close(result), setTitle(text) }
   * İlk odak, [data-autofocus] özniteliğine sahip öğeye; yoksa pencerenin kendisine verilir.
   */
  function openModal(options = {}) {
    const { title = '', content = null, footer = null, size = 'md', className = '', dismissible = true, onClose = null } = options;

    bindModalKeys();
    modalCounter += 1;
    const titleId = `modal-title-${modalCounter}`;
    const previouslyFocused = document.activeElement;

    const titleNode = el('h2', { class: 'modal__title', id: titleId, text: title });
    const closeButton = el(
      'button',
      { type: 'button', class: 'icon-btn modal__close', 'aria-label': 'Pencereyi kapat' },
      icon('x')
    );
    const header = el('div', { class: 'modal__header' }, [titleNode, dismissible ? closeButton : null]);
    const body = el('div', { class: 'modal__body' }, content);
    const footerNode = footer ? el('div', { class: 'modal__footer' }, footer) : null;
    const dialog = el(
      'div',
      {
        class: `modal modal--${size} ${className}`.trim(),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
        tabindex: '-1'
      },
      [header, body, footerNode]
    );
    const overlay = el('div', { class: 'modal-overlay' }, dialog);

    let closed = false;

    function close(result) {
      if (closed) return;
      closed = true;

      const index = modalStack.indexOf(handle);
      if (index !== -1) modalStack.splice(index, 1);

      overlay.classList.add('is-closing');
      window.setTimeout(() => overlay.remove(), ANIMATION_MS);

      const top = modalStack[modalStack.length - 1];
      if (top) top.overlay.inert = false;
      else document.body.classList.remove('modal-open');

      if (previouslyFocused && typeof previouslyFocused.focus === 'function' && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      } else if (top) {
        top.element.focus({ preventScroll: true });
      }

      if (typeof onClose === 'function') onClose(result);
    }

    const handle = {
      element: dialog,
      overlay,
      body,
      footer: footerNode,
      dismissible,
      close,
      setTitle: (text) => {
        titleNode.textContent = text;
      }
    };

    closeButton.addEventListener('click', () => close());
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay && dismissible) close();
    });

    const previousTop = modalStack[modalStack.length - 1];
    if (previousTop) previousTop.overlay.inert = true;
    modalStack.push(handle);

    document.body.classList.add('modal-open');
    document.body.append(overlay);
    Utils.refreshIcons();

    const autofocus = dialog.querySelector('[data-autofocus]');
    (autofocus || dialog).focus({ preventScroll: true });

    return handle;
  }

  /** Onay penceresi. Kullanıcı onaylarsa true, vazgeçerse/kapatırsa false ile çözülen Promise döndürür. */
  function confirmDialog(options = {}) {
    const {
      title = 'Emin misin?',
      message = '',
      confirmText = 'Onayla',
      cancelText = 'Vazgeç',
      danger = false
    } = options;

    return new Promise((resolve) => {
      let answered = false;

      const answer = (value) => {
        if (answered) return;
        answered = true;
        resolve(value);
        modal.close();
      };

      const cancelButton = el('button', { type: 'button', class: 'btn btn--secondary', text: cancelText, onClick: () => answer(false) });
      const confirmButton = el('button', {
        type: 'button',
        class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`,
        text: confirmText,
        onClick: () => answer(true)
      });

      // Yıkıcı işlemlerde odak güvenli seçenekte (Vazgeç) başlar.
      (danger ? cancelButton : confirmButton).dataset.autofocus = '';

      const modal = openModal({
        title,
        size: 'sm',
        className: 'modal--confirm',
        content: [].concat(message).map((line) => el('p', { class: 'confirm-message', text: line })),
        footer: [cancelButton, confirmButton],
        onClose: () => {
          if (!answered) {
            answered = true;
            resolve(false);
          }
        }
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Form yardımcıları                                                   */
  /* ------------------------------------------------------------------ */

  function getErrorElement(form, name, control) {
    let node = form.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
    if (!node) {
      node = el('p', { class: 'field-error', dataset: { errorFor: name }, hidden: true });
      const host = control.closest('.form-group, fieldset') || control.parentElement || form;
      host.append(node);
    }
    if (!node.id) node.id = `error-${form.id || 'form'}-${name}`;
    return node;
  }

  /** Alan hatası gösterir (aria-invalid + aria-describedby). Alan bulunduysa true döner. */
  function setFieldError(form, name, message) {
    const control = form.elements.namedItem(name);
    if (!control) return false;
    const controls = control instanceof RadioNodeList ? Array.from(control) : [control];
    if (controls.length === 0) return false;

    const errorNode = getErrorElement(form, name, controls[0]);
    errorNode.textContent = message;
    errorNode.hidden = false;

    controls.forEach((item) => {
      item.setAttribute('aria-invalid', 'true');
      const tokens = (item.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
      if (!tokens.includes(errorNode.id)) tokens.push(errorNode.id);
      item.setAttribute('aria-describedby', tokens.join(' '));
    });
    return true;
  }

  function clearFormErrors(form) {
    const errorIds = new Set();
    form.querySelectorAll('[data-error-for]').forEach((node) => {
      if (node.id) errorIds.add(node.id);
      node.textContent = '';
      node.hidden = true;
    });
    form.querySelectorAll('[aria-invalid]').forEach((control) => {
      control.removeAttribute('aria-invalid');
      const remaining = (control.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((token) => token && !errorIds.has(token));
      if (remaining.length > 0) control.setAttribute('aria-describedby', remaining.join(' '));
      else control.removeAttribute('aria-describedby');
    });
  }

  /** { alanAdı: mesaj } nesnesini forma uygular, ilk hatalı alana odaklanır. Gösterilen hata sayısını döndürür. */
  function applyFormErrors(form, errors) {
    clearFormErrors(form);
    let count = 0;
    Object.entries(errors || {}).forEach(([name, message]) => {
      if (setFieldError(form, name, message)) count += 1;
    });
    const firstInvalid = form.querySelector('[aria-invalid="true"]');
    if (firstInvalid) firstInvalid.focus();
    return count;
  }

  /** Form üstündeki genel mesaj kutusu. Boş mesaj kutuyu gizler. type: 'error' | 'success' | 'info' */
  function setFormMessage(form, message, type = 'error') {
    let box = form.querySelector('[data-form-message]');
    if (!box) {
      box = el('div', { class: 'form-alert', dataset: { formMessage: '' }, role: 'alert', hidden: true });
      form.prepend(box);
    }
    clear(box);
    if (!message) {
      box.hidden = true;
      return;
    }
    box.className = `form-alert form-alert--${type}`;
    box.append(icon(type === 'error' ? 'circle-alert' : type === 'success' ? 'circle-check' : 'info'), el('span', { text: message }));
    box.hidden = false;
    Utils.refreshIcons();
  }

  function setButtonLoading(button, loading) {
    if (!button) return;
    button.classList.toggle('is-loading', loading);
    button.disabled = loading;
    if (loading) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  }

  function bindPasswordToggles() {
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-toggle-password]');
      if (!button) return;
      const input = document.getElementById(button.dataset.togglePassword);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(show));
      button.setAttribute('aria-label', show ? 'Parolayı gizle' : 'Parolayı göster');
      clear(button).append(icon(show ? 'eye-off' : 'eye'));
      Utils.refreshIcons();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Navbar ve footer                                                    */
  /* ------------------------------------------------------------------ */

  const menu = { nav: null, toggle: null };
  let menuEventsBound = false;

  function setMenuOpen(open) {
    if (!menu.nav || !menu.toggle) return;
    menu.nav.classList.toggle('is-open', open);
    menu.toggle.setAttribute('aria-expanded', String(open));
    menu.toggle.setAttribute('aria-label', open ? 'Menüyü kapat' : 'Menüyü aç');
    clear(menu.toggle).append(icon(open ? 'x' : 'menu'));
    Utils.refreshIcons();
  }

  function bindMenuEvents() {
    if (menuEventsBound) return;
    menuEventsBound = true;

    document.addEventListener('click', (event) => {
      if (!menu.nav || !menu.nav.classList.contains('is-open')) return;
      if (menu.toggle.contains(event.target)) return;
      if (!menu.nav.contains(event.target) || event.target.closest('a')) setMenuOpen(false);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.nav && menu.nav.classList.contains('is-open')) {
        setMenuOpen(false);
        menu.toggle.focus();
      }
    });

    window.matchMedia('(min-width: 900px)').addEventListener('change', (event) => {
      if (event.matches) setMenuOpen(false);
    });
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    const first = Array.from(parts[0])[0];
    const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : '';
    return (first + last).toLocaleUpperCase('tr-TR');
  }

  function navLink(href, iconName, label, isCurrent) {
    return el(
      'li',
      {},
      el('a', { class: 'nav-link', href, 'aria-current': isCurrent ? 'page' : false }, [icon(iconName), el('span', { text: label })])
    );
  }

  function handleLogout() {
    Auth.logout();
    setFlash('Çıkış yaptın. Görüşmek üzere!', 'info');
    redirect('index.html');
  }

  function renderHeader(page, user) {
    const header = document.getElementById('siteHeader');
    if (!header) return;
    clear(header);

    const links = [
      navLink('index.html', 'house', 'Ana Sayfa', page === 'home'),
      navLink('index.html#kutuphane', 'book-open', 'Kütüphane', false),
      navLink('my-library.html', 'bookmark', 'Kitaplığım', page === 'my-library')
    ];
    if (user && user.role === Auth.ROLES.ADMIN) {
      links.push(navLink('admin.html', 'shield-check', 'Yönetim Paneli', page === 'admin'));
    }

    const actions = el('div', { class: 'nav-actions' });
    if (user) {
      actions.append(
        el('div', { class: 'user-chip', title: user.email }, [
          el('span', { class: 'avatar', 'aria-hidden': 'true', text: initials(user.fullName) }),
          el('span', { class: 'user-chip__text' }, [
            el('span', { class: 'user-chip__name', text: user.fullName }),
            el('span', {
              class: 'user-chip__meta',
              text: user.role === Auth.ROLES.ADMIN ? 'Yönetici' : `@${user.username}`
            })
          ])
        ]),
        el('button', { type: 'button', class: 'btn btn--outline-light btn--sm', onClick: handleLogout }, [
          icon('log-out'),
          'Çıkış Yap'
        ])
      );
    } else {
      actions.append(
        el('a', { class: 'btn btn--outline-light btn--sm', href: 'login.html' }, [icon('log-in'), 'Giriş Yap']),
        el('a', { class: 'btn btn--light btn--sm', href: 'register.html' }, [icon('user-plus'), 'Kayıt Ol'])
      );
    }

    const toggle = el(
      'button',
      {
        type: 'button',
        class: 'icon-btn nav-toggle',
        'aria-expanded': 'false',
        'aria-controls': 'primaryNav',
        'aria-label': 'Menüyü aç'
      },
      icon('menu')
    );
    const nav = el('nav', { class: 'site-nav', id: 'primaryNav', 'aria-label': 'Ana menü' }, [
      el('ul', { class: 'nav-links' }, links),
      actions
    ]);

    menu.nav = nav;
    menu.toggle = toggle;
    toggle.addEventListener('click', () => setMenuOpen(!nav.classList.contains('is-open')));

    header.append(
      el('div', { class: 'container header-inner' }, [
        el('a', { class: 'brand', href: 'index.html', 'aria-label': `${APP_NAME} — ana sayfa` }, [
          el('span', { class: 'brand__mark', 'aria-hidden': 'true' }, icon('library')),
          el('span', { class: 'brand__text' }, [
            el('span', { class: 'brand__name', text: APP_NAME }),
            el('span', { class: 'brand__tag', text: APP_TAGLINE })
          ])
        ]),
        toggle,
        nav
      ])
    );

    bindMenuEvents();
    Utils.refreshIcons();
  }

  function renderFooter() {
    const footer = document.getElementById('siteFooter');
    if (!footer) return;
    clear(footer);
    footer.append(
      el('div', { class: 'container footer-inner' }, [
        el('div', { class: 'footer-brand' }, [
          el('span', { class: 'brand__name', text: APP_NAME }),
          el('p', {
            class: 'footer-text',
            text: 'Eğitim ve prototip amaçlı bir dijital kütüphane demosu. Veriler yalnızca bu tarayıcıda (localStorage) saklanır ve cihazlar arasında eşitlenmez.'
          })
        ]),
        el('p', { class: 'footer-note', text: `© ${new Date().getFullYear()} ${APP_NAME} — Demo sürümü` })
      ])
    );
  }

  /** Oturum durumu değiştiğinde navbar'ı yeniden çizer. */
  function refreshNavbar() {
    renderHeader(currentPage, Auth.getCurrentUser());
  }

  /* ------------------------------------------------------------------ */
  /* Kitap detay penceresi (tüm sayfalarda ortak)                        */
  /* ------------------------------------------------------------------ */

  const formatPositive = (value, formatter) => (Number(value) > 0 ? formatter(value) : '—');

  function metaItem(label, value) {
    return el('div', { class: 'meta-item' }, [el('dt', { text: label }), el('dd', { text: value })]);
  }

  /**
   * Kitap detay penceresini açar.
   * options.onChange: kitaplık/katalog durumu değiştiğinde çağrılır (liste yenilemek için).
   * options.onEdit(book): yönetici "Düzenle"ye basınca çağrılır; verilmezse admin.html?edit=<id> sayfasına gidilir.
   */
  function openBookDetail(bookId, options = {}) {
    const book = Books.getById(bookId);
    if (!book) {
      toast('Kitap bulunamadı.', 'error');
      return null;
    }
    const { onChange = null, onEdit = null } = options;
    const notifyChange = () => {
      if (typeof onChange === 'function') onChange();
    };

    const actionsHost = el('div', { class: 'book-detail__actions' });
    let modal = null;

    function handleAdd() {
      const result = Books.addToLibrary(book.id);
      toast(result.message, result.ok ? 'success' : result.code === 'DUPLICATE' ? 'warning' : 'error');
      renderActions();
      notifyChange();
    }

    function handleToggle() {
      const result = Books.toggleReadStatus(book.id);
      toast(result.message, result.ok ? 'success' : 'error');
      renderActions();
      notifyChange();
    }

    async function handleRemove() {
      const confirmed = await confirmDialog({
        title: 'Kitaplıktan kaldır',
        message: [
          `“${book.title}” kitabı kişisel kitaplığından kaldırılacak ve okuma durumun silinecek.`,
          'Kitap ana kütüphanede kalmaya devam eder.'
        ],
        confirmText: 'Kitaplıktan kaldır',
        danger: true
      });
      if (!confirmed) return;
      const result = Books.removeFromLibrary(book.id);
      toast(result.message, result.ok ? 'success' : 'error');
      renderActions();
      notifyChange();
    }

    function renderActions() {
      clear(actionsHost);
      const user = Auth.getCurrentUser();

      if (!user) {
        actionsHost.append(
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn--primary',
              onClick: () => redirectToLogin('Kitabı kitaplığına eklemek için giriş yapmalısın.')
            },
            [icon('bookmark-plus'), 'Kitaplığıma Ekle']
          )
        );
        Utils.refreshIcons();
        return;
      }

      const entry = Books.getEntry(user.id, book.id);
      if (!entry) {
        actionsHost.append(
          el('button', { type: 'button', class: 'btn btn--primary', onClick: handleAdd }, [icon('bookmark-plus'), 'Kitaplığıma Ekle'])
        );
      } else {
        const isRead = entry.status === Books.READ_STATUS.READ;
        actionsHost.append(
          el('div', { class: 'library-status' }, [
            el('span', { class: 'badge badge--accent' }, [icon('bookmark-check'), 'Kitaplığımda']),
            el('span', { class: `badge ${isRead ? 'badge--success' : 'badge--muted'}` }, [
              icon(isRead ? 'circle-check' : 'circle'),
              Books.READ_STATUS_LABELS[entry.status]
            ])
          ]),
          el('p', {
            class: 'library-status__dates',
            text: `Kitaplığa eklenme: ${Utils.formatDate(entry.addedAt)} · Durum son değişim: ${Utils.formatDate(entry.statusUpdatedAt)}`
          }),
          el('div', { class: 'button-row' }, [
            el('button', { type: 'button', class: 'btn btn--soft', onClick: handleToggle }, [
              icon(isRead ? 'book-open' : 'book-open-check'),
              isRead ? 'Okunmadı olarak işaretle' : 'Okundu olarak işaretle'
            ]),
            el('button', { type: 'button', class: 'btn btn--danger-outline', onClick: handleRemove }, [
              icon('bookmark-minus'),
              'Kitaplıktan kaldır'
            ])
          ])
        );
      }
      Utils.refreshIcons();
    }

    function handleEdit() {
      modal.close();
      if (typeof onEdit === 'function') onEdit(book);
      else window.location.assign(`admin.html?edit=${encodeURIComponent(book.id)}`);
    }

    async function handleDelete() {
      const guard = Auth.requireAdmin();
      if (!guard.ok) {
        toast(guard.message, 'error');
        return;
      }
      const confirmed = await confirmDialog({
        title: 'Kitabı sil',
        message: [
          `“${book.title}” kitabı katalogdan kalıcı olarak silinecek.`,
          'Bu kitabı kitaplığına eklemiş tüm kullanıcıların kitaplık kayıtları da silinir. Bu işlem geri alınamaz.'
        ],
        confirmText: 'Kitabı sil',
        danger: true
      });
      if (!confirmed) return;
      const result = Books.remove(book.id);
      toast(result.message, result.ok ? 'success' : 'error');
      if (result.ok) {
        modal.close();
        notifyChange();
      }
    }

    const adminPanel = Auth.isAdmin()
      ? el('div', { class: 'book-detail__admin' }, [
          el('span', { class: 'book-detail__admin-label', text: 'Yönetici işlemleri' }),
          el('div', { class: 'button-row' }, [
            el('button', { type: 'button', class: 'btn btn--secondary btn--sm', onClick: handleEdit }, [icon('pencil'), 'Düzenle']),
            el('button', { type: 'button', class: 'btn btn--danger-outline btn--sm', onClick: handleDelete }, [icon('trash-2'), 'Sil'])
          ])
        ])
      : null;

    const content = el('div', { class: 'book-detail' }, [
      el('div', { class: 'book-detail__cover' }, Utils.createCover(book, 'cover cover--lg')),
      el('div', { class: 'book-detail__info' }, [
        el(
          'div',
          { class: 'chip-list' },
          book.categories.map((category) => el('span', { class: 'chip', text: category }))
        ),
        el('p', { class: 'book-detail__author', text: book.author }),
        el('dl', { class: 'meta-grid' }, [
          metaItem('Yayın yılı', formatPositive(book.year, String)),
          metaItem('Sayfa sayısı', formatPositive(book.pages, Utils.formatNumber)),
          metaItem('ISBN', book.isbn || '—'),
          metaItem('Kataloğa eklenme', Utils.formatDate(book.addedAt))
        ]),
        el('h3', { class: 'book-detail__heading', text: 'Açıklama' }),
        el('p', { class: 'book-detail__description', text: book.description || 'Bu kitap için açıklama girilmemiş.' }),
        actionsHost,
        adminPanel
      ])
    ]);

    modal = openModal({ title: book.title, content, size: 'lg', className: 'modal--book' });
    renderActions();
    return modal;
  }

  /* ------------------------------------------------------------------ */
  /* Başlatma ve sayfa koruması                                          */
  /* ------------------------------------------------------------------ */

  async function runInit(options) {
    const { requireAuth = false, requireAdmin = false, guestOnly = false } = options;
    currentPage = options.page || document.body.dataset.page || '';

    const authState = await Auth.init();
    Books.init();
    Books.repairIntegrity();
    const user = Auth.getCurrentUser();

    if ((requireAuth || requireAdmin) && !user) {
      redirectToLogin(
        requireAdmin
          ? 'Yönetim paneline erişmek için yönetici hesabıyla giriş yapmalısın.'
          : 'Kitaplığını görmek için giriş yapmalısın.',
        currentPageFile()
      );
      return { ok: false, user: null };
    }

    if (requireAdmin && user.role !== Auth.ROLES.ADMIN) {
      setFlash('Bu sayfaya erişim yetkin yok.', 'error');
      redirect('index.html');
      return { ok: false, user };
    }

    if (guestOnly && user) {
      setFlash('Zaten giriş yapmış durumdasın.', 'info');
      redirect('index.html');
      return { ok: false, user };
    }

    delete document.body.dataset.guard;
    renderHeader(currentPage, user);
    renderFooter();
    bindPasswordToggles();

    // Başka sekmede giriş/çıkış yapılırsa bu sekmeyi tutarlı tutmak için yenile.
    window.addEventListener('storage', (event) => {
      if (event.key === Storage.KEYS.SESSION) window.location.reload();
    });

    const flash = consumeFlash();
    if (flash) toast(flash.message, flash.type);

    if (!authState.ok) toast(authState.message, 'error', 10000);
    if (!Storage.isAvailable()) {
      toast('Tarayıcı depolama alanı kullanılamıyor; veriler kalıcı olarak saklanamayacak.', 'warning', 10000);
    }

    return { ok: true, user, authReady: authState.ok };
  }

  /**
   * Sayfayı başlatır (yalnızca bir kez çalışır).
   * options: { page, requireAuth, requireAdmin, guestOnly }
   * Döndürür: Promise<{ ok, user }>. ok=false ise sayfa yönlendirilmektedir; betik devam etmemelidir.
   */
  function init(options = {}) {
    if (!initPromise) {
      initPromise = runInit(options).catch((error) => {
        console.error('Uygulama başlatılamadı:', error);
        delete document.body.dataset.guard;
        toast('Uygulama başlatılırken beklenmeyen bir hata oluştu. Sayfayı yenilemeyi dene.', 'error', 10000);
        return { ok: false, user: null };
      });
    }
    return initPromise;
  }

  ns.App = Object.freeze({
    APP_NAME,
    init,
    refreshNavbar,
    toast,
    openModal,
    confirm: confirmDialog,
    openBookDetail,
    setFlash,
    redirect,
    redirectToLogin,
    loginUrl,
    currentPageFile,
    setFieldError,
    clearFormErrors,
    applyFormErrors,
    setFormMessage,
    setButtonLoading
  });
})((window.LibApp = window.LibApp || {}));