import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Trash2, Undo2, Download, ZoomIn, ZoomOut, RotateCcw, CheckCircle2, ChevronRight, ChevronLeft } from 'lucide-react';
import manifestData from './data/manifest';

interface Box { id: string; cx: number; cy: number; w: number; h: number; }
const STORAGE_KEY = 'target_tracker_annotations_v1';
const calibers: Record<string, number> = { '22LR': 16, '9mm': 24, '.40': 28, '.45': 32, '5.56': 18, '7.62': 26 };

export default function App() {
  const targets = manifestData;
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
  const [startPan, setStartPan] = useState({ x: 0, y: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageObjRef = useRef<HTMLImageElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(annotations)); } catch {}
  }, [annotations]);

  useEffect(() => {
    setImageLoaded(false);
    const img = new Image();
    img.src = `/targets/${currentTarget.filename}`;
    img.onload = () => {
      imageObjRef.current = img;
      setImageLoaded(true);
      resetView(img.width, img.height);
    };
  }, [currentTarget.filename]);

  const resetView = (imgW?: number, imgH?: number) => {
    const canvas = canvasRef.current;
    const w = imgW || imageObjRef.current?.width || 800;
    const h = imgH || imageObjRef.current?.height || 1000;
    if (!canvas || !canvas.parentElement) return;
    const pw = canvas.parentElement.clientWidth;
    const ph = canvas.parentElement.clientHeight;
    const fitScale = Math.min((pw - 40) / w, (ph - 40) / h, 1.0);
    setScale(fitScale);
    setOffset({ x: (pw - w * fitScale) / 2, y: (ph - h * fitScale) / 2 });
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
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(offset.x, offset.y);
    ctx.scale(scale, scale);

    const img = imageObjRef.current;
    if (img && imageLoaded) {
      ctx.drawImage(img, 0, 0);
      currentBoxes.forEach((b, idx) => {
        const bx = (b.cx - b.w / 2) * img.width;
        const by = (b.cy - b.h / 2) * img.height;
        ctx.strokeStyle = '#e89809';
        ctx.lineWidth = 2 / scale;
        ctx.strokeRect(bx, by, b.w * img.width, b.h * img.height);

        ctx.fillStyle = '#FF0000';
        ctx.beginPath();
        ctx.arc(b.cx * img.width, b.cy * img.height, 2 / scale, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e89809';
        ctx.font = `bold ${Math.max(10, Math.min(14, 14 / scale))}px sans-serif`;
        ctx.fillText(`#${idx + 1}`, bx, Math.max(12, by - 4 / scale));
      });
    }
    ctx.restore();
  }, [offset, scale, currentBoxes, imageLoaded]);

  useEffect(() => { draw(); }, [draw]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPanning) return;
    const canvas = canvasRef.current;
    const img = imageObjRef.current;
    if (!canvas || !img || !imageLoaded) return;
    const rect = canvas.getBoundingClientRect();
    const imgX = (e.clientX - rect.left - offset.x) / scale;
    const imgY = (e.clientY - rect.top - offset.y) / scale;
    if (imgX < 0 || imgX > img.width || imgY < 0 || imgY > img.height) return;

    const clickedBoxIdx = currentBoxes.findIndex(b => {
      const bx = (b.cx - b.w / 2) * img.width;
      const by = (b.cy - b.h / 2) * img.height;
      return imgX >= bx && imgX <= bx + b.w * img.width && imgY >= by && imgY <= by + b.h * img.height;
    });

    if (clickedBoxIdx >= 0) {
      setAnnotations(prev => ({ ...prev, [currentTarget.filename]: currentBoxes.filter((_, i) => i !== clickedBoxIdx) }));
      return;
    }

    const newBox: Box = {
      id: Math.random().toString(36).substring(2, 9),
      cx: imgX / img.width,
      cy: imgY / img.height,
      w: boxSizePx / img.width,
      h: boxSizePx / img.height,
    };
    setAnnotations(prev => ({ ...prev, [currentTarget.filename]: [...currentBoxes, newBox] }));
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
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 font-sans">
      <header className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex items-center space-x-3">
          <span className="font-extrabold text-base tracking-tight text-white">TARGET TRACKER</span>
          <span className="px-2 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/40 rounded">AI LABELER</span>
          <span className="text-slate-500 text-sm">|</span>
          <span className="text-xs text-slate-400">Target <span className="text-amber-400 font-bold">{selectedIdx + 1}</span> of {targets.length}: {currentTarget.filename}</span>
        </div>
        <div className="flex items-center space-x-3">
          <div className="text-xs bg-slate-800 px-3 py-1 rounded border border-slate-700">
            <span className="text-slate-400">Labeled: </span><span className="font-bold text-amber-400">{labeledCount}/{targets.length}</span>
            <span className="text-slate-600 mx-2">|</span>
            <span className="text-slate-400">Shots: </span><span className="font-bold text-emerald-400">{totalHolesCount}</span>
          </div>
          <button onClick={handleExportAll} className="flex items-center space-x-1.5 px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded">
            <Download className="w-3.5 h-3.5" /><span>Export Labels</span>
          </button>
        </div>
      </header>
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 flex flex-col relative bg-slate-950 border-r border-slate-800">
          <div className="absolute top-3 left-3 z-10 flex items-center space-x-2 bg-slate-900/90 backdrop-blur px-3 py-1.5 rounded-lg border border-slate-800 shadow-xl">
            <span className="text-xs font-bold text-slate-400">Caliber:</span>
            {Object.keys(calibers).map(cal => (
              <button key={cal} onClick={() => { setActiveCaliber(cal); setBoxSizePx(calibers[cal]); }} className={`px-2 py-0.5 text-xs font-semibold rounded ${activeCaliber === cal ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>{cal}</button>
            ))}
            <input type="range" min="12" max="48" value={boxSizePx} onChange={e => setBoxSizePx(Number(e.target.value))} className="w-16 accent-amber-500 ml-1" />
            <span className="text-xs text-amber-400 font-mono w-6 text-right">{boxSizePx}px</span>
          </div>
          <div className="absolute top-3 right-3 z-10 flex items-center space-x-1.5 bg-slate-900/90 backdrop-blur p-1 rounded-lg border border-slate-800 shadow-xl">
            <button onClick={() => setScale(Math.min(6.0, scale * 1.25))} className="p-1.5 text-slate-300 hover:bg-slate-800 rounded"><ZoomIn className="w-4 h-4" /></button>
            <button onClick={() => setScale(Math.max(0.2, scale * 0.8))} className="p-1.5 text-slate-300 hover:bg-slate-800 rounded"><ZoomOut className="w-4 h-4" /></button>
            <button onClick={() => resetView()} className="p-1.5 text-slate-300 hover:bg-slate-800 rounded"><RotateCcw className="w-4 h-4" /></button>
            <button onClick={() => currentBoxes.length && setAnnotations(prev => ({ ...prev, [currentTarget.filename]: currentBoxes.slice(0, -1) }))} disabled={currentBoxes.length === 0} className="p-1.5 text-slate-300 hover:text-amber-400 rounded"><Undo2 className="w-4 h-4" /></button>
            <button onClick={() => currentBoxes.length && window.confirm('Clear all?') && setAnnotations(prev => ({ ...prev, [currentTarget.filename]: [] }))} disabled={currentBoxes.length === 0} className="p-1.5 text-slate-300 hover:text-red-400 rounded"><Trash2 className="w-4 h-4" /></button>
          </div>
          <div className="flex-1 w-full h-full cursor-crosshair overflow-hidden">
            <canvas ref={canvasRef} onClick={handleCanvasClick} onWheel={e => { e.preventDefault(); setScale(Math.max(0.2, Math.min(6.0, scale * (e.deltaY < 0 ? 1.15 : 0.85)))); }} onMouseDown={e => { if (e.button === 1 || e.shiftKey) { setIsPanning(true); setStartPan({ x: e.clientX - offset.x, y: e.clientY - offset.y }); }}} onMouseMove={e => isPanning && setOffset({ x: e.clientX - startPan.x, y: e.clientY - startPan.y })} onMouseUp={() => setIsPanning(false)} className="w-full h-full block" />
          </div>
          <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-t border-slate-800 text-xs text-slate-400 shrink-0">
            <div><span className="font-semibold text-slate-200">Shots on Target: </span><span className="text-amber-400 font-bold">{currentBoxes.length}</span><span className="mx-2">•</span><span>Click hole to add. Click box to remove. Shift+Drag or Scroll to pan/zoom.</span></div>
            <div className="flex items-center space-x-2">
              <button onClick={() => setSelectedIdx(prev => Math.max(0, prev - 1))} disabled={selectedIdx === 0} className="flex items-center space-x-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded"><ChevronLeft className="w-3.5 h-3.5" /><span>Prev</span></button>
              <button onClick={() => setSelectedIdx(prev => Math.min(targets.length - 1, prev + 1))} disabled={selectedIdx === targets.length - 1} className="flex items-center space-x-1 px-2.5 py-1 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-slate-950 font-bold rounded"><span>Next</span><ChevronRight className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        </div>
        <div className="w-72 flex flex-col bg-slate-900 shrink-0">
          <div className="p-3 border-b border-slate-800 flex items-center justify-between">
            <h3 className="font-bold text-xs text-slate-200">Target Gallery (120)</h3>
            <span className="text-xs font-mono text-amber-400">{labeledCount}/{targets.length} Done</span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {targets.map((tgt, idx) => {
              const count = (annotations[tgt.filename] || []).length;
              return (
                <div key={tgt.id} onClick={() => setSelectedIdx(idx)} className={`flex items-center space-x-2.5 p-1.5 rounded cursor-pointer border ${idx === selectedIdx ? 'bg-amber-500/10 border-amber-500' : count > 0 ? 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-800' : 'bg-slate-950/40 border-slate-800/60 hover:bg-slate-800/50 opacity-80'}`}>
                  <div className="w-12 h-12 bg-slate-950 rounded overflow-hidden shrink-0 border border-slate-800 relative">
                    <img src={`/thumbnails/${tgt.filename}`} alt={tgt.filename} className="w-full h-full object-cover" loading="lazy" />
                    {count > 0 && <div className="absolute bottom-0 right-0 bg-emerald-500 text-slate-950 font-bold text-[9px] px-1 rounded-tl">{count}</div>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-200 truncate">#{tgt.index}: {tgt.filename.replace('.jpg', '')}</span>
                      {count > 0 && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">{count > 0 ? `${count} shots` : 'Unlabeled'}</p>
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
