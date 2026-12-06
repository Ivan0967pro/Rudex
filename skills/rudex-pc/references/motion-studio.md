# Rudex Media & Project Bridges — Audio Beats, CapCut Desktop & After Effects (.jsx)

> [!IMPORTANT]
> Это **строго опциональная CLI-утилита** (`<rudex-pc-dir>/scripts/rudex-motion.js`, zero npm deps, использует системный `ffmpeg`/`ffprobe`).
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

Принимает любой аудио- или видеофайл (`.mp3`, `.wav`, `.mp4`, включая нестандартные AAC-дорожки из Telegram/TikTok через `pan=1c`; `.wav` 16-bit PCM декодируется без `ffmpeg`, для остальных форматов нужен системный `ffmpeg`). Возвращает JSON: `duration`, `bpm`, `beats: [{ time, strength, kind: "drop"|"kick"|"beat" }]` и покадровый `frame_rms` (`0..1`).

## 2. Экспорт готовых клипов/спрайтов в CapCut Desktop (`export-capcut`)

```bash
node "<rudex-pc-dir>/scripts/rudex-motion.js" export-capcut --spec "scratch/project.json" --name "My Edit"
```

Создаёт черновик в папке CapCut Desktop (`%LOCALAPPDATA%\CapCut\User Data\Projects\com.lveditor.draft` на Windows, `~/Movies/CapCut/...` на macOS; можно переопределить `--drafts-dir`), делает бэкап `root_meta_info.json.rudex.bak`, добавляет дорожки видео/фото/аудио/текста и точки битов. После экспорта CapCut можно тихо открыть через `desktop_windows({ action: "launch", target: "CapCut", background: true })`.

## 3. Экспорт в Adobe After Effects (`export-ae`)

```bash
node "<rudex-pc-dir>/scripts/rudex-motion.js" export-ae --spec "scratch/project.json" --out "scratch/build_edit.jsx" --aep "scratch/edit.aep"
```

Генерирует `.jsx` с UTF-8 BOM (корректная кириллица), импортом всех слоёв и аудио, `Anchor Point`, `parent`-связями, маркерами битов, `KeyframeEase` и включённым `motionBlur` (`shutterAngle = 200`).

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
