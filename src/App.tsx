import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Trash2, Undo2, Download, ZoomIn, ZoomOut, RotateCcw, 
  CheckCircle2, ChevronRight, ChevronLeft, Move
} from 'lucide-react';
import manifestData, { TargetItem } from './data/manifest';

interface Box {
  id: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

const STORAGE_KEY = 'target_tracker_annotations_v1';
const calibers: Record<string, number> = {
  '22LR': 16,
  '9mm': 24,
  '.40 S&W': 28,
  '.45 ACP': 32,
  '5.56': 18,
  '7.62': 26,
};

export default function App() {
  const targets: TargetItem[] = manifestData;
  const [selectedIdx, setSelectedIdx] = useState(0);
  const currentTarget = targets[selectedIdx] || targets[0];

  const [annotations, setAnnotations] = useState<Record<string, Box[]>>(() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      return s ? JSON.parse(s) : {};
    } catch { return {}; }
  });

  const currentBoxes = annotations[currentTarget?.filename] || [];
  const [boxSizePx, setBoxSizePx] = useState(24);
  const [activeCaliber, setActiveCaliber] = useState('9mm');

  // Canvas pan & zoom state
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [startPan, setStartPan] = useState({ x: 0, y: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageObjRef = useRef<HTMLImageElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const handleSelectCaliber = (cal: string) => {
    setActiveCaliber(cal);
    if (calibers[cal]) setBoxSizePx(calibers[cal]);
  };

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(annotations)); } catch {}
  }, [annotations]);

  // Load target image
  useEffect(() => {
    setImageLoaded(false);
    setLoadError(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = currentTarget.imageUrl;
    img.onload = () => {
      imageObjRef.current = img;
      setImageLoaded(true);
      resetView(img.width, img.height);
    };
    img.onerror = () => {
      setLoadError(true);
    };
  }, [currentTarget.imageUrl]);

  const resetView = (imgW?: number, imgH?: number) => {
    const canvas = canvasRef.current;
    const w = imgW || imageObjRef.current?.width || 800;
    const h = imgH || imageObjRef.current?.height || 1000;
    if (!canvas || !canvas.parentElement) return;

    const pw = canvas.parentElement.clientWidth;
    const ph = canvas.parentElement.clientHeight;
    const fitScale = Math.min(pw / w, ph / h, 1.0);
    setScale(fitScale);
    setOffset({
      x: (pw - w * fitScale) / 2,
      y: (ph - h * fitScale) / 2,
    });
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const p = canvas.parentElement;
    if (p && (canvas.width !== p.clientWidth || canvas.height !== p.clientHeight)) {
      canvas.width = p.clientWidth;
      canvas.height = p.clientHeight;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();

    // Dark slate background for viewer window
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.translate(offset.x, offset.y);
    ctx.scale(scale, scale);

    const img = imageObjRef.current;
    if (img && imageLoaded) {
      // Draw target photo
      ctx.drawImage(img, 0, 0);

      // Draw bounding boxes around marked holes
      currentBoxes.forEach((b, idx) => {
        const bx = (b.cx - b.w / 2) * img.width;
        const by = (b.cy - b.h / 2) * img.height;
        const bw = b.w * img.width;
        const bh = b.h * img.height;

        // Bounding box border
        ctx.strokeStyle = '#e89809';
        ctx.lineWidth = Math.max(1.5, 2.0 / scale);
        ctx.strokeRect(bx, by, bw, bh);

        // Center point dot
        ctx.fillStyle = '#FF0000';
        ctx.beginPath();
        ctx.arc(b.cx * img.width, b.cy * img.height, Math.max(2, 3.0 / scale), 0, Math.PI * 2);
        ctx.fill();

        // Label number badge
        ctx.fillStyle = '#e89809';
        ctx.font = `bold ${Math.max(10, Math.min(16, 14 / scale))}px sans-serif`;
        ctx.fillText(`#${idx + 1}`, bx, Math.max(12, by - 4 / scale));
      });
    }

    ctx.restore();
  }, [offset, scale, currentBoxes, imageLoaded]);

  useEffect(() => { draw(); }, [draw]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPanning || panMode) return;
    const canvas = canvasRef.current;
    const img = imageObjRef.current;
    if (!canvas || !img || !imageLoaded) return;

    const rect = canvas.getBoundingClientRect();
    const imgX = (e.clientX - rect.left - offset.x) / scale;
    const imgY = (e.clientY - rect.top - offset.y) / scale;

    if (imgX < 0 || imgX > img.width || imgY < 0 || imgY > img.height) return;

    // Check if clicked inside an existing box (if so, remove it)
    const clickedBoxIdx = currentBoxes.findIndex(b => {
      const bx = (b.cx - b.w / 2) * img.width;
      const by = (b.cy - b.h / 2) * img.height;
      return imgX >= bx && imgX <= bx + b.w * img.width && imgY >= by && imgY <= by + b.h * img.height;
    });

    if (clickedBoxIdx >= 0) {
      setAnnotations(prev => ({
        ...prev,
        [currentTarget.filename]: currentBoxes.filter((_, i) => i !== clickedBoxIdx),
      }));
      return;
    }

    // Add new hole box
    const newBox: Box = {
      id: Math.random().toString(36).substring(2, 9),
      cx: imgX / img.width,
      cy: imgY / img.height,
      w: boxSizePx / img.width,
      h: boxSizePx / img.height,
    };

    setAnnotations(prev => ({
      ...prev,
      [currentTarget.filename]: [...currentBoxes, newBox],
    }));
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
    const newScale = Math.max(0.15, Math.min(10.0, scale * zoomFactor));

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    setOffset({
      x: mouseX - (mouseX - offset.x) * (newScale / scale),
      y: mouseY - (mouseY - offset.y) * (newScale / scale),
    });
    setScale(newScale);
  };

  const handleExportAll = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(annotations, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `target_tracker_labels_${Object.keys(annotations).length}_targets.json`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
  };

  const labeledCount = Object.keys(annotations).filter(k => (annotations[k] || []).length > 0).length;
  const totalHolesCount = Object.values(annotations).reduce((acc, b) => acc + (b ? b.length : 0), 0);

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 font-sans overflow-hidden select-none">
      {/* ─────────────────────────────────────────────────────────────
          ROW 1 (TOP): All controls for pan / tilt / zoom & navigation
      ───────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex items-center space-x-2">
          <span className="font-extrabold text-sm tracking-tight text-white mr-1">TARGET TRACKER</span>
          <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/40 rounded">
            AI LABELER
          </span>

          <div className="h-4 w-px bg-slate-800 mx-2" />

          {/* Pan / Zoom Controls */}
          <div className="flex items-center space-x-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800">
            <button
              onClick={() => setPanMode(!panMode)}
              title={panMode ? 'Exit Pan Mode (Click to Mark)' : 'Pan / Drag Mode'}
              className={`flex items-center space-x-1 px-2 py-1 text-xs font-semibold rounded transition-colors ${
                panMode ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span>Pan Tool</span>
            </button>
            <button
              onClick={() => setScale(Math.min(10.0, scale * 1.25))}
              title="Zoom In"
              className="p-1 text-slate-300 hover:bg-slate-800 hover:text-white rounded"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => setScale(Math.max(0.15, scale * 0.8))}
              title="Zoom Out"
              className="p-1 text-slate-300 hover:bg-slate-800 hover:text-white rounded"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => resetView()}
              title="Reset Zoom to Fit Viewer"
              className="flex items-center space-x-1 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 rounded"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Fit Target</span>
            </button>
            <div className="h-3.5 w-px bg-slate-800 mx-0.5" />
            <button
              onClick={() => currentBoxes.length && setAnnotations(prev => ({ ...prev, [currentTarget.filename]: currentBoxes.slice(0, -1) }))}
              disabled={currentBoxes.length === 0}
              title="Undo Last Mark"
              className="p-1 text-slate-300 hover:text-amber-400 hover:bg-slate-800 disabled:opacity-30 rounded"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => currentBoxes.length && window.confirm('Clear all marks on this target?') && setAnnotations(prev => ({ ...prev, [currentTarget.filename]: [] }))}
              disabled={currentBoxes.length === 0}
              title="Clear All Marks"
              className="p-1 text-slate-300 hover:text-red-400 hover:bg-slate-800 disabled:opacity-30 rounded"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stepper Navigation */}
        <div className="flex items-center space-x-2">
          <span className="text-xs text-slate-400 font-mono">
            Target <span className="text-amber-400 font-bold">{selectedIdx + 1}</span> / {targets.length}:{' '}
            <span className="text-slate-200">{currentTarget.filename}</span>
          </span>
          <button
            onClick={() => setSelectedIdx(prev => Math.max(0, prev - 1))}
            disabled={selectedIdx === 0}
            className="flex items-center space-x-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 text-xs rounded font-medium"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>
          <button
            onClick={() => setSelectedIdx(prev => Math.min(targets.length - 1, prev + 1))}
            disabled={selectedIdx === targets.length - 1}
            className="flex items-center space-x-1 px-2.5 py-1 bg-amber-500 hover:bg-amber-600 disabled:opacity-30 text-slate-950 font-bold text-xs rounded shadow-sm"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          ROW 2 (SUB-TOOLBAR): Caliber Tools (Left) & Export (Right)
      ───────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-1.5 bg-slate-900/90 border-b border-slate-800 shrink-0">
        {/* Caliber Tools */}
        <div className="flex items-center space-x-2">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Caliber Tools:</span>
          {Object.keys(calibers).map(cal => (
            <button
              key={cal}
              onClick={() => handleSelectCaliber(cal)}
              className={`px-2 py-0.5 text-xs font-semibold rounded transition-colors ${
                activeCaliber === cal
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              {cal}
            </button>
          ))}

          <div className="h-3.5 w-px bg-slate-700 mx-1.5" />

          <div className="flex items-center space-x-1.5">
            <span className="text-xs text-slate-400">Box Size:</span>
            <input
              type="range" min="10" max="50" value={boxSizePx}
              onChange={e => setBoxSizePx(Number(e.target.value))}
              className="w-16 accent-amber-500 cursor-pointer"
            />
            <span className="text-xs text-amber-400 font-mono w-7 text-right">{boxSizePx}px</span>
          </div>

          <div className="h-3.5 w-px bg-slate-700 mx-1.5" />

          <span className="text-xs text-slate-400">
            Holes on Target: <span className="text-amber-400 font-bold">{currentBoxes.length}</span>
          </span>
        </div>

        {/* Export Labels Control */}
        <div className="flex items-center space-x-3">
          <div className="text-xs bg-slate-800 px-2.5 py-1 rounded border border-slate-700 flex items-center space-x-2">
            <span className="text-slate-400">Labeled:</span>
            <span className="font-bold text-amber-400">{labeledCount} / {targets.length}</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-400">Total Holes:</span>
            <span className="font-bold text-emerald-400">{totalHolesCount}</span>
          </div>
          <button
            onClick={handleExportAll}
            className="flex items-center space-x-1.5 px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded transition-colors shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Labels Control ({labeledCount})</span>
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          MAIN BODY: List of Files (Left) vs Fixed Viewer Box (Right)
      ───────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden p-3 gap-3">
        {/* LEFT COLUMN: List of Files */}
        <div className="w-72 flex flex-col bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-xl shrink-0">
          <div className="p-3 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
            <h3 className="font-bold text-xs text-slate-200 uppercase tracking-wider">List of Files ({targets.length})</h3>
            <span className="text-[11px] font-mono text-amber-400">{labeledCount} Done</span>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {targets.map((tgt, idx) => {
              const shotCount = (annotations[tgt.filename] || []).length;
              const isSelected = idx === selectedIdx;
              const isDone = shotCount > 0;

              return (
                <div
                  key={tgt.id}
                  onClick={() => setSelectedIdx(idx)}
                  className={`flex items-center space-x-2.5 p-1.5 rounded-lg cursor-pointer transition-all border ${
                    isSelected
                      ? 'bg-amber-500/15 border-amber-500 shadow-md ring-1 ring-amber-500/40'
                      : isDone
                      ? 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-800'
                      : 'bg-slate-950/40 border-slate-800/60 hover:bg-slate-800/50 opacity-80'
                  }`}
                >
                  <div className="w-10 h-12 bg-slate-950 rounded overflow-hidden shrink-0 border border-slate-800 relative flex items-center justify-center">
                    <img
                      src={tgt.thumbnailUrl}
                      alt={tgt.filename}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                    {isDone && (
                      <div className="absolute bottom-0 right-0 bg-emerald-500 text-slate-950 font-bold text-[8px] px-1 rounded-tl">
                        {shotCount}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-200 truncate">
                        #{tgt.index}: {tgt.filename.replace('.jpg', '')}
                      </span>
                      {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {isDone ? `${shotCount} shots marked` : 'Unlabeled'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT / CENTER: Fixed-Size Viewer Window Box */}
        <div className="flex-1 flex items-center justify-center bg-slate-950/60 rounded-xl border border-slate-800/80 p-2 overflow-hidden">
          {/*
              Fixed Viewer Box:
              - Fixed proportion window box (min 800px wide, 3:4 / 2:3 vertical proportion or responsive max)
              - Overflow is strictly hidden so when enlarged, the image extends beyond this box
              - The user only sees what is within this fixed viewer boundary
          */}
          <div className="w-full h-full max-w-[1200px] max-h-[95vh] rounded-xl border-2 border-slate-700/80 bg-slate-950 relative overflow-hidden shadow-2xl flex items-center justify-center">
            {loadError ? (
              <div className="text-center p-6 text-slate-400">
                <p className="font-bold text-red-400 text-sm mb-1">Failed to load target image</p>
                <p className="text-xs text-slate-500 font-mono">{currentTarget.imageUrl}</p>
              </div>
            ) : !imageLoaded ? (
              <div className="flex flex-col items-center justify-center space-y-2 text-slate-400">
                <div className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs">Loading target photo...</span>
              </div>
            ) : null}

            {/* The Canvas fills the fixed viewer box, and all pan/zoom clipping happens right at this border */}
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              onWheel={handleWheel}
              onMouseDown={e => {
                if (e.button === 1 || e.shiftKey || panMode) {
                  setIsPanning(true);
                  setStartPan({ x: e.clientX - offset.x, y: e.clientY - offset.y });
                }
              }}
              onMouseMove={e => {
                if (isPanning) {
                  setOffset({ x: e.clientX - startPan.x, y: e.clientY - startPan.y });
                }
              }}
              onMouseUp={() => setIsPanning(false)}
              className={`w-full h-full block ${panMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
            />

            {/* Subtle Viewport watermark badge */}
            <div className="absolute bottom-2 left-2 pointer-events-none bg-slate-900/80 backdrop-blur px-2.5 py-1 rounded border border-slate-800 text-[10px] text-slate-400">
              Viewer Box • Scroll to zoom • Drag to pan • Click to mark
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
