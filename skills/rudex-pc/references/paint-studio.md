# Rudex Paint Studio v7.2 — MS Paint (Windows 11)

Управляет Microsoft Paint через `desktop_paint` (`ServerName: "rudex_pc"`; перед первым вызовом прочитай схему `<appDataDir>/mcp/rudex_pc/desktop_paint.json` через `read_file`).

- **По умолчанию (`mode: "background"` / `"auto"`):** рендерит картину или векторную сцену полностью off-screen за ~1 сек **без перехвата мыши и фокуса**, сохраняет PNG и тихо открывает результат в `mspaint.exe` (`open_in_paint: true`). Не вызывай предварительные `inspect`/`clear` в фоновом режиме.
- **Живые мазки (`mode: "live_strokes"`):** используй только если пользователь явно попросил рисовать физическим курсором в реальном времени (экстренная остановка — `Esc` или угол `(0,0)`).

## 1. Картина по референсу (1 вызов в фоне)

```json
{
  "action": "paint",
  "mode": "background",
  "image_path": "C:/path/to/ref.jpg",
  "style": "masterpiece",
  "detail": "high",
  "palette_size": 56
}
```

- Стили (`style`): `"masterpiece"` (эскиз + живопись), `"pure_color"` (без карандашного контура), `"sketch"` (ч/б графика).
- В `live_strokes` при долгой отрисовке движок вернёт `"status": "running_async"` и `"recommended_timer_sec"`: поставь один `schedule(DurationSeconds = recommended_timer_sec)` и затем проверь `{"action": "status"}`.

## 2. Свободное рисование (`action: "draw"`)

Координаты задаются относительно холста `(0..width, 0..height)` (по умолчанию `1280x760` в фоне):

```json
{
  "action": "draw",
  "mode": "background",
  "width": 1280,
  "height": 760,
  "commands": [
    { "tool": "fill", "color": "#1E1B38", "x": 100, "y": 100 },
    { "tool": "brush", "color": "#FF9E7D", "size": 16, "opacity": 85, "points": [[120, 300], [450, 280], [820, 310]] }
  ]
}
```

Никогда не закрывай окно Paint после завершения, чтобы пользователь мог осмотреть и сохранить работу.
