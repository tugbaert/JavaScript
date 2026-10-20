/**
 * js/library.js
 * index.html (ana kütüphane) ve my-library.html (kişisel kitaplık) için ortak betik.
 * Mod, <body data-page="home | my-library"> değerinden belirlenir.
 *
 * Bağımlılıklar: LibApp.Utils, Storage, Auth, Books, App
 * (yükleme sırası: utils → storage → auth → books → app → library)
 */
(function (ns) {
  'use strict';

  if (!ns.App || !ns.Books || !ns.Auth || !ns.Utils || !ns.Storage) {
    console.error('LibApp: library.js için gerekli betikler yüklenmemiş. Script sırasını kontrol et.');
    return;
  }

  const { Utils, Storage, Auth, Books, App } = ns;
  const { el, clear, icon } = Utils;

  const IS_LIBRARY = document.body.dataset.page === 'my-library';
  const READ = Books.READ_STATUS.READ;
  const UNREAD = Books.READ_STATUS.UNREAD;
  const MAX_VISIBLE_CATEGORIES = 2;
  const INITIAL_ANIMATION_MS = 900;

  const STATUS_FILTERS = [
    { value: 'all', label: 'Tümü' },
    { value: UNREAD, label: Books.READ_STATUS_LABELS[UNREAD] },
    { value: READ, label: Books.READ_STATUS_LABELS[READ] }
  ];

  /** Tüm filtreler tek durum nesnesinde tutulur; biri değişince diğerleri sıfırlanmaz. */
  const state = { search: '', category: 'all', status: 'all', sort: 'title-asc' };

  const dom = {};
  const categoryRefs = [];
  const statusRefs = [];
  const coverCache = new Map();
  let currentUser = null;
  let firstRender = true;

  /* ------------------------------------------------------------------ */
  /* DOM referansları                                                    */
  /* ------------------------------------------------------------------ */

  function collectDom() {
    const ids = {
      toolbar: 'toolbar',
      search: 'searchInput',
      searchClear: 'searchClear',
      categoryFilters: 'categoryFilters',
      statusFilters: 'statusFilters',
      sort: 'sortSelect',
      resultCount: 'resultCount',
      clearFilters: 'clearFilters',
      grid: 'bookGrid',
      emptyState: 'emptyState',
      statTotal: 'statTotal',
      statRead: 'statRead',
      statUnread: 'statUnread',
      heroBookCount: 'heroBookCount',
      heroAuthorCount: 'heroAuthorCount',
      heroCategoryCount: 'heroCategoryCount'
    };
    Object.entries(ids).forEach(([key, id]) => {
      dom[key] = document.getElementById(id);
    });

    const required = ['search', 'sort', 'resultCount', 'grid', 'emptyState'];
    const missing = required.filter((key) => !dom[key]);
    if (missing.length > 0) {
      console.error(`library.js: HTML'de gerekli öğeler bulunamadı: ${missing.join(', ')}`);
      return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Veri hazırlama                                                      */
  /* ------------------------------------------------------------------ */

  /** [{ book, entry }]: Kütüphane modunda tüm katalog, kitaplık modunda yalnızca kullanıcının kitapları. */
  function getItems() {
    if (IS_LIBRARY) {
      return Books.getUserLibrary(currentUser.id).map(({ book, entry }) => ({ book, entry }));
    }
    const entries = new Map();
    if (currentUser) {
      Books.getUserLibrary(currentUser.id).forEach(({ entry }) => entries.set(entry.bookId, entry));
    }
    return Books.getAll().map((book) => ({ book, entry: entries.get(book.id) || null }));
  }

  /** Arama + kategori + durum + sıralamayı birlikte uygular; sayaçları da hesaplar. */
  function computeView() {
    const items = getItems();
    const entryByBook = new Map(items.map((item) => [item.book.id, item.entry]));
    const allBooks = items.map((item) => item.book);

    const matchesStatus = (book) => {
      if (!IS_LIBRARY || state.status === 'all') return true;
      const entry = entryByBook.get(book.id);
      return Boolean(entry) && entry.status === state.status;
    };
    const statusBooks = allBooks.filter(matchesStatus);

    const visible = Books.query({ list: statusBooks, search: state.search, category: state.category, sort: state.sort });
    const categoryBase = Books.query({ list: statusBooks, search: state.search, category: 'all', sort: state.sort });
    const statusBase = Books.query({ list: allBooks, search: state.search, category: state.category, sort: state.sort });

    const categoryCounts = { all: categoryBase.length };
    Books.getCategoryCounts(categoryBase).forEach(({ name, count }) => {
      categoryCounts[name] = count;
    });

    const statusCounts = {
      all: statusBase.length,
      [READ]: statusBase.filter((book) => entryByBook.get(book.id)?.status === READ).length,
      [UNREAD]: statusBase.filter((book) => entryByBook.get(book.id)?.status === UNREAD).length
    };

    return { items, allBooks, entryByBook, visible, categoryCounts, statusCounts };
  }

  const hasActiveFilters = () => state.search.trim() !== '' || state.category !== 'all' || state.status !== 'all';

  /* ------------------------------------------------------------------ */
  /* Kart bileşenleri                                                    */
  /* ------------------------------------------------------------------ */

  /** Kapak düğümünü önbellekten verir; yüklenemeyen görseller her tuşta yeniden istenmez. */
  function getCover(book) {
    const key = [book.id, book.coverUrl, book.title, book.author].join('\u0001');
    let node = coverCache.get(key);
    if (!node) {
      node = Utils.createCover(book, 'cover');
      coverCache.set(key, node);
    }
    return node;
  }

  function createCategoryChips(book) {
    const chips = book.categories
      .slice(0, MAX_VISIBLE_CATEGORIES)
      .map((category) => el('span', { class: 'chip', text: category }));
    const rest = book.categories.slice(MAX_VISIBLE_CATEGORIES);
    if (rest.length > 0) {
      chips.push(
        el('span', { class: 'chip chip--more' }, [
          `+${rest.length}`,
          el('span', { class: 'visually-hidden', text: ` kategori daha: ${rest.join(', ')}` })
        ])
      );
    }
    return el('div', { class: 'chip-list' }, chips);
  }

  function createActions(book, entry) {
    const labelFor = (text) => `${text}: ${book.title}`;

    if (IS_LIBRARY) {
      if (!entry) return [];
      const isRead = entry.status === READ;
      const toggleText = isRead ? 'Okunmadı olarak işaretle' : 'Okundu olarak işaretle';
      return [
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn--soft btn--sm btn--block',
            dataset: { action: 'toggle' },
            'aria-label': labelFor(toggleText),
            onClick: () => handleToggle(book)
          },
          [icon(isRead ? 'book-open' : 'book-open-check'), toggleText]
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn--danger-outline btn--sm btn--block',
            dataset: { action: 'remove' },
            'aria-label': labelFor('Kitaplıktan kaldır'),
            onClick: () => handleRemove(book)
          },
          [icon('bookmark-minus'), 'Kitaplıktan kaldır']
        )
      ];
    }

    if (entry) {
      return [
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn--soft btn--sm btn--block',
            dataset: { action: 'add' },
            'aria-label': `Kitaplığımda: ${book.title} zaten kitaplığında`,
            onClick: () => handleAdd(book)
          },
          [icon('bookmark-check'), 'Kitaplığımda']
        )
      ];
    }

    return [
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--primary btn--sm btn--block',
          dataset: { action: 'add' },
          'aria-label': labelFor('Kitaplığıma Ekle'),
          onClick: () => handleAdd(book)
        },
        [icon('bookmark-plus'), 'Kitaplığıma Ekle']
      )
    ];
  }

  function createCard(book, entry, index) {
    const media = el('div', { class: 'book-card__media' }, [getCover(book)]);
    if (entry) {
      const isRead = entry.status === READ;
      media.append(
        el('span', { class: `badge book-card__badge ${isRead ? 'badge--success' : 'badge--muted'}` }, [
          icon(isRead ? 'circle-check' : 'circle'),
          Books.READ_STATUS_LABELS[entry.status]
        ])
      );
    }

    const titleButton = el('button', {
      type: 'button',
      class: 'book-card__title-btn',
      title: book.title,
      dataset: { action: 'open' },
      'aria-label': `${book.title} — ayrıntıları göster`,
      text: book.title,
      onClick: () => openDetail(book.id)
    });

    const card = el('li', { class: 'book-card', dataset: { bookId: book.id } }, [
      media,
      el('div', { class: 'book-card__body' }, [
        el('h3', { class: 'book-card__title' }, titleButton),
        el('p', { class: 'book-card__author', title: book.author, text: book.author }),
        createCategoryChips(book),
        el('div', { class: 'book-card__actions' }, createActions(book, entry))
      ])
    ]);

    card.style.setProperty('--i', String(Math.min(index, 11)));
    // Kartın boş bir yerine tıklamak da detayı açar (düğmeler kendi işini yapar).
    card.addEventListener('click', (event) => {
      if (event.target.closest('button, a')) return;
      openDetail(book.id);
    });
    return card;
  }

  /* ------------------------------------------------------------------ */
  /* Boş durum alanları                                                  */
  /* ------------------------------------------------------------------ */

  function createEmptyState({ iconName, title, text, action }) {
    return el('div', { class: 'empty-state' }, [
      el('span', { class: 'empty-state__icon', 'aria-hidden': 'true' }, icon(iconName)),
      el('h3', { class: 'empty-state__title', text: title }),
      el('p', { class: 'empty-state__text', text }),
      action
    ]);
  }

  function buildEmptyState(view) {
    if (view.items.length === 0) {
      if (IS_LIBRARY) {
        return createEmptyState({
          iconName: 'bookmark',
          title: 'Kitaplığın henüz boş',
          text: 'Ana kütüphanedeki kitapları “Kitaplığıma Ekle” düğmesiyle buraya ekleyerek kendi koleksiyonunu oluşturabilir ve okuma durumunu takip edebilirsin.',
          action: el('a', { class: 'btn btn--primary', href: 'index.html#kutuphane' }, [icon('book-open'), 'Ana Kütüphaneye Git'])
        });
      }
      const isAdmin = Boolean(currentUser) && currentUser.role === Auth.ROLES.ADMIN;
      return createEmptyState({
        iconName: 'library',
        title: 'Kütüphanede henüz kitap yok',
        text: isAdmin
          ? 'Yönetim panelinden yeni kitap ekleyebilirsin.'
          : 'Yönetici kitap eklediğinde burada görünecek.',
        action: isAdmin ? el('a', { class: 'btn btn--primary', href: 'admin.html' }, [icon('shield-check'), 'Yönetim Paneline Git']) : null
      });
    }

    return createEmptyState({
      iconName: 'search-x',
      title: 'Sonuç bulunamadı',
      text: 'Aramanızla eşleşen kitap bulunamadı. Farklı bir arama yapmayı veya filtreleri temizlemeyi deneyin.',
      action: el(
        'button',
        {
          type: 'button',
          class: 'btn btn--secondary',
          onClick: () => {
            resetFilters();
            dom.search.focus();
          }
        },
        [icon('filter-x'), 'Filtreleri temizle']
      )
    });
  }

  /* ------------------------------------------------------------------ */
  /* Filtre düğmeleri (bir kez oluşturulur, sonra yerinde güncellenir)   */
  /* ------------------------------------------------------------------ */

  function buildFilterGroup(container, options, refs, stateKey) {
    if (!container) return;
    options.forEach((option) => {
      const count = el('span', { class: 'filter-chip__count', text: '0' });
      const button = el(
        'button',
        {
          type: 'button',
          class: 'filter-chip',
          'aria-pressed': 'false',
          onClick: () => {
            state[stateKey] = option.value;
            render();
          }
        },
        [el('span', { text: option.label }), count]
      );
      refs.push({ value: option.value, label: option.label, button, count });
      container.append(button);
    });
  }

  function updateFilterGroup(refs, stateKey, counts) {
    refs.forEach((ref) => {
      const count = counts[ref.value] ?? 0;
      ref.count.textContent = Utils.formatNumber(count);
      ref.button.setAttribute('aria-pressed', String(state[stateKey] === ref.value));
      ref.button.setAttribute('aria-label', `${ref.label}, ${count} kitap`);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Çizim                                                               */
  /* ------------------------------------------------------------------ */

  function setNumber(node, value) {
    if (node) node.textContent = Utils.formatNumber(value);
  }

  function updateStats(view) {
    if (IS_LIBRARY) {
      const stats = Books.getUserStats(currentUser.id);
      setNumber(dom.statTotal, stats.total);
      setNumber(dom.statRead, stats.read);
      setNumber(dom.statUnread, stats.unread);
      return;
    }
    setNumber(dom.heroBookCount, view.allBooks.length);
    setNumber(dom.heroAuthorCount, new Set(view.allBooks.map((book) => Utils.normalizeText(book.author))).size);
    setNumber(dom.heroCategoryCount, new Set(view.allBooks.flatMap((book) => book.categories)).size);
  }

  function updateToolbar(view) {
    const active = hasActiveFilters();
    const query = state.search.trim();
    const count = Utils.formatNumber(view.visible.length);
    const headline = `${count} kitap ${active ? 'bulundu' : 'listeleniyor'}`;

    const details = [];
    if (query) details.push(`Arama: “${query}”`);
    if (state.category !== 'all') details.push(`Kategori: ${state.category}`);
    if (state.status !== 'all') details.push(`Durum: ${Books.READ_STATUS_LABELS[state.status]}`);

    dom.resultCount.textContent = details.length > 0 ? `${headline} · ${details.join(' · ')}` : headline;

    if (dom.clearFilters) dom.clearFilters.hidden = !active;
    if (dom.searchClear) dom.searchClear.hidden = state.search === '';
    if (IS_LIBRARY && dom.toolbar) dom.toolbar.hidden = view.items.length === 0;
  }

  function renderGrid(view) {
    const hasBooks = view.visible.length > 0;
    const fragment = document.createDocumentFragment();
    view.visible.forEach((book, index) => {
      fragment.append(createCard(book, view.entryByBook.get(book.id) || null, index));
    });

    clear(dom.grid);
    dom.grid.append(fragment);
    dom.grid.hidden = !hasBooks;

    clear(dom.emptyState);
    dom.emptyState.hidden = hasBooks;
    if (!hasBooks) dom.emptyState.append(buildEmptyState(view));

    if (firstRender) {
      firstRender = false;
      dom.grid.classList.add('is-initial');
      window.setTimeout(() => dom.grid.classList.remove('is-initial'), INITIAL_ANIMATION_MS);
    }
  }

  function findInGrid(bookId, selector) {
    return dom.grid.querySelector(`[data-book-id="${CSS.escape(bookId)}"] ${selector}`);
  }

  /** Liste yeniden çizildikten sonra odağı aynı karttaki aynı düğmeye geri verir. */
  function restoreFocus({ bookId, action }) {
    const target = findInGrid(bookId, `[data-action="${action}"]`);
    (target || dom.resultCount).focus();
  }

  function render(options = {}) {
    try {
      const view = computeView();
      updateStats(view);
      updateFilterGroup(categoryRefs, 'category', view.categoryCounts);
      updateFilterGroup(statusRefs, 'status', view.statusCounts);
      updateToolbar(view);
      renderGrid(view);
      Utils.refreshIcons();
      if (options.focus) restoreFocus(options.focus);
    } catch (error) {
      console.error('Kitap listesi çizilemedi:', error);
      App.toast('Kitap listesi görüntülenirken bir hata oluştu. Sayfayı yenilemeyi dene.', 'error');
    }
  }

  /* ------------------------------------------------------------------ */
  /* İşlemler                                                            */
  /* ------------------------------------------------------------------ */

  function resetFilters() {
    state.search = '';
    state.category = 'all';
    state.status = 'all';
    dom.search.value = '';
    render();
  }

  function clearSearch() {
    state.search = '';
    dom.search.value = '';
    render();
  }

  function handleAdd(book) {
    if (!currentUser) {
      App.redirectToLogin('Kitabı kitaplığına eklemek için giriş yapmalısın.');
      return;
    }
    const result = Books.addToLibrary(book.id);
    App.toast(result.message, result.ok ? 'success' : result.code === 'DUPLICATE' ? 'warning' : 'error');
    render({ focus: { bookId: book.id, action: 'add' } });
  }

  function handleToggle(book) {
    const result = Books.toggleReadStatus(book.id);
    App.toast(result.message, result.ok ? 'success' : 'error');
    render({ focus: { bookId: book.id, action: 'toggle' } });
  }

  async function handleRemove(book) {
    const confirmed = await App.confirm({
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
    App.toast(result.message, result.ok ? 'success' : 'error');
    render({ focus: { bookId: book.id, action: 'remove' } });
  }

  /** Detay penceresi kapanınca odağı, pencereyi açan karta geri verir (kart yeniden çizilmiş olabilir). */
  function openDetail(bookId) {
    const modal = App.openBookDetail(bookId, { onChange: () => render() });
    if (!modal) {
      render();
      return;
    }
    const observer = new MutationObserver(() => {
      if (document.body.contains(modal.overlay)) return;
      observer.disconnect();
      const target = findInGrid(bookId, '[data-action="open"]');
      if (target) target.focus({ preventScroll: true });
    });
    observer.observe(document.body, { childList: true });
  }

  /* ------------------------------------------------------------------ */
  /* Olaylar ve başlatma                                                 */
  /* ------------------------------------------------------------------ */

  function setupSearch() {
    state.search = dom.search.value;

    // Gerçek zamanlı arama: her karakter yazıldığında veya silindiğinde çalışır.
    dom.search.addEventListener('input', () => {
      state.search = dom.search.value;
      render();
    });

    dom.search.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dom.search.value !== '') {
        event.preventDefault();
        clearSearch();
      }
    });

    if (dom.searchClear) {
      dom.searchClear.addEventListener('click', () => {
        clearSearch();
        dom.search.focus();
      });
    }

    if (dom.clearFilters) {
      dom.clearFilters.addEventListener('click', () => {
        resetFilters();
        dom.search.focus();
      });
    }
  }

  function setupSort() {
    Books.SORT_OPTIONS.forEach((option) => {
      dom.sort.append(el('option', { value: option.value, text: option.label }));
    });
    dom.sort.value = state.sort;
    dom.sort.addEventListener('change', () => {
      state.sort = dom.sort.value;
      render();
    });
  }

  function setupFilters() {
    const categoryOptions = [{ value: 'all', label: 'Tümü' }].concat(
      Books.CATEGORIES.map((name) => ({ value: name, label: name }))
    );
    buildFilterGroup(dom.categoryFilters, categoryOptions, categoryRefs, 'category');
    buildFilterGroup(dom.statusFilters, STATUS_FILTERS, statusRefs, 'status');
  }

  function start(context) {
    if (!context.ok) return; // Sayfa yönlendiriliyor; devam etme.
    currentUser = context.user;

    if (!collectDom()) return;
    setupSearch();
    setupSort();
    setupFilters();
    render();

    // Başka sekmede katalog veya kitaplık değişirse bu sayfayı güncel tut.
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key === Storage.KEYS.BOOKS || event.key === Storage.KEYS.USER_BOOKS) {
        render();
      }
    });
  }

  App.init({ page: IS_LIBRARY ? 'my-library' : 'home', requireAuth: IS_LIBRARY }).then(start);
})((window.LibApp = window.LibApp || {}));