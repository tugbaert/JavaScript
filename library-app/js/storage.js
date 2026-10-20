/**
 * js/storage.js
 * localStorage erişim katmanı. Yalnızca LibApp.Utils'e bağımlı değildir;
 * hiçbir iş mantığı içermez, sadece güvenli okuma/yazma sağlar.
 */
(function (ns) {
  'use strict';

  const PREFIX = 'libapp_v1_';
  const BACKUP_SUFFIX = '__corrupt_backup';

  const KEYS = Object.freeze({
    BOOKS: `${PREFIX}books`,
    USERS: `${PREFIX}users`,
    USER_BOOKS: `${PREFIX}user_books`,
    SESSION: `${PREFIX}session`
  });

  const memoryStore = new Map();
  let storageAvailable = null;

  /** localStorage gerçekten kullanılabiliyor mu? (Gizli mod, kota, izin sorunları) */
  function isAvailable() {
    if (storageAvailable !== null) return storageAvailable;
    try {
      const testKey = `${PREFIX}__test__`;
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      storageAvailable = true;
    } catch (error) {
      console.error('localStorage kullanılamıyor, geçici bellek kullanılacak:', error);
      storageAvailable = false;
    }
    return storageAvailable;
  }

  function rawGet(key) {
    if (isAvailable()) return window.localStorage.getItem(key);
    return memoryStore.has(key) ? memoryStore.get(key) : null;
  }

  function rawSet(key, value) {
    if (isAvailable()) window.localStorage.setItem(key, value);
    else memoryStore.set(key, value);
  }

  function rawRemove(key) {
    if (isAvailable()) window.localStorage.removeItem(key);
    else memoryStore.delete(key);
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  /**
   * Anahtarı okur. Veri yoksa, JSON bozuksa veya validate false dönerse fallback döner.
   */
  function read(key, fallback, validate) {
    let raw;
    try {
      raw = rawGet(key);
    } catch (error) {
      console.error(`"${key}" okunamadı:`, error);
      return fallback;
    }
    if (raw === null) return fallback;
    try {
      const parsed = JSON.parse(raw);
      if (typeof validate === 'function' && !validate(parsed)) {
        throw new Error('Veri biçimi beklenenden farklı.');
      }
      return parsed;
    } catch (error) {
      console.error(`"${key}" verisi bozuk, varsayılan değer kullanılıyor:`, error);
      return fallback;
    }
  }

  /** Anahtara JSON yazar. Başarılıysa true, değilse false döner (ör. kota dolu). */
  function write(key, value) {
    try {
      rawSet(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error(`"${key}" yazılamadı:`, error);
      return false;
    }
  }

  function remove(key) {
    try {
      rawRemove(key);
    } catch (error) {
      console.error(`"${key}" silinemedi:`, error);
    }
  }

  /**
   * İlk kurulum yardımcısı. Anahtar yoksa veya bozuksa varsayılanı oluşturur.
   * Bozuk veri silinmeden önce "__corrupt_backup" anahtarına yedeklenir.
   * Yeni değer oluşturulduysa true, mevcut geçerli veri korunduysa false döner.
   */
  function ensure(key, createDefault, validate) {
    let raw = null;
    try {
      raw = rawGet(key);
    } catch (error) {
      console.error(`"${key}" okunamadı:`, error);
    }

    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        if (typeof validate !== 'function' || validate(parsed)) return false;
        console.warn(`"${key}" verisi geçersiz, yeniden oluşturuluyor.`);
      } catch (error) {
        console.warn(`"${key}" verisi bozuk, yeniden oluşturuluyor:`, error);
      }
      try {
        rawSet(`${key}${BACKUP_SUFFIX}`, raw);
      } catch (error) {
        console.error('Bozuk veri yedeklenemedi:', error);
      }
    }

    write(key, createDefault());
    return true;
  }

  /** Dizi okur; nesne olmayan öğeleri eler. Hata durumunda boş dizi döner. */
  function readArray(key) {
    return read(key, [], Array.isArray).filter(isPlainObject);
  }

  /* ---- Tür bazlı erişimciler ---- */

  const getBooks = () => readArray(KEYS.BOOKS);
  const saveBooks = (books) => write(KEYS.BOOKS, books);

  const getUsers = () => readArray(KEYS.USERS);
  const saveUsers = (users) => write(KEYS.USERS, users);

  const getUserBooks = () => readArray(KEYS.USER_BOOKS);
  const saveUserBooks = (entries) => write(KEYS.USER_BOOKS, entries);

  function getSession() {
    const session = read(
      KEYS.SESSION,
      null,
      (value) => value === null || (isPlainObject(value) && typeof value.userId === 'string')
    );
    return session && typeof session.userId === 'string' ? session : null;
  }

  const saveSession = (session) => write(KEYS.SESSION, session);
  const clearSession = () => remove(KEYS.SESSION);

  /** Uygulamanın tüm verilerini (ve bozuk veri yedeklerini) siler. */
  function resetAll() {
    Object.values(KEYS).forEach((key) => {
      remove(key);
      remove(`${key}${BACKUP_SUFFIX}`);
    });
  }

  ns.Storage = Object.freeze({
    KEYS,
    isAvailable,
    read,
    write,
    remove,
    ensure,
    getBooks,
    saveBooks,
    getUsers,
    saveUsers,
    getUserBooks,
    saveUserBooks,
    getSession,
    saveSession,
    clearSession,
    resetAll
  });
})((window.LibApp = window.LibApp || {}));