# PrepPass

Bahçeşehir Üniversitesi (BAU) İngilizce Yeterlik Sınavı'na hazırlık uygulaması. Üniversitenin resmî uygulaması değildir.

**Web sürümü:** <https://kamsechq.github.io/preppass/>. Hesap gerekmez; ilerleme, yazılar ve ses kayıtları ziyaretçinin kendi tarayıcısında kalır.

| Bölüm | Ne yapar |
| --- | --- |
| Müfredat | Seviye > hafta > ünite > beceri haritası |
| Grammar | 14 konu anlatımı, çoktan seçmeli ve boşluk doldurma, Türkçe açıklamalı çözüm |
| Vocabulary | B1 ve B2 listeleri (seviye > ünite > chapter), aralıklı tekrar kartları |
| Reading / Listening | Okuma, cloze, restatement; transkriptli dinleme ve not alma |
| Writing | 70 dakika, 300-350 kelime sayacı, otomatik taslak, rubrik |
| Speaking | 14 tema, zarftan 2 konu, hazırlık ve konuşma süresi, ses kaydı, dört ölçüt |
| Deneme sınavı | 60 soru + essay, 170 dakika, süreyi sunucu tutar |

## Docker ile çalıştırma

```sh
docker compose up -d --build     # eklenti yoksa: docker-compose up -d --build
```

Adres: <http://localhost:3000>. Başka port için başına `PREPPASS_PORT=3100` ekle. Durdurmak için `docker compose down`.

- Colima kullanıyorsan önce `colima start`.
- Veritabanı ve ses kayıtları `preppass_data` adlı Docker biriminde durur. `down` bunları korur, **`down -v` siler**.
- Yedek: `docker compose cp backend:/data ./data/docker-yedek`
- İçerik imajın içine kopyalanır. `content/` değişince `--build` ile yeniden başlat.

Mikrofon yalnızca `localhost` veya HTTPS adresinde çalışır.

## Geliştirme

Gerekenler: Python 3.13, Node 22.22 veya üstü.

```sh
# Arka uç: http://127.0.0.1:8000 (API belgesi: /docs)
cd backend
python3.13 -m venv .venv
.venv/bin/pip install --cache-dir ../.cache/pip -r requirements-dev.txt
.venv/bin/python -m uvicorn app.main:app --reload

# Ön yüz, ikinci terminalde: http://localhost:5173
cd frontend
npm ci --cache ../.cache/npm
npm run dev
```

Bu yolda veriler `data/` klasöründedir; Docker'daki verilerden ayrıdır.

```sh
cd backend && .venv/bin/python -m pytest     # testler
cd frontend && npm run build && npm run lint # tür denetimi, derleme, lint
```

## Web sürümü

`main` dalına her gönderimde `.github/workflows/pages.yml` siteyi GitHub Pages'te yayımlar. Bu sürümde sunucu yoktur: `frontend/src/lib/local.ts`, FastAPI uçlarının aynısını tarayıcıda çalıştırır. Arka uçta bir kural değişirse orada da değiştirilmelidir. Kelime tanımları ve örnekleri `content/web/word-lists.json` dosyasındaki özgün metinlerdir.

```sh
cd frontend && npm run build:web && npx vite preview
```

## İçerik

| Yer | İçerik | Depoda mı? |
| --- | --- | --- |
| `kaynak/` | BAU PDF ve Word dosyaları | Hayır |
| `content/local/` | Kelime listelerinden üretilen veri (BAU'nun tanım ve örnek cümleleri) | Hayır |
| `content/vocabulary/` | Kelimelerin Türkçe karşılıkları | Evet |
| `content/bank/` | Müfredat haritası, özgün sorular, görevler, deneme | Evet |
| `content/ornek/ornek.json` | Her kayıt türünden "ÖRNEK" etiketli şablon | Evet |
| `content/schema/content.schema.json` | JSON şeması | Evet |

`content/bank` ve `content/local` uygulama açılırken kendiliğinden içe aktarılır. Kimliği (`id`) aynı kalan kayıt güncellenir, ilerleme korunur.

Yeni içerik eklemek için `content/ornek/ornek.json` dosyasını örnek alarak `content/bank/` altına bir JSON koy ve denetle:

```sh
cd backend
.venv/bin/python -m app.content import --dry-run ../content/bank/yeni.json
.venv/bin/python -m app.content import ../content/bank/yeni.json
.venv/bin/python -m app.content schema        # model değiştiyse şemayı yeniden üretir
```

Depo yeni klonlandıysa kelime listeleri boştur. `b1-word-list.pdf` ve `b2-word-list.docx` dosyalarını `kaynak/` altına koyup dönüştür:

```sh
backend/.venv/bin/python backend/scripts/convert_wordlist.py
```

## Görseller

`frontend/art/ebru.html` dosyasını Chrome'da açıp bir ada tıklayınca ilgili ebru WebP olarak iner; `frontend/public/art/` altına koy. Renkler ve desenler dosyadaki `INK` ve `ART` tanımlarındadır.

## Ayarlar

Ortam değişkenleri: `PREPPASS_DATA_DIR`, `PREPPASS_CONTENT_DIR`, `PREPPASS_TIMEZONE` (Europe/Istanbul), `PREPPASS_NEW_WORDS_PER_DAY` (20), `PREPPASS_MAX_RECORDING_MB` (25), `PREPPASS_AUTO_IMPORT` (true).

Sunuculu (Docker) sürüm tek kullanıcılıdır ve oturum açma yoktur; bu haliyle ağa açma. Kaynakların lisansları: [CREDITS.md](CREDITS.md).
