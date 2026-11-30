import html
import logging
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Optional

import httpx

from app.config import settings
from app.schemas.scan import IsbnLookupResult
from app.services.isbn_lookup import (
    _fetch_google_books,
    _fetch_open_library,
    _parse_year,
    estimate_thickness_from_pages,
    parse_google_volume_info,
)

logger = logging.getLogger(__name__)

# Noise author tokens commonly produced by shelf scans or anthology spines
NOISE_AUTHORS = {
    "vv aa",
    "vvaa",
    "varios",
    "varios autores",
    "anonimo",
    "desconocido",
    "autor desconocido",
    "unknown",
    "various",
}

AUTHOR_PREFIX_RE = re.compile(
    r"^(?:dr\.?|dra\.?|prof\.?|profa\.?|sr\.?|sra\.?|mr\.?|mrs\.?|ms\.?)\s+",
    re.IGNORECASE,
)

TRAILING_VOLUME_RE = re.compile(
    r"(?:\s*[-–—:,]\s*|\s+)(?:vol\.?\s*\d+|tomo\s*\d+|(?:I|II|III|IV|V|VI|VII|VIII|IX|X)(?:\s+\d{4}(?:-\d{4})?)?)$",
    re.IGNORECASE,
)

LANGUAGE_TO_ITUNES_COUNTRY = {
    "es": "es",
    "ca": "es",
    "gl": "es",
    "eu": "es",
    "pt": "pt",
    "en": "us",
    "fr": "fr",
    "de": "de",
    "it": "it",
}


@dataclass
class EnrichmentCandidate:
    title: Optional[str] = None
    subtitle: Optional[str] = None
    authors: list[str] = field(default_factory=list)
    publisher: Optional[str] = None
    published_year: Optional[int] = None
    language: Optional[str] = None
    isbn_10: Optional[str] = None
    isbn_13: Optional[str] = None
    page_count: Optional[int] = None
    width_mm: Optional[float] = None
    height_mm: Optional[float] = None
    dimensions_source: Optional[str] = None
    cover_url: Optional[str] = None
    synopsis: Optional[str] = None
    categories: list[str] = field(default_factory=list)
    source: str = "google_books"


@dataclass
class EnrichmentRuntimeState:
    """Shared across a single or batch enrichment run to avoid hammering rate-limited APIs."""

    google_books_rate_limited: bool = False
    open_library_rate_limited: bool = False
    apple_books_rate_limited: bool = False
    network_errors: int = 0

    @property
    def had_transient_issue(self) -> bool:
        return (
            self.google_books_rate_limited
            or self.open_library_rate_limited
            or self.apple_books_rate_limited
            or self.network_errors > 0
        )

    def warnings(self) -> list[str]:
        out: list[str] = []
        if self.google_books_rate_limited:
            if settings.google_books_api_key.strip():
                out.append(
                    "Google Books devolvió HTTP 429 (cuota temporal alcanzada). "
                    "Los libros restantes usaron Open Library y Apple Books."
                )
            else:
                out.append(
                    "Google Books devolvió HTTP 429 (cuota anónima agotada). "
                    "Añade una GOOGLE_BOOKS_API_KEY gratuita en .env para mejorar la cobertura."
                )
        if self.open_library_rate_limited:
            out.append("Open Library limitó temporalmente algunas peticiones (HTTP 429).")
        if self.apple_books_rate_limited:
            out.append("Apple Books limitó temporalmente algunas peticiones (HTTP 429).")
        if self.network_errors > 0:
            out.append(
                "Hubo errores temporales de conexión en alguna fuente externa; los libros sin "
                "coincidencia afectados se dejaron como pendientes para reintentar."
            )
        return out


def _normalize_text(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text.lower())
    without_accents = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-z0-9\s]", " ", without_accents)
    return re.sub(r"\s+", " ", cleaned).strip()


def _strip_html(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    text = re.sub(r"<br\s*/?>", "\n", raw, flags=re.IGNORECASE)
    text = re.sub(r"</p\s*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text or None


def _clean_title_variants(title: str) -> list[str]:
    """Generate progressively cleaner title variants (full -> without subtitle -> without volume suffix)."""
    base = re.sub(r"\s+", " ", title.replace("•", ":")).strip()
    if not base:
        return []

    variants: list[str] = [base]

    # Variant without subtitle after ':', ' - ', ' — ', or '. '
    no_sub = re.split(r"\s*[:—–]\s*|\s+-\s+|\.\s+", base, maxsplit=1)[0].strip()
    if no_sub and len(no_sub) >= 3 and no_sub.lower() != base.lower():
        variants.append(no_sub)

    # Variant without trailing Roman numeral / volume number ("La Torre Oscura I" -> "La Torre Oscura")
    for src in list(variants):
        no_vol = TRAILING_VOLUME_RE.sub("", src).strip()
        if no_vol and len(no_vol) >= 3 and no_vol.lower() not in {v.lower() for v in variants}:
            variants.append(no_vol)

    return variants


def _extract_author_info(authors: list[str]) -> tuple[Optional[str], Optional[str]]:
    """Return (clean_full_author, primary_surname) or (None, None) if author is missing/noise."""
    for raw in authors:
        cleaned = AUTHOR_PREFIX_RE.sub("", raw.strip()).strip()
        norm = _normalize_text(cleaned)
        if not norm or len(norm) <= 1 or norm in NOISE_AUTHORS:
            continue
        # Extract meaningful surname tokens (ignore 1-letter initials like "G." or "P.")
        tokens = [t for t in cleaned.replace(",", " ").split() if len(_normalize_text(t)) >= 2]
        if not tokens:
            continue
        surname = tokens[-1]
        # Keep compound Spanish/European surnames when preceded by a particle ("de Beauvoir", "Le Guin")
        if len(tokens) >= 2 and _normalize_text(tokens[-2]) in {
            "de",
            "del",
            "la",
            "le",
            "van",
            "von",
            "di",
            "da",
            "san",
            "st",
        }:
            surname = f"{tokens[-2]} {tokens[-1]}"
        return cleaned, surname
    return None, None


def _token_overlap(a: str, b: str, use_min_denom: bool = False) -> float:
    ta = {t for t in _normalize_text(a).split() if len(t) > 1}
    tb = {t for t in _normalize_text(b).split() if len(t) > 1}
    if not ta or not tb:
        return 0.0
    inter = len(ta & tb)
    denom = min(len(ta), len(tb)) if use_min_denom else max(len(ta), len(tb))
    return inter / float(denom)


def _score_candidate(
    query_title: str,
    query_authors: list[str],
    query_language: Optional[str],
    cand_title: str,
    cand_authors: list[str],
    cand_language: Optional[str],
    has_cover: bool,
    has_pages: bool,
) -> float:
    title_variants = _clean_title_variants(query_title) or [query_title]
    norm_ct = _normalize_text(cand_title)
    cand_short = _clean_title_variants(cand_title)[-1] if cand_title else ""
    norm_cs = _normalize_text(cand_short)

    title_score = 0.0
    for vt in title_variants:
        norm_qt = _normalize_text(vt)
        if not norm_qt:
            continue
        if norm_qt == norm_ct or (norm_cs and norm_qt == norm_cs):
            title_score = max(title_score, 1.0)
        elif norm_qt in norm_ct or norm_ct in norm_qt:
            # Guard against tiny 1-word partial containment false positives
            ratio = min(len(norm_qt), len(norm_ct)) / float(max(len(norm_qt), len(norm_ct), 1))
            title_score = max(title_score, 0.78 + 0.15 * ratio)
        else:
            title_score = max(title_score, _token_overlap(vt, cand_title, use_min_denom=False))

    clean_author, surname = _extract_author_info(query_authors)
    author_score = 0.0
    if clean_author and cand_authors:
        ca_joined = " ".join(cand_authors)
        # Use min_denom so abbreviated authors ("Auster", "P. Kropotkin", "G. Nardone") score well
        author_score = _token_overlap(clean_author, ca_joined, use_min_denom=True)
        if surname and _normalize_text(surname) in _normalize_text(ca_joined):
            author_score = max(author_score, 0.9)
    elif not clean_author:
        # No usable author (e.g. "VV. AA." or single-letter OCR typo) -> rely mostly on strong title match
        author_score = 0.55 if title_score >= 0.85 else 0.25

    # Require at least reasonable title similarity so author-only matches never hijack unrelated books
    if title_score < 0.45:
        return title_score * 0.5

    score = title_score * 0.65 + author_score * 0.35

    # Mild tie-breaking bonuses
    if query_language and cand_language and cand_language.lower().startswith(query_language.lower()[:2]):
        score += 0.08
    if has_cover:
        score += 0.04
    if has_pages:
        score += 0.03
    return score


def _parse_google_volume(info: dict[str, Any]) -> EnrichmentCandidate:
    parsed = parse_google_volume_info(info)
    return EnrichmentCandidate(
        title=parsed["title"] or None,
        subtitle=parsed["subtitle"],
        authors=parsed["authors"],
        publisher=parsed["publisher"],
        published_year=parsed["published_year"],
        language=parsed["language"],
        isbn_10=parsed["isbn_10"],
        isbn_13=parsed["isbn_13"],
        page_count=parsed["page_count"],
        width_mm=parsed["width_mm"],
        height_mm=parsed["height_mm"],
        dimensions_source=parsed["dimensions_source"],
        cover_url=parsed["cover_url"],
        synopsis=_strip_html(parsed["synopsis"]),
        categories=parsed["categories"],
        source="google_books",
    )


def _candidate_from_isbn_result(res: IsbnLookupResult, source: str) -> EnrichmentCandidate:
    return EnrichmentCandidate(
        title=res.title,
        subtitle=res.subtitle,
        authors=res.authors,
        publisher=res.publisher,
        published_year=res.published_year,
        language=res.language,
        isbn_10=res.isbn_10,
        isbn_13=res.isbn_13,
        page_count=res.page_count,
        width_mm=res.width_mm,
        height_mm=res.height_mm,
        dimensions_source=res.dimensions_source,
        cover_url=res.cover_url,
        synopsis=_strip_html(res.synopsis),
        source=source,
    )


async def _search_google_books(
    client: httpx.AsyncClient,
    title: str,
    authors: list[str],
    language: Optional[str],
    runtime: EnrichmentRuntimeState,
) -> Optional[EnrichmentCandidate]:
    if runtime.google_books_rate_limited:
        return None

    variants = _clean_title_variants(title)
    if not variants:
        return None
    main_title = variants[0]
    short_title = variants[-1]
    _clean_author, surname = _extract_author_info(authors)

    queries: list[tuple[str, Optional[str]]] = []
    if surname:
        lang_code = language.lower()[:2] if (language and len(language) >= 2) else None
        if lang_code:
            queries.append((f'intitle:"{short_title}" inauthor:"{surname}"', lang_code))
        queries.append((f"{short_title} {surname}", lang_code))
        if lang_code:
            queries.append((f"{short_title} {surname}", None))
    else:
        lang_code = language.lower()[:2] if (language and len(language) >= 2) else None
        queries.append((f'intitle:"{short_title}"', lang_code))

    # Fallback title-only query for distinctive titles (rescues OCR typos in author name)
    sig_words = [w for w in _normalize_text(short_title).split() if len(w) > 2]
    if surname and len(sig_words) >= 3:
        queries.append((f'intitle:"{short_title}"', None))

    best_candidate: Optional[EnrichmentCandidate] = None
    best_score = 0.0

    for query_str, lang_restrict in queries:
        params: dict[str, str] = {"q": query_str, "maxResults": "5"}
        if lang_restrict:
            params["langRestrict"] = lang_restrict
        if settings.google_books_api_key.strip():
            params["key"] = settings.google_books_api_key.strip()

        try:
            resp = await client.get("https://www.googleapis.com/books/v1/volumes", params=params)
        except httpx.HTTPError as exc:
            runtime.network_errors += 1
            logger.debug("[Enrich][GoogleBooks] HTTPError for %r: %s", main_title, exc)
            continue

        if resp.status_code == 429:
            runtime.google_books_rate_limited = True
            logger.warning(
                "[Enrich][GoogleBooks] HTTP 429 Quota exceeded (api_key_set=%s)",
                bool(settings.google_books_api_key.strip()),
            )
            break
        if resp.status_code >= 500:
            runtime.network_errors += 1
            logger.debug("[Enrich][GoogleBooks] HTTP %s for %r", resp.status_code, query_str)
            continue
        if resp.status_code != 200:
            logger.debug("[Enrich][GoogleBooks] HTTP %s for %r", resp.status_code, query_str)
            continue

        items = resp.json().get("items") or []
        for item in items:
            info = item.get("volumeInfo") or {}
            cand = _parse_google_volume(info)
            if not cand.title:
                continue
            score = _score_candidate(
                query_title=title,
                query_authors=authors,
                query_language=language,
                cand_title=cand.title,
                cand_authors=cand.authors,
                cand_language=cand.language,
                has_cover=bool(cand.cover_url),
                has_pages=bool(cand.page_count),
            )
            if score > best_score:
                best_score = score
                best_candidate = cand

        if best_score >= 0.78:
            break

    if best_score < 0.52:
        return None
    return best_candidate


async def _search_open_library(
    client: httpx.AsyncClient,
    title: str,
    authors: list[str],
    language: Optional[str],
    runtime: EnrichmentRuntimeState,
) -> Optional[EnrichmentCandidate]:
    if runtime.open_library_rate_limited:
        return None

    variants = _clean_title_variants(title)
    if not variants:
        return None
    short_title = variants[-1]
    _clean_author, surname = _extract_author_info(authors)

    query_params_list: list[dict[str, str]] = []
    if surname:
        query_params_list.append({"title": short_title, "author": surname, "limit": "5"})
        query_params_list.append({"q": f"{short_title} {surname}", "limit": "5"})
    else:
        query_params_list.append({"title": short_title, "limit": "5"})

    sig_words = [w for w in _normalize_text(short_title).split() if len(w) > 2]
    if surname and len(sig_words) >= 3:
        query_params_list.append({"title": short_title, "limit": "5"})

    best_candidate: Optional[EnrichmentCandidate] = None
    best_score = 0.0

    for params in query_params_list:
        try:
            resp = await client.get("https://openlibrary.org/search.json", params=params)
        except httpx.HTTPError as exc:
            runtime.network_errors += 1
            logger.debug("[Enrich][OpenLibrary] HTTPError for %r: %s", title, exc)
            continue

        if resp.status_code == 429:
            runtime.open_library_rate_limited = True
            logger.warning("[Enrich][OpenLibrary] HTTP 429 rate limited")
            break
        if resp.status_code >= 500:
            runtime.network_errors += 1
            continue
        if resp.status_code != 200:
            continue

        docs = resp.json().get("docs") or []
        for doc in docs:
            cand_title = (doc.get("title") or "").strip()
            if not cand_title:
                continue
            cand_authors = [
                str(a).strip() for a in (doc.get("author_name") or []) if str(a).strip()
            ]
            cover_i = doc.get("cover_i")
            cover_url = f"https://covers.openlibrary.org/b/id/{cover_i}-M.jpg" if cover_i else None

            isbns = [str(i).strip() for i in (doc.get("isbn") or []) if str(i).strip()]
            isbn_13 = next((i for i in isbns if len(i) == 13), None)
            isbn_10 = next((i for i in isbns if len(i) == 10), None)

            pages = doc.get("number_of_pages_median")
            if not isinstance(pages, int) or pages <= 0:
                pages = None

            publishers = [str(p).strip() for p in (doc.get("publisher") or []) if str(p).strip()]
            width_mm = estimate_thickness_from_pages(pages)

            score = _score_candidate(
                query_title=title,
                query_authors=authors,
                query_language=language,
                cand_title=cand_title,
                cand_authors=cand_authors,
                cand_language=None,
                has_cover=bool(cover_url),
                has_pages=bool(pages),
            )
            if score > best_score:
                best_score = score
                best_candidate = EnrichmentCandidate(
                    title=cand_title,
                    authors=cand_authors,
                    publisher=publishers[0] if publishers else None,
                    published_year=doc.get("first_publish_year")
                    if isinstance(doc.get("first_publish_year"), int)
                    else None,
                    isbn_10=isbn_10,
                    isbn_13=isbn_13,
                    page_count=pages,
                    width_mm=width_mm,
                    height_mm=None,
                    dimensions_source="estimated" if width_mm else None,
                    cover_url=cover_url,
                    source="open_library",
                )

        if best_score >= 0.78:
            break

    if best_score < 0.52:
        return None
    return best_candidate


async def _search_apple_books(
    client: httpx.AsyncClient,
    title: str,
    authors: list[str],
    language: Optional[str],
    runtime: EnrichmentRuntimeState,
) -> Optional[EnrichmentCandidate]:
    """Free, no-API-key Apple Books (iTunes Search API) lookup with strong Spanish catalog coverage."""
    if runtime.apple_books_rate_limited:
        return None

    variants = _clean_title_variants(title)
    if not variants:
        return None
    short_title = variants[-1]
    _clean_author, surname = _extract_author_info(authors)

    lang_key = (language or "es").lower()[:2]
    country = LANGUAGE_TO_ITUNES_COUNTRY.get(lang_key, "es")

    terms: list[str] = []
    if surname:
        terms.append(f"{short_title} {surname}")
    else:
        terms.append(short_title)

    sig_words = [w for w in _normalize_text(short_title).split() if len(w) > 2]
    if surname and len(sig_words) >= 3:
        terms.append(short_title)

    best_candidate: Optional[EnrichmentCandidate] = None
    best_score = 0.0

    for term in terms:
        params = {
            "term": term,
            "media": "ebook",
            "country": country,
            "limit": "5",
        }
        try:
            resp = await client.get("https://itunes.apple.com/search", params=params)
        except httpx.HTTPError as exc:
            runtime.network_errors += 1
            logger.debug("[Enrich][AppleBooks] HTTPError for %r: %s", title, exc)
            continue

        if resp.status_code == 429:
            runtime.apple_books_rate_limited = True
            logger.warning("[Enrich][AppleBooks] HTTP 429 rate limited")
            break
        if resp.status_code >= 500:
            runtime.network_errors += 1
            continue
        if resp.status_code != 200:
            continue

        results = resp.json().get("results") or []
        for item in results:
            cand_title = (item.get("trackName") or "").strip()
            if not cand_title:
                continue
            artist = (item.get("artistName") or "").strip()
            cand_authors = [a.strip() for a in artist.split("&") if a.strip()] if artist else []

            artwork = item.get("artworkUrl100") or item.get("artworkUrl60")
            cover_url = None
            if isinstance(artwork, str) and artwork:
                cover_url = re.sub(r"\d+x\d+bb", "600x600bb", artwork)

            raw_genres = [
                g.strip()
                for g in (item.get("genres") or [])
                if isinstance(g, str) and g.strip().lower() not in {"books", "libros", "ebooks"}
            ]

            score = _score_candidate(
                query_title=title,
                query_authors=authors,
                query_language=language,
                cand_title=cand_title,
                cand_authors=cand_authors,
                cand_language=lang_key if country == "es" else None,
                has_cover=bool(cover_url),
                has_pages=False,
            )
            if score > best_score:
                best_score = score
                best_candidate = EnrichmentCandidate(
                    title=cand_title,
                    authors=cand_authors,
                    published_year=_parse_year(item.get("releaseDate")),
                    language=lang_key,
                    cover_url=cover_url,
                    synopsis=_strip_html(item.get("description")),
                    categories=raw_genres,
                    source="apple_books",
                )

        if best_score >= 0.78:
            break

    if best_score < 0.56:
        return None
    return best_candidate


def _merge_candidates(
    primary: Optional[EnrichmentCandidate], secondary: Optional[EnrichmentCandidate]
) -> Optional[EnrichmentCandidate]:
    if not primary:
        return secondary
    if not secondary:
        return primary
    sources = list(dict.fromkeys([*primary.source.split("+"), *secondary.source.split("+")]))
    return EnrichmentCandidate(
        title=primary.title or secondary.title,
        subtitle=primary.subtitle or secondary.subtitle,
        authors=primary.authors or secondary.authors,
        publisher=primary.publisher or secondary.publisher,
        published_year=primary.published_year or secondary.published_year,
        language=primary.language or secondary.language,
        isbn_10=primary.isbn_10 or secondary.isbn_10,
        isbn_13=primary.isbn_13 or secondary.isbn_13,
        page_count=primary.page_count or secondary.page_count,
        width_mm=primary.width_mm or secondary.width_mm,
        height_mm=primary.height_mm or secondary.height_mm,
        dimensions_source=primary.dimensions_source or secondary.dimensions_source,
        cover_url=primary.cover_url or secondary.cover_url,
        synopsis=primary.synopsis or secondary.synopsis,
        categories=primary.categories or secondary.categories,
        source="+".join(sources),
    )


def _is_rich_candidate(cand: Optional[EnrichmentCandidate]) -> bool:
    if not cand:
        return False
    return bool(cand.cover_url and cand.page_count and (cand.isbn_13 or cand.isbn_10) and cand.synopsis)


async def fetch_book_enrichment(
    title: str,
    authors: list[str],
    language: Optional[str] = None,
    isbn_13: Optional[str] = None,
    isbn_10: Optional[str] = None,
    runtime: Optional[EnrichmentRuntimeState] = None,
) -> Optional[EnrichmentCandidate]:
    """Fetch best metadata from Google Books (primary), Open Library (secondary), and Apple Books ES."""
    rt = runtime or EnrichmentRuntimeState()

    async with httpx.AsyncClient(timeout=12.0) as client:
        # 1. Exact ISBN lookup first if we already have one
        isbn = (isbn_13 or isbn_10 or "").strip()
        if isbn:
            gb_isbn = None
            ol_isbn = None
            if not rt.google_books_rate_limited:
                try:
                    res = await _fetch_google_books(client, isbn)
                    if res:
                        gb_isbn = _candidate_from_isbn_result(res, "google_books")
                except httpx.HTTPError:
                    rt.network_errors += 1
                    gb_isbn = None

            if not (gb_isbn and gb_isbn.cover_url and gb_isbn.page_count):
                try:
                    res_ol = await _fetch_open_library(client, isbn)
                    if res_ol:
                        ol_isbn = _candidate_from_isbn_result(res_ol, "open_library")
                except httpx.HTTPError:
                    rt.network_errors += 1
                    ol_isbn = None

            merged_isbn = _merge_candidates(gb_isbn, ol_isbn)
            if merged_isbn:
                return merged_isbn

        # 2. Google Books title/author search
        merged = await _search_google_books(client, title, authors, language, rt)
        if _is_rich_candidate(merged):
            return merged

        # 3. Open Library flexible multi-strategy search
        ol_cand = await _search_open_library(client, title, authors, language, rt)
        merged = _merge_candidates(merged, ol_cand)
        if _is_rich_candidate(merged):
            return merged

        # 4. Apple Books (iTunes ES) fallback / complement for cover + Spanish synopsis + year
        if merged is None or not merged.cover_url or not merged.synopsis:
            ap_cand = await _search_apple_books(client, title, authors, language, rt)
            merged = _merge_candidates(merged, ap_cand)

        return merged
