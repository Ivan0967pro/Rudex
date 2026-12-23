# Rudex Media & Project Bridges — Audio Beats, CapCut Desktop & After Effects (.jsx)

> [!IMPORTANT]
> Это **строго опциональная CLI-утилита** (`<rudex-pc-dir>/scripts/rudex-motion.js`, zero npm deps, использует системный `ffmpeg`/`ffprobe`). Здесь **`<rudex-pc-dir>`** — каталог скилла `rudex-pc` (в репозитории `skills/rudex-pc`, в установленном плагине — каталог, содержащий `SKILL.md` этого скилла).
> - Она **НЕ заменяет** создание 2D-анимаций и видео-эдитов: для анимаций, деформации формы (mesh / puppet-pin / cage warp / spring physics), шейдеров, маттинга и рендера MP4/GIF свободно пиши полноценный код под конкретную задачу (WebGL2 / HTML5 Canvas / Python / `ffmpeg` / `image-generator`).
> - Используй `rudex-motion.js` только в 3 конкретных случаях, где готовый мост экономит время или закрывает недокументированный формат проекта:
>   1. **`analyze-audio`** — быстро снять BPM, тайминги битов/дропов и покадровый RMS-уровень громкости без Python-библиотек;
>   2. **`export-capcut`** — собрать валидный редактируемый проект **CapCut Desktop** (`draft_content.json` v193 + `materials.beats` + безопасная регистрация в `root_meta_info.json` с `.rudex.bak`);
>   3. **`export-ae`** — сгенерировать **Adobe After Effects ExtendScript (`.jsx` с UTF-8 BOM)** с композицией, маркерами битов, медиа-слоями, `parent`-иерархией, `KeyframeEase` и `shutterAngle = 200`.

---

## 1. Извлечение битов, BPM и покадрового RMS (`analyze-audio`)

```bash
node "<rudex-pc-dir>/scripts/rudex-motion.js" analyze-audio --input "track.mp3" --fps 60 --out "scratch/beats.json"
```

Принимает любой аудио- или видеофайл (`.mp3`, `.wav`, `.mp4`, включая нестандартные AAC-дорожки из Telegram/TikTok через `pan=1c`; `.wav` 16-bit PCM декодируется без `ffmpeg`, для остальных форматов нужен системный `ffmpeg`). Поддерживаются короткие флаги `-i`/`-o`, `--key=value`, а также `--sensitivity`, `--min-interval-ms` и `--audio`. Возвращает JSON: `duration`, `bpm` (`0` на тишине), `beats: [{ time, strength, kind: "drop"|"kick"|"beat" }]` и покадровый `frame_rms` (`0..1`). При передаче `--out`/`-o` полный JSON пишется в файл, а в `stdout` печатается компактная сводка без массива `frame_rms`.

## 2. Экспорт готовых клипов/спрайтов в CapCut Desktop (`export-capcut`)

```bash
node "<rudex-pc-dir>/scripts/rudex-motion.js" export-capcut --spec "scratch/project.json" --name "My Edit"
```

Создаёт черновик в папке CapCut Desktop (`%LOCALAPPDATA%\CapCut\User Data\Projects\com.lveditor.draft` на Windows, `~/Movies/CapCut/...` или App Store sandbox `~/Library/Containers/com.lemon.lvoverseas/Data/Movies/CapCut/...` на macOS, `~/Documents/CapCutDrafts` на Linux; можно переопределить `--drafts-dir`), сохраняет `root_meta_info.json.rudex.orig.bak` (один раз) и `.rudex.bak`, раскладывает перекрывающиеся `texts` и `subtitles` по отдельным непересекающимся `text`-дорожкам и добавляет точки битов (`user_beats` синхронизированы с `audio_start`). Из ключевых кадров `keyframes` экспортируется `scale`. После экспорта CapCut можно тихо открыть через `desktop_windows({ action: "launch", target: "CapCut", background: true })`.

## 3. Экспорт в Adobe After Effects (`export-ae`)

```bash
node "<rudex-pc-dir>/scripts/rudex-motion.js" export-ae --spec "scratch/project.json" --out "scratch/build_edit.jsx" --aep "scratch/edit.aep"
```

Генерирует `.jsx` с UTF-8 BOM (корректная кириллица) в безопасном `try { ... } finally { app.endUndoGroup(); }`, импортом всех существующих слоёв и аудио (`audio_volume` в `project.json` — **линейный множитель `0..4`, по умолчанию `1.0`**, который автоматически переводится в дБ внутри `.jsx` через `20 * log10`; **НЕ передавай отрицательные дБ вроде `-6` — они зажмутся в `0`, тишину!**), `layer.pivot` (`Anchor Point`), `parent`-связями, маркерами битов (до 400), центрированием текста (`CENTER_JUSTIFY`), `KeyframeEase` для `keyframes.scale` и включённым `motionBlur` (`shutterAngle = 200`). При `--out` без суффикса `.jsx` файл `.aep` получает имя `<out>.aep` (без перезаписи скрипта).

### Минимальный формат `project.json` для `export-capcut` / `export-ae`

```json
{
  "name": "My Edit",
  "width": 1080,
  "height": 1920,
  "fps": 60,
  "duration": 10.0,
  "audio_path": "C:/path/track.mp3",
  "layers": [
    { "id": "clip1", "video_path": "C:/path/rendered_scene.mp4", "start": 0, "end": 10.0, "x": 540, "y": 960, "scale": 1.0 }
  ],
  "texts": [
    { "text": "TITLE", "start": 0, "end": 2.0, "y": 240, "font_size": 72, "color": "#FFFFFF" }
  ],
  "subtitles": []
}
```

### Ключевые поля и отличия CapCut / AE

| Поле | Формат и поведение |
| --- | --- |
| `audio_volume` | Линейный множитель **`0..4`** (по умолчанию `1.0`). В AE `.jsx` переводится в дБ автоматически; отрицательные значения вроде `-6` зажимаются в `0` (тишина). |
| `layer.pivot` | `[0..1, 0..1]` — якорь (`Anchor Point`), **только AE**. |
| `layer.keyframes.scale` | `[{ "time": sec, "value": mult }]` — абсолютные секунды и линейный множитель (`1.0 = 100%`). Остальные свойства в `keyframes` молча игнорируются. |
| `opacity` | Диапазон **`0..1`** (в отличие от `desktop_paint`, где `1..100`). |
| 8-значный hex | Формат **`#RRGGBBAA`** (в отличие от `desktop_paint`, где `#AARRGGBB`; AE отбрасывает альфу текста). |
| `font_size` | **CapCut** делит значение на `6`; **AE** использует как есть. |
| `beats` / `generate_bpm_beats` | Даже при пустом `beats: []` генерируются синтетические биты по `bpm`; чтобы отключить их, явно передай `generate_bpm_beats: false`. |
| Несуществующие файлы слоёв / аудио | В **CapCut** экспорт падает с `MISSING_MEDIA_FILE` до создания каталога (для пропуска передай `--allow-missing-media` — пропущенные пути вернутся в `missing_media_skipped`); в **AE** слои пропускаются со счётчиком `skipped_layers`. |
| Доп. поля проекта и слоёв | Проект: `audio_start`, `background`, `auto_beats`, `beat_sensitivity`, `beat_offset`. Слой: `source_start`, `rotation`, `flip_x`, `has_audio`. |
