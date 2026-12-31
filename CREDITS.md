# Kaynaklar ve lisanslar

Hiçbir uygulama reposu kopyalanmadı. Depoya kodu giren tek dış kaynak shadcn/ui bileşenleridir; geri kalanı resmî npm ve PyPI paketleridir.

## Depoya kopyalanan kod

| Kaynak | Lisans | Nerede |
| --- | --- | --- |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | MIT | `frontend/src/components/ui/`, `frontend/src/index.css` başlangıç değişkenleri (düzenlendi) |

```text
MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Ön yüz paketleri (npm)

| Paket | Lisans |
| --- | --- |
| react, react-dom, react-router, @tanstack/react-query | MIT |
| @base-ui/react, cn, tw-animate-css, shadcn | MIT |
| tailwindcss, @tailwindcss/vite, vite, @vitejs/plugin-react, oxlint | MIT |
| class-variance-authority, typescript | Apache-2.0 |
| lucide-react (simgeler) | ISC |
| Schibsted Grotesk, Source Serif 4 (@fontsource-variable) | OFL-1.1 |

Dolaylı paketler: MIT, ISC, BSD, 0BSD, Apache-2.0, BlueOak-1.0.0, CC0-1.0; yalnızca derlemede kullanılan lightningcss MPL-2.0, caniuse-lite CC-BY-4.0.

## Arka uç paketleri (PyPI)

| Paket | Lisans |
| --- | --- |
| fastapi, sqlalchemy, alembic, pydantic, pydantic-settings | MIT |
| uvicorn, starlette | BSD-3-Clause |
| python-multipart, tzdata | Apache-2.0 |
| Geliştirme: pytest, jsonschema, pdfplumber, python-docx | MIT |
| Geliştirme: httpx | BSD-3-Clause |

Dolaylı paketler: MIT, BSD, Apache-2.0, PSF-2.0, MIT-CMU; yalnızca geliştirmede certifi MPL-2.0.

## Docker imajları

Resmî `python:3.13-slim`, `node:26-alpine` ve `nginx:1.29-alpine` imajları. İmaj içindeki yazılımlar kendi lisanslarına tabidir.

## Görseller

Arayüzdeki ebru görselleri (`frontend/public/art/`) hazır görsel değildir; `frontend/art/ebru.html` tarafından hesaplanarak bu proje için üretildi.

## İçerik

- Sorular, metinler, konu anlatımları, görevler ve Türkçe kelime karşılıkları PrepPass için yazıldı.
- Sınav biçimi, haftalık konu başlıkları ve hedef kelimeler Bahçeşehir Üniversitesi ders materyallerinden çıkarıldı. Bu materyaller ve onlardan alınan tanım ile örnek cümleler BAU'ya aittir ve depoda yer almaz.
- PrepPass, Bahçeşehir Üniversitesi'nin resmî ürünü değildir.
