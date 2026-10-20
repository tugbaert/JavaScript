/**
 * js/utils.js
 * Ortak yardımcı fonksiyonlar. Başka bir proje dosyasına bağımlı değildir.
 * Bu dosya, sayfalarda ilk yüklenen proje betiğidir.
 */
(function (ns) {
  'use strict';

  const trCollator = new Intl.Collator('tr-TR', { numeric: true });
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const SAFE_PAGE_PATTERN = /^[a-z0-9-]+\.html$/;

  /* ------------------------------------------------------------------ */
  /* Metin işlemleri                                                     */
  /* ------------------------------------------------------------------ */

  /**
   * Arama için metni normalleştirir:
   * - Türkçe kurallarına göre küçük harfe çevirir (I -> ı, İ -> i)
   * - Aksan ve çengelleri kaldırır (ş -> s, ğ -> g, ü -> u, ö -> o, ç -> c, é -> e)
   * - ı harfini i'ye indirger; böylece I, İ, ı ve i tutarlı eşleşir
   */
  function normalizeText(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .toLocaleLowerCase('tr-TR')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Türkçe alfabe sırasına göre karşılaştırma (sıralama için). */
  function compareText(a, b) {
    return trCollator.compare(String(a ?? ''), String(b ?? ''));
  }

  /** Metinden 0-359 arası sabit bir renk tonu üretir (varsayılan kapak rengi için). */
  function hashHue(text) {
    const source = String(text ?? '');
    let hash = 0;
    for (let i = 0; i < source.length; i += 1) {
      hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
    }
    return hash % 360;
  }

  /* ------------------------------------------------------------------ */
  /* Kimlik ve zaman                                                     */
  /* ------------------------------------------------------------------ */

  function uid(prefix = 'id') {
    let random;
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      random = window.crypto.randomUUID();
    } else {
      random = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
    return `${prefix}_${random}`;
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function deepCopy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  /* ------------------------------------------------------------------ */
  /* Biçimlendirme (Türkçe)                                              */
  /* ------------------------------------------------------------------ */

  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function formatDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString('tr-TR') : '—';
  }

  /* ------------------------------------------------------------------ */
  /* Doğrulama                                                           */
  /* ------------------------------------------------------------------ */

  function isValidEmail(value) {
    return typeof value === 'string' && value.length <= 254 && EMAIL_PATTERN.test(value.trim());
  }

  function isValidHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    try {
      const url = new URL(value.trim());
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (error) {
      return false;
    }
  }

  /** ISBN'den boşluk ve tireleri temizler. */
  function normalizeIsbn(value) {
    return String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
  }

  /** Yalnızca biçim kontrolü yapar: 13 rakam veya 9 rakam + rakam/X. */
  function isValidIsbn(value) {
    const isbn = normalizeIsbn(value);
    return /^\d{13}$/.test(isbn) || /^\d{9}[\dX]$/.test(isbn);
  }

  /** Yalnızca rakamlardan oluşan, makul uzunlukta bir tamsayı döndürür; aksi halde NaN. */
  function parseStrictInt(value) {
    const text = String(value ?? '').trim();
    return /^\d{1,9}$/.test(text) ? Number.parseInt(text, 10) : Number.NaN;
  }

  /** Yönlendirme hedefinin yalnızca bu projedeki bir .html sayfası olmasını sağlar. */
  function safePage(value, fallback) {
    return typeof value === 'string' && SAFE_PAGE_PATTERN.test(value) ? value : fallback;
  }

  function getQueryParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  /* ------------------------------------------------------------------ */
  /* Güvenli DOM üretimi                                                 */
  /* ------------------------------------------------------------------ */

  /**
   * Güvenli element oluşturucu. Metinler textContent / text node olarak eklenir,
   * hiçbir zaman HTML olarak yorumlanmaz.
   * attrs: { class, text, dataset: {}, onClick: fn, disabled: true, 'aria-label': '...' }
   */
  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key === 'class') {
        node.className = value;
      } else if (key === 'text') {
        node.textContent = value;
      } else if (key === 'dataset') {
        Object.entries(value).forEach(([dataKey, dataValue]) => {
          node.dataset[dataKey] = String(dataValue);
        });
      } else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    });
    [].concat(children).forEach((child) => {
      if (child === null || child === undefined || child === false) return;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    });
    return node;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  /** Lucide ikon yer tutucusu üretir. Gerçek SVG, refreshIcons() ile oluşur. */
  function icon(name, className = '') {
    return el('i', { 'data-lucide': name, class: className, 'aria-hidden': 'true' });
  }

  /** DOM'a eklenmiş yer tutucu ikonları SVG'ye çevirir. CDN yüklenemezse sessizce geçer. */
  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try {
        window.lucide.createIcons();
      } catch (error) {
        console.error('İkonlar oluşturulamadı:', error);
      }
    }
  }

  /**
   * Kitap kapağı bileşeni. Görsel yoksa, geçersizse veya yüklenemezse
   * başlık ve yazarı gösteren renkli varsayılan kapak kullanılır.
   */
  function createCover(book, className = 'cover') {
    const wrapper = el('div', { class: className });
    wrapper.style.setProperty('--cover-hue', String(hashHue(book.title)));

    const showFallback = () => {
      clear(wrapper);
      wrapper.classList.add('cover--fallback');
      wrapper.append(
        el('span', { class: 'cover-fallback__title', text: book.title }),
        el('span', { class: 'cover-fallback__author', text: book.author })
      );
    };

    if (!isValidHttpUrl(book.coverUrl)) {
      showFallback();
      return wrapper;
    }

    const image = el('img', {
      src: book.coverUrl.trim(),
      alt: `${book.title} kapak görseli`,
      loading: 'lazy',
      decoding: 'async',
      referrerpolicy: 'no-referrer'
    });
    image.addEventListener(
      'error',
      () => {
        console.warn(`Kapak görseli yüklenemedi, varsayılan kapak kullanılıyor: ${book.title}`);
        showFallback();
      },
      { once: true }
    );
    image.addEventListener(
      'load',
      () => {
        if (image.naturalWidth < 20) showFallback();
      },
      { once: true }
    );
    wrapper.append(image);
    return wrapper;
  }

  ns.Utils = Object.freeze({
    normalizeText,
    compareText,
    hashHue,
    uid,
    nowISO,
    deepCopy,
    formatDate,
    formatDateTime,
    formatNumber,
    isValidEmail,
    isValidHttpUrl,
    normalizeIsbn,
    isValidIsbn,
    parseStrictInt,
    safePage,
    getQueryParam,
    el,
    clear,
    icon,
    refreshIcons,
    createCover
  });
})((window.LibApp = window.LibApp || {}));