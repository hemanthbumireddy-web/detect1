import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { PublicNavbar, WorkspaceLayout } from '../layouts/AppLayout.tsx';
import { listPublicReports } from '../services/firestoreService.ts';
import { ITEM_CATEGORIES, type ItemReport } from '../types/trace.ts';
import { Button, Input, ItemImage, Select, Surface } from '../components/ui/Primitives.tsx';
import { formatDateTime } from '../lib/utils.ts';

const PAGE_SIZE = 9;

export default function ExplorePage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [reportTypeFilter, setReportTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>('');
  const [dateAfter, setDateAfter] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'relevance'>('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    listPublicReports()
      .then((items) => {
        if (active) setReports(items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load reports.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const list = reports.filter((r) => {
      if (reportTypeFilter !== 'all' && r.reportType !== reportTypeFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (cityFilter.trim() && !r.city.toLowerCase().includes(cityFilter.trim().toLowerCase())) {
        return false;
      }
      if (dateAfter && r.eventTimestamp < dateAfter) return false;
      if (debouncedSearch) {
        const haystack = [
          r.itemName,
          r.description,
          r.brand || '',
          r.color,
          r.city,
          r.approximateLocation,
          ...(r.aiTags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(debouncedSearch)) return false;
      }
      return true;
    });

    const getMillis = (val: unknown): number => {
      if (val && typeof val === 'object' && 'toMillis' in val) {
        return (val as { toMillis: () => number }).toMillis();
      }
      if (typeof val === 'string') return Date.parse(val) || 0;
      return 0;
    };

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return getMillis(a.createdAt) - getMillis(b.createdAt);
      if (sortBy === 'relevance' && debouncedSearch) {
        const aTitle = a.itemName.toLowerCase().includes(debouncedSearch) ? 1 : 0;
        const bTitle = b.itemName.toLowerCase().includes(debouncedSearch) ? 1 : 0;
        if (aTitle !== bTitle) return bTitle - aTitle;
      }
      return getMillis(b.createdAt) - getMillis(a.createdAt);
    });
  }, [reports, reportTypeFilter, categoryFilter, cityFilter, dateAfter, debouncedSearch, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const content = (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Explore Lost &amp; Found Reports
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Search public item reports across cities. Private verification clues remain hidden.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#0B1020] border border-slate-800 rounded-lg self-start">
          {(['all', 'lost', 'found'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setReportTypeFilter(t);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                reportTypeFilter === t
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <Surface className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 relative">
          <Search
            className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            aria-label="Search reports"
            placeholder="Search item, brand, color, or landmark..."
            className="pl-10"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>

        <Select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All categories</option>
          {ITEM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>

        <Input
          aria-label="Filter by city"
          placeholder="City..."
          value={cityFilter}
          onChange={(e) => {
            setCityFilter(e.target.value);
            setPage(1);
          }}
        />

        <div className="flex gap-2">
          <Input
            aria-label="Filter after date"
            type="date"
            value={dateAfter}
            onChange={(e) => {
              setDateAfter(e.target.value);
              setPage(1);
            }}
          />
          <Select
            aria-label="Sort reports"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'relevance')}
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="relevance">Relevance</option>
          </Select>
        </div>
      </Surface>

      {error && (
        <div role="alert" className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800 rounded-xl p-4">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <Surface key={n} className="h-72 animate-pulse bg-[#0B1020]" />
          ))}
        </div>
      ) : paged.length === 0 ? (
        <Surface className="p-10 text-center space-y-3">
          <p className="text-base font-semibold text-white">No matching reports found</p>
          <p className="text-sm text-slate-400">
            Try clearing one of your filters or submit a new report so TRACE can watch for matches.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link to="/report/lost">
              <Button size="sm">Report Lost Item</Button>
            </Link>
            <Link to="/report/found">
              <Button variant="secondary" size="sm">
                Report Found Item
              </Button>
            </Link>
          </div>
        </Surface>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {paged.map((item) => (
              <Link key={item.reportId} to={`/reports/${item.reportId}`} className="group block">
                <Surface className="overflow-hidden h-full flex flex-col hover:border-slate-700 transition-colors">
                  <div className="aspect-[4/3] w-full overflow-hidden border-b border-slate-800/80">
                    <ItemImage
                      src={item.imageURL}
                      alt={item.itemName}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <p className="text-xs text-cyan-400 mb-1">
                        {item.reportType === 'lost' ? 'Lost' : 'Found'} · {item.category} ·{' '}
                        {item.status}
                      </p>
                      <h2 className="font-display text-base font-semibold text-white line-clamp-1">
                        {item.itemName}
                      </h2>
                      <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-800/80 text-xs text-slate-400 flex items-center justify-between gap-2">
                      <span className="truncate">
                        {item.city} · {item.approximateLocation}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatDateTime(item.eventTimestamp).split(',')[0]}
                      </span>
                    </div>
                  </div>
                </Surface>
              </Link>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-400 tabular-nums">
                Page {page} of {totalPages} ({filtered.length} reports)
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );

  if (user && user.emailVerified) {
    return <WorkspaceLayout>{content}</WorkspaceLayout>;
  }

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100">
      <PublicNavbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">{content}</main>
    </div>
  );
}
