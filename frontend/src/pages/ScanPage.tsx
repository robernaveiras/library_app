import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ImageUp,
  Loader2,
  Sparkles,
} from "lucide-react";
import { api } from "../api/client";
import { AIModelSelector } from "../components/AIModelSelector";
import { ScanReviewView } from "../components/ScanReviewView";
import { ShelfSidebarPanel } from "../components/ShelfSidebarPanel";
import { useTasks } from "../context/TaskContext";
import type {
  AISelection,
  Bookcase,
  ConfigStatus,
  ConfirmScanBookItem,
  Shelf,
  ShelfBook,
  ShelfScanSummary,
} from "../types/library";

interface ScanPageProps {
  bookcases: Bookcase[];
  configStatus: ConfigStatus | null;
  aiSelection: AISelection;
  onAiSelectionChange: (next: AISelection) => void;
  initialShelfId: number | null;
  onBookcasesChanged: () => Promise<void>;
  onGoToBookcases: () => void;
}

export function ScanPage({
  bookcases,
  configStatus,
  aiSelection,
  onAiSelectionChange,
  initialShelfId,
  onBookcasesChanged,
  onGoToBookcases,
}: ScanPageProps) {
  // Find initial bookcase + shelf
  const allShelves = useMemo(
    () =>
      bookcases.flatMap((bc) =>
        bc.shelves.map((shelf) => ({ bookcase: bc, shelf }))
      ),
    [bookcases]
  );

  const [selectedShelfId, setSelectedShelfId] = useState<number | null>(() => {
    if (initialShelfId && allShelves.some((x) => x.shelf.id === initialShelfId)) {
      return initialShelfId;
    }
    return allShelves[0]?.shelf.id ?? null;
  });
  const appliedInitialShelfRef = useRef<number | null>(
    initialShelfId && allShelves.some((x) => x.shelf.id === initialShelfId) ? initialShelfId : null
  );

  // Sync URL initialShelfId only once per distinct initialShelfId value (never snap back on manual changes)
  useEffect(() => {
    if (
      initialShelfId != null &&
      appliedInitialShelfRef.current !== initialShelfId &&
      allShelves.some((x) => x.shelf.id === initialShelfId)
    ) {
      appliedInitialShelfRef.current = initialShelfId;
      setSelectedShelfId(initialShelfId);
    }
  }, [initialShelfId, allShelves]);

  // Fallback only when no valid shelf is currently selected
  useEffect(() => {
    if (
      selectedShelfId === null ||
      !allShelves.some((x) => x.shelf.id === selectedShelfId)
    ) {
      setSelectedShelfId(allShelves[0]?.shelf.id ?? null);
    }
  }, [allShelves, selectedShelfId]);

  const selectedPair = useMemo(
    () => allShelves.find((x) => x.shelf.id === selectedShelfId) ?? null,
    [allShelves, selectedShelfId]
  );

  const {
    dataVersion,
    isTaskRunning,
    pendingScan: activeScan,
    setPendingScan: setActiveScan,
    runTask,
  } = useTasks();

  // Selected image file & preview
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const analyzing = isTaskRunning("scan:");

  // History & current books on selected shelf
  const [recentScans, setRecentScans] = useState<ShelfScanSummary[]>([]);
  const [shelfBooks, setShelfBooks] = useState<ShelfBook[]>([]);
  const [loadingShelfDetails, setLoadingShelfDetails] = useState(false);

  // If a pending scan exists for another shelf, sync selectedShelfId so review view matches
  useEffect(() => {
    if (activeScan && activeScan.shelf_id !== selectedShelfId) {
      setSelectedShelfId(activeScan.shelf_id);
    }
  }, [activeScan, selectedShelfId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const loadShelfDetails = useCallback(async (shelfId: number) => {
    setLoadingShelfDetails(true);
    try {
      const [scansData, booksData] = await Promise.all([
        api.listShelfScans(shelfId),
        api.listShelfBooks(shelfId),
      ]);
      setRecentScans(scansData);
      setShelfBooks(booksData);
    } catch {
      // keep previous state on transient error
    } finally {
      setLoadingShelfDetails(false);
    }
  }, []);

  useEffect(() => {
    if (selectedShelfId != null) {
      void loadShelfDetails(selectedShelfId);
    } else {
      setRecentScans([]);
      setShelfBooks([]);
    }
  }, [selectedShelfId, loadShelfDetails, dataVersion]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setError(null);
    setSuccessBanner(null);
  };

  const handleAnalyze = async () => {
    if (!selectedShelfId || !selectedFile) return;
    const shelfId = selectedShelfId;
    const fileToSend = selectedFile;
    const shelfName = selectedPair?.shelf.label ?? `Balda ${shelfId}`;
    const modelName = aiSelection.model || aiSelection.provider;

    setError(null);
    setSuccessBanner(null);
    setSelectedFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    const scan = await runTask({
      key: `scan:${shelfId}`,
      label: `Escaneando ${shelfName} con ${modelName}...`,
      tab: "scan",
      run: () =>
        api.uploadShelfScan(shelfId, fileToSend, aiSelection.provider, aiSelection.model),
      formatSuccess: (res) =>
        `Escaneo de ${shelfName} listo (${res.candidates.length} libros detectados).`,
      onSuccess: (res) => {
        setActiveScan(res);
      },
    });
    if (!scan) {
      setError("El escaneo falló. Revisa el aviso superior para ver el detalle.");
    }
  };

  const handleOpenScan = async (scanId: number) => {
    setError(null);
    try {
      const scan = await api.getScan(scanId);
      setActiveScan(scan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo abrir el escaneo.");
    }
  };

  const handleDeleteScan = async (scanId: number) => {
    if (!window.confirm("¿Eliminar este escaneo y su foto?")) return;
    try {
      await api.deleteScan(scanId);
      if (selectedShelfId != null) {
        await loadShelfDetails(selectedShelfId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el escaneo.");
    }
  };

  const handleConfirmScan = async (
    replaceExisting: boolean,
    books: ConfirmScanBookItem[],
    targetShelfId: number
  ) => {
    if (!activeScan) return;
    const res = await api.confirmScan(activeScan.id, replaceExisting, books, targetShelfId);
    setActiveScan(null);
    setSelectedShelfId(res.shelf_id);
    const targetInfo = allShelves.find((x) => x.shelf.id === res.shelf_id);
    setSuccessBanner(
      `Guardados ${res.confirmed_count} ${res.confirmed_count === 1 ? "libro" : "libros"} en ${targetInfo ? `${targetInfo.bookcase.name} · ${targetInfo.shelf.label}` : "la balda"}. Total en la balda: ${res.books.length}.`
    );
    await Promise.all([
      onBookcasesChanged(),
      loadShelfDetails(res.shelf_id),
    ]);
  };

  const handleMoveScan = async (scanId: number, targetShelfId: number) => {
    setError(null);
    try {
      const res = await api.moveScanToShelf(scanId, targetShelfId, true);
      const targetInfo = allShelves.find((x) => x.shelf.id === res.to_shelf_id);
      setSuccessBanner(
        `Escaneo movido a ${targetInfo ? `${targetInfo.bookcase.name} · ${targetInfo.shelf.label}` : "otra balda"}${res.moved_books_count > 0 ? ` junto con ${res.moved_books_count} libros` : ""}.`
      );
      await onBookcasesChanged();
      if (selectedShelfId != null) {
        await loadShelfDetails(selectedShelfId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo mover el escaneo.");
    }
  };

  const handleBulkMoveShelfBooks = async (bookIds: number[], targetId: number | null) => {
    setError(null);
    try {
      const res = await api.bulkMoveBooks(bookIds, targetId);
      const targetInfo =
        targetId != null ? allShelves.find((x) => x.shelf.id === targetId) : null;
      setSuccessBanner(
        targetInfo
          ? `Movidos ${res.moved_count} libros a ${targetInfo.bookcase.name} · ${targetInfo.shelf.label}.`
          : `${res.moved_count} libros marcados como sin ubicar.`
      );
      await onBookcasesChanged();
      if (selectedShelfId != null) {
        await loadShelfDetails(selectedShelfId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron mover los libros.");
    }
  };

  const handleBulkDeleteShelfBooks = async (bookIds: number[]) => {
    setError(null);
    try {
      const res = await api.bulkDeleteBooks(bookIds);
      setSuccessBanner(`Eliminados ${res.deleted_count} libros.`);
      await onBookcasesChanged();
      if (selectedShelfId != null) {
        await loadShelfDetails(selectedShelfId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron eliminar los libros.");
    }
  };

  // Empty state if user has no shelves yet
  if (allShelves.length === 0) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-900">
          <Camera className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-xl font-bold text-stone-900">Primero crea una estantería</h2>
        <p className="mt-2 text-sm text-stone-600">
          Para escanear tus libros necesitas tener al menos una estantería con sus baldas y medidas
          registradas.
        </p>
        <button
          type="button"
          onClick={onGoToBookcases}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-amber-800 cursor-pointer"
        >
          Ir a Estanterías
        </button>
      </div>
    );
  }

  // Review mode
  if (activeScan && selectedPair) {
    return (
      <ScanReviewView
        scan={activeScan}
        shelf={selectedPair.shelf}
        bookcaseName={selectedPair.bookcase.name}
        bookcases={bookcases}
        onBack={() => setActiveScan(null)}
        onConfirm={handleConfirmScan}
      />
    );
  }

  const providers = configStatus?.providers ?? [];
  const hasAnyConfiguredProvider = providers.some((p) => p.configured);
  const currentShelf: Shelf | null = selectedPair?.shelf ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-stone-900">Escanear balda</h2>
        <p className="mt-1 text-sm text-stone-600">
          Haz una foto frontal de una balda a la vez para máxima precisión. Después podrás revisar
          los lomos dudosos o confirmarlos con su código ISBN.
        </p>
      </div>

      {!hasAnyConfiguredProvider && configStatus && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-950">
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <p className="font-semibold">Configura al menos un proveedor de IA en tu archivo .env</p>
            <p className="mt-0.5 text-xs text-amber-900/90">
              Copia <code className="rounded bg-amber-100 px-1 py-0.5">.env.example</code> a{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">.env</code>, añade{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">GEMINI_API_KEY</code> o{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">STRATA_BASE_URL</code> +{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">STRATA_API_KEY</code>, y reinicia
              el servidor backend.
            </p>
          </div>
        </div>
      )}

      {successBanner && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{successBanner}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Main capture panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-5">
          {/* 1. Shelf selector */}
          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-stone-800">
              1. Elige la balda a fotografiar
            </label>
            <select
              value={selectedShelfId ?? ""}
              onChange={(e) => {
                setSelectedShelfId(Number(e.target.value));
                setSuccessBanner(null);
                setError(null);
              }}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/15"
            >
              {bookcases.map((bc) => (
                <optgroup
                  key={bc.id}
                  label={`${bc.name}${bc.location ? ` (${bc.location})` : ""}`}
                >
                  {bc.shelves.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} — {s.width_cm} × {s.height_cm} cm ({s.book_count}{" "}
                      {s.book_count === 1 ? "libro" : "libros"})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* 2. AI Provider & Model selector */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-stone-800">
              2. Proveedor y modelo de visión IA
            </label>
            <AIModelSelector
              configStatus={configStatus}
              value={aiSelection}
              onChange={onAiSelectionChange}
            />
          </div>

          {/* 3. Capture / Upload photo */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-stone-800">
              3. Captura o sube la foto de la balda
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-amber-800/35 bg-amber-50/50 px-4 py-4 text-sm font-semibold text-amber-950 hover:bg-amber-50 transition-colors cursor-pointer">
                <Camera className="h-5 w-5 text-amber-800" />
                <span>Hacer foto con cámara</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <label className="flex items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-stone-300 bg-stone-50/70 px-4 py-4 text-sm font-semibold text-stone-800 hover:bg-stone-100/70 transition-colors cursor-pointer">
                <ImageUp className="h-5 w-5 text-stone-600" />
                <span>Subir desde galería / PC</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {previewUrl && (
              <div className="space-y-3 pt-1">
                <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-900">
                  <img
                    src={previewUrl}
                    alt="Vista previa de la balda"
                    className="max-h-72 w-full object-contain mx-auto"
                  />
                </div>

                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void handleAnalyze()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-900 px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>
                        Analizando lomos con {aiSelection.model || aiSelection.provider}...
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Analizar balda con IA</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        <ShelfSidebarPanel
          bookcases={bookcases}
          allShelves={allShelves}
          selectedShelfId={selectedShelfId}
          currentShelf={currentShelf}
          recentScans={recentScans}
          shelfBooks={shelfBooks}
          loadingShelfDetails={loadingShelfDetails}
          onOpenScan={(id) => void handleOpenScan(id)}
          onDeleteScan={(id) => void handleDeleteScan(id)}
          onMoveScan={handleMoveScan}
          onBulkMoveBooks={handleBulkMoveShelfBooks}
          onBulkDeleteBooks={handleBulkDeleteShelfBooks}
        />
      </div>
    </div>
  );
}
