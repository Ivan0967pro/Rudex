# Rudex Paint Studio — Справочник инструмента `desktop_paint` (Windows · macOS · Linux)

> [!NOTE]
> Используй `desktop_paint` **только тогда, когда это действительно нужно**:
> - пользователь просит нарисовать или открыть картинку в **MS Paint** или другом десктопном графическом редакторе (`target_app`: Krita, Photoshop, GIMP, Paint.NET, Clip Studio, Preview);
> - пользователь хочет посмотреть **живые мазки курсором** в MS Paint (`mode: "live_strokes"`, Windows);
> - нужна быстрая zero-dependency **склейка слоёв или точечная замена области** с мягким пером (`action: "composite"`), когда под рукой нет Python Pillow/OpenCV.
>
> Для обычных картинок в чат используй встроенный субагент `image-generator` напрямую. Для графики кодом (SVG, Canvas, WebGL, HTML, Python) пиши обычный код напрямую — не загоняй всё в `desktop_paint`.

Перед первым вызовом `desktop_paint` (`ServerName: "rudex_pc"`) один раз прочитай `<appDataDir>/mcp/rudex_pc/desktop_paint.json` через `read_file`.

- **Фоновый режим (`mode: "background"` / `"auto"`, по умолчанию):** рендерит/сводит слои off-screen (~0.5–1.5 сек) **без перехвата мыши и фокуса** и тихо открывает PNG в MS Paint или `target_app`. Не вызывай `inspect`/`clear` в фоновом режиме.
- **Живые мазки (`mode: "live_strokes"`, Windows):** только если пользователь явно попросил видеть физическое рисование курсором (остановка — `Esc` или угол `(0,0)`).

---

## 1. Перенос изображения в MS Paint / редактор (`action: "paint"` / `"open"`)

Если у тебя уже есть готовый файл (от пользователя или от `image-generator`) и его нужно перенести штрихами на холст MS Paint:
- **Карандашный набросок / тонкий лайнарт:** `style: "pure_color"`, `detail: "ultra"`, `palette_size: 32` (сохраняет мягкие полутона без грубой чёрной обводки).
- **Цветная иллюстрация / живопись:** `style: "masterpiece"`, `detail: "high"`, `palette_size: 56` (есть также `"sketch"` для контрастной ч/б туши).

```json
{
  "action": "paint",
  "mode": "background",
  "image_path": "C:/path/to/art.png",
  "style": "pure_color",
  "detail": "ultra",
  "palette_size": 32,
  "open_in_paint": true
}
```

- Чтобы сначала проверить PNG через `read_file` без открытия окна, передай `open_in_paint: false`, а затем открой готовый файл без повторного рендера:
  ```json
  { "action": "open", "image_path": "<result_path>", "target_app": "mspaint" }
  ```
- Поддерживаемые значения `target_app`: `"mspaint"`, `"krita"`, `"photoshop"`, `"gimp"`, `"paintdotnet"`, `"clipstudio"`, `"Preview"` (macOS; на Linux — бинарник или `xdg-open`) или путь к `.exe`. Не закрывай итоговое окно редактора.

---

## 2. Точечная замена области и сведение слоёв (`action: "composite"`)

Полезно, когда нужно изменить **только одну деталь** (губы, глаза, нос, чёлку), сохранив остальные пиксели оригинала на 100% нетронутыми, или свести слои на белом фоне через `multiply`:

```json
{
  "action": "composite",
  "base_image_path": "C:/path/to/original.png",
  "image_path": "C:/path/to/edited_part.png",
  "region": [0.30, 0.56, 0.40, 0.22],
  "feather": 18,
  "mask_shape": "rounded",
  "open_in_paint": true
}
```

- `region: [x, y, w, h]` принимает пиксели или доли `0..1` (подбирай координаты после просмотра оригинала через `read_file`).
- Для многослойного сведения передавай `layers: [{ image_path, blend_mode?: "normal"|"multiply"|"darken"|"screen", opacity?: 1..100, region?, feather?, mask_shape? }]` (`blend_mode: "multiply"` делает чистый белый `#FFFFFF` прозрачным).

---

## 3. Векторные примитивы на холсте Paint (`action: "draw"`)

Используй только когда нужно нарисовать вектор/схему/аннотацию непосредственно на холсте `desktop_paint` (или поверх `image_path` с `clear: false` — работает на Windows, macOS и Linux).
- Для 10+ команд записывай массив команд в `.json` через `write_file` и передавай `commands_file: "<путь>"`.
- Примитивы (`width: 1280, height: 760`): `ink` (`taper`), `svg_path` (`d`, `fill`, `stroke`, `flip_x`, `mirror_x`), `shape`, `curve`, `bezier`, `blush`, `airbrush`, `hatch`, `ellipse`, `circle`, `arc`, `rect`, `polygon`, `gradient`, `fill`, `brush`, `pencil`, `eraser`; фактура `finish: "clean" | "hand_drawn" | "painterly"`.
