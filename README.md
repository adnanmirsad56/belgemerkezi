# Belge Merkezi – DWG görüntüleyici (açık kaynak)

Android uygulaması **Belge Merkezi**'nin içindeki DWG görüntüleyicinin, uygulamada kullanılan haliyle tam kaynağı.
DWG dosyası bir WebView içinde, telefonda açılır; internete gönderilmez.

Lisans: **GNU GPL sürüm 3** ([LICENSE](LICENSE)). Hiçbir garanti verilmez.

## Dosyalar
| Yol | İçerik |
|---|---|
| `dwg/index.html` | Sayfa: dosyayı okur, görüntüleyiciyi başlatır |
| `dwg/dwg-canvas.js` | Çizimi canvas üzerine çizen kod |
| `dwg/dist/libredwg-web.js` | libredwg-web 0.8.8'in JavaScript katmanı, **değiştirilmiş** |
| `dwg/wasm/` | libredwg-web 0.8.8'in WebAssembly derlemesi, değiştirilmemiş |

## Üçüncü taraf kaynak
- libredwg-web 0.8.8 (GPL-3.0): https://github.com/mlightcad/libredwg-web/tree/v0.8.8 (commit `26f9929134c88d6058bd48d201efebe638e21d89`, npm: `@mlightcad/libredwg-web@0.8.8`). WebAssembly dosyasının kaynağı ve derleme yönergesi oradadır.
- GNU LibreDWG (GPL-3.0-or-later): https://www.gnu.org/software/libredwg/

## libredwg-web.js'teki değişiklikler (Kasım 2026)
- Okunamayan tek bir nesne bütün çizimi durdurmaz; o nesne atlanır.
- Boş tablo hücreleri hata vermez.
- Sonsuz ya da geçersiz sınır kutuları hesaba katılmaz.

`diff` ile tam fark: npm paketindeki `dist/libredwg-web.js` ile bu depodaki dosya karşılaştırılabilir.

## Çalıştırma
`dwg/` klasörünü bir web sunucusuyla açın. Uygulama, çizimi WebView üzerinden sayfaya verir; ayrıntı `dwg/index.html` içindedir.
