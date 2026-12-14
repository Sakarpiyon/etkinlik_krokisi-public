# Etkinlik Krokisi

Fuar ve kapali alan etkinlikleri icin offline-first yaklasimla tasarlanan ic mekan navigasyon veri hazirlama ve simulasyon platformu.

## Roller ve Sorumluluklar

- Web uygulamasi: haritayi analiz eder, isaretler, firmalarla eslestirir, POI ve rotalari olusturur.
- Mobil uygulama: hazirlanan ciktilari kullanir, arama/rota gosterimi yapar, offline harita deneyimi sunar.

Bu yaklasimla etkinligin asil haritalandirilmasi web uzerinden tamamlanir; mobil taraf sadece ciktilari tuketir.

## Kurulum ve Calistirma

**Gereksinimler:** Node.js

1. Bagimliliklari kurun:
   `npm install`
2. API anahtarini ayarlayin:
   `.env.local` icine `GEMINI_API_KEY=...`
3. Uygulamayi baslatin:
   `npm run dev`

## Temel Akis

1. Etkinlik adi girin (ilk acilista zorunlu).
2. PDF/Resim plani yukleyin (cok sayfali PDF'lerde sayfa secimi var).
3. Excel firma listesini yukleyin (ilk satir baslik secimi ve onizleme mevcut).
4. Harita Tasarimi ekraninda alanlari cizin, bolgelere ayirin ve isaretlemeleri tamamlayin.
5. Yol Tasarimi ekraninda tum yol cizgilerini manuel olarak cizin (kesisimler otomatik yol grafine donusur).
6. Test & Simulasyon ekraninda rota testleri yapin.

## One Cikan Ozellikler

- Proje otomatik kayit (localStorage) + JSON disa/içe aktarma.
- Proje dosya adi: `EtkinlikAdi_YYYYMMDD_HHMMSS_proje_paketi.json`.
- PDF sayfa secimi ve yuksek cozunurluk render (OCR icin netlik).
- Excel kolon eslestirme, baslik satiri secimi ve ilk 5 satir onizleme.
- Harita tasariminda:
  - Firmalar salon bazli akordeon liste.
   - Eslesmeyen firmalar listesi (kapali gelir, tiklayinca acilir).
   - Paylasilan stant araligi tespitleri (ornegin 1A-09a-n) ve etiket normalize islemleri.
   - Paylasilan stant bilgi kutusu (tooltip) uzerinde kaydirilabilir firma listesi; fare dugumden karta gecerken kart kapanmaz.
   - Manuel stant ekleme ve etiket duzenleme (nokta panelinden).
   - Toplu firma atama akisi (liste + arama + secim).
  - Excel salon eslesmesi tekli acilir liste ile yapilir (bir alan = bir salon).
  - Baska alanda secili salonlar listede `(ATANMIS)` olarak gorunur ve tekrar secilemez.
  - Alan kilidi (YZ taramasi veya manuel isaretler varsa kilitli).
  - Kilitliyken tekli analiz ve YZ butonlari pasif.
  - Toplu YZ Analiz secim listesi + arama + tumunu sec/kaldir.
  - Alanlari drag & drop ile siralama (yumusak gecis).
  - Yeni alan cizimi tamamlaninca detay paneli acilir (Vazgec/Kaydet akisi).
- Yol tasariminda:
  - Tamamen manuel yol cizgileri, kesisimlerden otomatik yol grafigi.
  - Son 3 cizgi acik gorunur; oncekiler akordeon icinde listelenir, cizgiler sira numarali.
  - Cizgi cizerken kenara gelince otomatik kaydirma, Ctrl ile cizim iptali.
  - Cizim sirasinda ust arac paneli gizlenir, cizim bitince geri gelir.
  - Cizgi listesinde secim/zoom vurgusu ve tekli silme.
  - Yol tasariminda YZ analiz gonderimi kapali.
- YZ analiz durumu sekmeler arasinda da gorunur, global Duraklat/Iptal kontrolu var.
- Test & Simulasyon:
  - Baslangic ve varis secimleri otomatik sigdirma ile birlikte calisir (asiri zoom sinirli).
  - Mouse tekeri ile zoom in/out, orta nokta merkezde kalir.
  - Harita acilisinda otomatik ekrana sigdirma + resize ile yeniden sığdirma.
  - Pan/zoom sinirlari (harita disina tasma engeli).
  - WC/CAFE/CIKIS/KARGO icin modal ile firma/salon secimi yapilir.
  - Konumu olmayan firmalar listede gosterilmez.
  - Cikis aramasinda giris ve cikislar birlikte degerlendirilir.
  - En yakin POI dogrusal mesafe ile secilir ve cizgi ile isaretlenir.
  - Salon icinde POI yoksa diger alanlardan en yakin POI secilir ve kullaniciya bildirilir.
  - Cizgi uzerinde sirali gorunen ok animasyonu.
  - Baslangic ve hedef firmalarin isim/stant etiketleri harita uzerinde.
  - Paylasilan stantlarda coklu firma listesi modalda gorunur.
  - Sabit yerler listede gizlidir; aramalar ikonlar uzerinden yapilir.
  - Harita tiklama ile yakin firmalar gosterilir, firma bilgisi modalda gorunur.
  - Paylasilan stantta yer alan firmalar (ornek: ayni standa bagli birden fazla firma) Baslangic/Varis aramalarinda secilebilir.
  - Manuel eklenen stantlar arama dropdownlarinda firma adi + stant olarak gorunur.
  - Yakinlik yaricapi yogunluga gore %1-%3 arasinda dinamik ayarlanir.
  - Temizle butonu arama secimlerini sifirlar ve gorunumu basa alir.
  - Yol grafigi kullanilarak rota uretilir; baslangic/varis en yakin yol segmentine baglanir.
  - Tahmini varis = (mesafe tabani + salon gecis ekleri) * 0.85, salon gecisi basina +2 dk.
  - Yeni rota olustur butonu ile panel kapanir, kullanici tekrar arama paneline donebilir.
- Mobil veri paketleri:
  - Sadece Veri (Veri + Sema + Kilavuz) indirilebilir.
  - Flutter uyumlu paket ve React Native uyumlu paket indirilebilir.
  - Paket icerigi: veri JSON'lari, harita gorseli, manifest, schemas, mobil_yapi ve yerlesim kilavuzu.

- Kayit temizleme (Veri Kaynaklari ekraninda Ekrani Temizle).

## Mobil Kit Kullanimi

### Flutter

1. `flutter/` klasorunu projeye kopyalayin.
2. `kit/pubspec_snippet.yaml` icindeki assets satirlarini `pubspec.yaml` icine ekleyin.
3. `kit/lib/offline_kroki_view.dart` dosyasini projeye ekleyin ve kullanin.
4. `data/index.json` tek giris noktasi olarak kullanilir.

### React Native

1. `react_native/` klasorunu projeye kopyalayin.
2. `kit/OfflineKrokiView.tsx` componentini projenize alin ve kullanin.
3. `react-native-svg` bagimligini kurun (iOS icin `pod install` gerekli).
4. `data/index.json` tek giris noktasi olarak kullanilir.

## Hesaplama ve Formuller

Bu bolumde YZ tespit koordinatlari, harita olceklendirme ve eslestirme adimlari acikca tanimlanir.

### 1) Koordinat Sistemi

- TUM nokta koordinatlari yuzde bazlidir: `x` ve `y` degerleri `0-100` araligindadir.
- Orijin (0,0): harita goruntusunun sol-ust kosesi.
- Sag-alt kosede koordinat (100,100) kabul edilir.
- Bu nedenle piksel boyutu degisse bile mantiksal koordinat sistemi sabit kalir.

### 2) Elle Nokta Ekleme Formulu

- Kullanici tiklamasi goruntu kutusu (`viewer`) icinde okunur.
- Piksel -> yuzde donusum:
  - `x = ((clientX - rect.left) / rect.width) * 100`
  - `y = ((clientY - rect.top) / rect.height) * 100`
- Bu donusum zoom/pan gorunumunden bagimsiz olarak harita uzerine normalized koordinat yazar.

### 3) Alan (Zone) Uzerinden YZ Kesit Uretimi

- Zone alanlari da yuzde bazlidir: `zone.x`, `zone.y`, `zone.width`, `zone.height`.
- Harita goruntusu yuklendikten sonra zone piksel kutusu hesaplanir:
  - `cropX = (zone.x / 100) * imageWidth`
  - `cropY = (zone.y / 100) * imageHeight`
  - `cropW = (zone.width / 100) * imageWidth`
  - `cropH = (zone.height / 100) * imageHeight`
- YZ icin bu kesit daha yuksek cozumlulukte uretilir (`services/zoneImage.ts`, varsayilan `scale=4.0`).

### 4) YZ Koordinatinin Harita Koordinatina Donusumu

- YZ zone-icinde `det.x`, `det.y` (`0-100`) dondurur.
- Zone-local -> harita-global donusum:
  - `globalX = zone.x + (det.x * zone.width / 100)`
  - `globalY = zone.y + (det.y * zone.height / 100)`
- Harita uzerine yazilan node koordinati bu `globalX/globalY` degeridir.

### 5) Zoom, Pan ve Goruntu Olceklendirme

- Harita gorunumu CSS `transform` ile cizilir:
  - `translate(position.x, position.y) scale(scale)`
- `fitToScreen` ilk yuklemede haritayi kapsayiciya sigdirir:
  - `scale = min(containerW / imageW, containerH / imageH, 1)`
- `clampPosition` pan sinirlarini belirler:
  - Haritanin disina tasmayacak sekilde `position.x/y` sinirlanir.
- Not: zoom/pan sadece gorunumu etkiler; saklanan node koordinatlari her zaman normalized `0-100` kalir.

### 6) Cozunurluk ve Piksel Etkisi

- PDF -> image asamasinda secilen render olcegi OCR netligini dogrudan etkiler.
- Dusuk render olcegi, kucuk stant etiketlerinde YZ tespit kalitesini dusurur.
- Yuksek render olcegi netligi artirir ancak islem suresi ve bellek kullanimi da artar.

### 7) Bulunan Noktalari Eslestirme Kurali

- Oncelik sirasi:
  1. Stand numarasinda dogrudan/esdeger eslesme
  2. Paylasimli stand araligi eslesmesi (ornek: `1A-09a-n`)
  3. Gerekirse ad/alan baglaminda yakin eslesme
- Paylasimli standlarda tek bir stand dugumune birden fazla firma baglanabilir.
- Paylasimli stand listesinin hesaplamasi node adindan bagimsizdir; once stand etiketi (`boothDisplay`), yoksa bagli firma stand numarasi kullanilir.
- Bu sayede eski taramalarda node etiketi firma adi olarak kalmis olsa bile (ornegin `ADASI`), `1A-09a-n` gibi araliklar icin kaydirilabilir coklu firma listesi yine dogru gelir.
- Hall filtreleme aciksa, eslesme yalniz ilgili hall icerisinde yapilir.

### 8) Cakisma ve Yakin Nokta Kontrolu

- Yeni tespitler, cok yakin bir dugum zaten varsa ikinci kez eklenmeyebilir.
- Bu davranis cift nokta/ust uste nokta olusumunu azaltmak icindir.
- Tekrar taramada ayni alanda eski YZ noktalarinin etkisini azaltmak icin alan bazli temizleme uygulanabilir.
- Alanlar birbiriyle geometrik olarak cakissa bile, nokta sahipligi once cizilen alanda kalir (ilk sahiplik kurali).
- Yeni alan ciziminde veya YZ taramasinda onceki alana ait nokta yakalanirsa yeni alana tasinmaz; kullaniciya bilgilendirme modal'i gosterilir.

### 9) Koordinat Dogrulama ve Kalibrasyon Yontemi

- Kalibrasyon icin minimum 3 referans nokta kullanin.
- Her referans icin:
  - YZ bulunan nokta koordinati
  - Elle dogru oldugu bilinen nokta koordinati
- Ofsetler:
  - `dx = x_ref - x_ai`
  - `dy = y_ref - y_ai`
- Eger tum alanda benzer sapma varsa sabit ofset yeterlidir.
- Eger alanin bir tarafinda farkli, diger tarafinda farkli sapma varsa tek ofset yetmez; bolgesel veya affine donusum gerekir.

## Gelistirme Kurali (UI Iletisimi)

- Tum hata, uyari, bilgi ve onay mesajlari uygulama ici modal yapisi ile gosterilmelidir.
- Tarayiciya ait native popup (`alert`, `confirm`, `prompt`) kullanimi yeni gelistirmelerde kabul edilmez.
- Kritik islem mesajlari (yukleme, analiz, kaydetme, hata) tek tip modal dilinde surdurulmelidir.

## Notlar

- YZ modeli: `gemini-3-flash-preview`.
- Tam offline icin CDN bagimliliklarini yerlestirme gerektirebilir.
- Proje disari aktarma ve yukleme; `roadData` icindeki yol cizgileri ve grafik bilgilerini de icerir.
