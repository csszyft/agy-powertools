<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Antigravity 2.0 için yerel geliştirme eklentisi</strong></p>
  <p>13 arayüz dili, bağlam ve kullanım istatistikleri, çoklu hesap geçişi, kota tahmini, TUN'suz proxy, çoklu cihaz eşitlemesi, SSH ve WSL2 desteği, üçüncü taraf model alt ajanları</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.38%2B-0f172a" height="20" alt="Antigravity 2.33-2.38+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <strong>Türkçe</strong> | <a href="README_TH.md">ไทย</a></p>
  <p>
    <a href="#ekran-görüntüleri">Ekran Görüntüleri</a> |
    <a href="#özellikler">Özellikler</a> |
    <a href="#kararlı-ve-beta">Kararlı ve Beta</a> |
    <a href="#kurulum">Kurulum</a> |
    <a href="#yapılandırma">Yapılandırma</a> |
    <a href="#sürüm-notları">Sürüm Notları</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Agy Powertools çalışma alanı" width="100%" />
</p>

> Yerel hata ayıklama arayüzü üzerinden Antigravity 2.0'a bağlanır ve yerel oturum veritabanları ile günlüklerini salt okunur kipte okur. İstemci kurulum dosyalarını değiştirmez ve harici web sayfaları açmaz.

---

## Ekran Görüntüleri

<table>
  <tr>
    <th width="50%">Yazım Kutusu Göstergeleri, Çift Halkalı Kota ve Git Çubuğu</th>
    <th width="50%">Genel Bakış İlerlemesi, Kota ve Alt Ajanlar</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="Yazım kutusu bağlam, hız, kota açılır panelleri ve Git çubuğu" width="100%" />
      <p>Yazım kutusunun yanında bağlam dökümünü, son hız ile önbellek isabeti çift eğrilerini ve 5 saatlik ile haftalık kotaları (Beta'da 7 günlük tempo işaretçisiyle) inceleyin; giriş alanının üstünde isteğe bağlı Git dal tepsisi (Beta) yer alır.</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="Genel Bakış görev ilerlemesi, kota ve alt ajanlar" width="100%" />
      <p>Sağdaki Genel Bakış panelinde canlı adım ilerleme çubuklarını, görev kontrol listelerini, araç çağrı sayılarını, etkin hesap kotalarını ve bağlı alt ajanları dar pencere sabitlemesiyle gösterir.</p>
    </td>
  </tr>
  <tr>
    <th>Kullanım Özeti (Açık Tema)</th>
    <th>Kullanım Özeti (Koyu Tema)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="Açık temada kullanım özeti" width="100%" />
      <p>Mevcut haftalık kota döngüsü için istekleri, tokenları, önbellek isabet oranını, tahmini maliyeti, etkinlik ısı haritasını ve model sağlığını hesap ve kaynak filtreleriyle özetler.</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="Koyu temada kullanım özeti" width="100%" />
      <p>İstemcinin açık ve koyu temalarını otomatik olarak izler; modeller arasında token payını, maliyet payını, önbellek isabet oranını ve ilk token süresini karşılaştırır.</p>
    </td>
  </tr>
  <tr>
    <th>İstek Olayları ve Kaynak Filtreleri</th>
    <th>Çoklu Hesap Geçişi, Geri Sayımlar ve Tüketim Eğrileri (Varsayılan kapalı)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="İstek olayları ve kaynak filtreleri" width="100%" />
      <p>Tekil istekleri hesaba, kaynağa, modele, sohbete ve sonuca göre filtreleyin; kısa aralıklı önbellek düşüşlerini, sıkıştırmaları ve gerçek yanıt modeli yönlendirmesini (Beta) işaretleyin.</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="Çoklu hesap geçişi ve kota tüketim eğrileri" width="100%" />
      <p>İşletim sistemi anahtarlıkları aracılığıyla birden fazla Google hesabını yerelde saklayın ve değiştirin; 5 saatlik ve haftalık kotaları, sıfırlama geri sayımlarını ve yerel tüketim eğrilerini (Beta) görün.</p>
    </td>
  </tr>
  <tr>
    <th>Kategorize Ayarlar, 13 Dil ve Özel Temalar</th>
    <th>Hesap Seçenekleri, TUN'suz Proxy ve Güncelleme Denetimleri</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="Kategorize ayarlar ve özel CSS temaları" width="100%" />
      <p>Sekmeler arası aramalı altı kategori sekmesi, 13 arayüz dili, yerel yazı tipleri ve kalınlıklar, kompakt düzen, kullanıcı balonu renklendirmesi ve çoklu tema özel CSS yönetimi sunar.</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="Hesap anahtarları ve TUN'suz proxy ayarları" width="100%" />
      <p>Sistem genelinde TUN gerektirmeden Antigravity trafiğini HTTP veya SOCKS5 proxy üzerinden yönlendirir; yerel proxy otomatik algılama, bağlantı testi ve Windows doğrudan başlatma kısayolları içerir.</p>
    </td>
  </tr>
  <tr>
    <th>Gelişmiş Yapay Zeka ve Harici Alt Ajanlar (Beta, varsayılan kapalı)</th>
    <th>Çoklu Cihaz Eşitlemesi, WebDAV ve Güncelleme Kanalları</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="Gelişmiş yapay zeka özellikleri ve çok sütunlu model seçici" width="100%" />
      <p>Düşünme çevirisi, otomatik başlık çevirisi, yazım kutusu niyet tahmini, istem geliştirme ve yerel Codex, Claude Code CLI veya özel modellerle çalışan MCP tabanlı alt ajanlar içerir.</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="Sistem eşitlemesi ve güncelleme kanalı seçimi" width="100%" />
      <p>Paylaşılan klasör veya SSH üzerinden cihazlar arası kullanımı toplar, gizli olmayan ayarları WebDAV ile eşitler (Beta) ve Hakkında bölümünden Kararlı ile Beta kanalları arasında geçiş yapar.</p>
    </td>
  </tr>
</table>

---

## Özellikler

- **13 arayüz dili**: Sohbet metinlerini veya kod bloklarını değiştirmeden menülerde, iletişim kutularında, ayarlarda ve Swarm panellerinde Basitleştirilmiş ve Geleneksel Çince, İngilizce, Fransızca, Japonca, Korece, Almanca, İspanyolca, Rusça, Vietnamca, Brezilya Portekizcesi, Türkçe ve Tayca desteği sunar; `custom-i18n.json` dosyasını canlı yeniden yükler.
- **Bağlam, hız ve kota göstergeleri**: Yazım kutusunun yanında bağlam kategori dökümünü, önbellek yeniden kullanımını ve sıkıştırma sayılarını gösterir; verim ve önbellek isabeti çift eğrileri, ilk token süresi ile isteğe bağlı eş merkezli `5s + Haftalık` kota halkaları ve çevre halesi sunar.
- **Yerel kullanım panosu ve çoklu cihaz eşitlemesi**: Masaüstü ve `agy` CLI kullanımını birleştiren `Powertools` kenar çubuğu sayfasını (ve isteğe bağlı başlık çubuğu hızlı açılır penceresini) ekler; canlı döviz kurlarıyla 16 para birimi ve paylaşılan klasör veya SSH üzerinden cihazlar arası isteğe bağlı birleştirme sunar (sohbet gövdeleri asla eşitlenmez).
- **Düzen, tam metin arama ve Genel Bakış**: Kompakt aralıklar, kullanıcı mesaj balonu renklendirmesi, yerel yazı tipi denetimleri ve özel CSS sağlar; yerel aramayı mesaj gövdeleri, kod blokları ve terminal komutlarına genişletir; Genel Bakış'ta görev ilerlemesini, alt ajan durumunu ve kotaları, arka plan sohbetleri bittiğinde ise görev çubuğu okunmamış sayacını gösterir.
- **Oturum eylemleri ve giriş yardımcıları**: Herhangi bir yanıttan yeni sohbet çatallayın, gönderilen mesajları yerinde düzenleyin, sohbetleri Markdown olarak dışa aktarın, **Birlikte aç >** ile dosyaları harici düzenleyicilerde satıra atlayarak açın, klasör sürükleyerek proje oluşturun, 20 MB üzerindeki yerel dosyaları yerel referanslara çevirin ve isteğe bağlı olarak uzun yapıştırılan metinleri `.txt` ekine dönüştürün.
- **Çoklu hesap geçişi ve TUN'suz proxy (varsayılan kapalı)**: Windows Credential Manager, macOS Keychain veya Linux Secret Service üzerinden birden fazla Google hesabını yalıtır; kota bittiğinde isteğe bağlı otomatik geçiş ve yalnızca Gemini çift pencere görünümü sunar; yerel proxy algılama, bağlantı denetimi ve HTTP/1.1 zorlama ile Antigravity'yi HTTP veya SOCKS5 üzerinden yönlendirir.
- **SSH uzak ve WSL2 desteği**: Sunucuya hiçbir şey kurmadan masaüstü SSH pencerelerinde uzak oturumları ve kullanım telemetrisini okur; Windows + WSL2 sistemler arası köprüleme, kimlik bilgisi yalıtımı ve yeniden başlatmaları yönetir.
- **Deneysel yapay zeka özellikleri (varsayılan kapalı)**: Düşünme çevirisi (yerleşik giriş gerektirmeyen motor veya özel yapay zeka modeli), otomatik yeni sohbet başlığı çevirisi, satır içi `Tab` niyet tahmini, 4 protokollü özel sağlayıcılar (OpenAI, OpenAI Responses, Anthropic, Gemini) ve yerel Codex ya da özel modellerle çalışan MCP harici alt ajanları sunar.

---

## Kararlı ve Beta

Powertools, aynı yerel ayarları ve kullanım verilerini paylaşan **Kararlı** ve **Beta** olmak üzere iki sürüm kanalı sürdürür.

| Öğe | Kararlı | Beta |
| --- | --- | --- |
| Sürüm hattı | `v2.19.x` | `v2.20.0-beta.x` |
| Varsayılan kanal | Yeni kurulumda etkindir | Ayarlar üzerinden isteğe bağlı etkinleştirilir |
| Sürüm sıklığı | Daha dengeli; doğrulanmış düzeltmelere ve istemci uyumluluğuna odaklıdır | Daha sık; yeni özellikleri olgunlaşırken kullanıma sunar |
| Önerilen kullanım | Öngörülebilir davranışın önemli olduğu günlük çalışmalar | Yaklaşan özellikleri denemek ve geri bildirim paylaşmak |

### Kanal nasıl değiştirilir

1. **Powertools -> Ayarlar** sayfasını açın ve herhangi bir ayar sekmesinin (örneğin **Sistem** veya **Hesaplar ve Proxy**) altındaki **Hakkında** bölümüne kaydırın.
2. **Güncelleme kanalı** seçeneğini **Beta** veya **Kararlı** olarak değiştirin, ardından yüklemek için **Güncellemeleri denetle** düğmesine tıklayın.
3. Beta'dan Kararlı kanala dönmek **zorunlu sürüm düşürme yapmaz**. Daha yeni bir Kararlı sürüm yayınlanana kadar eklenti mevcut derlemede kalır. Kanal değişikliği ayarları, kayıtlı hesapları ve yerel kullanım geçmişini korur.

### Şu anda yalnızca v2.20 Beta'ya özgü özellikler

Aşağıdaki özellikler şu anda `v2.20.0-beta.x` sürümünde mevcuttur ve doğrulama sonrasında Kararlı kanala aktarılacaktır:

- **Çalışma alanı ve çevrimdışı önizlemeler**: Yazım kutusu Git durumu ve dal değiştirici çubuğu (çalışma alanı klasörünü açma, yerel dalları arama ve değiştirme, worktree dizinlerini inceleme, varsayılan kapalı); `.xlsx`, `.csv`, `.tsv` ve `.docx` için çevrimdışı Office önizlemesi (varsayılan kapalı); yerleşik tarayıcıda yerel HTML önizlemesi (varsayılan kapalı).
- **Yapay zeka yardımcıları ve harici alt ajanlar**: Harici alt ajanlar için yerel **Claude Code CLI** arka ucu; birleşik çok sütunlu sağlayıcı, model ve akıl yürütme düzeyi seçicisi; yazım kutusu istem geliştirici (varsayılan `Alt+Shift+E`, özel kısayol kaydı ve tek tıkla geri yükleme ile, varsayılan kapalı); ayrı çeviri hedef dili ve özel kenar çubuğu başlık çevirisi istemi.
- **Kota planlaması ve ek kaynaklar**: Yerel 7 günlük haftalık kota tempo çizgisi ve günlük bütçe rehberi; çevrimdışı kota anlık görüntüleri, hesap notları ve tıklayarak açılan tüketim eğrileri; yapılandırılabilir ek kullanım kaynakları (`agy` CLI birleştirme anahtarı, yerel T3 Code Antigravity ACP oturumlarını dahil etme ve isteğe bağlı güvenlik ön denetimi modellerini ekleme); istatistikler ve istek olayları genelinde gerçek yanıt modeli ve yönlendirme varyantı gözlemi.
- **Temalar, eşitleme ve arayüz seçenekleri**: Çoklu tema özel CSS yöneticisi (`pixel-mascots` dahil 4 yerleşik ön ayar, tema başına `.css` dosyaları ve ön ayar sıfırlama); gizli olmayan ayarlar, CSS temaları, özel sözlükler ve hesap notları için WebDAV eşitlemesi; macOS animasyon kare hızı üst sınırı (15 ile 60 FPS arası); kenar çubuğu oluşturma tarihi ön ekleri, ana düşünme bloklarını otomatik genişletme, MCP araç kartlarını otomatik daraltma; yerel algılamalı seçilmiş tamamlayıcı uzantılar dizini.

---

## Küçük Ama Havalı Özellikler

<p align="center">
  <img src="./images/card-border-beam.webp" alt="Çalışan yazım kutusu kenar ışını önizlemesi" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="Kenar çubuğu çalışan sohbet kenar ışını önizlemesi" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="3D görev ilerlemesi parçacık küresi önizlemesi" width="100%" />
</p>

- **Çalışan yazım kutusu kenar ışını (varsayılan kapalı)**: Ajan çalışırken yazım kutusunun çevresinde hafif bir WebGL gölgelendirici çalıştırır ve boşa geçince işlemeyi durdurur; 6 renk paleti ve `0.25x - 2.0x` hız ayarı sunar.
- **Kenar çubuğu çalışan kenar ışını (varsayılan kapalı)**: Kenar çubuğundaki etkin sohbetleri **Alt tarama**, **İç nabız** veya **Dış nabız** stilleriyle vurgular, onay beklerken kehribar rengine döner.
- **3D görev ilerlemesi küresi (ayrıca kapatılabilir)**: Sağdaki Genel Bakış Görev ilerlemesi kartında 5 canlı durum (Çözülüyor, Aranıyor, Çalışıyor, Oluşturuluyor ve Bağlanıyor) arasında şekil değiştiren bir 3D parçacık küresi çizer ve pencere odaksız veya gizliyken otomatik olarak duraklatılır; yalnızca kontrol listesi ile nokta çubuğunu tutmak için **Ayarlar -> İstatistik ve Sohbet** altından bağımsız olarak kapatılabilir.

---

## Kurulum

> Gereksinimler: Antigravity kurulmuş ve en az bir kez başlatılmış olmalıdır. Yerel Node.js `>= 22.13` kullanır veya Antigravity ile gelen `agy-node` sürümüne geçer. `npm install` ya da yönetici yetkisi gerekmez.

### Seçenek 1: Bir Ajana Kurdurma (Önerilen)

Antigravity'ye veya başka bir yerel kodlama ajanına şu istemi gönderin:

> Lütfen https://github.com/WhiteBr1ck/agy-powertools adresinden Agy Powertools'u kur. Önce README_EN.md ve docs/INSTALL_AGENT.md dosyalarını oku, ardından yerel Node.js veya Antigravity'nin yerleşik çalışma zamanını kullanarak projenin birleşik yükleyicisini çalıştır. Diğer tüm eklentileri, hesap ayarlarını ve sohbet geçmişini koru ve çalışan istemciyi zorla kapatma. Kurulum sonrasında sürümü doğrula ve istemciyi yeniden başlatmak gerekirse bana hatırlat.

Ayrıntılar için [Ajan kurulum rehberi](INSTALL_AGENT.md) belgesine bakın.

### Seçenek 2: Komut Satırı

[Releases](https://github.com/WhiteBr1ck/agy-powertools/releases) sayfasından en son ZIP paketini indirip çıkarın (veya bu depoyu klonlayın), ardından şu komutu çalıştırın:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

Yeniden kurulum kayıtlı ayarları korur ve Antigravity'yi zorla kapatmaz. Görevinizi bitirdikten sonra Antigravity'yi yeniden başlatın; sol kenar çubuğunda **Powertools** görünecektir. macOS'ta özgün uygulamayı açmak gerektiğinde hata ayıklama bayrağıyla bir kez otomatik yeniden başlatma yapar veya Ayarlar'dan `~/Applications/Antigravity (Powertools).app` konumunda doğrudan başlatma uygulaması oluşturabilirsiniz (Dock'a sabitlenirse macOS paket kimliği eşleşmesi nedeniyle özgün imzalı uygulama ayrı bir Dock simgesi olarak açılır; başlatıcıyı istediğiniz zaman **Ayarlar -> Sistem** bölümünden veya Çöp Sepeti'ne taşıyarak kaldırabilirsiniz).

### Güncelleme ve Kaldırma

- **Uygulama içi güncellemeler**: **Powertools -> Ayarlar -> Hakkında -> Güncellemeleri denetle** yolunu açın ve **Güncellemeyi yükle** seçeneğine tıklayın. Paketler SHA-256 ile doğrulanır ve başlatma başarısız olursa otomatik olarak geri alınır.
- **Kaldırma**: `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` (Windows) veya `sh ./uninstall.sh` (macOS / Linux / WSL2) komutunu çalıştırın. Tercihleri korumak için `--keep-settings` ekleyin. Yerel sohbet geçmişi, hesaplar ve diğer eklentiler etkilenmez.

---

## Yapılandırma

Tüm seçenekler **Powertools -> Ayarlar** altındaki 6 kategorili sekmede canlı olarak uygulanır; sekmeler arası arama, bölüm bazında sıfırlama, JSON dışa/içe aktarma ve tam sıfırlama desteklenir.

<details>
<summary><strong>Tüm ayarları, ortam değişkenlerini ve yolları genişlet</strong></summary>

### Genel

| Ayar | Varsayılan | Açıklama |
| --- | --- | --- |
| Powertools'u etkinleştir | Açık | Ana anahtar; kayıtlı ayarları koruyarak arayüz geliştirmelerini duraklatır |
| Dil | Sistem dili | 13 arayüz dili arasından seçim yapın |
| Yerel yazı tipi ve kalınlık | İstemci varsayılanı | Yerel yazı tiplerini arayın ve arayüz/kod yazı tipi ile kalınlığını ayarlayın (terminal varsayılanını korur) |
| Kompakt düzen | Açık | İstemci yazı tipi boyutunu korurken satır yüksekliğini, blok boşluklarını ve araç satırlarını daraltır |
| Kullanıcı mesaj balonlarını renklendir | Kapalı | Ön ayarlar, özel renk ve yoğunlukla kullanıcı mesajlarına arka plan tonu ve kenarlık ekler |
| Özel CSS | Kapalı | Canlı yeniden yüklenen yerel `custom.css`; Beta 4 yerleşik ön ayarlı çoklu tema yöneticisi ekler |
| Başlık çubuğu hızlı genel bakış | Kapalı | Etkin sohbetin üzerinde Powertools açılır penceresini açan sağ üst tetikleyici ekler |

### Animasyon ve Kenar Çubuğu

| Ayar | Varsayılan | Açıklama |
| --- | --- | --- |
| Animasyon kare hızı (Beta) | Ekrana uydur | macOS'ta durum göstergeleri ve 3D küre işlemesini 15, 24, 30, 45 veya 60 FPS ile sınırlar |
| Çalışan yazım kutusu kenar ışını | Kapalı | Çalışırken 6 palet ve hız kaydırıcısıyla hareketli kenar ışını |
| Yazım kutusu kota halesi | Kapalı | Pencere ve ton seçenekleriyle yazım kutusu kenarı boyunca kalan kotayı çizer |
| Kenar çubuğu çalışan kenar ışını | Kapalı | Kenar çubuğundaki etkin sohbetlerde tarama veya nabız kenarlığı (onay beklerken kehribar) |
| Kenar çubuğu başlıklarında oluşturma tarihini göster (Beta) | Kapalı | Kayıtlı başlıkları değiştirmeden soluk `MM-DD` oluşturma tarihi ön eki ekler |
| Kenar çubuğu çalışan sohbetler grubu | Kapalı | Etkin sohbetleri, alt ajanları ve onay öğelerini kenar çubuğunun üstüne sabitler |
| Proje başına sohbet sayısı | `Varsayılan (6)` | Proje başına görünen sohbetleri ayarlar (`Varsayılan (6)`, `1-10` veya `Tümünü göster`) |
| Görev çubuğu okunmamış rozeti | Açık | Arka plan sohbetleri bittiğinde pencere başlığında `(N)` okunmamış sayacı gösterir |
| Kalıcı taslak / Genel Bakış'ı açık tut | Açık | Tur gezinmesini görünür tutar ve sohbetler arasında Genel Bakış panel durumunu korur |
| Dar pencerelerde Genel Bakış'ı sabitle | Kapalı | Dar pencerelerde Genel Bakış'ı sabit tutar (Genel Bakış iğnesiyle de değiştirilebilir) |
| Yazım kutusu worktree ve dal çubuğu (Beta) | Kapalı | Yazım kutusunun üstünde çalışma alanı yolunu ve aranabilir yerel Git dal seçicisini gösterir |

### İstatistik ve Sohbet

| Ayar | Varsayılan | Açıklama |
| --- | --- | --- |
| Harici kullanım kaynaklarını birleştir | CLI açık / diğerleri kapalı | `agy` CLI kullanımını birleştirir; Beta bağımsız CLI anahtarı, yerel T3 Code ACP ve güvenlik ön denetimi modelleri ekler |
| Maliyet temeli / Token birimi / Para birimi | Standart / `K/M/B` / `USD` | Standart/promosyon tarifeleri, kompakt/Çince birimler ve canlı kurlu 16 para birimi seçin |
| Bağlam halkası / Hız ve istatistikler | Açık | Anlamsal, soluk veya yalnızca simge stilleriyle bağlam dökümü ve hız göstergesi |
| Yazım kutusu kota göstergesi | Kapalı | Bağlam halkasının yanında `Otomatik`, `5s`, `Haftalık` veya eş merkezli `5s + Haftalık` kota gösterir |
| Görev ilerlemesi / Genel Bakış kotası | Açık / Kapalı | 3D küre (ayrıca kapatılabilir), 20 noktalı ilerleme çubuğu, adım listesi ve hesap/Codex kotaları |
| Alt ajan istatistikleri / Tur süresi / Alt bilgi | Açık / Açık / Kapalı | Alt ajan başına kullanım, tur süresi başlıkları (araçlar için tıklayın) ve yanıt alt bilgi istatistikleri |
| Aşama güncellemeleri / Paralel arama ve okuma | Kapalı / Kapalı | Tamamlandığında daralan kısa ilerleme güncellemeleri; dosya okumalarını toplulaştırmak için isteğe bağlı yönlendirme |
| Düşünme bloklarını otomatik genişlet (Beta) | Kapalı | Elle daraltmaya saygı göstererek ana sohbet düşünme bloklarını genişletilmiş tutar |
| MCP araç kartlarını otomatik daralt (Beta) | Kapalı | Etkin, bekleyen veya hatalı kartları gizlemeden biten (veya varsayılan) MCP araç kartlarını daraltır |
| Yerel seçicide tam metin arama | Açık | Yerel arama içinde mesaj gövdelerini, kod bloklarını ve terminal komutlarını arar |
| Dallandırma / Düzenleme / Dışa aktarma / Dosya menüsü | Açık | Oturum çatallama, yerinde düzenleme, Markdown dışa aktarma, **Birlikte aç >** ve yapıştırılan `ssh` ayrıştırma |
| Uzun yapıştırılan metni otomatik ekle | Kapalı | Eşik üzerindeki düz metni (`1K-8K` karakter) özel `.txt` eklerine dönüştürür |
| Office önizlemesi (Beta) | Kapalı | Arama, sayfalar ve ana hat içeren çevrimdışı `.xlsx`, `.csv`, `.tsv` ve `.docx` önizlemesi |
| Yerel HTML önizlemesi (Beta) | Kapalı | Rastgele loopback belirteciyle yerel `.html` / `.htm` dosyalarını yerleşik tarayıcıda açar |
| Klasörleri kenar çubuğuna bırak | Açık | Proje oluşturmak veya açmak için yerel klasörleri kenar çubuğuna sürükleyin |

### Hesaplar ve Proxy

| Ayar | Varsayılan | Açıklama |
| --- | --- | --- |
| Çoklu hesap geçişini etkinleştir | Kapalı | Risk bildirimiyle isteğe bağlı etkinleştirme; kenar çubuğu seçicisi, Claude/GPT kotasını gizleme seçeneği ve otomatik geçiş |
| Uygulama proxy'si (TUN'suz) | Kapalı | Otomatik algılama, bağlantı denetimi, HTTP/1.1 zorlama ve doğrudan kısayol içeren HTTP / SOCKS5 / HTTPS proxy |

### Sistem

| Ayar | Varsayılan | Açıklama |
| --- | --- | --- |
| macOS otomatik yeniden başlatma / Doğrudan başlatma uygulaması | Açık / İsteğe bağlı | Soğuk başlangıçta hata ayıklama bayrağıyla bir kez otomatik yeniden başlatır veya `~/Applications` başlatıcısı oluşturur |
| Bağlam hedefi (Deneysel) | `Varsayılan` | `Varsayılan`, `256K`, `500K` veya `1M` seçin (`Varsayılan` istemci davranışını değiştirmez) |
| Çoklu cihaz kullanım eşitlemesi | Kapalı | Gizliliği koruyan dışa aktarmayla paylaşılan klasör veya SSH üzerinden kullanımı toplar (sohbet gövdeleri hariç) |
| WebDAV eşitlemesi (Beta) | Kapalı | Kimlik bilgilerini yüklemeden gizli olmayan ayarları, CSS temalarını, özel sözlükleri ve hesap notlarını eşitler |
| Ayar yedekleme ve sıfırlama | - | Taşınabilir JSON ayarlarını (gizli veriler hariç) dışa/içe aktarın veya varsayılanları geri yükleyin |
| Güncelleme kanalı | `Kararlı` | Hakkında bölümünden zorunlu sürüm düşürme olmadan Kararlı ve Beta arasında geçiş yapın |

### Gelişmiş (Beta)

| Ayar | Varsayılan | Açıklama |
| --- | --- | --- |
| Düşünme / Etkinlik çevirisi | Kapalı | Yerleşik ücretsiz motor veya özel yapay zeka modeliyle düşünme bloklarını ve adım özetlerini çevirir; Beta bağımsız hedef dil ekler |
| Yeni sohbet başlıklarını otomatik çevir | Kapalı | Hedef dil dışındaki otomatik oluşturulan başlıkları yerinde çevirir; Beta özel istem ekler |
| Yazım kutusu niyet tahmini | Kapalı | Boş ve beklemedeki yazım kutularında satır içi `Tab` devam önerileri |
| Yazım kutusu istem geliştirici (Beta) | Kapalı | Çalışma alanı bağlamını kullanarak `Alt+Shift+E` (özelleştirilebilir kısayol) ile taslağı yerinde yeniden yazar ve tek tıkla geri yükler |
| Alt ajanlar (Powertools) | Kapalı | Yerel depo görevlerini MCP üzerinden yerel Codex, Claude Code CLI (Beta) veya özel modellere devreder |
| Özel sağlayıcılar ve model seçici | - | Birleşik çok sütunlu seçimle OpenAI, OpenAI Responses, Anthropic ve Gemini sağlayıcılarını yapılandırın |

### Ortam Değişkenleri ve Yollar

| Ad / Yol | Açıklama |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Yalıtılmış profiller için özel Antigravity kullanıcı veri dizini |
| `ANTIGRAVITY_CLI_DATA_DIR` | Özel `agy` CLI veri dizini (varsayılan `~/.gemini/antigravity-cli`) |
| `ANTIGRAVITY_CDP_PORT_FILE` | `DevToolsActivePort` için açık yol (`AGY_BROWSER_ACTIVE_PORT_FILE` da dikkate alınır) |
| `~/.gemini/config/plugins/agy-powertools/` | Kurulu eklenti dosyaları ve çalışma zamanı betikleri |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | Kayıtlı ayarlar, hesap üst verileri, kota geçmişi ve fiyat önbelleği |

</details>

---

## Topluluk Uzantıları

Aşağıdaki uzantılar topluluk yazarları tarafından bağımsız olarak geliştirilip yayınlanır ve resmi Powertools sürümleriyle birlikte gelmez. Belgelenmiş sınırlar içinde Powertools ile yan yana çalışırlar; kurulum, uyumluluk ve hata bildirimleri her projenin kendi deposuna aittir. Kurmadan önce üçüncü taraf kodlarını inceleyin.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (geliştirici: [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)): Ana sohbet kullanımı ve araç çağrıları için üçüncü taraf modelleri yerel model seçicide göstermek üzere Powertools özel sağlayıcı ayarlarını yeniden kullanır.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (geliştirici: [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)): Canlı tutma ve otomatik kuyruk desteğiyle Antigravity içinde Google Colab CU bakiyesini ve RAM/GPU kullanımını görüntüler.

**Tamamlayıcı uzantı geliştirme**: [Tamamlayıcı Eklenti Geliştirme Rehberi](COMPANION_PLUGINS.md) belgesine bakın. Yeni uzantılar `agy-powertools-mods-<slug>` dizin ve kimlik adlandırma kuralına uymalı, Powertools dosyalarını değiştirmeden `~/.gemini/config/plugins/` altına yan yana kurulmalı, enjekte edilen DOM köklerini `data-agy-ext-root` ile işaretlemeli ve paylaşılan tema CSS değişkenleri ile sağlayıcı üst verilerini salt okunur kipte okumalıdır. Ayarlar dizininde yer almak için kaydınızı `plugins/registry.json` dosyasına ekleyen bir pull request açın.

---

## Sürüm Notları

### v2.20.0-beta.21.3

- **Account-Switch File-Lock & External Conflict Detector (`rt-login v1.3.0`)**: Added a real-time conflict check shield button next to the privacy toggle and automatic on-open diagnostics in both the account switcher popover and the Accounts & Quotas page. Uses Windows Restart Manager (`rstrtmgr.dll`) + non-destructive `FILE_SHARE_DELETE` handle probing (`lsof` fallback on macOS/Linux) to pinpoint locks on `app_storage.json`, `credential-user-scope`, `state.vscdb`, `accounts.json`, and `oauth_creds.json`, detects foreign `language_server` processes spawned by VS Code / Cursor / Windsurf extensions, active `agy` / `gemini` CLI writers, elevated orphan processes, and three-way vault/storage/window drift, and parses `relaunch-ack.json` failure forensics.

### v2.20.0-beta.21.2

- **2.39 Scope Hardening & Companion Upgrades**: Hardened `native-scope` against DevTools breakpoint resume interference and timeout races; strengthened `00`/`21` cross-version retirement guards; upgraded `rt-login v1.2.1` (`[...]` JSON array & batch RT import auto-recognition, privacy-mode badge retention), `custom-ui v1.2.1` (async click interception for independent popover quota filters), and `greeting v1.0.3` (clean greeting text restoration on dispose).

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 Compatibility**: Restored all 36 native bindings and 4 runtime closure hooks on Antigravity `2.39.0` via CDP closure scope bridge (`lib/native-scope.mjs`) and `cloudCodeService` quota fallback.

### v2.20.0-beta.21

**Yeni Özellikler**
- **subagents** Arka plandaki harici alt ajanlar bittiğinde Antigravity resmi mesaj kanalıyla periyodik sorgulama olmadan ana sohbeti uyandıran yerleşik yerel uyandırma eklendi; `PreToolUse` sahip doğrulaması, `external_wait_workers` toplu bekleme, mükerrer/kapanış bastırma ve otomatik yedekleme desteklenir (#437)
- **usage** Harici Antigravity ACP kaynakları tek bir anahtar altında birleştirildi; yerel istemcileri (T3 Code, Orca, Zed, OpenCode vb., süreç taraması ve daraltılabilir özel dizinle) otomatik algılar, kaynak bazlı seçim sunar ve yerel oturum e-postasını çevrimdışı okuyarak Google hesap kotasına dahil eder

**Düzeltmeler ve İyileştirmeler**
- **ui** Ek kullanım kaynakları 3 ayrı anahtara sadeleştirildi ve eski T3 Code / Orca ayarları otomatik taşındı; Antigravity 2.38.0 yerel SQLite FTS5 aramasıyla örtüşen `sessionSearch` özelliği kaldırıldı

### v2.20.0-beta.20

**Yeni Özellikler**
- **accounts** Kenar çubuğu, hesap değiştirici, otomatik geçiş bildirimleri ve genel bakışta e-posta ile adları gizleyen gizlilik maskeleme anahtarı (**Ayarlar -> Hesaplar ve Kotalar**) eklendi; Google AI Ultra 5x / 20x algılaması iyileştirildi (PR #433)
- **subagents** Yapılandırılmış harici alt ajan modeli ve düşünme düzeyi varsayılan olarak kilitlendi, **Ayarlar -> Gelişmiş -> Alt Ajanlar** altına isteğe bağlı geçersiz kılma anahtarı eklendi ve model seçicideki `Codex CLI` / `Claude Code` etiketleri sadeleştirildi (#422)
- **updates** Beta güncelleme denetimi GitHub API `403 / 429` sınırına takıldığında tokensız `releases.atom` yedeği eklendi (#430)

**Düzeltmeler ve İyileştirmeler**
- **perf** `/state` yükü küçültüldü ve tur başına araç ayrıntıları isteğe bağlı yüklendi (PR #425); tek geçişli capabilities, aktif veritabanı önbellek koruması ve Boundary kendi kendini onarma eklendi (PR #429); portal i18n taramaları atlandı, compact decode içinde V8 hızlı özellikleri korundu ve kapalı QuickPopover bileşenleri kaldırıldı (PR #423)
- **sidebar** `/btw` alt satırları okunmuşları koruma, tek tek kaldırma ve okunmuşları temizleme ile uyumlu hâle getirildi (#442)
- **explorer** Windows, macOS ve Linux dosya konumunu gösterme işlevi PowerShell P/Invoke yanlış uyarılarını önlemek için yerel Electron `revealInFilePicker` kanalına geçirildi (#427)
- **macos** macOS 15.2 arm64 üzerinde çoklu hesap geçişi ve yeniden başlatma hataları taşınabilir BSD `ps -axww` ve double-fork ile düzeltildi (#432)
- **ui** `GeminiSparkleIcon` içinde erken dönüş sonrası `useId` çağrısının yol açtığı React Error #310 (#436), `/onboarding` sürükleme bölgesinin yüzen şeritleri engellemesi (#441), `antigravity-pulse` gibi eklentilerle kenar çubuğu uyumu (#434) ve istem geliştirici düğmesinin ana düğme dışına alınması (PR #424) düzeltildi
- **conversations** `updateConversationAnnotations` ve konuşma silme RPC konumsal parametreleri düzeltildi (#440); geçici özet atlama kilidi ertelenerek gereksiz yeniden çeviri döngüleri önlendi (#438 / PR #439)
- **subagents** Codex yerel araç süreleri hariç tutularak akış hızı ölçümü düzeltildi (PR #428) ve Windows Direct API `edit_file` içinde CRLF / LF satır sonları korundu (#435)

### v2.20.0-beta.19

**Yeni Özellikler**
- **context** İsteğe bağlı **Oturum başına bağlam hedefi** anahtarı eklendi (**Ayarlar -> Sistem ve Güncellemeler -> Bağlam (Deneysel)**, varsayılan kapalı); açıldığında bağlam halkası açılır penceresinde yalnızca ilgili `cascadeId` için `Genel / 256K / 500K / 1M` seçici gösterir ve arka plan Swarm görevlerini etkilemez (#417)
- **subagents** Topluluk yardımcı eklentilerinin Cursor CLI, Aider, OpenCode veya diğer yerel ajanları Alt Ajanlar ve resmi MCP ile bağlayabilmesi için Yardımcı Alt Ajan Bağdaştırıcı Protokolü v1 (`subagent-adapter.json` ve NDJSON stdio) eklendi; **Powertools için Eklentiler** altında açıkça güvenilmedikçe hiçbir tarama veya çalıştırma yapılmaz (bkz. `docs/COMPANION_PLUGINS.md`, #406)
- **usage** Salt okunur Orca ACP kullanım kaynağı (**Ayarlar -> Genel Bakış ve Kullanım**, varsayılan kapalı) ve protobuf field-7 çalışma alanı çözümlemesi eklendi; sahipsiz dış arşiv kaynak ataması düzeltildi (PR #413)

**Düzeltmeler ve İyileştirmeler**
- **windows** Windows uygulama içi güncelleyici güçlendirildi: siyah `cmd.exe` penceresi anında kapanır, çift çatallı gözetim ile Antigravity 2.38+ `taskkill /T` kesintisine dayanır, Node >= 22.13 denetimi yapar ve başarısız adaylardan sonraki seçeneğe temiz geçiş sağlar (PR #418)
- **settings** Bölüm sıfırlama düğmeleri için sabit yer tutucu ayrılarak ayar değiştirirken oluşan düzen kayması giderildi

### v2.20.0-beta.18

**Hata Düzeltmeleri**
- **overview** `v2.20.0-beta.17` sürümünde soğuk başlangıçta Genel Bakış ve Proje Kullanımı ekranlarında oluşan React Hooks sırası çökmesi (`#310` boş ekran) düzeltildi (#412, PR #410, PR #419)
- **subagents** 400’den fazla alt ajan içeren uzun Swarm sohbetlerinde imza önbelleği kendi kendini silme döngüsü ve Sidecar önbellek yükü giderildi (PR #411)
- **accounts** Ertelenmiş hesap geçişi sonrası farklı hesaba giriş yapan kimlik yuvaları otomatik karantinaya alındı, dış e-posta/JWT çakışmaları reddedildi ve düğme **Mevcut hesabı kullan** olarak netleştirildi (#405)
- **progress** Yeniden başlatma sonrası takılı kalan `running` durumları temizlendi ve tamamlanan engelleyici `notify_user` turları diskte tamamlandı olarak işaretlendi (#389)
- **i18n** `custom-i18n.json` dosyasının yerleşik Çince girdileri geçersiz kılması sağlandı ve `Local Checkout` / `Worktree` / `Diff` Git terimleri iyileştirildi (#409)

**Arayüz ve Deneyim İyileştirmeleri**
- **sidebar** Kenar çubuğundaki Okunmamış / Çalışıyor grubunun yazı tipi, renk, yatay boşluk, sağ ok yönü ve çerçevesiz görünümü yerel kenar çubuğuyla uyumlu hale getirildi (#416)
- **progress** Görev listesi olmasa bile ilerleme kartındaki araç çağrısı izi varsayılan olarak daraltıldı ve tıklayınca açılabilir yapıldı (PR #415)
- **composer** Girdi üstündeki Git çubuğunun sabit kırpma genişlikleri kaldırılarak yerel `flex-wrap` düzeni uygulandı (PR #414)
- **events** Genel Bakış ve İstek Olayları kaynak etiketleri `App`, `CLI` ve `T3 Code` biçiminde çevrilmeden korundu

### v2.20.0-beta.17

**Yeni Özellikler**
- **overview** Model istatistikleri tablosunda açılır kapanır yönlendirme varyantı alt satırları ve İstek Olayları ekranına kesin varyant filtresiyle geçiş eklendi (#392, PR #402)
- **composer** Girdi tahmini için öneri varken Tab yanında, boş bekleme durumunda ise sağ üstte sade yenileme düğmesi eklendi; yazmaya başlayınca gizlenir (PR #404)
- **plugins** Eşlikçi uzantılar dizinine Antigravity Windows Tray eklendi (PR #400)

**Hata Düzeltmeleri ve İyileştirmeler**
- **proxy** Windows'ta Antigravity v2.38 güncellemesinden sonra TUN gerektirmeyen bağımsız proxy'nin çalışmaması düzeltildi (#399)
- **ssh** Büyük sohbetlerde akış sırasında yüksek SSH trafiği ve eksik uzak kota sorgu aralığı düzeltildi (#398, PR #407)
- **dashboard** Büyük geçmişlerde kullanım paneli aktarım boyutu küçültüldü ve İstek Olayları filtreleme hızı artırıldı (#387, PR #401)
- **composer** Tahmin bağlamı kırpılmadan önce kimlik bilgileri maskelendi ve önbellek uç nokta ile API anahtarına göre ayrıldı (PR #404)

### v2.20.0-beta.16

**Yerelleştirme ve Menü Netliği**
- Antigravity v2.38 yerel dallandırma alt menü öğeleri (`Fork in Current Folder`, `Fork in New Git Worktree` ve ipuçları) tüm 13 arayüz diline çevrildi.
- Yerel dallandırma seçeneklerinden ayırt etmek için kenar çubuğu bağlam menüsündeki ve yanıt alt bilgisindeki Powertools dallandırma eylemleri **Sohbeti dallandır (Powertools)** ve **Yeni sohbete dallandır (Powertools)** olarak etiketlendi; Ayarlar açıklaması alt ajan oturumu uyumluluğu ve otomatik numaralı dal başlıklarını belirtecek şekilde güncellendi.

**Belgeler ve Uygulama İçi Sürüm Notları**
- **Ayarlar -> Hakkında** bölümüne Tayca (`docs/README_TH.md`) yerelleştirilmiş sürüm notları desteği eklendi, tüm 13 dil rehberindeki gerçek istemci ekran görüntüleri yenilendi ve Kararlı ve Beta rehberiyle birlikte Tamamlayıcı Eklenti Geliştirme Rehberi bağlantısı eklendi.

<details>
<summary>Önceki Beta sürümleri (v2.20.0-beta.1 - v2.20.0-beta.15)</summary>

- **v2.20.0-beta.15**: Antivirüs yanlış uyarılarını azaltmak için Windows güncellemesinde statik toplu iş başlatıcı (#382, #396); kilitli klasör kaldırma ve Electron **Birlikte aç** düzeltmeleri (#394); başlık çevirisinde boşta CPU azaltımı (#388), parçalı veri aktarımı (#387), taslak ipuçları geri getirildi (#390), hızlı geçiş geri sayımları, Claude / GPT kotasını gizleme (#393) ve 13 dilde yönlendirme varyantı takibi (PR #391).
- **v2.20.0-beta.14**: Yeni kurulumlarda aşama bildirimleri, paralel arama ve bağlam sınırı varsayılan olarak kapatıldı; yerel Claude Code CLI (PR #372), Git dal çubuğu (PR #380), T3 Code ACP (PR #335), çevrimdışı kota anlık görüntüleri (#375), eşlikçi dizini ve Markdown dışa aktarımı eklendi (#336, PR #343, #367, #373).
- **v2.20.0-beta.13**: Gizli olmayan ayarlar, temalar, sözlükler ve hesap notları için WebDAV eşitlemesinin 1. Aşaması (PR #331), birleşik çok sütunlu model ve akıl yürütme seçicisi, isteğe bağlı güvenlik ön denetimi takibi (#332), özel başlık çevirisi istemleri (PR #329) ve 13 dilde ana sayfa selamlaması (PR #333) eklendi; Antigravity v2.38.0 kenar çubuğu düzenine uyum sağlandı ve Sidecar kurtarma düğmesi eklendi (#338, #341, #351, #360).
- **v2.20.0-beta.12**: Kesinti durumunda otomatik geri almalı Windows canlı güncelleme süreç yalıtımı iyileştirildi (#319); Windows kimlik bilgisi yoklamaları ana iş parçacığı dışına alındı (#318); boşta SSH eşitleme trafiği azaltıldı (#324); Genel Bakış'a isteğe bağlı yerel Codex kota rozetleri eklendi (#316); kenar çubuğu izleme grubu yerel boyutlandırma, okunanı koruma ve `/btw` alt satırlarıyla güncellendi (#315, #317, #321); yerleşik `pixel-mascots` CSS tema ön ayarı eklendi (#322).
- **v2.20.0-beta.11**: Etkin hesap doğrulaması güçlendirildi ve macOS hesap geçişi çıkışa ertelendi (PR #300); kenar çubuğu izleme grubu yerel bağlam menülerine bağlandı (PR #302); Codex alt ajanları için görsel ve geçici kip bayrakları eklendi (#307); uzun sohbet niyet tahmini (#306) ve başlık çevirisi (#304) iyileştirildi.
- **v2.20.0-beta.10**: Yerleşik CSS temalarındaki koyu kip stil uyumsuzlukları giderildi (#298); çoklu hesap görünümleri canlı giriş e-postasıyla hizalanıp uyuşmazlık uyarıları eklendi (PR #296); salt okunur akış durması algılaması ve 90 saniyelik sessizlik bildirimleri eklendi (#297); Linux X11 çerçevesiz açılır pencere kırpılması düzeltildi (PR #236).
- **v2.20.0-beta.9**: Yerel 7 günlük haftalık kota tempo referans işaretçileri eklendi (#285); tek tıkla Markdown oturum dışa aktarma eklendi (#282); istem geliştirme için özelleştirilebilir kısayollar eklendi (#292); Codex hız kademeleri eklendi (PR #295); dar pencerelerde yerel sohbet taslağı korundu (#280).
- **v2.20.0-beta.8**: Yazım kutusu bağlam ve hız açılır panelleri daraltılabilir alt kategoriler, TTFT yüzdelikleri ve yeniden deneme özetleriyle genişletildi (#264); Genel Bakış çapraz filtreleme, ayrıntı bağlantıları ve yan yana dağılım kartları eklendi (#275).
- **v2.20.0-beta.7**: Etkinlik özeti çevirisi kendi anahtarına ayrıldı (#271); çeviri önbelleği ve üzerine gelince özgün metin görünümü güçlendirildi (#266 - #270); proxy havuzlama, büyük pano yapıştırma (1-32 MiB, PR #265), analitik önbellek yazımları ve arka plan `/btw` takibi iyileştirildi.
- **v2.20.0-beta.6**: Office önizleme, HTML önizleme ve istem geliştirmede yerel pencerelerdeki yanlış uzak SSH algılaması düzeltildi (PR #251); otomatik geçiş için kota grubu hedeflemesi eklendi (#250); yazım kutusu kota halesine tam çevre izi eklendi (#254).
- **v2.20.0-beta.5**: Büyük elektronik tablolar ve belgelerde Office önizleme performansı iyileştirildi (#245); artımlı günlük ayrıştırma, TTFT yüzdelikleri ve çoklu cihaz eşitlemesi için isteğe bağlı paylaşılan kota havuzu anahtarı eklendi (#234, #237, PR #239).
- **v2.20.0-beta.4**: Alt ajan model seçimi 3 sütunlu akıl yürütme seçicisine yükseltildi (#228); yerleşik tarayıcıda yerel HTML önizlemesi (#233), önbellek isabeti mini grafikleri (PR #230), ayrı çeviri hedef dili (PR #221) ve macOS animasyon FPS sınırları (PR #226) eklendi.
- **v2.20.0-beta.3**: Yapıştırılan 20 MB üzeri yerel dosyalar yerel referanslara dönüştürüldü (PR #211); düşünme bloklarını otomatik genişletme, MCP araç kartlarını otomatik daraltma (#218) ve kenar çubuğu oluşturma tarihi ön ekleri (PR #216) eklendi.
- **v2.20.0-beta.2**: `App` ve `CLI` kullanım kaynakları etiketlendi (#208); hesap girişi için elle OAuth kodu yedeği eklendi (#195); yazım kutusu istem geliştirici (PR #196) ve çevrimdışı Office önizlemesi (PR #164) eklendi.
- **v2.20.0-beta.1**: Default, Warm paper ve Morandi mineral ön ayarları, tema başına dosyalar ve ön ayar sıfırlama ile çoklu tema özel CSS yöneticisi eklendi.

</details>

<details>
<summary>Önceki Kararlı sürümler (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5**: Tayca 13. arayüz dili olarak eklendi ve canlı kur gösterimi 16 küresel para birimine genişletildi (PR #232); arka plan kota yoklaması sıkılaştırıldı (#231); PowerShell ConstrainedLanguage kurulumları ve Windows güncelleme doğrulaması düzeltildi (#210, PR #213); eşzamansız alt ajan başlatmaları ve fiyatlandırılmamış model takibi iyileştirildi (#182, #183).
- **v2.19.0 - v2.19.2**: Kararlı/Beta kanal geçişi, özel CSS düzenleyici (#184), otomatik başlık çevirisi (PR #175), proje kullanım dağılımı, Linux SSH çoklu hesap desteği (#170), kenar çubuğu çalışan izleme grubu ve Windows doğrudan başlatma kısayolları (#168) eklendi.
- **v2.18.0**: Sabitlenebilir bölme ve tam çalışma alanıyla yerel depo görevlerini MCP üzerinden yerel OpenAI Codex veya özel sağlayıcılara devreden harici alt ajanlar (Powertools) yayınlandı.
- **v2.17.0 - v2.17.3**: Düşünme çevirisi, yazım kutusu niyet tahmini, 4 protokollü özel sağlayıcılar, çoklu cihaz kullanım eşitlemesi, yerel proxy otomatik algılama, uzun yapıştırma `.txt` eki, çift halkalı kota göstergesi, 3D ilerleme küresi ve sıkıştırma muhasebesi eklendi.
- **v2.15.0 - v2.16.14**: Ayarlar aranabilir sekmelere ayrıldı; `agy` CLI kullanımı birleştirildi; yazım kutusu ve kenar çubuğu kenar ışınları, başlık çubuğu hızlı genel bakış, yerel seçicide tam metin arama, dinamik **Birlikte aç >** ve 9 ek arayüz dili eklendi.
- **v2.10.0 - v2.14.3**: Antigravity 2.32 - 2.35 uyumluluğu, çoklu hesap geçişi, TUN'suz proxy, SSH uzak istatistikleri, WSL2 desteği, doğrulanmış uygulama içi güncellemeler, oturum dallandırma ve satır içi mesaj düzenleme eklendi.

</details>

---

## Lisans ve Bağlantılar

- **Lisans**: [MIT License](../LICENSE)
- **Sorunlar**: [GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues) (işletim sisteminizi, Antigravity sürümünüzü ve eklenti sürümünüzü ekleyin)
- **Topluluk**: [LINUX DO](https://linux.do/)
