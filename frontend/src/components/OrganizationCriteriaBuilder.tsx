import {
  ArrowDown,
  ArrowUp,
  LayoutGrid,
  Loader2,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type {
  Bookcase,
  DedicatedSectionRule,
  InventoryStats,
  OrganizationCriteria,
  PackMode,
  SortField,
  SortRule,
  Tag,
} from "../types/library";

const SORT_FIELD_LABELS: Record<SortField, string> = {
  genre: "Género",
  subgenre: "Subgénero",
  author: "Autor (apellido A-Z)",
  series: "Saga y volumen",
  title: "Título",
  reading_status: "Estado (Pendientes primero)",
  tag: "Categoría personalizada",
  fiction_vs_nonfiction: "Ficción vs. No ficción",
  language: "Idioma",
  published_year: "Año de publicación",
  publisher: "Editorial",
  height: "Altura física",
  pages: "Número de páginas",
};

interface OrganizationCriteriaBuilderProps {
  criteria: OrganizationCriteria;
  onChange: React.Dispatch<React.SetStateAction<OrganizationCriteria>>;
  bookcases: Bookcase[];
  tags: Tag[];
  stats: InventoryStats | null;
  calculating: boolean;
  canCalculate: boolean;
  onCalculate: () => void;
}

export function OrganizationCriteriaBuilder({
  criteria,
  onChange,
  bookcases,
  tags,
  stats,
  calculating,
  canCalculate,
  onCalculate,
}: OrganizationCriteriaBuilderProps) {
  const addDedicatedSection = () => {
    const defaultRule: DedicatedSectionRule =
      tags.length > 0
        ? {
            label: tags[0].name,
            match_type: "tag",
            match_value: String(tags[0].id),
            placement_order: "first",
          }
        : {
            label: "Pendientes de leer",
            match_type: "reading_status",
            match_value: "unread",
            placement_order: "first",
          };
    onChange((prev) => ({
      ...prev,
      dedicated_sections: [...prev.dedicated_sections, defaultRule],
    }));
  };

  const updateDedicatedSection = (index: number, patch: Partial<DedicatedSectionRule>) => {
    onChange((prev) => ({
      ...prev,
      dedicated_sections: prev.dedicated_sections.map((sec, idx) =>
        idx === index ? { ...sec, ...patch } : sec
      ),
    }));
  };

  const removeDedicatedSection = (index: number) => {
    onChange((prev) => ({
      ...prev,
      dedicated_sections: prev.dedicated_sections.filter((_, idx) => idx !== index),
    }));
  };

  const addSortRule = () => {
    const usedFields = new Set(criteria.sort_rules.map((r) => r.field));
    const candidates: SortField[] = [
      "genre",
      "author",
      "series",
      "title",
      "language",
      "published_year",
      "height",
      "pages",
    ];
    const nextField = candidates.find((f) => !usedFields.has(f)) ?? "title";
    onChange((prev) => ({
      ...prev,
      sort_rules: [...prev.sort_rules, { field: nextField, direction: "asc" }],
    }));
  };

  const updateSortRule = (index: number, patch: Partial<SortRule>) => {
    onChange((prev) => ({
      ...prev,
      sort_rules: prev.sort_rules.map((r, idx) => (idx === index ? { ...r, ...patch } : r)),
    }));
  };

  const removeSortRule = (index: number) => {
    onChange((prev) => ({
      ...prev,
      sort_rules: prev.sort_rules.filter((_, idx) => idx !== index),
    }));
  };

  const moveSortRule = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= criteria.sort_rules.length) return;
    onChange((prev) => {
      const next = [...prev.sort_rules];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, sort_rules: next };
    });
  };

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-stone-900 flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-amber-800" />
          <span>Constructor dinámico de criterios</span>
        </h3>
        <input
          type="text"
          value={criteria.name}
          onChange={(e) => onChange((prev) => ({ ...prev, name: e.target.value }))}
          placeholder="Nombre del plan..."
          className="sm:w-72 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-800 focus:border-amber-700 focus:outline-none"
        />
      </div>

      {/* Dedicated sections */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              1. Secciones dedicadas (opcional)
            </h4>
            <p className="text-[11px] text-stone-500">
              Separa bloques especiales como «Pendientes de leer» o «Escritos por mujeres» al
              principio, al final o en una estantería/balda concreta.
            </p>
          </div>
          <button
            type="button"
            onClick={addDedicatedSection}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-amber-50 hover:text-amber-900 cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Añadir sección</span>
          </button>
        </div>

        {criteria.dedicated_sections.length === 0 ? (
          <p className="text-xs text-stone-400 italic">
            Sin secciones dedicadas: todos los libros se ordenan juntos siguiendo la cascada de
            abajo.
          </p>
        ) : (
          <div className="space-y-2">
            {criteria.dedicated_sections.map((sec, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-stone-200 bg-stone-50/70 p-2.5"
              >
                <select
                  value={sec.match_type}
                  onChange={(e) => {
                    const mt = e.target.value as DedicatedSectionRule["match_type"];
                    let mv = "unread";
                    let lbl = "Pendientes de leer";
                    if (mt === "tag" && tags[0]) {
                      mv = String(tags[0].id);
                      lbl = tags[0].name;
                    } else if (mt === "genre" && stats?.genres[0]) {
                      mv = stats.genres[0];
                      lbl = stats.genres[0];
                    } else if (mt === "language" && stats?.languages[0]) {
                      mv = stats.languages[0];
                      lbl = `Idioma ${stats.languages[0].toUpperCase()}`;
                    }
                    updateDedicatedSection(idx, {
                      match_type: mt,
                      match_value: mv,
                      label: lbl,
                    });
                  }}
                  className="sm:col-span-3 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="reading_status">Estado de lectura</option>
                  {tags.length > 0 && <option value="tag">Categoría personalizada</option>}
                  {(stats?.genres.length ?? 0) > 0 && <option value="genre">Género</option>}
                  {(stats?.languages.length ?? 0) > 0 && <option value="language">Idioma</option>}
                </select>

                {sec.match_type === "reading_status" ? (
                  <select
                    value={sec.match_value}
                    onChange={(e) =>
                      updateDedicatedSection(idx, {
                        match_value: e.target.value,
                        label:
                          e.target.value === "unread"
                            ? "Pendientes de leer"
                            : e.target.value === "reading"
                              ? "Leyendo ahora"
                              : "Leídos",
                      })
                    }
                    className="sm:col-span-3 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="unread">Pendientes de leer</option>
                    <option value="reading">Leyendo</option>
                    <option value="read">Leídos</option>
                  </select>
                ) : sec.match_type === "tag" ? (
                  <select
                    value={sec.match_value}
                    onChange={(e) => {
                      const t = tags.find((x) => String(x.id) === e.target.value);
                      updateDedicatedSection(idx, {
                        match_value: e.target.value,
                        label: t?.name ?? "Categoría",
                      });
                    }}
                    className="sm:col-span-3 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {tags.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.name} ({t.book_count})
                      </option>
                    ))}
                  </select>
                ) : sec.match_type === "genre" ? (
                  <select
                    value={sec.match_value}
                    onChange={(e) =>
                      updateDedicatedSection(idx, {
                        match_value: e.target.value,
                        label: e.target.value,
                      })
                    }
                    className="sm:col-span-3 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {(stats?.genres ?? []).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={sec.match_value}
                    onChange={(e) =>
                      updateDedicatedSection(idx, {
                        match_value: e.target.value,
                        label: `Idioma ${e.target.value.toUpperCase()}`,
                      })
                    }
                    className="sm:col-span-3 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {(stats?.languages ?? []).map((l) => (
                      <option key={l} value={l}>
                        {l.toUpperCase()}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={
                    sec.target_shelf_id
                      ? `shelf:${sec.target_shelf_id}`
                      : sec.target_bookcase_id
                        ? `bc:${sec.target_bookcase_id}`
                        : `order:${sec.placement_order}`
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith("order:")) {
                      updateDedicatedSection(idx, {
                        placement_order: v.replace("order:", "") as "first" | "last",
                        target_bookcase_id: null,
                        target_shelf_id: null,
                      });
                    } else if (v.startsWith("bc:")) {
                      updateDedicatedSection(idx, {
                        target_bookcase_id: Number(v.replace("bc:", "")),
                        target_shelf_id: null,
                      });
                    } else if (v.startsWith("shelf:")) {
                      updateDedicatedSection(idx, {
                        target_shelf_id: Number(v.replace("shelf:", "")),
                        target_bookcase_id: null,
                      });
                    }
                  }}
                  className="sm:col-span-5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="order:first">Colocar al principio de las baldas</option>
                  <option value="order:last">Colocar al final de las baldas</option>
                  {bookcases.map((bc) => (
                    <optgroup key={bc.id} label={`Destino fijo: ${bc.name}`}>
                      <option value={`bc:${bc.id}`}>Estantería entera: {bc.name}</option>
                      {bc.shelves.map((s) => (
                        <option key={s.id} value={`shelf:${s.id}`}>
                          {bc.name} · {s.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => removeDedicatedSection(idx)}
                  className="sm:col-span-1 justify-self-end rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sort rules cascade */}
      <div className="space-y-2.5 pt-2 border-t border-stone-100">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              2. Criterios de ordenación combinados (por prioridad)
            </h4>
            <p className="text-[11px] text-stone-500">
              Se aplican en cascada: 1º criterio principal, 2º criterio de desempate, etc.
            </p>
          </div>
          <button
            type="button"
            onClick={addSortRule}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-amber-50 hover:text-amber-900 cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Añadir criterio</span>
          </button>
        </div>

        <div className="space-y-2">
          {criteria.sort_rules.map((rule, idx) => (
            <div
              key={idx}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5"
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-900 text-xs font-bold text-white">
                {idx + 1}
              </span>

              <select
                value={rule.field}
                onChange={(e) => {
                  const nf = e.target.value as SortField;
                  updateSortRule(idx, {
                    field: nf,
                    tag_id: nf === "tag" ? (tags[0]?.id ?? null) : null,
                  });
                }}
                className="flex-1 min-w-44 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800"
              >
                {(Object.keys(SORT_FIELD_LABELS) as SortField[]).map((field) => {
                  if (field === "tag" && tags.length === 0) return null;
                  return (
                    <option key={field} value={field}>
                      {SORT_FIELD_LABELS[field]}
                    </option>
                  );
                })}
              </select>

              {rule.field === "tag" && tags.length > 0 && (
                <select
                  value={rule.tag_id ?? tags[0].id}
                  onChange={(e) => updateSortRule(idx, { tag_id: Number(e.target.value) })}
                  className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  {tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={rule.direction}
                onChange={(e) =>
                  updateSortRule(idx, { direction: e.target.value as "asc" | "desc" })
                }
                className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700"
              >
                <option value="asc">Ascendente (A → Z)</option>
                <option value="desc">Descendente (Z → A)</option>
              </select>

              <div className="flex items-center gap-0.5 ml-auto">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveSortRule(idx, -1)}
                  className="rounded p-1 text-stone-400 hover:bg-white hover:text-stone-700 disabled:opacity-25 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === criteria.sort_rules.length - 1}
                  onClick={() => moveSortRule(idx, 1)}
                  className="rounded p-1 text-stone-400 hover:bg-white hover:text-stone-700 disabled:opacity-25 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={criteria.sort_rules.length <= 1}
                  onClick={() => removeSortRule(idx)}
                  className="rounded p-1 text-stone-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-25 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Scope & packing mode */}
      <div className="space-y-3 pt-2 border-t border-stone-100">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
              3. Modo de reparto en baldas
            </label>
            <select
              value={criteria.pack_mode}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  pack_mode: e.target.value as PackMode,
                }))
              }
              className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-800 focus:border-amber-700 focus:outline-none"
            >
              <option value="balanced">
                Equilibrado — Repartir por todas las estanterías y baldas
              </option>
              <option value="per_bookcase">
                Por estantería — Reordenar cada estantería sin mover libros entre ellas
              </option>
              <option value="compact">
                Compacto — Llenar primeras baldas y dejar las últimas libres
              </option>
            </select>
          </div>

          {bookcases.length > 1 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
                Estanterías a reorganizar
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, bookcase_ids: null }))}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    !criteria.bookcase_ids || criteria.bookcase_ids.length === 0
                      ? "border-amber-900 bg-amber-900 text-white"
                      : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                  }`}
                >
                  Todas ({bookcases.length})
                </button>
                {bookcases.map((bc) => {
                  const selected = criteria.bookcase_ids?.includes(bc.id) ?? false;
                  return (
                    <button
                      key={bc.id}
                      type="button"
                      onClick={() =>
                        onChange((prev) => {
                          const cur = prev.bookcase_ids ?? [];
                          const next = cur.includes(bc.id)
                            ? cur.filter((id) => id !== bc.id)
                            : [...cur, bc.id];
                          return {
                            ...prev,
                            bookcase_ids: next.length === 0 ? null : next,
                          };
                        })
                      }
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        selected
                          ? "border-amber-900 bg-amber-900 text-white"
                          : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                      }`}
                    >
                      {bc.name} ({bc.total_books})
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(criteria.only_occupied_shelves)}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                only_occupied_shelves: e.target.checked,
              }))
            }
            className="h-4 w-4 accent-amber-800"
          />
          <span>
            Respetar baldas vacías (no usar baldas que ahora tienen 0 libros, ej. sin escanear)
          </span>
        </label>
      </div>

      {/* Physical constraints */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-stone-100">
        <div>
          <label className="block text-xs font-medium text-stone-700 mb-1">
            Espacio libre por balda ({criteria.free_space_percent}%)
          </label>
          <input
            type="range"
            min={0}
            max={35}
            step={5}
            value={criteria.free_space_percent}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                free_space_percent: Number(e.target.value),
              }))
            }
            className="w-full accent-amber-800"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-700 mb-1">
            Holgura superior (mm)
          </label>
          <input
            type="number"
            min={0}
            max={40}
            step={2}
            value={criteria.height_clearance_mm}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                height_clearance_mm: Math.max(0, Number(e.target.value) || 0),
              }))
            }
            className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer self-center">
          <input
            type="checkbox"
            checked={criteria.keep_series_together}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, keep_series_together: e.target.checked }))
            }
            className="h-4 w-4 accent-amber-800"
          />
          <span>Mantener sagas juntas</span>
        </label>

        <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer self-center">
          <input
            type="checkbox"
            checked={criteria.keep_author_together}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, keep_author_together: e.target.checked }))
            }
            className="h-4 w-4 accent-amber-800"
          />
          <span>Mantener mismo autor junto</span>
        </label>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          disabled={calculating || !canCalculate}
          onClick={onCalculate}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
        >
          {calculating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <LayoutGrid className="h-4 w-4" />
          )}
          <span>{calculating ? "Calculando encaje físico..." : "Calcular distribución física"}</span>
        </button>
      </div>
    </section>
  );
}
