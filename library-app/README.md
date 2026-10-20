# Sayfa — Dijital Kütüphane (Demo)

HTML5, CSS3 ve saf JavaScript (ES6+) ile yazılmış; kitap kataloğu, gerçek zamanlı arama, kullanıcı kaydı ve girişi, kişisel kitaplık, okundu/okunmadı takibi ve yönetim paneli içeren bir kütüphane uygulaması. Build işlemi gerektirmez. React, Vue, Angular, TypeScript, Bootstrap ve Tailwind kullanılmaz.

> ## GÜVENLİK UYARISI
>
> Bu proje **yalnızca eğitim ve prototip amaçlıdır.**
>
> - Kullanıcılar, oturum, roller ve tüm veriler tarayıcının `localStorage` alanında durur. Tarayıcı geliştirici araçlarına erişen herkes bu verileri okuyabilir, değiştirebilir, kendini yönetici yapabilir veya başkasının kitaplığını düzenleyebilir.
> - Parolalar düz metin saklanmaz (tuzlu PBKDF2-SHA256 ile hash'lenir). Ancak hash de istemcide durduğundan bu önlem **gerçek bir güvenlik sağlamaz**.
> - Arayüzdeki ve JavaScript'teki rol kontrolleri (yönetim paneline erişim, kitap ekleme/düzenleme/silme, kullanıcı yönetimi) kullanıcıya doğru arayüzü göstermek içindir. **Güvenlik sınırı değildir.** Gerçek yetkilendirme sunucuda yapılmalıdır.
> - Bu uygulamada **gerçek parolanı veya gerçek kişisel bilgilerini kullanma.**
> - Bu proje canlı (production) ortamda kullanılmamalıdır.

## Demo yönetici hesabı

İlk kurulumda, sistemde hiç yönetici yoksa otomatik olarak oluşturulur.

| Alan | Değer |
|---|---|
| Kullanıcı adı | `admin` |
| E-posta | `admin@kutuphane.demo` |
| Parola | `Admin123!` |

Bu bilgiler herkese açık olduğu için **yalnızca yerel geliştirme içindir. Canlı ortamda asla kullanılmamalıdır.**

Normal kullanıcı hesapları "Kayıt Ol" sayfasından oluşturulur. Arayüzden bir kullanıcıyı yönetici yapma özelliği yoktur.

## Çalıştırma

Önerilen yöntem VS Code + **Live Server** eklentisidir.

1. Projeyi VS Code'da `File > Open Folder` ile `library-app` klasörünü açarak aç.
2. Live Server eklentisini kur.
3. `index.html` dosyasına sağ tıkla ve **Open with Live Server** seç.
4. Tarayıcıda `http://127.0.0.1:5500/index.html` (veya benzeri) açılır.

**Neden yerel sunucu?** Uygulama `import/export` modülleri kullanmaz, bu yüzden `index.html` dosyasına çift tıklayarak açmak da çalışacak şekilde tasarlandı. Ancak parola hash'leme `crypto.subtle` kullanır; bu API yalnızca güvenli bağlamda (`localhost` veya HTTPS) garanti çalışır. Bu nedenle `localhost` üzerinden açmanı öneririm. Uygulamayı başka bir cihazdan bilgisayarının IP adresiyle (`http://192.168...`) açarsan giriş ve kayıt çalışmayabilir.

İkonlar (Lucide) ve yazı tipleri (Google Fonts) internetten yüklenir. Çevrimdışıysan sistem yazı tipi kullanılır ve ikonlar görünmeyebilir, işlevler etkilenmez.

## Klasör yapısı

```
library-app/
├── index.html          Ana kütüphane (herkese açık)
├── my-library.html     Kişisel kitaplık (giriş gerekir)
├── login.html          Giriş
├── register.html       Kayıt
├── admin.html          Yönetim paneli (yönetici gerekir)
├── README.md
├── css/
│   ├── style.css       Ortak tasarım sistemi
│   ├── library.css     Ana sayfa ve Kitaplığım
│   ├── auth.css        Giriş ve kayıt
│   └── admin.css       Yönetim paneli
└── js/
    ├── utils.js        Yardımcılar, güvenli DOM, kapak bileşeni
    ├── storage.js      localStorage erişimi
    ├── auth.js         Kullanıcı, oturum, rol, parola hash'i
    ├── books.js        Katalog, arama, kişisel kitaplık, istatistik
    ├── app.js          Ortak arayüz: navbar, toast, modal, detay penceresi
    ├── library.js      index.html ve my-library.html betiği
    ├── auth-pages.js   login.html ve register.html betiği
    └── admin.js        admin.html betiği
```

Her HTML sayfasında betikler şu sırayla yüklenir (sıra önemlidir):

```
lucide → utils → storage → auth → books → app → <sayfa betiği>
```

## Özellikler

- 20 örnek kitap, ilk kurulumda yüklenir.
- Gerçek zamanlı arama: kitap adı, yazar, kategori ve ISBN. Türkçe karakter ve I/İ/ı/i uyumlu. Arama, kategori ve sıralama birlikte çalışır.
- Kayıt ve giriş, Türkçe doğrulama mesajları, sayfa koruması.
- Kişisel kitaplık: kullanıcıya özel, tekrar ekleme engelli, okundu/okunmadı durumu.
- Yönetim paneli: gerçek veriden hesaplanan istatistikler, kitap ekleme/düzenleme/silme, kullanıcıyı devre dışı bırakma/silme.
- Responsive tasarım, mobil menü, toast bildirimleri, erişilebilir modal pencereler.

## Veri saklama

Veriler `localStorage` içinde, aynı tarayıcı ve aynı adres (origin) kapsamında saklanır. **Cihazlar veya tarayıcılar arasında otomatik eşitlenmez.** `localhost:5500` ile `127.0.0.1:5500` farklı origin sayılır ve ayrı veri alanı kullanır.

| Anahtar | İçerik |
|---|---|
| `libapp_v1_books` | Kitap kataloğu |
| `libapp_v1_users` | Kullanıcılar (parola hash'i ile) |
| `libapp_v1_user_books` | Kişisel kitaplık kayıtları (kullanıcı ID, kitap ID, durum, tarihler) |
| `libapp_v1_session` | Oturumdaki kullanıcının ID'si |
| `*__corrupt_backup` | Bozuk bulunan verinin yedeği |

Örnek kitaplar yalnızca `libapp_v1_books` anahtarı yoksa veya bozuksa yüklenir. Sayfa yenilemesi kullanıcı değişikliklerini silmez.

## Veri modelleri

```
Kitap:   { id, title, author, categories[], year, isbn, description, coverUrl, pages, addedAt, updatedAt }
Kullanıcı: { id, fullName, email, username, password{salt,iterations,hash}, role, active, createdAt }
Kayıt:   { userId, bookId, status: "unread" | "read", addedAt, statusUpdatedAt }
```

## Silme politikası

- **Yönetici bir kitabı silerse**, o kitabın tüm kullanıcıların kitaplıklarındaki kayıtları da silinir. Yetim kayıt kalmaz.
- **Yönetici bir kullanıcıyı silerse**, o kullanıcının kitaplık kayıtları da silinir.
- **Kullanıcı bir kitabı kendi kitaplığından kaldırırsa**, yalnızca kendi kaydı silinir. Katalogdaki kitap silinmez.
- Uygulama her açılışta tutarsız kayıtları (olmayan kitap/kullanıcıya ait veya çift kayıt) temizler.

## Verileri sıfırlama

**Yöntem 1: Tarayıcı geliştirici araçları**

1. Uygulama sayfasında `F12` tuşuna bas.
2. Chrome/Edge: **Application** sekmesi → **Local Storage** → sitenin adresi. Firefox: **Storage** sekmesi → **Local Storage**.
3. `libapp_v1_` ile başlayan anahtarları sil (veya "Clear All").
4. Sayfayı yenile. 20 örnek kitap ve demo yönetici yeniden oluşur.

**Yöntem 2: Konsol**

`F12` → **Console** sekmesine şunu yaz ve Enter'a bas, sonra sayfayı yenile:

```js
LibApp.Storage.resetAll()
```

## Sorun giderme

- **Sayfa boş veya hiçbir şey çalışmıyor:** `F12` → Console'daki kırmızı hatayı oku. Genellikle bir dosya yanlış klasörde veya yanlış adla kaydedilmiştir.
- **"betikler yanlış sırada yüklenmiş":** HTML dosyasındaki `<script>` sırasının yukarıdaki sırayla aynı olduğunu kontrol et.
- **Giriş/kayıtta "güvenli parola işlemleri desteklenmiyor":** Uygulamayı `localhost` (Live Server) üzerinden aç.
- **Kapaklar renkli varsayılan kapak olarak görünüyor:** Kapak görselleri Open Library'den ISBN ile istenir. Bulunamazsa veya çevrimdışıysan varsayılan kapak gösterilir. Bu bir hata değildir. Admin panelinden kapak adresini değiştirebilirsin.
- **Verilerim kayboldu:** Farklı bir adres/port/tarayıcı kullanıyor olabilirsin. Veriler origin'e özeldir.
- **Kod değişikliği görünmüyor:** `Ctrl+F5` ile önbelleği atlayarak yenile.

## Gerçek kullanım için gerekenler

Bu demo üretime hazır değildir. Gerçek bir sistem için: sunucu tarafı kimlik doğrulama ve yetkilendirme, bir veritabanı, parolaların Argon2id/bcrypt ile sunucuda hash'lenmesi, HttpOnly cookie oturumları, CSRF ve hız sınırlama, HTTPS ve sunucu tarafı doğrulama gerekir.