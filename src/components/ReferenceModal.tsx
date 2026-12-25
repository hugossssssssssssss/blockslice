import { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { resolveAssetUrl } from '../data/assets';

interface ReferenceModalProps {
  open: boolean;
  title: string;
  version: number;
  images: string[];
  notes?: string;
  onClose: () => void;
}

export function ReferenceModal({
  open,
  title,
  version,
  images,
  notes,
  onClose,
}: ReferenceModalProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveIdx(0);
      setZoomed(false);
    }
  }, [open, images.length]);

  if (!open) return null;

  const safeIdx = Math.min(activeIdx, Math.max(images.length - 1, 0));
  const currentImg = images[safeIdx] ? resolveAssetUrl(images[safeIdx], version) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0B0E14]/95 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Referência de ${title}`}
    >
      <div className="safe-pt flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-white">Foto de Referência</h2>
          <p className="truncate text-[11px] text-slate-400">{title}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? 'Reduzir zoom' : 'Ampliar imagem'}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2736] text-slate-200"
          >
            {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar referência"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F2736] text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="sheet-scroll flex flex-1 items-center justify-center p-4">
        {currentImg ? (
          <img
            src={currentImg}
            alt={`Referência ${safeIdx + 1} de ${title}`}
            onClick={() => setZoomed((z) => !z)}
            className={`rounded-xl border border-slate-800 transition-transform ${
              zoomed ? 'w-[180%] max-w-none cursor-zoom-out' : 'max-h-[65dvh] w-auto max-w-full cursor-zoom-in object-contain'
            }`}
          />
        ) : (
          <p className="text-xs text-slate-400">Nenhuma foto de referência anexada.</p>
        )}
      </div>

      <div className="safe-pb border-t border-slate-800/80 bg-[#131822] px-4 py-3">
        {notes && (
          <p className="mb-2.5 text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-sky-400">Nota da reconstrução: </span>
            {notes}
          </p>
        )}

        {images.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {images.map((img, i) => {
              const selected = i === safeIdx;
              return (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  aria-label={`Foto ${i + 1}`}
                  onClick={() => {
                    setActiveIdx(i);
                    setZoomed(false);
                  }}
                  className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                    selected ? 'border-sky-400 ring-2 ring-sky-400/30' : 'border-slate-700 opacity-70'
                  }`}
                >
                  <img
                    src={resolveAssetUrl(img, version)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-0.5 right-1 rounded bg-black/70 px-1 text-[10px] font-bold text-white">
                    {i + 1}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
