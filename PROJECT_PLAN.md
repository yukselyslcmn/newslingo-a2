# NewsLingo A2 — Haber Tabanlı İngilizce Geliştirme Uygulaması

Bu doküman, A2 seviyesindeki bir kullanıcının güncel İngilizce haberler üzerinden **okuma, yazma ve konuşma** becerilerini geliştirmesi için tasarlanmış, PC ve mobil tarayıcılarda (PWA) çalışan web uygulamasının teknik ve ürün spesifikasyonudur. Antigravity ortamında projeyi adım adım başlatmak için doğrudan referans olarak kullanılabilir.

---

## 1. Proje Özeti

- **Hedef Kitle:** A2 seviye İngilizce bilen, gerçek dünya içerikleriyle B1 seviyesine geçmek isteyen kullanıcılar.
- **Temel Fikir:** Güncel İngilizce haberleri RSS kaynaklarından çekmek, Gemini API ile A2 seviyesine sadeleştirmek ve her haberin altında **Oku → Kelime Kaydet → Özet Yaz → Sesli Tekrar Et** döngüsünü tek ekranda sunmak.
- **Platform:** Responsive Web Uygulaması + PWA (PC ve mobil tarayıcılarda çalışır, telefonda ana ekrana uygulama gibi eklenebilir).

---

## 2. Önerilen Kullanım Akışı (Hibrit Model)

Tek başına serbest haber okumak motivasyonu dağıtabilir, sadece katı ders akışı ise sıkıcı olabilir. Bu nedenle **Günlük Mini Rutin + Serbest Keşif** dengesi önerilir:

1. **Ana Sayfa (Haber Akışı):**
   - Üst bölümde **"Günün Önerilen Haberi"** ve günlük ilerleme çubuğu (4 adım: Oku, Kelime Kaydet, Özet Yaz, Sesli Oku) + günlük seri (Streak) göstergesi yer alır.
   - Alt bölümde kategori filtreli (Genel, Teknoloji, Bilim, Kültür, Spor) güncel haber kartları bulunur.
2. **Haber Çalışma Ekranı (4 Sekmeli veya Aşamalı Akış):**
   - **Adım 1 — Okuma & Dinleme:** A2 seviyesine sadeleştirilmiş haber metni. İsteğe bağlı olarak "Orijinal Metni Gör" anahtarı bulunur.
   - **Adım 2 — Tıkla-Çevir & Kelime Defteri:** Metindeki herhangi bir kelimeye tıklanınca Türkçe anlamı, A2 düzeyinde kısa İngilizce açıklaması, telaffuz butonu ve **"Deftere Ekle"** seçeneği açılır. Her paragrafın yanında **"Türkçe Çeviriyi Göster/Gizle"** butonu bulunur.
   - **Adım 3 — Yazma Pratiği:** Haberin altında 2–4 cümlelik özet veya fikir yazma alanı (ör. *"Bu haberde ne oldu? Kendi cümlelerinle kısaca yaz."*). Kullanıcı gönderdiğinde Gemini API dilbilgisi düzeltmesi, daha doğal A2/B1 alternatifi ve Türkçe kısa geri bildirim üretir.
   - **Adım 4 — Konuşma Pratiği (Shadowing):** Haberden seçilen 3–5 anahtar cümle sırayla ekrana gelir. Kullanıcı önce cümleyi normal (1.0x) veya yavaş (0.8x) hızda dinler, ardından mikrofona basarak sesli tekrar eder. Sistem okunan kelimeleri hedef cümleyle karşılaştırıp renkli geri bildirim (yeşil: doğru, kırmızı/sarı: eksik veya farklı) verir.
3. **Kelime Defteri & Kartlar (Flashcards):**
   - Kullanıcının haberlerden kaydettiği kelimeler listelenir; basit "Biliyorum / Tekrar Et" kartlarıyla pekiştirilir.

---

## 3. Önerilen Teknoloji Yığını (Antigravity İçin Optimize)

| Katman | Teknoloji | Seçim Nedeni |
| :--- | :--- | :--- |
| **Framework** | Next.js 15 (App Router) + TypeScript | Frontend ve Backend API rotaları tek projede; RSS çekme (CORS'suz) ve Gemini API anahtarını gizleme sorunsuz çözülür. |
| **Arayüz & Stil** | Tailwind CSS + Lucide Icons | Mobil öncelikli (mobile-first) temiz okuma deneyimi ve hızlı bileşen geliştirme. |
| **PWA Desteği** | `manifest.json` + mobil meta etiketleri | PC ve mobilde tarayıcı üzerinden uygulama deneyimi, ana ekrana ekleme. |
| **Haber Kaynağı** | `rss-parser` (Node.js) | Ücretsiz, API anahtarsız güvenilir RSS kaynakları (BBC News, NPR, The Guardian vb.). |
| **Yapay Zeka** | Google Gemini API (`@google/genai`, `gemini-2.5-flash`) | Hızlı, düşük maliyetli ve JSON yapılandırılmış çıktı (Structured Output) desteği güçlü. |
| **Ses & Konuşma** | Web Speech API (`SpeechSynthesis` & `SpeechRecognition`) | Ek maliyet veya API anahtarı olmadan tarayıcı içi sesli okuma ve konuşma tanıma. |
| **Veri Saklama** | Faz 1–2: `localStorage` / Faz 3: Supabase | İlk sürümde kurulumsuz hızlı başlangıç; ileride PC–mobil senkronizasyonu için Supabase'e kolay geçiş. |
| **Yayınlama (Deploy)** | Vercel (Ücretsiz plan) | GitHub bağlantısıyla otomatik HTTPS yayını (Web Speech API mikrofon izni için HTTPS gerekir). |

> **Tarayıcı Uyumluluğu Notu:** `SpeechRecognition` (mikrofonla konuşma tanıma) Chrome, Edge ve Android Chrome'da tam desteklenir. Desteklemeyen tarayıcılarda (ör. Firefox veya bazı iOS Safari sürümleri) uygulama çökmemeli; kullanıcıya bilgilendirme gösterip dinleme (TTS) ve yazma modlarını sorunsuz çalıştırmalıdır.

---

## 4. Önerilen Klasör Yapısı

```text
newslingo-a2/
├── public/
│   ├── manifest.json
│   └── icons/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                  # Ana sayfa: Günün haberi + haber akışı
│   │   ├── article/[id]/page.tsx     # Haber çalışma ekranı (Oku, Yaz, Konuş)
│   │   ├── vocabulary/page.tsx       # Kelime defteri & Flashcard ekranı
│   │   └── api/
│   │       ├── news/route.ts         # RSS kaynaklarından güncel haberleri çeker
│   │       ├── simplify/route.ts     # Haberi Gemini ile A2'ye sadeleştirir + çevirir
│   │       ├── word/route.ts         # Tıklanan kelime için bağlam içi çeviri verir
│   │       └── feedback/route.ts     # Kullanıcının yazdığı özete AI düzeltmesi döner
│   ├── components/
│   │   ├── Navbar.tsx
│   │   ├── NewsCard.tsx
│   │   ├── InteractiveReader.tsx     # Tıkla-çevir + paragraf çevirisi + TTS
│   │   ├── WritingPractice.tsx       # Özet yazma + AI geri bildirim kartı
│   │   ├── SpeakingPractice.tsx      # Web Speech API ile dinle ve tekrar et
│   │   └── WordModal.tsx             # Kelime anlamı + kaydetme penceresi
│   ├── lib/
│   │   ├── rss.ts                    # RSS kaynak listesi ve parser yardımcıları
│   │   ├── gemini.ts                 # Gemini API istemcisi ve prompt şablonları
│   │   ├── storage.ts                # localStorage soyutlama katmanı
│   │   └── speech.ts                 # TTS/STT ve kelime eşleştirme yardımcıları
│   └── types/
│       └── index.ts                  # Ortak TypeScript arayüzleri
├── .env.local                        # GEMINI_API_KEY (git'e eklenmez)
└── package.json
```

---

## 5. Veri Modelleri (`src/types/index.ts`)

```ts
export interface RawNewsItem {
  id: string;
  title: string;
  link: string;
  pubDate: string;
  source: string;
  category: 'general' | 'technology' | 'science' | 'culture' | 'sports';
  snippet: string;
  imageUrl?: string;
}

export interface SimplifiedParagraph {
  en: string;
  tr: string;
}

export interface KeyVocabulary {
  word: string;
  tr: string;
  example: string;
}

export interface SimplifiedArticle {
  id: string;
  originalTitle: string;
  a2Title: string;
  a2TitleTr: string;
  source: string;
  publishedAt: string;
  paragraphs: SimplifiedParagraph[];
  keyVocabulary: KeyVocabulary[];
  speakingSentences: string[]; // Konuşma pratiği için 3-5 kısa A2 cümlesi
  writingPromptEn: string;     // Örn: "Summarize this news in 2-3 simple sentences."
  writingPromptTr: string;     // Örn: "Bu haberi 2-3 basit İngilizce cümleyle özetle."
}

export interface WritingFeedback {
  score: number;               // 0-100 arası anlaşılırlık ve dilbilgisi puanı
  correctedText: string;       // Düzeltilmiş İngilizce metin
  naturalAlternative: string;  // Daha doğal A2-B1 alternatifi
  explanationTr: string;       // Türkçe kısa, motive edici açıklama
  mistakes: Array<{
    original: string;
    fixed: string;
    reasonTr: string;
  }>;
}

export interface SavedWord {
  id: string;
  word: string;
  translationTr: string;
  contextSentence: string;
  articleTitle: string;
  savedAt: string;
  mastered: boolean;
}
```

---

## 6. API Tasarımı ve Gemini Prompt Kuralları

### 6.1. `GET /api/news?category=general`
- Tanımlı ücretsiz RSS akışlarından (ör. BBC World, BBC Tech, NPR News, The Guardian) son 15 haberi çeker.
- Sonuçları sunucu tarafında kısa süreli önbelleğe alır (ör. `revalidate = 1800`, 30 dakika).

### 6.2. `POST /api/simplify`
- **Girdi:** `{ title, contentOrSnippet, source, link }`
- **İşlem:** Gemini `gemini-2.5-flash` modeline `responseMimeType: "application/json"` ile istek atar.
- **Sistem Talimatı Özeti:**
  - Haberi **CEFR A2** seviyesinde, 3–4 kısa paragraf (toplam ~120–160 kelime) olacak şekilde yeniden yaz.
  - Kısa ve net cümleler kur; karmaşık edilgen yapılar ve nadir deyimlerden kaçın.
  - Her paragrafın doğal Türkçe çevirisini üret.
  - Metinden 5 anahtar kelime ve konuşma pratiği için 4 kısa cümle çıkar.
- **Önbellekleme:** Aynı haber tekrar açıldığında yeniden API çağrısı yapmamak için sonuç istemcide `localStorage` (veya sunucu belleği) içinde `article_<id>` anahtarıyla saklanır.

### 6.3. `POST /api/word`
- **Girdi:** `{ word, contextSentence }`
- **Çıktı (JSON):** `{ word, baseForm, partOfSpeech, translationTr, simpleDefinitionEn }`
- Bağlama göre doğru Türkçe karşılığı verir (ör. *"run"* kelimesi haberde *"şirket yönetmek"* anlamındaysa *"koşmak"* değil *"yönetmek"* döndürür).

### 6.4. `POST /api/feedback`
- **Girdi:** `{ articleSummary, userText }`
- **Çıktı (JSON):** `WritingFeedback` şemasına uygun yanıt.
- **Ton:** A2 öğrencisini cesaretlendiren, hatayı net gösteren, en fazla 3–4 önemli düzeltmeye odaklanan sade Türkçe açıklamalar.

---

## 7. Aşamalı Geliştirme Planı (Milestones)

### Faz 1 — Temel İskelet ve A2 Okuma Deneyimi (MVP)
- [ ] Next.js (App Router, TypeScript, Tailwind CSS) projesini kur ve PWA `manifest.json` dosyasını ekle.
- [ ] `rss-parser` ile `/api/news` ucunu yaz ve ana sayfada mobil uyumlu haber akışı + kategori filtreleri oluştur.
- [ ] `@google/genai` ile `/api/simplify` ucunu yaz; haber detay sayfasında A2 metni ve paragraf bazlı Türkçe çeviri aç/kapa özelliğini ekle.
- [ ] Metindeki her kelimeyi tıklanabilir yap (`/api/word`), açılan pencereden telaffuz dinleme (`SpeechSynthesis`) ve `localStorage` tabanlı **Kelime Defteri**'ne kaydetme ekle.

### Faz 2 — Yazma, Konuşma ve Günlük Rutin
- [ ] Haber altına **Yazma Pratiği** bileşenini ve `/api/feedback` ucunu ekle; düzeltilmiş metin ve Türkçe hata analizini kart olarak göster.
- [ ] **Konuşma Pratiği** bileşenini Web Speech API ile kur: 1.0x / 0.8x dinleme, mikrofonla sesli tekrar ve kelime bazlı doğruluk eşleştirmesi (desteklemeyen tarayıcılar için yedek uyarı ekle).
- [ ] Ana sayfaya **Günün Haberi**, 4 adımlı ilerleme göstergesi ve günlük seri (Streak) sayacını ekle.
- [ ] `/vocabulary` sayfasında kaydedilen kelimeler için basit **Flashcard (Çevir-Tekrar Et)** modunu oluştur.

### Faz 3 — Senkronizasyon ve İyileştirmeler (İsteğe Bağlı)
- [ ] Supabase Auth (Google ile giriş) ve PostgreSQL tabloları (`saved_words`, `completed_articles`, `daily_streaks`) ekleyerek PC ve mobil arasında senkronizasyon sağla.
- [ ] Kullanıcının kendi İngilizce haber linkini veya metnini yapıştırıp A2'ye dönüştürebileceği **"Kendi Metnini Ekle"** aracını ekle.
- [ ] B1 seviyesine geçiş anahtarı (A2 / B1 seviye seçimi) ekle.

---

## 8. Kurulum ve Ortam Değişkenleri

Proje kök dizininde `.env.local` dosyası oluşturulmalıdır:

```env
GEMINI_API_KEY=buraya_gemini_api_anahtarini_yaz
```

> Gemini API anahtarı Google AI Studio üzerinden ücretsiz katmanla alınabilir.

---

## 9. Antigravity İlk Başlatma Komutu

Bu dosyayı proje klasörüne (`PROJECT_PLAN.md` olarak) ekledikten sonra Antigravity'de aşağıdaki komutu vererek doğrudan geliştirmeye başlayabilirsin:

```text
PROJECT_PLAN.md dosyasını oku. Önce sadece Faz 1 kapsamındaki görevleri uygula:
1) Next.js (App Router, TypeScript, Tailwind CSS) projesini kur ve gerekli paketleri (rss-parser, @google/genai, lucide-react) yükle.
2) /api/news, /api/simplify ve /api/word API rotalarını oluştur.
3) Mobil öncelikli, temiz bir okuma arayüzüyle ana sayfa, haber okuma ekranı (tıkla-çevir + paragraf çevirisi + sesli dinleme) ve localStorage tabanlı Kelime Defteri'ni çalışır hale getir.
4) .env.local.example dosyasını oluştur ve yerel çalıştırma adımlarını kısaca özetle.
Faz 1 tamamen çalışır hale gelince bana bilgi ver, ardından Faz 2'ye geçelim.
```
