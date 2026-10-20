/**
 * js/auth.js
 * Kullanıcı, oturum ve rol yönetimi. LibApp.Utils ve LibApp.Storage'a bağımlıdır.
 *
 * GÜVENLİK UYARISI: Bu sistem yalnızca eğitim/prototip amaçlıdır. Veriler tarayıcıda
 * durduğu için herkes localStorage'ı düzenleyip kendini admin yapabilir.
 * Gerçek uygulamada kimlik doğrulama ve yetkilendirme backend'de yapılmalıdır.
 */
(function (ns) {
  'use strict';

  const { Storage, Utils } = ns;

  const ROLES = Object.freeze({ ADMIN: 'admin', USER: 'user' });
  const PBKDF2_ITERATIONS = 150000;
  const USERNAME_PATTERN = /^[A-Za-z0-9_.]{3,20}$/;

  /** SADECE GELİŞTİRME İÇİN demo yönetici hesabı. Canlı ortamda kullanma! */
  const DEMO_ADMIN = Object.freeze({
    fullName: 'Demo Yönetici',
    email: 'admin@kutuphane.demo',
    username: 'admin',
    password: 'Admin123!'
  });

  const CRYPTO_ERROR_MESSAGE =
    'Bu tarayıcı ortamında güvenli parola işlemleri desteklenmiyor. Uygulamayı localhost (Live Server) veya HTTPS üzerinden aç.';
  const GENERIC_LOGIN_ERROR = 'E-posta adresi veya parola hatalı.';

  /* ------------------------------------------------------------------ */
  /* Parola hash'leme (Web Crypto, PBKDF2-SHA256)                        */
  /* ------------------------------------------------------------------ */

  function bytesToBase64(bytes) {
    let binary = '';
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return window.btoa(binary);
  }

  function base64ToBytes(base64) {
    const binary = window.atob(base64);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  }

  async function derivePasswordHash(password, saltBytes, iterations) {
    if (!window.crypto || !window.crypto.subtle) throw new Error('CRYPTO_UNAVAILABLE');
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await window.crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    return bytesToBase64(new Uint8Array(bits));
  }

  async function createPasswordRecord(password) {
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const hash = await derivePasswordHash(password, salt, PBKDF2_ITERATIONS);
    return { salt: bytesToBase64(salt), iterations: PBKDF2_ITERATIONS, hash };
  }

  function timingSafeEqual(a, b) {
    const x = String(a);
    const y = String(b);
    let diff = x.length ^ y.length;
    const length = Math.max(x.length, y.length);
    for (let i = 0; i < length; i += 1) {
      diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
    }
    return diff === 0;
  }

  async function verifyPassword(password, record) {
    if (!record || typeof record.salt !== 'string' || typeof record.hash !== 'string') return false;
    const iterations = Number.isInteger(record.iterations) ? record.iterations : PBKDF2_ITERATIONS;
    const hash = await derivePasswordHash(password, base64ToBytes(record.salt), iterations);
    return timingSafeEqual(hash, record.hash);
  }

  /* ------------------------------------------------------------------ */
  /* Kullanıcı verisi                                                    */
  /* ------------------------------------------------------------------ */

  function readUsers() {
    return Storage.getUsers().filter(
      (user) =>
        typeof user.id === 'string' &&
        typeof user.email === 'string' &&
        typeof user.username === 'string'
    );
  }

  /** Parola bilgisi içermeyen, arayüze verilebilecek kullanıcı kopyası. */
  function publicUser(user) {
    return {
      id: user.id,
      fullName: typeof user.fullName === 'string' ? user.fullName : user.username,
      email: user.email,
      username: user.username,
      role: user.role === ROLES.ADMIN ? ROLES.ADMIN : ROLES.USER,
      active: user.active !== false,
      createdAt: typeof user.createdAt === 'string' ? user.createdAt : ''
    };
  }

  function countActiveAdmins(users, exceptUserId) {
    return users.filter(
      (user) => user.id !== exceptUserId && user.role === ROLES.ADMIN && user.active !== false
    ).length;
  }

  /* ------------------------------------------------------------------ */
  /* İlk kurulum                                                         */
  /* ------------------------------------------------------------------ */

  async function ensureDemoAdmin() {
    const users = readUsers();
    if (users.some((user) => user.role === ROLES.ADMIN)) return;

    let suffix = 0;
    let username;
    let email;
    do {
      const tag = suffix === 0 ? '' : String(suffix);
      username = `${DEMO_ADMIN.username}${tag}`;
      email = `admin${tag}@kutuphane.demo`;
      suffix += 1;
    } while (
      users.some((user) => user.username.toLowerCase() === username || user.email.toLowerCase() === email)
    );

    const password = await createPasswordRecord(DEMO_ADMIN.password);
    users.push({
      id: Utils.uid('user'),
      fullName: DEMO_ADMIN.fullName,
      email,
      username,
      password,
      role: ROLES.ADMIN,
      active: true,
      createdAt: Utils.nowISO()
    });
    Storage.saveUsers(users);
    console.info(`Demo yönetici hesabı oluşturuldu (kullanıcı adı: ${username}). Yalnızca geliştirme içindir.`);
  }

  /**
   * Kullanıcı deposunu hazırlar ve demo yöneticiyi oluşturur.
   * Her sayfa yüklenişinde bir kez çağrılır. { ok, message } döner.
   */
  async function init() {
    Storage.ensure(Storage.KEYS.USERS, () => [], Array.isArray);
    try {
      await ensureDemoAdmin();
      return { ok: true };
    } catch (error) {
      console.error('Demo yönetici oluşturulamadı:', error);
      const message = error && error.message === 'CRYPTO_UNAVAILABLE' ? CRYPTO_ERROR_MESSAGE : 'Kullanıcı verileri hazırlanamadı.';
      return { ok: false, message };
    }
  }

  /* ------------------------------------------------------------------ */
  /* Kayıt                                                               */
  /* ------------------------------------------------------------------ */

  function validateRegistration(input, users) {
    const errors = {};

    if (!input.fullName) {
      errors.fullName = 'Ad soyad zorunludur.';
    } else if (input.fullName.length < 2 || input.fullName.length > 60) {
      errors.fullName = 'Ad soyad 2 ile 60 karakter arasında olmalıdır.';
    }

    if (!input.email) {
      errors.email = 'E-posta adresi zorunludur.';
    } else if (!Utils.isValidEmail(input.email)) {
      errors.email = 'Geçerli bir e-posta adresi gir (örn. ad@ornek.com).';
    } else if (users.some((user) => user.email.toLowerCase() === input.email)) {
      errors.email = 'Bu e-posta adresiyle kayıtlı bir hesap zaten var.';
    }

    if (!input.username) {
      errors.username = 'Kullanıcı adı zorunludur.';
    } else if (!USERNAME_PATTERN.test(input.username)) {
      errors.username =
        'Kullanıcı adı 3-20 karakter olmalı; yalnızca harf (a-z), rakam, nokta ve alt çizgi içerebilir.';
    } else if (users.some((user) => user.username.toLowerCase() === input.username.toLowerCase())) {
      errors.username = 'Bu kullanıcı adı zaten alınmış.';
    }

    if (!input.password) {
      errors.password = 'Parola zorunludur.';
    } else if (input.password.length < 8) {
      errors.password = 'Parola en az 8 karakter olmalıdır.';
    } else if (input.password.length > 128) {
      errors.password = 'Parola en fazla 128 karakter olabilir.';
    } else if (!/\p{L}/u.test(input.password) || !/\d/.test(input.password)) {
      errors.password = 'Parola en az bir harf ve bir rakam içermelidir.';
    }

    if (!input.passwordConfirm) {
      errors.passwordConfirm = 'Parola tekrarı zorunludur.';
    } else if (input.password !== input.passwordConfirm) {
      errors.passwordConfirm = 'Parolalar eşleşmiyor.';
    }

    return errors;
  }

  /** Yeni kullanıcı kaydı. { ok, user?, errors?, message? } döner. */
  async function register(data) {
    const input = {
      fullName: String(data?.fullName ?? '').trim(),
      email: String(data?.email ?? '').trim().toLowerCase(),
      username: String(data?.username ?? '').trim(),
      password: String(data?.password ?? ''),
      passwordConfirm: String(data?.passwordConfirm ?? '')
    };

    const errors = validateRegistration(input, readUsers());
    if (Object.keys(errors).length > 0) {
      return { ok: false, errors, message: 'Lütfen formdaki hataları düzelt.' };
    }

    let passwordRecord;
    try {
      passwordRecord = await createPasswordRecord(input.password);
    } catch (error) {
      console.error('Parola hash\'lenemedi:', error);
      return { ok: false, errors: {}, message: CRYPTO_ERROR_MESSAGE };
    }

    // Hash hesaplanırken başka sekmede aynı kayıt yapılmış olabilir; yeniden kontrol et.
    const users = readUsers();
    const freshErrors = validateRegistration(input, users);
    if (Object.keys(freshErrors).length > 0) {
      return { ok: false, errors: freshErrors, message: 'Lütfen formdaki hataları düzelt.' };
    }

    const user = {
      id: Utils.uid('user'),
      fullName: input.fullName,
      email: input.email,
      username: input.username,
      password: passwordRecord,
      role: ROLES.USER,
      active: true,
      createdAt: Utils.nowISO()
    };
    users.push(user);

    if (!Storage.saveUsers(users)) {
      return { ok: false, errors: {}, message: 'Kayıt kaydedilemedi. Tarayıcı depolama alanını kontrol et.' };
    }
    return { ok: true, user: publicUser(user), message: 'Kayıt işlemi başarılı.' };
  }

  /* ------------------------------------------------------------------ */
  /* Giriş, çıkış ve oturum                                              */
  /* ------------------------------------------------------------------ */

  /** E-posta veya kullanıcı adı ile giriş. { ok, user?, errors?, message? } döner. */
  async function login(identifier, password) {
    const id = String(identifier ?? '').trim().toLowerCase();
    const plainPassword = String(password ?? '');

    const errors = {};
    if (!id) errors.identifier = 'E-posta adresi veya kullanıcı adı zorunludur.';
    if (!plainPassword) errors.password = 'Parola zorunludur.';
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const user = readUsers().find((item) => item.email.toLowerCase() === id || item.username.toLowerCase() === id);
    if (!user) return { ok: false, errors: {}, message: GENERIC_LOGIN_ERROR };

    let passwordMatches = false;
    try {
      passwordMatches = await verifyPassword(plainPassword, user.password);
    } catch (error) {
      console.error('Parola doğrulanamadı:', error);
      return { ok: false, errors: {}, message: CRYPTO_ERROR_MESSAGE };
    }
    if (!passwordMatches) return { ok: false, errors: {}, message: GENERIC_LOGIN_ERROR };

    if (user.active === false) {
      return { ok: false, errors: {}, message: 'Hesabın devre dışı bırakılmış. Lütfen yönetici ile iletişime geç.' };
    }

    if (!Storage.saveSession({ userId: user.id, createdAt: Utils.nowISO() })) {
      return { ok: false, errors: {}, message: 'Oturum başlatılamadı. Tarayıcı depolama alanını kontrol et.' };
    }
    return { ok: true, user: publicUser(user), message: 'Giriş başarılı.' };
  }

  function logout() {
    Storage.clearSession();
  }

  /** Oturumdaki kullanıcıyı döndürür; oturum yoksa, kullanıcı silinmişse veya devre dışıysa null. */
  function getCurrentUser() {
    const session = Storage.getSession();
    if (!session) return null;
    const user = readUsers().find((item) => item.id === session.userId);
    if (!user || user.active === false) {
      Storage.clearSession();
      return null;
    }
    return publicUser(user);
  }

  const isLoggedIn = () => getCurrentUser() !== null;

  function isAdmin() {
    const user = getCurrentUser();
    return Boolean(user && user.role === ROLES.ADMIN);
  }

  /** Yönetici gerektiren işlemler için rol kontrolü. { ok, user?, code?, message? } döner. */
  function requireAdmin() {
    const user = getCurrentUser();
    if (!user) {
      return { ok: false, code: 'AUTH_REQUIRED', message: 'Bu işlem için giriş yapmalısın.' };
    }
    if (user.role !== ROLES.ADMIN) {
      return { ok: false, code: 'FORBIDDEN', message: 'Bu işlem için yönetici yetkisi gerekir.' };
    }
    return { ok: true, user };
  }

  /* ------------------------------------------------------------------ */
  /* Yönetici işlemleri: kullanıcı yönetimi                              */
  /* ------------------------------------------------------------------ */

  const getUserCount = () => readUsers().length;
  const getUserIds = () => readUsers().map((user) => user.id);

  /** Tüm kullanıcıları (parolasız) listeler. Yalnızca admin. */
  function listUsers() {
    const guard = requireAdmin();
    if (!guard.ok) return { ok: false, users: [], message: guard.message };
    const users = readUsers()
      .map(publicUser)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { ok: true, users };
  }

  /** Kullanıcıyı devre dışı bırakır veya yeniden etkinleştirir. Yalnızca admin. */
  function setUserActive(userId, active) {
    const guard = requireAdmin();
    if (!guard.ok) return { ok: false, message: guard.message };

    if (userId === guard.user.id) {
      return { ok: false, message: 'Kendi hesabını devre dışı bırakamazsın.' };
    }

    const users = readUsers();
    const target = users.find((user) => user.id === userId);
    if (!target) return { ok: false, message: 'Kullanıcı bulunamadı.' };

    if (!active && target.role === ROLES.ADMIN && countActiveAdmins(users, target.id) === 0) {
      return { ok: false, message: 'Sistemde en az bir etkin yönetici bulunmalıdır.' };
    }

    target.active = Boolean(active);
    if (!Storage.saveUsers(users)) return { ok: false, message: 'Değişiklik kaydedilemedi.' };
    return {
      ok: true,
      message: active ? 'Kullanıcı yeniden etkinleştirildi.' : 'Kullanıcı devre dışı bırakıldı.'
    };
  }

  /** Kullanıcıyı ve kişisel kitaplık kayıtlarını siler. Yalnızca admin. */
  function deleteUser(userId) {
    const guard = requireAdmin();
    if (!guard.ok) return { ok: false, message: guard.message };

    if (userId === guard.user.id) {
      return { ok: false, message: 'Kendi hesabını silemezsin.' };
    }

    const users = readUsers();
    const target = users.find((user) => user.id === userId);
    if (!target) return { ok: false, message: 'Kullanıcı bulunamadı.' };

    if (target.role === ROLES.ADMIN && countActiveAdmins(users, target.id) === 0) {
      return { ok: false, message: 'Sistemde en az bir etkin yönetici bulunmalıdır.' };
    }

    const remainingUsers = users.filter((user) => user.id !== userId);
    if (!Storage.saveUsers(remainingUsers)) return { ok: false, message: 'Kullanıcı silinemedi.' };

    // Veri tutarlılığı: silinen kullanıcının kişisel kitaplık kayıtlarını da temizle.
    const entries = Storage.getUserBooks();
    const remainingEntries = entries.filter((entry) => entry.userId !== userId);
    const removedEntries = entries.length - remainingEntries.length;
    if (removedEntries > 0) Storage.saveUserBooks(remainingEntries);

    return { ok: true, removedEntries, message: 'Kullanıcı başarıyla silindi.' };
  }

  ns.Auth = Object.freeze({
    ROLES,
    init,
    register,
    login,
    logout,
    getCurrentUser,
    isLoggedIn,
    isAdmin,
    requireAdmin,
    getUserCount,
    getUserIds,
    listUsers,
    setUserActive,
    deleteUser
  });
})((window.LibApp = window.LibApp || {}));