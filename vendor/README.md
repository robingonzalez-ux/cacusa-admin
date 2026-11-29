# Librerías de terceros copiadas tal cual (sin modificar)

Se sirven desde el propio panel (`script-src 'self'`) y se cargan recién cuando
hacen falta (etiquetas QR / escanear etiqueta). Copiadas byte a byte del paquete
publicado en npm:

| Archivo | Paquete npm | Licencia | sha384 |
|---|---|---|---|
| `qrcode-generator-1.4.4.js` | `qrcode-generator@1.4.4` (`qrcode.js`) | MIT, (c) 2009 Kazuhiko Arase (encabezado del archivo) | `8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k` |
| `jsqr-1.4.0.js` | `jsqr@1.4.0` (`dist/jsQR.js`) | Apache-2.0 (`jsqr-1.4.0.LICENSE`) | `b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx` |

Para actualizar: bajar el `.tgz` de `registry.npmjs.org`, copiar el archivo y
actualizar el hash `integrity` en `index.html`.

React y ReactDOM (wave 3) se cargan siempre, al abrir el panel, desde acá; si no están (o fallan),
el arranque los pide a unpkg con el mismo `integrity`:

| Archivo | Paquete npm | Licencia | sha384 |
|---|---|---|---|
| `react-18.3.1.production.min.js` | `react@18.3.1` (`umd/react.production.min.js`) | MIT, (c) Meta (`react-18.3.1.LICENSE`) | `DGyLxAyjq0f9SPpVevD6IgztCFlnMF6oW/XQGmfe+IsZ8TqEiDrcHkMLKI6fiB/Z` |
| `react-dom-18.3.1.production.min.js` | `react-dom@18.3.1` (`umd/react-dom.production.min.js`) | MIT, (c) Meta (misma licencia) | `gTGxhz21lVGYNMcdJOyq01Edg0jhn/c22nsx0kyqP0TxaV5WVdsSH1fSDUf5YJj1` |
