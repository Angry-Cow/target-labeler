import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Crosshair, Trash2, Undo2, Download, ZoomIn, ZoomOut, RotateCcw, 
  CheckCircle2, ChevronRight, ChevronLeft, Move, HelpCircle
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
    const h = imgH || imageObjRef.current?.height || 1200;
    if (!canvas || !canvas.parentElement) return;
    const pw = canvas.parentElement.clientWidth;
    const ph = canvas.parentElement.clientHeight;
    const fitScale = Math.min((pw - 24) / w, (ph - 24) / h, 1.0);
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
    // Dark canvas background
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(offset.x, offset.y);
    ctx.scale(scale, scale);
    const img = imageObjRef.current;
    if (img && imageLoaded) {
      // Draw target photo
      ctx.drawImage(img, 0, 0);
      // Draw bounding boxes around marked holes
      currentBoxes.forEach((b, idx) => {
        const by = (b.cx - b.w / 2) * img.width;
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
    const newScale = Math.max(0.15, Math.min(8.0, scale * zoomFactor));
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
      {/* Top Application Header */}
      <header className="flex items-center justify-between px-5 py-2.5 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-1.5">
            <span className="font-extrabold text-base tracking-tight text-white">TARGET TRACKER</span>
            <span className="px-2 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/40 rounded">
              AI LABELER
            </span>
          </div>
          <span className="text-slate-600 text-sm">|</span>
          <span className="text-xs text-slate-300">
            Target <span className="text-amber-400 font-bold">{selectedIdx + 1}</span> of {targets.length}:{' '}
            <span className="font-mono text-slate-200">{currentTarget.filename}</span>
          </span>
        </div>
        <div className="flex items-center space-x-3">
          <div className="text-xs bg-slate-800/90 px-3 py-1.5 rounded-lg border border-slate-700 flex items-center space-x-2">
            <span className="text-slate-400">Marked Targets:</span>
            <span className="font-bold text-amber-400">{labeledCount} / {targets.length}</span>
            <span className="text-slate-600 mx-1.5">|</span>
            <span className="text-slate-400">Total Holes:</span>
            <span className="font-bold text-emerald-400">{totalHolesCount}</span>
          </div>
          <button
            onClick={handleExportAll}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-lg transition-colors shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Labels ({labeledCount})</span>
          </button>
        </div>
      </header>
      {/* Main Screen Split: Vertical Target Workstation (Left) vs Target Gallery (Right) */}
      <div className="flex flex-1 overflow-hidden p-3 gap-3">
        {/* LEFT WORKSTATION: Vertical Rectangular Viewing Window & Control Strip */}
        <div className="flex-1 flex flex-col bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-2xl relative">
          {/* Top Control Bar inside Workstation */}
          <div className="flex items-center justify-between px-4 py-2 bg-slate-900/95 border-b border-slate-800 shrink-0 z-10">
            {/* Caliber Box Presets */}
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-1">Caliber:</span>
              {Object.keys(calibers).map(cal => (
                <button
                  key={cal}
                  onClick={() => handleSelectCaliber(cal)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    activeCaliber === cal
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {cal}
                </button>
              ))}

              <div className="h-4 w-px bg-slate-700 mx-1.5" />

              <div className="flex items-center space-x-1.5">
                <span className="text-xs text-slate-400">Size:</span>
                <input
                  type="range" min="10" max="50" value={boxSizePx}
                  onChange={e => setBoxSizePx(Number(e.target.value))}
                  className="w-16 accent-amber-500 cursor-pointer"
                />
                <span className="text-xs text-amber-400 font-mono w-7 text-right">{boxSizePx}px</span>
              </div>
            </div>

            {/* Viewport Zoom & Action Controls */}
            <div className="flex items-center space-x-1.5">
              <button
                onClick={() => setPanMode(!panMode)}
                title={panMode ? 'Exit Pan Mode' : 'Enter Pan/Drag Mode'}
                className={`p-1.5 rounded transition-colors ${
                  panMode ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Move className="w-4 h-4" />
              </button>
              <button
                onClick={() => setScale(Math.min(8.0, scale * 1.25))}
                title="Zoom In (+)"
                className="p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white rounded"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={() => setScale(Math.max(0.15, scale * 0.8))}
                title="Zoom Out (-)"
                className="p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white rounded"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                onClick={() => resetView()}
                title="Fit Entire Target in View"
                className="p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white rounded"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-700 mx-1" />

              <button
                onClick={() => currentBoxes.length && setAnnotations(prev => ({ ...prev, [currentTarget.filename]: currentBoxes.slice(0, -1) }))}
                disabled={currentBoxes.length === 0}
                title="Undo Last Mark"
                className="p-1.5 text-slate-300 hover:text-amber-400 hover:bg-slate-800 disabled:opacity-30 rounded"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => currentBoxes.length && window.confirm(`Clear all ${currentBoxes.length} holes on this target?`) && setAnnotations(prev => ({ ...prev, [currentTarget.filename]: [] }))}
                disabled={currentBoxes.length === 0}
                title="Clear All Marks"
                className="p-1.5 text-slate-300 hover:text-red-400 hover:bg-slate-800 disabled:opacity-30 rounded"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Central Vertical Target Canvas Frame */}
          <div className="flex-1 relative flex items-center justify-center p-2 overflow-hidden bg-slate-950">
            {loadError ? (
              <div className="text-center p-6 text-slate-400">
                <p className="font-bold text-red-400 text-sm mb-1">Failed to load target image</p>
                <p className="text-xs text-slate-500 font-mono">{currentTarget.imageUrl}</p>
              </div>
            ) : !imageLoaded ? (
              <div className="flex flex-col items-center justify-center space-x-2 text-slate-400">
                <div className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs">Loading target photo...</span>
              </div>
            ) : null}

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
          </div>

          {/* Bottom Target Status & Stepper Bar */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-t border-slate-800 text-xs text-slate-400 shrink-0">
            <div className="flex items-center space-x-3">
              <span className="font-semibold text-slate-200">
                Holes on Target: <span className="text-amber-400 font-bold">{currentBoxes.length}</span>
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-slate-400">
                Click center of hole to mark. Click box to remove. Scroll wheel zooms. Shift+Drag pans.
              </span>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={() => setSelectedIdx(prev => Math.max(0, prev - 1))}
                disabled={selectedIdx === 0}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 rounded-md font-medium transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev Target</span>
              </button>
              <button
                onClick={() => setSelectedIdx(prev => Math.min(targets.length - 1, prev + 1))}
                disabled={selectedIdx === targets.length - 1}
                className="flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-30 text-slate-950 font-bold rounded-md transition-colors shadow-sm"
              >
                <span>Next Target</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT GALLERY: Compact Target List with Thumbnails & Counts */}
        <div className="w-80 flex flex-col bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-2xl shrink-0">
          <div className="p-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
            <div>
              <h3 className="font-bold text-xs text-slate-200 uppercase tracking-wider">Target Gallery</h3>
              <p className="text-[11px] text-slate-400">{targets.length} Training Targets</p>
            </div>
            <span className="text-xs font-mono bg-slate-800 px-2 py-0.5 rounded text-amber-400 border border-slate-700">
              {labeledCount} / {targets.length} Done
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {targets.map((tgt, idx) => {
              const shotCount = (annotations[tgt.filename] || []).length;
              const isSelected = idx === selectedIdx;
              const isDone = shotCount > 0;

              return (
                <div
                  key={tgt.id}
                  onClick={() => setSelectedIdx(idx)}
                  className={`flex items-center space-x-3 p-2 rounded-lg cursor-pointer transition-all border ${
                    isSelected
                      ? 'bg-amber-500/10 border-amber-500 shadow-md ring-1 ring-amber-500/50'
                      : isDone
                      ? 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-800'
                      : 'bg-slate-950/40 border-slate-800/60 hover:bg-slate-800/50 opacity-80'
                  }`}
                >
                  {/* Thumbnail Image */}
                  <div className="w-12 h-14 bg-slate-950 rounded overflow-hidden shrink-0 border border-slate-800 relative flex items-center justify-center">
                    <img
                      src={tgt.thumbnailUrl}
                      alt={tgt.filename}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                    {isDone && (
                      <div className="absolute bottom-0 right-0 bg-emerald-500 text-slate-950 font-bold text-[9px] px-1 rounded-tl">
                        {shotCount}
                      </div>
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-200 truncate">
                        #{tgt.index}: {tgt.filename.replace('.jpg', '')}
                      </span>
                      {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isDone ? `${shotCount} shots marked` : 'Unlabeled'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
         </div>
      </div>
    </div>
  );
}
