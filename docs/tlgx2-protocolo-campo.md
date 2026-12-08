# Trans-Logik TLGX2 — protocolo y checklist de campo

Equipo: **Trans-Logik B20G016**  
Enlace: **Bluetooth Classic SPP** (no BLE)

## Confirmado en capturas reales

| Hex prefijo | ASCII | Significado | Ejemplo |
|-------------|-------|-------------|---------|
| `54` | `T` | Profundidad (mm) | `T8.30\n` |
| `50` | `P` | Presión (PSI) | `P30.17\n` / `P118.60\n` |

- Framing: una lectura = una línea ASCII + LF (`0A`)
- Línea vacía `0D 0A` = medida corta / sin valor → se ignora
- Sin binario, sin IEEE754, sin checksum
- Parser: `^([A-Z])(-?\d+(?:\.\d+)?)$`
- Nombre BT observado: `Trans-Logik B20G016`

### Prueba camioneta (2026-12-06)

- 4 ruedas infladas a ~32 PSI; aguja del medidor **muy gastada** (lecturas 2–4 poco confiables).
- 1.ª presión: `P30.17` ≈ 32 PSI → unidad coherente con **PSI** (no bar).
- Profundidad seguida: solo tramas `T` (≈ 5.9–8.3 mm).
- Trama corrupta vista: `T5..6` (doble punto) → el ERP la rechaza.

### Prueba buses / flota (2026-12-07)

- 8 ruedas distintas: `P113.80` … `P105.60` (≈ 94–114 PSI).
- Misma válvula repetida: 5× `P118.60` / `P118.80` (Δ 0.20 PSI) ≈ nominal **120 PSI**.
- Surcos un neumático: `T10.72`…`T10.94` (prom. 11.16) y otra sesión `T7.62`…`T7.26` (prom. 7.43).
- Unidad `P` = **PSI** cerrada (si fuera bar, 118 sería imposible).

### ¿Temperatura / carga / otros?

En **todas** las capturas enviadas solo aparecen canales **`P`** y **`T`**.  
No se vio prefijo `D`, `C`, `B`, `V`, etc.  
Para cerrarlo: conectar idle 30–60 s **sin medir** y anotar si llega alguna línea sola.

## Checklist campo

- [ ] Idle sin medir: ¿otro prefijo?
- [x] Solo profundidad → `54` / `T`
- [x] Solo presión → `50` / `P`
- [x] Unidad `P` ≈ PSI (camioneta ~32 y buses ~120)
- [x] Rarezas: `T26619`, `T5..6`, `0D 0A` vacío = ruido → filtro/parser
- [x] Nombre BT: Trans-Logik B20G016

## Flujo celular (app Capacitor)

1. Emparejar `Trans-Logik B20G016` en Ajustes Bluetooth del teléfono.
2. Abrir Mantec ERP → Inspección neumático → Origen **Bluetooth**.
3. **Conectar dispositivo** (elige el Trans-Logik emparejado).
4. Elegir cubierta **P1/P2** en la grilla (sin cubierta no se aceptan lecturas).
5. Medir: cada `T` llena el próximo surco vacío; cada `P` sobrescribe PSI.
6. Revisar promedio / semáforo → **Guardar profundidad** y/o **Guardar presión** (no hay autoguardado).
7. Cambiar de posición → se reinician surcos/PSI de esa cubierta.

## Rangos anti-ruido (app)

- Profundidad `T`: 0 … 50 mm
- Presión `P`: 0 … 200 PSI (cubre buses ~120)
