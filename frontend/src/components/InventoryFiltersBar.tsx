import {
  ArrowRightLeft,
  CheckSquare,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Trash2,
} from "lucide-react";
import type { BookListParams, Bookcase, InventoryStats, Tag } from "../types/library";

interface InventoryFiltersBarProps {
  bookcases: Bookcase[];
  tags: Tag[];
  stats: InventoryStats | null;
  search: string;
  onSearchChange: (v: string) => void;
  bookcaseId: string;
  onBookcaseIdChange: (v: string) => void;
  genreFilter: string;
  onGenreFilterChange: (v: string) => void;
  tagFilter: string;
  onTagFilterChange: (v: string) => void;
  readingStatus: string;
  onReadingStatusChange: (v: string) => void;
  enrichmentFilter: "all" | "enriched" | "pending" | "not_found";
  onEnrichmentFilterChange: (v: "all" | "enriched" | "pending" | "not_found") => void;
  language: string;
  onLanguageChange: (v: string) => void;
  sortBy: BookListParams["sort_by"];
  onSortByChange: (v: BookListParams["sort_by"]) => void;
  viewMode: "grid" | "list";
  onViewModeChange: (v: "grid" | "list") => void;
  selectMode: boolean;
  onToggleSelectMode: () => void;
  selectedCount: number;
  visibleCount: number;
  onSelectAllVisible: () => void;
  onClearSelection: () => void;
  bulkShelfId: string;
  onBulkShelfIdChange: (v: string) => void;
  bulkBusy: boolean;
  onBulkMove: () => void;
  onBulkDelete: () => void;
}

export function InventoryFiltersBar({
  bookcases,
  tags,
  stats,
  search,
  onSearchChange,
  bookcaseId,
  onBookcaseIdChange,
  genreFilter,
  onGenreFilterChange,
  tagFilter,
  onTagFilterChange,
  readingStatus,
  onReadingStatusChange,
  enrichmentFilter,
  onEnrichmentFilterChange,
  language,
  onLanguageChange,
  sortBy,
  onSortByChange,
  viewMode,
  onViewModeChange,
  selectMode,
  onToggleSelectMode,
  selectedCount,
  visibleCount,
  onSelectAllVisible,
  onClearSelection,
  bulkShelfId,
  onBulkShelfIdChange,
  bulkBusy,
  onBulkMove,
  onBulkDelete,
}: InventoryFiltersBarProps) {
  return (
    <>
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar por título, autor, editorial, ISBN o saga..."
              className="w-full rounded-xl border border-stone-300 pl-10 pr-3.5 py-2 text-sm focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/15"
            />
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={onToggleSelectMode}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                selectMode
                  ? "border-amber-800 bg-amber-50 text-amber-950"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>{selectMode ? "Salir selección" : "Seleccionar"}</span>
            </button>

            <div className="flex items-center gap-1 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => onViewModeChange("grid")}
                title="Vista tarjetas"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === "grid" ? "bg-white text-stone-900 shadow-2xs" : "text-stone-600"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Tarjetas</span>
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange("list")}
                title="Vista lista"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === "list" ? "bg-white text-stone-900 shadow-2xs" : "text-stone-600"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>Lista</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <select
            value={bookcaseId}
            onChange={(e) => onBookcaseIdChange(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 focus:border-amber-700 focus:outline-none"
          >
            <option value="">Todas las estanterías</option>
            {bookcases.map((bc) => (
              <option key={bc.id} value={bc.id}>
                {bc.name}
              </option>
            ))}
          </select>

          <select
            value={genreFilter}
            onChange={(e) => onGenreFilterChange(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 focus:border-amber-700 focus:outline-none"
          >
            <option value="">Todos los géneros</option>
            {(stats?.genres ?? []).map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={tagFilter}
            onChange={(e) => onTagFilterChange(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 focus:border-amber-700 focus:outline-none"
          >
            <option value="">Todas las categorías</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.book_count})
              </option>
            ))}
          </select>

          <select
            value={readingStatus}
            onChange={(e) => onReadingStatusChange(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 focus:border-amber-700 focus:outline-none"
          >
            <option value="">Cualquier estado</option>
            <option value="unread">Pendiente de leer</option>
            <option value="reading">Leyendo</option>
            <option value="read">Leído</option>
            <option value="unknown">Sin definir</option>
          </select>

          <select
            value={enrichmentFilter}
            onChange={(e) =>
              onEnrichmentFilterChange(
                e.target.value as "all" | "enriched" | "pending" | "not_found"
              )
            }
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 focus:border-amber-700 focus:outline-none"
          >
            <option value="all">Enriquecimiento: todos</option>
            <option value="pending">Sin enriquecer</option>
            <option value="enriched">Enriquecidos</option>
            <option value="not_found">Sin coincidencia</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => onSortByChange(e.target.value as BookListParams["sort_by"])}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 focus:border-amber-700 focus:outline-none"
          >
            <option value="location">Orden: Ubicación</option>
            <option value="title">Orden: Título A-Z</option>
            <option value="author">Orden: Autor A-Z</option>
            <option value="year">Orden: Año</option>
            <option value="pages">Orden: Páginas</option>
            <option value="created_at">Orden: Recientes</option>
          </select>
        </div>

        {(stats?.languages.length ?? 0) > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-stone-500 mr-1">Idioma:</span>
            <button
              type="button"
              onClick={() => onLanguageChange("")}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer ${
                language === "" ? "bg-stone-800 text-white" : "bg-stone-100 text-stone-600"
              }`}
            >
              Todos
            </button>
            {(stats?.languages ?? []).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onLanguageChange(lang)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase cursor-pointer ${
                  language === lang ? "bg-stone-800 text-white" : "bg-stone-100 text-stone-600"
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        )}
      </div>

      {selectMode && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-amber-950">
              {selectedCount}{" "}
              {selectedCount === 1 ? "libro seleccionado" : "libros seleccionados"}
            </span>
            <button
              type="button"
              onClick={onSelectAllVisible}
              className="font-medium text-amber-900 hover:underline cursor-pointer"
            >
              Seleccionar visibles ({visibleCount})
            </button>
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={onClearSelection}
                className="text-stone-600 hover:underline cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkShelfId}
              onChange={(e) => onBulkShelfIdChange(e.target.value)}
              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs text-stone-800 focus:border-amber-700 focus:outline-none"
            >
              <option value="">Elegir balda destino...</option>
              {bookcases.map((bc) => (
                <optgroup key={bc.id} label={bc.name}>
                  {bc.shelves.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {bc.name} · {s.label} ({s.book_count})
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value="__unplaced__">Dejar sin ubicar</option>
            </select>

            <button
              type="button"
              disabled={bulkBusy || selectedCount === 0 || !bulkShelfId}
              onClick={onBulkMove}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
            >
              {bulkBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowRightLeft className="h-3.5 w-3.5" />
              )}
              <span>Mover a balda</span>
            </button>

            <button
              type="button"
              disabled={bulkBusy || selectedCount === 0}
              onClick={onBulkDelete}
              className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Eliminar</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
