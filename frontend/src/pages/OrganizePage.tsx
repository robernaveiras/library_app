import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FolderClock,
  LayoutGrid,
  Loader2,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { api } from "../api/client";
import { AIModelSelector } from "../components/AIModelSelector";
import { MoveChecklistView } from "../components/MoveChecklistView";
import { OrganizationCriteriaBuilder } from "../components/OrganizationCriteriaBuilder";
import { ShelfMapView } from "../components/ShelfMapView";
import { useTasks } from "../context/TaskContext";
import type {
  AISelection,
  Bookcase,
  ConfigStatus,
  InventoryStats,
  OrganizationCriteria,
  OrganizationPreviewResponse,
  PlanDetail,
  PlanSummary,
  Tag,
} from "../types/library";

interface OrganizePageProps {
  bookcases: Bookcase[];
  configStatus: ConfigStatus | null;
  aiSelection: AISelection;
  onAiSelectionChange: (next: AISelection) => void;
  onBookcasesChanged: () => Promise<void>;
}

const DEFAULT_CRITERIA: OrganizationCriteria = {
  name: "Pendientes primero + Género y Autor",
  description: "Separa los pendientes de leer y ordena el resto por género, autor y saga.",
  dedicated_sections: [
    {
      label: "Pendientes de leer",
      match_type: "reading_status",
      match_value: "unread",
      placement_order: "first",
    },
  ],
  sort_rules: [
    { field: "genre", direction: "asc" },
    { field: "author", direction: "asc" },
    { field: "series", direction: "asc" },
    { field: "title", direction: "asc" },
  ],
  pack_mode: "balanced",
  bookcase_ids: null,
  only_occupied_shelves: false,
  free_space_percent: 10,
  height_clearance_mm: 10,
  keep_series_together: true,
  keep_author_together: true,
  include_unplaced_books: true,
};

const INSTANT_PRESETS: { label: string; criteria: OrganizationCriteria }[] = [
  {
    label: "Pendientes + Género → Autor",
    criteria: DEFAULT_CRITERIA,
  },
  {
    label: "Ficción / No ficción → Autor",
    criteria: {
      name: "Ficción / No ficción + Género y Autor",
      description: "Divide narrativa de no ficción, ordenando alfabéticamente por autor.",
      dedicated_sections: [],
      sort_rules: [
        { field: "fiction_vs_nonfiction", direction: "asc" },
        { field: "genre", direction: "asc" },
        { field: "author", direction: "asc" },
        { field: "series", direction: "asc" },
      ],
      pack_mode: "balanced",
      bookcase_ids: null,
      only_occupied_shelves: false,
      free_space_percent: 10,
      height_clearance_mm: 10,
      keep_series_together: true,
      keep_author_together: true,
      include_unplaced_books: true,
    },
  },
  {
    label: "Idioma → Género → Autor",
    criteria: {
      name: "Por Idioma + Género y Autor",
      description: "Agrupa primero por idioma y después por género y apellido del autor.",
      dedicated_sections: [],
      sort_rules: [
        { field: "language", direction: "asc" },
        { field: "genre", direction: "asc" },
        { field: "author", direction: "asc" },
        { field: "series", direction: "asc" },
      ],
      pack_mode: "balanced",
      bookcase_ids: null,
      only_occupied_shelves: false,
      free_space_percent: 10,
      height_clearance_mm: 10,
      keep_series_together: true,
      keep_author_together: true,
      include_unplaced_books: true,
    },
  },
];

export function OrganizePage({
  bookcases,
  configStatus,
  aiSelection,
  onAiSelectionChange,
  onBookcasesChanged,
}: OrganizePageProps) {
  const {
    dataVersion,
    isTaskRunning,
    pendingOrgSuggestions: suggestions,
    setPendingOrgSuggestions: setSuggestions,
    runTask,
  } = useTasks();

  const [tags, setTags] = useState<Tag[]>([]);
  const [stats, setStats] = useState<InventoryStats | null>(null);
  const [savedPlans, setSavedPlans] = useState<PlanSummary[]>([]);

  // Criteria builder state
  const [criteria, setCriteria] = useState<OrganizationCriteria>(DEFAULT_CRITERIA);
  const [userGoal, setUserGoal] = useState("");

  // Active preview or loaded saved plan
  const [preview, setPreview] = useState<OrganizationPreviewResponse | null>(null);
  const [activePlan, setActivePlan] = useState<PlanDetail | null>(null);
  const [resultTab, setResultTab] = useState<"map" | "steps">("map");

  // Loading & feedback
  const suggesting = isTaskRunning("org:suggest");
  const [calculating, setCalculating] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [applyingPlan, setApplyingPlan] = useState(false);
  const [togglingStepId, setTogglingStepId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadMetadata = useCallback(async () => {
    try {
      const [tagsData, statsData, plansData] = await Promise.all([
        api.listTags(),
        api.getInventoryStats(),
        api.listOrganizationPlans(),
      ]);
      setTags(tagsData);
      setStats(statsData);
      setSavedPlans(plansData);
    } catch {
      // non-fatal initial load
    }
  }, []);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata, dataVersion]);

  const runPreview = useCallback(async (crit: OrganizationCriteria) => {
    setError(null);
    setBanner(null);
    setCalculating(true);
    try {
      const res = await api.previewOrganization(crit);
      setPreview(res);
      setActivePlan(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo calcular la distribución.");
    } finally {
      setCalculating(false);
    }
  }, []);

  const handleAskSuggestions = async () => {
    setError(null);
    setBanner(null);
    const modelLabel = aiSelection.model || aiSelection.provider;
    const res = await runTask({
      key: "org:suggest",
      label: `Generando sugerencias de organización con ${modelLabel}...`,
      tab: "organize",
      run: () =>
        api.suggestOrganization({
          provider: aiSelection.provider,
          model: aiSelection.model,
          user_goal: userGoal.trim() || undefined,
        }),
      formatSuccess: (out) =>
        `${out.suggestions.length} propuestas de organización listas para probar.`,
      onSuccess: (out) => {
        setSuggestions(out.suggestions);
      },
    });
    if (res && res.suggestions.length === 0) {
      setBanner("La IA no devolvió sugerencias válidas. Prueba con otro modelo o usa los presets.");
    }
  };

  const applyCriteriaAndPreview = (nextCriteria: OrganizationCriteria) => {
    setCriteria(nextCriteria);
    void runPreview(nextCriteria);
  };

  // Plan persistence & execution
  const handleSavePlan = async () => {
    setSavingPlan(true);
    setError(null);
    try {
      const created = await api.createOrganizationPlan({
        name: criteria.name,
        description: criteria.description,
        criteria,
      });
      setActivePlan(created);
      setPreview(created.preview);
      setResultTab("steps");
      setBanner(`Plan «${created.name}» guardado. Ya puedes ir marcando pasos desde el móvil.`);
      await loadMetadata();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el plan.");
    } finally {
      setSavingPlan(false);
    }
  };

  const handleOpenSavedPlan = async (planId: number) => {
    setError(null);
    setBanner(null);
    try {
      const detail = await api.getOrganizationPlan(planId);
      setActivePlan(detail);
      setCriteria(detail.criteria);
      setPreview(detail.preview);
      setResultTab("steps");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo abrir el plan guardado.");
    }
  };

  const handleToggleStep = async (stepId: string, done: boolean) => {
    if (!activePlan) return;
    setTogglingStepId(stepId);
    setError(null);
    try {
      const updated = await api.updatePlanStepProgress(activePlan.id, stepId, done);
      setActivePlan(updated);
      setPreview(updated.preview);
      await loadMetadata();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el paso.");
    } finally {
      setTogglingStepId(null);
    }
  };

  const handleApplyPlan = async () => {
    if (!activePlan) return;
    const ok = window.confirm(
      `¿Confirmar que ya has movido los libros físicamente y actualizar la ubicación de tu inventario según «${activePlan.name}»?`
    );
    if (!ok) return;
    setApplyingPlan(true);
    setError(null);
    try {
      const applied = await api.applyOrganizationPlan(activePlan.id);
      setActivePlan(applied);
      setPreview(applied.preview);
      setBanner(
        `¡Organización «${applied.name}» aplicada! Tu inventario y tus baldas reflejan ahora el nuevo orden.`
      );
      await Promise.all([onBookcasesChanged(), loadMetadata()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo aplicar el plan.");
    } finally {
      setApplyingPlan(false);
    }
  };

  const handleDeletePlan = async (planId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("¿Eliminar este plan guardado?")) return;
    try {
      await api.deleteOrganizationPlan(planId);
      if (activePlan?.id === planId) {
        setActivePlan(null);
      }
      await loadMetadata();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el plan.");
    }
  };

  const totalShelves = bookcases.reduce((acc, bc) => acc + bc.shelves.length, 0);
  const totalBooks = stats?.total_books ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-stone-900">
            Organizar y reordenar estanterías
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            Combina criterios dinámicos, pide sugerencias a la IA para localizar libros rápido y
            obtén un plan físico que respeta el ancho y alto real de cada balda.
          </p>
        </div>

        <AIModelSelector
          configStatus={configStatus}
          value={aiSelection}
          onChange={onAiSelectionChange}
          compact
        />
      </div>

      {banner && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{banner}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Saved plans strip */}
      {savedPlans.length > 0 && (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-700">
            <FolderClock className="h-4 w-4 text-amber-800" />
            <span>Planes guardados ({savedPlans.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {savedPlans.map((p) => {
              const isSelected = activePlan?.id === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => void handleOpenSavedPlan(p.id)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? "border-amber-800 bg-amber-50 text-amber-950"
                      : "border-stone-200 bg-stone-50/70 text-stone-800 hover:border-amber-700/40"
                  }`}
                >
                  <span className="font-semibold">{p.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                      p.status === "applied"
                        ? "bg-emerald-100 text-emerald-800"
                        : p.status === "in_progress"
                          ? "bg-amber-200 text-amber-950"
                          : "bg-stone-200 text-stone-700"
                    }`}
                  >
                    {p.status === "applied"
                      ? "Aplicado"
                      : p.status === "in_progress"
                        ? `${p.completed_steps}/${p.total_steps}`
                        : "Borrador"}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => void handleDeletePlan(p.id, e)}
                    title="Eliminar plan"
                    className="rounded p-0.5 text-stone-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 1: AI Suggestions & Quick Presets */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-stone-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-800" />
              <span>Propuestas orientadas a encontrar libros rápido</span>
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Pide a la IA que analice tu biblioteca actual ({totalBooks} libros en {totalShelves}{" "}
              baldas) o prueba un esquema instantáneo.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={userGoal}
            onChange={(e) => setUserGoal(e.target.value)}
            placeholder="Opcional: ej. «Quiero los pendientes arriba y separar libros escritos por mujeres»"
            className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/15"
          />
          <button
            type="button"
            disabled={suggesting || totalBooks === 0 || totalShelves === 0}
            onClick={() => void handleAskSuggestions()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-900 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-amber-800 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {suggesting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            <span>{suggesting ? "Analizando biblioteca..." : "Pedir sugerencias a la IA"}</span>
          </button>
        </div>

        {/* Instant presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-stone-500">Presets rápidos:</span>
          {INSTANT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={totalBooks === 0 || totalShelves === 0}
              onClick={() => applyCriteriaAndPreview(preset.criteria)}
              className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-700 hover:border-amber-700/40 hover:bg-amber-50 hover:text-amber-950 disabled:opacity-50 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* AI suggestions cards */}
        {suggestions.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
            {suggestions.map((s, idx) => (
              <article
                key={`${s.name}-${idx}`}
                className="rounded-2xl border border-amber-200/80 bg-amber-50/30 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-stone-900">{s.name}</h4>
                  <p className="text-xs text-stone-700">{s.summary}</p>
                  <p className="text-xs text-amber-950 bg-white/80 rounded-lg border border-amber-200/60 px-2.5 py-2">
                    <strong>Búsqueda rápida:</strong> {s.why_easy_to_find}
                  </p>
                  {s.pros.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-stone-600 list-disc pl-4">
                      {s.pros.map((pro, i) => (
                        <li key={i}>{pro}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => applyCriteriaAndPreview(s.criteria)}
                  className="w-full rounded-xl bg-amber-900 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800 cursor-pointer"
                >
                  Probar este esquema
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Dynamic Criteria Builder */}
      <OrganizationCriteriaBuilder
        criteria={criteria}
        onChange={setCriteria}
        bookcases={bookcases}
        tags={tags}
        stats={stats}
        calculating={calculating}
        canCalculate={totalBooks > 0 && totalShelves > 0}
        onCalculate={() => void runPreview(criteria)}
      />

      {/* Section 3: Preview / Active Plan Results */}
      {preview && (
        <section className="space-y-5">
          {/* Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
              <p className="text-xs text-stone-500">Libros colocados</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">
                {preview.metrics.placed_books}
                <span className="text-sm font-normal text-stone-500">
                  {" "}
                  / {preview.metrics.total_books}
                </span>
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
              <p className="text-xs text-stone-500">Cambian de posición</p>
              <p className="mt-1 text-2xl font-bold text-amber-900">
                {preview.metrics.books_moved}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
              <p className="text-xs text-stone-500">Baldas modificadas</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">
                {preview.metrics.shelves_touched}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
              <p className="text-xs text-stone-500">Ocupación media</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">
                {preview.metrics.average_fill_percent}%
              </p>
            </div>
          </div>

          {/* Warnings / Unplaced */}
          {(preview.warnings.length > 0 || preview.unplaced_books.length > 0) && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5 text-xs text-amber-950">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                <span>Avisos de encaje físico</span>
              </div>
              {preview.warnings.length > 0 && (
                <ul className="list-disc pl-5 space-y-1">
                  {preview.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              {preview.unplaced_books.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="font-semibold text-red-800">
                    Libros sin espacio físico compatible ({preview.unplaced_books.length}):
                  </p>
                  {preview.unplaced_books.map((u) => (
                    <div
                      key={u.book_id}
                      className="rounded-lg bg-white border border-red-200 px-3 py-2 text-stone-800"
                    >
                      <strong>{u.title}</strong> ({Math.round(u.width_mm)} ×{" "}
                      {Math.round(u.height_mm)} mm) — {u.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Switch between Visual Map & Step-by-Step Guide */}
          <div className="flex items-center gap-2 border-b border-stone-200 pb-1">
            <button
              type="button"
              onClick={() => setResultTab("map")}
              className={`inline-flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                resultTab === "map"
                  ? "border-amber-900 text-amber-950"
                  : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Mapa visual (Antes / Después)</span>
            </button>
            <button
              type="button"
              onClick={() => setResultTab("steps")}
              className={`inline-flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                resultTab === "steps"
                  ? "border-amber-900 text-amber-950"
                  : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              <span>Guía paso a paso ({preview.move_steps.length})</span>
            </button>
          </div>

          {resultTab === "map" ? (
            <ShelfMapView
              beforeBookcases={preview.before_bookcases}
              afterBookcases={preview.after_bookcases}
              legend={preview.legend}
            />
          ) : (
            <MoveChecklistView
              steps={preview.move_steps}
              planId={activePlan?.id ?? null}
              planStatus={activePlan?.status ?? null}
              savingPlan={savingPlan}
              applyingPlan={applyingPlan}
              togglingStepId={togglingStepId}
              onSavePlan={handleSavePlan}
              onToggleStep={handleToggleStep}
              onApplyPlan={handleApplyPlan}
            />
          )}
        </section>
      )}
    </div>
  );
}
