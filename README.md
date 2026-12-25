# Target Tracker - AI Training & Labeling App

An interactive, zero-latency target labeling web application designed for creating ground truth ballistic bullet hole annotations for training on-device YOLO models.

## Features
- **Interactive High-Resolution Canvas:** Full pan and zoom (scroll wheel / shift+drag) across all 120 targets.
- **Click-to-Place Bounding Boxes:** Direct click on any bullet hole centers a calibrated caliber bounding box.
- **Caliber Presets:** One-click presets for 9mm, .40 S&W, .45 ACP, .22LR, 5.56, and 7.62 with custom slider adjustment.
- **Click-to-Delete & Undo:** Click on an existing box to remove it, or use the Undo button.
- **Live LocalStorage Persistence:** Automatically saves your work as you go.
- **One-Click JSON/YOLO Export:** Exports complete annotations ready for YOLO training.
- **Integrated Target Gallery:** Complete thumbnail strip of all 120 target photos with status badges.

## Quickstart in Bolt by Bolt / Vite
```bash
npm install
npm run dev
```
