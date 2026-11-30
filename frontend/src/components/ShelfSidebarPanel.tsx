import { useEffect, useState } from "react";
import {
  ArrowRightLeft,
  BookOpen,
  CheckSquare,
  Clock,
  Loader2,
  Trash2,
} from "lucide-react";
import type { Bookcase, Shelf, ShelfBook, ShelfScanSummary } from "../types/library";

interface ShelfSidebarPanelProps {
  bookcases: Bookcase[];
  allShelves: { bookcase: Bookcase; shelf: Shelf }[];
  selectedShelfId: number | null;
  currentShelf: Shelf | null;
  recentScans: ShelfScanSummary[];
  shelfBooks: ShelfBook[];
  loadingShelfDetails: boolean;
  onOpenScan: (scanId: number) => void;
  onDeleteScan: (scanId: number) => void;
  onMoveScan: (scanId: number, targetShelfId: number) => Promise<void>;
  onBulkMoveBooks: (bookIds: number[], targetShelfId: number | null) => Promise<void>;
  onBulkDeleteBooks: (bookIds: number[]) => Promise<void>;
}

export function ShelfSidebarPanel({
  bookcases,
  allShelves,
  selectedShelfId,
  currentShelf,
  recentScans,
  shelfBooks,
  loadingShelfDetails,
  onOpenScan,
  onDeleteScan,
  onMoveScan,
  onBulkMoveBooks,
  onBulkDeleteBooks,
}: ShelfSidebarPanelProps) {
  const [movingScanId, setMovingScanId] = useState<number | null>(null);
  const [moveScanTargetShelfId, setMoveScanTargetShelfId] = useState<number | null>(null);
  const [movingScanBusy, setMovingScanBusy] = useState(false);

  const [selectBooksMode, setSelectBooksMode] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState<Set<number>>(new Set());
  const [bulkTargetShelfId, setBulkTargetShelfId] = useState<string>("");
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    setSelectedBookIds(new Set());
    setSelectBooksMode(false);
    setMovingScanId(null);
  }, [selectedShelfId]);

  const toggleShelfBookSelection = (bookId: number) => {
    setSelectedBookIds((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) next.delete(bookId);
      else next.add(bookId);
      return next;
    });
  };

  const handleMoveScanClick = async (scanId: number) => {
    if (!moveScanTargetShelfId || moveScanTargetShelfId === selectedShelfId) return;
    setMovingScanBusy(true);
    try {
      await onMoveScan(scanId, moveScanTargetShelfId);
      setMovingScanId(null);
    } finally {
      setMovingScanBusy(false);
    }
  };

  const handleBulkMoveClick = async () => {
    if (selectedBookIds.size === 0 || !bulkTargetShelfId) return;
    const targetId = bulkTargetShelfId === "__unplaced__" ? null : Number(bulkTargetShelfId);
    setBulkBusy(true);
    try {
      await onBulkMoveBooks(Array.from(selectedBookIds), targetId);
      setSelectedBookIds(new Set());
      setSelectBooksMode(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDeleteClick = async () => {
    if (selectedBookIds.size === 0) return;
    if (
      !window.confirm(
        `¿Eliminar los ${selectedBookIds.size} libros seleccionados de tu biblioteca?`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      await onBulkDeleteBooks(Array.from(selectedBookIds));
      setSelectedBookIds(new Set());
      setSelectBooksMode(false);
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="lg:col-span-5 space-y-5">
      {/* Recent scans */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-800" />
            <span>Escaneos recientes de {currentShelf?.label}</span>
          </h3>
          {loadingShelfDetails && <Loader2 className="h-4 w-4 animate-spin text-stone-400" />}
        </div>

        {recentScans.length === 0 ? (
          <p className="text-xs text-stone-500">
            Todavía no hay escaneos guardados para esta balda.
          </p>
        ) : (
          <div className="space-y-2.5">
            {recentScans.map((sc) => {
              const isMovingThis = movingScanId === sc.id;
              return (
                <div
                  key={sc.id}
                  className="rounded-xl border border-stone-200 p-2.5 hover:border-amber-700/40 transition-colors space-y-2"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={sc.image_url}
                      alt={`Escaneo ${sc.id}`}
                      className="h-12 w-16 shrink-0 rounded-lg object-cover border border-stone-200 bg-stone-100"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-stone-800">
                          {sc.candidate_count} {sc.candidate_count === 1 ? "libro" : "libros"}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            sc.status === "confirmed"
                              ? "bg-emerald-100 text-emerald-800"
                              : sc.status === "error"
                                ? "bg-red-100 text-red-700"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {sc.status === "confirmed"
                            ? "Confirmado"
                            : sc.status === "error"
                              ? "Error"
                              : "Pendiente"}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 truncate">
                        {sc.ai_provider} · {new Date(sc.created_at).toLocaleString("es-ES")}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenScan(sc.id)}
                        className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-amber-100 hover:text-amber-900 cursor-pointer"
                      >
                        Revisar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isMovingThis) {
                            setMovingScanId(null);
                          } else {
                            setMovingScanId(sc.id);
                            const other = allShelves.find((x) => x.shelf.id !== selectedShelfId);
                            setMoveScanTargetShelfId(other?.shelf.id ?? selectedShelfId);
                          }
                        }}
                        title="Mover este escaneo y sus libros a otra balda"
                        className={`rounded-lg p-1.5 cursor-pointer ${
                          isMovingThis
                            ? "bg-amber-100 text-amber-900"
                            : "text-stone-400 hover:bg-stone-100 hover:text-amber-900"
                        }`}
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteScan(sc.id)}
                        title="Eliminar escaneo"
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isMovingThis && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
                      <select
                        value={moveScanTargetShelfId ?? ""}
                        onChange={(e) => setMoveScanTargetShelfId(Number(e.target.value))}
                        className="flex-1 min-w-36 rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs"
                      >
                        {bookcases.map((bc) => (
                          <optgroup key={bc.id} label={bc.name}>
                            {bc.shelves.map((s) => (
                              <option key={s.id} value={s.id} disabled={s.id === selectedShelfId}>
                                {bc.name} · {s.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={
                          movingScanBusy ||
                          !moveScanTargetShelfId ||
                          moveScanTargetShelfId === selectedShelfId
                        }
                        onClick={() => void handleMoveScanClick(sc.id)}
                        className="rounded-lg bg-amber-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
                      >
                        {movingScanBusy ? "Moviendo..." : "Mover"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Current books placed in this shelf */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-amber-800" />
            <span>
              Libros en {currentShelf?.label} ({shelfBooks.length})
            </span>
          </h3>
          {shelfBooks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectBooksMode((v) => !v);
                setSelectedBookIds(new Set());
                if (!bulkTargetShelfId) {
                  const other = allShelves.find((x) => x.shelf.id !== selectedShelfId);
                  if (other) setBulkTargetShelfId(String(other.shelf.id));
                }
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                selectBooksMode
                  ? "border-amber-800 bg-amber-50 text-amber-950"
                  : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>{selectBooksMode ? "Salir" : "Mover varios"}</span>
            </button>
          )}
        </div>

        {selectBooksMode && shelfBooks.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-950">
                {selectedBookIds.size} seleccionados
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedBookIds(new Set(shelfBooks.map((b) => b.book_id)))}
                  className="text-amber-900 hover:underline cursor-pointer"
                >
                  Todos
                </button>
                <span className="text-stone-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedBookIds(new Set())}
                  className="text-stone-600 hover:underline cursor-pointer"
                >
                  Ninguno
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkTargetShelfId}
                onChange={(e) => setBulkTargetShelfId(e.target.value)}
                className="flex-1 min-w-36 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="">Elegir balda destino...</option>
                {bookcases.map((bc) => (
                  <optgroup key={bc.id} label={bc.name}>
                    {bc.shelves.map((s) => (
                      <option key={s.id} value={String(s.id)} disabled={s.id === selectedShelfId}>
                        {bc.name} · {s.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="__unplaced__">Dejar sin ubicar</option>
              </select>
              <button
                type="button"
                disabled={bulkBusy || selectedBookIds.size === 0 || !bulkTargetShelfId}
                onClick={() => void handleBulkMoveClick()}
                className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
              >
                Mover
              </button>
              <button
                type="button"
                disabled={bulkBusy || selectedBookIds.size === 0}
                onClick={() => void handleBulkDeleteClick()}
                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        )}

        {shelfBooks.length === 0 ? (
          <p className="text-xs text-stone-500">Esta balda aún no tiene libros confirmados.</p>
        ) : (
          <ol className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
            {shelfBooks.map((b, idx) => {
              const isChecked = selectedBookIds.has(b.book_id);
              return (
                <li
                  key={b.placement_id}
                  onClick={() => {
                    if (selectBooksMode) toggleShelfBookSelection(b.book_id);
                  }}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                    selectBooksMode ? "cursor-pointer" : ""
                  } ${isChecked ? "bg-amber-100/70 border border-amber-300" : "bg-stone-50"}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {selectBooksMode && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleShelfBookSelection(b.book_id)}
                        onClick={(e) => e.stopPropagation()}
                        className="h-3.5 w-3.5 accent-amber-800 shrink-0"
                      />
                    )}
                    <div className="min-w-0 truncate">
                      <span className="font-mono text-stone-400 mr-2">{idx + 1}.</span>
                      <span className="font-medium text-stone-800">{b.title}</span>
                      {b.authors.length > 0 && (
                        <span className="text-stone-500"> — {b.authors.join(", ")}</span>
                      )}
                    </div>
                  </div>
                  {b.reading_status === "unread" && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                      Pendiente
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
