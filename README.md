# INVRS · Análisis de inversiones y portafolio demo

App web para **analizar mercados con datos reales en tiempo real** y **practicar inversiones con dinero ficticio**.
Funciona en computadora y celular (se puede instalar como app desde el navegador).

- **Gratis y sin cuentas:** no necesita claves de API ni registro.
- **Cripto en tiempo real** (tick a tick) vía WebSocket público de Binance.
- **Acciones, ETFs, índices, divisas, materias primas y bonos** de todo el mundo vía Yahoo Finance, actualizados cada 5 s.

## Pantallas

| Ruta | Qué hay |
|---|---|
| `/` Inicio | Cinta de índices (S&P 500, Nasdaq, Dow, IPC, BTC, ETH, oro, petróleo, USD/MXN, EUR/USD), resumen del portafolio, ganadores/perdedores (cripto, EE. UU., México), cripto en vivo, watchlist |
| `/mercados` | Vista general de los 11 mercados |
| `/mercados/[mercado]` | Una pantalla por mercado: **cripto (top 25/50/100), EE. UU., México (BMV), Europa, Asia, LatAm, ETFs, índices, forex, materias primas, bonos**. Tabla ordenable con precio en vivo, cambio, rango del día, volumen, capitalización y minigráfica de 5 días, o **mapa de calor**. Mejores y peores del día |
| `/activo/cripto/BTCUSDT`, `/activo/bolsa/AAPL` | Detalle de cualquier activo: gráfico de velas/línea (1D a MAX) con **SMA 20/50/200, EMA 21, Bollinger, volumen, RSI y MACD**; tus compras/ventas marcadas en el gráfico; **análisis técnico** con puntaje compra/venta; rendimiento por periodo; estadísticas clave y **fundamentales** (P/E, EPS, beta, dividendo, márgenes, ROE, deuda, precio objetivo y consenso de analistas); perfil; **noticias**; panel para **operar en demo**; alertas de precio |
| `/portafolio` | Valor total (también en MXN), ganancia total/hoy, P/L realizado y no realizado, comisiones, gráfico de valor, **comparación vs. S&P 500 y Bitcoin**, gráfico de caídas, posiciones, distribución por activo y por mercado, **métricas de riesgo** (CAGR, volatilidad, Sharpe, Sortino, máxima caída…), estadísticas de operaciones (tasa de acierto, factor de beneficio…) y diversificación |
| `/ordenes` | Órdenes pendientes (límite, stop, take profit / stop loss) e historial completo exportable a CSV |
| `/backtest` | **"¿Qué pasaría si…?"**: invierte X en cualquier activo desde una fecha con 4 estrategias (comprar y mantener, DCA mensual, cruce de medias, RSI) contra comprar y mantener y el S&P 500. **Comparador** de hasta 6 activos |
| `/bot` | **Piloto automático**: un bot compra y vende solo cada 30 s, con su propia cuenta demo (dinero ficticio), aunque la app esté cerrada. Perfil de riesgo, activos permitidos, stop loss / objetivo / stop de seguimiento, "qué piensa ahora" con el puntaje y razones de cada activo, y bitácora explicada |
| `/binance` | **Tu cuenta real de Binance (solo lectura)**: saldo total en USD y MXN, Spot + Funding + Earn, precio promedio de compra y ganancia por moneda, valor de los últimos 30 días, operaciones, depósitos/retiros y órdenes abiertas |
| `/noticias` | Noticias por sección (EE. UU., cripto, México, tecnología, materias primas, divisas) y de tus activos |
| `/seguimiento` | Watchlist y alertas de precio (con notificaciones del navegador) |
| `/cuenta` | **Inicia sesión** (correo y contraseña) para ver tus datos en cualquier dispositivo |
| `/configuracion` | Comisión, tasa libre de riesgo, reiniciar cuenta con el capital que quieras, **perfiles**, respaldo/importación JSON |

Búsqueda global con **Ctrl/⌘ + K**: cualquier acción, cripto, ETF, índice, divisa o materia prima del mundo.

## Simulador demo

- Arranca con **$10,000 USD ficticios** (configurable).
- Órdenes **a mercado, límite y stop**, con **take profit / stop loss** opcionales (OCO: si se ejecuta uno se cancela el otro).
- Compras fraccionadas, monto en USD o en unidades, comisión configurable (0.1 % por defecto).
- Activos en otras monedas (MXN, EUR, JPY…) se convierten a USD con el **tipo de cambio en vivo**.
- Las órdenes pendientes y alertas se vigilan **mientras la app esté abierta** en alguna pestaña.

## Conectar Binance (solo lectura)

- Crea en Binance una API key con **solo "Habilitar lectura"**; la app rechaza claves con permiso de operar o retirar.
- La Secret Key **nunca sale del navegador**: cada consulta se firma localmente (HMAC-SHA256) y el servidor (`/api/binance`) solo la reenvía a Binance, con una lista fija de consultas de lectura.
- **Binance bloquea servidores de EE. UU.** (error 451). Netlify gratis corre en EE. UU., así que ahí no funciona. Funciona si:
  - la ejecutas en tu computadora (`npm run dev`) desde México, o
  - la publicas en **Vercel**: `vercel.json` ya fija la región São Paulo (`gru1`).

## Ejecutar

Requiere Node.js 20+.

```bash
npm install
```

```bash
npm run dev
```

Abre http://localhost:3000.

Producción:

```bash
npm run build && npm start
```

Pruebas y chequeos:

```bash
npm test && npm run typecheck && npm run lint
```

## Publicarla en internet

Es una app Next.js estándar: la parte de servidor solo reenvía las consultas a Yahoo Finance, porque Yahoo no permite llamadas directas desde el navegador. Opciones gratuitas:

- **Vercel**: importa este repositorio desde vercel.com. No necesita variables de entorno.
- **Render, Railway o cualquier servidor con Node**: `npm run build` y `npm start`.

Una vez publicada, ábrela en el celular y usa **"Agregar a pantalla de inicio"**.

## Arquitectura

```
src/
  app/                      Pantallas (App Router) y API
    api/{quotes,chart,spark,summary,search,news}   Proxy con caché hacia Yahoo Finance
  lib/
    server/yahoo.ts         Cliente Yahoo (cookie/crumb, caché, normalización)
    binance.ts              Cliente Binance (REST + WebSocket, sin clave)
    data.ts                 Carga unificada de velas, cotizaciones, búsqueda y noticias
    indicators.ts           SMA, EMA, RSI, MACD, Bollinger, ATR
    analytics.ts            Métricas de rendimiento/riesgo y resumen técnico
    backtest.ts             Motor de backtest diario
    trading.ts              Motor puro del simulador (ejecución, órdenes, OCO, P/L)
    storage.ts              Capa de almacenamiento por perfil
    markets.ts              Catálogo de mercados y símbolos
  store/
    prices.ts               Motor de precios en vivo (suscripciones con conteo de referencias)
    portfolio.ts            Estado de la cuenta demo (persistente)
  components/               UI, gráficos (lightweight-charts + recharts), panel de operación
tests/                      Pruebas unitarias (vitest)
```

### Cuentas y sincronización (Supabase)

- Sin sesión, todo vive en el navegador (`localStorage`), separado por **perfil**.
- Con sesión, cada perfil se copia a la tabla `invrs_user_state(user_id, key, value jsonb, updated_at)` de Supabase, protegida con RLS: cada usuario solo puede leer y escribir sus filas. Lógica en `src/store/cloud.ts`; la última escritura gana y los demás dispositivos traen los cambios al abrir la app o cada 30 s.
- La URL y la clave publicable de Supabase están en `src/lib/supabase.ts` (son públicas por diseño) y se pueden reemplazar con `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Las claves de Binance **nunca** se suben: se quedan en cada dispositivo.
- **Notificaciones push** (`supabase/functions/invrs-push`): cada minuto `pg_cron` llama a la función, que lee las alertas y órdenes pendientes de los usuarios con dispositivos suscritos, consulta precios (Binance y Yahoo) y manda Web Push (VAPID) aunque la app esté cerrada. En iPhone requiere instalar la app en la pantalla de inicio (iOS 16.4+). Las órdenes se *avisan* desde el servidor pero se *ejecutan* en el demo al abrir la app.
- **Piloto automático** (`src/lib/bot/engine.ts`, función pura con pruebas): puntaje −100…+100 por activo que combina 50 % lectura de velas de 1 h (tendencia EMA 50/200, MACD, RSI, momento 24 h / 7 días) y 50 % el análisis técnico diario de la app (`technicalSummary`: SMA 20/50/200, cruces, RSI, MACD, Bollinger, momento 3 meses); no abre posiciones si el diario es bajista (≤ −12). Modo **más activo** (Ajustes): 70 % 1 h / 30 % diario, umbral de compra 25 puntos más bajo, sin veto diario y la mitad de riesgo por operación. Opción **todas las cripto**: el servidor suma las 100 parejas USDT con más volumen en Binance (sin stablecoins), actualizadas cada 10 min; compra los mejores puntajes, tamaño por riesgo fijo / ATR, sale por stop, objetivo, stop de seguimiento o señales bajistas. `npm run bundle:bot` lo empaqueta para la función `supabase/functions/invrs-bot`, que `pg_cron` ejecuta cada 30 s.
- Esquema SQL de referencia en `supabase/migrations/`.

## Aviso

Simulador educativo con dinero ficticio. Los datos provienen de fuentes públicas gratuitas y pueden tener retrasos o errores. Nada en esta app es asesoría financiera.
