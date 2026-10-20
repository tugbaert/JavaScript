/**
 * js/admin.js
 * admin.html için betik.
 * Bağımlılıklar: LibApp.Utils, Storage, Auth, Books, App
 * (yükleme sırası: utils → storage → auth → books → app → admin)
 *
 * UYARI: Buradaki rol kontrolleri tarayıcıda çalıştığı için gerçek güvenlik sağlamaz.
 * Gerçek uygulamada tüm yetkiler sunucuda doğrulanmalıdır.
 */
(function (ns) {
  'use strict';

  if (!ns.App || !ns.Books || !ns.Auth || !ns.Utils || !ns.Storage) {
    console.error('LibApp: admin.js için gerekli betikler yüklenmemiş. Script sırasını kontrol et.');
    return;
  }

  const { Utils, Storage, Auth, Books, App } = ns;
  const { el, clear, icon } = Utils;

  const TAB_NAMES = ['dashboard', 'books', 'users'];
  const BOOK_FORM_ID = 'bookForm';

  const bookState = { search: '', category: 'all', sort: 'title-asc' };
  const dom = {};
  const coverCache = new Map();
  let tabButtons = [];

  /* ------------------------------------------------------------------ */
  /* Yardımcılar                                                         */
  /* ------------------------------------------------------------------ */

  const hasKeys = (object) => Boolean(object) && Object.keys(object).length > 0;
  const setNumber = (node, value) => {
    if (node) node.textContent = Utils.formatNumber(value);
  };

  function collectDom() {
    const ids = [
      'statBooks', 'statUsers', 'statEntries', 'statRead', 'statUnread', 'recentBooks', 'dashAddBook',
      'addBookBtn', 'bookSearch', 'bookCategory', 'bookSort', 'bookResultCount', 'bookClearFilters',
      'bookTableWrap', 'bookTableBody', 'bookEmpty', 'userCount', 'userTableBody'
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
    const missing = ids.filter((id) => !dom[id]);
    if (missing.length > 0) {
      console.error(`admin.js: HTML'de gerekli öğeler bulunamadı: ${missing.join(', ')}`);
      return false;
    }
    return true;
  }

  /** Her yönetici işleminden önce rol kontrolü. Yetki yoksa yönlendirir ve false döner. */
  function ensureAdmin() {
    const guard = Auth.requireAdmin();
    if (guard.ok) return true;
    if (guard.code === 'AUTH_REQUIRED') {
      App.redirectToLogin(guard.message, 'admin.html');
    } else {
      App.setFlash(guard.message, 'error');
      App.redirect('index.html');
    }
    return false;
  }

  /** file:// adresinde history.replaceState hata verebilir; bu yüzden korumalıdır. */
  function replaceUrl(url) {
    try {
      window.history.replaceState(null, '', url);
    } catch (error) {
      console.warn('Adres çubuğu güncellenemedi:', error);
    }
  }

  /** Kapak düğümlerini önbellekten verir; her tuşta görseller yeniden istenmez. */
  function getCover(book, scope) {
    const key = [scope, book.id, book.coverUrl, book.title, book.author].join('\u0001');
    let node = coverCache.get(key);
    if (!node) {
      node = Utils.createCover(book, 'cover cover--thumb');
      coverCache.set(key, node);
    }
    return node;
  }

  function createEmptyState({ iconName, title, text, action }) {
    return el('div', { class: 'empty-state' }, [
      el('span', { class: 'empty-state__icon', 'aria-hidden': 'true' }, icon(iconName)),
      el('h3', { class: 'empty-state__title', text: title }),
      el('p', { class: 'empty-state__text', text }),
      action
    ]);
  }

  const cell = (label, className, children) => el('td', { class: className, dataset: { label } }, children);

  /* ------------------------------------------------------------------ */
  /* Sekmeler                                                            */
  /* ------------------------------------------------------------------ */

  function selectTab(name, options = {}) {
    const target = TAB_NAMES.includes(name) ? name : 'dashboard';
    tabButtons.forEach((tab) => {
      const selected = tab.dataset.tab === target;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(`panel-${tab.dataset.tab}`);
      if (panel) panel.hidden = !selected;
      if (selected && options.focus) tab.focus();
    });
    if (options.updateHash) replaceUrl(`#${target}`);
  }

  function setupTabs() {
    tabButtons = Array.from(document.querySelectorAll('.admin-tab[role="tab"]'));
    tabButtons.forEach((tab, index) => {
      tab.addEventListener('click', () => selectTab(tab.dataset.tab, { updateHash: true }));
      tab.addEventListener('keydown', (event) => {
        const keys = { ArrowRight: 1, ArrowLeft: -1 };
        let next = null;
        if (event.key in keys) next = (index + keys[event.key] + tabButtons.length) % tabButtons.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabButtons.length - 1;
        if (next === null) return;
        event.preventDefault();
        selectTab(tabButtons[next].dataset.tab, { focus: true, updateHash: true });
      });
    });
    window.addEventListener('hashchange', () => selectTab(window.location.hash.slice(1)));
    selectTab(window.location.hash.slice(1));
  }

  /* ------------------------------------------------------------------ */
  /* Özet (dashboard)                                                    */
  /* ------------------------------------------------------------------ */

  function renderDashboard() {
    const stats = Books.getCatalogStats();
    setNumber(dom.statBooks, stats.totalBooks);
    setNumber(dom.statUsers, stats.totalUsers);
    setNumber(dom.statEntries, stats.totalLibraryEntries);
    setNumber(dom.statRead, stats.readCount);
    setNumber(dom.statUnread, stats.unreadCount);

    clear(dom.recentBooks);
    if (stats.recentBooks.length === 0) {
      dom.recentBooks.append(el('li', { class: 'text-muted', text: 'Katalogda henüz kitap yok.' }));
      return;
    }
    stats.recentBooks.forEach((book) => {
      dom.recentBooks.append(
        el('li', { class: 'recent-item' }, [
          getCover(book, 'recent'),
          el('div', { class: 'recent-item__info' }, [
            el('button', {
              type: 'button',
              class: 'recent-item__title',
              text: book.title,
              'aria-label': `${book.title} — ayrıntıları göster`,
              onClick: () => openDetail(book.id)
            }),
            el('span', { class: 'recent-item__meta', text: `${book.author} · ${Utils.formatDate(book.addedAt)}` })
          ])
        ])
      );
    });
  }

  /* ------------------------------------------------------------------ */
  /* Kitap yönetimi: liste                                               */
  /* ------------------------------------------------------------------ */

  const hasBookFilters = () => bookState.search.trim() !== '' || bookState.category !== 'all';
  const getFilteredBooks = () =>
    Books.query({ search: bookState.search, category: bookState.category, sort: bookState.sort });

  function createBookRow(book) {
    const describe = (text) => `${text}: ${book.title}`;
    const actions = el('div', { class: 'row-actions' }, [
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--secondary btn--sm',
          dataset: { action: 'view' },
          'aria-label': describe('Ayrıntıları göster'),
          onClick: () => openDetail(book.id)
        },
        [icon('eye'), 'Ayrıntı']
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--soft btn--sm',
          dataset: { action: 'edit' },
          'aria-label': describe('Düzenle'),
          onClick: () => openBookForm(book)
        },
        [icon('pencil'), 'Düzenle']
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--danger-outline btn--sm',
          dataset: { action: 'delete' },
          'aria-label': describe('Sil'),
          onClick: () => handleDeleteBook(book)
        },
        [icon('trash-2'), 'Sil']
      )
    ]);

    return el('tr', { dataset: { bookId: book.id } }, [
      cell('Kapak', 'cell-cover', getCover(book, 'table')),
      cell('Kitap', 'cell-title', [
        el('span', { class: 'cell-title__name', text: book.title }),
        el('span', { class: 'cell-title__author', text: book.author })
      ]),
      cell(
        'Kategori',
        'cell-categories',
        el('div', { class: 'chip-list' }, book.categories.map((name) => el('span', { class: 'chip', text: name })))
      ),
      cell('Yıl', '', book.year > 0 ? String(book.year) : '—'),
      cell('ISBN', 'cell-isbn', book.isbn || '—'),
      cell('Sayfa', '', book.pages > 0 ? Utils.formatNumber(book.pages) : '—'),
      cell('İşlemler', 'cell-actions', actions)
    ]);
  }

  function renderBooks() {
    const total = Books.getAll().length;
    const list = getFilteredBooks();
    const active = hasBookFilters();
    const count = Utils.formatNumber(list.length);

    dom.bookResultCount.textContent = active
      ? `${count} kitap bulundu (toplam ${Utils.formatNumber(total)})`
      : `${count} kitap listeleniyor`;
    dom.bookClearFilters.hidden = !active;

    clear(dom.bookTableBody);
    clear(dom.bookEmpty);
    const hasRows = list.length > 0;
    dom.bookTableWrap.hidden = !hasRows;
    dom.bookEmpty.hidden = hasRows;

    if (hasRows) {
      const fragment = document.createDocumentFragment();
      list.forEach((book) => fragment.append(createBookRow(book)));
      dom.bookTableBody.append(fragment);
    } else if (total === 0) {
      dom.bookEmpty.append(
        createEmptyState({
          iconName: 'library',
          title: 'Katalogda kitap yok',
          text: 'İlk kitabı ekleyerek kütüphaneyi doldurmaya başlayabilirsin.',
          action: el('button', { type: 'button', class: 'btn btn--primary', onClick: () => openBookForm(null) }, [
            icon('plus'),
            'Yeni Kitap Ekle'
          ])
        })
      );
    } else {
      dom.bookEmpty.append(
        createEmptyState({
          iconName: 'search-x',
          title: 'Sonuç bulunamadı',
          text: 'Aramanızla eşleşen kitap bulunamadı. Farklı bir arama yapmayı veya filtreleri temizlemeyi deneyin.',
          action: el(
            'button',
            { type: 'button', class: 'btn btn--secondary', onClick: resetBookFilters },
            [icon('filter-x'), 'Filtreleri temizle']
          )
        })
      );
    }
    Utils.refreshIcons();
  }

  function resetBookFilters() {
    bookState.search = '';
    bookState.category = 'all';
    dom.bookSearch.value = '';
    dom.bookCategory.value = 'all';
    renderBooks();
  }

  function focusBookRow(bookId, action) {
    const target = dom.bookTableBody.querySelector(
      `[data-book-id="${CSS.escape(bookId)}"] [data-action="${action}"]`
    );
    (target || dom.bookResultCount).focus();
  }

  function setupBookControls() {
    dom.bookCategory.append(el('option', { value: 'all', text: 'Tüm kategoriler' }));
    Books.CATEGORIES.forEach((name) => dom.bookCategory.append(el('option', { value: name, text: name })));
    Books.SORT_OPTIONS.forEach((option) => dom.bookSort.append(el('option', { value: option.value, text: option.label })));
    dom.bookCategory.value = bookState.category;
    dom.bookSort.value = bookState.sort;

    // Gerçek zamanlı arama: her karakterde liste güncellenir.
    dom.bookSearch.addEventListener('input', () => {
      bookState.search = dom.bookSearch.value;
      renderBooks();
    });
    dom.bookCategory.addEventListener('change', () => {
      bookState.category = dom.bookCategory.value;
      renderBooks();
    });
    dom.bookSort.addEventListener('change', () => {
      bookState.sort = dom.bookSort.value;
      renderBooks();
    });
    dom.bookClearFilters.addEventListener('click', () => {
      resetBookFilters();
      dom.bookSearch.focus();
    });
    dom.addBookBtn.addEventListener('click', () => openBookForm(null));
    dom.dashAddBook.addEventListener('click', () => openBookForm(null));
  }

  /* ------------------------------------------------------------------ */
  /* Kitap yönetimi: detay, form, silme                                  */
  /* ------------------------------------------------------------------ */

  function openDetail(bookId) {
    const modal = App.openBookDetail(bookId, {
      onChange: renderAll,
      onEdit: (book) => openBookForm(book)
    });
    if (!modal) renderAll();
  }

  /** Etiketli form alanı üretir. */
  function createField({ label, name, value = '', required = true, hint = '', textarea = false, attrs = {} }) {
    const id = `${BOOK_FORM_ID}-${name}`;
    const hintId = hint ? `${id}-hint` : null;
    const control = el(textarea ? 'textarea' : 'input', {
      class: 'form-control',
      id,
      name,
      type: textarea ? false : 'text',
      required,
      'aria-describedby': hintId,
      ...attrs
    });
    control.value = value;

    return el('div', { class: 'form-group' }, [
      el('label', { class: 'form-label', for: id }, [
        label,
        required ? el('span', { class: 'required', 'aria-hidden': 'true', text: ' *' }) : null
      ]),
      control,
      hint ? el('p', { class: 'form-hint', id: hintId, text: hint }) : null
    ]);
  }

  function buildBookForm(book) {
    const data = book || {};
    const selected = new Set(Array.isArray(data.categories) ? data.categories : []);
    const canAutofocus = window.matchMedia('(hover: hover)').matches;

    const categories = el('fieldset', { class: 'form-group' }, [
      el('legend', { class: 'form-label' }, ['Kategori', el('span', { class: 'required', 'aria-hidden': 'true', text: ' *' })]),
      el(
        'div',
        { class: 'checkbox-grid' },
        Books.CATEGORIES.map((name) =>
          el('label', { class: 'check' }, [
            el('input', { type: 'checkbox', name: 'categories', value: name, checked: selected.has(name) }),
            el('span', { text: name })
          ])
        )
      ),
      el('p', { class: 'form-hint', text: 'Bir veya daha fazla kategori seçebilirsin.' })
    ]);

    return el('form', { id: BOOK_FORM_ID, class: 'book-form', novalidate: true, autocomplete: 'off' }, [
      el('div', { class: 'form-row' }, [
        createField({
          label: 'Kitap adı',
          name: 'title',
          value: data.title || '',
          attrs: { maxlength: '150', 'data-autofocus': canAutofocus }
        }),
        createField({ label: 'Yazar', name: 'author', value: data.author || '', attrs: { maxlength: '100' } })
      ]),
      categories,
      el('div', { class: 'form-row' }, [
        createField({
          label: 'Yayın yılı',
          name: 'year',
          value: data.year > 0 ? String(data.year) : '',
          attrs: { inputmode: 'numeric', maxlength: '4' }
        }),
        createField({
          label: 'Sayfa sayısı',
          name: 'pages',
          value: data.pages > 0 ? String(data.pages) : '',
          attrs: { inputmode: 'numeric', maxlength: '5' }
        })
      ]),
      createField({
        label: 'ISBN',
        name: 'isbn',
        value: data.isbn || '',
        hint: '10 veya 13 haneli olmalıdır; tire kullanabilirsin.',
        attrs: { maxlength: '20', spellcheck: 'false' }
      }),
      createField({
        label: 'Kapak görseli adresi',
        name: 'coverUrl',
        value: data.coverUrl || '',
        required: false,
        hint: 'http veya https ile başlayan bir adres. Boş bırakırsan varsayılan kapak kullanılır.',
        attrs: { inputmode: 'url', spellcheck: 'false', autocapitalize: 'none' }
      }),
      createField({
        label: 'Açıklama',
        name: 'description',
        value: data.description || '',
        textarea: true,
        hint: '10 ile 1000 karakter arasında.',
        attrs: { rows: '4', maxlength: '1000' }
      })
    ]);
  }

  function readBookForm(form) {
    const data = new FormData(form);
    return {
      title: data.get('title'),
      author: data.get('author'),
      categories: data.getAll('categories'),
      year: data.get('year'),
      isbn: data.get('isbn'),
      description: data.get('description'),
      coverUrl: data.get('coverUrl'),
      pages: data.get('pages')
    };
  }

  /** Yeni kitap (book = null) veya düzenleme (book verilmişse) formunu modal içinde açar. */
  function openBookForm(book) {
    if (!ensureAdmin()) return;

    const isEdit = Boolean(book);
    const form = buildBookForm(book);
    let modal = null;

    const cancelButton = el('button', { type: 'button', class: 'btn btn--secondary', text: 'Vazgeç', onClick: () => modal.close() });
    // Gönder düğmesi modal alt bilgisinde olduğu için forma "form" özniteliğiyle bağlanır.
    const submitButton = el(
      'button',
      { type: 'submit', class: 'btn btn--primary', form: BOOK_FORM_ID },
      [icon('save'), isEdit ? 'Değişiklikleri Kaydet' : 'Kitabı Ekle']
    );

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!ensureAdmin()) return;

      App.clearFormErrors(form);
      App.setFormMessage(form, '');
      App.setButtonLoading(submitButton, true);

      const input = readBookForm(form);
      const result = isEdit ? Books.update(book.id, input) : Books.create(input);
      App.setButtonLoading(submitButton, false);

      if (!result.ok) {
        if (hasKeys(result.errors)) App.applyFormErrors(form, result.errors);
        App.setFormMessage(form, result.message, 'error');
        modal.body.scrollTop = 0;
        console.warn('Kitap kaydedilemedi:', result.errors || result.message);
        return;
      }

      modal.close();
      App.toast(result.message, 'success');

      // Yeni kitap mevcut arama/filtre yüzünden gizli kalmasın.
      if (!isEdit && !getFilteredBooks().some((item) => item.id === result.book.id)) {
        bookState.search = '';
        bookState.category = 'all';
        dom.bookSearch.value = '';
        dom.bookCategory.value = 'all';
      }
      renderAll();
      focusBookRow(result.book.id, isEdit ? 'edit' : 'view');
    });

    modal = App.openModal({
      title: isEdit ? 'Kitabı Düzenle' : 'Yeni Kitap Ekle',
      size: 'md',
      content: form,
      footer: [cancelButton, submitButton]
    });
  }

  async function handleDeleteBook(book) {
    if (!ensureAdmin()) return;
    const confirmed = await App.confirm({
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
    App.toast(result.message, result.ok ? 'success' : 'error');
    renderAll();
    dom.bookResultCount.focus();
  }

  /* ------------------------------------------------------------------ */
  /* Kullanıcı yönetimi                                                  */
  /* ------------------------------------------------------------------ */

  function createUserRow(user, currentUserId) {
    const isSelf = user.id === currentUserId;
    const isAdminUser = user.role === Auth.ROLES.ADMIN;
    const selfHint = 'Kendi hesabını bu panelden yönetemezsin.';

    const toggleButton = el(
      'button',
      {
        type: 'button',
        class: 'btn btn--secondary btn--sm',
        dataset: { action: 'toggle' },
        disabled: isSelf,
        title: isSelf ? selfHint : false,
        'aria-label': `${user.active ? 'Devre dışı bırak' : 'Etkinleştir'}: ${user.fullName}`,
        onClick: () => handleToggleUser(user)
      },
      [icon(user.active ? 'user-x' : 'user-check'), user.active ? 'Devre dışı bırak' : 'Etkinleştir']
    );
    const deleteButton = el(
      'button',
      {
        type: 'button',
        class: 'btn btn--danger-outline btn--sm',
        dataset: { action: 'delete' },
        disabled: isSelf,
        title: isSelf ? selfHint : false,
        'aria-label': `Sil: ${user.fullName}`,
        onClick: () => handleDeleteUser(user)
      },
      [icon('trash-2'), 'Sil']
    );

    return el('tr', { dataset: { userId: user.id } }, [
      cell('Ad soyad', '', el('span', { class: 'name-with-badge' }, [
        el('span', { text: user.fullName }),
        isSelf ? el('span', { class: 'badge badge--accent', text: 'Sen' }) : null
      ])),
      cell('Kullanıcı adı', '', `@${user.username}`),
      cell('E-posta', 'cell-email', user.email),
      cell(
        'Rol',
        '',
        el('span', { class: `badge ${isAdminUser ? 'badge--accent' : 'badge--muted'}`, text: isAdminUser ? 'Yönetici' : 'Kullanıcı' })
      ),
      cell(
        'Durum',
        '',
        el('span', { class: `badge ${user.active ? 'badge--success' : 'badge--danger'}`, text: user.active ? 'Etkin' : 'Devre dışı' })
      ),
      cell('Kayıt tarihi', '', user.createdAt ? Utils.formatDate(user.createdAt) : '—'),
      cell('İşlemler', 'cell-actions', el('div', { class: 'row-actions' }, [toggleButton, deleteButton]))
    ]);
  }

  function renderUsers() {
    const result = Auth.listUsers();
    clear(dom.userTableBody);
    if (!result.ok) {
      App.toast(result.message || 'Kullanıcılar listelenemedi.', 'error');
      return;
    }
    const me = Auth.getCurrentUser();
    const fragment = document.createDocumentFragment();
    result.users.forEach((user) => fragment.append(createUserRow(user, me ? me.id : '')));
    dom.userTableBody.append(fragment);
    dom.userCount.textContent = `${Utils.formatNumber(result.users.length)} kayıtlı kullanıcı`;
    Utils.refreshIcons();
  }

  function focusUserRow(userId, action) {
    const target = dom.userTableBody.querySelector(
      `[data-user-id="${CSS.escape(userId)}"] [data-action="${action}"]:not(:disabled)`
    );
    (target || dom.userCount).focus();
  }

  async function handleToggleUser(user) {
    if (!ensureAdmin()) return;

    if (user.active) {
      const confirmed = await App.confirm({
        title: 'Kullanıcıyı devre dışı bırak',
        message: [
          `“${user.fullName}” (@${user.username}) hesabı devre dışı bırakılacak.`,
          'Kullanıcı giriş yapamaz; kitaplık verileri korunur. İstediğin zaman yeniden etkinleştirebilirsin.'
        ],
        confirmText: 'Devre dışı bırak',
        danger: true
      });
      if (!confirmed) return;
    }

    const result = Auth.setUserActive(user.id, !user.active);
    App.toast(result.message, result.ok ? 'success' : 'error');
    renderAll();
    focusUserRow(user.id, 'toggle');
  }

  async function handleDeleteUser(user) {
    if (!ensureAdmin()) return;
    const confirmed = await App.confirm({
      title: 'Kullanıcıyı sil',
      message: [
        `“${user.fullName}” (@${user.username}) hesabı kalıcı olarak silinecek.`,
        'Kullanıcının kişisel kitaplık kayıtları ve okuma durumları da silinir. Bu işlem geri alınamaz.'
      ],
      confirmText: 'Kullanıcıyı sil',
      danger: true
    });
    if (!confirmed) return;

    const result = Auth.deleteUser(user.id);
    App.toast(result.message, result.ok ? 'success' : 'error');
    renderAll();
    dom.userCount.focus();
  }

  /* ------------------------------------------------------------------ */
  /* Genel çizim ve başlatma                                             */
  /* ------------------------------------------------------------------ */

  function renderAll() {
    // Oturum başka sekmede değiştiyse yetkiyi yeniden doğrula.
    if (!ensureAdmin()) return;
    try {
      renderDashboard();
      renderBooks();
      renderUsers();
      Utils.refreshIcons();
    } catch (error) {
      console.error('Yönetim paneli çizilemedi:', error);
      App.toast('Panel görüntülenirken bir hata oluştu. Sayfayı yenilemeyi dene.', 'error');
    }
  }

  /** admin.html?edit=<kitapId> ile gelindiyse düzenleme formunu açar. */
  function handleEditParam() {
    const id = Utils.getQueryParam('edit');
    if (!id) return;

    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('edit');
      replaceUrl(`${url.pathname}${url.search}${url.hash}`);
    } catch (error) {
      console.warn('edit parametresi temizlenemedi:', error);
    }

    const book = Books.getById(id);
    if (!book) {
      App.toast('Düzenlenmek istenen kitap bulunamadı.', 'error');
      return;
    }
    selectTab('books', { updateHash: true });
    openBookForm(book);
  }

  function start(context) {
    if (!context.ok) return; // Sayfa yönlendiriliyor (yetkisiz erişim); devam etme.
    if (!collectDom()) return;

    setupTabs();
    setupBookControls();
    renderAll();
    handleEditParam();

    // Başka sekmede veri değişirse paneli güncel tut.
    window.addEventListener('storage', (event) => {
      const watched = [Storage.KEYS.BOOKS, Storage.KEYS.USERS, Storage.KEYS.USER_BOOKS];
      if (event.key === null || watched.includes(event.key)) renderAll();
    });
  }

  App.init({ page: 'admin', requireAdmin: true }).then(start);
})((window.LibApp = window.LibApp || {}));