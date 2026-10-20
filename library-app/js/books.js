/**
 * js/books.js
 * Katalog ve kişisel kitaplık iş mantığı. LibApp.Utils, Storage ve Auth'a bağımlıdır.
 *
 * Veri modelleri:
 *  Kitap:    { id, title, author, categories[], year, isbn, description, coverUrl, pages, addedAt, updatedAt? }
 *  Kayıt:    { userId, bookId, status: 'unread' | 'read', addedAt, statusUpdatedAt }
 *
 * Silme politikası: Bir kitap silinince tüm kullanıcıların kişisel kitaplıklarındaki
 * o kitaba ait kayıtlar da silinir (yetim kayıt bırakılmaz).
 */
(function (ns) {
  'use strict';

  const { Storage, Utils, Auth } = ns;

  const CATEGORIES = Object.freeze([
    'Roman',
    'Bilim Kurgu',
    'Klasik',
    'Felsefe',
    'Psikoloji',
    'Tarih',
    'Fantastik',
    'Diğer'
  ]);

  const READ_STATUS = Object.freeze({ UNREAD: 'unread', READ: 'read' });
  const READ_STATUS_LABELS = Object.freeze({ unread: 'Okunmadı', read: 'Okundu' });

  const SORT_OPTIONS = Object.freeze([
    { value: 'title-asc', label: 'Kitap adı (A-Z)' },
    { value: 'title-desc', label: 'Kitap adı (Z-A)' },
    { value: 'author-asc', label: 'Yazar (A-Z)' },
    { value: 'added-desc', label: 'En son eklenenler' },
    { value: 'year-desc', label: 'Yayın yılı (yeniden eskiye)' },
    { value: 'year-asc', label: 'Yayın yılı (eskiden yeniye)' },
    { value: 'pages-asc', label: 'Sayfa sayısı (azdan çoğa)' },
    { value: 'pages-desc', label: 'Sayfa sayısı (çoktan aza)' }
  ]);

  const EPOCH_ISO = new Date(0).toISOString();

  /* ------------------------------------------------------------------ */
  /* Başlangıç verisi: 20 örnek kitap (tek veri dizisi)                  */
  /* Kapaklar Open Library'den ISBN ile istenir; bulunamazsa uygulama    */
  /* otomatik olarak varsayılan kapağı gösterir.                         */
  /* ------------------------------------------------------------------ */

  const coverFromIsbn = (isbn) => `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;

  const SEED_BOOKS = [
    {
      id: 'book_001',
      title: 'Suç ve Ceza',
      author: 'Fyodor Dostoyevski',
      categories: ['Klasik', 'Roman', 'Psikoloji'],
      year: 1866,
      isbn: '9780140449136',
      description: "Yoksul bir öğrenci olan Raskolnikov'un işlediği cinayetin ardından yaşadığı vicdan azabını ve ahlaki hesaplaşmasını anlatan psikolojik bir başyapıt.",
      coverUrl: coverFromIsbn('9780140449136'),
      pages: 592,
      addedAt: '2025-09-01T09:00:00.000Z'
    },
    {
      id: 'book_002',
      title: 'Sefiller',
      author: 'Victor Hugo',
      categories: ['Klasik', 'Roman', 'Tarih'],
      year: 1862,
      isbn: '9780451419439',
      description: "Jean Valjean'ın adalet, merhamet ve af üzerinden dönüşümünü, 19. yüzyıl Fransa'sının toplumsal manzarası içinde anlatan epik roman.",
      coverUrl: coverFromIsbn('9780451419439'),
      pages: 1463,
      addedAt: '2025-09-02T09:00:00.000Z'
    },
    {
      id: 'book_003',
      title: 'Küçük Prens',
      author: 'Antoine de Saint-Exupéry',
      categories: ['Klasik', 'Felsefe', 'Diğer'],
      year: 1943,
      isbn: '9780156012195',
      description: 'Çöle düşen bir pilotun, küçük bir gezegenden gelen prensle karşılaşmasını anlatan; dostluk, sevgi ve büyümek üzerine masalsı bir klasik.',
      coverUrl: coverFromIsbn('9780156012195'),
      pages: 96,
      addedAt: '2025-09-03T09:00:00.000Z'
    },
    {
      id: 'book_004',
      title: 'Simyacı',
      author: 'Paulo Coelho',
      categories: ['Roman', 'Felsefe'],
      year: 1988,
      isbn: '9780062315007',
      description: "Endülüslü çoban Santiago'nun bir rüyanın peşinden Mısır piramitlerine uzanan yolculuğunu anlatan felsefi bir macera.",
      coverUrl: coverFromIsbn('9780062315007'),
      pages: 208,
      addedAt: '2025-09-04T09:00:00.000Z'
    },
    {
      id: 'book_005',
      title: '1984',
      author: 'George Orwell',
      categories: ['Bilim Kurgu', 'Klasik', 'Felsefe'],
      year: 1949,
      isbn: '9780451524935',
      description: 'Gözetimin, propagandanın ve düşünce kontrolünün sınırsız olduğu totaliter bir düzende bireyin direnişini anlatan distopya.',
      coverUrl: coverFromIsbn('9780451524935'),
      pages: 328,
      addedAt: '2025-09-05T09:00:00.000Z'
    },
    {
      id: 'book_006',
      title: 'Hayvan Çiftliği',
      author: 'George Orwell',
      categories: ['Klasik', 'Roman'],
      year: 1945,
      isbn: '9780451526342',
      description: 'Çiftlik hayvanlarının isyanını ve devrimin zamanla nasıl yozlaştığını anlatan, iktidar eleştirisi taşıyan alegorik bir hiciv.',
      coverUrl: coverFromIsbn('9780451526342'),
      pages: 144,
      addedAt: '2025-09-06T09:00:00.000Z'
    },
    {
      id: 'book_007',
      title: 'Dönüşüm',
      author: 'Franz Kafka',
      categories: ['Klasik', 'Roman', 'Felsefe'],
      year: 1915,
      isbn: '9780553213690',
      description: "Bir sabah kendini dev bir böceğe dönüşmüş bulan Gregor Samsa'nın yabancılaşmasını ve ailesiyle ilişkisini anlatan kısa roman.",
      coverUrl: coverFromIsbn('9780553213690'),
      pages: 201,
      addedAt: '2025-09-07T09:00:00.000Z'
    },
    {
      id: 'book_008',
      title: 'Satranç',
      author: 'Stefan Zweig',
      categories: ['Roman', 'Psikoloji'],
      year: 1942,
      isbn: '9781590175309',
      description: 'Bir yolcu gemisinde geçen satranç düellosu üzerinden esaret, takıntı ve zihinsel yıkımı işleyen yoğun bir novella.',
      coverUrl: coverFromIsbn('9781590175309'),
      pages: 80,
      addedAt: '2025-09-08T09:00:00.000Z'
    },
    {
      id: 'book_009',
      title: 'Martin Eden',
      author: 'Jack London',
      categories: ['Roman', 'Klasik'],
      year: 1909,
      isbn: '9780141441931',
      description: 'Denizci Martin Eden’in aşk ve edebiyat tutkusuyla kendini yetiştirme mücadelesini, başarının getirdiği boşluğu anlatan roman.',
      coverUrl: coverFromIsbn('9780141441931'),
      pages: 464,
      addedAt: '2025-09-09T09:00:00.000Z'
    },
    {
      id: 'book_010',
      title: 'Beyaz Diş',
      author: 'Jack London',
      categories: ['Roman', 'Klasik'],
      year: 1906,
      isbn: '9780486269689',
      description: "Yarı kurt yarı köpek bir yavrunun, Klondike'ın acımasız doğasında vahşilikten evcilliğe uzanan yolculuğunu anlatır.",
      coverUrl: coverFromIsbn('9780486269689'),
      pages: 228,
      addedAt: '2025-09-10T09:00:00.000Z'
    },
    {
      id: 'book_011',
      title: 'Serenad',
      author: 'Zülfü Livaneli',
      categories: ['Roman', 'Tarih'],
      year: 2011,
      isbn: '9789750802010',
      description: 'Geçmişin acıları ve kayıp bir aşk etrafında, farklı coğrafyalarda geçen duygusal ve çok katmanlı bir roman.',
      coverUrl: coverFromIsbn('9789750802010'),
      pages: 456,
      addedAt: '2025-09-11T09:00:00.000Z'
    },
    {
      id: 'book_012',
      title: 'Kürk Mantolu Madonna',
      author: 'Sabahattin Ali',
      categories: ['Roman', 'Klasik'],
      year: 1943,
      isbn: '9789753638029',
      description: "Raif Efendi'nin Berlin'de tanıştığı ressam Maria Puder'e duyduğu tutkulu aşkı ve yalnızlığı anlatan klasik Türk romanı.",
      coverUrl: coverFromIsbn('9789753638029'),
      pages: 160,
      addedAt: '2025-09-12T09:00:00.000Z'
    },
    {
      id: 'book_013',
      title: 'İçimizdeki Şeytan',
      author: 'Sabahattin Ali',
      categories: ['Roman', 'Psikoloji'],
      year: 1940,
      isbn: '9789753638388',
      description: "Ömer ile Macide'nin ilişkisi üzerinden bireyin iç çatışmalarını ve toplumsal baskıyı işleyen roman.",
      coverUrl: coverFromIsbn('9789753638388'),
      pages: 256,
      addedAt: '2025-09-13T09:00:00.000Z'
    },
    {
      id: 'book_014',
      title: 'Tutunamayanlar',
      author: 'Oğuz Atay',
      categories: ['Roman', 'Felsefe'],
      year: 1971,
      isbn: '9789754700114',
      description: "Turgut Özben'in intihar eden arkadaşı Selim Işık'ın izini sürmesini anlatan, modern Türk edebiyatının dönüm noktası sayılan roman.",
      coverUrl: coverFromIsbn('9789754700114'),
      pages: 724,
      addedAt: '2025-09-14T09:00:00.000Z'
    },
    {
      id: 'book_015',
      title: 'Saatleri Ayarlama Enstitüsü',
      author: 'Ahmet Hamdi Tanpınar',
      categories: ['Roman', 'Klasik'],
      year: 1962,
      isbn: '9789750805844',
      description: "Hayri İrdal'ın gözünden modernleşme, bürokrasi ve zaman üzerine ironik bir panorama sunan roman.",
      coverUrl: coverFromIsbn('9789750805844'),
      pages: 408,
      addedAt: '2025-09-15T09:00:00.000Z'
    },
    {
      id: 'book_016',
      title: 'Şeker Portakalı',
      author: 'José Mauro de Vasconcelos',
      categories: ['Roman'],
      year: 1968,
      isbn: '9789750738661',
      description: "Küçük Zezé'nin yoksulluk içindeki çocukluğunu, hayal gücünü ve şeker portakalı ağacıyla kurduğu dostluğu anlatan dokunaklı roman.",
      coverUrl: coverFromIsbn('9789750738661'),
      pages: 182,
      addedAt: '2025-09-16T09:00:00.000Z'
    },
    {
      id: 'book_017',
      title: 'Fareler ve İnsanlar',
      author: 'John Steinbeck',
      categories: ['Roman', 'Klasik'],
      year: 1937,
      isbn: '9780140177398',
      description: "Büyük Buhran döneminde iş arayan iki göçmen işçi George ile Lennie'nin dostluğunu ve hayallerini anlatan kısa roman.",
      coverUrl: coverFromIsbn('9780140177398'),
      pages: 112,
      addedAt: '2025-09-17T09:00:00.000Z'
    },
    {
      id: 'book_018',
      title: 'Dune',
      author: 'Frank Herbert',
      categories: ['Bilim Kurgu'],
      year: 1965,
      isbn: '9780441172719',
      description: 'Çöl gezegeni Arrakis’te baharat, iktidar ve kader etrafında şekillenen, bilim kurgunun en etkili destanlarından biri.',
      coverUrl: coverFromIsbn('9780441172719'),
      pages: 688,
      addedAt: '2025-09-18T09:00:00.000Z'
    },
    {
      id: 'book_019',
      title: 'Yüzüklerin Efendisi',
      author: 'J. R. R. Tolkien',
      categories: ['Fantastik', 'Klasik'],
      year: 1954,
      isbn: '9780618640157',
      description: "Orta Dünya'da Tek Yüzük'ü yok etmek için yola çıkan Yüzük Kardeşliği'nin destansı yolculuğu.",
      coverUrl: coverFromIsbn('9780618640157'),
      pages: 1216,
      addedAt: '2025-09-19T09:00:00.000Z'
    },
    {
      id: 'book_020',
      title: 'Fahrenheit 451',
      author: 'Ray Bradbury',
      categories: ['Bilim Kurgu', 'Klasik'],
      year: 1953,
      isbn: '9781451673319',
      description: "Kitapların yakıldığı bir gelecekte itfaiyeci Guy Montag'ın sorgulama sürecini anlatan distopik bir roman.",
      coverUrl: coverFromIsbn('9781451673319'),
      pages: 208,
      addedAt: '2025-09-20T09:00:00.000Z'
    }
  ];

  /* ------------------------------------------------------------------ */
  /* Veri okuma / temizleme                                              */
  /* ------------------------------------------------------------------ */

  const text = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
  const finiteNumber = (value) => (Number.isFinite(value) ? value : 0);

  /** Depodan gelen ham kitabı güvenli varsayılanlarla tamamlar; kullanılamazsa null döner. */
  function sanitizeBook(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
      return null;
    }
    const categories = Array.isArray(raw.categories)
      ? raw.categories.filter((category) => CATEGORIES.includes(category))
      : [];
    return {
      id: raw.id,
      title: raw.title,
      author: text(raw.author, 'Bilinmeyen yazar'),
      categories: categories.length > 0 ? categories : ['Diğer'],
      year: finiteNumber(raw.year),
      isbn: text(raw.isbn),
      description: text(raw.description),
      coverUrl: text(raw.coverUrl),
      pages: finiteNumber(raw.pages),
      addedAt: text(raw.addedAt, EPOCH_ISO),
      updatedAt: text(raw.updatedAt)
    };
  }

  function readBooks() {
    return Storage.getBooks().map(sanitizeBook).filter(Boolean);
  }

  function readEntries() {
    return Storage.getUserBooks()
      .filter((entry) => typeof entry.userId === 'string' && typeof entry.bookId === 'string')
      .map((entry) => {
        const addedAt = text(entry.addedAt, EPOCH_ISO);
        return {
          userId: entry.userId,
          bookId: entry.bookId,
          status: entry.status === READ_STATUS.READ ? READ_STATUS.READ : READ_STATUS.UNREAD,
          addedAt,
          statusUpdatedAt: text(entry.statusUpdatedAt, addedAt)
        };
      });
  }

  const isBookArray = (value) =>
    Array.isArray(value) &&
    value.every((item) => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string');

  /**
   * Katalog ve kişisel kitaplık depolarını hazırlar.
   * Örnek kitaplar YALNIZCA kitap deposu yoksa veya bozuksa yüklenir;
   * kullanıcı değişiklikleri sayfa yenilemesinde korunur.
   */
  function init() {
    const seeded = Storage.ensure(Storage.KEYS.BOOKS, () => Utils.deepCopy(SEED_BOOKS), isBookArray);
    Storage.ensure(Storage.KEYS.USER_BOOKS, () => [], Array.isArray);
    if (seeded) console.info(`${SEED_BOOKS.length} örnek kitap ilk kurulum için yüklendi.`);
    return seeded;
  }

  /**
   * Yetim (silinmiş kitap/kullanıcıya ait) ve çift kayıtları temizler.
   * Silinen kayıt sayısını döndürür. Auth.init() sonrasında çağrılmalıdır.
   */
  function repairIntegrity() {
    const bookIds = new Set(readBooks().map((book) => book.id));
    const userIds = new Set(Auth.getUserIds());
    const seen = new Set();
    let removed = 0;

    const cleaned = readEntries().filter((entry) => {
      const key = `${entry.userId}::${entry.bookId}`;
      const valid = bookIds.has(entry.bookId) && userIds.has(entry.userId) && !seen.has(key);
      if (valid) seen.add(key);
      else removed += 1;
      return valid;
    });

    if (removed > 0) {
      console.warn(`${removed} tutarsız kişisel kitaplık kaydı temizlendi.`);
      Storage.saveUserBooks(cleaned);
    }
    return removed;
  }

  /* ------------------------------------------------------------------ */
  /* Katalog sorguları                                                   */
  /* ------------------------------------------------------------------ */

  const getAll = () => readBooks();
  const getById = (id) => readBooks().find((book) => book.id === id) || null;

  const timeOf = (iso) => Date.parse(iso) || 0;

  const SORTERS = {
    'title-asc': (a, b) => Utils.compareText(a.title, b.title),
    'title-desc': (a, b) => Utils.compareText(b.title, a.title),
    'author-asc': (a, b) => Utils.compareText(a.author, b.author) || Utils.compareText(a.title, b.title),
    'added-desc': (a, b) => timeOf(b.addedAt) - timeOf(a.addedAt),
    'year-desc': (a, b) => b.year - a.year,
    'year-asc': (a, b) => a.year - b.year,
    'pages-asc': (a, b) => a.pages - b.pages,
    'pages-desc': (a, b) => b.pages - a.pages
  };

  /** Arama metnini normalleştirip kelimelere böler. Rakam/tire içeren ISBN parçalarında tireler atılır. */
  function tokenize(search) {
    return Utils.normalizeText(search)
      .split(' ')
      .map((token) => (/^[\d-]+$/.test(token) ? token.replace(/-/g, '') : token))
      .filter(Boolean);
  }

  /**
   * Arama + kategori + sıralama birlikte çalışır.
   * options.list verilirse (ör. kişisel kitaplık) yalnızca o liste üzerinde çalışır.
   * Arama; kitap adı, yazar, kategori ve ISBN içinde, başta/ortada/sonda eşleşir ve
   * girilen her kelimenin bulunmasını ister.
   */
  function query(options = {}) {
    const { list, search = '', category = 'all', sort = 'title-asc' } = options;
    const source = Array.isArray(list) ? list : readBooks();
    const tokens = tokenize(search);

    const result = source.filter((book) => {
      if (category && category !== 'all' && !book.categories.includes(category)) return false;
      if (tokens.length === 0) return true;
      const haystack = Utils.normalizeText(
        [book.title, book.author, book.categories.join(' '), book.isbn].join(' ')
      );
      return tokens.every((token) => haystack.includes(token));
    });

    return result.sort(SORTERS[sort] || SORTERS['title-asc']);
  }

  /** Her kategorideki kitap sayısı (verilen liste üzerinden). */
  function getCategoryCounts(list) {
    const source = Array.isArray(list) ? list : readBooks();
    return CATEGORIES.map((name) => ({
      name,
      count: source.filter((book) => book.categories.includes(name)).length
    }));
  }

  /* ------------------------------------------------------------------ */
  /* Katalog yönetimi (yalnızca admin)                                   */
  /* ------------------------------------------------------------------ */

  function toCategoryArray(value) {
    const items = Array.isArray(value) ? value : [value];
    const unique = [];
    items.forEach((item) => {
      const name = String(item ?? '').trim();
      if (name && !unique.includes(name)) unique.push(name);
    });
    return unique;
  }

  /**
   * Kitap formunu doğrular. { errors, clean } döner; errors boşsa clean kaydedilebilir.
   * ignoreId: düzenleme sırasında kitabın kendi ISBN'ini çakışma saymamak için.
   */
  function validateBookInput(input, books, ignoreId) {
    const errors = {};
    const maxYear = new Date().getFullYear() + 1;

    const clean = {
      title: String(input?.title ?? '').trim(),
      author: String(input?.author ?? '').trim(),
      categories: toCategoryArray(input?.categories ?? input?.category),
      year: Utils.parseStrictInt(input?.year),
      isbn: Utils.normalizeIsbn(input?.isbn),
      description: String(input?.description ?? '').trim(),
      coverUrl: String(input?.coverUrl ?? '').trim(),
      pages: Utils.parseStrictInt(input?.pages)
    };

    if (!clean.title) errors.title = 'Kitap adı zorunludur.';
    else if (clean.title.length > 150) errors.title = 'Kitap adı en fazla 150 karakter olabilir.';

    if (!clean.author) errors.author = 'Yazar adı zorunludur.';
    else if (clean.author.length > 100) errors.author = 'Yazar adı en fazla 100 karakter olabilir.';

    if (clean.categories.length === 0) errors.categories = 'En az bir kategori seç.';
    else if (clean.categories.some((category) => !CATEGORIES.includes(category))) {
      errors.categories = 'Geçersiz bir kategori seçildi.';
    }

    if (String(input?.year ?? '').trim() === '') errors.year = 'Yayın yılı zorunludur.';
    else if (Number.isNaN(clean.year) || clean.year < 1 || clean.year > maxYear) {
      errors.year = `Yayın yılı 1 ile ${maxYear} arasında bir sayı olmalıdır.`;
    }

    if (!clean.isbn) errors.isbn = 'ISBN zorunludur.';
    else if (!Utils.isValidIsbn(clean.isbn)) errors.isbn = 'ISBN 10 veya 13 haneli olmalıdır (tire kullanabilirsin).';
    else if (books.some((book) => book.id !== ignoreId && Utils.normalizeIsbn(book.isbn) === clean.isbn)) {
      errors.isbn = 'Bu ISBN ile kayıtlı başka bir kitap var.';
    }

    if (!clean.description) errors.description = 'Açıklama zorunludur.';
    else if (clean.description.length < 10) errors.description = 'Açıklama en az 10 karakter olmalıdır.';
    else if (clean.description.length > 1000) errors.description = 'Açıklama en fazla 1000 karakter olabilir.';

    if (clean.coverUrl && !Utils.isValidHttpUrl(clean.coverUrl)) {
      errors.coverUrl = 'Geçerli bir http veya https adresi gir ya da alanı boş bırak.';
    }

    if (String(input?.pages ?? '').trim() === '') errors.pages = 'Sayfa sayısı zorunludur.';
    else if (Number.isNaN(clean.pages) || clean.pages < 1 || clean.pages > 10000) {
      errors.pages = 'Sayfa sayısı 1 ile 10000 arasında bir sayı olmalıdır.';
    }

    return { errors, clean };
  }

  const validate = (input, ignoreId) => validateBookInput(input, readBooks(), ignoreId).errors;

  /** Yeni kitap ekler. Yalnızca admin. { ok, book?, errors?, message } döner. */
  function create(input) {
    const guard = Auth.requireAdmin();
    if (!guard.ok) return { ok: false, errors: {}, message: guard.message };

    const books = readBooks();
    const { errors, clean } = validateBookInput(input, books);
    if (Object.keys(errors).length > 0) {
      return { ok: false, errors, message: 'Lütfen formdaki hataları düzelt.' };
    }

    const now = Utils.nowISO();
    const book = { id: Utils.uid('book'), ...clean, addedAt: now, updatedAt: now };
    books.push(book);

    if (!Storage.saveBooks(books)) {
      return { ok: false, errors: {}, message: 'Kitap kaydedilemedi. Tarayıcı depolama alanını kontrol et.' };
    }
    return { ok: true, book, message: 'Kitap başarıyla eklendi.' };
  }

  /** Mevcut kitabı günceller. Yalnızca admin. */
  function update(id, input) {
    const guard = Auth.requireAdmin();
    if (!guard.ok) return { ok: false, errors: {}, message: guard.message };

    const books = readBooks();
    const book = books.find((item) => item.id === id);
    if (!book) return { ok: false, errors: {}, message: 'Kitap bulunamadı.' };

    const { errors, clean } = validateBookInput(input, books, id);
    if (Object.keys(errors).length > 0) {
      return { ok: false, errors, message: 'Lütfen formdaki hataları düzelt.' };
    }

    Object.assign(book, clean, { updatedAt: Utils.nowISO() });
    if (!Storage.saveBooks(books)) {
      return { ok: false, errors: {}, message: 'Değişiklik kaydedilemedi.' };
    }
    return { ok: true, book, message: 'Kitap başarıyla güncellendi.' };
  }

  /** Kitabı katalogdan ve tüm kişisel kitaplıklardan siler. Yalnızca admin. */
  function remove(id) {
    const guard = Auth.requireAdmin();
    if (!guard.ok) return { ok: false, message: guard.message };

    const books = readBooks();
    const book = books.find((item) => item.id === id);
    if (!book) return { ok: false, message: 'Kitap bulunamadı.' };

    if (!Storage.saveBooks(books.filter((item) => item.id !== id))) {
      return { ok: false, message: 'Kitap silinemedi.' };
    }

    // Önce katalog silinir, sonra kayıtlar; yarıda kalırsa repairIntegrity() yetimleri temizler.
    const entries = readEntries();
    const remainingEntries = entries.filter((entry) => entry.bookId !== id);
    const removedEntries = entries.length - remainingEntries.length;
    if (removedEntries > 0) Storage.saveUserBooks(remainingEntries);

    return { ok: true, book, removedEntries, message: 'Kitap başarıyla silindi.' };
  }

  /* ------------------------------------------------------------------ */
  /* Kişisel kitaplık (oturumdaki kullanıcıya özel)                      */
  /* ------------------------------------------------------------------ */

  function requireUser() {
    const user = Auth.getCurrentUser();
    if (!user) {
      return { ok: false, code: 'AUTH_REQUIRED', message: 'Bu işlem için giriş yapmalısın.' };
    }
    return { ok: true, user };
  }

  const getEntry = (userId, bookId) =>
    readEntries().find((entry) => entry.userId === userId && entry.bookId === bookId) || null;

  const isInLibrary = (userId, bookId) => getEntry(userId, bookId) !== null;

  /** Kullanıcının kitaplığı: [{ entry, book }]. Kataloğunda artık olmayan kitaplar atlanır. */
  function getUserLibrary(userId) {
    const booksById = new Map(readBooks().map((book) => [book.id, book]));
    return readEntries()
      .filter((entry) => entry.userId === userId)
      .map((entry) => ({ entry, book: booksById.get(entry.bookId) }))
      .filter((item) => item.book);
  }

  function addToLibrary(bookId) {
    const guard = requireUser();
    if (!guard.ok) return guard;

    if (!getById(bookId)) return { ok: false, code: 'NOT_FOUND', message: 'Kitap bulunamadı.' };

    const entries = readEntries();
    if (entries.some((entry) => entry.userId === guard.user.id && entry.bookId === bookId)) {
      return { ok: false, code: 'DUPLICATE', message: 'Bu kitap zaten kitaplığında bulunuyor.' };
    }

    const now = Utils.nowISO();
    const entry = {
      userId: guard.user.id,
      bookId,
      status: READ_STATUS.UNREAD,
      addedAt: now,
      statusUpdatedAt: now
    };
    entries.push(entry);

    if (!Storage.saveUserBooks(entries)) {
      return { ok: false, code: 'STORAGE_ERROR', message: 'Kitap kaydedilemedi. Tarayıcı depolama alanını kontrol et.' };
    }
    return { ok: true, entry, message: 'Kitap kişisel kitaplığına eklendi.' };
  }

  /** Kitabı yalnızca oturumdaki kullanıcının kitaplığından kaldırır; katalogdaki kitap silinmez. */
  function removeFromLibrary(bookId) {
    const guard = requireUser();
    if (!guard.ok) return guard;

    const entries = readEntries();
    const remaining = entries.filter((entry) => !(entry.userId === guard.user.id && entry.bookId === bookId));
    if (remaining.length === entries.length) {
      return { ok: false, code: 'NOT_FOUND', message: 'Bu kitap kitaplığında bulunmuyor.' };
    }
    if (!Storage.saveUserBooks(remaining)) {
      return { ok: false, code: 'STORAGE_ERROR', message: 'Kitap kitaplıktan kaldırılamadı.' };
    }
    return { ok: true, message: 'Kitap kişisel kitaplığından kaldırıldı.' };
  }

  function setReadStatus(bookId, status) {
    const guard = requireUser();
    if (!guard.ok) return guard;

    if (status !== READ_STATUS.READ && status !== READ_STATUS.UNREAD) {
      return { ok: false, code: 'INVALID_STATUS', message: 'Geçersiz okuma durumu.' };
    }

    const entries = readEntries();
    const entry = entries.find((item) => item.userId === guard.user.id && item.bookId === bookId);
    if (!entry) return { ok: false, code: 'NOT_FOUND', message: 'Bu kitap kitaplığında bulunmuyor.' };

    if (entry.status !== status) {
      entry.status = status;
      entry.statusUpdatedAt = Utils.nowISO();
      if (!Storage.saveUserBooks(entries)) {
        return { ok: false, code: 'STORAGE_ERROR', message: 'Okuma durumu kaydedilemedi.' };
      }
    }
    return { ok: true, entry, message: 'Okuma durumu güncellendi.' };
  }

  function toggleReadStatus(bookId) {
    const guard = requireUser();
    if (!guard.ok) return guard;
    const entry = getEntry(guard.user.id, bookId);
    if (!entry) return { ok: false, code: 'NOT_FOUND', message: 'Bu kitap kitaplığında bulunmuyor.' };
    return setReadStatus(
      bookId,
      entry.status === READ_STATUS.READ ? READ_STATUS.UNREAD : READ_STATUS.READ
    );
  }

  /* ------------------------------------------------------------------ */
  /* İstatistikler (gerçek veriden hesaplanır)                           */
  /* ------------------------------------------------------------------ */

  function getCatalogStats() {
    const books = readBooks();
    const bookIds = new Set(books.map((book) => book.id));
    const entries = readEntries().filter((entry) => bookIds.has(entry.bookId));
    const readCount = entries.filter((entry) => entry.status === READ_STATUS.READ).length;

    return {
      totalBooks: books.length,
      totalUsers: Auth.getUserCount(),
      totalLibraryEntries: entries.length,
      readCount,
      unreadCount: entries.length - readCount,
      recentBooks: books.slice().sort(SORTERS['added-desc']).slice(0, 5)
    };
  }

  function getUserStats(userId) {
    const items = getUserLibrary(userId);
    const read = items.filter((item) => item.entry.status === READ_STATUS.READ).length;
    return { total: items.length, read, unread: items.length - read };
  }

  ns.Books = Object.freeze({
    CATEGORIES,
    READ_STATUS,
    READ_STATUS_LABELS,
    SORT_OPTIONS,
    SEED_BOOKS,
    init,
    repairIntegrity,
    getAll,
    getById,
    query,
    getCategoryCounts,
    validate,
    create,
    update,
    remove,
    getEntry,
    isInLibrary,
    getUserLibrary,
    addToLibrary,
    removeFromLibrary,
    setReadStatus,
    toggleReadStatus,
    getCatalogStats,
    getUserStats
  });
})((window.LibApp = window.LibApp || {}));